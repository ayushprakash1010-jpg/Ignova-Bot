import {
  Controller,
  Post,
  UseGuards,
  Request,
  Get,
  Body,
  BadRequestException,
} from '@nestjs/common';
import { AuthService } from './auth.service';
import { AuthGuard } from '@nestjs/passport';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { User } from '@ignova/shared-types';

@Controller('auth')
export class AuthController {
  constructor(private authService: AuthService) {}

  @UseGuards(AuthGuard('local'))
  @Post('login')
  login(@Request() req: any) {
    return this.authService.login(req.user);
  }

  /** Takes `{ refreshToken }` and returns two new tokens, so active users stay signed in. */
  @UseGuards(AuthGuard('jwt-refresh'))
  @Post('refresh')
  refresh(@Request() req: any) {
    return this.authService.issueTokens(req.user);
  }

  @UseGuards(JwtAuthGuard)
  @Get('me')
  async getProfile(@CurrentUser() user: User) {
    return this.authService.getUserProfile(user.id);
  }

  @UseGuards(JwtAuthGuard)
  @Post('oauth-connect')
  async linkOAuth(
    @CurrentUser() user: User,
    @Body()
    body: {
      provider: string;
      providerAccountId: string;
      accessToken: string;
      refreshToken?: string;
      expiresAt?: string | number;
    },
  ) {
    let expiresAtDate: Date | undefined = undefined;
    if (body.expiresAt) {
      if (typeof body.expiresAt === 'number') {
        // If it's in seconds since epoch (like NextAuth sometimes provides)
        // Check if it's seconds or milliseconds. If it's < 10^12, likely seconds
        if (body.expiresAt < 10000000000) {
          expiresAtDate = new Date(body.expiresAt * 1000);
        } else {
          expiresAtDate = new Date(body.expiresAt);
        }
      } else {
        expiresAtDate = new Date(body.expiresAt);
      }
    }

    await this.authService.linkOAuthAccount(user.id, {
      provider: body.provider,
      providerAccountId: body.providerAccountId,
      accessToken: body.accessToken,
      refreshToken: body.refreshToken,
      expiresAt: expiresAtDate,
    });
    return { success: true };
  }

  @UseGuards(JwtAuthGuard)
  @Post('oauth-disconnect/:provider')
  async unlinkOAuth(@CurrentUser() user: User, @Request() req: any) {
    const provider = req.params.provider;
    const success = await this.authService.deleteOAuthConnection(
      user.id,
      provider,
    );
    return { success };
  }

  @UseGuards(JwtAuthGuard)
  @Post('password')
  async updatePassword(
    @CurrentUser() user: User,
    @Body() body: { currentPassword?: string; newPassword: string },
  ) {
    if (!body.newPassword || body.newPassword.length < 6) {
      throw new BadRequestException('Password must be at least 6 characters');
    }

    await this.authService.updatePassword(
      user.id,
      body.newPassword,
      body.currentPassword,
    );
    return { success: true };
  }
}
