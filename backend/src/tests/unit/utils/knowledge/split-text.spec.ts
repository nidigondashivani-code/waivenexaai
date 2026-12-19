import { splitText } from '#app/utils/knowledge/split-text.js';

describe('splitText', () => {
  it('rejects an overlap that would not make progress', () => {
    expect(() => splitText('abc', 10, 10)).toThrow(RangeError);
  });

  it('covers the text with overlapping chunks, breaking on spaces where it can', () => {
    const text = 'alpha beta gamma delta epsilon zeta eta theta';
    const chunks = splitText(text, 20, 4);
    expect(chunks[0]).toEqual({ ordinal: 0, startOffset: 0, endOffset: 16, text: 'alpha beta gamma' });
    expect(chunks.at(-1)!.endOffset).toBe(text.length);
    for (let i = 1; i < chunks.length; i++) expect(chunks[i]!.startOffset).toBe(chunks[i - 1]!.endOffset - 4);
  });

  it('never splits a surrogate pair', () => {
    const chunks = splitText('😀'.repeat(10), 3, 0);
    for (const chunk of chunks) expect(chunk.text).not.toMatch(/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/);
  });
});
