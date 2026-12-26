import { dominantTopic, resolveTopicKey } from './topics';

describe('topic helpers', () => {
  it('resolves topic keys case-insensitively and falls back to Manufacturing in India', () => {
    expect(resolveTopicKey('six_sigma')).toBe('SIX_SIGMA');
    expect(resolveTopicKey('GENERAL')).toBe('MANUFACTURING_IN_INDIA');
    expect(resolveTopicKey(undefined)).toBe('MANUFACTURING_IN_INDIA');
  });

  it('picks the most common valid topic, keeping the first one seen on a tie', () => {
    expect(
      dominantTopic(['LEAN_MANUFACTURING', 'SIX_SIGMA', 'SIX_SIGMA', null]),
    ).toBe('SIX_SIGMA');
    expect(dominantTopic(['IOT_IMPLEMENTATION', 'INDUSTRY_4_0'])).toBe(
      'IOT_IMPLEMENTATION',
    );
    expect(dominantTopic([null, undefined, 'GENERAL'])).toBeUndefined();
  });
});
