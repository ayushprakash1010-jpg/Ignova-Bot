import {
  ArticleExtractorService,
  isGoogleNewsUrl,
} from './article-extractor.service';
import { SsrfGuardService } from '../../../common/security/ssrf-guard.service';

describe('ArticleExtractorService URL safety', () => {
  let fetchSpy: jest.SpyInstance;
  let extractor: ArticleExtractorService;

  beforeEach(() => {
    fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue(
      new Response('<html><body><p>Hello</p></body></html>', {
        headers: { 'content-type': 'text/html' },
      }),
    );
    extractor = new ArticleExtractorService(new SsrfGuardService());
  });

  afterEach(() => jest.restoreAllMocks());

  it('recognises Google News by hostname only', () => {
    expect(isGoogleNewsUrl('https://news.google.com/rss/articles/CBMi')).toBe(
      true,
    );
    expect(
      isGoogleNewsUrl('http://169.254.169.254/latest?x=news.google.com'),
    ).toBe(false);
    expect(isGoogleNewsUrl('not a url')).toBe(false);
  });

  it('never requests an internal address, even one that mentions news.google.com', async () => {
    const result = await extractor.extractFromUrl(
      'http://169.254.169.254/latest/meta-data?ref=news.google.com',
    );

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result.fullText).toBeUndefined();
  });

  it('fetches an ordinary URL directly instead of through the Google News resolver', async () => {
    await extractor.extractFromUrl(
      'https://example.com/story?ref=news.google.com',
    );

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy.mock.calls[0][0]).toBe(
      'https://example.com/story?ref=news.google.com',
    );
  });
});
