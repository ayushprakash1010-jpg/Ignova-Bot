import { IsIn, IsISO8601, IsOptional, IsUUID } from 'class-validator';

/** 'buffer' is the Company Page webhook; the name is older than Make.com. */
export const PUBLISHING_CHANNELS = ['personal', 'buffer'] as const;
export type PublishingChannel = (typeof PUBLISHING_CHANNELS)[number];

export const MEDIA_TYPES = ['IMAGE', 'CAROUSEL_PDF', 'NONE'] as const;
export type MediaType = (typeof MEDIA_TYPES)[number];

const NOT_A_DATE = {
  message: 'scheduledFor must be a valid ISO date-time',
};

export class SchedulePostDto {
  @IsUUID()
  draftId: string;

  /** Left out: the recommended slot is used. */
  @IsOptional()
  @IsISO8601({ strict: true }, NOT_A_DATE)
  scheduledFor?: string;

  @IsOptional()
  @IsIn(PUBLISHING_CHANNELS)
  publishingChannel?: PublishingChannel;

  @IsOptional()
  @IsIn(MEDIA_TYPES)
  mediaType?: MediaType;
}

export class ReschedulePostDto {
  @IsISO8601({ strict: true }, NOT_A_DATE)
  scheduledFor: string;

  @IsOptional()
  @IsIn(PUBLISHING_CHANNELS)
  publishingChannel?: PublishingChannel;
}

export class RetryPostDto {
  @IsOptional()
  @IsIn(PUBLISHING_CHANNELS)
  publishingChannel?: PublishingChannel;
}
