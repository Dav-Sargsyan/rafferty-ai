// Текст из PDF, Word, Excel и PowerPoint
import zlib from 'node:zlib';
import path from 'node:path';
import { tr } from './lang.mjs';

export const isDoc = (name) => /\.(pdf|docx|xlsx|pptx|odt)$/i.test(name);
const xml = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(x?)([0-9a-f]+);/gi, (_, x, n) => String.fromCodePoint(parseInt(n, x ? 16 : 10))).replace(/&amp;/g, '&');

// Файлы Office это обычные архивы: читаем оглавление и распаковываем нужное
function unzip(buf, want) {
  let end = buf.length - 22;
  while (end >= 0 && buf.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new Error(tr('Файл повреждён или защищён паролем'));
  const out = new Map();
  let at = buf.readUInt32LE(end + 16);
  let total = 0;
  for (let i = buf.readUInt16LE(end + 10); i > 0 && buf.readUInt32LE(at) === 0x02014b50; i--) {
    const [method, size, nameLen, extra, comment, local] = [buf.readUInt16LE(at + 10), buf.readUInt32LE(at + 20), buf.readUInt16LE(at + 28), buf.readUInt16LE(at + 30), buf.readUInt16LE(at + 32), buf.readUInt32LE(at + 42)];
    const name = buf.toString('utf8', at + 46, at + 46 + nameLen);
    if (want.test(name)) {
      const from = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
      const raw = buf.subarray(from, from + size);
      const data = method === 8 ? zlib.inflateRawSync(raw, { maxOutputLength: 60_000_000 }) : raw;
      total += data.length;
      if (total > 120_000_000) throw new Error(tr('Документ слишком большой'));
      out.set(name, data.toString('utf8'));
    }
    at += 46 + nameLen + extra + comment;
  }
  return out;
}
const num = (s) => Number(/(\d+)\.xml$/.exec(s)?.[1] || 0);
const wordText = (s) => xml(s.replace(/<w:tc\b[\s\S]*?<\/w:tc>/g, (c) => c.replace(/<\/w:p>/g, ' ')).replace(/<w:tab\b[^>]*\/>/g, '\t').replace(/<w:br\b[^>]*\/>/g, '\n').replace(/<\/w:tc>/g, '\t').replace(/<\/w:(p|tr)>/g, '\n').replace(/<w:(instrText|delText)\b[^>]*>[\s\S]*?<\/w:\1>/g, '').replace(/<[^>]+>/g, '')).replace(/ ?\t(\n|$)/g, '\n').replace(/ \t/g, '\t').replace(/\n{3,}/g, '\n\n').trim();

function excel(files) {
  const shared = [...(files.get('xl/sharedStrings.xml') || '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => xml([...m[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join('')));
  const names = [...(files.get('xl/workbook.xml') || '').matchAll(/<sheet\b[^>]*name="([^"]*)"/g)].map((m) => xml(m[1]));
  const col = (r) => [...r.replace(/\d/g, '')].reduce((a, c) => a * 26 + c.charCodeAt(0) - 64, 0) - 1;
  return [...files.keys()].filter((k) => /worksheets\/sheet\d+\.xml$/.test(k)).sort((a, b) => num(a) - num(b)).map((k, i) => {
    const rows = [...files.get(k).matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)].map((r) => {
      const line = [];
      for (const c of r[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const type = /\bt="(\w+)"/.exec(c[1])?.[1];
        const v = /<v>([\s\S]*?)<\/v>/.exec(c[2] || '')?.[1];
        const at = /\br="([A-Z]+)\d+"/.exec(c[1])?.[1];
        line[at ? col(at) : line.length] = type === 's' ? shared[v] ?? '' : type === 'inlineStr' ? xml((/<t\b[^>]*>([\s\S]*?)<\/t>/.exec(c[2]) || [])[1] || '') : xml(v || '');
      }
      return Array.from(line, (x) => x ?? '').join('\t');
    });
    return `## ${names[i] || tr`Лист ${i + 1}`}\n${rows.join('\n')}`;
  }).join('\n\n');
}
async function pdf(buf) {
  // Библиотека умеет и рисовать страницы, нам нужен только текст: заглушек достаточно
  globalThis.DOMMatrix ??= class DOMMatrix {};
  globalThis.Path2D ??= class Path2D {};
  const lib = await import('./vendor/pdfjs/pdf.min.mjs');
  lib.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
  let doc;
  let task;
  try { task = lib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, disableFontFace: true, useSystemFonts: false, verbosity: 0 }); doc = await task.promise; } catch (e) { throw new Error(/password/i.test(e.message) ? tr('PDF защищён паролем') : tr('PDF не открылся: файл повреждён')); }
  const pages = [];
  let size = 0;
  for (let n = 1; n <= doc.numPages && size < 400_000; n++) {
    const page = await doc.getPage(n);
    const { items } = await page.getTextContent();
    let text = ''; let y = null;
    for (const i of items) {
      if (!('str' in i)) continue;
      const now = i.transform[5];
      if (y !== null && Math.abs(now - y) > 3 && !text.endsWith('\n')) text += '\n';
      text += i.str + (i.hasEOL ? '\n' : '');
      y = now;
    }
    pages.push(text.trim());
    size += text.length;
    page.cleanup();
  }
  const count = doc.numPages;
  await task.destroy();
  if (pages.join('').replace(/\s/g, '').length < 20) throw Object.assign(new Error(tr('В этом PDF нет текста, только изображения')), { scan: true });
  return pages.map((t, i) => tr`[Страница ${i + 1} из ${count}]\n${t}`).join('\n\n');
}
export async function readDoc(name, buf) {
  const ext = path.extname(name).toLowerCase();
  let text;
  if (ext === '.pdf') text = await pdf(buf);
  else if (ext === '.docx') { const f = unzip(buf, /^word\/(document|footnotes)\.xml$/); text = wordText(f.get('word/document.xml') || '') + (f.has('word/footnotes.xml') ? `\n\n${wordText(f.get('word/footnotes.xml'))}` : ''); } else if (ext === '.xlsx') text = excel(unzip(buf, /^xl\/(sharedStrings|workbook)\.xml$|^xl\/worksheets\/sheet\d+\.xml$/));
  else if (ext === '.pptx') { const f = unzip(buf, /^ppt\/slides\/slide\d+\.xml$/); text = [...f.keys()].sort((a, b) => num(a) - num(b)).map((k, i) => tr`[Слайд ${i + 1}]\n${xml(f.get(k).replace(/<\/a:p>/g, '\n').replace(/<[^>]+>/g, '')).trim()}`).join('\n\n'); } else if (ext === '.odt') text = xml((unzip(buf, /^content\.xml$/).get('content.xml') || '').replace(/<\/text:(p|h)>/g, '\n').replace(/<[^>]+>/g, '')).trim();
  else throw new Error(tr('Такой файл пока не читаю'));
  if (!text.trim()) throw new Error(tr('В документе не нашлось текста'));
  return text;
}
