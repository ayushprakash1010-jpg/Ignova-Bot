import {
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Body,
  Query,
  UseGuards,
} from '@nestjs/common';
import { FeedbackService } from '../application/feedback.service';
import {
  CaptureFeedbackDto,
  FeedbackQueryDto,
} from '../application/dtos/feedback.dto';
import { FeedbackRepository } from '../infrastructure/feedback.repository';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { UserRole } from '@ignova/shared-types';

@Controller('feedback')
@UseGuards(JwtAuthGuard, RolesGuard)
export class FeedbackController {
  constructor(
    private readonly feedbackService: FeedbackService,
    private readonly repository: FeedbackRepository,
  ) {}

  @Get()
  @Roles(UserRole.ADMIN, UserRole.EDITOR)
  async getFeedbacks(@Query() { category }: FeedbackQueryDto) {
    return this.repository.findMany({ category, take: 50 });
  }

  @Post()
  @Roles(UserRole.ADMIN, UserRole.EDITOR)
  async captureFeedback(@Body() body: CaptureFeedbackDto) {
    return this.feedbackService.captureFeedback(
      body.originalText,
      body.editedText,
      body.category,
      body.draftId,
    );
  }

  /** The writer stops learning from this correction. */
  @Delete(':id')
  @Roles(UserRole.ADMIN, UserRole.EDITOR)
  async deleteFeedback(@Param('id') id: string) {
    await this.repository.delete(id);
    return { id };
  }
}
