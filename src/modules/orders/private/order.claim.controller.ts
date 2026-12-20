import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import type { User } from '@supabase/supabase-js';
import { CurrentUser } from '../../../shared/decorators/current.user.decorator';
import { RegisteredCustomerGuard } from '../../../shared/guards/registered.customer.guard';
import { ClaimOrderDto, OrderDto } from '../dto/order.dto';
import { OrderClaimService } from '../order.claim.service';

@ApiTags('Orders')
@ApiCookieAuth('access-token')
@UseGuards(RegisteredCustomerGuard)
@Controller('customers/me/claim-order')
export class PrivateOrderClaimController {
  constructor(private readonly claims: OrderClaimService) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Add an order made as a guest to my account',
    description:
      'The phone of my account must equal the contact phone of the order. Its requests, files, and conversations move too.',
  })
  @ApiOkResponse({ type: OrderDto })
  @ApiForbiddenResponse({ description: 'Guests cannot claim orders' })
  @ApiNotFoundResponse({
    description: 'No guest order with this number and my phone',
  })
  @ApiTooManyRequestsResponse({
    description: 'Five failed attempts within an hour',
  })
  claim(
    @CurrentUser() user: User,
    @Body() dto: ClaimOrderDto,
  ): Promise<OrderDto> {
    return this.claims.claim(user, dto.number);
  }
}
