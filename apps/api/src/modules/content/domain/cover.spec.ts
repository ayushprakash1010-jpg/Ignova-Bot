import { cleanCoverHeadline, coverTitle, postImageUrl } from './cover';

const BASE = 'https://ignova-bot.vercel.app';

describe('cleanCoverHeadline', () => {
  const source = 'Scrap fell from 4% to 2% after ₹2,000 crore was invested.';

  it('drops marks that look wrong on an image', () => {
    expect(cleanCoverHeadline('  "Scrap fell to 2%."\n', source)).toBe(
      'Scrap fell to 2%',
    );
    expect(cleanCoverHeadline('**Half the scrap** #Lean', source)).toBe(
      'Half the scrap Lean',
    );
  });

  it('keeps the currency and grouping of a sourced figure', () => {
    expect(cleanCoverHeadline('₹2,000 crore for one line', source)).toBe(
      '₹2,000 crore for one line',
    );
  });

  it.each([
    ['nothing', undefined],
    ['only punctuation', ' "." '],
    ['a number that is not in the source', 'Scrap fell by 70%'],
    ['a paragraph', 'Plant heads should look at scrap '.repeat(4)],
  ])('rejects %s', (_what, headline) => {
    expect(cleanCoverHeadline(headline, source)).toBeUndefined();
  });
});

describe('coverTitle', () => {
  it('uses the best text the draft has', () => {
    const draft = {
      coverHeadline: 'Headline',
      article: { title: 'Article' },
      topic: { name: 'Topic' },
      cluster: { theme: 'Theme' },
      trend: { name: 'Trend' },
    };
    const order = ['coverHeadline', 'article', 'topic', 'cluster', 'trend'];
    const seen = order.map((_, i) =>
      coverTitle(
        Object.fromEntries(
          Object.entries(draft).filter(([key]) => order.indexOf(key) >= i),
        ),
      ),
    );
    expect(seen).toEqual(['Headline', 'Article', 'Topic', 'Theme', 'Trend']);
    expect(coverTitle({ cluster: { theme: null } })).toBe(
      'Connecting Shop Floor to Boardroom',
    );
  });
});

describe('postImageUrl', () => {
  it('falls back to the cover when a stored image cannot be downloaded', () => {
    const draft = {
      coverHeadline: 'OEE up 9%',
      topicKey: 'IOT_IMPLEMENTATION',
    };
    const cover = `${BASE}/api/og?title=OEE%20up%209%25&topic=IOT_IMPLEMENTATION`;

    expect(postImageUrl(draft, BASE)).toBe(cover);
    expect(
      postImageUrl(
        { ...draft, customImageUrl: 'data:image/png;base64,A' },
        BASE,
      ),
    ).toBe(cover);
  });
});
