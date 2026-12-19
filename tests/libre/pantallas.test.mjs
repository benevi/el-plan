// Versión libre (decisión de Víctor del 08-12-2026, docs/criterio.md § 20): la app real en jsdom con js/modo.js en
// 'libre'. Bienvenida con nombre y color, ni rastro de IA ni de la nube en ninguna pantalla ni hoja (y ni una
// llamada a /api), semana y sesión por reglas, «Qué trabajar hoy» en vez del texto libre, copias solo a archivo
// (que no se mezclan con las de Víctor y Virginia) y la nota de salud y datos en la bienvenida y en Ajustes.
// Con la fecha fija en un miércoles: en sábado y domingo los días ya pasados de la semana no se marcan (E2) y el
// recorrido sería otro. El fin de semana tiene su propia prueba al final.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { modulo, estadoBase, fijarFecha } from '../ayuda/comun.mjs';
import { montar, esperar } from '../ayuda/dom.mjs';

let reloj = fijarFecha('2026-12-09T10:00'); // miércoles (semana 2026-W50)
const llamadas = [];
const a = await montar({
  hash: '',
  antes: async w => {
    (await import(modulo('js/modo.js'))).usarModo('libre');
    const espia = u => { llamadas.push(String(u && u.url ? u.url : u)); return Promise.reject(new TypeError('sin red en la prueba')); };
    globalThis.fetch = espia; w.fetch = espia;
  },
});
after(() => { reloj.restaurar(); a.cerrar(); });
const { doc, w } = a;
const $ = s => doc.querySelector(s);
const $$ = s => [...doc.querySelectorAll(s)];
const est = a.estado;
const ent = await import(modulo('js/areas/entrenador/entrenador.js'));

// Lo que se ve o se lee en voz alta: el texto de la página (con las hojas abiertas) y las etiquetas.
function loQueSeVe() {
  const attrs = $$('body *').flatMap(el => ['aria-label', 'placeholder', 'title', 'alt', 'aria-valuetext'].map(k => el.getAttribute(k) || ''));
  return [doc.body.textContent, doc.title, ...attrs].join('\n');
}
// Ni la IA, ni la nube, ni el código de acceso, ni Víctor y Virginia, ni la app anterior.
const PROHIBIDO = /\bIA\b|inteligencia artificial|\bnube\b|c[oó]digo de acceso|V[ií]ctor|Virginia|app anterior|Reintentar con|gastar IA/i;
const vistos = [];
function revisar(donde) {
  const t = loQueSeVe();
  const m = t.match(PROHIBIDO);
  assert.equal(m && m[0], null, `«${m && m[0]}» en ${donde}: …${m ? t.slice(Math.max(0, m.index - 80), m.index + 80).replace(/\s+/g, ' ') : ''}…`);
  vistos.push(donde);
}
const cerrarHojas = async () => { for (let i = 0; i < 4 && $('.hoja'); i++) { a.clic('[data-cerrar-hoja]'); await a.tic(); } };

test('bienvenida: nombre (o apodo), color de la paleta y la nota de salud y datos; sin Víctor ni Virginia', async () => {
  await a.ir('hoy');
  assert.ok($('.bienvenida-libre'), 'sin bienvenida libre');
  assert.equal($('[data-act="bienvenida.elegir"]'), null);
  assert.ok($('label[for="b-nombre"]') && $('#b-nombre'));
  const muestras = $$('.muestras [role="radio"]');
  assert.deepEqual(muestras.map(b => b.dataset.v), ['lima', 'rosa', 'agua', 'lavanda', 'melocoton']);
  assert.deepEqual(muestras.map(b => b.textContent.trim()), ['Lima', 'Rosa', 'Agua', 'Lavanda', 'Melocotón'], 'cada color con su nombre');
  assert.equal($('.muestras [aria-checked="true"]').dataset.v, 'lima');
  assert.ok($('.bienvenida [data-act="perfil.importar"]'), '«Cargar copia» para un móvil nuevo');
  const nota = $('.aviso-libre').textContent;
  assert.match(nota, /No diagnostica ni sustituye a tu médico/);
  assert.match(nota, /Tus datos se guardan solo en este móvil/);
  revisar('bienvenida');
});

test('bienvenida: sin nombre no se entra; con nombre y color, a Hoy con su saludo (escapado) y su color', async () => {
  a.clic('[data-act="bienvenida.empezar"]');
  await a.tic();
  assert.equal($('#b-nombre-error').hidden, false, 'sin aviso de nombre vacío');
  assert.equal(est.estado().dueño, null);
  $('#b-nombre').value = '  <b>Ana</b>\u0007 ';
  a.clic('[data-act="bienvenida.color"][data-v="agua"]');
  await a.tic();
  assert.equal($('#b-nombre').value, '  <b>Ana</b>\u0007 ', 'elegir color no borra lo escrito');
  assert.equal($('.muestras [aria-checked="true"]').dataset.v, 'agua');
  a.clic('[data-act="bienvenida.empezar"]');
  await esperar(() => w.location.hash === '#hoy' && $('.saludo h1'));
  assert.equal($('.saludo h1').textContent, 'Hola, <b>Ana</b>');
  assert.equal($('.saludo h1 b'), null, 'el nombre se pinta escapado');
  est.guardarYa();
  const g = a.guardado();
  assert.equal(g.dueño, 'libre');
  assert.deepEqual(g.persona, { nombre: '<b>Ana</b>', color: 'agua' });
  assert.equal(doc.documentElement.dataset.persona, 'libre');
  assert.equal(doc.documentElement.dataset.color, 'agua');
  assert.equal(g.migracion.dueño, null, 'nada de la app anterior');
  revisar('hoy sin perfil');
});

test('semana por reglas con el único botón «Montar mi semana»', async () => {
  est.cambiar(S => {
    Object.assign(S.perfil, { objetivos: ['musculo', 'salud'], lugares: ['gym', 'casa', 'piscina'], materialCasa: ['mancuernas'], nadar25: true });
    S.perfil.lesiones.push({ id: 'l1', tipo: 'recurrente', zona: 'rodilla', dolor: 3, desde: '2026-01-02', nota: 'me duele al bajar', activa: true });
    S.perfil.datos = { sexo: 'm', altura: 165, nacimiento: '1990' };
  }, 'perfil');
  await a.ir('hoy');
  revisar('hoy sin plan');
  a.clic('[data-act="entrenador.plan"]');
  await a.tic();
  assert.ok($('.hoja'));
  assert.equal($$('.hoja [data-act="entrenador.crearPlan"]').length, 1);
  assert.equal($('.hoja [data-act="entrenador.crearPlan"]').dataset.ia, '0');
  assert.match($('.hoja [data-act="entrenador.crearPlan"]').textContent, /Montar mi semana/);
  revisar('hoja de la semana');
  for (const b of $$('.hoja [data-act="entrenador.psDia"]')) if (b.getAttribute('aria-pressed') !== 'true' && !b.disabled) { a.clic(b); await a.tic(); }
  a.clic('.hoja [data-act="entrenador.crearPlan"]');
  await esperar(() => est.estado().plan && !$('.hoja'));
  const p = est.estado().plan;
  assert.notEqual(p.fuente, 'ia');
  assert.equal(p.iaFallo, undefined);
  revisar('hoy con plan');
  a.clic('[data-act="entrenador.verDia"]');
  await a.tic();
  revisar('día del plan');
  await cerrarHojas();
});

test('check-in: «Qué trabajar hoy» en vez del texto libre y sesión por reglas, sin nota de IA', async () => {
  await a.ir('hoy');
  a.clic('[data-act="entrenador.prepararHoy"]');
  await a.tic();
  revisar('check-in de un toque');
  a.clic('[data-act="entrenador.ciCompleto"]');
  await a.tic();
  assert.equal($('#ci-peticion'), null, 'sin texto libre para la IA');
  assert.equal($('[data-cambio="entrenador.ciIA"]'), null, 'sin «Pedírsela al entrenador IA»');
  const que = $$('[data-act="entrenador.ciPeticion"]');
  assert.deepEqual(que.map(b => b.textContent), ['Lo previsto', 'Tren superior', 'Tren inferior']);
  revisar('check-in completo');
  a.clic('[data-act="entrenador.ciPeticion"][data-v="tren superior"]');
  await a.tic();
  assert.equal($('[data-act="entrenador.ciPeticion"][data-v="tren superior"]').getAttribute('aria-checked'), 'true');
  assert.match($('.hoja .previa').textContent, /Pides tren superior: hoy torso/);
  assert.match($('.hoja .previa').textContent, /La app la ajusta con tu check-in/);
  revisar('check-in con tren superior');
  a.clic('[data-act="entrenador.crearHoy"]');
  await esperar(() => /^#sesion\//.test(w.location.hash) && $('#vista h1'));
  const s = Object.values(est.estado().sesiones)[0];
  assert.notEqual(s.fuente, 'ia');
  assert.equal(s.iaFallo, undefined);
  assert.equal($('.nota-fallo'), null);
  revisar('sesión');
  // Lo que se abre desde la sesión: cierre y, si lo hay, el modo uno a uno.
  const modo = $('[data-act="sesion.modo"]');
  if (modo) { a.clic(modo); await a.tic(); revisar('sesión uno a uno'); }
  a.clic('[data-act="sesion.terminar"]');
  await a.tic();
  revisar('cierre de la sesión');
  await cerrarHojas();
});

test('todas las pantallas y partes del perfil, sin IA ni nube (y Ejercicios con sus fichas)', async () => {
  // Con una sesión hecha (comentarios, dolor y medidas): Progreso y «Lo que ve tu entrenador» con datos.
  est.cambiar(S => {
    for (const s of Object.values(S.sesiones)) {
      s.estado = 'hecha'; s.empezada = new Date(Date.now() - 3600e3).toISOString(); s.terminada = new Date().toISOString();
      s.ejercicios.forEach((x, i) => { (x.sets || []).forEach(z => { z.hecha = true; z.valor = '10'; }); if (i === 0) x.comentario = 'me molesta un poco'; });
      s.cierre = { esfuerzo: 3, dolor: { rodilla: 3 }, comentario: 'bien' };
    }
    S.medidas.push({ fecha: est.hoyISO(), peso: 62, cintura: 70 });
  }, 'sesion');
  for (const r of ['hoy', 'progreso', 'ejercicios', 'mia/nueva']) { await a.ir(r); assert.equal(a.pantallaRota(), false, r); revisar(r); }
  await a.ir('ejercicios');
  for (const b of $$('[data-act="ejercicios.ficha"]').slice(0, 6)) { a.clic(b); await a.tic(); revisar('ficha ' + b.dataset.id); await cerrarHojas(); }
  await a.ir('perfil');
  for (const g of $$('[data-act="perfil.grupo"]').map(b => b.dataset.v)) {
    a.clic(`.grupos-perfil [data-act="perfil.grupo"][data-v="${g}"]`);
    await a.tic();
    revisar('perfil › ' + g);
  }
  a.clic('.grupos-perfil [data-act="perfil.grupo"][data-v="lesiones"]');
  await a.tic();
  a.clic('[data-act="perfil.lesion"]');
  await a.tic();
  revisar('hoja de lesión');
  await cerrarHojas();
  assert.ok(vistos.length > 25, 'recorrido corto: ' + vistos.length);
});

test('Comida: puesta en marcha, menú, receta, cambiar plato, lista de la compra y ajustes, sin IA ni red', async () => {
  await a.ir('comida');
  assert.ok($('.comida-intro'), 'sin la puesta en marcha');
  revisar('comida › puesta en marcha');
  a.clic('[data-act="comida.empezar"]');
  await esperar(() => est.estado().nutricion && est.estado().nutricion.activo && $('.comida-dias'));
  revisar('comida › menú');
  a.clic('[data-act="comida.receta"]');
  await a.tic();
  assert.ok($('.hoja .ingredientes'));
  revisar('comida › receta');
  a.clic('.hoja [data-act="comida.alternativas"]');
  await a.tic();
  revisar('comida › cambiar plato');
  await cerrarHojas();
  await a.ir('comida/compra');
  assert.ok($('.compra-sec'));
  revisar('comida › lista de la compra');
  await a.ir('comida/ajustes');
  revisar('comida › ajustes');
  await a.ir('hoy');
  assert.ok($('.linea-comida'));
  revisar('hoy con comida');
});

test('Perfil: sin «Entrenador IA», sin notas para la IA y sin código; Copias solo a archivo', async () => {
  await a.ir('perfil');
  a.clic('.grupos-perfil [data-act="perfil.grupo"][data-v="entreno"]'); await a.tic();
  assert.equal($('[data-act="perfil.usoIA"]'), null);
  assert.ok($('[data-cambio="perfil.acompañado"]'), '«Entreno con alguien que puede ayudarme» sigue');
  assert.equal($('[data-juntos]'), null, 'sin «Entrenar juntos» (C-JUNTOS-9)');
  a.clic('.grupos-perfil [data-act="perfil.grupo"][data-v="datos"]'); await a.tic();
  assert.equal($('#d-notas'), null);
  a.clic('.grupos-perfil [data-act="perfil.grupo"][data-v="copias"]'); await a.tic();
  assert.equal($('.copias-nube'), null);
  assert.equal($('[data-act^="nube."]'), null);
  assert.ok($('[data-act="perfil.exportar"]') && $('[data-act="perfil.importar"]'));
  a.clic('.grupos-perfil [data-act="perfil.grupo"][data-v="ajustes"]'); await a.tic();
  assert.equal($('#a-codigo'), null);
  assert.equal($('[data-act="perfil.cambiarDueño"]'), null);
  assert.match($('.aviso-libre-ajustes').textContent, /no sustituye a un profesional sanitario/);
  assert.match($('.aviso-libre-ajustes').textContent, /Tus datos se guardan solo en este móvil/);
  assert.ok($('[data-k="vibrar"]') && $('[data-k="sonido"]'));
});

test('Ajustes: cambiar el nombre (no vacío) y el color', async () => {
  const i = $('#a-nombre');
  assert.equal(i.value, '<b>Ana</b>');
  i.value = '   ';
  i.dispatchEvent(new w.Event('change', { bubbles: true }));
  await a.tic();
  assert.equal(est.estado().persona.nombre, '<b>Ana</b>', 'un nombre vacío no se guarda');
  $('#a-nombre').value = 'Ana';
  $('#a-nombre').dispatchEvent(new w.Event('change', { bubbles: true }));
  await a.tic();
  assert.equal(est.estado().persona.nombre, 'Ana');
  a.clic('[data-act="perfil.color"][data-v="lavanda"]');
  await a.tic();
  assert.equal(est.estado().persona.color, 'lavanda');
  assert.equal(doc.documentElement.dataset.color, 'lavanda');
  assert.equal($('[data-act="perfil.color"][aria-checked="true"]').dataset.v, 'lavanda');
});

test('copias a archivo: la de esta persona vuelve; la de otra pide confirmación; las de Víctor y Virginia, no', async () => {
  const txt = est.exportar();
  const copia = JSON.parse(txt);
  assert.deepEqual(copia.persona, { nombre: 'Ana', color: 'lavanda' });
  assert.equal(copia.dueño, 'libre');
  assert.equal(copia.ajustes.codigo, '');
  // La misma persona en otro móvil (o tras cambiar cosas): se carga sin preguntar.
  est.cambiar(S => { S.persona.color = 'rosa'; }, 'persona');
  est.importar(txt);
  assert.equal(est.estado().persona.color, 'lavanda');
  // Otra persona (otro nombre): «es de otra persona», con los dos nombres.
  est.cambiar(S => { S.persona.nombre = 'Luis'; }, 'persona');
  assert.throws(() => est.importar(txt), e => e.codigo === 'otra-persona' && /es de Ana y este móvil es de Luis/.test(e.message) && e.info.nombre === 'Ana');
  est.importar(txt, { otraPersona: true });
  assert.equal(est.estado().persona.nombre, 'Ana');
  // Una copia de Víctor (o de Virginia): no se carga, y el mensaje no los nombra.
  for (const d of ['victor', 'virginia']) {
    assert.throws(() => est.importar(JSON.stringify(estadoBase({ dueño: d }))), e => e.codigo === 'otra-version' && !/V[ií]ctor|Virginia/.test(e.message));
  }
  assert.equal(est.estado().dueño, 'libre');
  // Una sin persona, tampoco.
  assert.throws(() => est.importar(JSON.stringify({ ...copia, persona: { nombre: '  ' } })), /no dice de quién es/);
  await a.ir('hoy');
  assert.equal(a.pantallaRota(), false);
});

test('fin de semana (E2): en sábado y en domingo se monta la semana desde hoy y se prepara la sesión de hoy', async () => {
  for (const [fecha, hoy, nombre] of [['2026-12-19T10:00', 6, 'sábado'], ['2026-12-20T10:00', 7, 'domingo']]) {
    reloj.restaurar(); reloj = fijarFecha(fecha);
    est.cambiar(S => { S.plan = null; }, 'plan'); // semana sin plan (el del miércoles es de la anterior)
    await a.ir('perfil'); await a.ir('hoy');
    a.clic('[data-act="entrenador.plan"]');
    await a.tic();
    // Los días pasados ni se marcan ni se tocan; sin ningún día de hoy en adelante no hay botón que no sirva.
    for (let d = 1; d < hoy; d++) assert.ok($(`.hoja [data-act="entrenador.psDia"][data-v="${d}"]`).disabled, `${nombre}: el día ${d} se puede tocar`);
    assert.equal($('.hoja [data-act="entrenador.crearPlan"]'), null, nombre);
    assert.match($('.hoja').textContent, /Marca al menos un día de hoy en adelante/);
    a.clic(`.hoja [data-act="entrenador.psDia"][data-v="${hoy}"]`);
    await a.tic();
    assert.equal($$('.hoja [data-act="entrenador.crearPlan"]').length, 1, nombre);
    assert.match($('.hoja [data-act="entrenador.crearPlan"]').textContent, /Montar mi semana/);
    assert.match($('.hoja').textContent, /1 día por planificar/);
    revisar('hoja de la semana en ' + nombre);
    a.clic('.hoja [data-act="entrenador.crearPlan"]');
    await esperar(() => est.estado().plan && !$('.hoja'));
    assert.deepEqual(est.estado().plan.dias.map(d => d.diaSemana), [hoy], nombre);
    assert.match(a.vista().textContent, /Hoy toca/);
    a.clic('[data-act="entrenador.prepararHoy"]');
    await esperar(() => $('.hoja.checkin [data-act="entrenador.crearHoy"]'));
    revisar('check-in en ' + nombre);
    await cerrarHojas();
  }
});

test('la app no ha llamado nunca a /api (ni a ningún sitio)', async () => {
  // Plan y sesión directos por la lógica, por si algún camino intentara la IA.
  await ent.crearPlanSemana({ dias: [1, 2, 3, 4, 5, 6, 7], minutos: 45 }, { conIA: true });
  assert.notEqual(est.estado().plan.fuente, 'ia');
  const r = await ent.crearSesionHoy({ lugar: 'gym', minutos: 45, energia: 3, dolorHoy: { rodilla: 5 }, peticion: 'algo que solo entendería la IA', forzarIA: true });
  assert.ok(r.sesion);
  assert.equal(r.sesion.iaFallo, undefined);
  // Entrenar juntos tampoco (C-JUNTOS-9): ni con un código guardado de antes, ni con el enlace.
  const jm = await import(modulo('js/areas/entrenador/juntos.js'));
  w.localStorage.setItem('pipos4-juntos', JSON.stringify({ v: 1, codigo: 'ABCD2345EFGH' }));
  assert.equal(jm.emparejado(), false);
  assert.equal(await jm.sincronizar(), null);
  assert.equal(await jm.emparejar('ABCD2345EFGH'), false);
  await a.ir('juntos/ABCD2345EFGH');
  assert.equal($('[data-act="perfil.juntosEnlace"]'), null);
  w.localStorage.removeItem('pipos4-juntos');
  assert.deepEqual(llamadas.filter(u => /\/api\//.test(u)), []);
  assert.deepEqual(llamadas, []);
});
