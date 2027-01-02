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
  fs.rmSync(src, { recursive: true, force: true }); // старые файлы не должны попасть в новую версию
  fs.mkdirSync(src, { recursive: true });
  for (const f of ['server.mjs', 'providers.mjs', 'offline.mjs', 'packs.mjs', 'images.mjs', 'ranking.mjs', 'chats.mjs', 'work.mjs', 'web.mjs', 'usage.mjs', 'docs.mjs', 'office.mjs', 'schedule.mjs', 'video.mjs', 'phone.mjs', 'net.mjs', 'judge.mjs', 'lang.mjs', 'en.json', 'team.mjs', 'computer.ps1']) fs.copyFileSync(path.join(ROOT, f), path.join(src, f));
  for (const f of ['main.mjs', 'updater.mjs', 'browser.mjs', 'discord.mjs', 'preload.cjs', 'overlay.html', 'overlay.js']) fs.copyFileSync(path.join(HERE, f), path.join(src, f));
  fs.copyFileSync(path.join(HERE, 'art', 'icon.ico'), path.join(src, 'icon.ico'));
  fs.cpSync(path.join(ROOT, 'vendor'), path.join(src, 'vendor'), { recursive: true });
  fs.cpSync(path.join(ROOT, 'public'), path.join(src, 'public'), { recursive: true });
  fs.writeFileSync(path.join(src, 'package.json'), JSON.stringify({ name: 'rafferty-ai', productName: 'Rafferty AI', version: VERSION, main: 'main.mjs', type: 'module' }));
  await packager({
    dir: src, out: path.join(HERE, 'out'), name: 'Rafferty AI', platform: 'win32', arch: 'x64', electronVersion: '45.8.3', overwrite: true, asar: false, prune: false, icon: path.join(HERE, 'art', 'icon.ico'),
    appVersion: VERSION, win32metadata: { CompanyName: 'Rafferty AI', FileDescription: 'Rafferty AI', ProductName: 'Rafferty AI', InternalName: 'Rafferty AI' },
  });
  const locales = path.join(HERE, 'out', 'Rafferty AI-win32-x64', 'locales');
  for (const f of fs.readdirSync(locales)) if (!/^(ru|en-US)\.pak$/.test(f)) fs.rmSync(path.join(locales, f));
}

// Окно установки и удаления. Компилятор C# есть в каждой Windows, отдельно ставить ничего не нужно
function compile(to, payload) {
  const net = path.join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319');
  const info = path.join(HERE, 'out', 'version.cs');
  fs.writeFileSync(info, `[assembly: System.Reflection.AssemblyVersion("${VERSION}.0")]\n[assembly: System.Reflection.AssemblyFileVersion("${VERSION}.0")]\n`);
  run(path.join(net, 'csc.exe'), ['/nologo', '/target:winexe', '/platform:anycpu', '/optimize+', '/codepage:65001', `/out:${to}`, `/win32icon:${path.join(HERE, 'art', 'icon.ico')}`, `/win32manifest:${path.join(HERE, 'setup', 'app.manifest')}`,
    `/resource:${path.join(HERE, 'setup', 'window.xaml')},window`, ...(payload ? [`/resource:${payload},engine`] : []),
    ...['PresentationFramework', 'PresentationCore', 'WindowsBase'].map((x) => `/reference:${path.join(net, 'WPF', `${x}.dll`)}`), '/reference:System.Xaml.dll', '/reference:System.dll', '/reference:System.Core.dll', path.join(HERE, 'setup', 'Setup.cs'), info]);
}
if (what !== 'app') {
  const iscc = path.join(HERE, 'tools', 'inno', 'ISCC.exe');
  if (!fs.existsSync(iscc)) throw new Error('Нужен Inno Setup 7 в папке desktop/tools/inno, см. README');
  compile(path.join(HERE, 'out', 'Rafferty AI-win32-x64', 'Uninstall Rafferty AI.exe'));
  run(iscc, ['/Qp', `/DVersion=${VERSION}`, 'installer.iss']);
  compile(path.join(HERE, 'out', 'Rafferty-AI-Setup.exe'), path.join(HERE, 'out', 'engine.exe'));
}
console.log('готово');
