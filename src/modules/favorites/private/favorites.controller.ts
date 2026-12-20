import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { User } from '@supabase/supabase-js';
import { CurrentUser } from '../../../shared/decorators/current.user.decorator';
import { RegisteredCustomerGuard } from '../../../shared/guards/registered.customer.guard';
import { StoreQueryDto } from '../../../shared/store/store.query.dto';
import { ProductCardDto } from '../../catalog/dto/product.card.dto';
import { FavoritesService } from '../favorites.service';

@ApiTags('Favorites')
@ApiCookieAuth('access-token')
@ApiForbiddenResponse({ description: 'Guests sign in to save favorites' })
@UseGuards(RegisteredCustomerGuard)
@Controller('customers/me/favorites')
export class PrivateFavoritesController {
  constructor(private readonly favoritesService: FavoritesService) {}

  @Get()
  @ApiOperation({ summary: 'List favorite products, newest first' })
  @ApiOkResponse({ type: [ProductCardDto] })
  list(
    @CurrentUser() user: User,
    @Query() query: StoreQueryDto,
  ): Promise<ProductCardDto[]> {
    return this.favoritesService.list(user, query.store);
  }

  @Put(':productId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Add a product to favorites (idempotent)' })
  @ApiNoContentResponse()
  add(
    @CurrentUser() user: User,
    @Param('productId', ParseUUIDPipe) productId: string,
  ): Promise<void> {
    return this.favoritesService.add(user, productId);
  }

  @Delete(':productId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove a product from favorites' })
  @ApiNoContentResponse()
  remove(
    @CurrentUser() user: User,
    @Param('productId', ParseUUIDPipe) productId: string,
  ): Promise<void> {
    return this.favoritesService.remove(user, productId);
  }
}
