import { IsBoolean } from 'class-validator';

export class ConfirmOutcomeDto {
  /** True when the post is on LinkedIn, false when someone looked and it isn't. */
  @IsBoolean()
  live: boolean;
}
