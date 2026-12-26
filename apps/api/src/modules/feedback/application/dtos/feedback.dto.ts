import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class FeedbackQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  category?: string;
}

export class CaptureFeedbackDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(10_000)
  originalText: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(10_000)
  editedText: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  category?: string;

  @IsOptional()
  @IsUUID()
  draftId?: string;
}
