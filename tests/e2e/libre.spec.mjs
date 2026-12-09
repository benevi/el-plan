// Versión libre (LEEME.md, «Versión libre»): el sitio publicado con PIPOS_MODO=libre (scripts/netlify-publicar.mjs
// en una carpeta aparte) y servido de dos maneras:
// - «pages»: como GitHub Pages (donde se publica, decisión de Víctor del 08-12-2026), bajo /el-plan/, sin cabeceras
//   propias (la CSP va en el <meta> de index.html), con max-age=600 en todo y otra app en el mismo origen;
// - «netlify»: en la raíz, con las cabeceras de netlify.toml y sin funciones (/api da 404).
// Recorrido completo en un móvil de 390 × 844: bienvenida con nombre y color, perfil, semana, check-in, sesión con
// descanso, cierre, copia a archivo y cargarla (también desde la bienvenida de un móvil nuevo), sin violaciones de
// CSP, sin ninguna petición a /api ni fuera de su carpeta, sin textos de IA o de la nube, y el service worker
// precargando la versión libre (arranca sin red) sin tocar las cachés de otras apps del origen.
// Con CAPTURAS_LIBRE=<carpeta> guarda capturas a 390 × 844 (las de «pages») en esa carpeta.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { crearServidor, RAIZ } from './servidor.mjs';
import { publicar } from '../../scripts/netlify-publicar.mjs';

const HOY = new Date('2026-12-09T18:00:00+01:00'); // miércoles
const LOCALES = ['127.0.0.1', 'localhost'];
const CAPTURAS = process.env.CAPTURAS_LIBRE ? path.resolve(RAIZ, process.env.CAPTURAS_LIBRE) : '';
const PROHIBIDO = /\bIA\b|inteligencia artificial|\bnube\b|c[oó]digo de acceso|V[ií]ctor|Virginia|app anterior/i;
const PARALELO = 2 * (+process.env.TEST_PARALLEL_INDEX || 0);
const SITIOS = [
  { nombre: 'pages', plataforma: 'pages', prefijo: '/el-plan', puerto: (+process.env.PUERTO_LIBRE || 8787) + PARALELO, capturas: true },
  { nombre: 'netlify', plataforma: 'netlify', prefijo: '', puerto: (+process.env.PUERTO_LIBRE || 8787) + 1 + PARALELO, capturas: false },
];

async function preparar(page, context) {
  await context.route(u => !LOCALES.includes(u.hostname), r => r.fulfill({ status: 204, body: '' }));
  await page.addInitScript(() => {
    window.__csp = [];
    document.addEventListener('securitypolicyviolation', e => window.__csp.push(`${e.violatedDirective} ${e.blockedURI || ''} ${e.sourceFile || ''}:${e.lineNumber || ''}`));
  });
  await page.clock.install({ time: HOY });
  const errores = [];
  page.on('pageerror', e => errores.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' || /Content Security Policy|Refused to/.test(m.text())) errores.push('console: ' + m.text()); });
  return errores;
}
async function sinIA(page, donde) {
  const t = await page.evaluate(() => [document.body.innerText, ...[...document.querySelectorAll('[aria-label],[placeholder],[title]')].map(e => [e.getAttribute('aria-label'), e.getAttribute('placeholder'), e.getAttribute('title')].join(' '))].join('\n'));
  const m = t.match(PROHIBIDO);
  expect(m && `«${m[0]}» en ${donde}: ${t.slice(Math.max(0, m.index - 60), m.index + 60)}`).toBeNull();
}

for (const sitio of SITIOS) {
test.describe(`versión libre en ${sitio.nombre}`, () => {
  const B = sitio.prefijo + '/';
  test.use({ baseURL: `http://127.0.0.1:${sitio.puerto}`, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  test.describe.configure({ mode: 'serial' });
  let srv, tmp, archivo;
  test.beforeAll(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pipos-libre-e2e-'));
    publicar(path.join(tmp, 'sitio'), RAIZ, { modo: 'libre' });
    srv = crearServidor({ raiz: path.join(tmp, 'sitio'), plataforma: sitio.plataforma, prefijo: sitio.prefijo });
    // Sin funciones (el build las vacía; GitHub Pages no tiene): /api/* da 404.
    srv.control.api = (q, s) => { s.writeHead(404, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' }); s.end('Not Found'); };
    await srv.escuchar(sitio.puerto);
    if (CAPTURAS && sitio.capturas) fs.mkdirSync(CAPTURAS, { recursive: true });
  });
  test.afterAll(async () => {
    if (srv) await srv.cerrar();
    if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
  });
  // El reloj de la página es falso (page.clock): antes de cada captura se deja correr para que acaben las
  // transiciones y se vayan los avisos.
  const captura = async (page, nombre, ms = 6000) => {
    if (ms) await page.clock.runFor(ms);
    if (CAPTURAS && sitio.capturas) await page.screenshot({ path: path.join(CAPTURAS, nombre + '.png') });
  };
  // Todo lo que pide la app está en su carpeta (rutas relativas) y nada va a /api.
  const peticionesFuera = () => srv.control.peticiones.filter(p => p.startsWith('/api/') || !p.startsWith(B));

  test('la CSP llega (cabecera en Netlify, <meta> en Pages) y /api no existe', async ({ request }) => {
    const r = await request.get(B);
    expect(r.status()).toBe(200);
    const html = await r.text();
    expect(html).toMatch(/<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self';[^"]*connect-src 'self'[^"]*">/);
    expect(html).not.toMatch(/http-equiv="Content-Security-Policy" content="[^"]*frame-ancestors/);
    if (sitio.plataforma === 'netlify') {
      expect(r.headers()['content-security-policy']).toContain("connect-src 'self'");
      expect(r.headers()['x-frame-options']).toBe('DENY');
    } else expect(r.headers()['content-security-policy']).toBeUndefined();
    expect((await request.post('/api/entrenador', { data: {} })).status()).toBe(404);
    expect((await request.post('/api/copia', { data: {} })).status()).toBe(404);
    const modo = await (await request.get(B + 'js/modo.js')).text();
    expect(modo).toContain("let modo = 'libre';");
  });

  test('recorrido completo sin IA, sin /api y sin violaciones de CSP', async ({ page, context }) => {
    const errores = await preparar(page, context);
    srv.control.peticiones = [];
    await page.goto(B);
    await expect(page).toHaveTitle(/Bienvenida/);
    await expect(page.locator('.bienvenida-libre')).toBeVisible();
    await expect(page.locator('.aviso-libre')).toContainText('Tus datos se guardan solo en este móvil');
    await sinIA(page, 'bienvenida');
    await page.fill('#b-nombre', 'Marta');
    await page.click('[data-act="bienvenida.color"][data-v="lavanda"]');
    await expect(page.locator('.bienvenida-empezar')).toHaveCSS('background-color', 'rgb(187, 168, 245)');
    await captura(page, '1-bienvenida', 0);
    await page.click('[data-act="bienvenida.empezar"]');
    await expect(page.locator('.saludo h1')).toHaveText('Hola, Marta');
    await expect(page.locator('html')).toHaveAttribute('data-persona', 'libre');
    await expect(page.locator('html')).toHaveAttribute('data-color', 'lavanda');
    await expect(page.locator('#nav a')).toHaveCount(5);

    // Perfil: objetivos y lugares por la interfaz
    await page.goto(B + '#perfil');
    await page.click('[data-act="perfil.objetivo"][data-v="musculo"]');
    await page.click('[data-act="perfil.grupo"][data-v="entreno"]');
    await page.click('[data-act="perfil.lugar"][data-v="casa"]');
    await sinIA(page, 'perfil › mi entreno');
    await page.click('[data-act="perfil.grupo"][data-v="ajustes"]');
    await expect(page.locator('.aviso-libre-ajustes')).toContainText('no sustituye a un profesional sanitario');
    await sinIA(page, 'perfil › ajustes');
    await captura(page, '3-perfil-ajustes');
    await page.locator('.aviso-libre-ajustes').scrollIntoViewIfNeeded();
    await captura(page, '3b-perfil-ajustes-nota', 500);

    // Semana (un solo botón, por reglas) y Hoy
    await page.goto(B + '#hoy');
    await page.click('[data-act="entrenador.plan"]');
    await expect(page.locator('.hoja [data-act="entrenador.crearPlan"]')).toHaveCount(1);
    const dias = await page.locator('.hoja [data-act="entrenador.psDia"]:not([disabled])[aria-pressed="false"]').evaluateAll(bs => bs.map(x => x.dataset.v));
    for (const v of dias) await page.click(`.hoja [data-act="entrenador.psDia"][data-v="${v}"]`);
    await page.click('.hoja [data-act="entrenador.crearPlan"]');
    await expect(page.locator('.plan-semana')).toBeVisible();
    await expect(page.locator('.hoja')).toHaveCount(0);
    await sinIA(page, 'hoy');
    await captura(page, '2-hoy');

    // Check-in completo con «Qué trabajar hoy» y la sesión
    await page.click('[data-act="entrenador.prepararHoy"]');
    await page.click('[data-act="entrenador.ciCompleto"]');
    await expect(page.locator('#ci-peticion')).toHaveCount(0);
    await page.click('[data-act="entrenador.ciPeticion"][data-v="tren inferior"]');
    await expect(page.locator('.hoja .previa')).toContainText('Pides tren inferior');
    await sinIA(page, 'check-in');
    await page.click('[data-act="entrenador.crearHoy"]');
    await expect(page).toHaveURL(/#sesion\//);
    await expect(page.locator('#vista h1')).toBeVisible();
    await expect(page.locator('.hoja')).toHaveCount(0);
    await sinIA(page, 'sesión');
    await captura(page, '4-sesion');
    for (const b of await page.locator('[data-act="sesion.tarea"]').all()) await b.click();
    await page.click('[data-act="sesion.foco"][data-v="1"]');
    await page.click('[data-actual] [data-principal]');
    await expect(page.locator('#temporizador')).toBeVisible();
    await page.clock.runFor(5000);
    await captura(page, '5-descanso', 0);
    await page.click('[data-act="sesion.modo"][data-v="lista"]');
    await page.click('.cab-sesion [data-act="sesion.terminar"]');
    await sinIA(page, 'cierre');
    await page.locator('.hoja [data-act="sesion.cerrar"]').scrollIntoViewIfNeeded();
    await page.click('.hoja [data-act="sesion.cerrar"]');
    await expect(page.locator('.final')).toBeVisible();
    await page.clock.runFor(3000);
    await page.click('.final [data-fin-hoy]');

    // Progreso y Ejercicios
    for (const r of ['progreso', 'ejercicios', 'mia/nueva']) {
      await page.goto(B + '#' + r);
      await expect(page.locator('#vista h1')).toBeVisible();
      await sinIA(page, r);
    }

    // Copias: solo a archivo. Guardar y volver a cargarla.
    await page.goto(B + '#perfil');
    await page.click('[data-act="perfil.grupo"][data-v="copias"]');
    await expect(page.locator('.copias-nube')).toHaveCount(0);
    await sinIA(page, 'perfil › copias');
    const [descarga] = await Promise.all([page.waitForEvent('download'), page.locator('[data-act="perfil.exportar"]').first().click()]);
    expect(descarga.suggestedFilename()).toMatch(/^pipos-fitness-libre-\d{4}-\d{2}-\d{2}\.json$/);
    archivo = path.join(tmp, 'copia.json');
    await descarga.saveAs(archivo);
    const copia = JSON.parse(fs.readFileSync(archivo, 'utf8'));
    expect(copia.persona).toEqual({ nombre: 'Marta', color: 'lavanda' });
    const [selector] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-act="perfil.importar"]')]);
    await selector.setFiles(archivo);
    await page.click('.hoja [data-r="1"]');
    await expect(page.locator('.aviso, [role="status"]').filter({ hasText: 'Copia cargada' }).first()).toBeVisible();

    expect(peticionesFuera()).toEqual([]);
    expect(await page.evaluate(() => window.__csp)).toEqual([]);
    expect(errores).toEqual([]);
  });

  test('el service worker precarga la versión libre: sin red arranca entera y no toca las cachés de otras apps', async ({ page, context }) => {
    await preparar(page, context);
    await page.goto(B);
    // Otra app del mismo origen (en GitHub Pages, otra carpeta de benevi.github.io) con su caché.
    await page.evaluate(() => caches.open('otra-app-v1').then(c => c.put('/otra-app/x', new Response('x'))));
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    await page.fill('#b-nombre', 'Leo');
    await page.click('[data-act="bienvenida.empezar"]');
    await expect(page.locator('#nav a')).toHaveCount(5);
    await context.setOffline(true);
    await page.reload();
    await expect(page.locator('.saludo h1')).toHaveText('Hola, Leo');
    await expect(page.locator('.sin-red')).toHaveCount(0);
    for (const p of ['#progreso', '#ejercicios', '#comida', '#perfil']) {
      await page.click(`#nav a[href="${p}"]`);
      await expect(page.locator('#vista')).not.toContainText('Algo ha fallado');
    }
    expect(await page.evaluate(() => caches.has('otra-app-v1'))).toBe(true);
    expect(await page.evaluate(() => navigator.serviceWorker.getRegistration().then(r => new URL(r.scope).pathname))).toBe(B);
  });

  test('la CSP se aplica (también solo con el <meta>): bloquea un script en línea y deja miniaturas, audio blob: y manifest', async ({ page, context }) => {
    const errores = await preparar(page, context);
    await page.goto(B);
    await page.fill('#b-nombre', 'Eva');
    await page.click('[data-act="bienvenida.empezar"]');
    await page.goto(B + '#ejercicios');
    await page.locator('[data-act="ejercicios.ficha"]').first().click();
    await expect(page.locator('.hoja')).toBeVisible();
    // Un audio blob: como el pitido del temporizador (media-src blob:): sin violación de CSP.
    await page.evaluate(() => new Promise(r => { const a = new Audio(URL.createObjectURL(new Blob([new Uint8Array(64)], { type: 'audio/wav' }))); a.addEventListener('error', r); a.addEventListener('canplay', r); a.load(); setTimeout(r, 500); }));
    expect(await page.evaluate(() => window.__csp)).toEqual([]);
    const manifest = await page.evaluate(() => fetch(document.querySelector('link[rel=manifest]').href).then(r => r.status));
    expect(manifest).toBe(200);
    const enLinea = await page.evaluate(() => { const x = document.createElement('script'); x.textContent = 'window.__enLinea = 1'; document.head.append(x); return window.__enLinea; });
    expect(enLinea).toBeUndefined();
    expect((await page.evaluate(() => window.__csp)).some(v => /script-src/.test(v))).toBe(true);
    expect(errores.filter(e => !/Content Security Policy|Refused to/.test(e))).toEqual([]);
  });

  test('móvil nuevo: «Cargar copia» desde la bienvenida trae el nombre y el color sin pedirlos', async ({ page, context }) => {
    const errores = await preparar(page, context);
    expect(archivo).toBeTruthy();
    await page.goto(B);
    await expect(page.locator('.bienvenida-libre')).toBeVisible();
    const [selector] = await Promise.all([page.waitForEvent('filechooser'), page.click('.bienvenida [data-act="perfil.importar"]')]);
    await selector.setFiles(archivo);
    await expect(page.locator('.saludo h1')).toHaveText('Hola, Marta');
    await expect(page.locator('html')).toHaveAttribute('data-color', 'lavanda');
    expect(await page.evaluate(() => window.__csp)).toEqual([]);
    expect(errores).toEqual([]);
  });
});
}
