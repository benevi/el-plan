// Comida con la IA (nutrición, parte 3; docs/nutricion.md, C-NUT-IA-6) en un Chromium de verdad, con las cabeceras de
// vercel.json (CSP estricta). /api/entrenador lo atiende la función real (api/entrenador.js, en vivo, modo 'menu') con
// la API de Anthropic simulada: «Preparando tu menú…», el menú elegido por la IA con su línea y la nota del día, «Otro
// menú» con la IA caída (el de reglas con «Menú hecho por la app porque…») y «Reintentar con IA»; «Hacerlo ya con la
// app» y recargar a media petición (la semilla no se adelanta y se puede volver a pedir). Gasto en la API real: cero.
import { test, expect } from '@playwright/test';
import { crearServidor } from './servidor.mjs';
import { medirEnPagina } from './medir-contraste.mjs';
import handler from '../../api/entrenador.js';
import { ponerClienteIA, Anthropic } from '../../api/_comun.js';
import { reiniciarFrenos } from '../../api/_freno.js';
import { estadoBase, modulo } from '../ayuda/comun.mjs';
import { clienteEnVivo, mensaje, espera, delta } from '../api/_simulado.mjs';

const PUERTO = (+process.env.PUERTO_COMIDA_IA || 8777) + (+process.env.TEST_PARALLEL_INDEX || 0);
const BASE = `http://127.0.0.1:${PUERTO}`;
const HOY = new Date('2026-12-09T13:30:00+01:00'); // miércoles a mediodía (2026-W50)
const srv = crearServidor();
srv.control.api = (req, res) => {
  let b = ''; req.on('data', d => { b += d; });
  req.on('end', () => {
    try { req.body = JSON.parse(b); } catch (e) { req.body = b; }
    res.status = c => { res.statusCode = c; return res; };
    res.json = o => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(o)); return res; };
    handler(req, res);
  });
};

// La propuesta de la IA simulada: los platos de un menú de reglas con otra semilla (solo ids de los candidatos) y
// una nota por día. Comprueba que el mensaje lleva los candidatos y no lleva datos de la persona.
let pedidas = [], caida = false, pensar = 900;
async function propuesta(params) {
  const M = await import(modulo('js/areas/nutricion/motor.js'));
  const E = await import(modulo('js/areas/nutricion/energia.js'));
  const usuario = params.messages.map(m => (typeof m.content === 'string' ? m.content : m.content.map(c => c.text).join(''))).join('');
  const datos = JSON.parse(usuario.slice(usuario.indexOf('\n<datos>\n') + 9, usuario.lastIndexOf('\n</datos>')));
  pedidas.push({ datos, usuario });
  const ctx = { objetivo: E.objetivosDiarios({ sexo: 'h', peso: 78, altura: 180, edad: 41, dias: 4, objetivos: ['musculo'], nivel: 1, falta: [] }), nutricion: { comidas: 4, dieta: 'omnivora', alergias: [], evitar: [], gustos: {} }, semana: '2026-W50', semilla: 20 + pedidas.length, anteriores: [] };
  const m = M.montarSemana(ctx);
  const dias = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
  return { resumen: 'Semana de cuchara a mediodía y cenas sencillas.', dias: m.dias.map((d, i) => ({ dia: i + 1, nota: `Para el ${dias[i]}, platos de temporada.`, comidas: Object.entries(d).map(([c, cm]) => ({ comida: c, platos: cm.platos.map(x => x.r) })) })) };
}
// La IA simulada piensa un poco y escribe en vivo, en trozos, la propuesta hecha con lo que llega; o está saturada.
function clienteIA() {
  let params = null;
  const c = clienteEnVivo(async (emitir, señal) => {
    emitir({ type: 'message_start', message: {} });
    emitir({ type: 'content_block_start', index: 0, content_block: { type: 'thinking' } });
    await espera(pensar);
    if (caida) { const e = new Error('overloaded'); e.status = 529; throw e; }
    const texto = JSON.stringify(await propuesta(params));
    emitir({ type: 'content_block_start', index: 1, content_block: { type: 'text' } });
    for (let i = 0; i < texto.length && !señal.aborted; i += 400) { emitir(delta(texto.slice(i, i + 400))); await espera(30); }
    return mensaje(texto);
  }, Anthropic.APIUserAbortError);
  const stream = c.beta.messages.stream;
  c.beta.messages.stream = (p, o) => { params = p; return stream(p, o); };
  return c;
}

test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
test.beforeAll(async () => { process.env.APP_CODE = 'secreto'; process.env.ANTHROPIC_API_KEY = 'clave-de-prueba'; await srv.escuchar(PUERTO); });
test.afterAll(async () => { ponerClienteIA(null); await srv.cerrar(); });

async function contrasteAA(page, donde) {
  await page.waitForTimeout(60);
  const r = await page.evaluate(medirEnPagina, 'body');
  const malos = Object.values(r.muestras).flatMap(x => x.detalle).filter(p => !p.ok).map(p => `${donde}: ${p.tipo} «${p.que}» ${p.fg} sobre ${p.bg}: ${p.r} < ${p.min}`);
  expect(malos).toEqual([]);
}

test('menú con la IA: espera, menú elegido por la IA, IA caída → reglas con su nota, y «Reintentar con IA»', async ({ browser }) => {
  test.setTimeout(90_000);
  reiniciarFrenos(); pedidas = []; caida = false;
  ponerClienteIA(clienteIA());
  const ctx = await browser.newContext({ ...test.info().project.use, viewport: { width: 390, height: 844 }, baseURL: BASE });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com|i\.ytimg\.com/, r => r.fulfill({ status: 200, body: '' }));
  const datos = estadoBase();
  datos.ajustes.codigo = 'secreto';
  datos.perfil.datos = { sexo: 'h', altura: 180, nacimiento: '1985' };
  datos.perfil.disponibilidad.dias = 4;
  datos.medidas = [{ fecha: '2026-12-01', peso: 78 }];
  await ctx.addInitScript(d => { if (!localStorage.getItem('pipos4')) localStorage.setItem('pipos4', d); }, JSON.stringify(datos));
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    window.__csp = [];
    document.addEventListener('securitypolicyviolation', e => window.__csp.push(`${e.violatedDirective} ${e.blockedURI || ''}`));
  });
  await page.clock.setFixedTime(HOY);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const errores = [];
  page.on('pageerror', e => errores.push('pageerror: ' + e.message));
  page.on('console', m => { if (/Content Security Policy|Refused to/.test(m.text())) errores.push('console: ' + m.text()); });

  await page.goto('/#comida');
  await expect(page.locator('.comida-intro')).toBeVisible();
  await page.click('[data-act="comida.empezar"]');
  // Espera: «Preparando tu menú…» con lo que lleva y «Hacerlo ya con la app».
  await expect(page.locator('.comida-espera h2')).toHaveText('Preparando tu menú…');
  await expect(page.locator('[data-act="comida.sinIA"]')).toBeVisible();
  await contrasteAA(page, 'espera');
  // El menú de la IA, con su línea discreta y la nota de hoy (miércoles).
  await expect(page.locator('.comida-ia')).toContainText('Menú elegido por la IA. Semana de cuchara a mediodía', { timeout: 20_000 });
  await expect(page.locator('.comida-ia-dia')).toHaveText('Para el miércoles, platos de temporada.');
  await expect(page.locator('.comida-comida')).toHaveCount(4);
  await expect(page.locator('.nota-fallo')).toHaveCount(0);
  await contrasteAA(page, 'menú de la IA');
  expect(pedidas).toHaveLength(1);
  expect(pedidas[0].datos.candidatos.length).toBeGreaterThan(50);
  expect(pedidas[0].usuario).not.toMatch(/"peso"|"altura"|1985|"sexo"/);

  // «Otro menú» con la IA caída: el de reglas, con la nota y «Reintentar con IA».
  caida = true;
  await page.goto('/#comida/ajustes');
  await page.click('[data-act="comida.otroMenu"]');
  await page.click('.hoja [data-r="1"]');
  await expect(page.locator('.nota-fallo')).toContainText('Menú hecho por la app porque la IA está saturada', { timeout: 20_000 });
  await expect(page.locator('.comida-ia')).toHaveCount(0);
  await contrasteAA(page, 'nota de reglas');
  caida = false;
  await page.click('[data-act="comida.reintentarIA"]');
  await page.click('.hoja [data-r="1"]');
  await expect(page.locator('.comida-ia')).toContainText('Menú elegido por la IA', { timeout: 20_000 });
  await expect(page.locator('.nota-fallo')).toHaveCount(0);
  expect(pedidas).toHaveLength(2);
  // Sobrevive a recargar.
  await page.reload();
  await expect(page.locator('.comida-ia')).toContainText('Menú elegido por la IA');
  expect(await page.evaluate(() => window.__csp)).toEqual([]);
  expect(errores).toEqual([]);
  await ctx.close();
});

async function abrir(browser) {
  const ctx = await browser.newContext({ ...test.info().project.use, viewport: { width: 390, height: 844 }, baseURL: BASE });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com|i\.ytimg\.com/, r => r.fulfill({ status: 200, body: '' }));
  const datos = estadoBase();
  datos.ajustes.codigo = 'secreto';
  datos.perfil.datos = { sexo: 'h', altura: 180, nacimiento: '1985' };
  datos.perfil.disponibilidad.dias = 4;
  datos.medidas = [{ fecha: '2026-12-01', peso: 78 }];
  await ctx.addInitScript(d => { if (!localStorage.getItem('pipos4')) localStorage.setItem('pipos4', d); }, JSON.stringify(datos));
  const page = await ctx.newPage();
  await page.clock.setFixedTime(HOY);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const errores = [];
  page.on('pageerror', e => errores.push('pageerror: ' + e.message));
  return { ctx, page, errores };
}
const guardado = page => page.evaluate(() => JSON.parse(localStorage.getItem('pipos4') || '{}').nutricion || {});

test('«Hacerlo ya con la app» y recargar a media petición: la semilla no se adelanta y se puede volver a pedir', async ({ browser }) => {
  test.setTimeout(90_000);
  reiniciarFrenos(); pedidas = []; caida = false; pensar = 4000;
  ponerClienteIA(clienteIA());
  const { ctx, page, errores } = await abrir(browser);
  try {
    await page.goto('/#comida');
    await page.click('[data-act="comida.empezar"]');
    await expect(page.locator('.comida-espera h2')).toHaveText('Preparando tu menú…');
    // «Hacerlo ya con la app»: el de reglas al momento, sin esperar a la IA, con su nota.
    await page.click('[data-act="comida.sinIA"]');
    await expect(page.locator('.comida-espera')).toHaveCount(0, { timeout: 2_000 });
    await expect(page.locator('.comida-comida')).toHaveCount(4);
    await expect(page.locator('.nota-fallo')).toContainText('Menú hecho por la app porque');
    await expect(page.locator('.comida-ia')).toHaveCount(0);
    await expect.poll(async () => (await guardado(page)).menu && (await guardado(page)).menu.semana).toBe('2026-W50');
    const antes = await guardado(page);
    const platos = JSON.stringify(antes.menu.dias);

    // «Otro menú» y, a media petición, recargar: no queda nada a medias.
    await page.goto('/#comida/ajustes');
    await page.click('[data-act="comida.otroMenu"]');
    await page.click('.hoja [data-r="1"]');
    await expect(page.locator('.comida-espera h2')).toHaveText('Preparando tu menú…');
    await page.waitForTimeout(400);
    expect((await guardado(page)).semilla || 0).toBe(antes.semilla || 0);
    await page.reload();
    await expect(page.locator('.comida-comida')).toHaveCount(4);
    await expect(page.locator('.comida-espera')).toHaveCount(0);
    const despues = await guardado(page);
    expect(despues.semilla || 0).toBe(antes.semilla || 0); // la semilla no se adelantó
    expect(JSON.stringify(despues.menu.dias)).toBe(platos); // el menú de antes, tal cual
    // Y se puede volver a pedir: ahora llega el de la IA, con la semilla nueva.
    pensar = 300;
    await page.goto('/#comida/ajustes');
    await page.click('[data-act="comida.otroMenu"]');
    await page.click('.hoja [data-r="1"]');
    await expect(page.locator('.comida-ia')).toContainText('Menú elegido por la IA', { timeout: 20_000 });
    await expect.poll(async () => (await guardado(page)).semilla || 0).toBe((antes.semilla || 0) + 1);
    expect(errores).toEqual([]);
  } finally { pensar = 900; await ctx.close(); }
});

