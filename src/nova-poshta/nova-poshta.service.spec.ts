import { execFileSync } from 'node:child_process';
import * as path from 'node:path';
import { BadGatewayException, BadRequestException } from '@nestjs/common';
import { NovaPoshtaService, formatNovaPoshtaDate } from './nova-poshta.service';

describe('NovaPoshtaService', () => {
  let service: NovaPoshtaService;
  let fetchMock: jest.Mock;

  beforeEach(() => {
    service = new NovaPoshtaService();
    fetchMock = jest.fn();
    global.fetch = fetchMock;
  });

  it('resolves counterparty and contact person info for a valid API key', async () => {
    fetchMock
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            success: true,
            data: [{ Ref: 'counterparty-ref' }],
            errors: [],
            warnings: [],
          }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            success: true,
            data: [
              {
                Ref: 'contact-person-ref',
                Description: 'Іваненко Іван Іванович',
                Phones: '380501234567',
              },
            ],
            errors: [],
            warnings: [],
          }),
      });

    const result = await service.verifySender('test-api-key');

    expect(result).toEqual({
      counterpartyRef: 'counterparty-ref',
      contactPersonRef: 'contact-person-ref',
      fullName: 'Іваненко Іван Іванович',
      phone: '380501234567',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('throws when no counterparty is found for the API key', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: () =>
        Promise.resolve({ success: true, data: [], errors: [], warnings: [] }),
    });

    await expect(service.verifySender('bad-key')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('throws when Nova Poshta returns an error', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: () =>
        Promise.resolve({
          success: false,
          data: [],
          errors: ['Invalid API key'],
          warnings: [],
        }),
    });

    await expect(service.verifySender('bad-key')).rejects.toThrow(
      'Invalid API key',
    );
  });

  it('throws when the HTTP request itself fails', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false });

    await expect(service.verifySender('any-key')).rejects.toThrow(
      BadRequestException,
    );
  });

  function mockNovaPoshtaResponse(data: unknown[]) {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: () =>
        Promise.resolve({ success: true, data, errors: [], warnings: [] }),
    });
  }

  describe('searchCities', () => {
    it('maps DeliveryCity/Present to ref/description, including region/district', async () => {
      mockNovaPoshtaResponse([
        {
          TotalCount: 1,
          Addresses: [
            {
              Present: 'м. Львів, Львівська обл.',
              DeliveryCity: 'city-ref',
            },
          ],
        },
      ]);

      const result = await service.searchCities('test-api-key', 'Львів');

      expect(result).toEqual([
        { ref: 'city-ref', description: 'м. Львів, Львівська обл.' },
      ]);
      const parsedBody = JSON.parse(
        (fetchMock.mock.calls[0] as [string, { body: string }])[1].body,
      ) as {
        modelName: string;
        calledMethod: string;
        methodProperties: Record<string, unknown>;
      };
      expect(parsedBody.modelName).toBe('Address');
      expect(parsedBody.calledMethod).toBe('searchSettlements');
      expect(parsedBody.methodProperties).toEqual({
        CityName: 'Львів',
        Limit: '20',
      });
    });

    it('returns an empty array when Nova Poshta returns no matching settlements', async () => {
      mockNovaPoshtaResponse([]);

      const result = await service.searchCities('test-api-key', 'Xyz');

      expect(result).toEqual([]);
    });
  });

  describe('getWarehouses', () => {
    it('passes only CityRef when no type filter is given', async () => {
      mockNovaPoshtaResponse([
        { Ref: 'warehouse-ref', Description: 'Відділення №1' },
      ]);

      const result = await service.getWarehouses('test-api-key', 'city-ref');

      const parsedBody = JSON.parse(
        (fetchMock.mock.calls[0] as [string, { body: string }])[1].body,
      ) as { methodProperties: Record<string, unknown> };
      expect(parsedBody.methodProperties).toEqual({ CityRef: 'city-ref' });
      expect(result).toEqual([
        { ref: 'warehouse-ref', description: 'Відділення №1' },
      ]);
    });

    it('includes TypeOfWarehouseRef when a type filter is given', async () => {
      mockNovaPoshtaResponse([]);

      await service.getWarehouses('test-api-key', 'city-ref', 'type-ref');

      const parsedBody = JSON.parse(
        (fetchMock.mock.calls[0] as [string, { body: string }])[1].body,
      ) as { methodProperties: Record<string, unknown> };
      expect(parsedBody.methodProperties).toEqual({
        CityRef: 'city-ref',
        TypeOfWarehouseRef: 'type-ref',
      });
    });
  });

  describe('getStreets', () => {
    it('maps Ref/Description to ref/description', async () => {
      mockNovaPoshtaResponse([{ Ref: 'street-ref', Description: 'Хрещатик' }]);

      const result = await service.getStreets('test-api-key', 'city-ref');

      expect(result).toEqual([{ ref: 'street-ref', description: 'Хрещатик' }]);
    });
  });

  describe('getPostomats', () => {
    it('resolves the postomat warehouse type then filters warehouses by it', async () => {
      mockNovaPoshtaResponse([
        { Ref: 'branch-type-ref', Description: 'Поштове(ий)' },
        { Ref: 'postomat-type-ref', Description: 'Поштомат' },
      ]);
      mockNovaPoshtaResponse([
        { Ref: 'postomat-ref', Description: 'Поштомат №1' },
      ]);

      const result = await service.getPostomats('test-api-key', 'city-ref');

      expect(result).toEqual([
        { ref: 'postomat-ref', description: 'Поштомат №1' },
      ]);
      const parsedBody = JSON.parse(
        (fetchMock.mock.calls[1] as [string, { body: string }])[1].body,
      ) as { methodProperties: Record<string, unknown> };
      expect(parsedBody.methodProperties).toEqual({
        CityRef: 'city-ref',
        TypeOfWarehouseRef: 'postomat-type-ref',
      });
    });

    it('throws if the postomat warehouse type cannot be resolved', async () => {
      mockNovaPoshtaResponse([
        { Ref: 'branch-type-ref', Description: 'Поштове(ий)' },
      ]);

      await expect(
        service.getPostomats('test-api-key', 'city-ref'),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('formatNovaPoshtaDate', () => {
    it('renders the Kyiv calendar date for a UTC instant just after Kyiv midnight', () => {
      expect(formatNovaPoshtaDate(new Date('2026-09-12T22:30:00Z'))).toBe(
        '13.09.2026',
      );
    });

    it('is unaffected by the server process own configured timezone', () => {
      const modulePath = path.join(__dirname, 'nova-poshta.service.ts');
      const script = `
        const { formatNovaPoshtaDate } = require(${JSON.stringify(modulePath)});
        process.stdout.write(formatNovaPoshtaDate(new Date('2026-09-12T22:30:00Z')));
      `;

      const output = execFileSync(
        process.execPath,
        ['-r', 'ts-node/register', '-e', script],
        { env: { ...process.env, TZ: 'UTC' } },
      ).toString();

      expect(output).toBe('13.09.2026');
    }, 15000);
  });

  describe('createWaybill', () => {
    const params = {
      senderCounterpartyRef: 'sender-counterparty-ref',
      senderContactPersonRef: 'sender-contact-ref',
      senderPhone: '380950000000',
      senderCityRef: 'sender-city-ref',
      senderAddressRef: 'sender-address-ref',
      cargoType: 'Parcel',
      serviceType: 'DoorsWarehouse',
      cost: 200,
      codAmount: 200,
      description: 'Test order',
      recipientCityRef: 'recipient-city-ref',
      recipientAddressRef: 'recipient-warehouse-ref',
      recipientName: 'Тест Тестовий',
      recipientPhone: '380501234567',
    };

    it('returns the waybill number and ref from the response', async () => {
      mockNovaPoshtaResponse([
        { Ref: 'waybill-ref', IntDocNumber: '20450000000000' },
      ]);

      const result = await service.createWaybill('test-api-key', params);

      expect(result).toEqual({
        waybillNumber: '20450000000000',
        waybillRef: 'waybill-ref',
      });
    });

    it('sends DateTime as the Kyiv calendar date for the current instant', async () => {
      mockNovaPoshtaResponse([
        { Ref: 'waybill-ref', IntDocNumber: '20450000000000' },
      ]);
      jest.useFakeTimers().setSystemTime(new Date('2026-09-12T22:30:00Z'));

      try {
        await service.createWaybill('test-api-key', params);

        const parsedBody = JSON.parse(
          (fetchMock.mock.calls[0] as [string, { body: string }])[1].body,
        ) as { methodProperties: Record<string, unknown> };
        expect(parsedBody.methodProperties.DateTime).toBe('13.09.2026');
      } finally {
        jest.useRealTimers();
      }
    });

    it('sends PayerType Recipient / PaymentMethod Cash and the fixed weight/volume/seats defaults', async () => {
      mockNovaPoshtaResponse([
        { Ref: 'waybill-ref', IntDocNumber: '20450000000000' },
      ]);

      await service.createWaybill('test-api-key', params);

      const parsedBody = JSON.parse(
        (fetchMock.mock.calls[0] as [string, { body: string }])[1].body,
      ) as { methodProperties: Record<string, unknown> };
      expect(parsedBody.methodProperties).toMatchObject({
        PayerType: 'Recipient',
        PaymentMethod: 'Cash',
        SeatsAmount: '1',
        Weight: '0.5',
        VolumeGeneral: '0.0004',
        NewAddress: '1',
        Sender: params.senderCounterpartyRef,
        ContactSender: params.senderContactPersonRef,
        SendersPhone: params.senderPhone,
        CitySender: params.senderCityRef,
        SenderAddress: params.senderAddressRef,
        CityRecipient: params.recipientCityRef,
        RecipientAddress: params.recipientAddressRef,
        RecipientName: params.recipientName,
        RecipientsPhone: params.recipientPhone,
      });
    });

    it('omits Weight/VolumeGeneral entirely for the "Documents" cargo type (Nova Poshta rejects them with "VolumeWeight must be empty")', async () => {
      mockNovaPoshtaResponse([
        { Ref: 'waybill-ref', IntDocNumber: '20450000000000' },
      ]);

      await service.createWaybill('test-api-key', {
        ...params,
        cargoType: 'Documents',
      });

      const parsedBody = JSON.parse(
        (fetchMock.mock.calls[0] as [string, { body: string }])[1].body,
      ) as { methodProperties: Record<string, unknown> };
      expect(parsedBody.methodProperties.SeatsAmount).toBe('1');
      expect(parsedBody.methodProperties.Weight).toBeUndefined();
      expect(parsedBody.methodProperties.VolumeGeneral).toBeUndefined();
    });

    it('sends the codAmount as a cash-on-delivery BackwardDeliveryData entry', async () => {
      mockNovaPoshtaResponse([
        { Ref: 'waybill-ref', IntDocNumber: '20450000000000' },
      ]);

      await service.createWaybill('test-api-key', params);

      const parsedBody = JSON.parse(
        (fetchMock.mock.calls[0] as [string, { body: string }])[1].body,
      ) as { methodProperties: Record<string, unknown> };
      expect(parsedBody.methodProperties.BackwardDeliveryData).toEqual([
        { PayerType: 'Recipient', CargoType: 'Money', RedeliveryString: '200' },
      ]);
    });

    it('omits BackwardDeliveryData entirely when codAmount is null (fully prepaid order)', async () => {
      mockNovaPoshtaResponse([
        { Ref: 'waybill-ref', IntDocNumber: '20450000000000' },
      ]);

      await service.createWaybill('test-api-key', {
        ...params,
        codAmount: null,
      });

      const parsedBody = JSON.parse(
        (fetchMock.mock.calls[0] as [string, { body: string }])[1].body,
      ) as { methodProperties: Record<string, unknown> };
      expect(parsedBody.methodProperties.BackwardDeliveryData).toBeUndefined();
    });

    it('throws when Nova Poshta returns no waybill', async () => {
      mockNovaPoshtaResponse([]);

      await expect(
        service.createWaybill('test-api-key', params),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('updateWaybill', () => {
    const updateParams = {
      waybillRef: 'waybill-ref',
      senderCounterpartyRef: 'sender-counterparty-ref',
      senderContactPersonRef: 'sender-contact-ref',
      senderPhone: '380950000000',
      senderCityRef: 'sender-city-ref',
      senderAddressRef: 'sender-address-ref',
      cargoType: 'Parcel',
      serviceType: 'DoorsWarehouse',
      cost: 250,
      codAmount: 250,
      description: 'Updated order',
      recipientCityRef: 'recipient-city-ref',
      recipientAddressRef: 'recipient-warehouse-ref',
      recipientPhone: '380501234567',
    };

    it('sends the Ref and the safe editable subset of fields, without any recipient counterparty ref', async () => {
      mockNovaPoshtaResponse([{ Ref: 'waybill-ref' }]);

      await service.updateWaybill('test-api-key', updateParams);

      const parsedBody = JSON.parse(
        (fetchMock.mock.calls[0] as [string, { body: string }])[1].body,
      ) as {
        modelName: string;
        calledMethod: string;
        methodProperties: Record<string, unknown>;
      };
      expect(parsedBody.modelName).toBe('InternetDocument');
      expect(parsedBody.calledMethod).toBe('update');
      expect(parsedBody.methodProperties).toEqual({
        Ref: 'waybill-ref',
        PayerType: 'Recipient',
        PaymentMethod: 'Cash',
        CargoType: 'Parcel',
        ServiceType: 'DoorsWarehouse',
        SeatsAmount: '1',
        Weight: '0.5',
        VolumeGeneral: '0.0004',
        Cost: '250',
        Description: 'Updated order',
        Sender: updateParams.senderCounterpartyRef,
        ContactSender: updateParams.senderContactPersonRef,
        SendersPhone: updateParams.senderPhone,
        CitySender: updateParams.senderCityRef,
        SenderAddress: updateParams.senderAddressRef,
        CityRecipient: updateParams.recipientCityRef,
        RecipientAddress: updateParams.recipientAddressRef,
        RecipientsPhone: updateParams.recipientPhone,
        BackwardDeliveryData: [
          {
            PayerType: 'Recipient',
            CargoType: 'Money',
            RedeliveryString: '250',
          },
        ],
      });
    });

    it('omits BackwardDeliveryData entirely when codAmount is null (fully prepaid order)', async () => {
      mockNovaPoshtaResponse([{ Ref: 'waybill-ref' }]);

      await service.updateWaybill('test-api-key', {
        ...updateParams,
        codAmount: null,
      });

      const parsedBody = JSON.parse(
        (fetchMock.mock.calls[0] as [string, { body: string }])[1].body,
      ) as { methodProperties: Record<string, unknown> };
      expect(parsedBody.methodProperties.BackwardDeliveryData).toBeUndefined();
    });

    it('omits Weight/VolumeGeneral entirely for the "Documents" cargo type', async () => {
      mockNovaPoshtaResponse([{ Ref: 'waybill-ref' }]);

      await service.updateWaybill('test-api-key', {
        ...updateParams,
        cargoType: 'Documents',
      });

      const parsedBody = JSON.parse(
        (fetchMock.mock.calls[0] as [string, { body: string }])[1].body,
      ) as { methodProperties: Record<string, unknown> };
      expect(parsedBody.methodProperties.SeatsAmount).toBe('1');
      expect(parsedBody.methodProperties.Weight).toBeUndefined();
      expect(parsedBody.methodProperties.VolumeGeneral).toBeUndefined();
    });
  });

  describe('deleteWaybill', () => {
    it('sends DocumentRefs as an array containing the waybill ref', async () => {
      mockNovaPoshtaResponse([{ Ref: 'waybill-ref' }]);

      await service.deleteWaybill('test-api-key', 'waybill-ref');

      const parsedBody = JSON.parse(
        (fetchMock.mock.calls[0] as [string, { body: string }])[1].body,
      ) as {
        modelName: string;
        calledMethod: string;
        methodProperties: Record<string, unknown>;
      };
      expect(parsedBody.modelName).toBe('InternetDocument');
      expect(parsedBody.calledMethod).toBe('delete');
      expect(parsedBody.methodProperties).toEqual({
        DocumentRefs: ['waybill-ref'],
      });
    });
  });

  describe('getShipmentStatus', () => {
    it('returns the status and status code for the waybill number', async () => {
      mockNovaPoshtaResponse([{ StatusCode: '9', Status: 'Отримано' }]);

      const result = await service.getShipmentStatus(
        'test-api-key',
        '20450000000000',
      );

      expect(result).toEqual({ statusCode: '9', status: 'Отримано' });
    });

    it('throws when no tracking info is returned', async () => {
      mockNovaPoshtaResponse([]);

      await expect(
        service.getShipmentStatus('test-api-key', '20450000000000'),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('getShipmentStatuses', () => {
    it('sends one Documents array for all waybill numbers and maps results back by Number', async () => {
      mockNovaPoshtaResponse([
        { Number: '111', StatusCode: '7', Status: 'Прибув у відділення' },
        { Number: '222', StatusCode: '9', Status: 'Отримано' },
      ]);

      const result = await service.getShipmentStatuses('test-api-key', [
        '111',
        '222',
      ]);

      expect(result).toEqual([
        {
          waybillNumber: '111',
          statusCode: '7',
          status: 'Прибув у відділення',
        },
        { waybillNumber: '222', statusCode: '9', status: 'Отримано' },
      ]);
      const parsedBody = JSON.parse(
        (fetchMock.mock.calls[0] as [string, { body: string }])[1].body,
      ) as {
        modelName: string;
        calledMethod: string;
        methodProperties: Record<string, unknown>;
      };
      expect(parsedBody.modelName).toBe('TrackingDocument');
      expect(parsedBody.calledMethod).toBe('getStatusDocuments');
      expect(parsedBody.methodProperties).toEqual({
        Documents: [{ DocumentNumber: '111' }, { DocumentNumber: '222' }],
      });
    });

    it('omits an entry entirely when Nova Poshta has no result for that waybill number', async () => {
      mockNovaPoshtaResponse([
        { Number: '111', StatusCode: '7', Status: 'Прибув у відділення' },
      ]);

      const result = await service.getShipmentStatuses('test-api-key', [
        '111',
        'invalid-number',
      ]);

      expect(result).toEqual([
        {
          waybillNumber: '111',
          statusCode: '7',
          status: 'Прибув у відділення',
        },
      ]);
    });

    it('splits more than 50 waybill numbers into multiple chunked requests', async () => {
      const waybillNumbers = Array.from({ length: 75 }, (_, i) => String(i));
      mockNovaPoshtaResponse(
        waybillNumbers
          .slice(0, 50)
          .map((n) => ({ Number: n, StatusCode: '7', Status: 'X' })),
      );
      mockNovaPoshtaResponse(
        waybillNumbers
          .slice(50)
          .map((n) => ({ Number: n, StatusCode: '7', Status: 'X' })),
      );

      const result = await service.getShipmentStatuses(
        'test-api-key',
        waybillNumbers,
      );

      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(result).toHaveLength(75);
      const firstBody = JSON.parse(
        (fetchMock.mock.calls[0] as [string, { body: string }])[1].body,
      ) as { methodProperties: { Documents: unknown[] } };
      const secondBody = JSON.parse(
        (fetchMock.mock.calls[1] as [string, { body: string }])[1].body,
      ) as { methodProperties: { Documents: unknown[] } };
      expect(firstBody.methodProperties.Documents).toHaveLength(50);
      expect(secondBody.methodProperties.Documents).toHaveLength(25);
    });
  });

  describe('getWaybillLabel', () => {
    function mockLabelResponse(
      options: Partial<{
        ok: boolean;
        contentType: string | null;
        body: string;
      }>,
    ) {
      const body = options.body ?? '%PDF-1.7 fake label contents';
      fetchMock.mockResolvedValueOnce({
        ok: options.ok ?? true,
        headers: {
          get: () =>
            options.contentType === undefined
              ? 'application/pdf'
              : options.contentType,
        },
        arrayBuffer: () =>
          Promise.resolve(new TextEncoder().encode(body).buffer),
      });
    }

    it('fetches the 100x100 label by waybill number and returns it as a Buffer', async () => {
      mockLabelResponse({ body: '%PDF-1.7 fake label contents' });

      const result = await service.getWaybillLabel(
        'test-api-key',
        '20450000000000',
      );

      expect(result.toString('utf8')).toBe('%PDF-1.7 fake label contents');
      const url = (fetchMock.mock.calls[0] as [string])[0];
      expect(url).toBe(
        'https://my.novaposhta.ua/orders/printMarking100x100/orders[]/20450000000000/type/pdf/apiKey/test-api-key',
      );
    });

    it('throws BadGatewayException when the HTTP request itself fails', async () => {
      mockLabelResponse({ ok: false });

      await expect(
        service.getWaybillLabel('test-api-key', '20450000000000'),
      ).rejects.toThrow(BadGatewayException);
    });

    it('throws BadGatewayException when Nova Poshta silently returns the business-cabinet HTML (e.g. a bad api key)', async () => {
      mockLabelResponse({ contentType: 'text/html; charset=utf-8' });

      await expect(
        service.getWaybillLabel('test-api-key', '20450000000000'),
      ).rejects.toThrow(BadGatewayException);
    });

    it('throws BadGatewayException when Nova Poshta returns an empty body (e.g. an unknown waybill number)', async () => {
      mockLabelResponse({ body: '' });

      await expect(
        service.getWaybillLabel('test-api-key', '20450000000000'),
      ).rejects.toThrow(BadGatewayException);
    });
  });

  describe('scan sheets', () => {
    let fetchSpy: jest.SpyInstance;
    const scanSheets = new NovaPoshtaService();

    function respond(data: unknown[], errors: string[] = []) {
      fetchSpy.mockResolvedValue(
        new Response(
          JSON.stringify({
            success: errors.length === 0,
            data,
            errors,
            warnings: [],
          }),
        ),
      );
    }

    beforeEach(() => {
      fetchSpy = jest.spyOn(global, 'fetch');
    });

    afterEach(() => {
      fetchSpy.mockRestore();
    });

    it('returns the accepted documents and per-document errors', async () => {
      respond([
        {
          Ref: 'sheet',
          Number: '105-1',
          Data: {
            Success: [{ Ref: 'a' }],
            Errors: [{ Number: '204', Error: 'rejected' }],
          },
        },
      ]);

      await expect(
        scanSheets.createScanSheet('key', ['a', 'b']),
      ).resolves.toEqual({
        ref: 'sheet',
        number: '105-1',
        addedDocumentRefs: ['a'],
        errors: ['204: rejected'],
      });
    });

    it('treats every document as added when there are no details', async () => {
      respond([{ Ref: 'sheet', Number: '1' }]);

      await expect(
        scanSheets.createScanSheet('key', ['a']),
      ).resolves.toMatchObject({ addedDocumentRefs: ['a'] });
    });

    it('does not assume success when there is only a warning', async () => {
      respond([{ Ref: 'sheet', Number: '1', Warnings: ['skipped'] }]);

      await expect(
        scanSheets.createScanSheet('key', ['a']),
      ).resolves.toMatchObject({
        addedDocumentRefs: [],
        errors: ['skipped'],
      });
    });

    it.each([
      [[]],
      [[{ Ref: '', Number: '', Errors: ['refused'] }]],
      [[{ Ref: '', Number: '' }]],
    ])('rejects when no scan sheet is created: %j', async (data) => {
      respond(data);

      await expect(scanSheets.createScanSheet('key', ['a'])).rejects.toThrow(
        BadRequestException,
      );
    });

    it('maps the list', async () => {
      respond([
        { Ref: 'r', Number: 'n', DateTime: 'd', Count: '2', Printed: '1' },
        { Ref: 'r2', Number: 'n2', DateTime: 'd2', Printed: '0' },
      ]);

      await expect(scanSheets.getScanSheets('key')).resolves.toEqual([
        { ref: 'r', number: 'n', dateTime: 'd', count: 2, printed: true },
        { ref: 'r2', number: 'n2', dateTime: 'd2', count: 0, printed: false },
      ]);
    });

    it('tells a missing scan sheet apart from other failures', async () => {
      respond([{}]);
      await expect(scanSheets.scanSheetExists('key', 'r', 'c')).resolves.toBe(
        true,
      );

      respond([], ['ScanSheet not found']);
      await expect(scanSheets.scanSheetExists('key', 'r', 'c')).resolves.toBe(
        false,
      );

      respond([], ['API key expired']);
      await expect(scanSheets.scanSheetExists('key', 'r', 'c')).rejects.toThrow(
        'API key expired',
      );
    });

    it('returns removed documents and errors', async () => {
      respond([
        { DocumentRefs: { Success: [{ Ref: 'a' }], Errors: ['refused'] } },
      ]);
      await expect(
        scanSheets.removeScanSheetDocuments('key', 'r', ['a', 'b']),
      ).resolves.toEqual({
        removedDocumentRefs: ['a'],
        errors: ['refused'],
      });

      respond([]);
      await expect(
        scanSheets.removeScanSheetDocuments('key', 'r', ['a']),
      ).resolves.toEqual({ removedDocumentRefs: [], errors: [] });
    });

    it('fails a deletion that reports a per-item error', async () => {
      respond([{ Ref: 'r' }]);
      await expect(
        scanSheets.deleteScanSheet('key', 'r'),
      ).resolves.toBeUndefined();

      respond([{ Ref: 'r', Error: 'ScanSheet is invalid' }]);
      await expect(scanSheets.deleteScanSheet('key', 'r')).rejects.toThrow(
        'ScanSheet is invalid',
      );
    });

    it('downloads the PDF and rejects anything else', async () => {
      fetchSpy.mockResolvedValue(
        new Response('pdf', {
          headers: { 'content-type': 'application/pdf' },
        }),
      );
      await expect(scanSheets.getScanSheetPdf('key', 'r')).resolves.toEqual(
        Buffer.from('pdf'),
      );
      expect(fetchSpy).toHaveBeenCalledWith(
        'https://my.novaposhta.ua/scanSheet/printScanSheet/refs[]/r/type/pdf/apiKey/key',
      );

      fetchSpy.mockResolvedValue(new Response('<html></html>'));
      await expect(scanSheets.getScanSheetPdf('key', 'r')).rejects.toThrow(
        'did not return a PDF for this scan sheet',
      );
    });
  });
});
