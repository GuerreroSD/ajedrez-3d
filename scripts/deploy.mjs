// Compila y publica dist/ en la rama gh-pages, que sirve GitHub Pages.
import { execFileSync, execSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const dist = join(root, 'dist');
const git = (args, options = {}) =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8', ...options }).trim();

// La GPL pide ofrecer el código de lo que se publica: debe estar ya en GitHub.
git(['fetch', 'origin']);
const source = git(['rev-parse', 'HEAD']);
if (git(['status', '--porcelain']) || source !== git(['rev-parse', 'origin/main'])) {
  console.error('Antes de publicar, confirma los cambios y súbelos a origin/main.');
  process.exit(1);
}

execSync('npm run build', { cwd: root, stdio: 'inherit' });
writeFileSync(join(dist, '.nojekyll'), '');

// Un índice temporal evita tocar la rama y los archivos de trabajo.
const temp = mkdtempSync(join(tmpdir(), 'ajedrez-'));
try {
  const env = { ...process.env, GIT_INDEX_FILE: join(temp, 'index') };
  git(['--work-tree', dist, 'add', '--all', '--force', '.'], { cwd: dist, env });
  const tree = git(['write-tree'], { env });
  const previous = git(['ls-remote', 'origin', 'refs/heads/gh-pages']).split(/\s/)[0];
  const parent = previous ? ['-p', git(['rev-parse', 'origin/gh-pages'])] : [];
  const commit = git(['commit-tree', tree, ...parent, '-m', `Publica ${source.slice(0, 7)}`]);
  git(['push', 'origin', `${commit}:refs/heads/gh-pages`]);
  console.log('Publicado en la rama gh-pages.');
} finally {
  rmSync(temp, { recursive: true, force: true });
}
