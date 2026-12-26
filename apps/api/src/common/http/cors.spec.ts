import { allowedOrigins, corsOptions } from './cors';

describe('allowedOrigins', () => {
  it('always allows the web app and local development', () => {
    const origins = allowedOrigins({});

    expect(origins).toContain('https://ignova-bot.vercel.app');
    expect(origins).toContain('http://localhost:3000');
  });

  it('adds FRONTEND_URL and CORS_ORIGINS, without paths or closing slashes', () => {
    const origins = allowedOrigins({
      frontendUrl: 'https://studio.example/',
      corsOrigins: ' https://preview-1.vercel.app/login , http://10.0.0.2:3000',
    });

    expect(origins).toContain('https://studio.example');
    expect(origins).toContain('https://preview-1.vercel.app');
    expect(origins).toContain('http://10.0.0.2:3000');
    expect(origins).toContain('http://localhost:3000');
  });

  it('ignores what is not a web address', () => {
    expect(
      allowedOrigins({ frontendUrl: 'studio', corsOrigins: '*,, ftp://x' }),
    ).toEqual(allowedOrigins({}));
  });
});

describe('corsOptions', () => {
  const answer = (origin?: string) => {
    const callback = jest.fn();
    const { origin: check } = corsOptions(allowedOrigins({}));
    (check as any)(origin, callback);
    return callback.mock.calls[0];
  };

  it('allows known sites, and calls that come from no site', () => {
    expect(answer('https://ignova-bot.vercel.app')).toEqual([null, true]);
    expect(answer(undefined)).toEqual([null, true]);
  });

  // An error here would answer 500 to every request from the site.
  it.each([
    'https://someone-else.vercel.app',
    'https://ignova-bot.vercel.app.evil.example',
    'http://ignova-bot.vercel.app',
  ])('refuses %s without an error', (origin) => {
    expect(answer(origin)).toEqual([null, false]);
  });
});
