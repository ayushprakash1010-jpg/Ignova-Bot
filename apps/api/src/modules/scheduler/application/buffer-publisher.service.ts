import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IGNOVA_BRAND } from '@ignova/shared-types';

/** How long to wait for the Make.com scenario to answer before giving up. */
const WEBHOOK_TIMEOUT_MS = 120_000;

export interface CompanyPagePublishInput {
  content: string;
  imageUrl?: string | null;
  carouselPdfUrl?: string | null;
  mediaType?: string | null;
  title?: string | null;
  scheduledPostId?: string;
}

export interface CompanyPagePublishResult {
  /** Link to the LinkedIn post, or to the company's posts page when unconfirmed. */
  url: string;
  /**
   * true when the Make.com scenario answered with the LinkedIn post id/URL
   * (via a "Webhook response" module). false when Make only acknowledged
   * receipt ("Accepted"), so the LinkedIn step itself was not confirmed.
   */
  confirmed: boolean;
}

export interface WebhookResponseInterpretation extends CompanyPagePublishResult {
  /** Set when the scenario explicitly reported a failure in its response body. */
  error?: string;
}

/**
 * Converts a LinkedIn post reference returned by Make.com into a post URL.
 * Accepts a full linkedin.com URL or a post URN (urn:li:share / ugcPost / activity).
 */
export function toLinkedInPostUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const v = value.trim();
  if (/^https:\/\/([a-z]+\.)?linkedin\.com\/\S+$/i.test(v)) return v;
  if (/^urn:li:(share|ugcPost|activity):[A-Za-z0-9_-]+$/.test(v)) {
    return `https://www.linkedin.com/feed/update/${v}`;
  }
  return null;
}

/**
 * Interprets the body returned by the Make.com webhook.
 *
 * - Make returns the plain text "Accepted" when the scenario has no
 *   "Webhook response" module: delivery is acknowledged but not confirmed.
 * - A "Webhook response" module can return JSON such as
 *   {"postUrn": "urn:li:share:123"} or {"postUrl": "https://..."} to confirm,
 *   or {"status": "error", "error": "..."} to report a failure.
 */
export function interpretWebhookResponse(
  bodyText: string,
  orgId: string,
): WebhookResponseInterpretation {
  const fallback = {
    url: `https://www.linkedin.com/company/${orgId}/posts/`,
    confirmed: false,
  };
  const trimmed = (bodyText || '').trim();
  if (!trimmed || /^accepted$/i.test(trimmed)) return fallback;

  let data: any;
  try {
    data = JSON.parse(trimmed);
  } catch {
    // Plain-text body: accept a bare post URN or URL.
    const url = toLinkedInPostUrl(trimmed);
    return url ? { url, confirmed: true } : fallback;
  }

  if (typeof data === 'string') {
    const url = toLinkedInPostUrl(data);
    return url ? { url, confirmed: true } : fallback;
  }

  if (data && typeof data === 'object') {
    const status = String(data.status ?? '').toLowerCase();
    const reportedFailure =
      data.ok === false ||
      data.success === false ||
      status === 'error' ||
      status === 'failed' ||
      Boolean(data.error);
    if (reportedFailure) {
      const detail = data.error ?? data.message ?? 'unknown error';
      return {
        ...fallback,
        error: (typeof detail === 'string'
          ? detail
          : JSON.stringify(detail)
        ).slice(0, 300),
      };
    }

    for (const key of ['postUrl', 'url', 'postUrn', 'urn', 'postId', 'id']) {
      const url = toLinkedInPostUrl(data[key]);
      if (url) return { url, confirmed: true };
    }
  }

  return fallback;
}

@Injectable()
export class BufferPublisherService {
  private readonly logger = new Logger(BufferPublisherService.name);

  constructor(private readonly configService: ConfigService) {}

  /**
   * Publishes content + visual/PDF to the IGNOVA CONSULTING LinkedIn Company Page
   * via the configured Make.com / Zapier webhook (COMPANY_PAGE_WEBHOOK_URL).
   *
   * Throws when the webhook cannot be reached, times out, or the scenario
   * reports a failure, so the scheduled post is marked FAILED instead of
   * silently showing as published.
   */
  async publishToLinkedInCompanyPage(
    input: CompanyPagePublishInput,
  ): Promise<CompanyPagePublishResult> {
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

    let response: Response;
    try {
      response = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // The original fields (content, imageUrl, carouselPdfUrl, organizationId,
        // source, timestamp) are unchanged so existing Make.com scenarios keep working.
        body: JSON.stringify({
          content: input.content,
          imageUrl: input.imageUrl || null,
          carouselPdfUrl: input.carouselPdfUrl || null,
          organizationId: orgId,
          source: 'ignova-bot',
          timestamp: new Date().toISOString(),
          mediaType: input.mediaType || null,
          title: input.title || null,
          scheduledPostId: input.scheduledPostId || null,
        }),
        signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
      });
    } catch (err: any) {
      if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
        throw new Error(
          `Timed out after ${WEBHOOK_TIMEOUT_MS / 1000}s waiting for Make.com. The post may still have been published, so check the IGNOVA Company Page before retrying.`,
        );
      }
      throw new Error(`Could not reach the Make.com webhook: ${err?.message}`);
    }

    const bodyText = await response.text().catch(() => '');

    if (!response.ok) {
      throw new Error(
        `Make.com reported a failure (HTTP ${response.status}): ${bodyText.slice(0, 300) || 'no details'}`,
      );
    }

    const result = interpretWebhookResponse(bodyText, orgId);
    if (result.error) {
      throw new Error(`Make.com reported a failure: ${result.error}`);
    }

    if (result.confirmed) {
      this.logger.log(`Company Page post confirmed by Make.com: ${result.url}`);
    } else {
      this.logger.warn(
        'Make.com accepted the webhook but did not return the LinkedIn post id. Add a "Webhook response" module to the scenario to confirm each post.',
      );
    }

    return { url: result.url, confirmed: result.confirmed };
  }

  isConfigured(): boolean {
    return !!this.configService.get('COMPANY_PAGE_WEBHOOK_URL');
  }
}
