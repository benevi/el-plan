// Entrenar juntos en el móvil (js/areas/entrenador/juntos.js) contra la función real api/juntos.js con un Blob
// simulado: dos «móviles» en el mismo proceso (cada uno con su almacén y su localStorage). Emparejar, mismo día y
// mismo sitio en los dos, solo datos cifrados en el servidor, cambio a mitad de semana, servidor caído y
// desemparejar. C-JUNTOS-2, C-JUNTOS-6, C-JUNTOS-9.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fijarFecha, modulo } from './ayuda/comun.mjs';
import { est, ent, ponerRed, AlmacenMemoria } from './ayuda/node.mjs';
import { Respuesta, Peticion } from './api/_simulado.mjs';
import { BlobSimulado } from './api/_blob-simulado.mjs';

fijarFecha('2026-12-07T09:00'); // lunes
const handler = (await import(modulo('api/juntos.js'))).default;
const { ponerAlmacen, reiniciar } = await import(modulo('api/juntos.js'));
const JM = await import(modulo('js/areas/entrenador/juntos.js'));

process.env.APP_CODE = 'secreto';
const blob = new BlobSimulado(); ponerAlmacen(blob); reiniciar();
let caido = false;
let retener = null; // una promesa: los borrados esperan a que se cumpla (un borrado «en vuelo»)
let retenerLectura = null, lecturaRetenida = false; // una lectura ya hecha en el servidor cuya respuesta aún no llega
let retenerEscritura = null, escrituraRetenida = false; // una escritura que aún no ha llegado al servidor
let lecturas = 0;
const llamadas = [];
ponerRed(true, async (url, init) => {
  llamadas.push(String(url));
  if (caido) throw new TypeError('Failed to fetch');
  if (retener && String(init.body || '').includes('"accion":"borrar"')) await retener;
  if (String(init.body || '').includes('"accion":"leer"')) lecturas++;
  if (retenerEscritura && String(init.body || '').includes('"accion":"escribir"')) { escrituraRetenida = true; await retenerEscritura; }
  const h = Object.fromEntries(Object.entries(init.headers || {}).map(([k, v]) => [k.toLowerCase(), String(v)]));
  const bytes = Buffer.from(init.body || '');
  h['content-length'] = String(bytes.length);
  const res = new Respuesta();
  await handler(new Peticion(init.method, h, bytes), res);
  if (retenerLectura && String(init.body || '').includes('"accion":"leer"')) { lecturaRetenida = true; await retenerLectura; }
  return new Response(JSON.stringify(res.cuerpo ?? null), { status: res.codigo, headers: { 'content-type': 'application/json' } });
});

// Un móvil: su pipos4 y su localStorage (donde vive 'pipos4-juntos').
function movil(dueño, perfil) {
  est.guardarYa(); // lo pendiente del móvil de antes, a su almacén
  const pipos = new AlmacenMemoria(), local = new AlmacenMemoria();
  est.usarAlmacen(pipos); const S = est.cargar();
  S.dueño = dueño; S.ajustes.codigo = 'secreto';
  Object.assign(S.perfil, { objetivos: ['musculo', 'salud'], nivel: 1, lugares: ['gym', 'piscina'] }, perfil);
  est.guardarYa();
  return { pipos, local };
}
function usar(m) { est.guardarYa(); est.usarAlmacen(m.pipos); est.cargar(); globalThis.localStorage = m.local; }
const victor = movil('victor', { disponibilidad: { dias: 3, minutos: 60, diasSemana: [1, 3, 5] } });
const virginia = movil('virginia', { disponibilidad: { dias: 4, minutos: 45, diasSemana: [1, 3, 5, 6] } });
const lugares = () => est.estado().plan.dias.map(d => [d.diaSemana, d.lugar, !!d.juntos]);

test('sin emparejar no llama a nada', async () => {
  usar(victor);
  assert.equal(await JM.sincronizar(), null);
  assert.equal(llamadas.length, 0);
});

test('el código: 12 símbolos sin los que se confunden, y se lee con guiones, minúsculas o el enlace', () => {
  const c = JM.codigoNuevo();
  assert.match(c, /^[2-9A-HJKMNP-Z]{12}$/);
  assert.equal(JM.leerCodigo(JM.codigoBonito(c).toLowerCase()), c);
  assert.equal(JM.leerCodigo(`https://x/#juntos/${c}`), c);
  assert.equal(JM.leerCodigo('ABCD-1234'), '');
});

const CODIGO = 'ABCD2345EFGH';
test('emparejar los dos: los días que coinciden van el mismo día y en el mismo sitio', async () => {
  usar(victor);
  assert.ok(await JM.emparejar(CODIGO));
  let r = await JM.sincronizar();
  assert.equal(r.estado, 'esperando');
  assert.match(JM.avisoJuntos(), /esperando a que tu pareja/);

  usar(virginia);
  assert.ok(await JM.emparejar(JM.codigoBonito(CODIGO)));
  r = await JM.sincronizar();
  assert.equal(r.estado, 'ok');
  assert.deepEqual(r.comun.dias, [{ diaSemana: 1, lugar: 'gym' }, { diaSemana: 3, lugar: 'piscina' }, { diaSemana: 5, lugar: 'gym' }]);
  await ent.crearPlanSemana({ dias: [1, 3, 5, 6], minutos: 45, lugares: ['gym', 'piscina'] }, { conIA: false });
  const deElla = lugares();

  usar(victor);
  r = await JM.sincronizar();
  assert.equal(r.estado, 'ok');
  await ent.crearPlanSemana({ dias: [1, 3, 5], minutos: 60, lugares: ['gym', 'piscina'] }, { conIA: false });
  const deEl = lugares();
  assert.deepEqual(deEl, [[1, 'gym', true], [3, 'piscina', true], [5, 'gym', true]]);
  assert.deepEqual(deElla.filter(d => d[2]), deEl, 'los mismos días y sitios en los dos móviles');
  assert.deepEqual(deElla.find(d => d[0] === 6).slice(2), [false], 'el día de más, por su cuenta');
});

test('en el servidor solo hay texto cifrado: ni días, ni lugares, ni nombres', () => {
  assert.equal(blob.blobs.size, 2);
  for (const [k, v] of blob.blobs) {
    // La clave es un hash en hexadecimal (minúsculas): el código en mayúsculas no puede salir por azar.
    assert.ok(!/victor|virginia/i.test(k) && !k.includes('ABCD'));
    const t = v.bytes.toString('utf8');
    assert.match(t, /^\{"d":"[A-Za-z0-9_-]+","t":\d+\}$/);
    // Se busca el texto claro en los bytes, no en el base64: en base64 aleatorio «gym» o «dias» salen por azar
    // (en torno a 1 de cada 60 ejecuciones). Con comillas y mayúsculas exactas, por azar es despreciable.
    const bytes = Buffer.from(JSON.parse(t).d, 'base64url').toString('utf8');
    for (const claro of ['"gym"', 'piscina', '"dias"', 'Víctor', 'Virginia', 'epilepsia']) assert.ok(!bytes.includes(claro), `sin «${claro}» en claro`);
  }
});

test('C-JUNTOS-6: a mitad de semana ella cambia de días; el plan de él se ajusta sin tocar lo hecho', async () => {
  fijarFecha('2026-12-09T08:00'); // miércoles
  usar(virginia);
  JM.apuntarPedida([3, 6], ['gym']); // ahora el miércoles solo puede gimnasio y el viernes no va
  const r = await JM.sincronizar({ ajustar: false });
  assert.equal(r.estado, 'ok');
  usar(victor);
  const r2 = await JM.sincronizar();
  assert.deepEqual(r2.comun.dias, [{ diaSemana: 3, lugar: 'gym' }]);
  assert.match(r2.cambio, /miércoles en gimnasio/);
  assert.match(r2.cambio, /El viernes ya no coincide con tu pareja/);
  const l = lugares();
  assert.deepEqual(l.find(d => d[0] === 3), [3, 'gym', true]);
  assert.deepEqual(l.find(d => d[0] === 5), [5, 'gym', false]);
  const d3 = est.estado().plan.dias.find(d => d.diaSemana === 3);
  assert.ok(d3.calentamiento.length && d3.vuelta.length && d3.ejercicios.some(x => x.rol === 'cardio'));
});

test('servidor caído: sigue con su plan y la última semana común, con un aviso discreto', async () => {
  caido = true;
  usar(victor);
  const antes = lugares();
  const r = await JM.sincronizar();
  assert.equal(r.estado, 'error');
  assert.deepEqual(lugares(), antes);
  assert.match(JM.avisoJuntos(), /^No he podido hablar con el móvil de tu pareja: /);
  assert.ok(JM.comunActual());
  caido = false;
});

test('desemparejar: borra lo suyo, quita las marcas, y la pareja lo ve', async () => {
  usar(victor);
  await JM.desemparejar();
  assert.equal(JM.emparejado(), false);
  assert.ok(!est.estado().plan.dias.some(d => d.juntos));
  assert.equal(blob.blobs.size, 1);
  usar(virginia);
  const r = await JM.sincronizar();
  assert.equal(r.estado, 'salio');
  assert.match(JM.avisoJuntos(), /ha dejado de entrenar juntos/);
});

// ── Lo que no es «se ha ido»: fallos, documentos ajenos, versiones nuevas y parejas viejas ──
const { ponerReloj } = await import(modulo('api/juntos.js'));
const CODIGO2 = 'WXYZ2345KMNP';
async function escribirComo(codigo, id, cuerpo, { quienDentro } = {}) {
  const cred = await JM.credenciales({ k: await JM.derivar(codigo), id });
  const d = await JM.cifrar(cred.clave, { ...cuerpo, quien: quienDentro || cred.quien }, JM.aadDe(cred.pareja, cred.quien));
  const res = new Respuesta();
  const body = Buffer.from(JSON.stringify({ accion: 'escribir', pareja: cred.pareja, quien: cred.quien, d }));
  await handler(new Peticion('POST', { 'content-type': 'application/json', 'x-app-code': 'secreto', 'content-length': String(body.length) }, body), res);
  return cred;
}
const DISP = { v: 1, semana: '2026-W50', dias: [3, 5], lugares: { 3: ['gym'], 5: ['gym'] }, piscina: 0, fijos: {} };

test('M4: dejarlo sin conexión deja el borrado pendiente y se reintenta con red', async () => {
  usar(virginia);
  assert.ok(await JM.emparejar(CODIGO2));
  await JM.sincronizar();
  const antes = blob.blobs.size;
  caido = true;
  await JM.desemparejar();
  assert.equal(JM.emparejado(), false);
  assert.ok(JM.leerJuntos().borrar, 'queda pendiente');
  assert.equal(blob.blobs.size, antes);
  caido = false;
  assert.equal(await JM.reintentarBorrado(), true);
  assert.equal(blob.blobs.size, antes - 1);
  assert.equal(JM.leerJuntos().borrar, undefined);
});

test('M4: una pareja que no escribe en más de 3 semanas cuenta como que no hay pareja, y se dice', async () => {
  usar(virginia);
  ponerReloj(() => Date.now() - 22 * 864e5);
  await escribirComo(CODIGO2, 'c'.repeat(32), DISP);
  ponerReloj(null);
  assert.ok(await JM.emparejar(CODIGO2));
  const r = await JM.sincronizar();
  assert.equal(r.estado, 'viejo');
  assert.match(JM.avisoJuntos(), /no abre la app desde hace más de tres semanas/);
  assert.equal(JM.comunActual(), null);
});

test('BAJA 4: un documento cuyo «quién» de dentro no es el de su hueco no se acepta', async () => {
  usar(virginia);
  await JM.desemparejar();
  const codigo = 'PQRS2345TUVW';
  await escribirComo(codigo, 'd'.repeat(32), DISP, { quienDentro: 'e'.repeat(32) });
  assert.ok(await JM.emparejar(codigo));
  const r = await JM.sincronizar();
  assert.equal(r.estado, 'error');
  assert.match(r.motivo, /no puedo leer sus datos/);
});

test('BAJA 7: la pareja con una versión más nueva: «actualiza la app»', async () => {
  usar(virginia);
  await JM.desemparejar();
  const codigo = 'HJKM2345TUVW';
  await escribirComo(codigo, 'f'.repeat(32), { ...DISP, v: 2 });
  assert.ok(await JM.emparejar(codigo));
  const r = await JM.sincronizar();
  assert.match(r.motivo, /actualiza la app/);
});

test('BAJA 3: un documento que el servidor no puede leer es un fallo, no «se ha ido»', async () => {
  usar(virginia);
  await JM.desemparejar();
  const codigo = 'ABCD6789TUVW';
  const cred = await escribirComo(codigo, '1'.repeat(32), DISP);
  blob.blobs.get([...blob.blobs.keys()].find(k => k.endsWith(`juntos/${cred.pareja}/${cred.quien}.json`))).bytes = Buffer.from('{roto');
  assert.ok(await JM.emparejar(codigo));
  const r = await JM.sincronizar();
  assert.equal(r.estado, 'error');
  assert.notEqual(JM.leerJuntos().salio, true);
});

test('BAJA 7: el freno del servidor (429) se dice como tal', async () => {
  usar(virginia);
  await JM.emparejar(CODIGO2);
  const { RITMO } = await import(modulo('api/juntos.js'));
  let r;
  for (let i = 0; i <= RITMO.max; i++) r = await JM.sincronizar();
  assert.equal(r.motivo, 'demasiadas comprobaciones, prueba en un rato');
  reiniciar();
});

test('BAJA 4: el mismo dueño en los dos móviles no choca: cada móvil tiene su identificador', async () => {
  // Dos móviles (cada uno con su pipos4 y su localStorage) del mismo dueño.
  const ma = movil('victor', {}); usar(ma); await JM.emparejar(CODIGO);
  const mb = movil('victor', {}); usar(mb); await JM.emparejar(CODIGO);
  const a = ma.local, b = mb.local;
  const ca = await JM.credenciales(JSON.parse(a.getItem('pipos4-juntos'))), cb = await JM.credenciales(JSON.parse(b.getItem('pipos4-juntos')));
  assert.equal(ca.pareja, cb.pareja);
  assert.notEqual(ca.quien, cb.quien);
  usar(virginia);
});

// ── BAJA 2 · Borrado pendiente: con otro código, y sin carrera al volver con el mismo ──
const enServidor = async (codigo, id) => { const c = await JM.credenciales({ k: await JM.derivar(codigo), id }); return [...blob.blobs.keys()].some(k => k.endsWith(`juntos/${c.pareja}/${c.quien}.json`)); };

test('BAJA 2: un borrado pendiente se reintenta también estando emparejado con otro código', async () => {
  const m = movil('virginia', {}); usar(m);
  assert.ok(await JM.emparejar('QRST2345KMNP'));
  await JM.sincronizar();
  const viejo = JM.leerJuntos().id;
  caido = true; await JM.desemparejar(); caido = false;
  assert.ok(JM.leerJuntos().borrar);
  assert.ok(await enServidor('QRST2345KMNP', viejo), 'sigue en el servidor');
  assert.ok(await JM.emparejar('UVWX2345KMNP'));
  assert.equal((await JM.sincronizar()).estado, 'esperando');
  assert.equal(JM.leerJuntos().borrar, undefined, 'hecho al sincronizar con el código nuevo');
  assert.equal(await enServidor('QRST2345KMNP', viejo), false);
  assert.ok(await enServidor('UVWX2345KMNP', JM.leerJuntos().id));
});

test('BAJA 2: volver con el mismo código con un borrado en vuelo: el borrado no se lleva el documento nuevo', async () => {
  const COD = 'RSTU2345KMNP';
  const m = movil('virginia', {}); usar(m);
  assert.ok(await JM.emparejar(COD));
  await JM.sincronizar();
  const viejo = JM.leerJuntos().id;
  let soltar; retener = new Promise(r => { soltar = r; });
  const dejar = JM.desemparejar(); // el borrado se queda en vuelo
  assert.ok(await JM.emparejar(COD));
  const nuevo = JM.leerJuntos().id;
  assert.notEqual(nuevo, viejo, 'con un borrado pendiente entra con otro identificador');
  assert.ok(JM.leerJuntos().borrar, 'y el borrado del documento viejo sigue pendiente');
  const sync = JM.sincronizar();
  soltar(); retener = null;
  await dejar; await sync;
  assert.ok(await enServidor(COD, nuevo), 'el documento nuevo sigue en el servidor');
  assert.equal(await enServidor(COD, viejo), false, 'el viejo, borrado');
  assert.equal(JM.leerJuntos().borrar, undefined);
  assert.ok(JM.emparejado());
});

// ── MEDIA · Reinstalar o restaurar una copia: el hueco viejo no bloquea ──
test('MEDIA: tras reinstalar (identificador nuevo), el mismo código entra si el hueco viejo no se usa desde hace dos semanas', async () => {
  const COD = 'MNPQ2345KMNP';
  ponerReloj(() => Date.now() - 15 * 864e5);
  await escribirComo(COD, 'd'.repeat(32), DISP); // el móvil de antes de reinstalar
  ponerReloj(null);
  await escribirComo(COD, 'e'.repeat(32), DISP); // su pareja, al día
  const m = movil('virginia', {}); usar(m); // datos nuevos: otro identificador
  assert.ok(await JM.emparejar(COD));
  const r = await JM.sincronizar();
  assert.equal(r.estado, 'ok', JM.avisoJuntos());
  assert.ok(await enServidor(COD, JM.leerJuntos().id));
  assert.equal(await enServidor(COD, 'd'.repeat(32)), false);
  // Un tercer móvil, con los dos en uso: 409 y se dice qué hacer.
  const m3 = movil('victor', {}); usar(m3);
  assert.ok(await JM.emparejar(COD));
  assert.equal((await JM.sincronizar()).estado, 'error');
  assert.match(JM.avisoJuntos(), /crea un código nuevo y ponlo en los dos/);
});

test('MEDIA: si el servidor liberó mi hueco, la siguiente sincronización lo vuelve a escribir', async () => {
  const COD = 'NPQR2345KMNP';
  await escribirComo(COD, 'f'.repeat(32), DISP);
  const m = movil('victor', {}); usar(m);
  assert.ok(await JM.emparejar(COD));
  await JM.sincronizar();
  const c = await JM.credenciales(JM.leerJuntos());
  const k = [...blob.blobs.keys()].find(x => x.endsWith(`${c.pareja}/${c.quien}.json`));
  blob.blobs.delete(k);
  await JM.sincronizar();
  await JM.sincronizar();
  assert.ok(await enServidor(COD, JM.leerJuntos().id));
});

test('BAJA 2: un borrado que acaba tarde no quita de pendientes otro apuntado mientras', async () => {
  const m = movil('virginia', {}); usar(m);
  assert.ok(await JM.emparejar('STUV2345KMNP'));
  await JM.sincronizar();
  let soltar; retener = new Promise(r => { soltar = r; });
  const primero = JM.desemparejar(); // en vuelo
  assert.ok(await JM.emparejar('TUVW2345KMNP'));
  const otro = JM.leerJuntos().id;
  const segundo = JM.desemparejar(); // apunta el borrado de este
  soltar(); retener = null;
  await primero; await segundo;
  assert.equal(JM.leerJuntos().borrar && JM.leerJuntos().borrar.id, otro, 'el del segundo sigue pendiente');
  assert.equal(await JM.reintentarBorrado(), true);
  assert.equal(JM.leerJuntos().borrar, undefined);
});

// ── Detalles (3.ª revisión) ──
const NORM = await import(modulo('js/nucleo/normalizar.js'));

test('detalles 3: el identificador del móvil va en pipos4 y lo conserva el normalizador (las copias antiguas, sin él, siguen valiendo)', () => {
  const m = movil('victor', {}); usar(m);
  const base = JSON.parse(JSON.stringify(est.estado()));
  const con = NORM.normalizarEstado({ ...base, ajustes: { ...base.ajustes, idJuntos: 'a1'.repeat(16) } }).estado;
  assert.equal(con.ajustes.idJuntos, 'a1'.repeat(16));
  const sin = NORM.normalizarEstado({ ...base, ajustes: { vibrar: true, sonido: true } }).estado;
  assert.equal('idJuntos' in sin.ajustes, false, 'una copia antigua no lo trae y no pasa nada');
  for (const malo of ['ABC', 'g'.repeat(32), 5, null]) assert.equal('idJuntos' in NORM.normalizarEstado({ ...base, ajustes: { ...base.ajustes, idJuntos: malo } }).estado.ajustes, false);
});

test('detalles 3: restaurar una copia en un móvil reinstalado recupera su hueco; reinstalar sin copia sigue con el 409', async () => {
  const COD = 'PQRS2345KMNP';
  const a = movil('victor', {}); usar(a);
  assert.ok(await JM.emparejar(COD));
  await JM.sincronizar();
  const idA = JM.leerJuntos().id;
  assert.equal(est.estado().ajustes.idJuntos, idA, 'emparejar lo apunta en pipos4');
  const b = movil('virginia', {}); usar(b);
  assert.ok(await JM.emparejar(COD));
  assert.equal((await JM.sincronizar()).estado, 'ok');
  // La copia de su móvil, normalizada como al restaurarla, en un móvil reinstalado (sin 'pipos4-juntos').
  usar(a);
  const restaurado = NORM.normalizarEstado(JSON.parse(JSON.stringify(est.estado()))).estado;
  const a2 = movil('victor', {}); usar(a2);
  est.cambiar(S => { S.ajustes = { ...restaurado.ajustes, codigo: 'secreto' }; });
  assert.equal(JM.emparejado(), false);
  assert.ok(await JM.emparejar(COD));
  assert.equal(JM.leerJuntos().id, idA, 'vuelve con su identificador');
  assert.equal((await JM.sincronizar()).estado, 'ok', JM.avisoJuntos());
  assert.ok(await enServidor(COD, idA));
  // Sin copia: otro identificador, los dos huecos en uso → 409 con qué hacer.
  const a3 = movil('victor', {}); usar(a3);
  assert.ok(await JM.emparejar(COD));
  assert.notEqual(JM.leerJuntos().id, idA);
  assert.equal((await JM.sincronizar()).estado, 'error');
  assert.match(JM.avisoJuntos(), /crea un código nuevo y ponlo en los dos/);
});

test('detalles 3: emparejados antes de este cambio: la primera sincronización apunta el identificador en pipos4', async () => {
  const m = movil('virginia', {}); usar(m);
  assert.ok(await JM.emparejar('QRSZ2345KMNP'));
  const id = JM.leerJuntos().id;
  est.cambiar(S => { delete S.ajustes.idJuntos; });
  await JM.sincronizar();
  assert.equal(est.estado().ajustes.idJuntos, id);
});

test('detalles 4: si el móvil de la pareja cambia después de verlo, se avisa una vez, se cierra y no vuelve por el mismo cambio', async () => {
  const COD = 'VWXY2345KMNP';
  const v = movil('victor', {}); usar(v);
  assert.ok(await JM.emparejar(COD));
  const c1 = await escribirComo(COD, '1'.repeat(32), DISP);
  assert.equal((await JM.sincronizar()).estado, 'ok');
  assert.equal(JM.avisoCambioPareja(), '', 'la primera vez que la ve no es un cambio');
  await JM.sincronizar();
  assert.equal(JM.avisoCambioPareja(), '');
  // Otro móvil en el hueco de la pareja (reinstalado, u otra persona con el código).
  blob.blobs.delete([...blob.blobs.keys()].find(k => k.endsWith(`${c1.pareja}/${c1.quien}.json`)));
  await escribirComo(COD, '2'.repeat(32), DISP);
  assert.equal((await JM.sincronizar()).estado, 'ok');
  assert.equal(JM.avisoCambioPareja(), 'El móvil de tu pareja ha cambiado; si no ha sido ella o él, crea un código nuevo.');
  JM.cerrarCambioPareja();
  assert.equal(JM.avisoCambioPareja(), '');
  await JM.sincronizar();
  assert.equal(JM.avisoCambioPareja(), '', 'no se repite por el mismo cambio');
  // Y otro cambio más sí se avisa.
  const q2 = (await JM.credenciales({ k: await JM.derivar(COD), id: '2'.repeat(32) })).quien;
  blob.blobs.delete([...blob.blobs.keys()].find(k => k.endsWith(`${c1.pareja}/${q2}.json`)));
  await escribirComo(COD, '3'.repeat(32), DISP);
  await JM.sincronizar();
  assert.match(JM.avisoCambioPareja(), /ha cambiado/);
});

test('una sincronización pedida con otra en marcha hace otra vuelta al acabar: lo que la pareja escribió entre medias no espera a la relectura', async () => {
  const COD = 'QRST2345WXYZ';
  const v = movil('victor', { disponibilidad: { dias: 3, minutos: 60, diasSemana: [1, 3, 5] } }); usar(v);
  assert.ok(await JM.emparejar(COD));
  await escribirComo(COD, '4'.repeat(32), DISP);
  assert.equal((await JM.sincronizar()).estado, 'ok');
  const antes = JSON.stringify(JM.comunActual());
  // Una sincronización en marcha que ya ha leído el documento de la pareja (la respuesta aún no ha llegado)…
  let soltar; retenerLectura = new Promise(r => { soltar = r; }); lecturaRetenida = false;
  const p1 = JM.sincronizar();
  for (let i = 0; i < 200 && !lecturaRetenida; i++) await new Promise(r => setTimeout(r, 1));
  assert.ok(lecturaRetenida);
  // …y entonces la pareja cambia sus días y este móvil pide sincronizar.
  await escribirComo(COD, '4'.repeat(32), { ...DISP, dias: [1], lugares: { 1: ['gym'] } });
  const p2 = JM.sincronizar();
  assert.notEqual(p2, p1, 'no se queda con la de en marcha');
  assert.equal(JM.sincronizar(), p2, 'las que lleguen mientras, una sola vuelta más');
  retenerLectura = null; soltar();
  await p1;
  assert.equal(JSON.stringify(JM.comunActual()), antes, 'la de en marcha leyó lo de antes');
  await p2;
  assert.notEqual(JSON.stringify(JM.comunActual()), antes, 'la vuelta siguiente ya ve el cambio');
});

const esperarA = async f => { for (let i = 0; i < 300 && !f(); i++) await new Promise(r => setTimeout(r, 1)); assert.ok(f()); };
const calmarse = () => new Promise(r => setTimeout(r, 20));

test('la vuelta encolada ajusta el plan si alguna de las peticiones lo pedía (aunque la primera fuera la de antes del plan)', async () => {
  const COD = 'MNPQ2345RSTV';
  fijarFecha('2026-12-07T09:00'); // lunes
  const v = movil('victor', { disponibilidad: { dias: 3, minutos: 60, diasSemana: [1, 3, 5] } }); usar(v);
  assert.ok(await JM.emparejar(COD));
  await escribirComo(COD, '5'.repeat(32), { ...DISP, dias: [3, 5], lugares: { 3: ['gym'], 5: ['gym'] } });
  assert.equal((await JM.sincronizar()).estado, 'ok');
  await ent.crearPlanSemana({ dias: [1, 3, 5], minutos: 60, lugares: ['gym'] }, { conIA: false });
  await JM.sincronizar();
  assert.deepEqual(lugares().filter(d => d[2]).map(d => d[0]), [3, 5]);
  // La de en marcha ya ha leído; entonces la pareja cambia y llegan una petición sin ajustar y otra normal.
  let soltar; retenerLectura = new Promise(r => { soltar = r; }); lecturaRetenida = false;
  const p1 = JM.sincronizar({ ajustar: false });
  await esperarA(() => lecturaRetenida);
  await escribirComo(COD, '5'.repeat(32), { ...DISP, dias: [1], lugares: { 1: ['gym'] } });
  const p2 = JM.sincronizarAntesDePlan();
  const p3 = JM.sincronizar();
  retenerLectura = null; soltar();
  await p1; await p2; const r3 = await p3;
  assert.equal(r3.estado, 'ok');
  assert.deepEqual(lugares().filter(d => d[2]).map(d => d[0]), [1], 'la vuelta de más ha ajustado el plan');
  await calmarse();
});

test('antes del plan, con una en marcha que aún no ha leído: espera solo a esa (sin vuelta de más)', async () => {
  usar(movil('victor', {}));
  assert.ok(await JM.emparejar('MNPQ2345RSTW'));
  await escribirComo('MNPQ2345RSTW', '6'.repeat(32), DISP);
  await JM.sincronizar(); await calmarse();
  JM.apuntarPedida([3], ['gym']); // lo propio cambia: la siguiente escribe antes de leer
  let soltar; retenerEscritura = new Promise(r => { soltar = r; }); escrituraRetenida = false;
  const n = lecturas;
  const p1 = JM.sincronizar();
  await esperarA(() => escrituraRetenida);
  const p2 = JM.sincronizarAntesDePlan();
  retenerEscritura = null; soltar();
  const [r1, r2] = await Promise.all([p1, p2]);
  await calmarse();
  assert.equal(r2, r1, 'el resultado de la de en marcha');
  assert.equal(lecturas - n, 1, 'una sola lectura');
});

test('si lo propio cambia durante una vuelta y ya hay otra encolada, la «otra vez» es esa (dos vueltas, no tres)', async () => {
  usar(movil('victor', {}));
  assert.ok(await JM.emparejar('MNPQ2345RSTX'));
  await escribirComo('MNPQ2345RSTX', '7'.repeat(32), DISP);
  await JM.sincronizar(); await calmarse();
  let soltar; retenerLectura = new Promise(r => { soltar = r; }); lecturaRetenida = false;
  const n = lecturas;
  const p1 = JM.sincronizar();
  await esperarA(() => lecturaRetenida);
  const p2 = JM.sincronizar(); // encolada
  JM.apuntarPedida([5], ['gym']); // y lo propio cambia mientras (p1 terminará con otraVez)
  retenerLectura = null; soltar();
  await p1; await p2; await calmarse(); await calmarse();
  assert.equal(lecturas - n, 2);
});
