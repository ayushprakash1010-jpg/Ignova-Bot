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
import { SettingsCacheService } from '../../../common/cache/settings-cache.service';
import { UserRole } from '@ignova/shared-types';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { Roles } from '../../../common/decorators/roles.decorator';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('trends')
export class TrendsController {
  constructor(
    private readonly trendService: TrendDetectionService,
    private readonly prisma: PrismaService,
    private readonly settings: SettingsCacheService,
  ) {}

  /** Each trend with its newest draft, and whether a post can be written now. */
  @Get()
  async getTrends(@Query() query: TrendsQueryDto) {
    const { skip, take, limit, type, status } = query;
    const [trends, writing] = await Promise.all([
      this.prisma.trend.findMany({
        where: { type, status },
        orderBy: { score: 'desc' },
        skip,
        take: take ?? limit ?? 20,
        include: {
          drafts: {
            where: { status: { notIn: ['REJECTED', 'ARCHIVED'] } },
            orderBy: { createdAt: 'desc' },
            take: 1,
            select: { id: true },
          },
        },
      }),
      this.settings.get('feature.trend_auto_generation', 'false'),
    ]);
    return trends.map(({ drafts, ...trend }) => ({
      ...trend,
      draftId: drafts[0]?.id ?? null,
      canGenerate: writing === 'true',
    }));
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
}
