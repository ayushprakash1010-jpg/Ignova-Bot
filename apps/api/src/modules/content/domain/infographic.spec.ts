import { countFigures, keepSourcedContent } from './infographic';

const SOURCE =
  'Tata AutoComp cut rejections by 38% and saved ₹12 crore across 5 plants in 2026. Changeover fell from 45 to 20 minutes.';

const content = {
  headline: 'Rejections down 38%',
  stats: [
    { value: '38%', label: 'fewer rejections' },
    { value: '₹12 crore', label: 'saved' },
  ],
  points: [{ title: 'Standard work', detail: 'Every shift checks the die.' }],
  takeaway: 'Start with one die.',
};

describe('keepSourcedContent', () => {
  it('keeps content the source backs up', () => {
    expect(keepSourcedContent(content, SOURCE)).toEqual(content);
  });

  it('drops invented figures, however small', () => {
    const { stats } = keepSourcedContent(
      {
        ...content,
        stats: [
          { value: '5 plants', label: 'in the programme' },
          { value: '7 plants', label: 'in the programme' },
          { value: 'OEE +15%', label: 'operational lever' },
          { value: 'ZERO DEFECT', label: 'shop-floor impact' },
          { value: '45 min', label: 'saved per changeover, up 60%' },
          { value: '12 min', label: '' },
        ],
      },
      SOURCE,
    );
    expect(stats).toEqual([{ value: '5 plants', label: 'in the programme' }]);
  });

  it('drops sentences that use an invented figure', () => {
    const kept = keepSourcedContent(
      {
        headline: 'Rejections down 60%',
        stats: content.stats,
        points: [
          { title: 'Payback', detail: 'It paid back ₹40 crore in a year.' },
          ...content.points,
        ],
        takeaway: 'Aim for 95% first-pass yield.',
      },
      SOURCE,
    );
    expect(kept.headline).toBe('');
    expect(kept.points).toEqual(content.points);
    expect(kept.takeaway).toBe('');
  });
});

describe('countFigures', () => {
  it('counts different figures a reader would treat as facts', () => {
    expect(countFigures(SOURCE)).toBe(4); // 38%, ₹12 crore, 45 and 20 minutes
    expect(countFigures('Up 9%, that is 9 per cent.')).toBe(1);
    expect(countFigures('Follow these 3 steps in 2026.')).toBe(0);
  });
});
