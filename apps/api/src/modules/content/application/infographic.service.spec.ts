import { PromptService } from '../../prompts/infrastructure/prompt.service';
import { InfographicService } from './infographic.service';

function setup(sourceText: string) {
  const llm = { generateStructured: jest.fn() };
  const observability = {
    trackRun: jest.fn((_run: unknown, work: () => unknown) => work()),
  };
  const service = new InfographicService(
    new PromptService(),
    llm as any,
    observability as any,
    { sourceTextFor: () => sourceText } as any,
  );
  return { service, llm };
}

const draft: any = {
  id: 'draft-1',
  topicKey: 'SIX_SIGMA',
  coverHeadline: 'Rejections down 38%',
  article: {
    title: 'Pune plant cuts rejections',
    externalUrl: 'https://manufacturing.economictimes.indiatimes.com/a',
  },
};
const SOURCE = 'Rejections fell by 38%, which saved ₹12 crore.';
const written = {
  headline: 'Rejections down 38%',
  stats: [
    { value: '38%', label: 'fewer rejections' },
    { value: '₹12 crore', label: 'saved in a year' },
  ],
  points: [{ title: 'One line first', detail: 'It began on one press line.' }],
  takeaway: 'Baseline rejections by cavity.',
};

describe('InfographicService', () => {
  it('returns sourced text and the publisher to credit', async () => {
    const { service, llm } = setup(SOURCE);
    llm.generateStructured.mockResolvedValue(written);

    await expect(service.create(draft)).resolves.toEqual({
      ...written,
      source: 'ET Manufacturing',
    });
    const [prompt] = llm.generateStructured.mock.calls[0];
    expect(prompt).toContain('Topic: Six Sigma.');
    expect(prompt).toContain(SOURCE);
  });

  it('does not ask the AI when the source has too few figures', async () => {
    const { service, llm } = setup('The plant trained its supervisors.');

    expect(service.canMake(draft)).toBe(false);
    await expect(service.create(draft)).rejects.toThrow('fewer than 2 figures');
    expect(llm.generateStructured).not.toHaveBeenCalled();
  });

  it('refuses rather than pads when the AI made its figures up', async () => {
    const { service, llm } = setup(SOURCE);
    llm.generateStructured.mockResolvedValue({
      ...written,
      stats: [
        { value: '38%', label: 'fewer rejections' },
        { value: 'OEE +15%', label: 'operational lever' },
      ],
    });

    await expect(service.create(draft)).rejects.toThrow('back up');
  });

  it('uses the cover headline when the AI put a wrong number in its own', async () => {
    const { service, llm } = setup(SOURCE);
    llm.generateStructured.mockResolvedValue({
      ...written,
      headline: 'Rejections down 83%',
    });

    const { headline } = await service.create(draft);
    expect(headline).toBe('Rejections down 38%');
  });
});
