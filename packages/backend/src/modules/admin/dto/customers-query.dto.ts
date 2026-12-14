import { Type } from 'class-transformer';
import { PlanTier } from '../../../../generated/prisma/client';
import {
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export const METRICS_PERIODS = [7, 30, 90] as const;
export type MetricsPeriod = (typeof METRICS_PERIODS)[number];
// Derivada do enum do Prisma para não divergir quando um tier novo for criado.
export const CUSTOMER_PLAN_FILTERS: readonly CustomerPlanFilter[] = [
  ...Object.values(PlanTier),
  'NONE',
];
export type CustomerPlanFilter = PlanTier | 'NONE';
export const CUSTOMER_STATUS_FILTERS = ['active', 'inactive'] as const;
export type CustomerStatusFilter = (typeof CUSTOMER_STATUS_FILTERS)[number];
export const CUSTOMERS_MAX_LIMIT = 50;
export const CUSTOMERS_MAX_PAGE = 1000;
// Só AAAA-MM-DD[...]: formas ISO como semana (2020-W10) ou ordinal passam no validator mas viram Invalid Date.
const CALENDAR_DATE = /^\d{4}-\d{2}-\d{2}/;

export class CustomersMetricsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @IsIn(METRICS_PERIODS)
  period?: MetricsPeriod;
}

export class CustomersListQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(CUSTOMERS_MAX_PAGE)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(CUSTOMERS_MAX_LIMIT)
  limit?: number;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @IsOptional()
  @IsIn(CUSTOMER_PLAN_FILTERS)
  plan?: CustomerPlanFilter;

  @IsOptional()
  @IsIn(CUSTOMER_STATUS_FILTERS)
  status?: CustomerStatusFilter;

  @IsOptional()
  @Matches(CALENDAR_DATE)
  @IsISO8601({ strict: true })
  signupFrom?: string;

  @IsOptional()
  @Matches(CALENDAR_DATE)
  @IsISO8601({ strict: true })
  signupTo?: string;
}
