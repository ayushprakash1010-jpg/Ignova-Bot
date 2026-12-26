import {
  IsBoolean,
  IsInt,
  IsNumber,
  IsOptional,
  Max,
  Min,
} from 'class-validator';

export class ToggleFlagDto {
  @IsBoolean()
  value: boolean;
}

/** The Settings page allows the same ranges. */
export class UpdateThresholdsDto {
  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(10)
  analysisThreshold?: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(10)
  hunterThreshold?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(50)
  maxDailyArticleDrafts?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(20)
  maxDailyPillarDrafts?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(20)
  maxDailyClusterDrafts?: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(10)
  tier1OverrideScore?: number;
}
