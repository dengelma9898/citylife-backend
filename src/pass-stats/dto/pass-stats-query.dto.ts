import { IsEnum, IsOptional } from 'class-validator';
import { PassStatsPeriod } from '../pass-stats.interface';

export class PassStatsQueryDto {
  @IsOptional()
  @IsEnum(['month', 'year'])
  public readonly period?: PassStatsPeriod;
}
