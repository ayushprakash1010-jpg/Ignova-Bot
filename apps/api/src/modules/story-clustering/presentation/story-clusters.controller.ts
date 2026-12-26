import {
  Controller,
  Get,
  Param,
  Query,
  Patch,
  Body,
  UseGuards,
} from '@nestjs/common';
import {
  ClustersQueryDto,
  FinalizeClusterDto,
} from '../application/dtos/cluster.dto';
import { StoryClusterRepository } from '../infrastructure/story-cluster.repository';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { UserRole } from '@ignova/shared-types';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('clusters')
export class StoryClustersController {
  constructor(private readonly repository: StoryClusterRepository) {}

  @Get()
  async getClusters(@Query() query: ClustersQueryDto) {
    const { skip, take, limit, status, theme } = query;
    return this.repository.findMany({
      skip,
      take: take ?? limit,
      status,
      theme,
    });
  }

  @Get(':id')
  async getCluster(@Param('id') id: string) {
    return this.repository.findById(id);
  }

  @Patch(':id/finalize')
  @Roles(UserRole.ADMIN, UserRole.EDITOR)
  async finalizeCluster(
    @Param('id') id: string,
    @Body() { theme, synthesisText }: FinalizeClusterDto,
  ) {
    return this.repository.finalizeCluster(id, theme, synthesisText);
  }
}
