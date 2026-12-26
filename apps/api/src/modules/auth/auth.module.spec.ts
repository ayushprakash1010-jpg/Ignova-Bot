import { Global, INestApplication, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import * as request from 'supertest';
import { TokenEncryptionService } from '../../common/encryption/token-encryption.service';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { AuthModule } from './auth.module';

const env = {
  JWT_SECRET: 'access-secret',
  JWT_REFRESH_SECRET: 'refresh-secret',
  JWT_ACCESS_EXPIRES_IN: '15m',
  JWT_REFRESH_EXPIRES_IN: '7d',
};

describe('Signing in and renewing a login', () => {
  const user = {
    id: 'u-1',
    email: 'editor@example.com',
    role: 'EDITOR',
    isActive: true,
    passwordHash: bcrypt.hashSync('right-password', 4),
  };
  const prisma = {
    user: {
      findUnique: jest.fn(),
      update: jest.fn().mockResolvedValue({}),
    },
  };
  const jwt = new JwtService();
  let app: INestApplication;

  const post = (path: string, body: object) =>
    request(app.getHttpServer()).post(path).send(body);
  const signIn = async () =>
    (
      await post('/auth/login', {
        email: user.email,
        password: 'right-password',
      }).expect(201)
    ).body;

  beforeAll(async () => {
    @Global()
    @Module({
      providers: [
        { provide: PrismaService, useValue: prisma },
        { provide: TokenEncryptionService, useValue: {} },
      ],
      exports: [PrismaService, TokenEncryptionService],
    })
    class Dependencies {}

    const module = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          ignoreEnvVars: true,
          load: [() => env],
        }),
        Dependencies,
        AuthModule,
      ],
    }).compile();
    app = module.createNestApplication();
    await app.init();
  });

  beforeEach(() => prisma.user.findUnique.mockResolvedValue(user));
  afterAll(() => app.close());

  it('returns both tokens at sign-in, each signed with its own secret', async () => {
    const { accessToken, refreshToken } = await signIn();

    const claims = { sub: 'u-1', email: user.email, role: 'EDITOR' };
    const access = jwt.verify(accessToken, { secret: env.JWT_SECRET });
    const refresh = jwt.verify(refreshToken, {
      secret: env.JWT_REFRESH_SECRET,
    });
    expect(access).toMatchObject(claims);
    expect(refresh).toMatchObject(claims);
    expect(access.exp - access.iat).toBe(15 * 60);
    expect(refresh.exp - refresh.iat).toBe(7 * 24 * 60 * 60);
  });

  it('swaps a refresh token for a new pair, with the current role', async () => {
    const { refreshToken } = await signIn();
    prisma.user.findUnique.mockResolvedValue({ ...user, role: 'ADMIN' });

    const { body } = await post('/auth/refresh', { refreshToken }).expect(201);
    expect(
      jwt.verify(body.accessToken, { secret: env.JWT_SECRET }),
    ).toMatchObject({ sub: 'u-1', role: 'ADMIN' });
    await post('/auth/refresh', { refreshToken: body.refreshToken }).expect(
      201,
    );
  });

  it('ends the login of an account that was switched off or deleted', async () => {
    const { refreshToken } = await signIn();

    prisma.user.findUnique.mockResolvedValue({ ...user, isActive: false });
    await post('/auth/refresh', { refreshToken }).expect(401);
    prisma.user.findUnique.mockResolvedValue(null);
    await post('/auth/refresh', { refreshToken }).expect(401);
  });

  it('refuses a missing, expired or access token', async () => {
    const claims = { sub: 'u-1' };
    const expired = jwt.sign(claims, {
      secret: env.JWT_REFRESH_SECRET,
      expiresIn: -1,
    });
    const accessToken = jwt.sign(claims, { secret: env.JWT_SECRET });

    await post('/auth/refresh', {}).expect(401);
    await post('/auth/refresh', { refreshToken: expired }).expect(401);
    await post('/auth/refresh', { refreshToken: accessToken }).expect(401);
  });
});
