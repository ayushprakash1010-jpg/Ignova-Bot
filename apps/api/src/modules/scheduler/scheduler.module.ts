import { Module } from '@nestjs/common';
import { PrismaModule } from '../../infrastructure/database/prisma.module';
import { CalendarIntelligenceModule } from '../calendar-intelligence/calendar-intelligence.module';
import { SsrfGuardService } from '../../common/security/ssrf-guard.service';
import { SchedulerController } from './presentation/scheduler.controller';
import { PublisherCron } from './application/publisher.cron';
import { BufferPublisherService } from './application/buffer-publisher.service';

@Module({
  imports: [PrismaModule, CalendarIntelligenceModule],
  controllers: [SchedulerController],
  providers: [PublisherCron, BufferPublisherService, SsrfGuardService],
  exports: [BufferPublisherService, PublisherCron],
})
export class SchedulerModule {}
