import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ErrorDeJuego, Mesa, cajasPara } from '../mesa.js';
import { COLORES, explica, leer, mazo, sirve } from '../publico/cartas.js';

const falla = (hacer, texto) => assert.throws(hacer, (e) => e instanceof ErrorDeJuego && texto.test(e.message));
let copia = 100;
const una = (clave) => `${clave}.${copia++}`;
const varias = (n, clave) => Array.from({ length: n }, () => una(clave));

// Arma una mesa ya empezada: las manos, lo que hay encima y lo que sigue en la pila.
function mesaCon(manos, { tope = 'rojo-5', pila = [], turno = 0, castigo = null } = {}) {
  const mesa = new Mesa({ jugadores: Object.keys(manos).map((id) => ({ id, nombre: id })), tiempo: 0, rapidez: 1000 });
  mesa.jugadores.forEach((j) => { j.mano = manos[j.id].map(una); });
  mesa.tiradas = [una(tope)];
  mesa.color = leer(mesa.tope).color;
  mesa.pila = [...varias(60, 'azul-1'), ...pila.map(una).reverse()];
  Object.assign(mesa, { turno, castigo, fase: 'turno', desde: 0 });
  return mesa;
}
const carta = (mesa, id, clave) => mesa.de(id).mano.find((c) => leer(c).clave === clave);
const pone = (mesa, id, clave, datos = {}) => { mesa.desde = 0; mesa.jugar(id, { carta: carta(mesa, id, clave), ...datos }); mesa.parar(); };
const toma = (mesa, id) => { mesa.desde = 0; mesa.tomar(id); mesa.parar(); };
const claves = (mesa, id) => mesa.de(id).mano.map((c) => leer(c).clave).sort();
const cuantas = (mesa) => mesa.jugadores.map((j) => j.mano.length);
const relleno = ['verde-1', 'verde-2', 'verde-3'];

test('el mazo trae las 168 cartas de la caja, sin repetir ninguna', () => {
  const cartas = mazo(), por = (f) => cartas.map(leer).filter(f).length;
  assert.equal(cartas.length, 168);
  assert.equal(new Set(cartas).size, 168);
  assert.equal(por((c) => c.tipo === 'numero'), 80);
  assert.equal(por((c) => c.comodin), 24);
  for (const color of COLORES) assert.equal(por((c) => c.color === color), 36);
  const tipos = { salta: 12, reversa: 12, mas2: 12, tira: 12, mas4: 8, todos: 8, reversa4: 8, mas6: 4, mas10: 4, ruleta: 8 };
  for (const [tipo, n] of Object.entries(tipos)) assert.equal(por((c) => c.tipo === tipo), n, tipo);
  assert.equal(new Set(mazo(2)).size, 336);
  assert.deepEqual([2, 6, 7, 12].map(cajasPara), [1, 1, 2, 2]);
});

test('se reparten 7 y la primera carta de la mesa siempre es un número', () => {
  for (let i = 0; i < 60; i++) {
    const mesa = new Mesa({ jugadores: ['a', 'b', 'c'].map((id) => ({ id, nombre: id })), reparte: i % 3, rapidez: 1000 });
    mesa.empezar();
    mesa.parar();
    assert.deepEqual(cuantas(mesa), [7, 7, 7]);
    assert.equal(leer(mesa.tope).tipo, 'numero');
    assert.equal(mesa.color, leer(mesa.tope).color);
    assert.equal(mesa.turno, (i + 1) % 3);
    assert.equal(mesa.pila.length + mesa.tiradas.length + 21, 168);
  }
});

test('coincide por color, número o símbolo, y el comodín siempre entra', () => {
  const cancha = { tope: 'rojo-5.0', color: 'rojo', castigo: null };
  for (const si of ['rojo-9.0', 'azul-5.0', 'rojo-salta.0', 'negra-mas10.0', 'negra-ruleta.0']) assert.ok(sirve(si, cancha), si);
  for (const no of ['azul-9.0', 'verde-salta.0']) assert.ok(!sirve(no, cancha), no);
  assert.ok(sirve('azul-salta.0', { tope: 'rojo-salta.0', color: 'rojo', castigo: null }));
  // Sobre un comodín manda el color escogido, no el símbolo.
  assert.ok(!sirve('azul-mas4.0', { tope: 'negra-reversa4.0', color: 'rojo', castigo: null }));
});

test('no se juega fuera de turno, ni una carta que no sirve, ni una ajena', () => {
  const mesa = mesaCon({ a: ['azul-9', 'rojo-1'], b: ['rojo-2', 'rojo-3'] });
  falla(() => pone(mesa, 'b', 'rojo-2'), /turno/);
  falla(() => pone(mesa, 'a', 'azul-9'), /no coincide/);
  falla(() => mesa.jugar('a', { carta: carta(mesa, 'b', 'rojo-2') }), /ya no la tienes/);
  falla(() => mesa.jugar('a', {}), /ya no la tienes/);
  falla(() => toma(mesa, 'a'), /una carta que sirve/);
});

test('sin carta que sirva se toma hasta que salga una, y esa se juega', () => {
  const mesa = mesaCon({ a: ['azul-9', 'azul-8'], b: relleno }, { pila: ['verde-4', 'amarillo-3', 'rojo-6', 'rojo-1'] });
  toma(mesa, 'a');
  assert.equal(mesa.fase, 'forzada');
  assert.equal(leer(mesa.forzada).clave, 'rojo-6');
  assert.equal(mesa.de('a').mano.length, 5);
  mesa.desde = 0;
  falla(() => mesa.jugar('a', { carta: mesa.de('a').mano[0] }), /carta que tomaste/);
  pone(mesa, 'a', 'rojo-6');
  assert.equal(leer(mesa.tope).clave, 'rojo-6');
  assert.equal(mesa.actual.id, 'b');
});

test('los castigos se apilan con igual o mayor valor, de cualquier color', () => {
  const mesa = mesaCon({ a: ['rojo-mas4', ...relleno], b: ['azul-mas2', 'negra-mas6', ...relleno], c: ['azul-mas4', 'negra-mas10', ...relleno], d: relleno });
  pone(mesa, 'a', 'rojo-mas4');
  falla(() => pone(mesa, 'b', 'azul-mas2'), /apilar una carta de \+4/);
  pone(mesa, 'b', 'negra-mas6', { color: 'verde' });
  falla(() => pone(mesa, 'c', 'azul-mas4'), /apilar una carta de \+6/);
  pone(mesa, 'c', 'negra-mas10', { color: 'azul' });
  assert.deepEqual(mesa.castigo, { total: 20, valor: 10 });
  assert.equal(mesa.actual.id, 'd');
  toma(mesa, 'd');
  assert.equal(mesa.de('d').mano.length, 23);
  assert.equal(mesa.castigo, null);
  assert.equal(mesa.actual.id, 'a', 'quien toma el castigo pierde el turno');
  assert.equal(mesa.color, 'azul');
});

test('con castigo encima no vale una carta del mismo color que no sea de tomar', () => {
  const mesa = mesaCon({ a: ['rojo-mas2', ...relleno], b: ['rojo-9', 'negra-ruleta', ...relleno] });
  pone(mesa, 'a', 'rojo-mas2');
  falla(() => pone(mesa, 'b', 'rojo-9'), /apilar/);
  falla(() => pone(mesa, 'b', 'negra-ruleta'), /apilar/);
});

test('con 25 cartas hay nocaut, y sus cartas esperan a la próxima barajada', () => {
  const mesa = mesaCon({ a: ['negra-mas10', ...relleno], b: Array(15).fill('verde-1'), c: relleno });
  pone(mesa, 'a', 'negra-mas10', { color: 'rojo' });
  toma(mesa, 'b');
  assert.equal(mesa.de('b').fuera, true);
  assert.equal(mesa.aparte.length, 25);
  assert.equal(mesa.actual.id, 'c');
  assert.notEqual(mesa.fase, 'fin');
  const justo = mesaCon({ a: ['negra-mas10', ...relleno], b: Array(14).fill('verde-1'), c: relleno });
  pone(justo, 'a', 'negra-mas10', { color: 'rojo' });
  toma(justo, 'b');
  assert.equal(justo.de('b').fuera, false, 'con 24 sigue en pie');
});

test('si todos los demás caen, gana el que queda en pie', () => {
  const mesa = mesaCon({ a: ['negra-mas10', ...relleno], b: Array(20).fill('verde-1') });
  pone(mesa, 'a', 'negra-mas10', { color: 'rojo' });
  toma(mesa, 'b');
  assert.equal(mesa.fase, 'fin');
  assert.deepEqual([mesa.final.ganador, mesa.final.nocaut, mesa.final.puntos], ['a', true, 250]);
});

test('tomando hasta que salga también se cae al llegar a 25', () => {
  const mesa = mesaCon({ a: Array(20).fill('azul-9'), b: relleno, c: relleno }, { pila: Array(10).fill('verde-4') });
  toma(mesa, 'a');
  assert.equal(mesa.de('a').fuera, true);
  assert.equal(mesa.aparte.length, 25);
  assert.equal(mesa.actual.id, 'b');
});

test('salta, salta a todos y reversa', () => {
  const manos = () => ({ a: ['rojo-salta', 'rojo-todos', 'rojo-reversa', ...relleno], b: relleno, c: relleno, d: relleno });
  let mesa = mesaCon(manos());
  pone(mesa, 'a', 'rojo-salta');
  assert.equal(mesa.actual.id, 'c');
  mesa = mesaCon(manos());
  pone(mesa, 'a', 'rojo-todos');
  assert.equal(mesa.actual.id, 'a');
  mesa = mesaCon(manos());
  pone(mesa, 'a', 'rojo-reversa');
  assert.equal(mesa.actual.id, 'd');
});

test('entre dos, la reversa da otro turno y la reversa toma 4 le cae a quien la pone', () => {
  let mesa = mesaCon({ a: ['rojo-reversa', ...relleno], b: relleno });
  pone(mesa, 'a', 'rojo-reversa');
  assert.equal(mesa.actual.id, 'a');
  mesa = mesaCon({ a: ['negra-reversa4', 'azul-mas4', ...relleno], b: relleno });
  pone(mesa, 'a', 'negra-reversa4', { color: 'verde' });
  assert.deepEqual([mesa.actual.id, mesa.castigo.total], ['a', 4]);
  pone(mesa, 'a', 'azul-mas4');
  assert.deepEqual([mesa.actual.id, mesa.castigo.total], ['b', 8], 'apilando se la devuelve al otro');
  mesa = mesaCon({ a: ['negra-reversa4', ...relleno], b: relleno });
  pone(mesa, 'a', 'negra-reversa4', { color: 'verde' });
  toma(mesa, 'a');
  assert.deepEqual([cuantas(mesa), mesa.actual.id], [[7, 3], 'b']);
});

test('entre varios, la reversa toma 4 le cae al de atrás', () => {
  const mesa = mesaCon({ a: ['negra-reversa4', ...relleno], b: relleno, c: relleno });
  pone(mesa, 'a', 'negra-reversa4', { color: 'verde' });
  assert.deepEqual([mesa.actual.id, mesa.sentido, mesa.castigo.total], ['c', -1, 4]);
});

test('el 7 cambia la mano con quien se escoja', () => {
  const mesa = mesaCon({ a: ['rojo-7', 'azul-1', 'azul-2'], b: relleno, c: ['amarillo-1', 'amarillo-2', 'amarillo-3', 'amarillo-4'] });
  falla(() => pone(mesa, 'a', 'rojo-7'), /con quién/);
  falla(() => pone(mesa, 'a', 'rojo-7', { con: 'a' }), /con quién/);
  pone(mesa, 'a', 'rojo-7', { con: 'c' });
  assert.deepEqual(claves(mesa, 'a'), ['amarillo-1', 'amarillo-2', 'amarillo-3', 'amarillo-4']);
  assert.deepEqual(claves(mesa, 'c'), ['azul-1', 'azul-2']);
  assert.equal(mesa.actual.id, 'b');
});

test('el 0 pasa todas las manos en el sentido del juego y se salta a los caídos', () => {
  const manos = { a: ['rojo-0', 'azul-1'], b: ['azul-2', 'azul-2'], c: ['azul-3', 'azul-3', 'azul-3'], d: ['azul-4', 'azul-4', 'azul-4', 'azul-4'] };
  let mesa = mesaCon(manos);
  pone(mesa, 'a', 'rojo-0');
  assert.deepEqual(['a', 'b', 'c', 'd'].map((id) => claves(mesa, id)[0]), ['azul-4', 'azul-1', 'azul-2', 'azul-3']);
  mesa = mesaCon(manos);
  mesa.sentido = -1;
  Object.assign(mesa.de('c'), { fuera: true, mano: [] });
  pone(mesa, 'a', 'rojo-0');
  assert.deepEqual(['a', 'b', 'd'].map((id) => claves(mesa, id)[0]), ['azul-2', 'azul-4', 'azul-1']);
});

test('tira un color bota todas las de ese color y quedan debajo', () => {
  const mesa = mesaCon({ a: ['rojo-tira', 'rojo-1', 'rojo-mas4', 'rojo-tira', 'azul-1', 'negra-mas6'], b: relleno });
  pone(mesa, 'a', 'rojo-tira');
  assert.deepEqual(claves(mesa, 'a'), ['azul-1', 'negra-mas6']);
  assert.equal(leer(mesa.tope).clave, 'rojo-tira');
  assert.equal(mesa.tiradas.length, 5);
  assert.equal(mesa.castigo, null, 'las botadas no hacen nada');
  const ultima = mesaCon({ a: ['rojo-tira', 'rojo-1', 'rojo-2'], b: relleno });
  pone(ultima, 'a', 'rojo-tira');
  assert.equal(ultima.final.ganador, 'a');
});

test('en la ruleta el siguiente escoge color y destapa hasta que salga; los comodines no cuentan', () => {
  const mesa = mesaCon({ a: ['negra-ruleta', ...relleno], b: relleno, c: relleno }, { pila: ['rojo-1', 'negra-mas6', 'azul-salta', 'azul-9'] });
  pone(mesa, 'a', 'negra-ruleta');
  assert.deepEqual([mesa.fase, mesa.actual.id], ['ruleta', 'b']);
  mesa.desde = 0;
  falla(() => mesa.tomar('b'), /ruleta/);
  falla(() => mesa.escoger('b', 'negro'), /color/);
  mesa.escoger('b', 'azul');
  mesa.parar();
  assert.deepEqual(claves(mesa, 'b'), ['azul-salta', 'negra-mas6', 'rojo-1', ...relleno]);
  assert.deepEqual([mesa.color, mesa.actual.id], ['azul', 'c']);
});

test('con la última carta se gana, aunque sea de castigo, y se cuentan los puntos', () => {
  const mesa = mesaCon({ a: ['negra-mas10'], b: ['rojo-7', 'azul-salta', 'negra-mas6'], c: ['verde-0', 'verde-9'], d: [] });
  mesa.de('d').fuera = true;
  pone(mesa, 'a', 'negra-mas10', { color: 'rojo' });
  assert.deepEqual([mesa.fase, mesa.final.ganador, mesa.final.nocaut], ['fin', 'a', false]);
  assert.equal(mesa.final.puntos, 7 + 20 + 50 + 0 + 9 + 250);
});

test('quien no dice uno se puede pillar y toma 2', () => {
  const mesa = mesaCon({ a: ['rojo-1', 'azul-1'], b: ['rojo-2', ...relleno], c: relleno });
  pone(mesa, 'a', 'rojo-1');
  assert.ok(mesa.de('a').debe);
  mesa.de('a').debe = Date.now() + 5000;
  falla(() => mesa.pillar('c', 'a'), /un segundo/);
  mesa.de('a').debe = Date.now() - 1000;
  falla(() => mesa.pillar('a', 'a'), /Se salvó/);
  mesa.pillar('c', 'a');
  mesa.parar();
  assert.equal(mesa.de('a').mano.length, 3);
  falla(() => mesa.pillar('b', 'a'), /Se salvó/);
  assert.equal(mesa.actual.id, 'b', 'el turno no se pierde');
});

test('gritar a tiempo salva, y también se puede gritar antes de poner la penúltima', () => {
  let mesa = mesaCon({ a: ['rojo-1', 'azul-1'], b: ['rojo-2', ...relleno] });
  pone(mesa, 'a', 'rojo-1');
  mesa.cantar('a');
  mesa.parar();
  mesa.de('a').debe = null;
  falla(() => mesa.pillar('b', 'a'), /Se salvó/);
  mesa = mesaCon({ a: ['rojo-1', 'azul-1'], b: ['rojo-2', ...relleno] });
  falla(() => mesa.cantar('b'), /Todavía no/);
  mesa.cantar('a');
  pone(mesa, 'a', 'rojo-1');
  assert.equal(mesa.de('a').debe, null);
  assert.ok(mesa.sucesos.some((s) => s.tipo === 'uno' && s.quien === 'a'));
});

test('cuando el siguiente juega, el que no dijo uno ya se salvó', () => {
  const mesa = mesaCon({ a: ['rojo-1', 'azul-1'], b: ['rojo-2', ...relleno], c: relleno });
  pone(mesa, 'a', 'rojo-1');
  pone(mesa, 'b', 'rojo-2');
  mesa.de('a').debe ??= null;
  falla(() => mesa.pillar('c', 'a'), /Se salvó/);
});

test('al acabarse la pila se barajan las tiradas y las manos de los caídos', () => {
  const mesa = mesaCon({ a: ['rojo-mas2', ...relleno], b: relleno, c: [] });
  mesa.de('c').fuera = true;
  mesa.aparte = varias(25, 'verde-8');
  mesa.tiradas = [...varias(5, 'verde-6'), mesa.tope];
  mesa.pila = [una('azul-1')];
  pone(mesa, 'a', 'rojo-mas2');
  toma(mesa, 'b');
  assert.equal(mesa.de('b').mano.length, 5);
  assert.equal(mesa.tiradas.length, 1);
  assert.equal(leer(mesa.tope).clave, 'rojo-mas2');
  assert.equal(mesa.pila.length, 30);
});

test('cada quien ve sus cartas y de los demás solo cuántas tienen', () => {
  const mesa = mesaCon({ a: ['azul-9'], b: ['verde-3', 'verde-4'], c: relleno }, { pila: ['amarillo-2', 'verde-9', 'rojo-6'] });
  toma(mesa, 'a');
  const deB = JSON.stringify(mesa.vistaDe('b')), publico = JSON.stringify(mesa.vistaDe());
  for (const secreta of mesa.de('a').mano) if (secreta !== mesa.forzada) { assert.ok(!deB.includes(secreta)); assert.ok(!publico.includes(secreta)); }
  assert.ok(!deB.includes(mesa.forzada));
  assert.deepEqual(mesa.vistaDe('b').yo.mano.length, 2);
  assert.equal(mesa.vistaDe().yo, null);
  assert.equal(mesa.vistaDe('a').sucesos.at(-1).cartas.length, mesa.de('a').mano.length - 1);
});

test('el respaldo sigue la mano donde iba', () => {
  const mesa = mesaCon({ a: ['rojo-mas2', ...relleno], b: ['azul-mas2', ...relleno] });
  pone(mesa, 'a', 'rojo-mas2');
  const otra = Mesa.deJSON(JSON.parse(JSON.stringify(mesa.aJSON())), { rapidez: 1000 });
  assert.deepEqual([otra.actual.id, otra.castigo, claves(otra, 'b')], ['b', { total: 2, valor: 2 }, claves(mesa, 'b')]);
  pone(otra, 'b', 'azul-mas2');
  assert.equal(otra.castigo.total, 4);
});

test('trescientas manos completas entre los de la casa: ninguna se traba ni pierde una carta', () => {
  let nocauts = 0, jugadas = 0;
  for (let i = 0; i < 300; i++) {
    const n = 2 + (i % 11);
    const mesa = new Mesa({ jugadores: Array.from({ length: n }, (_, k) => ({ id: `j${k}`, nombre: `J${k}`, casa: true })), reparte: i % n, rapidez: 1e6 });
    mesa.poner = () => {};
    mesa.empezar();
    let pasos = 0;
    while (mesa.fase !== 'fin' && pasos < 4000) {
      mesa.solo(true);
      pasos += 1;
      const total = mesa.pila.length + mesa.tiradas.length + mesa.aparte.length + mesa.jugadores.reduce((s, j) => s + j.mano.length, 0);
      assert.equal(total, 168 * cajasPara(n));
      for (const j of mesa.activos) assert.ok(j.mano.length < 25, 'nadie sigue en pie con 25');
      if (mesa.fase !== 'fin') assert.ok(!mesa.actual.fuera);
    }
    mesa.parar();
    assert.equal(mesa.fase, 'fin', `la mano ${i} no terminó`);
    nocauts += mesa.jugadores.filter((j) => j.fuera).length;
    jugadas += pasos;
  }
  assert.ok(nocauts > 100);
  console.log(`# ${Math.round(jugadas / 300)} turnos por mano y ${(nocauts / 300).toFixed(1)} nocauts`);
});

test('la guía explica las 168 cartas, y el 7 y el 0 no se confunden', () => {
  for (const id of mazo()) for (const dos of [false, true]) {
    const { titulo, texto, va } = explica(id, { dos });
    assert.ok(titulo && texto && va, id);
    assert.doesNotMatch(titulo + texto + va, /undefined|null/, id);
    if (leer(id).mas && !(dos && leer(id).tipo === 'reversa4')) assert.match(texto, new RegExp(`${leer(id).mas}`), id);
  }
  assert.match(explica('rojo-7.0').texto, /a quien tú escojas/);
  assert.match(explica('azul-0.0').texto, /al vecino/);
});
