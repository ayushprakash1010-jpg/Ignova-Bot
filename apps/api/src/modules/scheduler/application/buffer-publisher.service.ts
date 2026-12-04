import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IGNOVA_BRAND } from '@ignova/shared-types';

@Injectable()
export class BufferPublisherService {
  private readonly logger = new Logger(BufferPublisherService.name);

  constructor(private readonly configService: ConfigService) {}

  /**
   * Publishes content + visual/PDF to the IGNOVA CONSULTING LinkedIn Company Page
   * via configured Make.com / Zapier webhook (COMPANY_PAGE_WEBHOOK_URL).
   */
  async publishToLinkedInCompanyPage(
    content: string,
    imageUrl?: string | null,
    carouselPdfUrl?: string | null,
  ): Promise<string | null> {
    const webhookUrl = this.configService.get<string>(
      'COMPANY_PAGE_WEBHOOK_URL',
    );

    if (!webhookUrl) {
      throw new Error(
        'Company Page webhook not configured. Set COMPANY_PAGE_WEBHOOK_URL in Render environment variables.',
      );
    }

    const orgId =
      this.configService.get<string>('LINKEDIN_ORGANIZATION_ID') ||
      IGNOVA_BRAND.linkedinOrgId;

    this.logger.log(
      `Publishing to IGNOVA CONSULTING Company Page (${orgId}) via webhook...`,
    );

    const response = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        content,
        imageUrl: imageUrl || null,
        carouselPdfUrl: carouselPdfUrl || null,
        organizationId: orgId,
        source: 'ignova-bot',
        timestamp: new Date().toISOString(),
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(
        `Company Page webhook error: ${response.status} - ${errorText}`,
      );
    }

    this.logger.log('Company Page webhook delivered successfully.');
    return `https://www.linkedin.com/company/${orgId}/posts/`;
  }

  isConfigured(): boolean {
    return !!this.configService.get('COMPANY_PAGE_WEBHOOK_URL');
  }
}
