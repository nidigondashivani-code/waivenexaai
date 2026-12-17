/**
 * Splits text into overlapping chunks for indexing. Prefers to break on a space in the last quarter of
 * a chunk and never splits a UTF-16 surrogate pair.
 */
export function splitText(text: string, size: number, overlap: number) {
  if (size < 1 || overlap < 0 || overlap >= size) throw new RangeError('Invalid chunk size or overlap.');
  const chunks = [];
  let startOffset = 0;
  while (startOffset < text.length) {
    let endOffset = Math.min(text.length, startOffset + size);
    if (endOffset < text.length) {
      const boundary = text.lastIndexOf(' ', endOffset);
      if (boundary >= startOffset + Math.max(Math.floor(size * 0.75), overlap + 2)) endOffset = boundary;
      if (/^[\uDC00-\uDFFF]$/.test(text[endOffset]!)) endOffset++;
    }
    const content = text.slice(startOffset, endOffset);
    if (content.trim()) chunks.push({ ordinal: chunks.length, startOffset, endOffset, text: content });
    if (endOffset === text.length) break;
    startOffset = endOffset - overlap;
    if (/^[\uDC00-\uDFFF]$/.test(text[startOffset]!)) startOffset++;
  }
  return chunks;
}
