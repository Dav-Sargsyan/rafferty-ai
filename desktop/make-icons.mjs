// Рисует значок и картинки установщика: electron make-icons.mjs
import { app, BrowserWindow } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
const OUT = path.join(import.meta.dirname, 'art');
fs.mkdirSync(OUT, { recursive: true });
const glyph = (ink) => `<g fill="none" stroke="${ink}" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 20.5V4h6.200a4.900 4.900 0 0 1 0 9.800H6.500"/><path d="m12.800 13.800 5.200 6.700"/></g><circle cx="20" cy="5" r="1.900" fill="#7a5cff"/>`;
const logo = (s) => `<svg width="${s}" height="${s}" viewBox="0 0 64 64"><rect x="2" y="2" width="60" height="60" rx="18" fill="#fff"/><g transform="translate(11.500 11.500) scale(1.700)">${glyph('#0d0d0d')}</g></svg>`;
const page = (body, css = '') => `<style>*{margin:0}body{overflow:hidden;background:transparent;${css}}</style>${body}`;
async function shot(html, w, h) {
  const win = new BrowserWindow({ width: w, height: h, useContentSize: true, show: false, frame: false, transparent: true, webPreferences: { offscreen: { deviceScaleFactor: 1 } } });
  await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  await new Promise((r) => setTimeout(r, 350));
  const img = await win.webContents.capturePage();
  win.destroy();
  return img.toPNG();
}
app.on('window-all-closed', () => {});
app.whenReady().then(async () => {
  // Картинка для профиля Discord: electron make-icons.mjs discord
  if (process.argv.includes('discord')) { fs.writeFileSync(path.join(import.meta.dirname, '..', 'docs', 'discord.png'), await shot(page(`<div style="width:512px;height:512px;display:flex;align-items:center;justify-content:center;background:radial-gradient(circle at 25% 15%,#8d74ff,#5b3df0 45%,#2a1c7a)">${logo(300)}</div>`), 512, 512)); return app.exit(0); }
  const sizes = [16, 24, 32, 48, 64, 128, 256];
  const big = await shot(page(logo(256)), 256, 256);
  const { nativeImage } = await import('electron');
  const pngs = sizes.map((s) => (s === 256 ? big : nativeImage.createFromBuffer(big).resize({ width: s, height: s, quality: 'best' }).toPNG()));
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
