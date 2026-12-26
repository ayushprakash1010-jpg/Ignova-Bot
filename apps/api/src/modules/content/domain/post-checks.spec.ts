import {
  checkPost,
  countFixes,
  extractCheckableNumbers,
  findUnsupportedNumbers,
  openingLine,
  soundsAlike,
} from './post-checks';
import { HOUSE_STYLE_EXAMPLES } from '../../prompts/templates/writer/house-style-examples';

const CLEAN_POST = `OEE sits at 58% because one die change takes 45 minutes.
The sensors work. The process underneath them does not.

Adding more telemetry to that press gives you a sharper picture of the same loss. A dashboard cannot tell you which of those losses matter. Your shift supervisors can, if they know what to look for.

Here is the sequence that works before any plant-wide rollout:

1. Baseline the six big losses across all three shifts.
2. Run SMED on the bottleneck press first.
3. Give shift supervisors a one-page visual trigger for each alarm.
4. Automate only the signals someone has agreed to act on.

The common mistake is buying the dashboard before agreeing on the standard work. The screen goes live, the alarms start, and nobody has decided who walks to the machine.

Pick the press everyone waits for and time its next changeover with a phone.

#Industry40 #IIoT #LeanManufacturing #MakeInIndia`;

const SOURCE = 'OEE was 58% and each die change took 45 minutes.';

const messages = (post: string, context = {}) =>
  checkPost(post, { sourceText: SOURCE, ...context }).map((i) => i.message);
const fixes = (post: string, context = {}) =>
  checkPost(post, { sourceText: SOURCE, ...context })
    .filter((i) => i.level === 'fix')
    .map((i) => i.message);

describe('checkPost', () => {
  it('finds nothing wrong with a clean post', () => {
    expect(messages(CLEAN_POST)).toEqual([]);
  });

  it.each(HOUSE_STYLE_EXAMPLES.map((example, i) => [i, example.content]))(
    'house style example %i breaks no rule',
    (_index, content) => {
      expect(checkPost(content as string)).toEqual([]);
    },
  );

  it('asks to fix numbers the source does not have', () => {
    const post = CLEAN_POST.replace(
      'takes 45 minutes.',
      'takes 45 minutes and costs ₹40 lakh a year.',
    );

    expect(fixes(post)).toEqual([
      'Not in the source, so check or remove: ₹40 lakh.',
    ]);
  });

  it('says so when a draft has numbers but no saved source', () => {
    const issues = checkPost(CLEAN_POST);

    expect(issues).toEqual([
      {
        level: 'suggest',
        message:
          'No source is saved for this draft, so check these numbers yourself: 58%.',
      },
    ]);
  });

  it('asks to fix a credit that names one of our own feeds', () => {
    const credit = (name: string) =>
      CLEAN_POST.replace('#Industry40', `Source: ${name}\n\n#Industry40`);

    expect(
      fixes(credit('Industry 4.0 & Smart Factory India — GNews'))[0],
    ).toContain('Credit the publisher');
    expect(fixes(credit('The Economic Times'))).toEqual([]);
  });

  it('asks to fix an opening that repeats a recent post', () => {
    const recentOpenings = ['OEE sits at 41% in most press shops.'];

    expect(fixes(CLEAN_POST, { recentOpenings })).toEqual([
      'Opens almost like another recent post. Start differently.',
    ]);
    expect(
      fixes(CLEAN_POST, {
        recentOpenings: ['Your best operator is not your best supervisor.'],
      }),
    ).toEqual([]);
  });

  it.each([
    'Plant leaders often assume the sensors are the hard part.',
    'Most manufacturers buy the dashboard first.',
    'Exciting news from the shop floor this week.',
  ])('points out the worn opening "%s"', (opening) => {
    const post = CLEAN_POST.replace(/^.*\n/, `${opening}\n`);

    expect(messages(post)).toContain(
      'The opening is one every page uses. Start with a number, a named plant or a decision.',
    );
  });

  it('points out an opening question', () => {
    const post = CLEAN_POST.replace(/^.*\n/, 'Why does OEE stay low?\n');

    expect(messages(post)).toEqual([
      'Open with a fact or a point of view, not a question.',
    ]);
  });

  it('does not mind how a post ends', () => {
    const question = CLEAN_POST.replace(
      'Pick the press everyone waits for and time its next changeover with a phone.',
      'Which press does everyone wait for in your plant, and who times its changeovers?',
    );

    expect(messages(question)).toEqual([]);
  });

  it('asks to fix markdown and leaked writing instructions', () => {
    expect(
      fixes(CLEAN_POST.replace('The common mistake', '**The common mistake**')),
    ).toEqual([
      'LinkedIn shows markdown as raw symbols. Remove the ** and # marks.',
    ]);
    expect(
      fixes(
        CLEAN_POST.replace(
          '1. Baseline',
          '• What happened or what is at stake: Baseline',
        ),
      ),
    ).toEqual(['Contains our own writing instructions. Remove those labels.']);
  });

  it('points out label lines, clichés and follow requests', () => {
    const post = CLEAN_POST.replace(
      'The common mistake is',
      'Takeaway: this is a game-changer. The common mistake is',
    ).replace(
      '#Industry40',
      'Follow IGNOVA CONSULTING for more.\n\n#Industry40',
    );

    expect(messages(post)).toEqual([
      'Drop label lines such as "The move:" or "Takeaway:". Say it in a sentence.',
      'Reads like generic AI copy: game-changer.',
      'Remove the follow or repost request. The page already has a Follow button.',
    ]);
  });

  it('does not mistake shop-floor advice for a follow request', () => {
    const post = CLEAN_POST.replace(
      'Pick the press',
      'Follow the defect upstream. Pick the press',
    );

    expect(messages(post)).toEqual([]);
  });

  it('checks length, paragraphs and hashtags', () => {
    expect(messages('Too short.')).toEqual([
      '10 characters is short. Aim for 800 to 1600.',
      'Put blank lines between the paragraphs.',
      'Use 3 to 5 hashtags (now 0).',
    ]);
    expect(
      messages(`${CLEAN_POST}\n\n${'More of it.\n\n'.repeat(60)}`)[0],
    ).toMatch(/characters is long for a phone/);
    expect(
      fixes(`${CLEAN_POST}\n\n${'More of it.\n\n'.repeat(180)}`)[0],
    ).toMatch(/over LinkedIn's limit of 3000/);
    expect(
      messages(
        CLEAN_POST.replace('Adding more', `${'word '.repeat(80)}Adding more`),
      ),
    ).toContain('Split the long paragraph into one or two sentences each.');
  });

  it('lists what must be fixed before what is only a suggestion', () => {
    const issues = checkPost('**Exciting news** about 70% savings', {
      sourceText: SOURCE,
    });

    expect(countFixes(issues)).toBe(2);
    expect(issues.map((i) => i.level)).toEqual([
      'fix',
      'fix',
      'suggest',
      'suggest',
      'suggest',
    ]);
  });
});

describe('soundsAlike', () => {
  it('compares the first words and the overall wording', () => {
    expect(
      soundsAlike(
        'Plant leaders often assume automation comes first.',
        'Plant leaders often treat training as a cost.',
      ),
    ).toBe(true);
    expect(
      soundsAlike(
        'Changeover time is lost before the machine stops.',
        'Before the machine stops, changeover time is lost.',
      ),
    ).toBe(true);
    expect(
      soundsAlike(
        'Changeover time is lost before the machine stops.',
        'Tata AutoComp just won a Deming Prize in Pune.',
      ),
    ).toBe(false);
    expect(soundsAlike('', '')).toBe(false);
  });
});

describe('openingLine', () => {
  it('returns the first non-empty line, trimmed and cut', () => {
    expect(openingLine('\n\n  Hook line here.  \nSecond line')).toBe(
      'Hook line here.',
    );
    expect(openingLine('')).toBe('');
    expect(openingLine('x'.repeat(300))).toHaveLength(200);
  });
});

describe('extractCheckableNumbers', () => {
  it('reads currencies, units and Indian number formats', () => {
    const text =
      'The group will invest ₹2,000 crore (US$ 1.2 billion) to add 1,00,000 units, cut scrap by 12 per cent and lift output 3x.';

    expect(extractCheckableNumbers(text)).toEqual([
      { label: '₹2,000 crore', value: '2000' },
      { label: 'US$ 1.2 billion', value: '1.2' },
      { label: '1,00,000', value: '100000' },
      { label: '12 per cent', value: '12' },
      { label: '3x', value: '3' },
    ]);
  });

  it('finds times that changed, but not advice about time', () => {
    const numbers = (text: string) =>
      extractCheckableNumbers(text).map(({ label }) => label);

    expect(numbers('Changeover fell from 90 to 18 minutes.')).toEqual([
      '90 minutes',
      '18 minutes',
    ]);
    expect(numbers('It went from 90 minutes to 18 minutes.')).toEqual([
      '90 minutes',
      '18 minutes',
    ]);
    expect(numbers('Spend 10 minutes at the machine for 30 days.')).toEqual([]);
    expect(numbers('Rate it from 1 to 5.')).toEqual([]);
  });

  it('ignores years, small counts, hashtags and codes', () => {
    const text =
      'In 2026, 3 steps and 5S helped. FY2026 targets, Industry 4.0 and #Industry40 matter.';

    expect(extractCheckableNumbers(text)).toEqual([]);
  });
});

describe('findUnsupportedNumbers', () => {
  it('matches numbers regardless of formatting', () => {
    const post =
      'Capex of ₹2,000 crore, 1,00,000 units a year and a 12% cut in scrap.';
    const source =
      'The company will spend Rs 2000 crore to reach 100,000 units; scrap fell 12 per cent.';

    expect(findUnsupportedNumbers(post, source)).toEqual([]);
  });

  it('returns each unsupported figure once', () => {
    const post =
      'OEE rose from 58% to 72%. That 72% came with a ₹40 lakh saving.';
    const source = 'OEE rose to 72% after the project.';

    expect(findUnsupportedNumbers(post, source)).toEqual(['58%', '₹40 lakh']);
  });
});
