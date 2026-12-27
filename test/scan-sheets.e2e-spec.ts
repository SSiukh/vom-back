import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import * as request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { NovaPoshtaService } from '../src/nova-poshta/nova-poshta.service';
import { EncryptionService } from '../src/shared/encryption/encryption.service';
import { createAuthenticatedUser } from './support/auth-helper';
import { safeDeleteByIds } from './support/cleanup-helper';

const SHEET_REF = '11111111-2222-3333-4444-555555555555';

interface OrderBody {
  scanSheetRef: string | null;
}

describe('Scan sheets (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let authorization: string;
  let authUserId: string;
  let senderId: string;
  let orderId: string;
  const novaPoshta = {
    createScanSheet: jest.fn(),
    getScanSheets: jest.fn(),
    scanSheetExists: jest.fn(),
    getScanSheetPdf: jest.fn(),
    removeScanSheetDocuments: jest.fn(),
    deleteScanSheet: jest.fn(),
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(NovaPoshtaService)
      .useValue(novaPoshta)
      .compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();

    prisma = moduleFixture.get(PrismaService);
    const encryption = moduleFixture.get(EncryptionService);
    const authUser = await createAuthenticatedUser(
      app,
      prisma,
      'e2e-scan-sheets-auth-user',
    );
    authorization = `Bearer ${authUser.accessToken}`;
    authUserId = authUser.userId;

    const [shipmentType, paymentType, deliveryType] = await Promise.all([
      prisma.shipmentType.findUniqueOrThrow({ where: { code: 'documents' } }),
      prisma.paymentType.findUniqueOrThrow({ where: { code: 'full' } }),
      prisma.deliveryType.findUniqueOrThrow({ where: { code: 'warehouse' } }),
    ]);
    const sender = await prisma.sender.create({
      data: {
        apiKey: encryption.encrypt('e2e-raw-api-key'),
        fullName: 'E2E Відправник',
        phone: '380000000000',
        npCounterpartyRef: 'e2e-scan-counterparty-ref',
        npContactPersonRef: 'e2e-scan-contact-ref',
        addresses: [],
      },
    });
    senderId = sender.id;
    const order = await prisma.order.create({
      data: {
        shipmentTypeId: shipmentType.id,
        paymentTypeId: paymentType.id,
        totalAmount: 100,
        items: [],
        senderId,
        senderAddressRef: 'e2e-address-ref',
        recipient: {
          phone: '380000000001',
          lastName: 'Тест',
          firstName: 'Тест',
        },
        deliveryTypeId: deliveryType.id,
        deliveryDetails: { cityRef: 'e2e-city-ref' },
        npWaybillNumber: `e2e-scan-${sender.id}`,
        npWaybillRef: 'e2e-scan-waybill-ref',
      },
    });
    orderId = order.id;
  });

  afterAll(async () => {
    await safeDeleteByIds(prisma.order, [orderId]);
    await safeDeleteByIds(prisma.sender, [senderId]);
    await safeDeleteByIds(prisma.user, [authUserId]);
    await app.close();
  });

  async function expectMark(scanSheetRef: string | null) {
    const response = await request(app.getHttpServer())
      .get(`/orders/${orderId}`)
      .set('Authorization', authorization)
      .expect(200);
    expect((response.body as OrderBody).scanSheetRef).toBe(scanSheetRef);
  }

  function createSheet() {
    novaPoshta.createScanSheet.mockResolvedValue({
      ref: SHEET_REF,
      number: '105-1',
      addedDocumentRefs: ['e2e-scan-waybill-ref'],
      errors: [],
    });

    return request(app.getHttpServer())
      .post('/scan-sheets')
      .set('Authorization', authorization)
      .send({ orderIds: [orderId] });
  }

  it('requires authentication', () => {
    return request(app.getHttpServer())
      .get(`/scan-sheets?senderId=${senderId}`)
      .expect(401);
  });

  it('counts an order that never had the field as free', async () => {
    const response = await request(app.getHttpServer())
      .get(
        `/orders?senderId=${senderId}&scanSheetRef=none&shipmentStatusId=none`,
      )
      .set('Authorization', authorization)
      .expect(200);
    expect((response.body as { total: number }).total).toBe(1);
  });

  it('creates a scan sheet, marks the order and refuses a repeat', async () => {
    await createSheet().expect(201);
    await expectMark(SHEET_REF);

    novaPoshta.getScanSheets.mockResolvedValue([{ ref: SHEET_REF }]);
    await createSheet().expect(400);
  });

  it('filters orders by scan sheet, also together with search', async () => {
    async function count(query: string) {
      const response = await request(app.getHttpServer())
        .get(`/orders?senderId=${senderId}&${query}`)
        .set('Authorization', authorization)
        .expect(200);
      return (response.body as { total: number }).total;
    }
    const search = encodeURIComponent('Тест');

    expect(await count(`scanSheetRef=${SHEET_REF}`)).toBe(1);
    expect(await count(`scanSheetRef=${SHEET_REF}&search=${search}`)).toBe(1);
    expect(await count(`scanSheetRef=${SHEET_REF}&search=nomatch`)).toBe(0);
    expect(await count('scanSheetRef=none')).toBe(0);
    await request(app.getHttpServer())
      .get('/orders?scanSheetRef=wrong')
      .set('Authorization', authorization)
      .expect(400);
  });

  it('lists and prints scan sheets of a sender', async () => {
    novaPoshta.getScanSheets.mockResolvedValue([{ ref: SHEET_REF }]);
    novaPoshta.getScanSheetPdf.mockResolvedValue(Buffer.from('%PDF-1.7'));

    await request(app.getHttpServer())
      .get(`/scan-sheets?senderId=${senderId}`)
      .set('Authorization', authorization)
      .expect(200, [{ ref: SHEET_REF }]);
    await request(app.getHttpServer())
      .get(`/scan-sheets/${SHEET_REF}/print?senderId=${senderId}`)
      .set('Authorization', authorization)
      .expect(200)
      .expect('Content-Type', 'application/pdf');
  });

  it('removes an order from a scan sheet', async () => {
    novaPoshta.removeScanSheetDocuments.mockResolvedValue({
      removedDocumentRefs: ['e2e-scan-waybill-ref'],
      errors: [],
    });

    await request(app.getHttpServer())
      .delete(`/scan-sheets/${SHEET_REF}/documents`)
      .set('Authorization', authorization)
      .send({ senderId, orderIds: [orderId] })
      .expect(200);
    await expectMark(null);
  });

  it('deletes a scan sheet and unmarks its orders', async () => {
    novaPoshta.getScanSheets.mockResolvedValue([]);
    novaPoshta.scanSheetExists.mockResolvedValue(false);
    await createSheet().expect(201);

    await request(app.getHttpServer())
      .delete(`/scan-sheets/${SHEET_REF}?senderId=${senderId}`)
      .set('Authorization', authorization)
      .expect(204);
    await expectMark(null);
  });

  it('validates input', async () => {
    await request(app.getHttpServer())
      .post('/scan-sheets')
      .set('Authorization', authorization)
      .send({ orderIds: [] })
      .expect(400);
    await request(app.getHttpServer())
      .get(`/scan-sheets/not-a-ref/print?senderId=${senderId}`)
      .set('Authorization', authorization)
      .expect(400);
  });
});
