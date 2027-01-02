// Новый выпуск: node release.mjs 1.0.2 "Что нового" "What's new"
// Проверяет код, собирает установщик и выкладывает на GitHub. Программы у пользователей обновятся сами.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { newer, REPO, ASSET } from './updater.mjs';

const HERE = import.meta.dirname;
const ROOT = path.dirname(HERE);
const [version, ru, en] = process.argv.slice(2);
const pkgFile = path.join(HERE, 'package.json');
const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8'));
const stop = (m) => { console.error(m); process.exit(1); };
const run = (exe, args, cwd = ROOT) => { const r = spawnSync(exe, args, { cwd, stdio: 'inherit' }); if (r.status !== 0) stop(`Остановлено: ${exe} ${args[0]} завершился с ошибкой`); };
const out = (exe, args) => spawnSync(exe, args, { cwd: ROOT, encoding: 'utf8' }).stdout.trim();

if (!version || !ru || !en) stop('Укажите версию и описание на двух языках: node release.mjs 1.0.2 "Что нового" "New things"');
if (version !== pkg.version && !newer(version, pkg.version)) stop(`Версия должна быть новее ${pkg.version}`);
if (out('git', ['status', '--porcelain'])) stop('Сначала сохраните изменения: git add и git commit');
if (out('git', ['tag', '-l', `v${version}`])) stop(`Выпуск v${version} уже есть`);

run('node', ['--test', '--test-timeout=20000', 'test.mjs', 'chats.test.mjs', 'extra.test.mjs', 'route.test.mjs', 'lang.test.mjs', 'team.test.mjs', 'desktop/updater.test.mjs']);
if (version !== pkg.version) {
  fs.writeFileSync(pkgFile, `${JSON.stringify({ ...pkg, version }, null, 2)}\n`);
  run('git', ['commit', '-am', `Версия ${version}`]);
}
run('node', ['build.mjs'], HERE);
run('git', ['push', 'origin', 'main']);
run('gh', ['release', 'create', `v${version}`, path.join(HERE, 'out', ASSET), '--repo', REPO, '--target', out('git', ['rev-parse', 'HEAD']), '--title', `Rafferty AI ${version}`, '--notes', `${ru}\n\nEnglish: ${en}`]);
