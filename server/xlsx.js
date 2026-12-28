// Reads the text and numbers of an .xlsx file (a zip of XML files). Dates come out as Excel's day numbers.
const zlib = require('node:zlib');

function unzip(buf) {
  const end = buf.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'));
  if (end < 0) throw new Error('not a zip file');
  const files = new Map();
  let at = buf.readUInt32LE(end + 16);
  for (let n = buf.readUInt16LE(end + 10); n > 0; n -= 1) {
    const [nameLength, extra, comment] = [28, 30, 32].map((o) => buf.readUInt16LE(at + o));
    files.set(buf.toString('utf8', at + 46, at + 46 + nameLength), { method: buf.readUInt16LE(at + 10), size: buf.readUInt32LE(at + 20), header: buf.readUInt32LE(at + 42) });
    at += 46 + nameLength + extra + comment;
  }
  return (name) => {
    const f = files.get(name);
    if (!f) return '';
    const start = f.header + 30 + buf.readUInt16LE(f.header + 26) + buf.readUInt16LE(f.header + 28);
    const data = buf.subarray(start, start + f.size);
    // The limit stops a small file that unpacks into gigabytes.
    return (f.method === 0 ? data : zlib.inflateRawSync(data, { maxOutputLength: 60e6 })).toString('utf8');
  };
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (s) => s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (all, e) => (e[0] !== '#' ? ENTITIES[e] ?? all : String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1)))))
  .replace(/_x000D_/g, '').replace(/\r\n?/g, '\n');
// "body" is undefined for an element without content. Some programs write the names with a prefix, as in <x:row>.
const elements = (xml, name) => [...xml.matchAll(new RegExp(`<(?:\\w+:)?${name}(?=[\\s/>])([^>]*?)(?:/>|>([\\s\\S]*?)</(?:\\w+:)?${name}>)`, 'g'))].map(([, attrs, body]) => ({ attrs, body }));
const attr = (attrs, name) => decode(attrs.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`))?.[1] || '');
const text = (xml) => elements(xml.replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, ''), 't').map((t) => decode(t.body || '')).join('');

function readXlsx(buf) {
  const file = unzip(buf);
  const links = new Map(elements(file('xl/_rels/workbook.xml.rels'), 'Relationship').map(({ attrs }) => [attr(attrs, 'Id'), attr(attrs, 'Target')]));
  const shared = elements(file('xl/sharedStrings.xml'), 'si').map((s) => text(s.body || ''));
  const sheets = elements(file('xl/workbook.xml'), 'sheet').map(({ attrs }) => {
    const target = links.get(attr(attrs, '\\w+:id')) || '';
    const rows = elements(file(target.startsWith('/') ? target.slice(1) : `xl/${target}`), 'row').map((row) => {
      const cells = [];
      for (const c of elements(row.body || '', 'c')) {
        const letters = attr(c.attrs, 'r').match(/^[A-Z]+/)?.[0];
        const column = letters ? [...letters].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1 : cells.length;
        const type = attr(c.attrs, 't');
        const value = elements(c.body || '', 'v')[0]?.body;
        if (column > 200) continue;
        if (type === 'inlineStr') cells[column] = text(c.body);
        else if (value !== undefined) cells[column] = type === 's' ? shared[value] : type === '' || type === 'n' ? Number(value) : decode(value);
      }
      return Array.from(cells, (v) => v ?? null);
    });
    return { name: attr(attrs, 'name'), rows: rows.filter((r) => r.some((v) => v !== null && v !== '')) };
  });
  if (!sheets.length) throw new Error('no sheets');
  return sheets;
}

module.exports = { readXlsx };
