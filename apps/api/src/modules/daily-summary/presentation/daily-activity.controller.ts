import { Controller, Get, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { DailyActivityService } from '../application/daily-activity.service';

@Controller('analytics')
@UseGuards(JwtAuthGuard)
export class DailyActivityController {
  constructor(private readonly dailyActivity: DailyActivityService) {}

  /** What the daily summary reports, as of now. */
  @Get('daily-activity')
  getActivity() {
    return this.dailyActivity.getActivity();
  }
}
