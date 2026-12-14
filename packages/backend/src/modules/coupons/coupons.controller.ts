import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ParseUUIDPipe } from '../shared/validation/parse-uuid.pipe';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { CouponsService } from './coupons.service';
import { CreateCouponDto, ListCouponsQueryDto, UpdateCouponDto } from './dto/coupon.dto';

@ApiTags('admin-coupons')
@Controller('admin/coupons')
@UseGuards(RolesGuard)
@Roles('ADMIN')
export class AdminCouponsController {
  constructor(private readonly coupons: CouponsService) {}

  @Get()
  findAll() {
    return this.coupons.findAllAdmin();
  }

  @Post()
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateCouponDto) {
    return this.coupons.create(user.userId, dto);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCouponDto,
  ) {
    return this.coupons.update(user.userId, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.coupons.remove(user.userId, id);
  }
}

@ApiTags('coupons')
@Controller('coupons')
export class CouponsController {
  constructor(private readonly coupons: CouponsService) {}

  @Get()
  list(@Query() query: ListCouponsQueryDto) {
    return this.coupons.listActive(query);
  }

  @Post(':id/share')
  share(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.coupons.share(user.userId, id);
  }
}
