import { inflateRawSync } from 'node:zlib';

export interface ParsedContactRow {
  row: number;
  name: string;
  phone: string;
  business?: string;
  notes?: string;
}

function decodeXmlEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function normalizePhone(raw: string): string {
  const cleaned = raw.replace(/[\s().-]/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('+')) return cleaned;
  if (/^\d{10}$/.test(cleaned)) return `+91${cleaned}`;
  if (/^\d{11,15}$/.test(cleaned)) return `+${cleaned}`;
  return cleaned;
}

function parseCsvLines(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c.length > 0)) rows.push(row);
  return rows;
}

function readZipEntries(buf: Buffer): Map<string, Buffer> {
  const entries = new Map<string, Buffer>();
  let offset = 0;
  while (offset + 30 <= buf.length) {
    if (buf.readUInt32LE(offset) !== 0x04034b50) break;
    const compression = buf.readUInt16LE(offset + 8);
    const compressedSize = buf.readUInt32LE(offset + 18);
    const nameLen = buf.readUInt16LE(offset + 26);
    const extraLen = buf.readUInt16LE(offset + 28);
    const name = buf.subarray(offset + 30, offset + 30 + nameLen).toString('utf8');
    const dataStart = offset + 30 + nameLen + extraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > buf.length) break;
    const rawData = buf.subarray(dataStart, dataEnd);
    try {
      entries.set(name, compression === 8 ? inflateRawSync(rawData) : rawData);
    } catch {
      // skip unreadable entry
    }
    offset = dataEnd;
  }
  return entries;
}

function colIndexFromRef(ref: string): number {
  const letters = ref.replace(/\d+/g, '').toUpperCase();
  let col = 0;
  for (let i = 0; i < letters.length; i++) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, col - 1);
}

function parseXlsxRows(buf: Buffer): string[][] {
  const entries = readZipEntries(buf);
  const sharedStringsXml = entries.get('xl/sharedStrings.xml')?.toString('utf8') ?? '';
  const sharedStrings: string[] = [];
  for (const m of sharedStringsXml.matchAll(/<si>([\s\S]*?)<\/si>/g)) {
    const parts = [...m[1]!.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => decodeXmlEntities(t[1]!));
    sharedStrings.push(parts.join(''));
  }

  const sheetKey = [...entries.keys()].find((k) => /^xl\/worksheets\/sheet1\.xml$/i.test(k))
    ?? [...entries.keys()].find((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k));
  if (!sheetKey) return [];

  const sheetXml = entries.get(sheetKey)!.toString('utf8');
  const rows: string[][] = [];
  for (const rowMatch of sheetXml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const cells: string[] = [];
    for (const cMatch of rowMatch[1]!.matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)) {
      const attrs = cMatch[1] ?? '';
      const inner = cMatch[2] ?? '';
      const refMatch = attrs.match(/\br="([A-Za-z]+\d+)"/);
      const typeMatch = attrs.match(/\bt="([^"]+)"/);
      const col = refMatch ? colIndexFromRef(refMatch[1]!) : cells.length;
      const type = typeMatch?.[1] ?? '';

      let value = '';
      if (type === 'inlineStr') {
        value = [...inner.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => decodeXmlEntities(t[1]!)).join('');
      } else {
        const vMatch = inner.match(/<v>([\s\S]*?)<\/v>/);
        const rawVal = vMatch ? decodeXmlEntities(vMatch[1]!) : '';
        value = type === 's' ? (sharedStrings[Number.parseInt(rawVal, 10)] ?? '') : rawVal;
      }
      cells[col] = value.trim();
    }
    if (cells.some((c) => c && c.length > 0)) {
      rows.push(cells.map((c) => c ?? ''));
    }
  }
  return rows;
}

export function parseContactsSheet(buf: Buffer, fileName = ''): ParsedContactRow[] {
  const isXlsx = /\.xlsx$/i.test(fileName) || (buf.length >= 2 && buf[0] === 0x50 && buf[1] === 0x4b);
  const matrix = isXlsx ? parseXlsxRows(buf) : parseCsvLines(buf.toString('utf8'));
  if (!matrix.length) return [];

  const first = matrix[0]!.map((c) => c.toLowerCase());
  const hasHeader = first.some((c) => /phone|mobile|number|name|client|customer|business|company/.test(c));

  let nameIdx = 0;
  let phoneIdx = 1;
  let businessIdx = 2;
  let notesIdx = 3;
  let startRow = 0;

  if (hasHeader) {
    startRow = 1;
    const find = (re: RegExp, fallback: number) => {
      const i = first.findIndex((c) => re.test(c));
      return i >= 0 ? i : fallback;
    };
    nameIdx = find(/name|client|customer|contact/, 0);
    phoneIdx = find(/phone|mobile|number|tel/, 1);
    businessIdx = first.findIndex((c) => /business|company|org|sector/.test(c));
    notesIdx = first.findIndex((c) => /note|help|topic|goal|remark/.test(c));
  }

  const out: ParsedContactRow[] = [];
  for (let i = startRow; i < matrix.length; i++) {
    const r = matrix[i]!;
    const rawPhone = (r[phoneIdx] ?? '').trim();
    const rawName = (r[nameIdx] ?? '').trim() || `Client ${i + 1}`;
    const phone = normalizePhone(rawPhone);
    if (!phone) continue;
    out.push({
      row: i + 1,
      name: rawName,
      phone,
      ...(businessIdx >= 0 && r[businessIdx]?.trim() ? { business: r[businessIdx]!.trim() } : {}),
      ...(notesIdx >= 0 && r[notesIdx]?.trim() ? { notes: r[notesIdx]!.trim() } : {}),
    });
  }
  return out;
}
