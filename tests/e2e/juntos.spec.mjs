// Entrenar juntos de extremo a extremo (decisión 30, docs/criterio.md § 24) con dos móviles de verdad (dos
// contextos de Chromium, cada uno con su almacén): /api/juntos lo atiende la función real api/juntos.js con un Blob
// simulado. Víctor crea el código, Virginia entra por el enlace, los dos montan la semana y ven el mismo día y el
// mismo sitio en los días que coinciden; luego Víctor lo deja y Virginia vuelve a entrenar por su cuenta.
import { test, expect } from '@playwright/test';
import { BlobSimulado } from '../ayuda/nube.mjs';
import { Respuesta, Peticion } from '../api/_simulado.mjs';
import handler, { ponerAlmacen, reiniciar } from '../../api/juntos.js';
import { estadoBase } from '../ayuda/comun.mjs';

const HOY = new Date('2026-12-07T09:00:00'); // lunes
const blob = new BlobSimulado();
test.beforeAll(() => { process.env.APP_CODE = 'secreto'; process.env.VERCEL_ENV = 'production'; ponerAlmacen(blob); reiniciar(); });
test.afterAll(() => { ponerAlmacen(null); });

async function movil(browser, dueño, diasSemana) {
  const datos = estadoBase({ dueño });
  datos.ajustes.codigo = 'secreto';
  datos.perfil.lugares = ['gym', 'piscina'];
  datos.perfil.objetivos = ['musculo', 'salud'];
  datos.perfil.disponibilidad = { dias: diasSemana.length, minutos: 60, diasSemana };
  const ctx = await browser.newContext({ ...test.info().project.use });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  // La IA no se usa en esta prueba (la semana la hace la app): cualquier otra /api responde 503.
  await ctx.route('**/api/**', async route => {
    const q = route.request();
    if (!q.url().endsWith('/api/juntos')) return route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"no en esta prueba"}' });
    const h = { ...q.headers() };
    const bytes = q.postDataBuffer() || Buffer.alloc(0);
    h['content-length'] = String(bytes.length);
    const res = new Respuesta();
    await handler(new Peticion(q.method(), h, bytes), res);
    await route.fulfill({ status: res.codigo, contentType: 'application/json', body: JSON.stringify(res.cuerpo ?? null) });
  });
  await ctx.addInitScript(d => { if (!localStorage.getItem('pipos4')) localStorage.setItem('pipos4', d); }, JSON.stringify(datos));
  const p = await ctx.newPage();
  await p.clock.setFixedTime(HOY);
  const errores = [];
  p.on('pageerror', e => errores.push(e.message));
  return { ctx, p, errores };
}
// Monta la semana con la app (sin gastar IA) y devuelve las filas de la semana.
async function montarSemana(p) {
  await p.goto('/#hoy');
  await p.locator('[data-act="entrenador.plan"]').first().click();
  await p.locator('.hoja [data-act="entrenador.crearPlan"][data-ia="0"]').click();
  await expect(p.locator('.dias-plan li').first()).toBeVisible();
}
const filas = p => p.locator('.dias-plan li').evaluateAll(l => l.map(li => li.textContent.replace(/\s+/g, ' ').trim()));
const juntos = l => l.filter(t => /Juntos ·/.test(t)).map(t => `${t.split(':')[0]} · ${/Juntos · (\w+)/.exec(t)[1]}`);

test('emparejar con un código, el mismo día y el mismo sitio en los dos móviles, y dejarlo', async ({ browser }) => {
  const v = await movil(browser, 'victor', [1, 3, 5]);
  const g = await movil(browser, 'virginia', [1, 3, 5, 6]);

  // ── Víctor crea el código ──
  await v.p.goto('/#perfil');
  await v.p.click('[data-act="perfil.grupo"][data-v="entreno"]');
  await v.p.click('[data-act="perfil.juntosCrear"]');
  await expect(v.p.locator('[data-juntos-estado]')).toContainText('esperando a que tu pareja');
  const enlace = await v.p.locator('#p-juntos-enlace').inputValue();
  expect(enlace).toMatch(/#juntos\/[2-9A-HJKMNP-Z]{12}$/);

  // ── Virginia entra por el enlace: la app pregunta antes ──
  await g.p.goto('/' + enlace.slice(enlace.indexOf('#')));
  await expect(g.p.locator('#vista')).toContainText('Se comparten los días y los lugares, y esos días el tipo de día');
  await g.p.click('[data-act="perfil.juntosEnlace"]');
  await expect(g.p.locator('[data-juntos-estado]')).toContainText('Esta semana juntos: lunes (gimnasio), miércoles (piscina), viernes (gimnasio).');

  // ── Los dos montan la semana ──
  await montarSemana(g.p);
  await montarSemana(v.p);
  const deEl = juntos(await filas(v.p)), deElla = juntos(await filas(g.p));
  expect(deEl).toEqual(['Lunes · Gimnasio', 'Miércoles · Piscina', 'Viernes · Gimnasio']);
  expect(deElla).toEqual(deEl);
  expect((await filas(g.p)).find(t => t.startsWith('Sábado'))).not.toMatch(/Juntos/);
  await expect(v.p.locator('#vista')).toContainText('Juntos · Gimnasio'); // «Hoy toca» del lunes

  // En el servidor, solo dos archivos cifrados (ni días ni lugares en claro).
  expect(blob.blobs.size).toBe(2);
  for (const b of blob.blobs.values()) expect(b.bytes.toString('utf8')).not.toMatch(/gym|piscina|victor|virginia/);

  // ── Víctor lo deja ──
  await v.p.goto('/#perfil');
  await v.p.click('[data-act="perfil.juntosSalir"]');
  await v.p.click('.hoja [data-r="1"]');
  await expect(v.p.locator('[data-act="perfil.juntosCrear"]')).toBeVisible();
  await v.p.goto('/#hoy');
  await expect(v.p.locator('.dias-plan')).not.toContainText('Juntos ·');

  // Virginia, al volver a abrir la app, entrena por su cuenta y se le dice.
  await g.p.reload();
  await expect(g.p.locator('.dias-plan')).not.toContainText('Juntos ·');
  await expect(g.p.locator('[data-juntos-aviso]')).toContainText('Tu pareja ha dejado de entrenar juntos');

  expect(v.errores).toEqual([]);
  expect(g.errores).toEqual([]);
  await v.ctx.close(); await g.ctx.close();
});
