import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import * as bcrypt from 'bcrypt';
import { ConfigService } from '@nestjs/config';
import { TokenEncryptionService } from '../../common/encryption/token-encryption.service';

/** Who a token is issued to. */
export interface TokenUser {
  id: string;
  email: string;
  role: string;
}

export interface AuthTokens {
  /** Sent with every API call; valid for minutes. */
  accessToken: string;
  /** Buys a new pair of tokens; valid for days. The web server keeps it, never the browser. */
  refreshToken: string;
}

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private configService: ConfigService,
    private encryption: TokenEncryptionService,
  ) {}

  async validateUser(email: string, pass: string): Promise<any> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (
      user &&
      user.passwordHash &&
      (await bcrypt.compare(pass, user.passwordHash))
    ) {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { passwordHash: _passwordHash, ...result } = user;
      return result;
    }
    return null;
  }

  async login(user: TokenUser): Promise<AuthTokens> {
    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });
    return this.issueTokens(user);
  }

  issueTokens({ id, email, role }: TokenUser): AuthTokens {
    const payload = { sub: id, email, role };
    return {
      accessToken: this.jwtService.sign(payload),
      refreshToken: this.jwtService.sign(payload, {
        secret: this.configService.get<string>('JWT_REFRESH_SECRET'),
        expiresIn: this.configService.get<string>(
          'JWT_REFRESH_EXPIRES_IN',
          '7d',
        ) as any,
      }),
    };
  }

  /** Read at every renewal, so a switched-off account or a new role takes effect within minutes. */
  async findActiveUser(id: string): Promise<TokenUser> {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true, email: true, role: true, isActive: true },
    });
    if (!user?.isActive) throw new UnauthorizedException('Account disabled');
    return user;
  }

  async linkOAuthAccount(
    userId: string,
    data: {
      provider: string;
      providerAccountId: string;
      accessToken: string;
      refreshToken?: string;
      expiresAt?: Date;
    },
  ) {
    // CRIT-01: Encrypt tokens before storing — tokens are NEVER written to DB in plaintext
    const encryptedAccessToken = this.encryption.encrypt(data.accessToken);
    const encryptedRefreshToken = data.refreshToken
      ? this.encryption.encrypt(data.refreshToken)
      : undefined;

    return this.prisma.oAuthConnection.upsert({
      where: {
        userId_provider: {
          userId,
          provider: data.provider,
        },
      },
      update: {
        providerAccountId: data.providerAccountId,
        accessToken: encryptedAccessToken,
        refreshToken: encryptedRefreshToken,
        expiresAt: data.expiresAt,
      },
      create: {
        userId,
        provider: data.provider,
        providerAccountId: data.providerAccountId,
        accessToken: encryptedAccessToken,
        refreshToken: encryptedRefreshToken,
        expiresAt: data.expiresAt,
      },
    });
  }

  async deleteOAuthConnection(userId: string, provider: string) {
    try {
      await this.prisma.oAuthConnection.delete({
        where: {
          userId_provider: {
            userId,
            provider,
          },
        },
      });
      return true;
    } catch {
      // Ignore if not found
      return false;
    }
  }

  async getUserProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        lastLoginAt: true,
      },
    });

    const linkedInConnection = await this.prisma.oAuthConnection.findUnique({
      where: {
        userId_provider: {
          userId,
          provider: 'linkedin',
        },
      },
    });

    return {
      ...user,
      hasLinkedInConnection: !!linkedInConnection,
      isBufferConfigured: !!process.env.COMPANY_PAGE_WEBHOOK_URL,
    };
  }

  async updatePassword(
    userId: string,
    newPassword: string,
    currentPassword?: string,
  ) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });
    // 400s, so the message reaches the user and mistakes are not reported
    // to Sentry as server errors.
    if (!user || !user.passwordHash) {
      throw new BadRequestException(
        'This account has no password to change. It signs in with LinkedIn.',
      );
    }

    if (!currentPassword) {
      throw new BadRequestException('Enter your current password.');
    }

    const isMatch = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!isMatch) {
      throw new BadRequestException('Current password is incorrect.');
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash },
    });
    return true;
  }
}
