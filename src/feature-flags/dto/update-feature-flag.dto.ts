import { IsBoolean, IsOptional, IsString, Matches, ValidateIf } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/** Body of `PATCH /feature-flags/:flag`. */
export class UpdateFeatureFlagDto {
  @ApiProperty({ example: true })
  @IsBoolean()
  readonly isEnabled: boolean;

  @ApiPropertyOptional({
    description: 'Optional start date (YYYY-MM-DD, Europe/Berlin); pass null to clear',
    example: '2026-03-28',
    nullable: true,
  })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'startDate must be in YYYY-MM-DD format' })
  readonly startDate?: string | null;
}
