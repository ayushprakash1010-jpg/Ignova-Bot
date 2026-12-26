import {
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { ArticleStatus, ArticleTopic } from '@prisma/client';
import { PageQueryDto } from '../../../../common/dto/page-query.dto';

export class ArticlesQueryDto extends PageQueryDto {
  @IsOptional()
  @IsUUID()
  sourceId?: string;

  @IsOptional()
  @IsEnum(ArticleStatus)
  status?: ArticleStatus;

  @IsOptional()
  @IsEnum(ArticleTopic)
  topic?: ArticleTopic;
}

export class SearchArticlesQueryDto extends PageQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  q?: string;
}
