// CSV sederhana (RFC 4180): kutip ganda, koma, baris CRLF/LF, BOM. Dipakai untuk data latih dan batch baru.

/** Teks CSV -> { columns, rows } dengan semua sel berupa string. */
export function parseCSV(text) {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
      } else cell += c;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); if (row.length > 1 || row[0] !== '') rows.push(row); }
  if (quoted) throw new Error('Tanda kutip tidak ditutup');
  if (!rows.length) return { columns: [], rows: [] };
  return { columns: rows[0].map((s) => s.trim()), rows: rows.slice(1) };
}

const cell = (v) => {
  if (v === null || v === undefined || (typeof v === 'number' && Number.isNaN(v))) return '';
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};

/** Array objek -> teks CSV dengan urutan kolom yang diberikan. */
export function toCSV(records, columns) {
  return [columns.join(','), ...records.map((r) => columns.map((c) => cell(r[c])).join(','))].join('\n') + '\n';
}
