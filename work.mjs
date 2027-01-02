// Работа с файлами и командами внутри одной папки, управление экраном
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tr } from './lang.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SKIP = /^(node_modules|\.git|\.venv|venv|__pycache__|dist|build|\.next|target)$/;
export const fail = (m, http = 400) => Object.assign(new Error(m), { http });
export const cut = (s, n) => (s.length > n ? `${s.slice(0, n)}\n… (${s.length} characters in total)` : s);

// Эти команды спрашиваем всегда, даже если разрешено всё
export const DANGER = /\b(format|diskpart|bcdedit|vssadmin|cipher|reg(\.exe)?\s+(delete|add)|shutdown|Stop-Computer|Restart-Computer|Clear-Disk|Remove-Partition|Set-ExecutionPolicy|takeown|icacls|schtasks|New-Service|sc(\.exe)?\s+(create|delete)|net(\.exe)?\s+user|Set-MpPreference|Invoke-Expression|iex|DownloadString|EncodedCommand|enc)\b|Remove-Item|\b(rm|del|erase|rmdir|rd|ri)\b|git\s+(push|reset\s+--hard|clean)|(npm|pnpm|yarn)\s+publish|\b(curl|wget|iwr|Invoke-WebRequest|Invoke-RestMethod|irm|scp|ssh|ftp)\b/i;

// ---------- границы папки ----------
export function checkFolder(folder) {
  const full = path.resolve(String(folder || ''));
  if (!folder || !fs.existsSync(full) || !fs.statSync(full).isDirectory()) throw fail(tr('Выберите существующую папку'));
  const real = fs.realpathSync(full);
  const low = real.toLowerCase();
  const closed = [process.env.SystemRoot, process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.ProgramData, process.env.APPDATA, process.env.LOCALAPPDATA].filter(Boolean).map((x) => x.toLowerCase());
  if (path.parse(real).root === real || low === (process.env.USERPROFILE || '').toLowerCase() || closed.some((c) => low === c || low.startsWith(c + path.sep))) throw fail(tr('Это системная или слишком большая папка. Выберите отдельную папку'));
  return real;
}
export function inside(folder, p) {
  const full = path.resolve(folder, String(p || '.'));
  let exists = full;
  while (!fs.existsSync(exists)) exists = path.dirname(exists);
  const real = path.join(fs.realpathSync(exists), path.relative(exists, full));
  const rel = path.relative(folder, real);
  if (rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('This path is outside the working folder. Only the working folder is allowed.');
  return real;
}
export function walk(root, dir, depth, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => b.isDirectory() - a.isDirectory() || a.name.localeCompare(b.name))) {
    if (out.length >= 400) return;
    const full = path.join(dir, e.name);
    out.push(path.relative(root, full).replaceAll('\\', '/') + (e.isDirectory() ? '/' : ''));
    if (e.isDirectory() && depth > 1 && !SKIP.test(e.name)) walk(root, full, depth - 1, out);
  }
}
export function readText(file) {
  if (fs.statSync(file).size > 2_000_000) throw new Error('File is too large');
  const b = fs.readFileSync(file);
  if (b.subarray(0, 4000).includes(0)) throw new Error('This is a binary file');
  return b.toString('utf8');
}
export function searchFiles(folder, text) {
  const files = []; walk(folder, folder, 12, files);
  const q = text.toLowerCase(); const hits = [];
  for (const f of files) {
    if (f.endsWith('/') || hits.length >= 60) continue;
    try { readText(path.join(folder, f)).split('\n').forEach((l, i) => { if (hits.length < 60 && l.toLowerCase().includes(q)) hits.push(`${f}:${i + 1}: ${l.trim().slice(0, 200)}`); }); } catch { /* не текст */ }
  }
  return hits;
}
export function replaceOnce(raw, old, next) {
  const crlf = raw.includes('\r\n');
  const text = raw.replaceAll('\r\n', '\n');
  const from = String(old).replaceAll('\r\n', '\n');
  const count = from ? text.split(from).length - 1 : 0;
  if (count !== 1) throw new Error(count ? `The fragment occurs ${count} times. Include more surrounding text.` : 'The fragment was not found. Read the file again.');
  const out = text.replace(from, () => String(next).replaceAll('\r\n', '\n'));
  return crlf ? out.replaceAll('\n', '\r\n') : out;
}

// ---------- команды ----------
export function startCommand(folder, command, onOutput = () => {}) {
  const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `[Console]::OutputEncoding=[Text.Encoding]::UTF8; $ProgressPreference='SilentlyContinue'; ${command}`], { cwd: folder, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  const job = { command, output: '', code: null, why: '', started: Date.now() };
  const add = (d) => { job.output = (job.output + d).slice(-200_000); onOutput(job.output); };
  child.stdout.setEncoding('utf8').on('data', add);
  child.stderr.setEncoding('utf8').on('data', add);
  job.kill = (why) => { if (job.code === null) { job.why = why; execFile('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true }, () => {}); } };
  job.done = new Promise((ok) => { const end = (c) => { if (job.code === null) { job.code = c ?? -1; ok(job); } }; child.on('close', end); child.on('error', () => end(-1)); });
  return job;
}
export const report = (j) => { const o = j.output; return `${j.code === null ? 'Still running' : `Exit code: ${j.code}`}${j.why ? `. ${j.why}` : ''}\n${(o.length > 7000 ? `${o.slice(0, 2500)}\n…\n${o.slice(-4500)}` : o) || '(no output)'}`; };

// ---------- экран ----------
export class Screen {
  constructor() {
    this.waiting = [];
    this.child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(HERE, 'computer.ps1')], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    let buf = '';
    this.child.stdout.setEncoding('utf8').on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); this.waiting.shift()?.ok(line); }
    });
    const dead = () => { this.closed = true; for (const w of this.waiting.splice(0)) w.no(new Error(tr('Управление компьютером отключилось'))); };
    this.child.on('exit', dead);
    this.child.on('error', dead);
    this.child.stdin.on('error', () => {});
  }
  async send(cmd) {
    if (this.closed) throw new Error(tr('Управление компьютером отключилось'));
    const line = await new Promise((ok, no) => {
      const t = setTimeout(() => { this.close(); no(new Error(tr('Компьютер не ответил за 40 секунд'))); }, 40_000);
      this.waiting.push({ ok: (v) => { clearTimeout(t); ok(v); }, no: (e) => { clearTimeout(t); no(e); } });
      this.child.stdin.write(`${JSON.stringify(cmd)}\n`);
    });
    const r = JSON.parse(line);
    if (!r.ok) throw new Error(r.error);
    return r;
  }
  close() { this.child.kill(); }
}

// Как человек называет программу, так она в меню «Пуск» называется не всегда
const ALIASES = [['notepad', 'блокнот'], ['paint', 'mspaint', 'пейнт', 'паинт', 'краски'], ['calculator', 'calc', 'калькулятор'], ['explorer', 'file explorer', 'проводник', 'windows explorer'], ['settings', 'параметры', 'настройки', 'ms-settings'], ['google chrome', 'chrome', 'хром', 'гугл хром'], ['microsoft edge', 'edge', 'msedge', 'эдж'],
  ['visual studio code', 'vs code', 'vscode', 'code'], ['telegram', 'телеграм', 'telegram desktop'], ['discord', 'дискорд'], ['spotify', 'спотифай'], ['steam', 'стим'], ['word', 'ворд', 'winword'], ['excel', 'эксель'], ['powerpoint', 'powerpnt'], ['snipping tool', 'ножницы'], ['task manager', 'диспетчер задач', 'taskmgr'], ['microsoft store', 'магазин'], ['firefox', 'файрфокс'], ['yandex', 'яндекс', 'яндекс браузер', 'browser']];
const flat = (s) => s.toLowerCase().replace(/\.(exe|lnk)$/, '').replace(/ё/g, 'е').replace(/[^\p{L}\p{N}+#.]+/gu, ' ').trim();
export function findApp(apps, wanted) {
  const q = flat(wanted);
  const names = [q, ...(ALIASES.find((g) => g.some((x) => flat(x) === q)) || []).map(flat)];
  let best = null;
  for (const a of apps) {
    const n = flat(a.name);
    for (const w of names) {
      const s = n === w ? 100 : n.startsWith(`${w} `) || n.endsWith(` ${w}`) ? 70 : w.length > 3 && n.includes(w) ? 45 : 0;
      if (s && (!best || s - n.length / 100 > best.s)) best = { s: s - n.length / 100, app: a };
    }
  }
  if (best) return { app: best.app };
  const parts = names.flatMap((w) => w.split(' ')).filter((w) => w.length > 2);
  return { near: apps.filter((a) => parts.some((w) => flat(a.name).includes(w.slice(0, 4)))).slice(0, 8).map((a) => a.name) };
}
export const isTerminal = (id, name) => /powershell|cmd\.exe|windowsterminal|\bwt\b|wscript|cscript|mshta|regedit|bash/i.test(`${id} ${name}`) || /^(cmd|терминал|terminal|командная строка|редактор реестра|registry editor)$/i.test(name.trim());
