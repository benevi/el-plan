// Entrenar juntos: el código se lee también del mensaje entero que llega al compartir, y «Comprobar ahora» no dice
// «al día» si el móvil de la pareja aún no se ha conectado (incidencia del 28-12-2026). C-JUNTOS-2.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { modulo } from './ayuda/comun.mjs';

const JM = await import(modulo('js/areas/entrenador/juntos.js'));
const c = JM.codigoNuevo();
const bonito = JM.codigoBonito(c);

test('leerCodigo: el mensaje de «Compartir» pegado entero, con o sin enlace', () => {
  assert.equal(JM.leerCodigo(`Código para entrenar juntos: ${bonito}`), c);
  assert.equal(JM.leerCodigo(`Código para entrenar juntos: ${bonito} https://el-plan-six.vercel.app/#juntos/${c}`), c);
  assert.equal(JM.leerCodigo(`Código para entrenar juntos: ${bonito}.`), c);
  assert.equal(JM.leerCodigo(bonito.toLowerCase()), c);
  assert.equal(JM.leerCodigo(`Código para entrenar juntos:\n${c}`), c);
  assert.equal(JM.leerCodigo(`  ${bonito.replace(/-/g, ' ')}  `), c);
});

test('leerCodigo: nunca saca un código de dentro de las palabras del texto', () => {
  assert.equal(JM.leerCodigo('Código para entrenar juntos'), '');
  assert.equal(JM.leerCodigo('ENTRENARJUNTOS'), '');
  assert.equal(JM.leerCodigo('hola'), '');
  assert.equal(JM.leerCodigo('Para entrenar juntos usa este código'), '');
  assert.equal(JM.leerCodigo('PARA ENTRENAR JUNTOS'), '');
  assert.equal(JM.leerCodigo(`https://x/#juntos/ABCD`), '');
});
