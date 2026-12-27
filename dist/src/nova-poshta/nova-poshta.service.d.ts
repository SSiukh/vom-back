export declare function formatNovaPoshtaDate(date: Date): string;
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
export declare class NovaPoshtaService {
    verifySender(apiKey: string): Promise<SenderVerificationResult>;
    searchCities(apiKey: string, query: string): Promise<AddressOption[]>;
    getWarehouseTypes(apiKey: string): Promise<AddressOption[]>;
    getWarehouses(apiKey: string, cityRef: string, typeOfWarehouseRef?: string): Promise<AddressOption[]>;
    getStreets(apiKey: string, cityRef: string, query?: string): Promise<AddressOption[]>;
    getPostomats(apiKey: string, cityRef: string): Promise<AddressOption[]>;
    createWaybill(apiKey: string, params: CreateWaybillParams): Promise<WaybillResult>;
    updateWaybill(apiKey: string, params: UpdateWaybillParams): Promise<void>;
    deleteWaybill(apiKey: string, waybillRef: string): Promise<void>;
    getWaybillLabel(apiKey: string, waybillNumber: string): Promise<Buffer>;
    createScanSheet(apiKey: string, documentRefs: string[]): Promise<ScanSheetInsertResult>;
    getScanSheets(apiKey: string): Promise<ScanSheetSummary[]>;
    scanSheetExists(apiKey: string, ref: string, counterpartyRef: string): Promise<boolean>;
    removeScanSheetDocuments(apiKey: string, ref: string, documentRefs: string[]): Promise<ScanSheetRemoveResult>;
    deleteScanSheet(apiKey: string, ref: string): Promise<void>;
    getScanSheetPdf(apiKey: string, ref: string): Promise<Buffer>;
    getShipmentStatus(apiKey: string, waybillNumber: string): Promise<ShipmentStatus>;
    getShipmentStatuses(apiKey: string, waybillNumbers: string[]): Promise<BulkShipmentStatus[]>;
    private fetchPdf;
    private toErrorMessages;
    private buildDimensions;
    private buildBackwardDeliveryData;
    private callMethod;
}
