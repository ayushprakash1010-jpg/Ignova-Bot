import { Controller, Get } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from './infrastructure/database/prisma.service';
import { QdrantService } from './modules/qdrant/qdrant.service';
import Redis from 'ioredis';

@Controller('health')
export class AppController {
  private redis: Redis | null = null;

  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    private readonly qdrant: QdrantService,
  ) {
    const redisUrl = this.configService.get<string>('REDIS_URL');
    if (redisUrl) {
      this.redis = new Redis(redisUrl, {
        lazyConnect: true,
        maxRetriesPerRequest: 1,
        enableReadyCheck: false,
      });
    }
  }

  @Get()
  getHealth() {
    return {
      status: 'ok',
      service: 'ignova-bot-api',
      version: this.configService.get<string>('APP_VERSION', '1.0.0'),
      timestamp: new Date().toISOString(),
    };
  }

  @Get('dependencies')
  async getDependencies() {
    let postgres = false;
    let redis = false;

    try {
      await this.prisma.$queryRaw`SELECT 1`;
      postgres = true;
    } catch {
      postgres = false;
    }

    try {
      if (this.redis) {
        const pong = await this.redis.ping();
        redis = pong === 'PONG';
      }
    } catch {
      redis = false;
    }

    const qdrant = await this.qdrant.healthCheck();

    return {
      postgres,
      redis,
      qdrant,
      status: postgres && redis ? 'healthy' : 'degraded',
      timestamp: new Date().toISOString(),
    };
  }
}
