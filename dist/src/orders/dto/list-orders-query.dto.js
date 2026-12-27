"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ListOrdersQueryDto = void 0;
const swagger_1 = require("@nestjs/swagger");
const class_transformer_1 = require("class-transformer");
const class_validator_1 = require("class-validator");
const MAX_PAGE_SIZE = 100;
class ListOrdersQueryDto {
    page;
    pageSize;
    dateFrom;
    dateTo;
    productTypeId;
    senderId;
    shipmentStatusId;
    scanSheetRef;
    search;
}
exports.ListOrdersQueryDto = ListOrdersQueryDto;
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: 1 }),
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], ListOrdersQueryDto.prototype, "page", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: 10 }),
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(MAX_PAGE_SIZE),
    __metadata("design:type", Number)
], ListOrdersQueryDto.prototype, "pageSize", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'Дата створення від (ISO)' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsDateString)(),
    __metadata("design:type", String)
], ListOrdersQueryDto.prototype, "dateFrom", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'Дата створення до (ISO)' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsDateString)(),
    __metadata("design:type", String)
], ListOrdersQueryDto.prototype, "dateTo", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        description: 'Фільтр за типом товару — замовлення, що містять хоча б одну позицію цього типу',
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsMongoId)(),
    __metadata("design:type", String)
], ListOrdersQueryDto.prototype, "productTypeId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        description: 'Фільтр за відправником (id з GET /senders)',
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsMongoId)(),
    __metadata("design:type", String)
], ListOrdersQueryDto.prototype, "senderId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        description: 'Фільтр за статусом відправлення — id з GET /dictionaries/shipment-statuses, або "none" для замовлень без статусу',
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.Matches)(/^(none|[0-9a-fA-F]{24})$/, {
        message: 'shipmentStatusId має бути валідним id або значенням "none"',
    }),
    __metadata("design:type", String)
], ListOrdersQueryDto.prototype, "shipmentStatusId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        description: 'Фільтр за реєстром — ref з GET /scan-sheets, або "none" для замовлень поза реєстрами',
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.Matches)(/^(none|[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})$/, { message: 'scanSheetRef має бути валідним ref або значенням "none"' }),
    __metadata("design:type", String)
], ListOrdersQueryDto.prototype, "scanSheetRef", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        description: 'Пошук за номером накладної або ПІБ отримувача (без урахування регістру; кілька слів — усі мають знайтись)',
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    (0, class_validator_1.MaxLength)(100),
    __metadata("design:type", String)
], ListOrdersQueryDto.prototype, "search", void 0);
//# sourceMappingURL=list-orders-query.dto.js.map