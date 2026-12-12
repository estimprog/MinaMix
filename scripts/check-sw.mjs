// Comprueba que el service worker esté sincronizado con el proyecto:
// CACHE_NAME debe coincidir con la versión de package.json y ASSETS debe
// listar exactamente los archivos de ejecución (HTML, CSS, JS e iconos).
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const problems = [];

const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const sw = await readFile(path.join(root, 'sw.js'), 'utf8');

const cacheMatch = sw.match(/const CACHE_NAME = '([^']+)'/);
const expectedCache = `minamix-v${pkg.version}`;
if (!cacheMatch) {
  problems.push('No se encontró CACHE_NAME en sw.js.');
} else if (cacheMatch[1] !== expectedCache) {
  problems.push(
    `CACHE_NAME es "${cacheMatch[1]}" pero debería ser "${expectedCache}" (versión ${pkg.version}).`,
  );
}

const assetsBlock = sw.match(/const ASSETS = \[([\s\S]*?)\];/);
if (!assetsBlock) {
  problems.push('No se encontró la lista ASSETS en sw.js.');
} else {
  const listed = new Set(
    [...assetsBlock[1].matchAll(/'([^']+)'/g)].map((m) => (m[1] === './' ? '' : m[1].replace(/^\.\//, ''))),
  );

  const expected = new Set([
    '',
    'index.html',
    'manifest.json',
    'icon.svg',
    'icon-192.png',
    'icon-512.png',
    'apple-touch-icon.png',
  ]);

  async function walk(dir) {
    for (const entry of await readdir(path.join(root, dir), { withFileTypes: true })) {
      const rel = `${dir}/${entry.name}`;
      if (entry.isDirectory()) await walk(rel);
      else if (/\.(js|css)$/.test(rel)) expected.add(rel);
    }
  }
  await walk('css');
  await walk('js');

  for (const file of expected) {
    if (!listed.has(file)) problems.push(`Falta en ASSETS: ./${file || ''}`);
  }
  for (const file of listed) {
    if (!expected.has(file)) problems.push(`Sobra en ASSETS: ./${file}`);
  }

  for (const file of listed) {
    const target = file === '' ? path.join(root, 'index.html') : path.join(root, file);
    try {
      const info = await stat(target);
      if (!info.isFile()) problems.push(`ASSETS apunta a algo que no es un archivo: ./${file}`);
    } catch {
      problems.push(`ASSETS apunta a un archivo inexistente: ./${file}`);
    }
  }
}

if (problems.length) {
  console.error('Service worker desincronizado:');
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}

console.log(`OK · ${expectedCache} con la lista de activos sincronizada.`);
