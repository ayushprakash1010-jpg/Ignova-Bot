import { Matches, IsEnum, IsOptional } from 'class-validator';
import { TrendStatus, TrendType } from '@prisma/client';
import { PageQueryDto } from '../../../../common/dto/page-query.dto';

export class TrendsQueryDto extends PageQueryDto {
  @IsOptional()
  @IsEnum(TrendType)
  type?: TrendType;

  @IsOptional()
  @IsEnum(TrendStatus)
  status?: TrendStatus;
}

export class RunDetectionQueryDto {
  /** Days to look back, 1 to 90. "7d" also works. */
  @IsOptional()
  @Matches(/^([1-9]|[1-8]\d|90)d?$/, {
    message: 'window must be a number of days from 1 to 90',
  })
  window?: string;
}
