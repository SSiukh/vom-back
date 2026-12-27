import {
  BadGatewayException,
  BadRequestException,
  Injectable,
} from '@nestjs/common';

const NOVA_POSHTA_API_URL = 'https://api.novaposhta.ua/v2.0/json/';
const NOVA_POSHTA_LABEL_URL =
  'https://my.novaposhta.ua/orders/printMarking100x100';
const NOVA_POSHTA_SCAN_SHEET_PRINT_URL =
  'https://my.novaposhta.ua/scanSheet/printScanSheet';
const SCAN_SHEET_MODEL = 'ScanSheetGeneral';
const SCAN_SHEET_NOT_FOUND_MESSAGE = 'ScanSheet not found';
const POSTOMAT_WAREHOUSE_TYPE_DESCRIPTION = 'Поштомат';

export function formatNovaPoshtaDate(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Kiev',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts(date);
  const day = parts.find((part) => part.type === 'day')!.value;
  const month = parts.find((part) => part.type === 'month')!.value;
  const year = parts.find((part) => part.type === 'year')!.value;

  return `${day}.${month}.${year}`;
}

interface NovaPoshtaResponse<T> {
  success: boolean;
  data: T[];
  errors: string[];
  warnings: string[];
}

interface CounterpartyResult {
  Ref: string;
}

interface ContactPersonResult {
  Ref: string;
  Description: string;
  Phones: string;
}

interface RefDescriptionResult {
  Ref: string;
  Description: string;
}

interface SettlementAddressResult {
  Present: string;
  DeliveryCity: string;
}

interface SettlementSearchResult {
  TotalCount: number;
  Addresses: SettlementAddressResult[];
}

export interface SenderVerificationResult {
  counterpartyRef: string;
  contactPersonRef: string;
  fullName: string;
  phone: string;
}

export interface AddressOption {
  ref: string;
  description: string;
}

export interface CreateWaybillParams {
  senderCounterpartyRef: string;
  senderContactPersonRef: string;
  senderPhone: string;
  senderCityRef: string;
  senderAddressRef: string;
  cargoType: string;
  serviceType: string;
  cost: number;
  codAmount: number | null;
  description: string;
  recipientCityRef: string;
  recipientAddressRef: string;
  recipientName: string;
  recipientPhone: string;
}

export interface WaybillResult {
  waybillNumber: string;
  waybillRef: string;
}

export interface UpdateWaybillParams {
  waybillRef: string;
  senderCounterpartyRef: string;
  senderContactPersonRef: string;
  senderPhone: string;
  senderCityRef: string;
  senderAddressRef: string;
  cargoType: string;
  serviceType: string;
  cost: number;
  codAmount: number | null;
  description: string;
  recipientCityRef: string;
  recipientAddressRef: string;
  recipientPhone: string;
}

export interface ShipmentStatus {
  statusCode: string;
  status: string;
}

export interface BulkShipmentStatus {
  waybillNumber: string;
  statusCode: string;
  status: string;
}

export interface ScanSheetSummary {
  ref: string;
  number: string;
  dateTime: string;
  count: number;
  printed: boolean;
}

export interface ScanSheetInsertResult {
  ref: string;
  number: string;
  addedDocumentRefs: string[];
  errors: string[];
}

export interface ScanSheetRemoveResult {
  removedDocumentRefs: string[];
  errors: string[];
}

type ScanSheetError = string | { Error?: string; Number?: string };

interface ScanSheetInsertData {
  Errors?: ScanSheetError[];
  Warnings?: ScanSheetError[];
  Success?: { Ref: string }[];
}

interface ScanSheetInsertResponse extends ScanSheetInsertData {
  Ref: string;
  Number: string;
  Data?: ScanSheetInsertData | null;
}

const WAYBILL_SEATS_AMOUNT = '1';
const WAYBILL_WEIGHT_KG = '0.5';
const WAYBILL_VOLUME_M3 = '0.0004';
const WAYBILL_STATUS_CHUNK_SIZE = 50;

@Injectable()
export class NovaPoshtaService {
  async verifySender(apiKey: string): Promise<SenderVerificationResult> {
    const [counterparty] = await this.callMethod<CounterpartyResult>(
      apiKey,
      'Counterparty',
      'getCounterparties',
      { CounterpartyProperty: 'Sender', Page: '1' },
    );

    if (!counterparty) {
      throw new BadRequestException(
        'No sender counterparty found for this API key',
      );
    }

    const [contactPerson] = await this.callMethod<ContactPersonResult>(
      apiKey,
      'Counterparty',
      'getCounterpartyContactPersons',
      { Ref: counterparty.Ref, Page: '1' },
    );

    if (!contactPerson) {
      throw new BadRequestException(
        'No contact person found for this counterparty',
      );
    }

    return {
      counterpartyRef: counterparty.Ref,
      contactPersonRef: contactPerson.Ref,
      fullName: contactPerson.Description,
      phone: contactPerson.Phones,
    };
  }

  async searchCities(apiKey: string, query: string): Promise<AddressOption[]> {
    const [result] = await this.callMethod<SettlementSearchResult>(
      apiKey,
      'Address',
      'searchSettlements',
      { CityName: query, Limit: '20' },
    );

    return (result?.Addresses ?? []).map((address) => ({
      ref: address.DeliveryCity,
      description: address.Present,
    }));
  }

  async getWarehouseTypes(apiKey: string): Promise<AddressOption[]> {
    const types = await this.callMethod<RefDescriptionResult>(
      apiKey,
      'Address',
      'getWarehouseTypes',
      {},
    );

    return types.map((type) => ({
      ref: type.Ref,
      description: type.Description,
    }));
  }

  async getWarehouses(
    apiKey: string,
    cityRef: string,
    typeOfWarehouseRef?: string,
  ): Promise<AddressOption[]> {
    const warehouses = await this.callMethod<RefDescriptionResult>(
      apiKey,
      'Address',
      'getWarehouses',
      {
        CityRef: cityRef,
        ...(typeOfWarehouseRef && { TypeOfWarehouseRef: typeOfWarehouseRef }),
      },
    );

    return warehouses.map((warehouse) => ({
      ref: warehouse.Ref,
      description: warehouse.Description,
    }));
  }

  async getStreets(
    apiKey: string,
    cityRef: string,
    query?: string,
  ): Promise<AddressOption[]> {
    const streets = await this.callMethod<RefDescriptionResult>(
      apiKey,
      'Address',
      'getStreet',
      { CityRef: cityRef, ...(query && { FindByString: query }) },
    );

    return streets.map((street) => ({
      ref: street.Ref,
      description: street.Description,
    }));
  }

  async getPostomats(
    apiKey: string,
    cityRef: string,
  ): Promise<AddressOption[]> {
    const types = await this.getWarehouseTypes(apiKey);
    const postomatType = types.find(
      (type) => type.description === POSTOMAT_WAREHOUSE_TYPE_DESCRIPTION,
    );

    if (!postomatType) {
      throw new BadRequestException(
        'Could not resolve the Nova Poshta postomat warehouse type',
      );
    }

    return this.getWarehouses(apiKey, cityRef, postomatType.ref);
  }

  async createWaybill(
    apiKey: string,
    params: CreateWaybillParams,
  ): Promise<WaybillResult> {
    const [result] = await this.callMethod<{
      Ref: string;
      IntDocNumber: string;
    }>(apiKey, 'InternetDocument', 'save', {
      DateTime: formatNovaPoshtaDate(new Date()),
      PayerType: 'Recipient',
      PaymentMethod: 'Cash',
      CargoType: params.cargoType,
      ServiceType: params.serviceType,
      ...this.buildDimensions(params.cargoType),
      Cost: String(params.cost),
      Description: params.description,
      Sender: params.senderCounterpartyRef,
      ContactSender: params.senderContactPersonRef,
      SendersPhone: params.senderPhone,
      CitySender: params.senderCityRef,
      SenderAddress: params.senderAddressRef,
      NewAddress: '1',
      CityRecipient: params.recipientCityRef,
      RecipientAddress: params.recipientAddressRef,
      RecipientName: params.recipientName,
      RecipientsPhone: params.recipientPhone,
      ...this.buildBackwardDeliveryData(params.codAmount),
    });

    if (!result) {
      throw new BadRequestException('Nova Poshta did not return a waybill');
    }

    return { waybillNumber: result.IntDocNumber, waybillRef: result.Ref };
  }

  async updateWaybill(
    apiKey: string,
    params: UpdateWaybillParams,
  ): Promise<void> {
    await this.callMethod(apiKey, 'InternetDocument', 'update', {
      Ref: params.waybillRef,
      PayerType: 'Recipient',
      PaymentMethod: 'Cash',
      CargoType: params.cargoType,
      ServiceType: params.serviceType,
      ...this.buildDimensions(params.cargoType),
      Cost: String(params.cost),
      Description: params.description,
      Sender: params.senderCounterpartyRef,
      ContactSender: params.senderContactPersonRef,
      SendersPhone: params.senderPhone,
      CitySender: params.senderCityRef,
      SenderAddress: params.senderAddressRef,
      CityRecipient: params.recipientCityRef,
      RecipientAddress: params.recipientAddressRef,
      RecipientsPhone: params.recipientPhone,
      ...this.buildBackwardDeliveryData(params.codAmount),
    });
  }

  async deleteWaybill(apiKey: string, waybillRef: string): Promise<void> {
    await this.callMethod(apiKey, 'InternetDocument', 'delete', {
      DocumentRefs: [waybillRef],
    });
  }

  async getWaybillLabel(
    apiKey: string,
    waybillNumber: string,
  ): Promise<Buffer> {
    return this.fetchPdf(
      `${NOVA_POSHTA_LABEL_URL}/orders[]/${encodeURIComponent(waybillNumber)}` +
        `/type/pdf/apiKey/${encodeURIComponent(apiKey)}`,
      'label for this waybill',
    );
  }

  async createScanSheet(
    apiKey: string,
    documentRefs: string[],
  ): Promise<ScanSheetInsertResult> {
    const [result] = await this.callMethod<ScanSheetInsertResponse>(
      apiKey,
      SCAN_SHEET_MODEL,
      'insertDocuments',
      { DocumentRefs: documentRefs, Date: formatNovaPoshtaDate(new Date()) },
    );

    if (!result) {
      throw new BadRequestException('Nova Poshta did not return a scan sheet');
    }

    const errors = this.toErrorMessages([
      ...(result.Errors ?? []),
      ...(result.Data?.Errors ?? []),
      ...(result.Warnings ?? []),
      ...(result.Data?.Warnings ?? []),
    ]);
    const succeeded = [
      ...(result.Success ?? []),
      ...(result.Data?.Success ?? []),
    ].map((document) => document.Ref);

    if (!result.Ref) {
      throw new BadRequestException(
        errors[0] ?? 'Nova Poshta did not create a scan sheet',
      );
    }

    return {
      ref: result.Ref,
      number: result.Number,
      addedDocumentRefs:
        succeeded.length === 0 && errors.length === 0
          ? documentRefs
          : succeeded,
      errors,
    };
  }

  async getScanSheets(apiKey: string): Promise<ScanSheetSummary[]> {
    const scanSheets = await this.callMethod<{
      Ref: string;
      Number: string;
      DateTime: string;
      Count?: string;
      Printed: string;
    }>(apiKey, SCAN_SHEET_MODEL, 'getScanSheetList', {});

    return scanSheets.map((scanSheet) => ({
      ref: scanSheet.Ref,
      number: scanSheet.Number,
      dateTime: scanSheet.DateTime,
      count: Number(scanSheet.Count ?? 0),
      printed: scanSheet.Printed === '1',
    }));
  }

  async scanSheetExists(
    apiKey: string,
    ref: string,
    counterpartyRef: string,
  ): Promise<boolean> {
    try {
      await this.callMethod(apiKey, SCAN_SHEET_MODEL, 'getScanSheet', {
        Ref: ref,
        CounterpartyRef: counterpartyRef,
      });
    } catch (error) {
      if (
        error instanceof BadRequestException &&
        error.message === SCAN_SHEET_NOT_FOUND_MESSAGE
      ) {
        return false;
      }
      throw error;
    }

    return true;
  }

  async removeScanSheetDocuments(
    apiKey: string,
    ref: string,
    documentRefs: string[],
  ): Promise<ScanSheetRemoveResult> {
    const [result] = await this.callMethod<{
      DocumentRefs?: {
        Errors?: ScanSheetError[];
        Success?: { Ref: string }[];
      };
    }>(apiKey, SCAN_SHEET_MODEL, 'removeDocuments', {
      Ref: ref,
      DocumentRefs: documentRefs,
    });

    return {
      removedDocumentRefs: (result?.DocumentRefs?.Success ?? []).map(
        (document) => document.Ref,
      ),
      errors: this.toErrorMessages(result?.DocumentRefs?.Errors ?? []),
    };
  }

  async deleteScanSheet(apiKey: string, ref: string): Promise<void> {
    const results = await this.callMethod<{ Error?: string }>(
      apiKey,
      SCAN_SHEET_MODEL,
      'deleteScanSheet',
      { ScanSheetRefs: [ref] },
    );
    const failure = results.find((result) => result.Error);

    if (failure) {
      throw new BadRequestException(failure.Error);
    }
  }

  async getScanSheetPdf(apiKey: string, ref: string): Promise<Buffer> {
    return this.fetchPdf(
      `${NOVA_POSHTA_SCAN_SHEET_PRINT_URL}/refs[]/${encodeURIComponent(ref)}` +
        `/type/pdf/apiKey/${encodeURIComponent(apiKey)}`,
      'PDF for this scan sheet',
    );
  }

  async getShipmentStatus(
    apiKey: string,
    waybillNumber: string,
  ): Promise<ShipmentStatus> {
    const [result] = await this.callMethod<{
      StatusCode: string;
      Status: string;
    }>(apiKey, 'TrackingDocument', 'getStatusDocuments', {
      Documents: [{ DocumentNumber: waybillNumber }],
    });

    if (!result) {
      throw new BadRequestException(
        'No tracking info found for this waybill number',
      );
    }

    return { statusCode: result.StatusCode, status: result.Status };
  }

  async getShipmentStatuses(
    apiKey: string,
    waybillNumbers: string[],
  ): Promise<BulkShipmentStatus[]> {
    const chunks: string[][] = [];
    for (let i = 0; i < waybillNumbers.length; i += WAYBILL_STATUS_CHUNK_SIZE) {
      chunks.push(waybillNumbers.slice(i, i + WAYBILL_STATUS_CHUNK_SIZE));
    }

    const chunkResults = await Promise.all(
      chunks.map((chunk) =>
        this.callMethod<{ Number: string; StatusCode: string; Status: string }>(
          apiKey,
          'TrackingDocument',
          'getStatusDocuments',
          { Documents: chunk.map((number) => ({ DocumentNumber: number })) },
        ),
      ),
    );

    return chunkResults.flat().map((result) => ({
      waybillNumber: result.Number,
      statusCode: result.StatusCode,
      status: result.Status,
    }));
  }

  private async fetchPdf(url: string, subject: string): Promise<Buffer> {
    const response = await fetch(url);

    if (!response.ok) {
      throw new BadGatewayException('Nova Poshta print service request failed');
    }

    const contentType = response.headers.get('content-type') ?? '';
    const buffer = Buffer.from(await response.arrayBuffer());

    if (!contentType.includes('application/pdf') || buffer.length === 0) {
      throw new BadGatewayException(`Nova Poshta did not return a ${subject}`);
    }

    return buffer;
  }

  private toErrorMessages(errors: ScanSheetError[]): string[] {
    return errors.map((error) => {
      if (typeof error === 'string') {
        return error;
      }

      return [error.Number, error.Error].filter(Boolean).join(': ');
    });
  }

  private buildDimensions(cargoType: string): {
    SeatsAmount: string;
    Weight?: string;
    VolumeGeneral?: string;
  } {
    if (cargoType === 'Documents') {
      return { SeatsAmount: WAYBILL_SEATS_AMOUNT };
    }

    return {
      SeatsAmount: WAYBILL_SEATS_AMOUNT,
      Weight: WAYBILL_WEIGHT_KG,
      VolumeGeneral: WAYBILL_VOLUME_M3,
    };
  }

  private buildBackwardDeliveryData(codAmount: number | null): {
    BackwardDeliveryData?: {
      PayerType: string;
      CargoType: string;
      RedeliveryString: string;
    }[];
  } {
    if (codAmount === null) {
      return {};
    }

    return {
      BackwardDeliveryData: [
        {
          PayerType: 'Recipient',
          CargoType: 'Money',
          RedeliveryString: String(codAmount),
        },
      ],
    };
  }

  private async callMethod<T>(
    apiKey: string,
    modelName: string,
    calledMethod: string,
    methodProperties: Record<string, unknown>,
  ): Promise<T[]> {
    const response = await fetch(NOVA_POSHTA_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        apiKey,
        modelName,
        calledMethod,
        methodProperties,
      }),
    });

    if (!response.ok) {
      throw new BadRequestException('Nova Poshta API request failed');
    }

    const result = (await response.json()) as NovaPoshtaResponse<T>;
    if (!result.success) {
      throw new BadRequestException(
        result.errors[0] ?? 'Nova Poshta API returned an error',
      );
    }

    return result.data;
  }
}
