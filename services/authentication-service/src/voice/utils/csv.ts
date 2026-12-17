/** CSV text (CRLF rows) with a header row taken from the first row's keys. Values are written as-is. */
export function toCsv(rows: Record<string, unknown>[]): string {
  return [Object.keys(rows[0]!).join(','), ...rows.map(row => Object.values(row).join(','))].join('\r\n');
}
