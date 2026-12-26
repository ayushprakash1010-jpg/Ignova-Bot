import { Matches } from 'class-validator';

export class ActivatePromptDto {
  @Matches(/^v\d+$/, { message: 'version must look like "v1"' })
  version: string;
}
