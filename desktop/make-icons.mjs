// Рисует значок и картинки установщика: electron make-icons.mjs
import { app, BrowserWindow } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
const OUT = path.join(import.meta.dirname, 'art');
fs.mkdirSync(OUT, { recursive: true });
// Белая R с искрой. В мелких значках искра крупнее и полнее, иначе она теряется
const R = '<path d="M6 27V8h7a5.5 5.5 0 0 1 0 11H6"/><path d="m12.5 19 6.5 8"/>';
const BIG = { view: '-7.26 -8.21 48.3 48.3', spark: 'M25.8 1.8c.7 4.2 1.9 5.4 6.1 6.1-4.2.7-5.4 1.9-6.1 6.1-.7-4.2-1.9-5.4-6.1-6.1 4.2-.7 5.4-1.9 6.1-6.1Z' };
const TINY = { view: '-0.9 -7.5 42 42', spark: 'M28-1.7c1.4 4.6 3.6 6.8 8.2 8.2-4.6 1.4-6.8 3.6-8.2 8.2-1.4-4.6-3.6-6.8-8.2-8.2 4.6-1.4 6.8-3.6 8.2-8.2Z' };
const glyph = ({ spark }) => `<g fill="none" stroke="#fff" stroke-width="3.9" stroke-linecap="round" stroke-linejoin="round">${R}</g><path fill="#fff" d="${spark}"/>`;
const tile = (round, kind) => `<defs><radialGradient id="g" cx=".22" cy=".08" r="1.2"><stop stop-color="#a791ff"/><stop offset=".46" stop-color="#6a48f5"/><stop offset="1" stop-color="#3a22b0"/></radialGradient></defs><rect width="100%" height="100%" rx="${round}" fill="url(#g)"/><svg width="100%" height="100%" viewBox="${kind.view}">${glyph(kind)}</svg>`;
const logo = (s, kind = s < 40 ? TINY : BIG, round = '25%') => `<svg xmlns="http://www.w3.org/2000/svg" style="display:block" width="${s}" height="${s}">${tile(round, kind)}</svg>`;
// Один файл на все случаи: во вкладке браузера он крошечный, на экране телефона большой
const ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><style>.s{display:none}@media (max-width:40px){.b{display:none}.s{display:inline}}</style><defs><radialGradient id="g" cx=".22" cy=".08" r="1.2"><stop stop-color="#a791ff"/><stop offset=".46" stop-color="#6a48f5"/><stop offset="1" stop-color="#3a22b0"/></radialGradient></defs><rect width="512" height="512" rx="128" fill="url(#g)"/>${[['b', BIG], ['s', TINY]].map(([c, k]) => `<svg class="${c}" viewBox="${k.view}">${glyph(k)}</svg>`).join('')}</svg>\n`;
const page = (body, css = '') => `<style>*{margin:0}body{overflow:hidden;background:transparent;${css}}</style>${body}`;
async function shot(html, w, h, part) {
  const win = new BrowserWindow({ width: w, height: h, useContentSize: true, show: false, frame: false, transparent: true, webPreferences: { offscreen: { deviceScaleFactor: 1 } } });
  await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  await new Promise((r) => setTimeout(r, 350));
  const img = await win.webContents.capturePage(part);
  win.destroy();
  return img.toPNG();
}
app.on('window-all-closed', () => {});
app.whenReady().then(async () => {
  // Картинка для профиля Discord: electron make-icons.mjs discord
  if (process.argv.includes('discord')) { fs.writeFileSync(path.join(import.meta.dirname, '..', 'docs', 'discord.png'), await shot(page(logo(512, BIG, '0')), 512, 512)); return app.exit(0); }
  const sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256];
  // Каждый размер рисуем отдельно, а не сжимаем большой: края остаются чёткими
  const pngs = [];
  for (const s of sizes) pngs.push(await shot(page(logo(s)), 256, 256, { x: 0, y: 0, width: s, height: s }));
  fs.writeFileSync(path.join(import.meta.dirname, '..', 'public', 'icon.svg'), ICON);
  const head = Buffer.alloc(6 + 16 * sizes.length);
  head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4);
  let at = head.length;
  sizes.forEach((s, i) => { const o = 6 + i * 16; head[o] = s % 256; head[o + 1] = s % 256; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(pngs[i].length, o + 8); head.writeUInt32LE(at, o + 12); at += pngs[i].length; });
  fs.writeFileSync(path.join(OUT, 'icon.ico'), Buffer.concat([head, ...pngs]));
  fs.writeFileSync(path.join(OUT, 'small.png'), await shot(page(logo(160)), 160, 160));
  fs.writeFileSync(path.join(OUT, 'back.png'), await shot(page('<b style="background:#5b3df0;left:-240px;top:-300px"></b><b style="background:#c23a78;right:-330px;top:320px;opacity:.38"></b><b style="background:#2862d9;left:240px;bottom:-560px;opacity:.42"></b>', 'background:#161618') + '<style>b{position:absolute;width:820px;height:820px;border-radius:50%;filter:blur(130px);opacity:.42}</style>', 1272, 922));
  fs.writeFileSync(path.join(OUT, 'side.png'), await shot(page(`<div style="width:430px;height:824px;display:flex;align-items:center;justify-content:center">${logo(210)}</div>`), 430, 824));
  app.exit(0);
});
