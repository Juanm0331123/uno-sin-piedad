import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ErrorDeJuego, Velada } from '../velada.js';

const falla = (hacer, texto) => assert.throws(hacer, (e) => e instanceof ErrorDeJuego && texto.test(e.message));
const noche = (...nombres) => {
  const v = new Velada({ rapidez: 1e5 });
  return [v, ...nombres.map((n) => { const p = v.entrar(n); p.conexiones = 1; return p; })];
};
const queGane = (v, id) => { v.mesa.parar(); v.mesa.gana(v.mesa.de(id), false); v.mesa.parar(); v.termino(); clearTimeout(v.reloj); };

test('los nombres no se repiten y el puesto se puede pasar a otro aparato', () => {
  const [v, ana] = noche('Ana');
  falla(() => v.entrar(' ANÁ '), /Ya hay alguien/);
  falla(() => v.entrar('x'), /2 letras/);
  const antes = ana.clave;
  v.liberar(ana.id);
  assert.equal(v.entrar('ana'), ana);
  assert.notEqual(ana.clave, antes);
});

test('con inscripción solo juegan los que pagaron y el premio es la suma', () => {
  const [v, ana, beto, caro] = noche('Ana', 'Beto', 'Caro');
  v.configurar({ valor: 2000 });
  falla(() => v.empezar(), /pago/);
  v.pagar(ana.id, true);
  v.pagar(beto.id, true);
  falla(() => v.configurar({ valor: 5000 }), /pagos marcados/);
  falla(() => v.sumarDeLaCasa(), /inscripción/);
  v.empezar();
  v.mesa.parar();
  assert.equal(v.vista().pozo, 4000);
  assert.deepEqual(v.mesa.jugadores.map((j) => j.nombre).sort(), ['Ana', 'Beto']);
  falla(() => v.enMesa(caro), /No estás jugando/);
  queGane(v, ana.id);
  assert.equal(v.estado, 'podio');
  assert.equal(v.podio.premio, 4000);
  v.otra();
  assert.equal(ana.pagado, false, 'después de entregar el premio se cobra de nuevo');
});

test('cortar una mano sin campeón conserva los pagos', () => {
  const [v, ana, beto] = noche('Ana', 'Beto');
  v.configurar({ valor: 1000 });
  [ana, beto].forEach((p) => v.pagar(p.id, true));
  v.empezar();
  v.otra();
  assert.deepEqual([v.estado, ana.pagado, v.pozo()], ['sala', true, 2000]);
});

test('por puntos se juegan manos hasta llegar a la meta y el que reparte va rotando', () => {
  const [v, ana, beto] = noche('Ana', 'Beto', 'Caro');
  v.configurar({ meta: 500 });
  v.empezar();
  assert.equal(v.mesa.reparte, 0);
  queGane(v, ana.id);
  assert.equal(v.estado, 'cierre');
  assert.ok(ana.puntos > 0);
  const tarde = v.entrar('Tarde');
  tarde.conexiones = 1;
  v.seguir();
  assert.equal(v.mesa.reparte, 1);
  assert.ok(v.mesa.de(tarde.id), 'quien llega tarde entra en la mano siguiente');
  beto.puntos = 495;
  queGane(v, beto.id);
  assert.equal(v.estado, 'podio');
  assert.equal(v.podio.nombre, 'Beto');
  assert.equal(beto.cinturones, 1);
});

test('al ring suben hasta 12 y los de la casa completan la mesa', () => {
  const [v] = noche('Ana');
  for (let i = 0; i < 11; i++) v.sumarDeLaCasa();
  falla(() => v.sumarDeLaCasa(), /hasta 12/);
  v.entrar('Trece');
  falla(() => v.empezar(), /hasta 12/);
});

test('la mano de quien se va la termina la casa', () => {
  const [v, ana] = noche('Ana', 'Beto');
  v.empezar();
  v.quitar(ana.id);
  assert.equal(v.mesa.de(ana.id).casa, true);
  v.mesa.parar();
});

test('las reacciones tienen freno y los objetos piden a quién', () => {
  const [v, ana, beto] = noche('Ana', 'Beto');
  const llegaron = [];
  v.alReaccionar = (lote) => llegaron.push(...lote);
  falla(() => v.reaccionar(ana, { tipo: 'emoji', cual: 'nada' }), /no existe/);
  v.empezar();
  v.mesa.parar();
  falla(() => v.reaccionar(ana, { tipo: 'objeto', cual: 'tomate' }), /a quién/);
  v.rapidez = 1;
  v.reaccionar(ana, { tipo: 'objeto', cual: 'tomate', para: beto.id });
  falla(() => v.reaccionar(ana, { tipo: 'objeto', cual: 'silla', para: beto.id }), /Espera/);
  for (let i = 0; i < 40; i++) v.reaccionar(beto, { tipo: 'emoji', cual: '1f525' });
  assert.ok(v.lote.length <= 13);
  clearTimeout(v.envio);
});

test('el respaldo guarda la velada con la mano en curso, sin datos de conexión', () => {
  const [v, ana] = noche('Ana', 'Beto');
  v.configurar({ meta: 1000, tiempo: 45 });
  v.empezar();
  v.mesa.parar();
  const otra = new Velada({ rapidez: 1e5 });
  otra.restaurar(JSON.parse(JSON.stringify(v.aJSON())));
  clearTimeout(otra.reloj);
  assert.deepEqual([otra.estado, otra.meta, otra.tiempo, otra.personas.size], ['mano', 1000, 45, 2]);
  assert.deepEqual(otra.mesa.de(ana.id).mano, v.mesa.de(ana.id).mano);
  assert.equal(otra.porClave(ana.clave).conexiones, 0);
  assert.ok(!JSON.stringify(otra.vista()).includes(ana.clave));
});
