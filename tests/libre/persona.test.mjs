// Versión libre (docs/criterio.md § 20): la persona (nombre y color), la paleta con contraste AA, el normalizador
// en los dos modos (las copias de un modo no entran en el otro) y que el modo completo no cambia: Víctor y Virginia
// siguen igual, sin `persona` en pipos4. La lógica del entrenador en modo libre nunca usa la IA ni deja nota de fallo.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { modulo, ruta, estadoBase, viejoDemo } from '../ayuda/comun.mjs';
import * as nodo from '../ayuda/node.mjs';
import { est, ent, cargarCon, ponerRed } from '../ayuda/node.mjs';
const almacenDatos = () => nodo.almacen.datos;

const modo = await import(modulo('js/modo.js'));
const P = await import(modulo('js/nucleo/persona.js'));
const { normalizarEstado } = await import(modulo('js/nucleo/normalizar.js'));
const { motivoIA } = await import(modulo('js/areas/entrenador/checkin.js'));
const api = await import(modulo('js/nucleo/api.js'));
const copia = await import(modulo('js/nucleo/copia.js'));

afterEach(() => { modo.usarModo('completo'); ponerRed(false); });
const libre = (extra = {}) => estadoBase({ dueño: 'libre', persona: { nombre: 'Ana', color: 'agua' }, ...extra });

test('el repositorio está en modo completo (el libre solo lo escribe el build)', () => {
  assert.equal(modo.modoApp(), 'completo');
  assert.equal(modo.esLibre(), false);
  const txt = fs.readFileSync(ruta('js/modo.js'), 'utf8');
  assert.equal(txt.split("let modo = 'completo';").length, 2, 'una sola línea con el modo');
});

test('nombre: sin caracteres de control ni espacios de más, hasta 30; color de la paleta o lima', () => {
  assert.equal(P.limpiarNombre('  Ana\u0000  María‮ \n'), 'Ana María');
  assert.equal(P.limpiarNombre('x'.repeat(50)).length, P.LARGO_NOMBRE);
  assert.deepEqual(P.normalizarPersona({ nombre: ' Luis ', color: 'melocoton', otra: 1 }), { nombre: 'Luis', color: 'melocoton' });
  assert.deepEqual(P.normalizarPersona({ nombre: 'Luis', color: 'url(x)' }), { nombre: 'Luis', color: 'lima' });
  assert.equal(P.normalizarPersona({ nombre: ' ​ ' }), null);
  assert.equal(P.normalizarPersona('Ana'), null);
  assert.ok(P.mismoNombre(' ana ', 'Ana'));
  assert.ok(!P.mismoNombre('Ana', 'Luis'));
});

test('paleta: cada color con sus tokens y contraste AA sobre todas las superficies y con el texto oscuro encima', () => {
  const css = fs.readFileSync(ruta('css/tokens.css'), 'utf8');
  const hex = n => { const m = css.match(new RegExp(`--${n}:\\s*(#[0-9A-Fa-f]{6})`)); assert.ok(m, n); return m[1]; };
  const lum = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const contraste = (x, y) => { const [m, n] = [lum(x), lum(y)].sort((p, q) => q - p); return (m + 0.05) / (n + 0.05); };
  const superficies = ['p-noche-950', 'p-noche-900', 'p-noche-850', 'p-noche-800'].map(hex);
  for (const c of Object.keys(P.COLORES)) {
    for (const s of superficies) assert.ok(contraste(hex(`p-${c}-300`), s) >= 4.5, `${c} sobre ${s}`);
    assert.ok(contraste(hex(`p-${c}-300`), hex('p-noche-950')) >= 4.5, `texto sobre ${c}`);
    assert.ok(contraste(hex(`p-${c}-400`), hex('p-noche-950')) >= 4.5, `texto sobre ${c} pulsado`);
    hex(`p-${c}-tinte`);
    assert.match(css, new RegExp(`\\[data-color="${c}"\\] \\{ --acento: var\\(--p-${c}-300\\)`), `regla de ${c}`);
  }
});

test('completo: Víctor y Virginia como siempre; una copia de la versión libre no se carga', () => {
  const n = normalizarEstado(estadoBase({ persona: { nombre: 'X', color: 'rosa' } }));
  assert.equal(n.estado.dueño, 'victor');
  assert.equal('persona' in n.estado, false, 'la forma de pipos4 no cambia para Víctor y Virginia');
  assert.throws(() => normalizarEstado(libre()), e => e.codigo === 'otra-version' && /versión libre/.test(e.message));
  cargarCon({ pipos4: estadoBase() });
  assert.throws(() => est.importar(JSON.stringify(libre())), e => e.codigo === 'otra-version');
  assert.equal(est.estado().dueño, 'victor');
  // Y «es de otra persona» entre Víctor y Virginia sigue igual.
  assert.throws(() => est.importar(JSON.stringify(estadoBase({ dueño: 'virginia' }))), e => e.codigo === 'otra-persona' && /Virginia/.test(e.message));
});

test('libre: solo copias de la versión libre, con persona; las de Víctor y Virginia o de la app anterior, no', () => {
  modo.usarModo('libre');
  const n = normalizarEstado(libre({ persona: { nombre: ' Ana\u0007 ', color: 'nada' } }));
  assert.deepEqual(n.estado.persona, { nombre: 'Ana', color: 'lima' });
  assert.equal(n.estado.dueño, 'libre');
  for (const d of ['victor', 'virginia']) assert.throws(() => normalizarEstado(estadoBase({ dueño: d })), e => e.codigo === 'otra-version' && !/V[ií]ctor|Virginia/.test(e.message));
  assert.throws(() => normalizarEstado(libre({ persona: null })), /no dice de quién es/);
  cargarCon({ pipos4: libre(), elplan2: viejoDemo() });
  assert.equal(est.estado().viejo, undefined, 'la versión libre no lee la app anterior');
  assert.throws(() => est.importar(JSON.stringify(viejoDemo())), e => e.codigo === 'otra-version');
  assert.equal(est.estado().persona.nombre, 'Ana');
});

test('libre: «es de otra persona» por el nombre; la misma persona (otro móvil) carga sin preguntar', () => {
  modo.usarModo('libre');
  cargarCon({ pipos4: libre() });
  est.importar(JSON.stringify(libre({ persona: { nombre: ' ana ', color: 'rosa' } })));
  assert.deepEqual(est.estado().persona, { nombre: 'ana', color: 'rosa' });
  assert.throws(() => est.importar(JSON.stringify(libre({ persona: { nombre: 'Luis', color: 'rosa' } }))), e => e.codigo === 'otra-persona' && e.info.nombre === 'Luis');
  est.importar(JSON.stringify(libre({ persona: { nombre: 'Luis', color: 'rosa' } })), { otraPersona: true });
  assert.equal(est.estado().persona.nombre, 'Luis');
});

test('libre: el entrenador decide siempre con las reglas, sin nombrar la IA', () => {
  modo.usarModo('libre');
  const S = cargarCon({ pipos4: libre() });
  for (const ci of [{ lugar: 'gym', dolorHoy: {} }, { lugar: 'gym', dolorHoy: { rodilla: 8 } }, { lugar: 'gym', dolorHoy: {}, peticion: 'algo concreto', forzarIA: true }]) {
    const m = motivoIA(S, ci, null);
    assert.equal(m.usar, false);
    assert.doesNotMatch(m.motivo, /\bIA\b/);
  }
});

test('libre: con red, ni la sesión ni la semana llaman al servidor, y la API y la nube se niegan sin red', async () => {
  modo.usarModo('libre');
  const llamadas = [];
  ponerRed(true, u => { llamadas.push(String(u)); return Promise.reject(new Error('no')); });
  cargarCon({ pipos4: libre({ perfil: { ...estadoBase().perfil, lesiones: [] } }) });
  const p = await ent.crearPlanSemana({ dias: [1, 2, 3, 4, 5, 6, 7], minutos: 45 }, { conIA: true });
  assert.ok(p.plan && !p.aviso);
  assert.equal(p.plan.iaFallo, undefined);
  const r = await ent.crearSesionHoy({ lugar: 'gym', minutos: 45, energia: 3, dolorHoy: {}, peticion: 'hoy con ganas de algo distinto', forzarIA: true });
  assert.ok(r.sesion);
  assert.equal(r.sesion.iaFallo, undefined, 'sin nota «La ha hecho la app porque…»');
  await assert.rejects(api.llamar('entrenador', {}), e => e.tipo === 'libre');
  await assert.rejects(api.llamarEnVivo('entrenador', {}), e => e.tipo === 'libre');
  await assert.rejects(copia.listar('libre'), e => e.codigo === 'libre');
  assert.equal(copia.estadoNube().avisar, false);
  await copia.iniciarCopias();
  assert.deepEqual(llamadas, []);
});

test('nombre: se corta por caracteres que se ven (nunca a mitad de un emoji) y conserva los emojis compuestos', () => {
  const emoji = '👩‍👩‍👧';
  const largo = 'a'.repeat(29) + emoji + 'b';
  assert.equal(P.limpiarNombre(largo), 'a'.repeat(29) + emoji);
  assert.equal(P.limpiarNombre('🏋️'.repeat(40)), '🏋️'.repeat(30));
  assert.ok(!/[\ud800-\udbff]$/.test(P.limpiarNombre('x'.repeat(29) + '😀😀')), 'sin medio emoji al final');
});

test('M1 · libre: unos datos de Víctor o Virginia en este móvil no se adoptan: rescate «otra versión», apartados', () => {
  modo.usarModo('libre');
  const crudo = JSON.stringify(estadoBase({ ajustes: { codigo: 'secreto', vibrar: true, sonido: true } }));
  const S = cargarCon({ pipos4: crudo });
  const g = est.estadoGuardado();
  assert.equal(g.rescate && g.rescate.motivo, 'otra-version');
  assert.equal(S.dueño, null, 'no se adopta como libre');
  assert.equal(S.ajustes.codigo, '');
  assert.equal(Object.keys(S.sesiones).length, 0);
  const apartado = Object.keys(almacenDatos()).find(k => k.startsWith(est.PREFIJO_ROTO));
  assert.equal(almacenDatos()[apartado], crudo, 'los datos quedan apartados tal cual');
  assert.equal(almacenDatos().pipos4, crudo, 'no se escribe nada hasta que la persona elija');
  assert.ok(est.textoRoto(), 'se pueden descargar');
  assert.equal(est.descartarRescate(), true);
  assert.equal(est.estado().dueño, null, 'empezar de cero: a la bienvenida');
});

test('M1 · completo: unos datos de la versión libre tampoco se adoptan («Hola, » vacío)', () => {
  const S = cargarCon({ pipos4: libre() });
  assert.equal(est.estadoGuardado().rescate.motivo, 'otra-version');
  assert.equal(S.dueño, null);
});

test('M1 · libre: el código de acceso nunca se guarda (ni de un pipos4 viejo ni de una copia)', () => {
  modo.usarModo('libre');
  const S = cargarCon({ pipos4: libre({ ajustes: { codigo: 'secreto', vibrar: true, sonido: true } }) });
  assert.equal(S.ajustes.codigo, '');
  est.importar(JSON.stringify(libre({ ajustes: { codigo: 'otro' } })), { interno: true });
  assert.equal(est.estado().ajustes.codigo, '');
});
