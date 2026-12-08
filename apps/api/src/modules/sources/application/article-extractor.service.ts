import { Injectable, Logger } from '@nestjs/common';
import * as cheerio from 'cheerio';
import { Readability } from '@mozilla/readability';
import { SsrfGuardService } from '../../../common/security/ssrf-guard.service';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Extracts the resolved publisher URL from a Google News `batchexecute` RPC
 * response, handling both escaped (`\"`) and unescaped JSON payloads.
 */
export function extractGarturlFromBatchResponse(text: string): string | null {
  if (!text) return null;

  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim();
    if (!line.startsWith('[')) continue;
    try {
      const rows = JSON.parse(line);
      if (!Array.isArray(rows)) continue;
      for (const row of rows) {
        if (
          Array.isArray(row) &&
          row[0] === 'wrb.fr' &&
          typeof row[2] === 'string' &&
          row[2].includes('garturlres')
        ) {
          const inner = JSON.parse(row[2]);
          if (
            Array.isArray(inner) &&
            typeof inner[1] === 'string' &&
            /^https?:\/\//i.test(inner[1])
          ) {
            return inner[1];
          }
        }
      }
    } catch {
      // Fall through to regex extraction for chunked/partial frames
    }
  }

  const regexMatch = text.match(
    /\[\\?"garturlres\\?",\s*\\?"(https?:(?:\\.|[^"\\])+)\\?"/,
  );
  if (regexMatch?.[1]) {
    return regexMatch[1]
      .replace(/\\u([0-9a-fA-F]{4})/g, (_m, hex) =>
        String.fromCharCode(parseInt(hex, 16)),
      )
      .replace(/\\\//g, '/')
      .replace(/\\"/g, '"')
      .replace(/\\+$/, '');
  }

  return null;
}

/** True only when the host is Google News itself, not when the URL merely mentions it. */
export function isGoogleNewsUrl(url: string): boolean {
  try {
    return new URL(url).hostname === 'news.google.com';
  } catch {
    return false;
  }
}

export { DAY_MS as EXTRACTOR_DAY_MS };

export interface ExtractedArticlePayload {
  resolvedUrl: string;
  title?: string;
  author?: string;
  fullText?: string;
  imageUrl?: string | null;
}

@Injectable()
export class ArticleExtractorService {
  private readonly logger = new Logger(ArticleExtractorService.name);
  private readonly userAgent =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36';

  constructor(private readonly ssrfGuard: SsrfGuardService) {}

  /**
   * Resolves Google News wrapper URLs to the canonical publisher URL when possible,
   * extracts full readable article text via Readability + linkedom, and validates og:image.
   */
  async extractFromUrl(rawUrl: string): Promise<ExtractedArticlePayload> {
    let resolvedUrl = rawUrl;
    try {
      // Check the URL as given before any request, including the Google News
      // resolver below; the decoded URL is checked again before it is fetched.
      this.ssrfGuard.assertSafeUrl(rawUrl);

      if (isGoogleNewsUrl(rawUrl)) {
        const decoded = await this.resolveGoogleNewsUrl(rawUrl);
        if (decoded && !isGoogleNewsUrl(decoded)) {
          resolvedUrl = decoded;
        } else {
          // Avoid re-downloading Google News's JS wrapper page when decoding fails.
          return { resolvedUrl, imageUrl: null };
        }
      }

      this.ssrfGuard.assertSafeUrl(resolvedUrl);

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8500);
      const response = await fetch(resolvedUrl, {
        headers: {
          'User-Agent': this.userAgent,
          Accept:
            'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-IN,en;q=0.9',
        },
        redirect: 'follow',
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (response.url && !response.url.includes('news.google.com')) {
        resolvedUrl = response.url;
      }

      if (!response.ok) {
        return { resolvedUrl, imageUrl: null };
      }

      const contentType = response.headers.get('content-type') || '';
      if (!contentType.includes('text/html')) {
        return { resolvedUrl, imageUrl: null };
      }

      // Guard memory on Render Free 512MB: cap HTML string at 1.5MB
      const rawHtml = await response.text();
      const html =
        rawHtml.length > 1_500_000 ? rawHtml.slice(0, 1_500_000) : rawHtml;

      const $ = cheerio.load(html);
      const rawImage =
        $('meta[property="og:image"]').attr('content') ||
        $('meta[name="twitter:image"]').attr('content') ||
        $('meta[property="og:image:url"]').attr('content') ||
        $('meta[name="twitter:image:src"]').attr('content');

      const validatedImage = rawImage
        ? await this.validateImageUrl(rawImage.trim(), resolvedUrl)
        : null;

      // Parse full readable text with Readability + linkedom
      let fullText = '';
      let title =
        $('meta[property="og:title"]').attr('content') ||
        $('title').text() ||
        undefined;
      let author =
        $('meta[name="author"]').attr('content') ||
        $('meta[property="article:author"]').attr('content') ||
        undefined;

      try {
        const { parseHTML } = await import('linkedom');
        const { document } = parseHTML(html);
        const reader = new Readability(document as any);
        const parsed = reader.parse();
        if (parsed?.textContent && parsed.textContent.trim().length > 150) {
          fullText = parsed.textContent.replace(/\s+/g, ' ').trim();
          if (parsed.title) title = parsed.title;
          if (parsed.byline) author = parsed.byline;
        }
      } catch {
        // Fall through to Cheerio fallback
      }

      if (!fullText) {
        $(
          'nav, footer, aside, header, .ad, .ads, script, style, noscript',
        ).remove();
        const fallbackBody =
          $('article').text() || $('main').text() || $('p').text() || '';
        fullText = fallbackBody.replace(/\s+/g, ' ').trim();
      }

      if (fullText.length > 16000) {
        fullText = fullText.slice(0, 16000);
      }

      return {
        resolvedUrl,
        title: title?.trim(),
        author: author?.trim(),
        fullText: fullText || undefined,
        imageUrl: validatedImage,
      };
    } catch (err: any) {
      this.logger.debug(`Extraction skipped for ${rawUrl}: ${err.message}`);
      return { resolvedUrl, imageUrl: null };
    }
  }

  private async resolveGoogleNewsUrl(gnewsUrl: string): Promise<string | null> {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 6000);
      const res = await fetch(gnewsUrl, {
        headers: { 'User-Agent': this.userAgent },
        redirect: 'follow',
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (res.url && !res.url.includes('news.google.com')) {
        return res.url;
      }

      const html = await res.text();
      const $ = cheerio.load(html);

      // 1. Direct anchor or refresh URL if present
      const directHref =
        $('c-wiz a[href^="http"]').first().attr('href') ||
        $('a[rel="nofollow"][href^="http"]').first().attr('href');
      if (
        directHref &&
        !directHref.includes('news.google.com') &&
        !directHref.includes('google.com')
      ) {
        return directHref;
      }

      // 2. Google News batchexecute RPC decode (data-n-a-sg + data-n-a-ts + article id)
      const dataEl = $('[data-n-a-sg][data-n-a-ts]').first();
      const sg = dataEl.attr('data-n-a-sg');
      const ts = dataEl.attr('data-n-a-ts');
      const idMatch = gnewsUrl.match(/\/(?:rss\/)?articles\/([^?/#]+)/);
      const articleId = dataEl.attr('data-n-a-id') || idMatch?.[1];

      if (sg && ts && articleId) {
        const rpcPayload = [
          'Fbv4je',
          `["garturlreq",[["X","X",["X","X"],null,null,1,1,"US:en",null,1,null,null,null,null,null,0,1],"X","X",1,[1,1,1],1,1,null,0,0,null,0],"${articleId}",${ts},"${sg}"]`,
        ];
        const body = `f.req=${encodeURIComponent(JSON.stringify([[rpcPayload]]))}`;
        const rpcCtrl = new AbortController();
        const rpcTimeout = setTimeout(() => rpcCtrl.abort(), 5000);
        const rpcRes = await fetch(
          'https://news.google.com/_/DotsSplashUi/data/batchexecute',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
              'User-Agent': this.userAgent,
            },
            body,
            signal: rpcCtrl.signal,
          },
        );
        clearTimeout(rpcTimeout);

        if (rpcRes.ok) {
          const text = await rpcRes.text();
          const decodedUrl = extractGarturlFromBatchResponse(text);
          if (decodedUrl) {
            return decodedUrl;
          }
        }
      }

      // 3. Legacy base64 CBMi fallback
      if (articleId?.startsWith('CBM')) {
        const decoded = Buffer.from(articleId, 'base64').toString('utf8');
        const httpMatch = decoded.match(/https?:\/\/[^\s"'<>\\]+/);
        if (httpMatch?.[0] && !httpMatch[0].includes('news.google.com')) {
          return httpMatch[0];
        }
      }

      return null;
    } catch {
      return null;
    }
  }

  async validateImageUrl(
    rawImageUrl: string,
    pageUrl: string,
  ): Promise<string | null> {
    try {
      let resolved = rawImageUrl;
      if (resolved.startsWith('//')) {
        resolved = `https:${resolved}`;
      } else if (resolved.startsWith('/') || !resolved.startsWith('http')) {
        resolved = new URL(resolved, pageUrl).toString();
      }

      this.ssrfGuard.assertSafeUrl(resolved);

      const lower = resolved.toLowerCase();
      if (
        lower.endsWith('.svg') ||
        lower.includes('favicon') ||
        lower.includes('1x1') ||
        lower.includes('pixel') ||
        lower.includes('spacer') ||
        lower.includes('logo-small') ||
        lower.includes('googleusercontent.com') ||
        lower.includes('news.google.com')
      ) {
        return null;
      }

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 2500);
      const headRes = await fetch(resolved, {
        method: 'HEAD',
        headers: { 'User-Agent': this.userAgent },
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (!headRes.ok) {
        // Some CDNs block HEAD; allow if URL already looks like a real CDN image
        return headRes.status === 405 ? resolved : null;
      }

      const contentType = headRes.headers.get('content-type') || '';
      if (contentType && !contentType.startsWith('image/')) {
        return null;
      }

      const len = Number(headRes.headers.get('content-length') || 0);
      if (len > 0 && len < 4000) {
        return null;
      }

      return resolved;
    } catch {
      return null;
    }
  }
}
