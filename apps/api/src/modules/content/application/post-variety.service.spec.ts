import { Logger } from '@nestjs/common';
import {
  POST_FORMATS,
  WriterSourceKind,
} from '../../prompts/templates/writer/post-formats';
import {
  PostVarietyService,
  openingLine,
  pickFormats,
} from './post-variety.service';

const at = (day: number) => new Date(Date.UTC(2026, 11, day));

describe('pickFormats', () => {
  it('starts with the first suitable formats in catalog order', () => {
    expect(pickFormats('news', new Map())).toEqual([
      'Executive Brief',
      'Framework & Playbook',
      'Shopfloor Contrarian',
    ]);
  });

  it('offers never-used formats first, then the least recently used', () => {
    const lastUsed = new Map([
      ['Executive Brief', at(3)],
      ['Framework & Playbook', at(3)],
      ['Shopfloor Contrarian', at(3)],
      ['Mini Case Study', at(1)],
    ]);

    // Self-Check Checklist and Leadership Reflection were never used; the
    // oldest of the rest is Mini Case Study. Output keeps catalog order.
    expect(pickFormats('news', lastUsed)).toEqual([
      'Mini Case Study',
      'Self-Check Checklist',
      'Leadership Reflection',
    ]);
  });

  it('breaks ties by catalog order', () => {
    const everything = new Map(
      Object.keys(POST_FORMATS).map((name) => [name, at(2)]),
    );
    expect(pickFormats('playbook', everything)).toEqual([
      'Executive Brief',
      'Framework & Playbook',
      'Shopfloor Contrarian',
    ]);
  });

  it('only offers formats that suit the source', () => {
    const kinds: WriterSourceKind[] = [
      'news',
      'cluster',
      'trend',
      'playbook',
      'custom',
    ];
    for (const kind of kinds) {
      // Exhaust the classics so the specialist formats come up.
      const lastUsed = new Map([
        ['Executive Brief', at(9)],
        ['Framework & Playbook', at(9)],
        ['Shopfloor Contrarian', at(9)],
      ]);
      const picked = pickFormats(kind, lastUsed);
      expect(picked).toHaveLength(3);
      for (const name of picked) {
        expect(POST_FORMATS[name].suits).toContain(kind);
      }
    }
    // A single news story can't carry a myth-busting post; a playbook has no real case.
    expect(
      pickFormats('news', new Map([['Executive Brief', at(9)]])),
    ).not.toContain('Myth vs Reality');
    expect(
      pickFormats('playbook', new Map([['Executive Brief', at(9)]])),
    ).not.toContain('Mini Case Study');
  });

  it('rotates through every suitable format over consecutive drafts', () => {
    const lastUsed = new Map<string, Date>();
    const seen = new Set<string>();
    for (let draft = 1; draft <= 3; draft++) {
      for (const name of pickFormats('custom', lastUsed)) {
        seen.add(name);
        lastUsed.set(name, at(draft));
      }
    }
    const suitable = Object.values(POST_FORMATS)
      .filter((f) => f.suits.includes('custom'))
      .map((f) => f.name);
    expect([...seen].sort()).toEqual([...suitable].sort());
  });
});

describe('openingLine', () => {
  it('returns the first non-empty line, trimmed', () => {
    expect(openingLine('\n\n  Hook line here.  \nSecond line')).toBe(
      'Hook line here.',
    );
    expect(openingLine('')).toBe('');
  });

  it('cuts long lines', () => {
    const line = openingLine('x'.repeat(300));
    expect(line).toHaveLength(200);
    expect(line.endsWith('…')).toBe(true);
  });
});

describe('PostVarietyService', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it('rotates from the formats last used on the topic', async () => {
    const prisma = {
      contentVersion: {
        groupBy: jest.fn().mockResolvedValue([
          { generatedBy: 'Executive Brief', _max: { createdAt: at(4) } },
          { generatedBy: 'Framework & Playbook', _max: { createdAt: at(4) } },
          { generatedBy: 'Shopfloor Contrarian', _max: { createdAt: at(4) } },
        ]),
      },
    };
    const service = new PostVarietyService(prisma as any);

    const formats = await service.chooseFormats('SIX_SIGMA', 'trend');

    expect(formats).toEqual([
      'Myth vs Reality',
      'Self-Check Checklist',
      'Leadership Reflection',
    ]);
    const [args] = prisma.contentVersion.groupBy.mock.calls[0];
    expect(args.by).toEqual(['generatedBy']);
    expect(args.where.draft).toEqual({ topicKey: 'SIX_SIGMA' });
    expect(args.where.generatedBy.in).toEqual(Object.keys(POST_FORMATS));
  });

  it('falls back to the standard formats if the lookup fails', async () => {
    const prisma = {
      contentVersion: {
        groupBy: jest.fn().mockRejectedValue(new Error('db down')),
      },
    };
    const service = new PostVarietyService(prisma as any);

    await expect(service.chooseFormats('SIX_SIGMA', 'news')).resolves.toEqual([
      'Executive Brief',
      'Framework & Playbook',
      'Shopfloor Contrarian',
    ]);
  });

  it('collects the opening of the version that publishes, once each', async () => {
    const prisma = {
      contentDraft: {
        findMany: jest.fn().mockResolvedValue([
          {
            selectedVersionId: 'b',
            versions: [
              { id: 'c', content: 'Newest variant.\nBody' },
              { id: 'b', content: 'Selected opening.\nBody' },
            ],
          },
          {
            selectedVersionId: null,
            versions: [{ id: 'x', content: 'Selected opening.\nOther body' }],
          },
          { selectedVersionId: null, versions: [] },
        ]),
      },
    };
    const service = new PostVarietyService(prisma as any);

    await expect(service.recentOpenings('LEAN_MANUFACTURING')).resolves.toEqual(
      ['Selected opening.'],
    );
    const [args] = prisma.contentDraft.findMany.mock.calls[0];
    expect(args.where).toEqual({
      topicKey: 'LEAN_MANUFACTURING',
      status: { notIn: ['REJECTED', 'ARCHIVED'] },
    });
  });

  it('returns no openings if the lookup fails', async () => {
    const prisma = {
      contentDraft: {
        findMany: jest.fn().mockRejectedValue(new Error('db down')),
      },
    };
    const service = new PostVarietyService(prisma as any);

    await expect(service.recentOpenings('SIX_SIGMA')).resolves.toEqual([]);
  });
});
