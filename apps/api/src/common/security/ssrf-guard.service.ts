import { BadRequestException, Injectable } from '@nestjs/common';
import { lookup } from 'dns/promises';
import * as net from 'net';

const MAX_REDIRECTS = 5;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

/** Addresses that are not on the public internet. */
const PRIVATE_ADDRESSES = new net.BlockList();
for (const [address, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10], // carrier-grade NAT
  ['127.0.0.0', 8],
  ['169.254.0.0', 16], // link-local, including cloud metadata
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15], // network testing
  ['224.0.0.0', 4], // multicast
  ['240.0.0.0', 4], // reserved and broadcast
] as const) {
  PRIVATE_ADDRESSES.addSubnet(address, prefix);
}
for (const [address, prefix] of [
  ['::', 128],
  ['::1', 128],
  ['64:ff9b::', 96], // NAT64: an IPv4 address in disguise
  ['2002::', 16], // 6to4: likewise
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
] as const) {
  PRIVATE_ADDRESSES.addSubnet(address, prefix, 'ipv6');
}

/** BlockList also applies the IPv4 rules to IPv4-mapped IPv6 addresses. */
const isPrivate = (address: string) =>
  PRIVATE_ADDRESSES.check(address, net.isIPv6(address) ? 'ipv6' : 'ipv4');

/**
 * Keeps the API from being used to reach private networks (SSRF). Every
 * address that comes from a user, a feed or a web page goes through here.
 */
@Injectable()
export class SsrfGuardService {
  /**
   * Checks the address as written, without a network call. Use it to refuse a
   * bad address early; `fetch` does the complete check.
   *
   * @throws BadRequestException if the URL is invalid or unsafe.
   */
  assertSafeUrl(rawUrl: string): void {
    let url: URL;
    try {
      url = new URL(rawUrl);
    } catch {
      throw new BadRequestException('Invalid URL format');
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new BadRequestException(
        'Only HTTP and HTTPS protocols are allowed',
      );
    }

    const host = hostOf(url);
    if (host === 'localhost' || host.endsWith('.localhost')) {
      throw new BadRequestException('Local hostnames are not allowed');
    }
    if (net.isIP(host) && isPrivate(host)) {
      throw new BadRequestException(
        'Internal or reserved IP addresses are not allowed',
      );
    }
  }

  /**
   * `fetch` for reading a public page or file. The address, and each address it
   * redirects to, must point to the public internet.
   *
   * The name is looked up once here and again by `fetch` itself, so a server
   * that changes its DNS answer between the two is not caught.
   */
  async fetch(
    rawUrl: string,
    init: Omit<RequestInit, 'redirect' | 'method' | 'body'> = {},
  ): Promise<Response> {
    let url = rawUrl;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      await this.assertPublicAddress(url);
      const response = await fetch(url, { ...init, redirect: 'manual' });
      const next = response.headers.get('location');
      if (!REDIRECT_STATUSES.has(response.status) || !next) return response;

      // Not needed, and unread bodies hold on to their connection.
      await response.body?.cancel();
      url = new URL(next, url).href;
    }
    throw new Error(`Too many redirects (more than ${MAX_REDIRECTS})`);
  }

  private async assertPublicAddress(rawUrl: string): Promise<void> {
    this.assertSafeUrl(rawUrl);
    const host = hostOf(new URL(rawUrl));
    if (net.isIP(host)) return;
    if ((await this.resolve(host)).some(isPrivate)) {
      throw new BadRequestException(
        'This address points to a private network, which is not allowed',
      );
    }
  }

  protected async resolve(host: string): Promise<string[]> {
    const addresses = await lookup(host, { all: true });
    return addresses.map(({ address }) => address);
  }
}

/** Lower case, without the brackets of an IPv6 address or a closing dot. */
function hostOf(url: URL): string {
  return url.hostname.replace(/^\[(.*)\]$/, '$1').replace(/\.$/, '');
}
