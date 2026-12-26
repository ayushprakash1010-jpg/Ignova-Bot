import { createServer } from 'http';
import { AddressInfo } from 'net';
import {
  BufferPublisherService,
  interpretWebhookResponse,
  toLinkedInPostUrl,
} from './buffer-publisher.service';
import { UnknownOutcomeError } from '../domain/send-errors';

const ORG_ID = '145446950';
const COMPANY_POSTS_URL = `https://www.linkedin.com/company/${ORG_ID}/posts/`;

describe('interpretWebhookResponse', () => {
  it('treats Make.com\'s default "Accepted" reply as delivered but unconfirmed', () => {
    expect(interpretWebhookResponse('Accepted', ORG_ID)).toEqual({
      url: COMPANY_POSTS_URL,
      confirmed: false,
    });
    expect(interpretWebhookResponse('', ORG_ID).confirmed).toBe(false);
  });

  it('confirms when the scenario returns a post URN', () => {
    expect(
      interpretWebhookResponse('{"postUrn":"urn:li:share:7311"}', ORG_ID),
    ).toEqual({
      url: 'https://www.linkedin.com/feed/update/urn:li:share:7311',
      confirmed: true,
    });
    expect(
      interpretWebhookResponse('{"id":"urn:li:ugcPost:42"}', ORG_ID).url,
    ).toBe('https://www.linkedin.com/feed/update/urn:li:ugcPost:42');
  });

  it('confirms when the scenario returns a LinkedIn post URL or a bare URN', () => {
    const url = 'https://www.linkedin.com/feed/update/urn:li:share:99';
    expect(
      interpretWebhookResponse(JSON.stringify({ postUrl: url }), ORG_ID),
    ).toEqual({ url, confirmed: true });
    expect(interpretWebhookResponse('urn:li:share:555', ORG_ID)).toEqual({
      url: 'https://www.linkedin.com/feed/update/urn:li:share:555',
      confirmed: true,
    });
  });

  it('reports scenario failures returned in the body', () => {
    expect(
      interpretWebhookResponse(
        '{"status":"error","error":"Image too large"}',
        ORG_ID,
      ).error,
    ).toBe('Image too large');
    expect(
      interpretWebhookResponse('{"ok":false,"message":"Token expired"}', ORG_ID)
        .error,
    ).toBe('Token expired');
  });

  it('ignores unrelated JSON and non-LinkedIn links', () => {
    expect(
      interpretWebhookResponse('{"hello":"world"}', ORG_ID).confirmed,
    ).toBe(false);
    expect(
      interpretWebhookResponse('{"postUrl":"https://evil.example/x"}', ORG_ID)
        .confirmed,
    ).toBe(false);
  });
});

describe('toLinkedInPostUrl', () => {
  it('only accepts linkedin.com URLs and post URNs', () => {
    expect(toLinkedInPostUrl('javascript:alert(1)')).toBeNull();
    expect(toLinkedInPostUrl('https://linkedin.com.evil.io/x')).toBeNull();
    expect(toLinkedInPostUrl(12345)).toBeNull();
    expect(toLinkedInPostUrl('urn:li:activity:123')).toBe(
      'https://www.linkedin.com/feed/update/urn:li:activity:123',
    );
  });
});

describe('BufferPublisherService.publishToLinkedInCompanyPage', () => {
  const originalFetch = global.fetch;
  const env: Record<string, string | undefined> = {
    COMPANY_PAGE_WEBHOOK_URL: 'https://hook.eu2.make.com/abc',
    LINKEDIN_ORGANIZATION_ID: ORG_ID,
  };
  const config = { get: jest.fn((key: string) => env[key]) };
  const service = new BufferPublisherService(config as any);

  afterEach(() => {
    global.fetch = originalFetch;
    env.COMPANY_PAGE_WEBHOOK_URL = 'https://hook.eu2.make.com/abc';
  });

  const mockFetch = (status: number, body: string) => {
    const fn = jest.fn().mockResolvedValue({
      ok: status >= 200 && status < 300,
      status,
      text: jest.fn().mockResolvedValue(body),
    });
    global.fetch = fn as any;
    return fn;
  };

  it('throws when the webhook is not configured', async () => {
    env.COMPANY_PAGE_WEBHOOK_URL = undefined;
    await expect(
      service.publishToLinkedInCompanyPage({ content: 'Post' }),
    ).rejects.toThrow('Company Page webhook not configured');
  });

  it('sends exactly the fields the Make.com scenario expects', async () => {
    const fetchMock = mockFetch(200, '{"postUrn":"urn:li:share:1"}');

    const result = await service.publishToLinkedInCompanyPage({
      content: 'Post body',
      imageUrl: 'https://img.example/cover.png',
      carouselPdfUrl: null,
      mediaType: 'IMAGE',
      title: 'Plant expansion',
      scheduledPostId: 'post-1',
    });

    expect(result).toEqual({
      url: 'https://www.linkedin.com/feed/update/urn:li:share:1',
      confirmed: true,
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://hook.eu2.make.com/abc');
    // Not objectContaining: a renamed or extra field could break the scenario.
    expect(JSON.parse(init.body)).toEqual({
      content: 'Post body',
      imageUrl: 'https://img.example/cover.png',
      carouselPdfUrl: null,
      organizationId: ORG_ID,
      source: 'ignova-bot',
      timestamp: expect.any(String),
      mediaType: 'IMAGE',
      title: 'Plant expansion',
      scheduledPostId: 'post-1',
    });
  });

  it('returns an unconfirmed result when Make only replies "Accepted"', async () => {
    mockFetch(200, 'Accepted');
    await expect(
      service.publishToLinkedInCompanyPage({ content: 'Post' }),
    ).resolves.toEqual({ url: COMPANY_POSTS_URL, confirmed: false });
  });

  it('throws on non-2xx responses and on reported scenario errors', async () => {
    mockFetch(500, 'LinkedIn module failed');
    await expect(
      service.publishToLinkedInCompanyPage({ content: 'Post' }),
    ).rejects.toThrow('HTTP 500');

    mockFetch(200, '{"status":"error","error":"Token expired"}');
    await expect(
      service.publishToLinkedInCompanyPage({ content: 'Post' }),
    ).rejects.toThrow('Token expired');
  });

  const failure = () =>
    service.publishToLinkedInCompanyPage({ content: 'Post' }).catch((e) => e);

  it('says a timeout may still have published the post', async () => {
    const timeout = Object.assign(new Error('aborted'), {
      name: 'TimeoutError',
    });
    global.fetch = jest.fn().mockRejectedValue(timeout) as any;

    const error = await failure();

    expect(error).toBeInstanceOf(UnknownOutcomeError);
    expect(error.message).toContain('check LinkedIn before sending it again');
  });

  // Real sockets: what `fetch` reports is not something to guess at.
  it('tells a dropped connection from one that was never made', async () => {
    const server = createServer((req) => req.socket.destroy());
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const { port } = server.address() as AddressInfo;
    env.COMPANY_PAGE_WEBHOOK_URL = `http://127.0.0.1:${port}/hook`;

    expect(await failure()).toBeInstanceOf(UnknownOutcomeError);

    await new Promise((done) => server.close(done));
    const refused = await failure();
    expect(refused).not.toBeInstanceOf(UnknownOutcomeError);
    expect(refused.message).toBe(
      'Could not reach Make.com (ECONNREFUSED). Nothing was sent.',
    );
  });
});
