// Área NUTRICIÓN · «Otras cosas» de la lista de la compra (docs/nutricion.md, C-NUT-COMPRA-4): lo que la persona
// apunta a mano además de lo que sale del menú (papel de cocina, detergente, un ingrediente de más…).
//
// S.nutricion.compraExtra? = [{ id, t, hecho? }]
//   id: corto ([a-z0-9], hasta 12), único en la lista.
//   t: el texto tal cual lo escribió (sin caracteres de control ni espacios de más), hasta 80 caracteres.
//   hecho?: 'YYYY-Www', la semana del menú en que se tachó. Tachado solo cuenta en esa semana: al cambiar la semana
//           del menú, lo tachado se borra y lo que no se tachó sigue apuntado.
// Como mucho 60 cosas. Sin repetidas (sin distinguir mayúsculas ni espacios). Solo en este móvil: no va en el
// documento de Entrenar juntos.
// Este módulo no carga el recetario: el normalizador (forma.js) lo usa en el arranque.

export const LARGO_APUNTE = 80;
export const MAX_APUNTES = 60;
const SEMANA = /^\d{4}-W\d{2}$/;
const ID = /^[a-z0-9]{1,12}$/;
const esObjeto = x => !!x && typeof x === 'object' && !Array.isArray(x);

// eslint-disable-next-line no-control-regex
export const limpiarApunte = v => (typeof v === 'string' ? v.replace(/[\u0000-\u001F\u007F\u200B-\u200F\u2028-\u202E\u2060-\u2064\uFEFF]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, LARGO_APUNTE).trim() : '');

// Lista guardada normalizada ([] si no hay nada que valga). Con `semana` (la del menú guardado), lo tachado otra
// semana ya se compró y se borra; sin menú, todo lo tachado.
export function normalizarApuntes(v, semana = null) {
  if (!Array.isArray(v)) return [];
  const ids = new Set(), claves = new Set(), out = [];
  for (const x of v.slice(0, MAX_APUNTES * 2)) {
    if (out.length >= MAX_APUNTES) break;
    if (!esObjeto(x) || typeof x.id !== 'string' || !ID.test(x.id) || ids.has(x.id)) continue;
    const t = limpiarApunte(x.t), k = t.toLocaleLowerCase('es');
    const hecho = typeof x.hecho === 'string' && SEMANA.test(x.hecho) ? x.hecho : null; // otra cosa: sin tachar
    if (!t || (hecho && hecho !== semana) || claves.has(k)) continue;
    ids.add(x.id); claves.add(k);
    out.push(hecho ? { id: x.id, t, hecho } : { id: x.id, t });
  }
  return out;
}

// Lo que sigue apuntado para la semana `semana`: lo no tachado y lo tachado esa semana (con `on`).
export function apuntesDe(n, semana) {
  const l = n && Array.isArray(n.compraExtra) ? n.compraExtra : [];
  return l.filter(x => !x.hecho || x.hecho === semana).map(x => ({ id: x.id, t: x.t, on: x.hecho === semana }));
}

// Deja guardado solo lo que vale para `semana` (quita lo tachado otras semanas); sin nada, quita el campo.
function guardar(n, semana, l) {
  const v = l.filter(x => !x.hecho || x.hecho === semana);
  if (v.length) n.compraExtra = v; else delete n.compraExtra;
}
const vigentes = (n, semana) => (Array.isArray(n.compraExtra) ? n.compraExtra : []).filter(x => !x.hecho || x.hecho === semana).map(x => ({ ...x }));

function nuevoId(usados) {
  for (let i = 0; i < 50; i++) {
    const id = Math.random().toString(36).slice(2, 8);
    if (ID.test(id) && !usados.has(id)) return id;
  }
  let i = usados.size; while (usados.has('a' + i)) i++;
  return 'a' + i;
}

// Apunta `texto`. Devuelve { r: 'ok' | 'vacio' | 'repetido' | 'otraVez' | 'lleno', t? }: 'otraVez' si ya estaba
// tachado (vuelve a la lista sin tachar), 'repetido' si ya estaba sin tachar.
export function apuntar(n, texto, semana) {
  const t = limpiarApunte(texto);
  if (!t) return { r: 'vacio' };
  const l = vigentes(n, semana), k = t.toLocaleLowerCase('es');
  const ya = l.find(x => x.t.toLocaleLowerCase('es') === k);
  if (ya) {
    if (!ya.hecho) return { r: 'repetido', t: ya.t };
    delete ya.hecho; guardar(n, semana, l);
    return { r: 'otraVez', t: ya.t };
  }
  if (l.length >= MAX_APUNTES) return { r: 'lleno' };
  l.push({ id: nuevoId(new Set(l.map(x => x.id))), t });
  guardar(n, semana, l);
  return { r: 'ok', t };
}
export function tacharApunte(n, id, on, semana) {
  const l = vigentes(n, semana), x = l.find(y => y.id === id);
  if (!x) return false;
  if (on) x.hecho = semana; else delete x.hecho;
  guardar(n, semana, l);
  return true;
}
export function quitarApunte(n, id, semana) {
  const l = vigentes(n, semana), x = l.find(y => y.id === id);
  guardar(n, semana, l.filter(y => y.id !== id));
  return x ? x.t : null;
}
// «Deshacer» tras quitar: vuelve a poner `x` ({ id, t, hecho? }, lo que se quitó) en el sitio `i` que tenía entre lo
// vigente, con su id y su tachado. Lo tachado otra semana ya se compró (al cambiar la semana se habría borrado): no
// vuelve ({ r: 'vacio', caducado: true }). Devuelve { r: 'ok', id, i } | { r: 'ya', id } (ese id sigue en la lista) |
// { r: 'repetido', id, t } (mientras tanto se apuntó lo mismo: no se duplica) | { r: 'lleno' } | { r: 'vacio' }. Pasa por las mismas reglas que el
// normalizador: texto limpio, id corto y único, el tope de MAX_APUNTES.
export function restaurarApunte(n, x, i, semana) {
  const t = limpiarApunte(x && x.t);
  if (!t) return { r: 'vacio' };
  if (x.hecho && x.hecho !== semana) return { r: 'vacio', caducado: true };
  const l = vigentes(n, semana), k = t.toLocaleLowerCase('es');
  if (l.some(y => y.id === x.id)) return { r: 'ya', id: x.id };
  const ya = l.find(y => y.t.toLocaleLowerCase('es') === k);
  if (ya) return { r: 'repetido', id: ya.id, t: ya.t };
  if (l.length >= MAX_APUNTES) return { r: 'lleno' };
  const id = typeof x.id === 'string' && ID.test(x.id) ? x.id : nuevoId(new Set(l.map(y => y.id)));
  const sitio = Number.isInteger(i) && i >= 0 ? Math.min(i, l.length) : l.length;
  l.splice(sitio, 0, x.hecho ? { id, t, hecho: semana } : { id, t });
  guardar(n, semana, l);
  return { r: 'ok', id, i: sitio };
}
// «Desmarcar todo»: lo apuntado se queda, sin tachar.
export function desmarcarApuntes(n, semana) {
  const l = vigentes(n, semana);
  l.forEach(x => { delete x.hecho; });
  guardar(n, semana, l);
}
