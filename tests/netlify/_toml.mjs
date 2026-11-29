// Lector mínimo de TOML para las pruebas de netlify.toml (sin dependencias): tablas [a.b], listas de tablas [[a]]
// (y sus subtablas [a.b], que van al último elemento), claves simples o entre comillas, textos con comillas dobles
// o simples, números y booleanos. Lo que no entiende, lanza: así una sintaxis nueva en netlify.toml no pasa sin ver.
export function leerToml(texto) {
  const raiz = {};
  let actual = raiz;
  const valor = v => {
    if (/^"(?:[^"\\]|\\.)*"$/.test(v)) return JSON.parse(v);
    if (/^'[^']*'$/.test(v)) return v.slice(1, -1);
    if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
    if (v === 'true' || v === 'false') return v === 'true';
    throw new Error('valor TOML no admitido: ' + v);
  };
  const bajar = (partes, crearLista) => {
    let o = raiz;
    partes.forEach((p, i) => {
      const ultimo = i === partes.length - 1;
      if (ultimo && crearLista) { (o[p] ||= []).push({}); o = o[p].at(-1); return; }
      if (Array.isArray(o[p])) { o = o[p].at(-1); return; }
      o = (o[p] ||= {});
    });
    return o;
  };
  for (const crudo of texto.split('\n')) {
    const l = crudo.replace(/^\s+|\s+$/g, '');
    if (!l || l.startsWith('#')) continue;
    let m;
    if ((m = /^\[\[([\w.-]+)\]\]$/.exec(l))) { actual = bajar(m[1].split('.'), true); continue; }
    if ((m = /^\[([\w.-]+)\]$/.exec(l))) { actual = bajar(m[1].split('.'), false); continue; }
    if ((m = /^("[^"]+"|[\w-]+)\s*=\s*(.+)$/.exec(l))) {
      const t = /^("(?:[^"\\]|\\.)*"|'[^']*')\s*(#.*)?$/.exec(m[2]);
      actual[m[1].replace(/^"|"$/g, '')] = valor(t ? t[1] : m[2].replace(/\s*#.*$/, ''));
      continue;
    }
    throw new Error('línea TOML no admitida: ' + l);
  }
  return raiz;
}
