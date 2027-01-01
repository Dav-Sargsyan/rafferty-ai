// Рисует анимированные картинки для профиля Discord: electron make-anim.mjs [имя]
import { app, BrowserWindow } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.join(import.meta.dirname, '..', 'docs', 'discord');

// Всё ниже выполняется внутри страницы: там есть холст
function studio() {
  const S = 288; const P = 240; const TAU = Math.PI * 2;
  const cv = document.createElement('canvas'); cv.width = cv.height = P;
  const g = cv.getContext('2d', { willReadFrequently: true });
  const ease = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
  const back = (x) => { x = Math.min(1, Math.max(0, x)); return 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2; };
  const span = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));
  // Живой фон: три цветных пятна ходят по кругу и возвращаются на место, поэтому стыка не видно
  function sky(t, a, b, c) {
    g.globalAlpha = 1; g.fillStyle = a; g.fillRect(0, 0, S, S);
    [[b, 0, 0.62], [c, 0.38, 0.55], [b, 0.7, 0.4]].forEach(([color, shift, size], i) => {
      const p = TAU * (t + shift) * (i % 2 ? -1 : 1);
      const x = S * (0.5 + 0.36 * Math.cos(p)); const y = S * (0.5 + 0.34 * Math.sin(p));
      const q = g.createRadialGradient(x, y, 0, x, y, S * size);
      q.addColorStop(0, color); q.addColorStop(1, `${color}00`);
      g.fillStyle = q; g.fillRect(0, 0, S, S);
    });
  }
  const pen = (color, w) => { g.strokeStyle = color; g.lineWidth = w; g.lineCap = g.lineJoin = 'round'; };
  const box = (x, y, w, h, r, color) => { g.fillStyle = color; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
  const shade = (on) => { g.shadowColor = on ? '#0006' : 'transparent'; g.shadowBlur = on ? 22 : 0; g.shadowOffsetY = on ? 8 : 0; };
  const at = (x, y, k, turn, run) => { g.save(); g.translate(x, y); g.rotate(turn); g.scale(k, k); run(); g.restore(); };
  const R1 = new Path2D('M6 27V8h7a5.5 5.5 0 0 1 0 11H6'); const R2 = new Path2D('m12.5 19 6.5 8'); const SPARK = new Path2D('M25.8 1.8c.7 4.2 1.9 5.4 6.1 6.1-4.2.7-5.4 1.9-6.1 6.1-.7-4.2-1.9-5.4-6.1-6.1 4.2-.7 5.4-1.9 6.1-6.1Z');

  const SCENES = {
    // Буква рисует сама себя, искра вспыхивает и поворачивается
    idle: { n: 84, sky: ['#3a22b0', '#7a5cff', '#a791ff'], draw(t) {
      const grow = ease(span(t, 0.02, 0.26)); const leg = ease(span(t, 0.24, 0.36)); const gone = ease(span(t, 0.92, 1));
      const beat = 1 + 0.035 * Math.sin(span(t, 0.4, 0.9) * TAU * 2);
      g.globalAlpha = 1 - gone;
      at(S / 2, S / 2, 7.4 * beat * (1 - gone * 0.12), 0, () => {
        g.translate(-17.9, -15.4); pen('#fff', 3.9);
        g.setLineDash([52, 70]); g.lineDashOffset = 52 * (1 - grow); if (grow > 0) g.stroke(R1);
        g.setLineDash([11, 30]); g.lineDashOffset = 11 * (1 - leg); if (leg > 0) g.stroke(R2);
        g.setLineDash([]);
        const pop = back(span(t, 0.34, 0.44)); const ride = ease(span(t, 0.5, 0.86)) * TAU;
        if (t > 0.34) { g.translate(25.8, 7.9); g.rotate(ride / 2); const k = Math.max(0, pop) * (1 + 0.25 * Math.sin(ride / 2)); g.scale(k, k); g.translate(-25.8, -7.9); g.fillStyle = '#fff'; g.fill(SPARK); }
      });
      g.globalAlpha = 1;
    } },
    // Живой шар и три точки
    think: { n: 60, sky: ['#17171f', '#3b2a9e', '#2a2440'], draw(t) {
      g.save(); g.beginPath();
      for (let i = 0; i <= 80; i++) { const a = (i / 80) * TAU; const r = S * 0.335 * (1 + 0.05 * Math.sin(a * 2 + t * TAU) + 0.04 * Math.sin(a * 3 - t * TAU * 2)); g[i ? 'lineTo' : 'moveTo'](S / 2 + r * Math.cos(a), S / 2 + r * Math.sin(a)); }
      g.closePath(); shade(true); g.fillStyle = '#5a3fe0'; g.fill(); shade(false); g.clip();
      [['#ff7aa8', 0], ['#4c8bf5', 0.33], ['#9a7bff', 0.66]].forEach(([c, s]) => { const p = TAU * (t + s); const x = S / 2 + S * 0.2 * Math.cos(p); const y = S / 2 + S * 0.2 * Math.sin(p); const q = g.createRadialGradient(x, y, 0, x, y, S * 0.32); q.addColorStop(0, c); q.addColorStop(1, `${c}00`); g.fillStyle = q; g.fillRect(0, 0, S, S); });
      g.restore();
      for (let i = 0; i < 3; i++) { const j = Math.max(0, Math.sin((t * 2 - i * 0.13) * TAU)); g.fillStyle = '#fff'; g.beginPath(); g.arc(S / 2 + (i - 1) * 44, S / 2 + 6 - j * 26, 14 + j * 2, 0, TAU); g.fill(); }
    } },
    // Кисть ведёт цветную волну
    draw: { n: 72, sky: ['#3a1040', '#c23a78', '#5b3df0'], draw(t) {
      const colors = ['#ffd24a', '#ff7aa8', '#7fe3ff']; const wipe = ease(span(t, 0.88, 1));
      const pos = (k, u) => [42 + u * 172, 96 + k * 52 + Math.sin(u * TAU * 1.25 + k * 1.7) * 20];
      let tip = null;
      g.globalAlpha = 1 - wipe;
      colors.forEach((c, k) => {
        const u = ease(span(t, 0.02 + k * 0.27, 0.27 + k * 0.27)); if (u <= 0) return;
        pen(c, 24); g.beginPath(); for (let i = 0; i <= 50; i++) { const [x, y] = pos(k, (i / 50) * u); g[i ? 'lineTo' : 'moveTo'](x, y); } g.stroke();
        if (u < 1 || k === 2) tip = pos(k, u);
      });
      if (!tip) tip = pos(0, 0);
      shade(true);
      at(tip[0], tip[1], 1.25, 0.62 + Math.sin(t * TAU * 3) * 0.08, () => { box(-9, -112, 18, 66, 9, '#fff'); box(-11, -50, 22, 16, 4, '#c9c7db'); g.fillStyle = '#2a1c3a'; g.beginPath(); g.moveTo(-11, -34); g.quadraticCurveTo(-15, -12, 0, 6); g.quadraticCurveTo(15, -12, 11, -34); g.fill(); });
      shade(false); g.globalAlpha = 1;
    } },
    // Звуковая волна
    voice: { n: 60, sky: ['#0d2a4a', '#2f74f5', '#7a5cff'], draw(t) {
      for (let r = 0; r < 2; r++) { const u = (t * 2 + r / 2) % 1; pen('#ffffff', 5); g.globalAlpha = 0.4 * (1 - u); g.beginPath(); g.arc(S / 2, S / 2, 70 + u * 80, 0, TAU); g.stroke(); }
      g.globalAlpha = 1; shade(true);
      for (let i = 0; i < 5; i++) { const w = 0.5 + 0.28 * Math.sin((t * 3 + i * 0.21) * TAU) + 0.22 * Math.sin((t * 5 - i * 0.33) * TAU); const h = 34 + Math.abs(w) * [70, 116, 150, 116, 70][i]; box(S / 2 - 92 + i * 41, S / 2 - h / 2, 22, h, 11, '#fff'); }
      shade(false);
    } },
    // Редактор, где строки печатаются сами
    code: { n: 80, sky: ['#0f2a24', '#1f8a55', '#2862d9'], draw(t) {
      const gone = ease(span(t, 0.93, 1)); g.globalAlpha = 1 - gone;
      shade(true); box(34, 52, 220, 184, 22, '#14161d'); shade(false);
      ['#ff6b61', '#ffc14d', '#4fd07a'].forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.arc(60 + i * 22, 78, 6.5, 0, TAU); g.fill(); });
      const lines = [[0, 60, '#c49bff', 74, '#fff'], [22, 86, '#7fe3ff', 40, '#ffd24a'], [22, 48, '#ff8fb3', 78, '#fff'], [0, 40, '#c49bff', 0, '#fff']];
      let cur = [56, 110]; let left = t / 0.86;
      lines.forEach(([dx, a, ca, b, cb], i) => { const u = span(left, i * 0.25, i * 0.25 + 0.21); if (u <= 0) return; const full = a + (b ? b + 10 : 0); const w = u * full; const y = 104 + i * 31; const wa = Math.min(a, w); if (wa > 2) box(56 + dx, y, wa, 13, 6.5, ca); if (w > a + 12) box(56 + dx + a + 10, y, w - a - 10, 13, 6.5, cb); cur = [56 + dx + w + 7, y]; });
      if (Math.floor(t * 12) % 2 === 0 || left < 0.95) box(cur[0], cur[1] - 4, 6, 21, 3, '#fff');
      g.globalAlpha = 1;
    } },
    // Лупа ходит по строкам, найденное вспыхивает
    search: { n: 72, sky: ['#0c2f4d', '#0b9bd9', '#7a5cff'], draw(t) {
      const x = S / 2 + 58 * Math.sin(t * TAU); const y = 122 + 40 * Math.sin(t * TAU * 2);
      const rows = [[52, 84, 118], [186, 84, 50], [52, 122, 66], [134, 122, 102], [52, 160, 144], [212, 160, 24], [52, 198, 92]];
      for (const [rx, ry, w] of rows) { const hot = Math.max(0, 1 - Math.hypot(rx + w / 2 - x, (ry + 9 - y) * 1.5) / 80); g.globalAlpha = 0.34 + 0.66 * hot; box(rx, ry, w, 18, 9, hot > 0.35 ? '#ffd24a' : '#fff'); }
      g.globalAlpha = 1; shade(true);
      at(x, y, 1, Math.sin(t * TAU) * 0.12, () => { pen('#fff', 15); g.beginPath(); g.moveTo(39, 39); g.lineTo(74, 74); g.stroke(); g.lineWidth = 12; g.beginPath(); g.arc(0, 0, 50, 0, TAU); g.stroke(); shade(false); g.fillStyle = '#ffffff24'; g.fill(); pen('#ffffffb0', 7); g.beginPath(); g.arc(0, 0, 34, Math.PI * 1.08, Math.PI * 1.42); g.stroke(); });
      shade(false);
    } },
    // Лист заполняется текстом и получает галочку
    doc: { n: 76, sky: ['#3d1c12', '#d2562f', '#c23a78'], draw(t) {
      const come = back(span(t, 0, 0.14)); const gone = ease(span(t, 0.92, 1));
      g.globalAlpha = 1 - gone;
      at(S / 2, S / 2 + (1 - come) * 60 - gone * 30, 0.7 + 0.3 * come, Math.sin(t * TAU) * 0.03, () => {
        shade(true); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(-62, -100); g.lineTo(34, -100); g.lineTo(78, -56); g.lineTo(78, 86); g.quadraticCurveTo(78, 100, 64, 100); g.lineTo(-62, 100); g.quadraticCurveTo(-76, 100, -76, 86); g.lineTo(-76, -86); g.quadraticCurveTo(-76, -100, -62, -100); g.fill(); shade(false);
        g.fillStyle = '#d8d4ec'; g.beginPath(); g.moveTo(34, -100); g.lineTo(34, -66); g.quadraticCurveTo(34, -56, 44, -56); g.lineTo(78, -56); g.fill();
        [[-52, 60, '#d2562f'], [-22, 104, '#b9b6c9'], [4, 104, '#b9b6c9'], [30, 74, '#b9b6c9']].forEach(([y, w, c], i) => { const u = ease(span(t, 0.16 + i * 0.12, 0.28 + i * 0.12)); if (u > 0.03) box(-52, y, w * u, 14, 7, c); });
        const ok = back(span(t, 0.68, 0.8)); if (t > 0.68) at(62, 82, Math.max(0.01, ok), 0, () => { g.fillStyle = '#34c587'; g.beginPath(); g.arc(0, 0, 32, 0, TAU); g.fill(); pen('#fff', 9); g.beginPath(); g.moveTo(-14, 1); g.lineTo(-4, 11); g.lineTo(15, -10); g.stroke(); });
      });
      g.globalAlpha = 1;
    } },
    // Курсор сам ходит по окну и нажимает
    screen: { n: 80, sky: ['#1c1440', '#5b3df0', '#0b9bd9'], draw(t) {
      shade(true); box(38, 58, 212, 164, 20, '#fff'); shade(false); box(38, 58, 212, 34, [20, 20, 0, 0], '#d9d3ff');
      ['#8d74ff', '#8d74ff', '#8d74ff'].forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.arc(60 + i * 18, 75, 5, 0, TAU); g.fill(); });
      const spots = [[98, 128], [190, 128], [144, 188], [98, 128]]; const part = t * 3; const k = Math.min(2, Math.floor(part)); const u = part - k; const go = ease(span(u, 0.35, 0.95));
      const [ax, ay] = spots[k]; const [bx, by] = spots[k + 1]; const x = ax + (bx - ax) * go; const y = ay + (by - ay) * go; const hit = span(u, 0, 0.3);
      const cards = [[60, 106, 76, 44], [152, 106, 76, 44], [84, 166, 120, 40]];
      cards.forEach(([cx, cy, w, h], i) => { const on = i === k && u < 0.5; const p = on && u < 0.12 ? 3 : 0; box(cx + p, cy + p, w - p * 2, h - p * 2, 12, on ? '#7a5cff' : '#e7e4f5'); });
      if (u < 0.3) { pen('#ff7aa8', 6); g.globalAlpha = 1 - hit; g.beginPath(); g.arc(ax, ay, 10 + hit * 38, 0, TAU); g.stroke(); g.globalAlpha = 1; }
      shade(true); at(x, y, u < 0.1 ? 2.1 : 2.4, 0, () => { g.fillStyle = '#17171f'; pen('#fff', 2.4); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, 25); g.lineTo(6.5, 19); g.lineTo(11, 29); g.lineTo(15.5, 27); g.lineTo(11.200, 17.5); g.lineTo(19.5, 17.5); g.closePath(); g.fill(); shade(false); g.stroke(); });
      shade(false);
    } },
    // Плёнка бежит, кнопка дышит
    video: { n: 60, sky: ['#3a0d1c', '#c8364a', '#7a5cff'], draw(t) {
      shade(true); box(30, 66, 228, 156, 22, '#17171f'); shade(false);
      g.save(); g.beginPath(); g.roundRect(30, 66, 228, 156, 22); g.clip();
      for (let i = -1; i < 9; i++) { const x = 30 + ((i + (t * 3) % 1) * 32); box(x + 8, 76, 17, 13, 4, '#fff'); box(x + 8, 199, 17, 13, 4, '#fff'); }
      const q = g.createLinearGradient(30, 98, 258, 190); q.addColorStop(0, '#ff7aa8'); q.addColorStop(1, '#7a5cff'); g.fillStyle = q; g.fillRect(30, 98, 228, 92); g.restore();
      at(S / 2, S / 2, 1 + 0.1 * Math.sin(t * TAU * 2), 0, () => { shade(true); g.fillStyle = '#fff'; g.beginPath(); g.arc(0, 0, 38, 0, TAU); g.fill(); shade(false); g.fillStyle = '#c8364a'; g.beginPath(); g.moveTo(-10, -17); g.lineTo(18, 0); g.lineTo(-10, 17); g.closePath(); g.fill(); });
    } },
  };

  // ---------- GIF ----------
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v / 16 - 0.47) * 9);
  // Палитра по медиане: делим самый широкий набор цветов пополам, пока не наберётся 255
  function palette(frames) {
    const seen = new Map();
    frames.forEach((f, k) => { if (k % 3) return; for (let i = 0; i < f.length; i += 28) { const c = ((f[i] >> 2) << 12) | ((f[i + 1] >> 2) << 6) | (f[i + 2] >> 2); seen.set(c, (seen.get(c) || 0) + 1); } });
    const all = [...seen].map(([c, n]) => [(c >> 12) * 4 + 2, ((c >> 6) & 63) * 4 + 2, (c & 63) * 4 + 2, Math.sqrt(n)]);
    const wide = (l) => { let best = [0, 0]; for (let a = 0; a < 3; a++) { let lo = 255; let hi = 0; for (const p of l) { if (p[a] < lo) lo = p[a]; if (p[a] > hi) hi = p[a]; } if (hi - lo > best[0]) best = [hi - lo, a]; } return best; };
    const make = (l) => { const [w, a] = wide(l); const n = l.reduce((s, p) => s + p[3], 0); return { l, a, score: l.length > 1 ? w * Math.cbrt(n) : 0 }; };
    const sets = [make(all)];
    while (sets.length < 255) { sets.sort((x, y) => y.score - x.score); if (!sets[0].score) break; const { l, a } = sets.shift(); l.sort((x, y) => x[a] - y[a]); let half = l.reduce((s, p) => s + p[3], 0) / 2; let i = 0; while (i < l.length - 2 && (half -= l[i][3]) > 0) i++; sets.push(make(l.slice(0, i + 1)), make(l.slice(i + 1))); }
    return sets.map(({ l }) => { const n = l.reduce((s, p) => s + p[3], 0); return [0, 1, 2].map((a) => Math.round(l.reduce((s, p) => s + p[a] * p[3], 0) / n)); });
  }
  function lzw(px, out) {
    const MIN = 8; const CLEAR = 256; let size = 9; let next = 258; let table = new Map(); let bits = 0; let n = 0; let block = [];
    const byte = (b) => { block.push(b); if (block.length === 255) { out.push(255, ...block); block = []; } };
    const put = (c) => { bits |= c << n; n += size; while (n >= 8) { byte(bits & 255); bits >>>= 8; n -= 8; } };
    out.push(MIN); put(CLEAR);
    let cur = px[0];
    for (let i = 1; i < px.length; i++) {
      const key = (cur << 8) | px[i]; const hit = table.get(key);
      if (hit !== undefined) { cur = hit; continue; }
      put(cur);
      if (next === 4096) { put(CLEAR); table = new Map(); next = 258; size = 9; } else { if (next === (1 << size)) size++; table.set(key, next++); }
      cur = px[i];
    }
    put(cur); put(257); if (n > 0) byte(bits & 255);
    if (block.length) out.push(block.length, ...block);
    out.push(0);
  }
  function gif(frames, delay) {
    const pal = palette(frames); const cache = new Int16Array(1 << 18).fill(-1);
    const near = (r, v, b) => { const k = ((r >> 2) << 12) | ((v >> 2) << 6) | (b >> 2); if (cache[k] >= 0) return cache[k]; let best = 0; let d = 1e9; for (let i = 0; i < pal.length; i++) { const p = pal[i]; const e = (p[0] - r) ** 2 * 2 + (p[1] - v) ** 2 * 4 + (p[2] - b) ** 2 * 3; if (e < d) { d = e; best = i; } } return (cache[k] = best); };
    const lim = (x) => (x < 0 ? 0 : x > 255 ? 255 : x | 0);
    const out = [...'GIF89a'].map((c) => c.charCodeAt(0)); const word = (v) => out.push(v & 255, v >> 8);
    word(P); word(P); out.push(0xf7, 0, 0); for (let i = 0; i < 256; i++) out.push(...(pal[i] || [0, 0, 0]));
    out.push(0x21, 0xff, 11, ...[...'NETSCAPE2.0'].map((c) => c.charCodeAt(0)), 3, 1, 0, 0, 0);
    let prev = null;
    for (const f of frames) {
      const px = new Uint8Array(P * P);
      for (let i = 0; i < px.length; i++) { const x = i % P; const y = (i / P) | 0; const d = BAYER[(y & 3) * 4 + (x & 3)]; px[i] = near(lim(f[i * 4] + d), lim(f[i * 4 + 1] + d), lim(f[i * 4 + 2] + d)); }
      const send = prev ? px.map((v, i) => (v === prev[i] ? 255 : v)) : px; // 255: точка не изменилась
      out.push(0x21, 0xf9, 4, prev ? 5 : 4); word(delay); out.push(255, 0, 0x2c); word(0); word(0); word(P); word(P); out.push(0);
      lzw(send, out); prev = px;
    }
    out.push(0x3b);
    return new Uint8Array(out);
  }
  const shot = (name, t) => { const s = SCENES[name]; g.setTransform(P / S, 0, 0, P / S, 0, 0); shade(false); sky(t, ...s.sky); s.draw(t); };
  window.names = Object.keys(SCENES);
  window.make = (name) => { const { n } = SCENES[name]; const frames = Array.from({ length: Math.round(n * 0.72) }, (_, i) => { shot(name, i / Math.round(n * 0.72)); return g.getImageData(0, 0, P, P).data; }); const b = gif(frames, 7); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };
  // Лист с кадрами, чтобы посмотреть глазами
  window.sheet = () => { const c = document.createElement('canvas'); const times = [0.08, 0.3, 0.5, 0.72, 0.88]; c.width = times.length * 200; c.height = window.names.length * 200; const q = c.getContext('2d'); window.names.forEach((name, y) => times.forEach((t, x) => { shot(name, t); q.drawImage(cv, x * 200, y * 200, 196, 196); })); return c.toDataURL('image/jpeg', 0.85).split(',')[1]; };
}

app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { backgroundThrottling: false } });
  await win.loadURL('data:text/html,<body></body>');
  const js = (c) => win.webContents.executeJavaScript(c);
  await js(`(${studio})(); 1`);
  const only = process.argv.at(-1);
  if (only === 'sheet') fs.writeFileSync(path.join(import.meta.dirname, 'out', 'sheet.jpg'), Buffer.from(await js('window.sheet()'), 'base64'));
  else {
    fs.mkdirSync(OUT, { recursive: true });
    for (const name of await js('window.names')) if (only.endsWith('.mjs') || only === name) { const b = Buffer.from(await js(`window.make('${name}')`), 'base64'); fs.writeFileSync(path.join(OUT, `${name}.gif`), b); console.log(name, `${Math.round(b.length / 1024)} КБ`); }
  }
  app.exit(0);
}).catch((e) => { console.log(e); app.exit(1); });
