import {
  GeminiProvider,
  NoEvidenceError,
  keepSupportedLines,
} from './gemini.provider';

const generateContent = jest.fn();
const getGenerativeModel = jest
  .fn<object, [unknown]>()
  .mockReturnValue({ generateContent });

jest.mock('@google/generative-ai', () => ({
  ...jest.requireActual('@google/generative-ai'),
  GoogleGenerativeAI: jest.fn().mockImplementation(() => ({
    getGenerativeModel: (options: unknown) => getGenerativeModel(options),
  })),
}));
jest.mock('ioredis', () => ({
  __esModule: true,
  default: jest.fn().mockImplementation(() => ({
    incr: jest.fn().mockResolvedValue(1),
    expire: jest.fn(),
  })),
}));

const ANSWER = [
  'Here are some benchmarks:',
  '* **Tata AutoComp** cut rejections by 38% (Business Line)',
  '* Most plants could save about 25% this way',
].join('\n');

function answerWith(groundingMetadata: unknown, text = ANSWER) {
  generateContent.mockResolvedValue({
    response: { text: () => text, candidates: [{ groundingMetadata }] },
  });
}

function provider(env: Record<string, string> = {}) {
  return new GeminiProvider({ get: (key: string) => env[key] } as any);
}

describe('GeminiProvider.generateGroundedResearch', () => {
  beforeEach(() => {
    generateContent.mockReset();
    getGenerativeModel.mockClear();
  });

  const source = {
    web: { uri: 'https://example.com/redirect', title: 'thehindu.com' },
  };

  it('keeps only findings that a search result backs up', async () => {
    answerWith({
      groundingChunks: [source],
      groundingSupports: [
        {
          segment: {
            text: 'Tata AutoComp cut rejections by 38% (Business Line)',
          },
          groundingChunkIndices: [0],
        },
      ],
    });

    await expect(provider().generateGroundedResearch('q')).resolves.toEqual({
      text: '* **Tata AutoComp** cut rejections by 38% (Business Line)',
      sources: [{ name: 'thehindu.com', url: 'https://example.com/redirect' }],
    });
  });

  it('uses Gemini 2.5 Flash-Lite with Google Search unless the env says otherwise', async () => {
    answerWith({ groundingChunks: [source] });

    await provider({
      GEMINI_MODEL_SMART: 'gemini-3.5-flash',
    }).generateGroundedResearch('q');
    expect(getGenerativeModel).toHaveBeenLastCalledWith({
      model: 'gemini-2.5-flash-lite',
      tools: [{ googleSearch: {} }],
    });

    await provider({
      GEMINI_MODEL_GROUNDED: 'gemini-2.5-flash',
    }).generateGroundedResearch('q');
    expect(getGenerativeModel).toHaveBeenLastCalledWith(
      expect.objectContaining({ model: 'gemini-2.5-flash' }),
    );
  });

  it.each([
    ['no metadata at all', undefined],
    ['searches but no sources', { webSearchQueries: ['oee benchmark'] }],
    [
      'no finding tied to a source',
      {
        groundingChunks: [source],
        groundingSupports: [{ segment: { text: 'Something else entirely' } }],
      },
    ],
  ])('stops instead of guessing when there is %s', async (_case, metadata) => {
    answerWith(metadata);
    await expect(provider().generateGroundedResearch('q')).rejects.toThrow(
      NoEvidenceError,
    );
    // One call only: no second, ungrounded attempt.
    expect(generateContent).toHaveBeenCalledTimes(1);
  });

  it('passes API errors on instead of answering from memory', async () => {
    generateContent.mockRejectedValue(
      new Error('Google Search is not available for this model'),
    );
    await expect(provider().generateGroundedResearch('q')).rejects.toThrow(
      'Google Search is not available for this model',
    );
    expect(generateContent).toHaveBeenCalledTimes(1);
  });
});

describe('keepSupportedLines', () => {
  it('matches a passage that covers several lines', () => {
    const text = '1. OEE rose to 78%.\n2. Changeovers fell.\n\nUnbacked claim.';
    expect(
      keepSupportedLines(text, ['OEE rose to 78%.\nChangeovers fell.']),
    ).toBe('1. OEE rose to 78%.\n2. Changeovers fell.');
  });
});
