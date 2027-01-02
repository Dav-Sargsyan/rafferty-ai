// Создание документов Word, Excel и PowerPoint без сторонних библиотек
import zlib from 'node:zlib';
import { tr, lang } from './lang.mjs';

const x = (s) => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
function zip(files) {
  const parts = []; const list = []; let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(text); const data = zlib.deflateRawSync(raw); const n = Buffer.from(name); const crc = zlib.crc32(raw);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x800, 6); h.writeUInt16LE(8, 8); h.writeUInt16LE(0x5a21, 12); h.writeUInt32LE(crc, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); h.copy(c, 6, 4, 30); c.writeUInt32LE(at, 42);
    parts.push(h, n, data); list.push(c, n); at += 30 + n.length + data.length;
  }
  const dir = Buffer.concat(list); const e = Buffer.alloc(22); const count = Object.keys(files).length;
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(count, 8); e.writeUInt16LE(count, 10); e.writeUInt32LE(dir.length, 12); e.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, dir, e]);
}
const rels = (l) => `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${l.map(([id, type, to, ext]) => `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${x(to)}"${ext ? ' TargetMode="External"' : ''}/>`).join('')}</Relationships>`;
const types = (l) => `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${l.map(([p, t]) => `<Override PartName="${p}" ContentType="application/vnd.openxmlformats-officedocument.${t}+xml"/>`).join('')}</Types>`;

// ---------- разметка ----------
export function blocks(md) {
  const lines = String(md).replace(/\r/g, '').split('\n'); const out = []; let i = 0;
  const row = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
  while (i < lines.length) {
    const l = lines[i]; let m;
    if (!l.trim()) { i++; continue; }
    if (/^\s*```/.test(l)) { const c = []; for (i++; i < lines.length && !/^\s*```/.test(lines[i]); i++) c.push(lines[i]); i++; out.push({ t: 'code', lines: c }); continue; }
    if ((m = /^\s*(#{1,6})\s+(.*)/.exec(l))) { out.push({ t: 'h', level: Math.min(3, m[1].length), text: m[2].replace(/\s#+$/, '') }); i++; continue; }
    if (/^\s*([-*_])\1{2,}\s*$/.test(l)) { out.push({ t: 'hr' }); i++; continue; }
    if (/^\s*\|.*\|/.test(l) && /^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(lines[i + 1] || '')) { const rows = [row(l)]; for (i += 2; /^\s*\|/.test(lines[i] || ''); i++) rows.push(row(lines[i])); out.push({ t: 'table', rows }); continue; }
    if ((m = /^(\s*)([-*+]|\d+[.)])\s+(.*)/.exec(l))) { out.push({ t: 'li', level: Math.min(3, Math.floor(m[1].replace(/\t/g, '  ').length / 2)), num: /\d/.test(m[2]), first: out.at(-1)?.t !== 'li', text: m[3] }); i++; continue; }
    if (/^\s*>/.test(l)) { out.push({ t: 'quote', text: l.replace(/^\s*>\s?/, '') }); i++; continue; }
    const p = [l.trim()]; for (i++; i < lines.length && lines[i].trim() && !/^\s*(#{1,6}\s|[-*+]\s|\d+[.)]\s|>|```|\|)/.test(lines[i]); i++) p.push(lines[i].trim());
    out.push({ t: 'p', text: p.join('\n') });
  }
  return out;
}
// Жирный, курсив, код и ссылки внутри строки
function runs(text) {
  const out = []; const re = /\*\*(.+?)\*\*|__(.+?)__|`([^`]+)`|\[([^\]]+)\]\((https?:[^)\s]+)\)|(?<![\w*])\*([^*\s][^*]*)\*(?!\w)/g; let at = 0; let m;
  while ((m = re.exec(text))) { if (m.index > at) out.push({ s: text.slice(at, m.index) }); out.push(m[1] || m[2] ? { s: m[1] || m[2], b: 1 } : m[3] ? { s: m[3], c: 1 } : m[4] ? { s: m[4], url: m[5] } : { s: m[6], i: 1 }); at = re.lastIndex; }
  if (at < text.length) out.push({ s: text.slice(at) });
  return out;
}
export const plain = (s) => runs(String(s)).map((r) => r.s).join('');

// ---------- Word ----------
export function docx(md) {
  const links = [];
  const run = (r, extra = '') => { const t = `<w:r><w:rPr>${r.c ? '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/>' : ''}${r.b ? '<w:b/>' : ''}${r.i ? '<w:i/>' : ''}${r.url ? '<w:color w:val="1F5FBF"/><w:u w:val="single"/>' : ''}${extra}</w:rPr><w:t xml:space="preserve">${x(r.s).replace(/\n/g, '</w:t><w:br/><w:t xml:space="preserve">')}</w:t></w:r>`; if (!r.url) return t; links.push(r.url); return `<w:hyperlink r:id="link${links.length}">${t}</w:hyperlink>`; };
  const para = (text, props = '', extra) => `<w:p><w:pPr>${props}</w:pPr>${runs(text).map((r) => run(r, extra)).join('')}</w:p>`;
  let lists = 0; const nums = [];
  const all = blocks(md);
  const body = all.map((b, at) => {
    if (b.t === 'h') return para(b.text, `<w:pStyle w:val="Heading${b.level}"/>`);
    if (b.t === 'li') { if (b.first || (b.level === 0 && nums.at(-1) !== b.num)) { lists++; nums.push(b.num); } return para(b.text, `<w:pStyle w:val="ListParagraph"/><w:numPr><w:ilvl w:val="${b.level}"/><w:numId w:val="${lists}"/></w:numPr>${all[at + 1]?.t === 'li' ? '' : '<w:spacing w:after="180"/>'}`); }
    if (b.t === 'quote') return para(b.text, '<w:pBdr><w:left w:val="single" w:sz="18" w:space="12" w:color="B9A9FF"/></w:pBdr><w:ind w:left="360"/>', '<w:i/><w:color w:val="55555F"/>');
    if (b.t === 'code') return b.lines.map((l) => `<w:p><w:pPr><w:shd w:val="clear" w:color="auto" w:fill="F3F3F6"/><w:spacing w:before="0" w:after="0"/></w:pPr>${run({ s: l || ' ', c: 1 }, '<w:sz w:val="19"/>')}</w:p>`).join('') + '<w:p/>';
    if (b.t === 'hr') return '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="D5D5DB"/></w:pBdr></w:pPr></w:p>';
    if (b.t === 'table') {
      const n = Math.max(...b.rows.map((r) => r.length)); // Ширина столбца по содержимому, но не уже самого длинного слова
      const need = Array.from({ length: n }, (_, c) => { const t = b.rows.map((r) => plain(r[c] || '')); return Math.max(6, ...t.flatMap((y) => y.split(/\s+/)).map((y) => y.length + 2), Math.min(44, Math.max(...t.map((y) => y.length)) + 2)); });
      const sum = need.reduce((y, z) => y + z, 0); const w = need.map((y) => Math.floor((9638 * y) / sum));
      return `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((k) => `<w:${k} w:val="single" w:sz="4" w:space="0" w:color="D5D5DB"/>`).join('')}</w:tblBorders><w:tblCellMar><w:top w:w="70" w:type="dxa"/><w:left w:w="110" w:type="dxa"/><w:bottom w:w="70" w:type="dxa"/><w:right w:w="110" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${w.map((y) => `<w:gridCol w:w="${y}"/>`).join('')}</w:tblGrid>${b.rows.map((r, k) => `<w:tr><w:trPr><w:cantSplit/>${k ? '' : '<w:tblHeader/>'}</w:trPr>${Array.from({ length: n }, (_, c) => `<w:tc><w:tcPr><w:tcW w:w="${w[c]}" w:type="dxa"/>${k ? '' : '<w:shd w:val="clear" w:color="auto" w:fill="EFECFF"/>'}</w:tcPr>${para(r[c] || '', '<w:spacing w:before="0" w:after="0"/>', k ? '' : '<w:b/>')}</w:tc>`).join('')}</w:tr>`).join('')}</w:tbl><w:p/>`;
    }
    return para(b.text);
  }).join('');
  const style = (id, name, size, before, after, color) => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="${before}" w:after="${after}"/><w:outlineLvl w:val="${id.slice(-1) - 1}"/></w:pPr><w:rPr><w:b/><w:color w:val="${color}"/><w:sz w:val="${size}"/></w:rPr></w:style>`;
  const level = (num) => [0, 1, 2, 3].map((l) => `<w:lvl w:ilvl="${l}"><w:start w:val="1"/><w:numFmt w:val="${num ? ['decimal', 'lowerLetter', 'lowerRoman', 'decimal'][l] : 'bullet'}"/><w:lvlText w:val="${num ? `%${l + 1}.` : ['•', '–', '•', '–'][l]}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${(l + 1) * 425}" w:hanging="425"/></w:pPr></w:lvl>`).join('');
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  return zip({
    '[Content_Types].xml': types([['/word/document.xml', 'wordprocessingml.document.main'], ['/word/styles.xml', 'wordprocessingml.styles'], ['/word/numbering.xml', 'wordprocessingml.numbering']]),
    '_rels/.rels': rels([['r1', 'officeDocument', 'word/document.xml']]),
    'word/document.xml': `${HEAD}<w:document ${W}><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="600" w:footer="600" w:gutter="0"/></w:sectPr></w:body></w:document>`,
    'word/styles.xml': `${HEAD}<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Segoe UI" w:hAnsi="Segoe UI" w:cs="Segoe UI" w:eastAsia="Segoe UI"/><w:sz w:val="22"/><w:lang w:val="${lang() === 'en' ? 'en-US' : 'ru-RU'}"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="140" w:line="288" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${style('Heading1', 'heading 1', 40, 120, 200, '17171B')}${style('Heading2', 'heading 2', 29, 340, 120, '3B2A9E')}${style('Heading3', 'heading 3', 24, 260, 80, '17171B')}<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="60"/></w:pPr></w:style></w:styles>`,
    'word/numbering.xml': `${HEAD}<w:numbering ${W}><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/>${level(false)}</w:abstractNum><w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/>${level(true)}</w:abstractNum>${nums.map((n, i) => `<w:num w:numId="${i + 1}"><w:abstractNumId w:val="${n ? 1 : 0}"/>${n ? '<w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride>' : ''}</w:num>`).join('')}</w:numbering>`,
    'word/_rels/document.xml.rels': rels([['s1', 'styles', 'styles.xml'], ['n1', 'numbering', 'numbering.xml'], ...links.map((u, i) => [`link${i + 1}`, 'hyperlink', u, true])]),
  });
}

// ---------- Excel ----------
const letter = (n) => (n < 26 ? '' : letter(Math.floor(n / 26) - 1)) + String.fromCharCode(65 + (n % 26));
export function xlsx(sheets) {
  const list = (Array.isArray(sheets) ? sheets : []).filter((s) => Array.isArray(s?.rows)).slice(0, 20);
  if (!list.length) throw new Error('Give at least one sheet with rows');
  const used = new Set();
  const names = list.map((s, i) => { let n = String(s.name || tr`Лист ${i + 1}`).replace(/[\\/?*[\]:]/g, ' ').slice(0, 28).trim() || tr`Лист ${i + 1}`; while (used.has(n.toLowerCase())) n += '_'; used.add(n.toLowerCase()); return n; });
  // Стили: 0 обычный, 1 шапка, 2 дата, 3 дробное, 4 текст, 5 целое с разрядами, 6 и 7 проценты
  const cell = (v, r, c, col) => {
    const at = `${letter(c)}${r + 1}`; const head = r === 0;
    if (v === null || v === undefined || v === '') return '';
    if (typeof v === 'number' && Number.isFinite(v)) return `<c r="${at}" s="${col.cents ? 3 : col.big ? 5 : 0}"><v>${v}</v></c>`;
    const s = String(v);
    // Формулы оставляем живыми, кроме тех, что обращаются наружу
    if (/^=/.test(s) && !/WEBSERVICE|HYPERLINK|\[|\||CALL\(|REGISTER/i.test(s)) return `<c r="${at}" s="${head ? 1 : /%|ПРОЦ/.test(col.name) ? 7 : col.cents || /\/|\.\d|AVERAGE/i.test(s) ? 3 : 5}"><f>${x(s.slice(1))}</f></c>`;
    const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (d && !head) return `<c r="${at}" s="2"><v>${Math.round(Date.UTC(d[1], d[2] - 1, d[3]) / 864e5) + 25569}</v></c>`;
    if (!head && /^-?\d{1,4}([.,]\d+)?\s?%$/.test(s)) return `<c r="${at}" s="${/[.,]/.test(s) ? 7 : 6}"><v>${parseFloat(s.replace(',', '.')) / 100}</v></c>`;
    if (!head && /^-?\d{1,15}([.,]\d+)?$/.test(s) && !/^-?0\d/.test(s)) return `<c r="${at}" s="${col.cents ? 3 : col.big ? 5 : 0}"><v>${s.replace(',', '.')}</v></c>`;
    return `<c r="${at}" s="${head ? 1 : 4}" t="inlineStr"><is><t xml:space="preserve">${x(plain(s))}</t></is></c>`;
  };
  const files = {
    '[Content_Types].xml': types([['/xl/workbook.xml', 'spreadsheetml.sheet.main'], ['/xl/styles.xml', 'spreadsheetml.styles'], ...list.map((_, i) => [`/xl/worksheets/sheet${i + 1}.xml`, 'spreadsheetml.worksheet'])]),
    '_rels/.rels': rels([['r1', 'officeDocument', 'xl/workbook.xml']]),
    'xl/workbook.xml': `${HEAD}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names.map((n, i) => `<sheet name="${x(n)}" sheetId="${i + 1}" r:id="s${i + 1}"/>`).join('')}</sheets><calcPr fullCalcOnLoad="1"/></workbook>`,
    'xl/_rels/workbook.xml.rels': rels([...list.map((_, i) => [`s${i + 1}`, 'worksheet', `worksheets/sheet${i + 1}.xml`]), ['st', 'styles', 'styles.xml']]),
    'xl/styles.xml': `${HEAD}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="3"><numFmt numFmtId="164" formatCode="dd\\.mm\\.yyyy"/><numFmt numFmtId="165" formatCode="#,##0.00"/><numFmt numFmtId="166" formatCode="0.0%"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Segoe UI"/></font><font><b/><sz val="11"/><color rgb="FF2C1F7A"/><name val="Segoe UI"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEFECFF"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FFC9C0FF"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="8"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>${[3, 9, 166].map((n) => `<xf numFmtId="${n}" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>`).join('')}</cellXfs></styleSheet>`,
  };
  list.forEach((s, i) => {
    const rows = s.rows.slice(0, 20_000).map((r) => (Array.isArray(r) ? r.slice(0, 200) : [r])); const n = Math.max(1, ...rows.map((r) => r.length));
    // Разряды и копейки решаем на весь столбец, чтобы числа в нём выглядели одинаково
    const cols = Array.from({ length: n }, (_, c) => { const v = rows.slice(1).map((r) => (typeof r[c] === 'number' ? r[c] : /^-?\d{1,15}([.,]\d+)?$/.test(r[c]) ? Number(r[c].replace(',', '.')) : NaN)).filter(Number.isFinite); return { name: String(rows[0]?.[c] ?? '').toUpperCase(), cents: v.some((x) => !Number.isInteger(x)), big: v.some((x) => Math.abs(x) >= 1e4) && v.every((x) => Math.abs(x) < 1e10) }; });
    const width = (c) => Math.min(60, Math.max(9, ...rows.slice(0, 300).map((r) => (/^=/.test(r[c]) ? 12 : String(r[c] ?? '').length * 1.12 + 3))));
    files[`xl/worksheets/sheet${i + 1}.xml`] = `${HEAD}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"${i ? '' : ' tabSelected="1"'}><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${Array.from({ length: n }, (_, c) => `<col min="${c + 1}" max="${c + 1}" width="${width(c).toFixed(1)}" customWidth="1"/>`).join('')}</cols><sheetData>${rows.map((r, k) => `<row r="${k + 1}">${r.map((v, c) => cell(v, k, c, cols[c])).join('')}</row>`).join('')}</sheetData>${rows.length > 2 ? `<autoFilter ref="A1:${letter(n - 1)}${rows.length}"/>` : ''}</worksheet>`;
  });
  return zip(files);
}

// ---------- PowerPoint ----------
const EMU = 12700; // в одном пункте
export function pptx(slides, accent = '5B45D6') {
  const color = /^#?[0-9a-f]{6}$/i.test(accent) ? accent.replace('#', '').toUpperCase() : '5B45D6';
  const list = (Array.isArray(slides) ? slides : []).slice(0, 60);
  if (!list.length) throw new Error('Give at least one slide');
  const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
  const box = (id, X, Y, W, H) => `<a:xfrm><a:off x="${X * EMU}" y="${Y * EMU}"/><a:ext cx="${W * EMU}" cy="${H * EMU}"/></a:xfrm>`;
  const rect = (id, X, Y, W, H, fill, geo = 'rect') => `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${tr`Фигура ${id}`}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${box(id, X, Y, W, H)}<a:prstGeom prst="${geo}"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="${fill}"/></a:solidFill><a:ln><a:noFill/></a:ln></p:spPr><p:txBody><a:bodyPr/><a:p><a:endParaRPr/></a:p></p:txBody></p:sp>`;
  const r = (text, size, ink, bold) => runs(String(text ?? '')).map((q) => `<a:r><a:rPr lang="${lang() === 'en' ? 'en-US' : 'ru-RU'}" sz="${size * 100}"${bold || q.b ? ' b="1"' : ''}${q.i ? ' i="1"' : ''}><a:solidFill><a:srgbClr val="${ink}"/></a:solidFill></a:rPr><a:t>${x(q.s)}</a:t></a:r>`).join('') || '<a:endParaRPr/>';
  const text = (id, X, Y, W, H, paras, anchor = 't') => `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${tr`Текст ${id}`}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr>${box(id, X, Y, W, H)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr><p:txBody><a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0" anchor="${anchor}"><a:normAutofit/></a:bodyPr>${paras}</p:txBody></p:sp>`;
  const bullets = (items, size) => items.map((b) => `<a:p><a:pPr marL="${20 * EMU}" indent="${-20 * EMU}"><a:lnSpc><a:spcPct val="105000"/></a:lnSpc><a:spcAft><a:spcPts val="${size > 18 ? 1100 : 700}"/></a:spcAft><a:buClr><a:srgbClr val="${color}"/></a:buClr><a:buFont typeface="Arial"/><a:buChar char="•"/></a:pPr>${r(b, size, '2A2A31')}</a:p>`).join('');
  // Несколько коротких мыслей занимают весь слайд: карточками или крупным списком по очереди
  const cards = (items, Y, H) => { const cols = items.length === 3 ? 3 : items.length < 2 ? 1 : 2; const lines = Math.ceil(items.length / cols); const gap = 18; const h = Math.min(lines === 1 ? 230 : 170, (H - gap * (lines - 1)) / lines); return items.map((b, k) => { const c = k % cols; const alone = cols === 2 && k === items.length - 1 && c === 0; const w = alone ? 840 : (840 - gap * (cols - 1)) / cols; const X = Math.round(60 + c * (w + gap)); const y = Math.round(Y + Math.floor(k / cols) * (h + gap)); return rect(20 + k * 3, X, y, Math.round(w), Math.round(h), 'F5F4FB') + rect(21 + k * 3, X, y, 5, Math.round(h), color) + text(22 + k * 3, X + 26, y + 12, Math.round(w) - 46, Math.round(h) - 24, `<a:p>${r(b, b.length > 90 ? 17 : 20, '2A2A31')}</a:p>`, 'ctr'); }).join(''); };
  const rows = (items, Y, H) => { const h = Math.min(86, H / items.length); return items.map((b, k) => { const y = Math.round(Y + k * h); return (k ? rect(20 + k * 3, 60, y, 840, 1, 'E3E1EE') : '') + rect(21 + k * 3, 62, Math.round(y + h / 2 - 5), 10, 10, color, 'ellipse') + text(22 + k * 3, 94, y + 4, 800, Math.round(h) - 8, `<a:p>${r(b, b.length > 90 ? 18 : 23, '2A2A31')}</a:p>`, 'ctr'); }).join(''); };
  const table = (rows, Y, H) => { const n = Math.max(...rows.map((q) => q.length)); const w = Math.floor((840 * EMU) / n); const h = Math.floor(Math.min(H / rows.length, 40) * EMU); return `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="9" name="${tr('Таблица')}"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="${60 * EMU}" y="${Y * EMU}"/><a:ext cx="${w * n}" cy="${h * rows.length}"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="1"/><a:tblGrid>${`<a:gridCol w="${w}"/>`.repeat(n)}</a:tblGrid>${rows.map((q, k) => `<a:tr h="${h}">${Array.from({ length: n }, (_, c) => `<a:tc><a:txBody><a:bodyPr/><a:p>${r(q[c] ?? '', 15, k ? '2A2A31' : 'FFFFFF', !k)}</a:p></a:txBody><a:tcPr anchor="ctr">${['L', 'R', 'T'].map((e) => `<a:ln${e} w="0"><a:noFill/></a:ln${e}>`).join('')}<a:lnB w="9525"><a:solidFill><a:srgbClr val="E3E1EE"/></a:solidFill></a:lnB><a:solidFill><a:srgbClr val="${k ? (k % 2 ? 'FFFFFF' : 'F5F4FB') : color}"/></a:solidFill></a:tcPr></a:tc>`).join('')}</a:tr>`).join('')}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`; };
  const page = (s, i) => {
    const items = (s.bullets || []).map(String).slice(0, 12); const right = (s.right || []).map(String).slice(0, 12); const grid = (s.table || []).filter(Array.isArray).slice(0, 14);
    const big = String(s.title || '').length > 42 ? 36 : 46; const under = 200 + Math.ceil(String(s.title || '').length / (big === 46 ? 23 : 30)) * big * 1.15 + 22;
    if (i === 0 || (!items.length && !right.length && !grid.length && !s.text)) return `${rect(2, 0, 0, 960, 540, '17171F')}${rect(3, 690, -160, 460, 460, color, 'ellipse')}${rect(4, 820, 330, 300, 300, '2A2440', 'ellipse')}${rect(5, 72, 178, 56, 7, color)}${text(6, 72, 200, 620, Math.round(under - 210), `<a:p><a:lnSpc><a:spcPct val="92000"/></a:lnSpc>${r(s.title, big, 'FFFFFF', true)}</a:p>`.replace('<a:p><a:lnSpc>', '<a:p><a:pPr><a:lnSpc>').replace('</a:lnSpc>', '</a:lnSpc></a:pPr>'))}${s.subtitle ? text(7, 72, Math.round(Math.min(under, 430)), 600, 80, `<a:p>${r(s.subtitle, 20, 'C9C7DB')}</a:p>`) : ''}`;
    const size = items.length + right.length > 7 || items.concat(right).join('').length > 420 ? 17 : 21; const top = s.text ? 200 : 142;
    const roomy = !right.length && !grid.length && items.length && items.length <= 6 && items.every((b) => b.length < 170);
    return `${rect(2, 0, 0, 14, 540, color)}${text(3, 60, 46, 840, 74, `<a:p>${r(s.title, String(s.title || '').length > 48 ? 26 : 32, '17171F', true)}</a:p>`, 'ctr')}${s.text ? text(4, 60, 136, 840, 58, `<a:p>${r(s.text, 18, '55555F')}</a:p>`) : ''}${roomy ? (i % 2 ? rows(items, top, 476 - top) : cards(items, top, 476 - top)) : items.length ? text(5, 60, top, right.length ? 400 : 840, grid.length ? 130 : 470 - top, bullets(items, size)) : ''}${right.length ? text(6, 500, top, 400, 470 - top, bullets(right, size)) : ''}${grid.length ? table(grid, items.length ? top + 140 : top, items.length ? 220 : 340) : ''}${text(8, 860, 500, 50, 20, `<a:p><a:pPr algn="r"/>${r(String(i + 1), 12, '9A9AA5')}</a:p>`)}`;
  };
  const tree = (inner) => `<p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${inner}</p:spTree></p:cSld>`;
  const map = '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>';
  const c = (n, v) => `<a:${n}><a:srgbClr val="${v}"/></a:${n}>`; const font = '<a:latin typeface="Segoe UI"/><a:ea typeface=""/><a:cs typeface=""/>'; const fill = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
  const files = {
    '[Content_Types].xml': types([['/ppt/presentation.xml', 'presentationml.presentation.main'], ['/ppt/slideMasters/slideMaster1.xml', 'presentationml.slideMaster'], ['/ppt/slideLayouts/slideLayout1.xml', 'presentationml.slideLayout'], ['/ppt/theme/theme1.xml', 'theme'], ...list.map((_, i) => [`/ppt/slides/slide${i + 1}.xml`, 'presentationml.slide'])]),
    '_rels/.rels': rels([['r1', 'officeDocument', 'ppt/presentation.xml']]),
    'ppt/presentation.xml': `${HEAD}<p:presentation ${NS}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="m1"/></p:sldMasterIdLst><p:sldIdLst>${list.map((_, i) => `<p:sldId id="${256 + i}" r:id="s${i + 1}"/>`).join('')}</p:sldIdLst><p:sldSz cx="${960 * EMU}" cy="${540 * EMU}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`,
    'ppt/_rels/presentation.xml.rels': rels([['m1', 'slideMaster', 'slideMasters/slideMaster1.xml'], ...list.map((_, i) => [`s${i + 1}`, 'slide', `slides/slide${i + 1}.xml`]), ['t1', 'theme', 'theme/theme1.xml']]),
    'ppt/slideMasters/slideMaster1.xml': `${HEAD}<p:sldMaster ${NS}>${tree('').replace('<p:cSld>', '<p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>')}${map}<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="l1"/></p:sldLayoutIdLst></p:sldMaster>`,
    'ppt/slideMasters/_rels/slideMaster1.xml.rels': rels([['l1', 'slideLayout', '../slideLayouts/slideLayout1.xml'], ['t1', 'theme', '../theme/theme1.xml']]),
    'ppt/slideLayouts/slideLayout1.xml': `${HEAD}<p:sldLayout ${NS} type="blank">${tree('')}<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`,
    'ppt/slideLayouts/_rels/slideLayout1.xml.rels': rels([['m1', 'slideMaster', '../slideMasters/slideMaster1.xml']]),
    'ppt/theme/theme1.xml': `${HEAD}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Rafferty"><a:themeElements><a:clrScheme name="Rafferty">${c('dk1', '17171F')}${c('lt1', 'FFFFFF')}${c('dk2', '2A2440')}${c('lt2', 'F5F4FB')}${c('accent1', color)}${c('accent2', 'FF7AA8')}${c('accent3', '2F74F5')}${c('accent4', '34C587')}${c('accent5', 'F0A72E')}${c('accent6', '8C8C94')}${c('hlink', '1F5FBF')}${c('folHlink', '7A5CFF')}</a:clrScheme><a:fontScheme name="Rafferty"><a:majorFont>${font}</a:majorFont><a:minorFont>${font}</a:minorFont></a:fontScheme><a:fmtScheme name="Rafferty"><a:fillStyleLst>${fill.repeat(3)}</a:fillStyleLst><a:lnStyleLst>${`<a:ln w="9525">${fill}</a:ln>`.repeat(3)}</a:lnStyleLst><a:effectStyleLst>${'<a:effectStyle><a:effectLst/></a:effectStyle>'.repeat(3)}</a:effectStyleLst><a:bgFillStyleLst>${fill.repeat(3)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`,
  };
  list.forEach((s, i) => { files[`ppt/slides/slide${i + 1}.xml`] = `${HEAD}<p:sld ${NS}>${tree(page(s, i))}<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`; files[`ppt/slides/_rels/slide${i + 1}.xml.rels`] = rels([['l1', 'slideLayout', '../slideLayouts/slideLayout1.xml']]); });
  return zip(files);
}

// ---------- страница для PDF ----------
export function html(md, title) {
  const inline = (s) => runs(s).map((q) => (q.b ? `<b>${x(q.s)}</b>` : q.i ? `<i>${x(q.s)}</i>` : q.c ? `<code>${x(q.s)}</code>` : q.url ? `<a href="${x(q.url)}">${x(q.s)}</a>` : x(q.s))).join('');
  let out = ''; let open = [];
  const close = (to = 0) => { while (open.length > to) out += `</li></${open.pop()}>`; };
  for (const b of blocks(md)) {
    if (b.t === 'li') { const tag = b.num ? 'ol' : 'ul'; if (open.length > b.level + 1) close(b.level + 1); if (open.length === b.level + 1) out += '</li><li>'; else while (open.length < b.level + 1) { out += `<${tag}><li>`; open.push(tag); } out += inline(b.text); continue; }
    close();
    out += b.t === 'h' ? `<h${b.level}>${inline(b.text)}</h${b.level}>` : b.t === 'code' ? `<pre>${x(b.lines.join('\n'))}</pre>` : b.t === 'quote' ? `<blockquote>${inline(b.text)}</blockquote>` : b.t === 'hr' ? '<hr>' : b.t === 'table' ? `<table>${b.rows.map((r, k) => `<tr>${r.map((c) => (k ? `<td>${inline(c)}</td>` : `<th>${inline(c)}</th>`)).join('')}</tr>`).join('')}</table>` : `<p>${inline(b.text).replace(/\n/g, '<br>')}</p>`;
  }
  close();
  return `<!DOCTYPE html><html lang="${lang()}"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>${x(title)}</title><style>@page{size:A4;margin:20mm 18mm}body{font:11pt/1.6 "Segoe UI",sans-serif;color:#17171b;margin:0}h1{font-size:24pt;line-height:1.2;margin:0 0 14pt}h2{font-size:15.5pt;color:#3b2a9e;margin:20pt 0 6pt}h3{font-size:12.5pt;margin:14pt 0 4pt}h1,h2,h3{break-after:avoid}p{margin:0 0 9pt}ul,ol{margin:0 0 9pt;padding-left:20pt}li{margin:2pt 0}table{border-collapse:collapse;width:100%;margin:4pt 0 12pt;font-size:10pt}th{background:#efecff;text-align:left}td,th{border:1px solid #d5d5db;padding:5pt 7pt;vertical-align:top}tr{break-inside:avoid}pre,code{font-family:Consolas,monospace;font-size:9.5pt;background:#f3f3f6}pre{padding:9pt;white-space:pre-wrap;border-radius:5pt}code{padding:1pt 3pt}blockquote{border-left:3px solid #b9a9ff;margin:0 0 9pt;padding-left:11pt;color:#55555f}a{color:#1f5fbf}hr{border:0;border-top:1px solid #d5d5db;margin:14pt 0}</style></head><body>${out}</body></html>`;
}
