import { Controller, Get, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { SystemStatusService } from '../application/system-status.service';

@Controller('system')
@UseGuards(JwtAuthGuard)
export class SystemStatusController {
  constructor(private readonly systemStatus: SystemStatusService) {}

  /** Scheduled jobs, queues and sources, with a list of current problems. */
  @Get('status')
  getStatus() {
    return this.systemStatus.getStatus();
  }
}
