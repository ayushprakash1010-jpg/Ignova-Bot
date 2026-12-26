import { Test, TestingModule } from '@nestjs/testing';
import { SsrfGuardService } from './ssrf-guard.service';
import { BadRequestException } from '@nestjs/common';

describe('SsrfGuardService', () => {
  let service: SsrfGuardService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [SsrfGuardService],
    }).compile();

    service = module.get<SsrfGuardService>(SsrfGuardService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('assertSafeUrl', () => {
    it('throws BadRequestException on 169.254.169.254 (AWS metadata)', () => {
      expect(() => service.assertSafeUrl('http://169.254.169.254/')).toThrow(
        BadRequestException,
      );
    });

    it('throws BadRequestException on 10.0.0.1 (Internal IP)', () => {
      expect(() => service.assertSafeUrl('http://10.0.0.1/')).toThrow(
        BadRequestException,
      );
    });

    it('throws BadRequestException on localhost', () => {
      expect(() => service.assertSafeUrl('http://localhost:3000')).toThrow(
        BadRequestException,
      );
    });

    it('throws BadRequestException for ftp protocol', () => {
      expect(() => service.assertSafeUrl('ftp://example.com')).toThrow(
        BadRequestException,
      );
    });

    it('passes for a valid external URL (HTTPS)', () => {
      expect(() => service.assertSafeUrl('https://nasscom.in/')).not.toThrow();
    });

    it('passes for a valid external URL (HTTP)', () => {
      expect(() => service.assertSafeUrl('http://example.com/')).not.toThrow();
    });

    it('throws BadRequestException for loopback IP', () => {
      expect(() => service.assertSafeUrl('http://127.0.0.1/')).toThrow(
        BadRequestException,
      );
    });

    it('throws BadRequestException for IPv6 loopback', () => {
      expect(() => service.assertSafeUrl('http://[::1]/')).toThrow(
        BadRequestException,
      );
    });

    it('throws BadRequestException for invalid URL string', () => {
      expect(() => service.assertSafeUrl('not-a-url')).toThrow(
        BadRequestException,
      );
    });
  });

  it.each([
    'http://[::ffff:127.0.0.1]/', // the URL parser rewrites this to ::ffff:7f00:1
    'http://[::ffff:169.254.169.254]/',
    'http://[64:ff9b::7f00:1]/',
    'http://100.64.0.1/',
    'http://2130706433/', // 127.0.0.1 as one number
    'http://0x7f.1/',
    'http://localhost./',
    'http://api.localhost/',
  ])('refuses %s, a private address in disguise', (url) => {
    expect(() => service.assertSafeUrl(url)).toThrow(BadRequestException);
  });

  describe('fetch', () => {
    const PUBLIC = '93.184.216.34';
    let addresses: Record<string, string[]>;
    let fetchMock: jest.Mock;
    const redirect = (location: string, status = 302) =>
      new Response(null, { status, headers: { location } });

    beforeEach(() => {
      addresses = {};
      jest
        .spyOn(service as any, 'resolve')
        .mockImplementation((host: any) =>
          Promise.resolve(addresses[host] ?? [PUBLIC]),
        );
      fetchMock = jest.fn();
      jest.spyOn(global, 'fetch').mockImplementation(fetchMock);
    });

    afterEach(() => jest.restoreAllMocks());

    it('follows redirects between public sites, relative ones too', async () => {
      fetchMock
        .mockResolvedValueOnce(redirect('https://www.site.example/news', 301))
        .mockResolvedValueOnce(redirect('/news/today'))
        .mockResolvedValueOnce(new Response('hello'));

      const response = await service.fetch('http://site.example/', {
        headers: { Accept: 'text/html' },
      });

      expect(await response.text()).toBe('hello');
      expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
        'http://site.example/',
        'https://www.site.example/news',
        'https://www.site.example/news/today',
      ]);
      expect(fetchMock.mock.calls[2][1]).toEqual({
        headers: { Accept: 'text/html' },
        redirect: 'manual',
      });
    });

    it.each(['http://169.254.169.254/latest/meta-data', 'file:///etc/passwd'])(
      'never follows a redirect to %s',
      async (target) => {
        fetchMock.mockResolvedValueOnce(redirect(target));

        await expect(service.fetch('https://site.example/')).rejects.toThrow(
          BadRequestException,
        );
        expect(fetchMock).toHaveBeenCalledTimes(1);
      },
    );

    it('refuses a public name that points to a private address', async () => {
      addresses['intranet.site.example'] = [PUBLIC, '10.0.0.5'];

      await expect(
        service.fetch('https://intranet.site.example/'),
      ).rejects.toThrow(/private network/);
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('gives up on a redirect loop', async () => {
      fetchMock.mockImplementation(() =>
        Promise.resolve(redirect('https://site.example/')),
      );

      await expect(service.fetch('https://site.example/')).rejects.toThrow(
        /Too many redirects/,
      );
      expect(fetchMock).toHaveBeenCalledTimes(6);
    });

    it('returns an answer that is not a redirect as it is', async () => {
      fetchMock.mockResolvedValueOnce(new Response(null, { status: 304 }));

      await expect(
        service.fetch('https://site.example/'),
      ).resolves.toMatchObject({ status: 304 });
    });
  });
});
