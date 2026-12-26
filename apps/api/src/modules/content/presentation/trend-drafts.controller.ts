import { Controller, Param, Post, UseGuards } from '@nestjs/common';
import { UserRole } from '@ignova/shared-types';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { RequestTimeout } from '../../../common/decorators/request-timeout.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { TrendGenerationProcessor } from '../application/trend-generation.processor';
import { WRITE_TIMEOUT_MS } from './content.controller';

/** Here instead of with the other trend endpoints because it needs the writer. */
@Controller('trends')
@UseGuards(JwtAuthGuard, RolesGuard)
export class TrendDraftsController {
  constructor(private readonly trends: TrendGenerationProcessor) {}

  @Post(':id/generate')
  @Roles(UserRole.ADMIN, UserRole.EDITOR)
  @RequestTimeout(WRITE_TIMEOUT_MS)
  async generate(@Param('id') id: string) {
    return this.trends.writeOnRequest(id);
  }
}
