import { PostQuality } from '@ignova/shared-types';
import { compareDrafts, RankedDraft } from './draft-rank';

const now = new Date('2026-12-26T06:00:00Z');
const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);

const reviewed = (points: number, fixes = 0): PostQuality => ({
  issues: Array.from({ length: fixes }, () => ({
    level: 'fix' as const,
    message: 'x',
  })),
  review: {
    usefulness: points,
    specificity: points,
    viewpoint: points,
    fit: points,
    voice: points,
    comment: '',
  },
});

const draft = (name: string, options: Partial<RankedDraft>) => ({
  name,
  quality: reviewed(3),
  createdAt: daysAgo(1),
  newsDate: daysAgo(1),
  ...options,
});

describe('compareDrafts', () => {
  it('puts the best reviewed, fresh draft first and unscored ones last', () => {
    const order = [
      draft('unscored', { quality: { issues: [], review: null } }),
      draft('no checks at all', { quality: null, createdAt: daysAgo(2) }),
      draft('best, but old news', {
        quality: reviewed(5),
        newsDate: daysAgo(12),
      }),
      draft('good, with a wrong number', { quality: reviewed(5, 1) }),
      draft('fair', { quality: reviewed(3) }),
      draft('good old playbook', {
        quality: reviewed(4),
        createdAt: daysAgo(20),
        newsDate: null,
      }),
    ].sort(compareDrafts(now));

    expect(order.map(({ name }) => name)).toEqual([
      'good old playbook',
      'fair',
      'good, with a wrong number',
      'best, but old news',
      'unscored',
      'no checks at all',
    ]);
  });

  it('shows the newer of two equal drafts first', () => {
    const order = [
      draft('older', { createdAt: daysAgo(3) }),
      draft('newer', { createdAt: daysAgo(1) }),
    ].sort(compareDrafts(now));

    expect(order[0].name).toBe('newer');
  });
});
