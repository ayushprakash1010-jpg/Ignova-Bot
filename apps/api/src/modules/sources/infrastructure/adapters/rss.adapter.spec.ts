import { SsrfGuardService } from '../../../../common/security/ssrf-guard.service';
import { RssAdapter } from './rss.adapter';

const GOOGLE_NEWS = `<?xml version="1.0"?>
<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/"><channel><title>News</title>
  <item>
    <title>Forging plant halves scrap - Business Standard</title>
    <link>https://news.google.com/rss/articles/abc</link>
    <pubDate>Mon, 21 Dec 2026 04:00:00 GMT</pubDate>
    <description>Scrap fell from 4% to 2%.</description>
    <source url="https://www.business-standard.com">Business Standard</source>
    <media:content url="https://img.example/1.jpg" />
  </item>
  <item><title>No link</title></item>
</channel></rss>`;

describe('RssAdapter', () => {
  const adapter = new RssAdapter(new SsrfGuardService());
  const fetchMock = jest.fn();
  const read = () => adapter.fetch({ url: 'https://feed.example/rss' });

  beforeEach(() => {
    jest
      .spyOn(SsrfGuardService.prototype as any, 'resolve')
      .mockResolvedValue(['93.184.216.34']);
    fetchMock.mockReset();
    jest.spyOn(global, 'fetch').mockImplementation(fetchMock);
  });
  afterEach(() => jest.restoreAllMocks());

  it('reads the title, link, date and publisher of each item that has a link', async () => {
    fetchMock.mockResolvedValue(new Response(GOOGLE_NEWS));

    await expect(read()).resolves.toEqual([
      expect.objectContaining({
        title: 'Forging plant halves scrap - Business Standard',
        url: 'https://news.google.com/rss/articles/abc',
        publisher: 'Business Standard',
        publisherUrl: 'https://www.business-standard.com',
        publishedAt: new Date('2026-12-21T04:00:00Z'),
        rawText: 'Scrap fell from 4% to 2%.',
        imageUrl: 'https://img.example/1.jpg',
      }),
    ]);
  });

  it('turns HTML codes into characters, also when a feed encodes them twice', async () => {
    fetchMock.mockResolvedValue(
      new Response(`<rss version="2.0"><channel><item>
        <title>India&amp;#039;s forging plants &amp;amp; foundries</title>
        <link>https://feed.example/1?a=1&amp;b=2</link>
        <description><![CDATA[India&amp;#039;s plants cut scrap.]]></description>
        <source url="https://td.example">Tool &amp;amp; Die</source>
      </item></channel></rss>`),
    );

    await expect(read()).resolves.toEqual([
      expect.objectContaining({
        title: "India's forging plants & foundries",
        url: 'https://feed.example/1?a=1&b=2',
        rawText: "India's plants cut scrap.",
        publisher: 'Tool & Die',
      }),
    ]);
  });

  it('refuses private addresses without contacting them', async () => {
    await expect(
      adapter.fetch({ url: 'http://169.254.169.254/feed' }),
    ).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    [new Response('', { status: 401 }), 'refuses automated reading (HTTP 401)'],
    [new Response('', { status: 404 }), 'Nothing at this address (HTTP 404)'],
    [new Response('', { status: 503 }), 'an error (HTTP 503)'],
    [new Response('<!doctype html><html><p>Hi'), 'a web page, not an RSS'],
    [new Response('<rss><channel>'), 'not valid XML'],
  ])('says why a feed could not be read (%#)', async (response, reason) => {
    fetchMock.mockResolvedValue(response);
    await expect(read()).rejects.toThrow(reason);
  });

  it('says so when the site does not answer', async () => {
    fetchMock.mockRejectedValue(new DOMException('late', 'TimeoutError'));
    await expect(read()).rejects.toThrow('did not answer within 15 seconds');
  });
});
