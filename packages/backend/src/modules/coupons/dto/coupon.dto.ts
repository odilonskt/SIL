import { Type } from 'class-transformer';
import {
  IsDate,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { CouponKind, CouponStatus, Marketplace } from '../../../../generated/prisma/client';

const MAX_COUPON_VALUE = 10_000_000;
const HTTPS_URL = { protocols: ['https'], require_protocol: true };

export class CreateCouponDto {
  @IsEnum(Marketplace)
  marketplace: Marketplace;

  @IsString()
  @MinLength(1)
  @MaxLength(64)
  code: string;

  @IsString()
  @MinLength(1)
  @MaxLength(120)
  title: string;

  @IsEnum(CouponKind)
  kind: CouponKind;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(MAX_COUPON_VALUE)
  value?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(MAX_COUPON_VALUE)
  minOrderValue?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  terms?: string;

  @IsUrl(HTTPS_URL)
  @MaxLength(2048)
  targetUrl: string;

  @Type(() => Date)
  @IsDate()
  startsAt: Date;

  @Type(() => Date)
  @IsDate()
  expiresAt: Date;

  @IsOptional()
  @IsEnum(CouponStatus)
  status?: CouponStatus;
}

// Update parcial: o service mescla com o cupom atual e revalida tudo.
export class UpdateCouponDto {
  @IsOptional() @IsEnum(Marketplace) marketplace?: Marketplace;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(64) code?: string;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(120) title?: string;
  @IsOptional() @IsEnum(CouponKind) kind?: CouponKind;
  @IsOptional() @IsNumber() @Min(0) @Max(MAX_COUPON_VALUE) value?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(MAX_COUPON_VALUE) minOrderValue?: number;
  @IsOptional() @IsString() @MaxLength(500) terms?: string;
  @IsOptional() @IsUrl(HTTPS_URL) @MaxLength(2048) targetUrl?: string;
  @IsOptional() @Type(() => Date) @IsDate() startsAt?: Date;
  @IsOptional() @Type(() => Date) @IsDate() expiresAt?: Date;
  @IsOptional() @IsEnum(CouponStatus) status?: CouponStatus;
}

export class ListCouponsQueryDto {
  @IsOptional()
  @IsEnum(Marketplace)
  marketplace?: Marketplace;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number = 20;
}
