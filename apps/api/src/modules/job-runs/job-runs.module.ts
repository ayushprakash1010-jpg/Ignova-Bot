import { Global, Module } from '@nestjs/common';
import { JobRunService } from './application/job-run.service';
import { SystemStatusService } from './application/system-status.service';
import { SystemStatusController } from './presentation/system-status.controller';

/** Global: every scheduled job records its runs through JobRunService. */
@Global()
@Module({
  controllers: [SystemStatusController],
  providers: [JobRunService, SystemStatusService],
  exports: [JobRunService, SystemStatusService],
})
export class JobRunsModule {}
