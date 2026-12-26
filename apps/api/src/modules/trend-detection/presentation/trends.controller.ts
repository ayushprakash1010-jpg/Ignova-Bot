import {
  Controller,
  Get,
  Param,
  Query,
  Post,
  NotFoundException,
  UseGuards,
} from '@nestjs/common';
import { TrendDetectionService } from '../application/trend-detection.service';
import {
  RunDetectionQueryDto,
  TrendsQueryDto,
} from '../application/dtos/trends-query.dto';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DomainEvents, UserRole } from '@ignova/shared-types';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { Roles } from '../../../common/decorators/roles.decorator';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('trends')
export class TrendsController {
  constructor(
    private readonly trendService: TrendDetectionService,
    private readonly prisma: PrismaService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  @Get()
  async getTrends(@Query() query: TrendsQueryDto) {
    const { skip, take, limit, type, status } = query;
    return this.prisma.trend.findMany({
      where: { type, status },
      orderBy: { score: 'desc' },
      skip,
      take: take ?? limit ?? 20,
    });
  }

  @Get(':id')
  async getTrend(@Param('id') id: string) {
    const trend = await this.prisma.trend.findUnique({
      where: { id },
      include: {
        trendArticles: {
          include: { article: { include: { source: true, analysis: true } } },
          orderBy: { relevance: 'desc' },
        },
      },
    });

    if (!trend) {
      throw new NotFoundException('Trend not found');
    }

    return trend;
  }

  @Post('run-detection')
  @Roles(UserRole.ADMIN, UserRole.EDITOR)
  async runDetection(@Query() { window }: RunDetectionQueryDto) {
    const days = window ? parseInt(window, 10) : 7;
    await this.trendService.detectTrends(days);
    return { success: true, message: `Detection ran for ${days} days window.` };
  }

  @Post(':id/generate')
  @Roles(UserRole.ADMIN, UserRole.EDITOR)
  async generateTrendPost(@Param('id') id: string) {
    const trend = await this.prisma.trend.findUnique({ where: { id } });
    if (!trend) {
      throw new NotFoundException('Trend not found');
    }

    // Trigger generation via event
    this.eventEmitter.emit(DomainEvents.TREND_DETECTED, { trendId: trend.id });

    // Update status to PROCESSED
    await this.prisma.trend.update({
      where: { id },
      data: { status: 'PROCESSED' },
    });

    return { success: true, message: 'Generation triggered' };
  }
}
