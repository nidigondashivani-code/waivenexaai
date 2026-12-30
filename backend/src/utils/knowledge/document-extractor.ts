import { inflateRawSync, inflateSync } from 'node:zlib';
import { BadRequestException } from '#app/utils/http-exceptions.js';

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, h) => String.fromCharCode(parseInt(h, 16)));
}

function stripXmlTags(xml: string): string {
  return decodeXmlEntities(
    xml
      .replace(/<\/(w:p|p|a:p|row|tr|li|h[1-6]|div|br)[^>]*>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n\s+/g, '\n'),
  ).trim();
}

/** Reads local entries from a ZIP buffer (DOCX / XLSX / PPTX) using Node's built-in zlib. */
function extractZipEntries(buffer: Buffer): Map<string, Buffer> {
  if (buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
    throw new BadRequestException('The uploaded Office file appears to be corrupted (invalid ZIP header).');
  }
  const entries = new Map<string, Buffer>();
  // Locate End of Central Directory (0x06054b50) from the end of the file.
  let eocd = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 65557); i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) {
    throw new BadRequestException('The uploaded Office file is corrupted or incomplete.');
  }
  const cdOffset = buffer.readUInt32LE(eocd + 16);
  const totalEntries = buffer.readUInt16LE(eocd + 10);
  let pos = cdOffset;
  for (let i = 0; i < totalEntries && pos + 46 <= buffer.length; i++) {
    if (buffer.readUInt32LE(pos) !== 0x02014b50) break;
    const method = buffer.readUInt16LE(pos + 10);
    const compSize = buffer.readUInt32LE(pos + 20);
    const nameLen = buffer.readUInt16LE(pos + 28);
    const extraLen = buffer.readUInt16LE(pos + 30);
    const commentLen = buffer.readUInt16LE(pos + 32);
    const localHeaderOffset = buffer.readUInt32LE(pos + 42);
    const name = buffer.subarray(pos + 46, pos + 46 + nameLen).toString('utf8');
    pos += 46 + nameLen + extraLen + commentLen;

    if (localHeaderOffset + 30 > buffer.length || buffer.readUInt32LE(localHeaderOffset) !== 0x04034b50) continue;
    const lNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
    const lExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + lNameLen + lExtraLen;
    const compressed = buffer.subarray(dataStart, dataStart + compSize);
    if (method === 0) entries.set(name, compressed);
    else if (method === 8) {
      try {
        entries.set(name, inflateRawSync(compressed));
      } catch {
        /* skip unreadable entry */
      }
    }
  }
  return entries;
}

function extractPdfText(buffer: Buffer): string {
  const head = buffer.subarray(0, 8).toString('latin1');
  if (!head.startsWith('%PDF-')) {
    throw new BadRequestException('The uploaded PDF file appears to be corrupted or invalid.');
  }
  const raw = buffer.toString('latin1');
  const chunks: string[] = [];

  const collectPdfOperators = (content: string) => {
    // Match parenthesized strings inside Tj / TJ / ' operators.
    const tjMatches = content.match(/\(([^()\\]|\\.)*\)\s*(?:Tj|'|")/g) ?? [];
    for (const m of tjMatches) {
      const inner = m.slice(1, m.lastIndexOf(')')).replace(/\\([()\\nrt])/g, (_s, c) => (c === 'n' ? '\n' : c === 'r' ? ' ' : c === 't' ? ' ' : c));
      if (inner.trim()) chunks.push(inner);
    }
    const arrMatches = content.match(/\[([^\]]*)\]\s*TJ/g) ?? [];
    for (const arr of arrMatches) {
      const parts = arr.match(/\(([^()\\]|\\.)*\)/g) ?? [];
      const line = parts
        .map((p) => p.slice(1, -1).replace(/\\([()\\nrt])/g, (_s, c) => (c === 'n' ? '\n' : c)))
        .join('');
      if (line.trim()) chunks.push(line);
    }
  };

  // Decompress FlateDecode streams and extract text operators.
  const streamRe = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match: RegExpExecArray | null;
  while ((match = streamRe.exec(raw)) !== null) {
    const streamBuf = Buffer.from(match[1]!, 'latin1');
    try {
      const inflated = inflateSync(streamBuf).toString('latin1');
      collectPdfOperators(inflated);
    } catch {
      collectPdfOperators(match[1]!);
    }
  }

  const text = chunks.join(' ').replace(/\s+/g, ' ').trim();
  if (text.length >= 10) return text;

  // Fallback for uncompressed or simple PDFs: gather readable runs.
  const readable = raw
    .replace(/[^\x20-\x7E\n\r]/g, ' ')
    .split(/\s{3,}/)
    .filter((s) => s.length > 6 && !/^(obj|endobj|stream|endstream|xref|trailer|startxref|FlateDecode)$/i.test(s))
    .join('\n')
    .trim();
  return readable || 'PDF document uploaded (binary/scanned content).';
}

function extractLegacyDocText(buffer: Buffer): string {
  // Legacy .doc binary files contain UTF-16LE or ASCII text runs.
  const ascii = buffer
    .toString('latin1')
    .replace(/[^\x20-\x7E\n\r]/g, ' ')
    .replace(/\s{3,}/g, '\n')
    .trim();
  if (ascii.length >= 20) return ascii;
  return buffer
    .toString('utf16le')
    .replace(/[^\x20-\x7E\n\r]/g, ' ')
    .replace(/\s{3,}/g, '\n')
    .trim();
}

export function extractDocumentText(fileName: string, buffer: Buffer): string {
  if (!buffer || buffer.length === 0) {
    throw new BadRequestException('The uploaded file is empty.');
  }
  const ext = fileName.includes('.') ? fileName.split('.').pop()!.toLowerCase() : '';

  if (ext === 'json') {
    const raw = buffer.toString('utf8').trim();
    try {
      const parsed = JSON.parse(raw) as unknown;
      return JSON.stringify(parsed, null, 2);
    } catch {
      throw new BadRequestException('The uploaded JSON file is invalid or corrupted.');
    }
  }

  if (ext === 'html' || ext === 'htm') {
    const raw = buffer.toString('utf8');
    return stripXmlTags(raw.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, ''));
  }

  if (ext === 'txt' || ext === 'csv' || ext === 'md' || ext === 'markdown' || ext === 'vtt' || ext === 'srt') {
    return buffer.toString('utf8').trim();
  }

  if (ext === 'docx') {
    const entries = extractZipEntries(buffer);
    const docXml = entries.get('word/document.xml');
    if (!docXml) throw new BadRequestException('The uploaded DOCX file is missing document content.');
    const text = stripXmlTags(docXml.toString('utf8'));
    if (!text) throw new BadRequestException('No readable text found in the DOCX file.');
    return text;
  }

  if (ext === 'xlsx') {
    const entries = extractZipEntries(buffer);
    const parts: string[] = [];
    const shared = entries.get('xl/sharedStrings.xml');
    if (shared) parts.push(stripXmlTags(shared.toString('utf8')));
    for (const [name, data] of entries.entries()) {
      if (/^xl\/worksheets\/sheet\d+\.xml$/i.test(name)) {
        const sheetText = stripXmlTags(data.toString('utf8'));
        if (sheetText) parts.push(sheetText);
      }
    }
    const text = parts.join('\n').trim();
    if (!text) throw new BadRequestException('No readable cells found in the XLSX file.');
    return text;
  }

  if (ext === 'pptx') {
    const entries = extractZipEntries(buffer);
    const slideNames = [...entries.keys()].filter((k) => /^ppt\/slides\/slide\d+\.xml$/i.test(k)).sort();
    const parts = slideNames.map((n) => stripXmlTags(entries.get(n)!.toString('utf8'))).filter(Boolean);
    const text = parts.join('\n\n').trim();
    if (!text) throw new BadRequestException('No readable slide text found in the PPTX file.');
    return text;
  }

  if (ext === 'pdf') {
    return extractPdfText(buffer);
  }

  if (ext === 'doc') {
    const text = extractLegacyDocText(buffer);
    if (!text) throw new BadRequestException('No readable text found in the DOC file.');
    return text;
  }

  throw new BadRequestException(`Unsupported file format ".${ext}". Supported formats: PDF, DOCX, DOC, TXT, CSV, XLSX, PPTX, MD, JSON.`);
}
