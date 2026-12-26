import { buildCoverUrl, toPublicImageUrl, webBaseUrl } from './cover-url';

const BASE = 'https://ignova-bot.vercel.app';

describe('webBaseUrl', () => {
  it('uses FRONTEND_URL without a trailing slash, else the live address', () => {
    expect(webBaseUrl({ get: () => 'https://app.example.com/' } as any)).toBe(
      'https://app.example.com',
    );
    expect(webBaseUrl({ get: () => '' } as any)).toBe(BASE);
  });

  it('ignores a local address in production only', () => {
    const config = (NODE_ENV: string) =>
      ({
        get: (key: string) =>
          ({ NODE_ENV, FRONTEND_URL: 'http://localhost:3000' })[key],
      }) as any;
    expect(webBaseUrl(config('production'))).toBe(BASE);
    expect(webBaseUrl(config('development'))).toBe('http://localhost:3000');
  });
});

describe('buildCoverUrl', () => {
  it('builds a full https URL with the whole headline', () => {
    const title =
      'Tata AutoComp wins the Deming Prize & cuts rejections by 38% at its Pune plant';
    const url = new URL(
      buildCoverUrl(BASE, { title, topic: 'SIX_SIGMA', seed: 42 }),
    );
    expect(url.origin + url.pathname).toBe(`${BASE}/api/og`);
    expect(url.searchParams.get('title')).toBe(title);
    expect(url.searchParams.get('topic')).toBe('SIX_SIGMA');
    expect(url.searchParams.get('seed')).toBe('42');
  });

  it('leaves out what it was not given', () => {
    const url = new URL(buildCoverUrl(BASE, { title: 'T', topic: null }));
    expect(url.searchParams.has('topic')).toBe(false);
    expect(url.searchParams.has('seed')).toBe(false);
  });
});

describe('toPublicImageUrl', () => {
  it('turns the relative cover path the studio used to save into a full URL', () => {
    expect(toPublicImageUrl('/api/og?title=Kaizen%20week&seed=7', BASE)).toBe(
      `${BASE}/api/og?title=Kaizen%20week&seed=7`,
    );
  });

  it('moves covers from a preview or local address to the public one', () => {
    for (const origin of [
      'https://ignova-bot-git-main-team.vercel.app',
      'http://localhost:3000',
    ]) {
      expect(toPublicImageUrl(`${origin}/api/og?title=A`, BASE)).toBe(
        `${BASE}/api/og?title=A`,
      );
    }
  });

  it('keeps a hosted https image as it is', () => {
    const blob =
      'https://abc123.public.blob.vercel-storage.com/ignova/infographic.png';
    expect(toPublicImageUrl(blob, BASE)).toBe(blob);
  });

  it.each([
    ['a data URL', 'data:image/png;base64,AAAA'],
    ['plain http', 'http://images.example.com/a.png'],
    ['a protocol-relative link', '//evil.example/a.png'],
    ['a script link', 'javascript:alert(1)'],
    ['an IP address', 'https://169.254.169.254/latest'],
    ['a local host', 'https://localhost/a.png'],
    ['nothing', '   '],
  ])('rejects %s', (_label, value) => {
    expect(toPublicImageUrl(value, BASE)).toBeNull();
  });
});
