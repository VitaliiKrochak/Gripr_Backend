import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { User } from '@supabase/supabase-js';
import { CurrentUser } from '../../../shared/decorators/current.user.decorator';
import { RegisteredCustomerGuard } from '../../../shared/guards/registered.customer.guard';
import { CustomerDto, MergeGuestDto, UpdateCustomerDto } from '../customer.dto';
import { CustomersService } from '../customers.service';

@ApiTags('Customer profile')
@ApiCookieAuth('access-token')
@Controller('customers/me')
export class PrivateCustomersController {
  constructor(private readonly customersService: CustomersService) {}

  @Get()
  @ApiOperation({
    summary: 'Get the current customer profile (created on first call)',
  })
  @ApiOkResponse({ type: CustomerDto })
  getMe(@CurrentUser() user: User): Promise<CustomerDto> {
    return this.customersService.ensure(user);
  }

  @Post('merge-guest')
  @UseGuards(RegisteredCustomerGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Move the data of my guest session to my account',
    description:
      'Call it right after signing in. Moves the cart, orders, requests, files, and conversations. Repeating it changes nothing.',
  })
  @ApiOkResponse({ type: CustomerDto })
  @ApiForbiddenResponse({ description: 'A guest cannot receive the data' })
  @ApiConflictResponse({
    description: 'The guest session was moved to another account',
  })
  mergeGuest(
    @CurrentUser() user: User,
    @Body() dto: MergeGuestDto,
  ): Promise<CustomerDto> {
    return this.customersService.mergeGuest(user, dto.guestAccessToken);
  }

  @Patch()
  @UseGuards(RegisteredCustomerGuard)
  @ApiOperation({ summary: 'Update the current customer profile' })
  @ApiOkResponse({ type: CustomerDto })
  @ApiForbiddenResponse({ description: 'Guests have no profile' })
  updateMe(
    @CurrentUser() user: User,
    @Body() dto: UpdateCustomerDto,
  ): Promise<CustomerDto> {
    return this.customersService.update(user, dto);
  }
}
