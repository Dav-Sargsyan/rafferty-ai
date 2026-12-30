// Сборка: node build.mjs [app|setup]. В приложение попадает только список ниже: ни ключей, ни чатов, ни моделей.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { packager } from '@electron/packager';

const HERE = import.meta.dirname;
const ROOT = path.dirname(HERE);
const VERSION = JSON.parse(fs.readFileSync(path.join(HERE, 'package.json'), 'utf8')).version;
const what = process.argv[2] || 'all';
const run = (exe, args) => { const r = spawnSync(exe, args, { cwd: HERE, stdio: 'inherit' }); if (r.status !== 0) throw new Error(`${path.basename(exe)}: код ${r.status}`); };

if (what !== 'setup') {
  const src = path.join(HERE, 'out', 'src');
  fs.mkdirSync(src, { recursive: true });
  for (const f of ['server.mjs', 'providers.mjs', 'offline.mjs', 'packs.mjs', 'images.mjs', 'ranking.mjs', 'agent.mjs', 'computer.ps1']) fs.copyFileSync(path.join(ROOT, f), path.join(src, f));
  for (const f of ['main.mjs', 'updater.mjs', 'preload.cjs', 'overlay.html', 'overlay.js']) fs.copyFileSync(path.join(HERE, f), path.join(src, f));
  fs.copyFileSync(path.join(HERE, 'art', 'icon.ico'), path.join(src, 'icon.ico'));
  fs.cpSync(path.join(ROOT, 'public'), path.join(src, 'public'), { recursive: true });
  fs.writeFileSync(path.join(src, 'package.json'), JSON.stringify({ name: 'rafferty-ai', productName: 'Rafferty AI', version: VERSION, main: 'main.mjs', type: 'module' }));
  await packager({
    dir: src, out: path.join(HERE, 'out'), name: 'Rafferty AI', platform: 'win32', arch: 'x64', electronVersion: '45.8.3', overwrite: true, asar: false, prune: false, icon: path.join(HERE, 'art', 'icon.ico'),
    appVersion: VERSION, win32metadata: { CompanyName: 'Rafferty AI', FileDescription: 'Rafferty AI', ProductName: 'Rafferty AI', InternalName: 'Rafferty AI' },
  });
  const locales = path.join(HERE, 'out', 'Rafferty AI-win32-x64', 'locales');
  for (const f of fs.readdirSync(locales)) if (!/^(ru|en-US)\.pak$/.test(f)) fs.rmSync(path.join(locales, f));
}
if (what !== 'app' && !fs.existsSync(path.join(HERE, 'tools', 'inno', 'ISCC.exe'))) throw new Error('Нужен Inno Setup 7 в папке desktop/tools/inno, см. README');
if (what !== 'app') run(path.join(HERE, 'tools', 'inno', 'ISCC.exe'), ['/Qp', `/DVersion=${VERSION}`, 'installer.iss']);
console.log('готово');
