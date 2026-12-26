import {
  googleNewsPublisher,
  knownPublisher,
  publisherToCredit,
  publishersToCredit,
  resolvePublisher,
  stripPublisherSuffix,
} from './publisher';

describe('knownPublisher', () => {
  it('prefers the most specific domain', () => {
    expect(
      knownPublisher('https://auto.economictimes.indiatimes.com/news/x'),
    ).toBe('ET Auto');
    expect(
      knownPublisher('https://economictimes.indiatimes.com/industry/x'),
    ).toBe('The Economic Times');
    expect(knownPublisher('https://m.economictimes.indiatimes.com/x')).toBe(
      'The Economic Times',
    );
  });

  it('does not match look-alike domains', () => {
    expect(knownPublisher('https://notreuters.com/x')).toBeUndefined();
    expect(knownPublisher('https://reuters.com.example.org/x')).toBeUndefined();
    expect(knownPublisher('not a url')).toBeUndefined();
  });
});

describe('resolvePublisher', () => {
  it('uses the feed name, then the page name, then the domain', () => {
    const url = 'https://www.example-trade.in/story';
    expect(
      resolvePublisher({ url, feedPublisher: 'Trade Weekly', siteName: 'TW' }),
    ).toBe('Trade Weekly');
    expect(resolvePublisher({ url, siteName: 'TW Online' })).toBe('TW Online');
    expect(resolvePublisher({ url })).toBe('example-trade.in');
  });

  it('never credits Google News for an undecoded link', () => {
    expect(
      resolvePublisher({ url: 'https://news.google.com/rss/articles/abc' }),
    ).toBeUndefined();
  });
});

describe('publisherToCredit', () => {
  // The names of the feeds these articles came from must never reach a post.
  it('credits the site, not the internal feed label', () => {
    expect(
      publisherToCredit({
        externalUrl: 'https://www.autocarpro.in/news/x',
        source: { url: 'https://news.google.com/rss/search?q=six+sigma' },
        publisher: 'Six Sigma & Zero Defect Quality — GNews',
      }),
    ).toBe('Autocar Professional');
    expect(
      publisherToCredit({
        externalUrl: 'https://smalltown-news.in/x',
        publisher: 'Ignova Intelligence',
        source: { url: 'https://example.com/feed' },
      }),
    ).toBe('smalltown-news.in');
  });

  it('reads the publisher older hunted articles kept in `author`', () => {
    const hunted = {
      externalUrl: 'https://news.google.com/rss/articles/abc',
      source: { url: 'https://news.google.com/ignova-hunter' },
    };
    expect(publisherToCredit({ ...hunted, author: 'The Hans India' })).toBe(
      'The Hans India',
    );
    expect(
      publisherToCredit({ ...hunted, author: 'Ignova AI Hunter' }),
    ).toBeNull();
  });

  it('does not credit a journalist by name for a normal feed', () => {
    expect(
      publisherToCredit({
        externalUrl: 'https://www.industryweek.com/x',
        author: 'A Reporter',
        source: { url: 'https://www.industryweek.com/feed' },
      }),
    ).toBe('IndustryWeek');
  });
});

describe('publishersToCredit', () => {
  it('lists each publisher once, up to the limit', () => {
    expect(
      publishersToCredit([
        { externalUrl: 'https://www.livemint.com/a' },
        { externalUrl: 'https://www.livemint.com/b' },
        { externalUrl: 'https://news.google.com/rss/articles/abc' },
        { externalUrl: 'https://www.reuters.com/c' },
        { externalUrl: 'https://www.thehindu.com/d' },
        { externalUrl: 'https://www.ndtv.com/e' },
      ]),
    ).toEqual(['Mint', 'Reuters', 'The Hindu']);
  });
});

describe('Google News helpers', () => {
  it('reads the <source> element in every shape the parser returns', () => {
    const element = { _: ' Mint ', $: { url: 'https://www.livemint.com' } };
    const mint = { name: 'Mint', url: 'https://www.livemint.com' };

    expect(googleNewsPublisher([element])).toEqual(mint);
    expect(googleNewsPublisher(element)).toEqual(mint);
    expect(googleNewsPublisher(' Mint ')).toEqual({ name: 'Mint' });
    expect(googleNewsPublisher(['Mint'])).toEqual({ name: 'Mint' });
  });

  it('returns nothing when a feed names no publisher', () => {
    for (const source of [undefined, '   ', [], { $: {} }]) {
      expect(googleNewsPublisher(source)).toEqual({});
    }
  });

  it('drops only the publisher suffix from a headline', () => {
    expect(stripPublisherSuffix('OEE up at Pune plant - Mint', 'Mint')).toBe(
      'OEE up at Pune plant',
    );
    expect(stripPublisherSuffix('Six Sigma - a primer', 'Mint')).toBe(
      'Six Sigma - a primer',
    );
  });
});
