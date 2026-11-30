// Build de Netlify (netlify.toml, [build] command): copia a _publicar/ solo lo que sirve el sitio, lo mismo que
// sirve hoy Vercel: los archivos de APP de sw.js, el propio sw.js y la licencia de la letra. Así no se publican
// api/, netlify/, tests/, docs/, scripts/, package.json, netlify.toml ni nada más del repo (Netlify sirve todo lo
// que hay en la carpeta publicada). No transforma nada: los archivos salen tal cual, con las huellas de sw.js.
// Uso: node scripts/netlify-publicar.mjs [carpeta]   (por defecto _publicar)
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function archivosPublicos(raiz = RAIZ) {
  const sw = fs.readFileSync(path.join(raiz, 'sw.js'), 'utf8');
  const APP = [...vm.runInNewContext(sw.match(/const APP = (\[[\s\S]*?\]);/)[1])].map(x => x.replace(/^\.\//, ''));
  const licencias = fs.readdirSync(path.join(raiz, 'fonts')).filter(f => /^OFL-[\w-]+\.txt$/.test(f)).map(f => 'fonts/' + f);
  return [...new Set([...APP.filter(Boolean), 'sw.js', ...licencias])].sort();
}

export function publicar(destino, raiz = RAIZ) {
  fs.rmSync(destino, { recursive: true, force: true });
  const lista = archivosPublicos(raiz);
  for (const f of lista) {
    const origen = path.join(raiz, f);
    if (!fs.existsSync(origen)) throw new Error('falta ' + f + ' (está en APP de sw.js)');
    fs.mkdirSync(path.dirname(path.join(destino, f)), { recursive: true });
    fs.copyFileSync(origen, path.join(destino, f));
  }
  return lista;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const destino = path.resolve(RAIZ, process.argv[2] || '_publicar');
  const lista = publicar(destino);
  console.log(`netlify-publicar: ${lista.length} archivos en ${path.relative(RAIZ, destino) || '.'}`);
}
