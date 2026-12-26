import {
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import { ArticleTopic, ContentStatus } from '@prisma/client';
import {
  MAX_REJECT_NOTE,
  REJECT_REASON_KEYS,
  RejectReason,
} from '@ignova/shared-types';
import { PageQueryDto } from '../../../../common/dto/page-query.dto';
import type { RewriteMode } from '../../../prompts/templates/writer/rewrite.v1';

/** Longer than LinkedIn allows (3,000), so an editor can still trim here. */
export const MAX_POST_CHARS = 10_000;

/** Draft statuses an editor can set directly. The scheduler sets the others. */
export const MANUAL_DRAFT_STATUSES = [
  'DRAFT',
  'REVIEWING',
  'APPROVED',
  'REJECTED',
  'ARCHIVED',
] as const;
export type ManualDraftStatus = (typeof MANUAL_DRAFT_STATUSES)[number];

const REWRITE_MODES: readonly RewriteMode[] = [
  'sharpen-hook',
  'concise-mobile',
  'add-india-case',
  'convert-playbook',
  'custom',
];

export class DraftsQueryDto extends PageQueryDto {
  @IsOptional()
  @IsEnum(ContentStatus)
  status?: ContentStatus;

  @IsOptional()
  @IsEnum(ArticleTopic)
  topicKey?: ArticleTopic;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  sourceType?: string;
}

export class AddVersionDto {
  @IsString()
  @Matches(/\S/, { message: 'content is required' })
  @MaxLength(MAX_POST_CHARS)
  content: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  generatedBy?: string;
}

export class SelectVersionDto {
  @IsUUID()
  versionId: string;
}

export class UpdateImageDto {
  /** Null or empty removes the image. A relative cover address is completed. */
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  customImageUrl?: string | null;
}

export class UpdateCarouselDto {
  /** Null removes the PDF. Make.com downloads it, so it must be public. */
  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  @MaxLength(2000)
  carouselPdfUrl?: string | null;
}

export class UpdateDraftStatusDto {
  @IsIn(MANUAL_DRAFT_STATUSES)
  status: ManualDraftStatus;

  /** Kept only with status REJECTED. */
  @IsOptional()
  @IsIn(REJECT_REASON_KEYS)
  rejectReason?: RejectReason;

  @IsOptional()
  @IsString()
  @MaxLength(MAX_REJECT_NOTE)
  rejectNote?: string;
}

/** The filters of the queue the editor came from. */
export class NextDraftQueryDto {
  @IsEnum(ContentStatus)
  status: ContentStatus;

  @IsOptional()
  @IsEnum(ArticleTopic)
  topicKey?: ArticleTopic;
}

export class DraftFeedbackDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_POST_CHARS)
  originalText: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_POST_CHARS)
  editedText: string;
}

export class RewriteDraftDto {
  @IsString()
  @Matches(/\S/, { message: 'content is required' })
  @MaxLength(MAX_POST_CHARS)
  content: string;

  @IsIn(REWRITE_MODES)
  mode: RewriteMode;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  customInstruction?: string;
}

export class GenerateCustomDto {
  @IsOptional()
  @IsString()
  @MaxLength(255)
  title?: string;

  @IsOptional()
  @IsEnum(ArticleTopic)
  topicKey?: ArticleTopic;

  @IsOptional()
  @IsString()
  @MaxLength(20_000)
  notes?: string;

  @IsOptional()
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  @MaxLength(2000)
  url?: string;
}
