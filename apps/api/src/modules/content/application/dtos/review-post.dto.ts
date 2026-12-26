import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class ReviewPostDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(10000)
  content: string;
}
