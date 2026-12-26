import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { ClusterStatus } from '@prisma/client';
import { PageQueryDto } from '../../../../common/dto/page-query.dto';

export class ClustersQueryDto extends PageQueryDto {
  @IsOptional()
  @IsEnum(ClusterStatus)
  status?: ClusterStatus;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  theme?: string;
}

export class FinalizeClusterDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  theme: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(20_000)
  synthesisText: string;
}
