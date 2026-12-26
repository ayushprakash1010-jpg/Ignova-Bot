import { Logger } from '@nestjs/common';
import { SsrfGuardService } from '../../../../common/security/ssrf-guard.service';
import { WebAdapter } from './web.adapter';

const page = (title: string) => `<html><head><title>${title}</title>
  <meta property="og:site_name" content="Plant Weekly"></head>
  <body><nav>Menu</nav><article>${title} in   detail.</article></body></html>`;

describe('WebAdapter', () => {
  const adapter = new WebAdapter(new SsrfGuardService());
  const fetchMock = jest.fn();

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    jest
      .spyOn(SsrfGuardService.prototype as any, 'resolve')
      .mockResolvedValue(['93.184.216.34']);
    fetchMock.mockReset();
    jest.spyOn(global, 'fetch').mockImplementation(fetchMock);
  });
  afterEach(() => jest.restoreAllMocks());

  it('reads the title, publisher and article text, without the menus', async () => {
    fetchMock.mockResolvedValue(new Response(page('Kaizen')));

    await expect(
      adapter.fetch({ url: 'https://site.example/kaizen' }),
    ).resolves.toEqual([
      expect.objectContaining({
        title: 'Kaizen',
        publisher: 'Plant Weekly',
        rawText: 'Kaizen in detail.',
      }),
    ]);
  });

  it('refuses private addresses without contacting them', async () => {
    await expect(
      adapter.fetch({ url: 'http://169.254.169.254/' }),
    ).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  describe('index page', () => {
    const index = {
      url: 'https://site.example/',
      config: { isIndexPage: true, linkSelector: 'a.story' },
    };
    const links = new Response(
      '<a class="story" href="/one">1</a><a class="story" href="/two">2</a>',
    );

    it('skips a page that fails and keeps the rest', async () => {
      fetchMock
        .mockResolvedValueOnce(links.clone())
        .mockResolvedValueOnce(new Response('', { status: 500 }))
        .mockResolvedValueOnce(new Response(page('Two')));

      const articles = await adapter.fetch(index);
      expect(articles.map(({ title }) => title)).toEqual(['Two']);
    });

    it('fails when none of its pages can be read', async () => {
      fetchMock
        .mockResolvedValueOnce(links.clone())
        .mockResolvedValue(new Response('', { status: 403 }));

      await expect(adapter.fetch(index)).rejects.toThrow(
        'None of its pages could be read. The site refuses automated reading (HTTP 403)',
      );
    });
  });
});
