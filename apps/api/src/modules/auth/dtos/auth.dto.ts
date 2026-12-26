import {
  IsNotEmpty,
  IsOptional,
  IsIn,
  IsString,
  MaxLength,
  MinLength,
  IsNumber,
} from 'class-validator';

export class ConnectOAuthDto {
  @IsIn(['linkedin'])
  provider: 'linkedin';

  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  providerAccountId: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(5000)
  accessToken: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  refreshToken?: string;

  /** Seconds since 1970, as NextAuth gives it. Milliseconds also work. */
  @IsOptional()
  @IsNumber()
  expiresAt?: number;
}

export class UpdatePasswordDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  currentPassword?: string;

  @IsString()
  @MinLength(6, { message: 'Password must be at least 6 characters' })
  @MaxLength(200)
  newPassword: string;
}
