"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.NovaPoshtaService = void 0;
exports.formatNovaPoshtaDate = formatNovaPoshtaDate;
const common_1 = require("@nestjs/common");
const NOVA_POSHTA_API_URL = 'https://api.novaposhta.ua/v2.0/json/';
const NOVA_POSHTA_LABEL_URL = 'https://my.novaposhta.ua/orders/printMarking100x100';
const NOVA_POSHTA_SCAN_SHEET_PRINT_URL = 'https://my.novaposhta.ua/scanSheet/printScanSheet';
const SCAN_SHEET_MODEL = 'ScanSheetGeneral';
const SCAN_SHEET_NOT_FOUND_MESSAGE = 'ScanSheet not found';
const POSTOMAT_WAREHOUSE_TYPE_DESCRIPTION = 'Поштомат';
function formatNovaPoshtaDate(date) {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Kiev',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
    }).formatToParts(date);
    const day = parts.find((part) => part.type === 'day').value;
    const month = parts.find((part) => part.type === 'month').value;
    const year = parts.find((part) => part.type === 'year').value;
    return `${day}.${month}.${year}`;
}
const WAYBILL_SEATS_AMOUNT = '1';
const WAYBILL_WEIGHT_KG = '0.5';
const WAYBILL_VOLUME_M3 = '0.0004';
const WAYBILL_STATUS_CHUNK_SIZE = 50;
let NovaPoshtaService = class NovaPoshtaService {
    async verifySender(apiKey) {
        const [counterparty] = await this.callMethod(apiKey, 'Counterparty', 'getCounterparties', { CounterpartyProperty: 'Sender', Page: '1' });
        if (!counterparty) {
            throw new common_1.BadRequestException('No sender counterparty found for this API key');
        }
        const [contactPerson] = await this.callMethod(apiKey, 'Counterparty', 'getCounterpartyContactPersons', { Ref: counterparty.Ref, Page: '1' });
        if (!contactPerson) {
            throw new common_1.BadRequestException('No contact person found for this counterparty');
        }
        return {
            counterpartyRef: counterparty.Ref,
            contactPersonRef: contactPerson.Ref,
            fullName: contactPerson.Description,
            phone: contactPerson.Phones,
        };
    }
    async searchCities(apiKey, query) {
        const [result] = await this.callMethod(apiKey, 'Address', 'searchSettlements', { CityName: query, Limit: '20' });
        return (result?.Addresses ?? []).map((address) => ({
            ref: address.DeliveryCity,
            description: address.Present,
        }));
    }
    async getWarehouseTypes(apiKey) {
        const types = await this.callMethod(apiKey, 'Address', 'getWarehouseTypes', {});
        return types.map((type) => ({
            ref: type.Ref,
            description: type.Description,
        }));
    }
    async getWarehouses(apiKey, cityRef, typeOfWarehouseRef) {
        const warehouses = await this.callMethod(apiKey, 'Address', 'getWarehouses', {
            CityRef: cityRef,
            ...(typeOfWarehouseRef && { TypeOfWarehouseRef: typeOfWarehouseRef }),
        });
        return warehouses.map((warehouse) => ({
            ref: warehouse.Ref,
            description: warehouse.Description,
        }));
    }
    async getStreets(apiKey, cityRef, query) {
        const streets = await this.callMethod(apiKey, 'Address', 'getStreet', { CityRef: cityRef, ...(query && { FindByString: query }) });
        return streets.map((street) => ({
            ref: street.Ref,
            description: street.Description,
        }));
    }
    async getPostomats(apiKey, cityRef) {
        const types = await this.getWarehouseTypes(apiKey);
        const postomatType = types.find((type) => type.description === POSTOMAT_WAREHOUSE_TYPE_DESCRIPTION);
        if (!postomatType) {
            throw new common_1.BadRequestException('Could not resolve the Nova Poshta postomat warehouse type');
        }
        return this.getWarehouses(apiKey, cityRef, postomatType.ref);
    }
    async createWaybill(apiKey, params) {
        const [result] = await this.callMethod(apiKey, 'InternetDocument', 'save', {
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
            throw new common_1.BadRequestException('Nova Poshta did not return a waybill');
        }
        return { waybillNumber: result.IntDocNumber, waybillRef: result.Ref };
    }
    async updateWaybill(apiKey, params) {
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
    async deleteWaybill(apiKey, waybillRef) {
        await this.callMethod(apiKey, 'InternetDocument', 'delete', {
            DocumentRefs: [waybillRef],
        });
    }
    async getWaybillLabel(apiKey, waybillNumber) {
        return this.fetchPdf(`${NOVA_POSHTA_LABEL_URL}/orders[]/${encodeURIComponent(waybillNumber)}` +
            `/type/pdf/apiKey/${encodeURIComponent(apiKey)}`, 'label for this waybill');
    }
    async createScanSheet(apiKey, documentRefs) {
        const [result] = await this.callMethod(apiKey, SCAN_SHEET_MODEL, 'insertDocuments', { DocumentRefs: documentRefs, Date: formatNovaPoshtaDate(new Date()) });
        if (!result) {
            throw new common_1.BadRequestException('Nova Poshta did not return a scan sheet');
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
            throw new common_1.BadRequestException(errors[0] ?? 'Nova Poshta did not create a scan sheet');
        }
        return {
            ref: result.Ref,
            number: result.Number,
            addedDocumentRefs: succeeded.length === 0 && errors.length === 0
                ? documentRefs
                : succeeded,
            errors,
        };
    }
    async getScanSheets(apiKey) {
        const scanSheets = await this.callMethod(apiKey, SCAN_SHEET_MODEL, 'getScanSheetList', {});
        return scanSheets.map((scanSheet) => ({
            ref: scanSheet.Ref,
            number: scanSheet.Number,
            dateTime: scanSheet.DateTime,
            count: Number(scanSheet.Count ?? 0),
            printed: scanSheet.Printed === '1',
        }));
    }
    async scanSheetExists(apiKey, ref, counterpartyRef) {
        try {
            await this.callMethod(apiKey, SCAN_SHEET_MODEL, 'getScanSheet', {
                Ref: ref,
                CounterpartyRef: counterpartyRef,
            });
        }
        catch (error) {
            if (error instanceof common_1.BadRequestException &&
                error.message === SCAN_SHEET_NOT_FOUND_MESSAGE) {
                return false;
            }
            throw error;
        }
        return true;
    }
    async removeScanSheetDocuments(apiKey, ref, documentRefs) {
        const [result] = await this.callMethod(apiKey, SCAN_SHEET_MODEL, 'removeDocuments', {
            Ref: ref,
            DocumentRefs: documentRefs,
        });
        return {
            removedDocumentRefs: (result?.DocumentRefs?.Success ?? []).map((document) => document.Ref),
            errors: this.toErrorMessages(result?.DocumentRefs?.Errors ?? []),
        };
    }
    async deleteScanSheet(apiKey, ref) {
        const results = await this.callMethod(apiKey, SCAN_SHEET_MODEL, 'deleteScanSheet', { ScanSheetRefs: [ref] });
        const failure = results.find((result) => result.Error);
        if (failure) {
            throw new common_1.BadRequestException(failure.Error);
        }
    }
    async getScanSheetPdf(apiKey, ref) {
        return this.fetchPdf(`${NOVA_POSHTA_SCAN_SHEET_PRINT_URL}/refs[]/${encodeURIComponent(ref)}` +
            `/type/pdf/apiKey/${encodeURIComponent(apiKey)}`, 'PDF for this scan sheet');
    }
    async getShipmentStatus(apiKey, waybillNumber) {
        const [result] = await this.callMethod(apiKey, 'TrackingDocument', 'getStatusDocuments', {
            Documents: [{ DocumentNumber: waybillNumber }],
        });
        if (!result) {
            throw new common_1.BadRequestException('No tracking info found for this waybill number');
        }
        return { statusCode: result.StatusCode, status: result.Status };
    }
    async getShipmentStatuses(apiKey, waybillNumbers) {
        const chunks = [];
        for (let i = 0; i < waybillNumbers.length; i += WAYBILL_STATUS_CHUNK_SIZE) {
            chunks.push(waybillNumbers.slice(i, i + WAYBILL_STATUS_CHUNK_SIZE));
        }
        const chunkResults = await Promise.all(chunks.map((chunk) => this.callMethod(apiKey, 'TrackingDocument', 'getStatusDocuments', { Documents: chunk.map((number) => ({ DocumentNumber: number })) })));
        return chunkResults.flat().map((result) => ({
            waybillNumber: result.Number,
            statusCode: result.StatusCode,
            status: result.Status,
        }));
    }
    async fetchPdf(url, subject) {
        const response = await fetch(url);
        if (!response.ok) {
            throw new common_1.BadGatewayException('Nova Poshta print service request failed');
        }
        const contentType = response.headers.get('content-type') ?? '';
        const buffer = Buffer.from(await response.arrayBuffer());
        if (!contentType.includes('application/pdf') || buffer.length === 0) {
            throw new common_1.BadGatewayException(`Nova Poshta did not return a ${subject}`);
        }
        return buffer;
    }
    toErrorMessages(errors) {
        return errors.map((error) => {
            if (typeof error === 'string') {
                return error;
            }
            return [error.Number, error.Error].filter(Boolean).join(': ');
        });
    }
    buildDimensions(cargoType) {
        if (cargoType === 'Documents') {
            return { SeatsAmount: WAYBILL_SEATS_AMOUNT };
        }
        return {
            SeatsAmount: WAYBILL_SEATS_AMOUNT,
            Weight: WAYBILL_WEIGHT_KG,
            VolumeGeneral: WAYBILL_VOLUME_M3,
        };
    }
    buildBackwardDeliveryData(codAmount) {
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
    async callMethod(apiKey, modelName, calledMethod, methodProperties) {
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
            throw new common_1.BadRequestException('Nova Poshta API request failed');
        }
        const result = (await response.json());
        if (!result.success) {
            throw new common_1.BadRequestException(result.errors[0] ?? 'Nova Poshta API returned an error');
        }
        return result.data;
    }
};
exports.NovaPoshtaService = NovaPoshtaService;
exports.NovaPoshtaService = NovaPoshtaService = __decorate([
    (0, common_1.Injectable)()
], NovaPoshtaService);
//# sourceMappingURL=nova-poshta.service.js.map