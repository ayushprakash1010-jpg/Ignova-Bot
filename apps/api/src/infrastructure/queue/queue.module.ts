import { Global, Module, OnApplicationBootstrap } from '@nestjs/common';
import { BullModule, BullRegistrar } from '@nestjs/bullmq';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { QUEUES } from './queue.constants';
import { BullBoardModule } from '@bull-board/nestjs';
import { ExpressAdapter } from '@bull-board/express';
import { BullMQAdapter } from '@bull-board/api/bullMQAdapter';
import { bullBoardAccess } from './bull-board-access';

@Global()
@Module({
  imports: [
    BullModule.forRootAsync({
      extraOptions: { manualRegistration: true },
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const redisUrl = config.get<string>('REDIS_URL');
        if (!redisUrl) throw new Error('REDIS_URL is not defined');

        const parsedUrl = new URL(redisUrl);

        return {
          connection: {
            host: parsedUrl.hostname,
            port: Number(parsedUrl.port),
            password: parsedUrl.password || undefined,
            username: parsedUrl.username || undefined,
            tls: redisUrl.startsWith('rediss://')
              ? { rejectUnauthorized: false }
              : undefined,
            maxRetriesPerRequest: null,
          },
          defaultJobOptions: {
            attempts: 3,
            backoff: { type: 'exponential', delay: 5000 },
            removeOnComplete: 50,
            removeOnFail: 100,
          },
        };
      },
    }),
    BullModule.registerQueue(
      { name: QUEUES.CRAWL },
      { name: QUEUES.ANALYSIS },
      { name: QUEUES.EMBEDDING },
      { name: QUEUES.GENERATION },
    ),
    BullBoardModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        route: '/admin/queues',
        adapter: ExpressAdapter,
        middleware: bullBoardAccess(config),
      }),
    }),
    BullBoardModule.forFeature(
      { name: QUEUES.CRAWL, adapter: BullMQAdapter },
      { name: QUEUES.ANALYSIS, adapter: BullMQAdapter },
      { name: QUEUES.EMBEDDING, adapter: BullMQAdapter },
      { name: QUEUES.GENERATION, adapter: BullMQAdapter },
    ),
  ],
  exports: [BullModule],
})
export class QueueModule implements OnApplicationBootstrap {
  constructor(private readonly registrar: BullRegistrar) {}

  /**
   * Workers start here, after every module is ready. Any earlier, and a job
   * that waited in Redis runs before PrismaService has updated the database.
   */
  onApplicationBootstrap() {
    this.registrar.register();
  }
}
