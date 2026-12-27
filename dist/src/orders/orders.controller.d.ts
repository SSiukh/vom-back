import { StreamableFile } from '@nestjs/common';
import { OrdersService } from './orders.service';
import { CreateOrderDto } from './dto/create-order.dto';
import { UpdateOrderDto } from './dto/update-order.dto';
import { SetOrderStatusFlagsDto } from './dto/set-order-status-flags.dto';
import { OrderResponseDto } from './dto/order-response.dto';
import { BulkSyncStatusResponseDto } from './dto/bulk-sync-status-response.dto';
import { ListOrdersQueryDto } from './dto/list-orders-query.dto';
import { ListOrdersResponseDto } from './dto/list-orders-response.dto';
export declare class OrdersController {
    private readonly ordersService;
    constructor(ordersService: OrdersService);
    create(dto: CreateOrderDto): Promise<OrderResponseDto>;
    findAll(query: ListOrdersQueryDto): Promise<ListOrdersResponseDto>;
    findOne(id: string): Promise<OrderResponseDto>;
    syncAllStatuses(): Promise<BulkSyncStatusResponseDto>;
    update(id: string, dto: UpdateOrderDto): Promise<OrderResponseDto>;
    syncStatus(id: string): Promise<OrderResponseDto>;
    getLabel(id: string): Promise<StreamableFile>;
    setStatusFlags(id: string, dto: SetOrderStatusFlagsDto): Promise<OrderResponseDto>;
    remove(id: string): Promise<void>;
}
