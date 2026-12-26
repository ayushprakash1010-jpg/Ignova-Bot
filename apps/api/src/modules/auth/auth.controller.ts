import {
  Controller,
  Post,
  UseGuards,
  Request,
  Get,
  Body,
} from '@nestjs/common';
import { AuthService } from './auth.service';
import { ConnectOAuthDto, UpdatePasswordDto } from './dtos/auth.dto';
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
  async linkOAuth(@CurrentUser() user: User, @Body() body: ConnectOAuthDto) {
    const { expiresAt } = body;
    // Seconds since 1970 have ten digits, milliseconds thirteen.
    const isSeconds = expiresAt !== undefined && expiresAt < 1e10;

    await this.authService.linkOAuthAccount(user.id, {
      provider: body.provider,
      providerAccountId: body.providerAccountId,
      accessToken: body.accessToken,
      refreshToken: body.refreshToken,
      expiresAt: expiresAt
        ? new Date(isSeconds ? expiresAt * 1000 : expiresAt)
        : undefined,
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
    @Body() body: UpdatePasswordDto,
  ) {
    await this.authService.updatePassword(
      user.id,
      body.newPassword,
      body.currentPassword,
    );
    return { success: true };
  }
}
