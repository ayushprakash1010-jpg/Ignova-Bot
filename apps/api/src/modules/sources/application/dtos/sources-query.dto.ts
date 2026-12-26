import { IsEnum, IsOptional } from 'class-validator';
import { SourceCategory, SourceStatus } from '@prisma/client';
import { PageQueryDto } from '../../../../common/dto/page-query.dto';

export class SourcesQueryDto extends PageQueryDto {
  @IsOptional()
  @IsEnum(SourceStatus)
  status?: SourceStatus;

  @IsOptional()
  @IsEnum(SourceCategory)
  category?: SourceCategory;
}
