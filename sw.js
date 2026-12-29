// Modo sin conexión de Pipos Fitness: caché inmutable por versión.
// - Cada VERSION tiene su propia caché y solo se llena en `install`, todo o nada: se descarga APP
//   entera, cada archivo se comprueba contra su huella (HUELLAS) y solo entonces se guarda. Si un
//   archivo falla o es de otro despliegue, la versión nueva no se instala y sigue la anterior entera.
// - En `fetch` se sirve desde la caché de la versión activa y NUNCA se reescribe: así no se mezclan
//   módulos viejos y nuevos. Lo que no está precargado va a la red sin guardarse. /api/* nunca se guarda.
// - Navegación: solo ./ y ./index.html reciben el index.html de la caché; cualquier otra URL del sitio
//   (p. ej. /LEEME.md o una ruta inventada) va a la red y no toca la caché.
// - La versión nueva espera hasta que la persona toca «Actualizar» (js/nucleo/version.js), salvo que
//   la versión activa sea de antes de este esquema (ver `install`).
// VERSION y HUELLAS las escribe `npm run version` (scripts/version.mjs): no las cambies a mano.
const VERSION = 'pipos-app-8814321fb7f9';
const PREFIJO = 'pipos-app-';
const DE_MAIN = ['elplan-v3.3.0', 'elplan-v3.3.0-ext'];
// También las de versiones antiguas de esta app (pipos-5.x.y…), que se borraban antes.
const esNuestra = k => k.startsWith(PREFIJO) || DE_MAIN.includes(k) || /^pipos-\d/.test(k);
// Huella de cada archivo de APP (la escribe también `npm run version`): la instalación solo acepta estos.
const HUELLAS = {
  './': 'sha256-vou/6zeDwtS/M79gFOe6QQkn5ZNbbfMoVfEKPi3RwFk=',
  './css/areas.css': 'sha256-ZzfU6KU7w/c5tUfsaTBCfqAoUQ9P+jMbXw61jQdPLug=',
  './css/componentes.css': 'sha256-bmSI+RXBicBquqCPWDgPR4dRx61wIYs4Ruan6wI6qlY=',
  './css/ejercicios.css': 'sha256-pPqlssCGyUQDuLK11WM2dbUmpGleib9zW3MPjQ4MIcM=',
  './css/comida.css': 'sha256-XwSxNhv2ukYtJab9YqI4YXlJN5fGb/LPR4mKejKn7xY=',
  './css/hoy.css': 'sha256-phdqfOiATecXsRRkBlgpCuEyqAKMsodzEdrcybMN51o=',
  './css/legado.css': 'sha256-RzLFY+MMiNeUeWPtB0q+xrQxN96mSCiAHGk4SOXJS/w=',
  './css/marco.css': 'sha256-xZjsnvPi7kLw2DKPvUNAZRcFu308vHyu2dRdLKKXBVc=',
  './css/perfil.css': 'sha256-EyeroG+EGCsedr0njc72OIn4KWD1OOeiQHBO3TmUhJs=',
  './css/progreso.css': 'sha256-p8Qp0eTBn5+l+yezBiia8f6BkeBeop3XZqfp6QLUBvM=',
  './css/sesion.css': 'sha256-w8Ueuld4VOKMTzOtAaiXvOJuC+ykbeCU4AY8DYVoi/Q=',
  './css/tokens.css': 'sha256-IZG2+xixbPt/bm4ziJtNQ9z5XjNjfwNrfv5EEn9zEuQ=',
  './fonts/instrument-sans.woff2': 'sha256-rk9YUt7Enho5JjLjCQhuZacfSGX9yMdsX2u2zxJx4AU=',
  './icons/icon-180.png': 'sha256-HL2I8vR+SqWC6lipjg6LtjomGLg7MFrjTv7eaCfJIrg=',
  './icons/icon-192.png': 'sha256-Be3AEg9cCiHRyF7d1KkWSPm2bX6RaxNejm+G6RmOrQg=',
  './icons/icon-32.png': 'sha256-ehKgJyadLbyf/YMOiUOBuFuH8i5nrcDo8UO7fO59SIc=',
  './icons/icon-512.png': 'sha256-032LUQv7ZkjxyypYS8HMoe7iN3WhjR5l2t4LidabtGQ=',
  './icons/icon.svg': 'sha256-sJzu6OtKFXuo/fIR4P5sSXUivY6OWsXJkeVRxMzZ8HM=',
  './icons/logo.svg': 'sha256-5zigwm3jcX26G6wTlAB+IViwYh0i6bnBGth9bvhdROE=',
  './icons/maskable-512.png': 'sha256-tdm98mEZRBgddtEiMnKlHmSGq8rylRfSma5jYNi27yE=',
  './index.html': 'sha256-vou/6zeDwtS/M79gFOe6QQkn5ZNbbfMoVfEKPi3RwFk=',
  './js/areas/ejercicios/buscador.js': 'sha256-dXJ7NSnIWHQf8Vm2yDQuDsr3K0u6F9WTDtPPoVTdy2w=',
  './js/areas/ejercicios/indice.js': 'sha256-R5Kr9OhCq3N8mpt+WJTg/uTqg3k9s3q63XAjzYwSNDI=',
  './js/areas/entrenador/alarma.js': 'sha256-d2If3mRw+E5z945eqNZMoyVIv0NXYsHjoEhsKcy3Lvo=',
  './js/areas/entrenador/checkin.js': 'sha256-6WSOVdKmSMqdZHNM3SlLAf/50k/YrLnHnucT4HeIQNI=',
  './js/areas/entrenador/dia.js': 'sha256-+t9S4w7egLzZs7wTp1EnXxz+jg6fWrE4JzEKdfV2iPw=',
  './js/areas/entrenador/dolor-alto.js': 'sha256-tEU1EMhgjerhZUOAYRAOyTWdSyBj5oWLAv+DfWsWnrA=',
  './js/areas/entrenador/entrenador.js': 'sha256-ft5x7UIQxH3dQQcBAipYyeGVsT1LVmRXZ0obRNOOoqg=',
  './js/areas/entrenador/ia.js': 'sha256-le+D7Qx4EFBPFF6GO1gq904pVQF2p/0VwzlYn0HCd1A=',
  './js/areas/entrenador/indice.js': 'sha256-+Ff2ASZKNNawWeEfxRpe7C3PQw6bnltEIs+e9l90gNI=',
  './js/areas/entrenador/juntos.js': 'sha256-H2P+3aFuuUex1VTvyWChvIW4ScL8cKtwMjc7jqt/SxE=',
  './js/areas/entrenador/esqueleto.js': 'sha256-HcjwRm8pow5Z2itttgdr1nz/8X3w/w4YSA3r12RgA6o=',
  './js/areas/entrenador/mias.js': 'sha256-B9R8GoWCaeGD2npDuW6z9zu3ZGzTK77WBo0CGuBHxgY=',
  './js/areas/entrenador/suelto.js': 'sha256-PKDheztnELJWJQaEivKdr4biSySHSRjYth8n+2cEabE=',
  './js/areas/entrenador/plan.js': 'sha256-uGfJdx2wy6H5Ak2rwXiibS1TC6d0Fd/XtiFlL6qfbfY=',
  './js/areas/entrenador/salud.js': 'sha256-Gp85Q7jOxsHJsG34HcVaYfLZaaBDuEzifRL36ukWeqA=',
  './js/areas/entrenador/validar.js': 'sha256-Cl6GguJn1PUXMOLWuwe4RJsLfb49Osg4YC9r2JpTcWs=',
  './js/areas/entrenador/volumen.js': 'sha256-AXWFGNhgZupbi3OJyEep/OteHVC3FLugYbmlncKOmSc=',
  './js/areas/hoy/indice.js': 'sha256-a0sgcetFrleEq28D1yI9pfH7rfUrk111zyKYlQhvoeo=',
  './js/areas/nutricion/apuntes.js': 'sha256-5Gdm8Oyj5+t2LNrUmuQi4FPyi1/ZI2kR/s2ID/ZTOb4=',
  './js/areas/nutricion/comun.js': 'sha256-ANykjo1VcSsGS9oR0LGWsKciCw/0i3IvpQN7QmCI/T0=',
  './js/areas/nutricion/energia.js': 'sha256-x69QH24cQONZhRVdTusG+YzMlLFn3TdCf2YLkoE0mSo=',
  './js/areas/nutricion/forma.js': 'sha256-fkejl9S0yr/QdO69L4JsnAwMvnwoh05+KmLZiWqCUU4=',
  './js/areas/nutricion/ia.js': 'sha256-iKGHYLUYd60dXWA7qUuZk5V7ao7LOvzss/d1jh7D1lk=',
  './js/areas/nutricion/indice.js': 'sha256-gVL5nxppX4avr75szPYUmOjvRxyLSEZ8DIGr5eAjC7c=',
  './js/areas/nutricion/juntos.js': 'sha256-sRaU9en3VWiP4PoidS75HL708QgINvbczLAkTqS2yEk=',
  './js/areas/nutricion/motor.js': 'sha256-FlPP2xCYO1rLhQ2smqk7ZZOhxTyeFdEbCQyXCSBnmgI=',
  './js/areas/nutricion/propuesta.js': 'sha256-6P1GpPrNNw+vwlOg+1+zK79oMLQ3WQ5jNSxBRWDtvvU=',
  './js/areas/nutricion/recetario.js': 'sha256-gkvw0uaJ1Wh9VWk6ymrGGfczh23kTfdf2vf7jboQN1w=',
  './js/areas/nutricion/tupper.js': 'sha256-B4ORcnqT6ROThY0/s/O1cKDvQO2B4W9P/i1rF73/OUk=',
  './js/areas/perfil/bienvenida.js': 'sha256-74iHlxHIchZ/mXqGTclesC4vciyODevkRZpkJZM8fEE=',
  './js/areas/perfil/controles.js': 'sha256-M4Icxw+VjGICuN+wmFc0YzmxcecNSHJpVd9QhsROu5U=',
  './js/areas/perfil/editor.js': 'sha256-GJa9e4b4eP6EkUGqNjrOBMKE4uNsahKrhtWBNOihido=',
  './js/areas/perfil/grupo.js': 'sha256-8rlIKOTem3gR5rcd8x8tucMLYRG6X/RwRiFJDoW1L38=',
  './js/areas/perfil/indice.js': 'sha256-0pa2sJSR2OyGZZLnam4ljTT9zxbAjfjBvlC/9zQ7ncI=',
  './js/areas/perfil/juntos.js': 'sha256-8jNdMFCrorZUgvyDv8x112bp48ZHToicL6Nn+xdQNeg=',
  './js/areas/perfil/nube.js': 'sha256-VEopaGL7a80KV07vpn5+FqwCjpJKgPvL3/ZIO6E6/dc=',
  './js/areas/perfil/salud.js': 'sha256-MCWqy2QiQ2pJc36Nuw/6+UWn5hBFmtRJoKzCZ0IjWLo=',
  './js/areas/progreso/analisis.js': 'sha256-6gjmIMS98HofHNVhf/7GzYW+GV55p6AjAmnPYVCsa7E=',
  './js/areas/progreso/graficos.js': 'sha256-weMU/+4X+ykly+fV7cIQqh/Vc/Aq1vSblMvNbHn7kXk=',
  './js/areas/progreso/indice.js': 'sha256-+oX5g4vB3WUuZn+x97Jv3wYVSrNSHGVuhStpsHCZY50=',
  './js/areas/progreso/rangos.js': 'sha256-KNHLl0I8ZoDDvBYFqzYezyKnIJwoa2OiTG+4zcwAolo=',
  './js/areas/sesion/indice.js': 'sha256-UZZx9jlozh43/hgms+cPj+L7Nc8kC9CN/hHseFI/W/Y=',
  './js/areas/sesion/pitidos.js': 'sha256-HLh6MF4/cReIeb7GaxomTJhYcbMh1ZJwK30Wll/h22s=',
  './js/areas/sesion/temporizador.js': 'sha256-CxYnVA63CCEeaCvYN7A/Qa0hv9H4iCNpn1DYMdGuWn0=',
  './js/arranque.js': 'sha256-2iwbs+O2CYryuzDHDxHoQSlWcfn/05EZT91sLqLTQN0=',
  './js/aspecto/movimiento.js': 'sha256-1hBZ7vMNHZpytod7rnPGR5s+ZCGC6D/ebHcQzChHz2Q=',
  './js/aspecto/vida.js': 'sha256-sdljBtKdHRg3T/2wRrW3RL0pt6/rziyIxmcHigkFPfU=',
  './js/datos/alimentos.js': 'sha256-+SrV+lssCkoMSEzB5Ev/Wpk4XyPOfk3YGdKFoHxZ/F4=',
  './js/datos/constantes.js': 'sha256-hvyI3UHO1/6EGmoJCWbdMmtFnX3oxrMLn1U7dYMTeXE=',
  './js/datos/ejercicios.js': 'sha256-XoooAa7jFkRi90iZr24sXi7DfGAgM4hjmebjQ2KpRP0=',
  './js/datos/lesiones.js': 'sha256-EUTHi70/dUkKwir/veKkW/CRLyyWU/sjOgqsORNEJvY=',
  './js/datos/palabras.js': 'sha256-uNIKPRAkULGKC90yvFVDChjrk/Xymx0tBE8BuAulTF0=',
  './js/datos/recetas.js': 'sha256-TKcwMyLDtU1WzNAPhxVM+ESgLDV1FeNbPqCyxc3HAGI=',
  './js/main.js': 'sha256-dxQ0E71gImpi2nJoUttkoE66RZq9fD1x7XNIO52azdU=',
  './js/modo.js': 'sha256-KtWAcRPLnwKfnfFrMfubMso+m1Dn53hN9tf3NVH+86g=',
  './js/nucleo/api.js': 'sha256-bPXLZ1IFWWjEctkMyHDDnL8v03q7jc+7DR5e3eG2+tU=',
  './js/nucleo/copia.js': 'sha256-6Zgsza/dK2y/nRHeWuSl5yjpiVGNYAYo5XbQXyvBzlA=',
  './js/nucleo/espejo.js': 'sha256-5xazJbo5qKu+7HFH84IqumPb2W5HiHFd4gKgkxFGjCY=',
  './js/nucleo/estado.js': 'sha256-IHAZ1olIGhMBq4245INk/vufEwk6z6ukBAgZ1tsdaqg=',
  './js/nucleo/migracion.js': 'sha256-KU2w3gp99EJQ2i+nP4fZjKihPDMFPybH6i/JMKhZhs0=',
  './js/nucleo/modelo.js': 'sha256-X08KG8A9DdtD5rmCq6vGrMUjDCUodXcbYEgi8Z+jUb8=',
  './js/nucleo/normalizar.js': 'sha256-5bi+Jq1t04aXtLdmICKYVwiDpSbRWxQuvpIJa/D9Ai0=',
  './js/nucleo/persona.js': 'sha256-NQaWvCLH4tua5f5lAq8DmAxSUFLxpphvDqaN4KoDzR0=',
  './js/nucleo/rescate.js': 'sha256-tddBcWF4YWaNpCjwUVbkdCqcJJqx4cwc8cl47QyAjlk=',
  './js/nucleo/router.js': 'sha256-+6PmHMap+ovhsvlM6v05KDA/L8vOz3D7NkQoitd2JE0=',
  './js/nucleo/ui.js': 'sha256-ME+r7baPm2D/CuYAJYwUNXuOSWya/pDqkZ51sE0qhmA=',
  './js/nucleo/version.js': 'sha256-QQxfwmXHi8HHnUizXCD0pKzZmiZBlcrt/UKYP7c2hmk=',
  './js/reglas/ayudante.js': 'sha256-blJ2Q1WEBWS1VYu7LGuDo3/4UtUZEvDwm3EUeco6VRE=',
  './js/reglas/catalogo.js': 'sha256-7eeBu/Ng+7Xx+9hcCfbmuYUQZGYODjtlvUmbxXow6FE=',
  './js/reglas/contexto.js': 'sha256-bDyZfp9faLhmsD6IYTYerRSD/18QHEUvd7u0T9C/DLI=',
  './js/reglas/juntos.js': 'sha256-bnvq9YyAYS//THYcYmaYmdTkZQC2Zb0GOBDhHw0Y3Rc=',
  './js/reglas/progresion.js': 'sha256-iSSnOnfq2idDt2MWFQBDdmAqTY6/qrejgFW48fNzUkY=',
  './manifest.webmanifest': 'sha256-wbazL0HrW7ibusPgoPL8ZPKrzfnGp5IV64swKL6tFhs=',
};
const APP = [
  './',
  './css/areas.css',
  './css/componentes.css',
  './css/ejercicios.css',
  './css/comida.css',
  './css/hoy.css',
  './css/legado.css',
  './css/marco.css',
  './css/perfil.css',
  './css/progreso.css',
  './css/sesion.css',
  './css/tokens.css',
  './fonts/instrument-sans.woff2',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-32.png',
  './icons/icon-512.png',
  './icons/icon.svg',
  './icons/logo.svg',
  './icons/maskable-512.png',
  './index.html',
  './js/areas/ejercicios/buscador.js',
  './js/areas/ejercicios/indice.js',
  './js/areas/entrenador/alarma.js',
  './js/areas/entrenador/checkin.js',
  './js/areas/entrenador/dia.js',
  './js/areas/entrenador/dolor-alto.js',
  './js/areas/entrenador/entrenador.js',
  './js/areas/entrenador/ia.js',
  './js/areas/entrenador/indice.js',
  './js/areas/entrenador/juntos.js',
  './js/areas/entrenador/esqueleto.js',
  './js/areas/entrenador/mias.js',
  './js/areas/entrenador/suelto.js',
  './js/areas/entrenador/plan.js',
  './js/areas/entrenador/salud.js',
  './js/areas/entrenador/validar.js',
  './js/areas/entrenador/volumen.js',
  './js/areas/hoy/indice.js',
  './js/areas/nutricion/apuntes.js',
  './js/areas/nutricion/comun.js',
  './js/areas/nutricion/energia.js',
  './js/areas/nutricion/forma.js',
  './js/areas/nutricion/ia.js',
  './js/areas/nutricion/indice.js',
  './js/areas/nutricion/juntos.js',
  './js/areas/nutricion/motor.js',
  './js/areas/nutricion/propuesta.js',
  './js/areas/nutricion/recetario.js',
  './js/areas/nutricion/tupper.js',
  './js/areas/perfil/bienvenida.js',
  './js/areas/perfil/controles.js',
  './js/areas/perfil/editor.js',
  './js/areas/perfil/grupo.js',
  './js/areas/perfil/indice.js',
  './js/areas/perfil/juntos.js',
  './js/areas/perfil/nube.js',
  './js/areas/perfil/salud.js',
  './js/areas/progreso/analisis.js',
  './js/areas/progreso/graficos.js',
  './js/areas/progreso/indice.js',
  './js/areas/progreso/rangos.js',
  './js/areas/sesion/indice.js',
  './js/areas/sesion/pitidos.js',
  './js/areas/sesion/temporizador.js',
  './js/arranque.js',
  './js/aspecto/movimiento.js',
  './js/aspecto/vida.js',
  './js/datos/alimentos.js',
  './js/datos/constantes.js',
  './js/datos/ejercicios.js',
  './js/datos/lesiones.js',
  './js/datos/palabras.js',
  './js/datos/recetas.js',
  './js/main.js',
  './js/modo.js',
  './js/nucleo/api.js',
  './js/nucleo/copia.js',
  './js/nucleo/espejo.js',
  './js/nucleo/estado.js',
  './js/nucleo/migracion.js',
  './js/nucleo/modelo.js',
  './js/nucleo/normalizar.js',
  './js/nucleo/persona.js',
  './js/nucleo/rescate.js',
  './js/nucleo/router.js',
  './js/nucleo/ui.js',
  './js/nucleo/version.js',
  './js/reglas/ayudante.js',
  './js/reglas/catalogo.js',
  './js/reglas/contexto.js',
  './js/reglas/juntos.js',
  './js/reglas/progresion.js',
  './manifest.webmanifest',
];

// Huella SHA-256 (base64) de un cuerpo, en el formato de HUELLAS ('sha256-…').
async function huella(cuerpo) {
  const b = new Uint8Array(await crypto.subtle.digest('SHA-256', cuerpo));
  let txt = '';
  for (const x of b) txt += String.fromCharCode(x);
  return 'sha256-' + btoa(txt);
}

// Descarga APP entera y comprueba cada archivo contra HUELLAS antes de guardar nada. Si un archivo no
// llega o no es el de esta versión (p. ej. un despliegue nuevo a mitad de la descarga), falla todo.
async function precargar() {
  const descargas = await Promise.all(APP.map(async u => {
    // `no-cache`: revalida con el servidor (ETag) para no meter un archivo viejo de la caché HTTP.
    const r = await fetch(new Request(u, { cache: 'no-cache' }));
    if (!r.ok) throw new Error(`Precarga: ${u} respondió ${r.status}`);
    const cuerpo = await r.clone().arrayBuffer();
    let bueno = (await huella(cuerpo)) === HUELLAS[u];
    // index.html: vale también si lleva la meta de esta VERSION (Vercel inyecta su barra en las vistas previas).
    if (!bueno && (u === './' || u === './index.html')) bueno = new TextDecoder().decode(cuerpo).includes(`<meta name="pipos-version" content="${VERSION}">`);
    if (!bueno) throw new Error(`Precarga: ${u} no es el de ${VERSION}`);
    return [u, r];
  }));
  const c = await caches.open(VERSION);
  try {
    for (const [u, r] of descargas) await c.put(u, r);
  } catch (err) {
    await caches.delete(VERSION); // no deja una caché a medias
    throw err;
  }
}

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    await precargar();
    // Si la versión activa es de antes de este esquema (la de `main` o una vista previa con la caché que
    // se reescribía), no hay una versión coherente que conservar: la nueva entra ya.
    const otras = (await caches.keys()).filter(k => k.startsWith(PREFIJO) && k !== VERSION);
    if (!otras.length) await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    // Borra las demás cachés de ESTA app: las versiones anteriores y las de `main` (elplan-v3.3.0 y su -ext de
    // fuentes y miniaturas de YouTube, que ya no se guardan). Nunca otras: en un origen compartido (GitHub Pages,
    // benevi.github.io) puede haber más apps con sus propias cachés.
    for (const k of await caches.keys()) if (k !== VERSION && esNuestra(k)) await caches.delete(k);
    await self.clients.claim();
    // Avisa a todas las pestañas: las que tienen código de otra versión se recargan (js/nucleo/version.js).
    try { new BroadcastChannel('pipos-version').postMessage({ tipo: 'activada', version: VERSION }); } catch { /* sin BroadcastChannel */ }
  })());
});

self.addEventListener('message', e => {
  const tipo = e.data && e.data.tipo;
  if (tipo === 'actualizar') self.skipWaiting();
  if (tipo === 'version' && e.ports && e.ports[0]) e.ports[0].postMessage({ version: VERSION });
});

const BASE = new URL('./', location).pathname;
// Rutas de la app: solo ./ y ./index.html (las vistas van con #). Otra ruta no puede recibir index.html:
// sus rutas relativas (css/, js/) apuntarían a otro sitio.
const esRutaDeApp = ruta => ruta === BASE || ruta === BASE + 'index.html';

async function desdeCache(clave, peticion) {
  const c = await caches.open(VERSION);
  const guardado = await c.match(clave, { ignoreSearch: true });
  return guardado || fetch(peticion); // fuera de la precarga: red, sin guardar
}

self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  if (url.searchParams.has('comprobar-red')) return; // js/arranque.js mira si la red sirve de verdad
  if (req.mode === 'navigate') {
    if (esRutaDeApp(url.pathname)) e.respondWith(desdeCache('./index.html', req));
    return; // otra página del sitio: directa a la red, sin tocar la caché
  }
  e.respondWith(desdeCache(req, req));
});
