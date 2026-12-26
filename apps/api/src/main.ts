import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ValidationPipe } from '@nestjs/common';
import helmet from 'helmet';
import * as compression from 'compression';
import { rateLimit } from 'express-rate-limit';
import { allowedOrigins, corsOptions } from './common/http/cors';
import * as Sentry from '@sentry/node';
import { nodeProfilingIntegration } from '@sentry/profiling-node';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { ResponseTransformInterceptor } from './common/interceptors/response-transform.interceptor';
import { RequestLoggingInterceptor } from './common/interceptors/request-logging.interceptor';
import { TimeoutInterceptor } from './common/interceptors/timeout.interceptor';
import { ConfigService } from '@nestjs/config';

import { NestExpressApplication } from '@nestjs/platform-express';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.set('trust proxy', 1);
  const configService = app.get(ConfigService);

  // Initialize Sentry
  Sentry.init({
    dsn: configService.get('SENTRY_DSN') || '',
    integrations: [nodeProfilingIntegration()],
    tracesSampleRate: 1.0,
    profilesSampleRate: 1.0,
  });

  // Security headers (CSP, XSS, HSTS)
  app.use(helmet());

  // Compression
  app.use(compression());

  app.enableCors(
    corsOptions(
      allowedOrigins({
        frontendUrl: configService.get<string>('FRONTEND_URL'),
        corsOrigins: configService.get<string>('CORS_ORIGINS'),
      }),
    ),
  );

  // Global Rate Limiting: 1000 requests / minute per IP
  app.use(
    rateLimit({
      windowMs: 1 * 60 * 1000,
      max: 1000,
      message: 'Too many requests, please try again later.',
    }),
  );

  // Global Prefix
  app.setGlobalPrefix('api/v1', {
    exclude: ['health', 'health/dependencies'],
  });

  // Global Validation
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );

  // Global Interceptors
  app.useGlobalInterceptors(
    new RequestLoggingInterceptor(),
    new ResponseTransformInterceptor(),
    new TimeoutInterceptor(),
  );

  // Global Exception Filter (will also log to Sentry)
  app.useGlobalFilters(new AllExceptionsFilter());

  // Graceful shutdown
  app.enableShutdownHooks();

  const port = configService.get<number>('PORT') || 4000;
  await app.listen(port);
  console.log(`Application is running on: http://localhost:${port}`);
}
bootstrap();
