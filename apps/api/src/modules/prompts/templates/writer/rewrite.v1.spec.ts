import { rewriteV1 } from './rewrite.v1';

const DRAFT = 'Scrap fell to 2%.\n\n#Lean';

describe('rewriteV1', () => {
  it('gives the model the source, so it has no reason to invent facts', () => {
    const prompt = rewriteV1({
      mode: 'add-india-case',
      content: DRAFT,
      sourceText: 'The Pune plant cut scrap to 2%.',
    });

    expect(prompt).toContain(
      '<source>\nThe Pune plant cut scrap to 2%.\n</source>',
    );
    expect(prompt).toContain('names from the draft or the source');
    expect(prompt).toContain(
      'never as an example from a real or typical plant',
    );
    expect(prompt).toContain(`<post>\n${DRAFT}\n</post>`);
  });

  it('works for old drafts that kept no source', () => {
    const prompt = rewriteV1({ mode: 'sharpen-hook', content: DRAFT });

    expect(prompt).not.toContain('<source>');
    expect(prompt).toContain('names from the draft. Copy');
  });

  it("follows the editor's own instruction as typed", () => {
    const prompt = rewriteV1({
      mode: 'custom',
      customInstruction: 'Act as a plant head in Chennai.',
      content: DRAFT,
    });

    expect(prompt).toContain('Act as a plant head in Chennai.');
  });

  it('does not ask for a closing question', () => {
    expect(rewriteV1({ mode: 'concise-mobile', content: DRAFT })).toContain(
      'Do not add a closing question.',
    );
  });
});
