import {
  ArticleExtractorService,
  extractGarturlFromBatchResponse,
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
    jest
      .spyOn(SsrfGuardService.prototype as any, 'resolve')
      .mockResolvedValue(['93.184.216.34']);
    extractor = new ArticleExtractorService(new SsrfGuardService());
    (extractor as any).retryDelayMs = 0;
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

  it('decodes Google News batchexecute payloads with escaped quotes and unicode query params', () => {
    const rpcBody = `)]}'

[["wrb.fr","Fbv4je","[\\"garturlres\\",\\"https://www.potatopro.com/news/2026/pepsico-india?a\\u003d1\\u0026b\\u003d2\\",1]",null,null,null,""]]`;

    expect(extractGarturlFromBatchResponse(rpcBody)).toBe(
      'https://www.potatopro.com/news/2026/pepsico-india?a=1&b=2',
    );
  });

  it('resolves a Google News URL via batchexecute and fetches the canonical publisher page', async () => {
    fetchSpy
      .mockResolvedValueOnce(
        new Response(
          '<html><body><div data-n-a-sg="sig1" data-n-a-ts="12345" data-n-a-id="CBMiTest"></div></body></html>',
          { headers: { 'content-type': 'text/html' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          `)]}'\n\n[["wrb.fr","Fbv4je","[\\"garturlres\\",\\"https://publisher.example/india-plant\\",1]",null,null,null,""]]`,
          { headers: { 'content-type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          '<html><body><article><p>' +
            'A real Indian manufacturing plant expansion story. '.repeat(20) +
            '</p></article></body></html>',
          { headers: { 'content-type': 'text/html' } },
        ),
      );

    const result = await extractor.extractFromUrl(
      'https://news.google.com/rss/articles/CBMiTest?oc=5',
    );

    expect(result.resolvedUrl).toBe('https://publisher.example/india-plant');
    expect(result.fullText).toContain('Indian manufacturing plant expansion');
    expect(result.failure).toBeUndefined();
    expect(fetchSpy).toHaveBeenCalledTimes(3);
  });

  it('tries a link again when Google News keeps back the address', async () => {
    fetchSpy
      .mockResolvedValueOnce(new Response('', { status: 429 }))
      .mockResolvedValueOnce(
        new Response(
          '<div data-n-a-sg="sig1" data-n-a-ts="12345" data-n-a-id="CBMiTest"></div>',
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          `[["wrb.fr","Fbv4je","[\\"garturlres\\",\\"https://publisher.example/plant\\",1]"]]`,
        ),
      );

    await expect(
      extractor.extractFromUrl('https://news.google.com/rss/articles/CBMiTest'),
    ).resolves.toMatchObject({
      resolvedUrl: 'https://publisher.example/plant',
      fullText: 'Hello',
    });
  });

  it('says that Google News did not give the address, and opens nothing else', async () => {
    fetchSpy.mockImplementation(() => {
      const blocked = new Response('', { status: 429 });
      Object.defineProperty(blocked, 'url', {
        value: 'https://www.google.com/sorry/index',
      });
      return Promise.resolve(blocked);
    });
    const url = 'https://news.google.com/rss/articles/CBMiTest';

    await expect(extractor.extractFromUrl(url)).resolves.toEqual({
      resolvedUrl: url,
      failure: { at: 'google', reason: 'HTTP 429' },
    });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it.each([
    [() => new Response('', { status: 403 }), 'HTTP 403'],
    [
      () =>
        new Response('%PDF', {
          headers: { 'content-type': 'application/pdf' },
        }),
      'not a web page',
    ],
    [
      () =>
        new Response('<html><body></body></html>', {
          headers: { 'content-type': 'text/html' },
        }),
      'no readable text',
    ],
    [
      () => {
        throw new DOMException('late', 'TimeoutError');
      },
      'no answer in time',
    ],
  ])('says why a page gave no text (%#)', async (answer, reason) => {
    fetchSpy.mockImplementation(async () => answer());

    const page = await extractor.extractFromUrl('https://publisher.example/x');

    expect(page.fullText).toBeUndefined();
    expect(page.failure).toEqual({ at: 'publisher', reason });
  });
});
