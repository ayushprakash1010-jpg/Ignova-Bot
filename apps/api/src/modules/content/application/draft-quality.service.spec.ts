import { DraftQualityService } from './draft-quality.service';

describe('DraftQualityService', () => {
  const service = new DraftQualityService();

  it('scores a sharp, mobile-formatted Ignova LinkedIn post highly (>= 80)', () => {
    const strongPost = `72% of IIoT pilots in Indian factories stall before scaling past 1 line.\nHere is why.\n\nMost plants connect @Siemens or Rockwell PLCs to a cloud dashboard before fixing standard work on the shop floor.\n\nWhen OEE sits at 58% due to 45-minute die changeovers, extra sensors only digitize existing bottlenecks.\n\n4 steps we use at @IGNOVA CONSULTING before deploying plant-wide telemetry:\n1. Baseline the 6 big losses across A, B, and C shifts.\n2. Run SMED to cut changeover losses by 30%+ first.\n3. Train shift supervisors to act on 1-page visual triggers.\n4. Automate only the verified bottleneck signals.\n\nFollow @IGNOVA CONSULTING for shop-floor-to-boardroom playbooks.\n\nWhere do most IIoT rollouts stall in your plant?\n\n#Industry40 #IIoT #LeanManufacturing #MakeInIndia`;

    const result = service.score(strongPost);
    expect(result.totalScore).toBeGreaterThanOrEqual(80);
    expect(result.warnings).toHaveLength(0);
  });

  it('penalizes AI clichés and generic filler hooks', () => {
    const weakPost = `Exciting news! In today's fast-paced world, this underscores the growing broader trend and game-changer paradigm shift in manufacturing. Everything is evolving rapidly.`;

    const result = service.score(weakPost);
    expect(result.totalScore).toBeLessThan(55);
    expect(result.warnings.length).toBeGreaterThan(0);
  });
});
