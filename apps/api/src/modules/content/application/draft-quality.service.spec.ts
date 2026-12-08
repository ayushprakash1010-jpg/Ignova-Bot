import {
  DraftQualityService,
  extractCheckableNumbers,
  findUnsupportedNumbers,
} from './draft-quality.service';
import { HOUSE_STYLE_EXAMPLES } from '../../prompts/templates/writer/house-style-examples';

const STRONG_POST = `Most IIoT pilots in Indian plants stall before they reach a second line.
The sensors work. The process underneath them does not.

When OEE sits at 58% because a die change takes 45 minutes, extra sensors only digitise the bottleneck. You get a sharper picture of the same loss.

A dashboard cannot tell you which of those losses matter. Your shift supervisors can, if they know what to look for.

Here is the sequence that works before any plant-wide telemetry:

1. Baseline the six big losses across all three shifts.
2. Run SMED on the bottleneck press first.
3. Give shift supervisors a one-page visual trigger for each alarm.
4. Automate only the signals someone has agreed to act on.

The common mistake: buying the dashboard before agreeing on the standard work.

Where did your last IIoT rollout stall?

#Industry40 #IIoT #LeanManufacturing #MakeInIndia`;

describe('DraftQualityService', () => {
  const service = new DraftQualityService();

  it('scores a sharp, mobile-formatted IGNOVA post highly with no warnings', () => {
    const result = service.score(STRONG_POST);

    expect(result.totalScore).toBeGreaterThanOrEqual(80);
    expect(result.warnings).toEqual([]);
    expect(service.needsPolish(result)).toBe(false);
  });

  it('penalizes AI clichés and generic filler hooks', () => {
    const weakPost = `Exciting news! In today's fast-paced world, this underscores the growing broader trend and game-changer paradigm shift in manufacturing. Everything is evolving rapidly.`;

    const result = service.score(weakPost);

    expect(result.totalScore).toBeLessThan(55);
    expect(result.warnings.some((w) => w.startsWith('Remove AI cliché'))).toBe(
      true,
    );
    expect(service.needsPolish(result)).toBe(true);
  });

  it('flags a follow request, which the Company Page does not need', () => {
    const strong = service.score(STRONG_POST);
    const withFollow = STRONG_POST.replace(
      '#Industry40',
      'Follow IGNOVA CONSULTING for more shop-floor playbooks.\n\n#Industry40',
    );

    const result = service.score(withFollow);

    expect(result.ctaAndFormatScore).toBe(strong.ctaAndFormatScore - 4);
    expect(result.warnings.some((w) => w.startsWith('Remove the follow'))).toBe(
      true,
    );
    expect(service.needsPolish(result)).toBe(true);
  });

  it('does not treat a discussion prompt as a follow request', () => {
    const withPrompt = STRONG_POST.replace(
      'Where did your last IIoT rollout stall?',
      'Share where your last IIoT rollout stalled. What did you change?',
    );

    expect(service.score(withPrompt).warnings).toEqual([]);
  });

  it('flags markdown that LinkedIn would show as raw symbols', () => {
    const withMarkdown = STRONG_POST.replace(
      'The common mistake:',
      '**The common mistake:**',
    );

    const result = service.score(withMarkdown);

    expect(result.warnings.some((w) => w.startsWith('Remove markdown'))).toBe(
      true,
    );
    expect(service.needsPolish(result)).toBe(true);
  });

  it('flags copied prompt instruction labels and takeaway-as-question lines for polish', () => {
    const leakedPost = `Industrial IoT tools are expanding across factories.\n\n• What happened or what is at stake: Plant heads are reviewing OEE platforms.\n\nTakeaway: How are you reviewing software choices?\n\n#IIoT #SmartFactory #Industry40`;

    const result = service.score(leakedPost);

    expect(
      result.warnings.some((w) => w.startsWith('Remove copied prompt')),
    ).toBe(true);
    expect(result.warnings.some((w) => w.startsWith('Keep "Takeaway:"'))).toBe(
      true,
    );
    expect(service.needsPolish(result)).toBe(true);
  });

  it('asks for a statement rather than a question as the first line', () => {
    const questionHook = STRONG_POST.replace(
      'Most IIoT pilots in Indian plants stall before they reach a second line.',
      'Why do most IIoT pilots in Indian plants stall?',
    );

    expect(service.score(questionHook).warnings).toContain(
      'Open with a fact or a point of view rather than a question.',
    );
  });

  it('does not count a one-item-per-line list as a dense paragraph', () => {
    const steps = Array.from(
      { length: 6 },
      (_, i) =>
        `${i + 1}. Agree who owns step ${i + 1} on every shift and check it at the start of the shift.`,
    ).join('\n');
    const listPost = STRONG_POST.replace(/1\. Baseline[\s\S]*?act on\./, steps);

    expect(steps.length).toBeGreaterThan(360);
    expect(service.score(listPost).warnings).toEqual([]);
  });

  it('counts named methods as concrete detail, not only figures', () => {
    const vague = service.score(
      'Leaders should improve their plants and their teams.',
    );
    const named = service.score(
      'Leaders should walk the Gemba and run a 5 Why on every repeat defect.',
    );
    const asksForDetail = (warnings: string[]) =>
      warnings.some((w) => w.startsWith('Add one concrete detail'));

    expect(asksForDetail(vague.warnings)).toBe(true);
    expect(asksForDetail(named.warnings)).toBe(false);
    expect(named.specificityScore).toBeGreaterThan(vague.specificityScore);
  });

  describe('number check against the source', () => {
    const source = 'OEE was 58% and each die change took 45 minutes.';

    it('passes numbers that appear in the source', () => {
      expect(
        service.score(STRONG_POST, { sourceText: source }).warnings,
      ).toEqual([]);
    });

    it('flags figures that are not in the source', () => {
      const post = STRONG_POST.replace(
        'When OEE sits at 58%',
        'When OEE sits at 58% and scrap costs ₹40 lakh a year',
      );

      const result = service.score(post, { sourceText: source });
      const warning = result.warnings.find((w) =>
        w.startsWith('Check these numbers'),
      );

      expect(warning).toContain('₹40 lakh');
      expect(warning).not.toContain('58%');
      expect(result.specificityScore).toBeLessThan(
        service.score(STRONG_POST, { sourceText: source }).specificityScore,
      );
      expect(service.needsPolish(result)).toBe(true);
    });

    it('skips the check when there is no source text', () => {
      expect(
        service.score(STRONG_POST, { sourceText: '   ' }).warnings,
      ).toEqual([]);
    });
  });

  it.each(HOUSE_STYLE_EXAMPLES.map((example, i) => [i, example.content]))(
    'house style example %i passes the quality gate without warnings',
    (_index, content) => {
      const result = service.score(content as string);

      expect(result.warnings).toEqual([]);
      expect(service.needsPolish(result)).toBe(false);
    },
  );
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
