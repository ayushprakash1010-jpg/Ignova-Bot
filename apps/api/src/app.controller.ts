import { Controller, Get } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from './infrastructure/database/prisma.service';
import { QdrantService } from './modules/qdrant/qdrant.service';
import { SystemStatusService } from './modules/job-runs/application/system-status.service';

@Controller('health')
export class AppController {
  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    private readonly qdrant: QdrantService,
    private readonly systemStatus: SystemStatusService,
  ) {}

  @Get()
  getHealth() {
    return {
      status: 'ok',
      service: 'ignova-bot-api',
      version: this.configService.get<string>('APP_VERSION', '1.0.0'),
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * Called every few minutes by the keep-alive job, so it always answers 200 and
   * stays cheap. It is public: job names, times and counts only, never error text.
   */
  @Get('dependencies')
  async getDependencies() {
    const [postgres, qdrant, { jobs, queues }] = await Promise.all([
      this.prisma.$queryRaw`SELECT 1`.then(
        () => true,
        () => false,
      ),
      this.qdrant.healthCheck(),
      this.systemStatus.getPublicSummary(),
    ]);
    // The queues answer only when Redis does, so no separate connection is needed.
    const redis = queues !== null;

    return {
      postgres,
      redis,
      qdrant,
      status: postgres && redis ? 'healthy' : 'degraded',
      jobs,
      queues,
      timestamp: new Date().toISOString(),
    };
  }
}
