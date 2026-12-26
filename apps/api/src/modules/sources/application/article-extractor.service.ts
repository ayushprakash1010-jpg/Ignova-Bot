import { Injectable, Logger } from '@nestjs/common';
import * as cheerio from 'cheerio';
import { Readability } from '@mozilla/readability';
import { decodeEntities } from '../../../common/utils/decode-entities';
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

export interface ReadFailure {
  /** Whether Google News kept back the address, or the site its page. */
  at: 'google' | 'publisher';
  /** Short, for logs and the dashboard, e.g. "HTTP 403". */
  reason: string;
}

export interface ExtractedArticlePayload {
  resolvedUrl: string;
  title?: string;
  author?: string;
  /** The page's own og:site_name. */
  siteName?: string;
  fullText?: string;
  /** Why there is no text. Not set when there is. */
  failure?: ReadFailure;
}

function reasonOf(err: any): string {
  if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
    return 'no answer in time';
  }
  return err?.cause?.code || err?.message || 'unknown error';
}

@Injectable()
export class ArticleExtractorService {
  private readonly logger = new Logger(ArticleExtractorService.name);
  /** Google sometimes keeps back an address it gives a moment later. */
  protected readonly retryDelayMs: number = 3000;
  private readonly userAgent =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36';

  constructor(private readonly ssrfGuard: SsrfGuardService) {}

  /**
   * Resolves Google News wrapper URLs to the canonical publisher URL when possible,
   * and extracts the full readable article text via Readability + linkedom.
   * Never throws: `failure` says why an article gave no text.
   */
  async extractFromUrl(rawUrl: string): Promise<ExtractedArticlePayload> {
    let resolvedUrl = rawUrl;
    let at: ReadFailure['at'] = 'publisher';
    const failed = (reason: string): ExtractedArticlePayload => {
      this.logger.debug(`Could not read ${resolvedUrl}: ${reason}`);
      return { resolvedUrl, failure: { at, reason } };
    };
    try {
      if (isGoogleNewsUrl(rawUrl)) {
        at = 'google';
        resolvedUrl = await this.resolveGoogleNewsUrl(rawUrl).catch(
          async (err) => {
            this.logger.debug(`Trying ${rawUrl} again: ${reasonOf(err)}`);
            await new Promise((done) => setTimeout(done, this.retryDelayMs));
            return this.resolveGoogleNewsUrl(rawUrl);
          },
        );
        at = 'publisher';
      }

      const response = await this.ssrfGuard.fetch(resolvedUrl, {
        headers: {
          'User-Agent': this.userAgent,
          Accept:
            'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-IN,en;q=0.9',
        },
        signal: AbortSignal.timeout(8500),
      });

      if (response.url && !response.url.includes('news.google.com')) {
        resolvedUrl = response.url;
      }

      if (!response.ok) return failed(`HTTP ${response.status}`);

      const contentType = response.headers.get('content-type') || '';
      if (!contentType.includes('text/html')) return failed('not a web page');

      // Guard memory on Render Free 512MB: cap HTML string at 1.5MB
      const rawHtml = await response.text();
      const html =
        rawHtml.length > 1_500_000 ? rawHtml.slice(0, 1_500_000) : rawHtml;

      const $ = cheerio.load(html);
      const siteName = $('meta[property="og:site_name"]').attr('content');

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
        ...(fullText ? {} : failed('no readable text')),
        resolvedUrl,
        title: title && decodeEntities(title).trim(),
        author: author && decodeEntities(author).trim(),
        siteName: siteName && decodeEntities(siteName).trim(),
        fullText: fullText ? decodeEntities(fullText) : undefined,
      };
    } catch (err: any) {
      return failed(reasonOf(err));
    }
  }

  /** The publisher's address behind a Google News link. Throws when Google doesn't give it. */
  private async resolveGoogleNewsUrl(gnewsUrl: string): Promise<string> {
    const res = await this.ssrfGuard.fetch(gnewsUrl, {
      headers: { 'User-Agent': this.userAgent },
      signal: AbortSignal.timeout(6000),
    });

    // Google's own "unusual traffic" and consent pages are not the article.
    if (res.url && !/(^|\.)google\.com$/.test(new URL(res.url).hostname)) {
      return res.url;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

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
    let problem = 'the page has no link to the article';

    if (sg && ts && articleId) {
      const rpcPayload = [
        'Fbv4je',
        `["garturlreq",[["X","X",["X","X"],null,null,1,1,"US:en",null,1,null,null,null,null,null,0,1],"X","X",1,[1,1,1],1,1,null,0,0,null,0],"${articleId}",${ts},"${sg}"]`,
      ];
      const rpcRes = await fetch(
        'https://news.google.com/_/DotsSplashUi/data/batchexecute',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
            'User-Agent': this.userAgent,
          },
          body: `f.req=${encodeURIComponent(JSON.stringify([[rpcPayload]]))}`,
          signal: AbortSignal.timeout(5000),
        },
      );
      const decodedUrl = rpcRes.ok
        ? extractGarturlFromBatchResponse(await rpcRes.text())
        : null;
      if (decodedUrl && !isGoogleNewsUrl(decodedUrl)) return decodedUrl;
      problem = rpcRes.ok
        ? 'the answer has no address'
        : `HTTP ${rpcRes.status}`;
    }

    // 3. Legacy base64 CBMi fallback
    if (articleId?.startsWith('CBM')) {
      const decoded = Buffer.from(articleId, 'base64').toString('utf8');
      const httpMatch = decoded.match(/https?:\/\/[^\s"'<>\\]+/);
      if (httpMatch?.[0] && !httpMatch[0].includes('news.google.com')) {
        return httpMatch[0];
      }
    }

    throw new Error(problem);
  }
}
