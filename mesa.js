import { randomInt } from 'node:crypto';
import { COLORES, REPARTO, TOPE_MANO, leer, mazo, ordenar, puntosDe, sirve } from './publico/cartas.js';
import { GRACIA_UNO, VENTANA_UNO, dura } from './publico/ritmo.js';

export class ErrorDeJuego extends Error {}
const exigir = (condicion, mensaje) => { if (!condicion) throw new ErrorDeJuego(mensaje); };

export function barajar(lista) {
  const van = [...lista];
  for (let i = van.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [van[i], van[j]] = [van[j], van[i]];
  }
  return van;
}
export const PREMIO_NOCAUT = 250;
export const cajasPara = (n) => (n > 6 ? 2 : 1);
const GUARDA = 80;

// Una mano: se reparte, se juega y termina cuando alguien se queda sin cartas o solo queda uno en pie.
export class Mesa {
  constructor({ jugadores, reparte = 0, tiempo = 30, rapidez = 1, conectado = () => true } = {}) {
    Object.assign(this, { tiempo, rapidez, conectado, reparte });
    this.jugadores = jugadores.map((j) => ({ id: j.id, nombre: j.nombre, casa: Boolean(j.casa), mano: [], fuera: false, debe: null, avisado: false, dormido: 0 }));
    Object.assign(this, { pila: [], tiradas: [], aparte: [], color: null, sentido: 1, turno: 0, castigo: null, forzada: null, fase: 'espera', desde: 0, hasta: null, pausada: null, sucesos: [], n: 0, final: null });
    this.marca = randomInt(2 ** 40).toString(36);
    this.alCambiar = () => {};
    this.alTerminar = () => {};
  }

  // -- Lo que pasa -----------------------------------------------------------

  anota(tipo, datos = {}) {
    const s = { n: ++this.n, tipo, ...datos };
    this.sucesos.push(s);
    if (this.sucesos.length > GUARDA) this.sucesos.splice(0, this.sucesos.length - GUARDA);
    this.desde = Math.max(this.desde, Date.now()) + dura(s) / this.rapidez;
    return s;
  }

  get actual() { return this.jugadores[this.turno]; }
  get activos() { return this.jugadores.filter((j) => !j.fuera); }
  get tope() { return this.tiradas.at(-1); }
  get cancha() { return { tope: this.tope, color: this.color, castigo: this.castigo }; }
  de(id) { return this.jugadores.find((j) => j.id === id); }
  jugables(j) { return this.fase === 'forzada' ? [this.forzada] : j.mano.filter((c) => sirve(c, this.cancha)); }
  siguiente(desde = this.turno, pasos = 1) {
    let i = desde;
    while (pasos > 0) {
      i = (i + this.sentido + this.jugadores.length) % this.jugadores.length;
      if (!this.jugadores[i].fuera) pasos -= 1;
    }
    return i;
  }

  // -- Reparto ---------------------------------------------------------------

  empezar(cartas = barajar(mazo(cajasPara(this.jugadores.length)))) {
    this.pila = cartas;
    for (let v = 0; v < REPARTO; v++) for (const j of this.jugadores) j.mano.push(this.pila.pop());
    this.anota('reparte', { quienes: this.jugadores.map((j) => j.id), manos: this.manos() });
    // La primera debe ser un número: las de acción se pasan de largo.
    const vistas = [];
    do vistas.push(this.pila.pop()); while (leer(vistas.at(-1)).tipo !== 'numero');
    this.tiradas = vistas;
    this.color = leer(this.tope).color;
    this.anota('abre', { cartas: vistas });
    this.turno = this.siguiente(this.reparte);
    this.abrirTurno();
    this.alCambiar(this);
  }

  manos() { return Object.fromEntries(this.jugadores.map((j) => [j.id, ordenar(j.mano)])); }

  robar() {
    if (!this.pila.length) {
      const vuelven = [...this.tiradas.splice(0, this.tiradas.length - 1), ...this.aparte];
      this.aparte = [];
      if (!vuelven.length) return null;
      this.pila = barajar(vuelven);
      this.anota('baraja', { cuantas: vuelven.length });
    }
    return this.pila.pop();
  }

  // -- Turnos ----------------------------------------------------------------

  abrirTurno(fase = 'turno') {
    this.fase = fase;
    if (fase !== 'forzada') this.forzada = null;
    const deben = this.activos.filter((j) => j.debe);
    // Con alguien en una carta, el turno espera a ver quién grita primero.
    if (deben.length) this.desde += VENTANA_UNO / this.rapidez;
    this.poner();
  }

  // Los que quedaron con una carta empiezan a deberle el grito a la mesa cuando la animación ya se vio.
  revisarUno() {
    for (const j of this.activos) {
      if (j.mano.length !== 1) { j.debe = null; continue; }
      if (j.debe || j.dijo) continue;
      if (j.avisado) { j.dijo = true; this.anota('uno', { quien: j.id }); } else j.debe = this.desde;
    }
    for (const j of this.jugadores) { j.avisado = false; if (j.mano.length !== 1) j.dijo = false; }
  }

  poner() {
    clearTimeout(this.reloj);
    if (this.pausada || ['espera', 'fin'].includes(this.fase)) return;
    const j = this.actual, ahora = Date.now();
    this.desde = Math.max(this.desde, ahora);
    const solo = j.casa || j.dormido >= 2;
    const lejos = !solo && !this.conectado(j.id);
    // Una carta forzada que no pide decidir nada se pone sola.
    const directa = this.fase === 'forzada' && !this.pideAlgo(this.forzada, j);
    const espera = directa ? 700 : solo ? randomInt(900, 1900) : lejos ? 8000 : this.tiempo ? this.tiempo * 1000 : null;
    this.hasta = espera === null || directa || solo ? null : this.desde + espera / this.rapidez;
    if (espera === null) return;
    this.reloj = setTimeout(() => this.solo(directa || solo), this.desde - ahora + espera / this.rapidez);
    this.gritos();
  }

  pideAlgo(carta, j) {
    const c = leer(carta);
    return (c.comodin && c.tipo !== 'ruleta') || (c.numero === 7 && j.mano.length > 1 && this.activos.length > 2);
  }

  // Los de la casa también gritan y también pillan.
  gritos() {
    clearTimeout(this.grito);
    const debe = this.activos.find((j) => j.debe);
    if (!debe) return;
    const casa = this.activos.filter((j) => j.casa && j !== debe);
    const falta = debe.debe - Date.now();
    if (debe.casa && randomInt(100) < 88) this.grito = setTimeout(() => this.intentar(() => this.cantar(debe.id)), falta + randomInt(500, 1700) / this.rapidez);
    else if (casa.length && randomInt(100) < 70) this.grito = setTimeout(() => this.intentar(() => this.pillar(casa[randomInt(casa.length)].id, debe.id)), falta + randomInt(1500, 2500) / this.rapidez);
  }

  intentar(hacer) { try { hacer(); } catch (error) { if (!(error instanceof ErrorDeJuego)) throw error; } }

  parar() { clearTimeout(this.reloj); clearTimeout(this.grito); }

  pausar(si) {
    if (this.fase === 'fin' || Boolean(this.pausada) === si) return;
    if (si) { this.parar(); this.pausada = { falta: this.hasta ? Math.max(3000, this.hasta - Math.max(Date.now(), this.desde)) : null }; } else {
      this.pausada = null;
      this.desde = Date.now() + 600 / this.rapidez;
      for (const j of this.activos) if (j.debe) j.debe = this.desde;
      this.poner();
    }
    this.alCambiar(this);
  }

  // Se acabó el tiempo, no está o es de la casa: se juega sola.
  solo(suya) {
    const j = this.actual;
    if (!suya) j.dormido += 1;
    const jugada = this.pensar(j);
    this.actuar(j, () => {
      if (jugada.color && this.fase === 'ruleta') this.haceRuleta(j, jugada.color);
      else if (jugada.carta) this.pone(j, jugada);
      else this.haceTomar(j);
    });
  }

  despertar(id) {
    const j = this.de(id);
    if (!j || !j.dormido) return;
    const dormia = j.dormido >= 2;
    j.dormido = 0;
    if (dormia && this.actual === j && this.fase !== 'fin') { this.poner(); this.alCambiar(this); }
  }

  // -- Jugadas de las personas -------------------------------------------------

  turnoDe(id, ...fases) {
    const j = this.de(id);
    exigir(j && !j.fuera, 'Ya no estás en esta mano.');
    exigir(this.fase !== 'fin', 'La mano ya terminó.');
    exigir(!this.pausada, 'El juego está en pausa.');
    exigir(this.actual === j, 'Todavía no es tu turno.');
    exigir(fases.includes(this.fase), { ruleta: 'Primero escoge el color de la ruleta.', forzada: 'Juega la carta que tomaste.' }[this.fase] ?? 'Ahora no se puede.');
    exigir(Date.now() >= this.desde - 250 / this.rapidez, 'Espera un segundo.');
    return j;
  }

  actuar(j, hacer) {
    this.parar();
    // Empezó el turno siguiente: a quien no pillaron, se salvó.
    for (const o of this.jugadores) if (o.debe) { o.debe = null; o.dijo = true; }
    this.desde = Date.now();
    hacer();
    this.alCambiar(this);
  }

  jugar(id, { carta, color, con } = {}) {
    const j = this.turnoDe(id, 'turno', 'forzada');
    exigir(j.mano.includes(carta), 'Esa carta ya no la tienes.');
    exigir(this.fase !== 'forzada' || carta === this.forzada, 'Tienes que jugar la carta que tomaste.');
    exigir(sirve(carta, this.cancha), this.castigo ? `Solo puedes apilar una carta de +${this.castigo.valor} o más.` : 'Esa carta no coincide.');
    if (this.pideAlgo(carta, j)) {
      if (leer(carta).comodin) exigir(COLORES.includes(color), 'Escoge un color.');
      else exigir(con !== id && this.de(con) && !this.de(con).fuera, 'Escoge con quién cambias la mano.');
    }
    j.dormido = 0;
    this.actuar(j, () => this.pone(j, { carta, color, con }));
  }

  tomar(id) {
    const j = this.turnoDe(id, 'turno');
    exigir(this.castigo || !this.jugables(j).length, 'Tienes una carta que sirve: juégala.');
    j.dormido = 0;
    this.actuar(j, () => this.haceTomar(j));
  }

  escoger(id, color) {
    const j = this.turnoDe(id, 'ruleta');
    exigir(COLORES.includes(color), 'Escoge un color.');
    j.dormido = 0;
    this.actuar(j, () => this.haceRuleta(j, color));
  }

  // Se puede gritar de una vez, justo antes de poner la penúltima.
  puedeAvisar(j) {
    return !j.avisado && this.actual === j && ['turno', 'forzada'].includes(this.fase)
      && this.jugables(j).some((c) => this.quedan(j, c) === 1);
  }
  quedan(j, carta) {
    const c = leer(carta);
    return j.mano.filter((x) => x !== carta && !(c.tipo === 'tira' && leer(x).color === c.color)).length;
  }

  cantar(id) {
    const j = this.de(id);
    exigir(j && !j.fuera && this.fase !== 'fin' && !this.pausada, 'Ahora no se puede.');
    if (j.debe) {
      const visto = j.debe;
      j.debe = null;
      j.dijo = true;
      this.sucede('uno', { quien: id }, visto);
      return this.soltar();
    }
    exigir(this.puedeAvisar(j), 'Todavía no: se grita cuando te queda una sola carta.');
    j.avisado = true;
    this.alCambiar(this);
  }

  pillar(id, a) {
    const j = this.de(id), otro = this.de(a);
    exigir(j && !j.fuera && this.fase !== 'fin' && !this.pausada, 'Solo pillan los que siguen en juego.');
    exigir(j !== otro && otro?.debe, 'Se salvó: ya lo dijo.');
    exigir(Date.now() >= otro.debe + GRACIA_UNO / this.rapidez, 'Dale un segundo para que lo diga.');
    otro.debe = null;
    this.sucede('pillado', { quien: a, por: id });
    this.dar(otro, 2, { pillado: true });
    this.soltar();
  }

  // Un grito no cambia el turno: solo lo adelanta o lo corre un poco.
  sucede(tipo, datos, desde = 0) { this.antes = this.desde; this.desde = Math.max(Date.now(), desde); this.anota(tipo, datos); }
  soltar() {
    if (this.activos.some((j) => j.debe)) this.desde = Math.max(this.desde, this.antes);
    if (this.fase === 'turno' || this.fase === 'forzada' || this.fase === 'ruleta') this.poner();
    this.alCambiar(this);
  }

  // -- Reglas ------------------------------------------------------------------

  pone(j, { carta, color, con }) {
    const c = leer(carta), nadie = j.mano.length === 1;
    j.mano = j.mano.filter((x) => x !== carta);
    this.tiradas.push(carta);
    this.forzada = null;
    if (c.tipo !== 'ruleta') this.color = c.color ?? color ?? this.masComun(j);
    if (c.mas) this.castigo = { total: (this.castigo?.total ?? 0) + c.mas, valor: c.mas };
    this.anota('juega', { quien: j.id, carta, color: c.tipo === 'ruleta' ? null : this.color, total: this.castigo?.total ?? 0, quedan: j.mano.length });
    if (c.tipo === 'tira') {
      const van = ordenar(j.mano.filter((x) => leer(x).color === c.color));
      if (van.length) {
        j.mano = j.mano.filter((x) => !van.includes(x));
        this.tiradas.splice(-1, 0, ...van);
        this.anota('tira', { quien: j.id, cartas: van, color: c.color });
      }
    }
    if (nadie || !j.mano.length) return this.gana(j, false);

    const dos = this.activos.length === 2;
    let pasos = 1;
    if (c.numero === 7) this.cambiar(j, dos ? this.activos.find((o) => o !== j) : this.de(con) ?? this.menosCartas(j));
    if (c.numero === 0) this.pasarTodas();
    if (c.tipo === 'todos') { pasos = 0; this.anota('todos', { quien: j.id }); }
    if (c.tipo === 'reversa' || c.tipo === 'reversa4') {
      this.sentido *= -1;
      this.anota('reversa', { sentido: this.sentido });
      // Entre dos, la reversa salta al otro: el turno, o el castigo, es de quien la puso.
      if (dos) pasos = 0;
    }
    if (c.tipo === 'salta') {
      this.anota('salta', { quien: this.jugadores[this.siguiente()].id });
      pasos = 2;
    }
    this.revisarUno();
    this.turno = this.siguiente(this.turno, pasos);
    this.abrirTurno(c.tipo === 'ruleta' ? 'ruleta' : 'turno');
  }

  cambiar(a, b) {
    [a.mano, b.mano] = [b.mano, a.mano];
    a.debe = b.debe = null;
    a.dijo = b.dijo = false;
    this.anota('cambio', { quien: a.id, con: b.id, manos: this.manos() });
  }

  pasarTodas() {
    const manos = this.jugadores.map((j) => j.mano);
    this.jugadores.forEach((j, i) => { if (!j.fuera) { const a = this.jugadores[this.siguiente(i)]; a.mano = manos[i]; a.debe = null; a.dijo = false; } });
    this.anota('pasan', { sentido: this.sentido, manos: this.manos() });
  }

  dar(j, cuantas, extra = {}) {
    const cartas = [];
    while (cartas.length < cuantas) {
      const c = this.robar();
      if (!c) break;
      cartas.push(c);
    }
    j.mano.push(...cartas);
    j.debe = null;
    if (cartas.length) this.anota('toma', { quien: j.id, cuantas: cartas.length, cartas, ...extra });
    return cartas;
  }

  // Con 25 o más, sin piedad: queda fuera y su mano espera a la próxima barajada.
  revisarNocaut(j) {
    if (j.mano.length < TOPE_MANO) return false;
    j.fuera = true;
    j.cayo = this.jugadores.filter((o) => o.fuera).length;
    this.aparte.push(...j.mano);
    const cuantas = j.mano.length;
    j.mano = [];
    j.debe = null;
    this.anota('fuera', { quien: j.id, cuantas });
    if (this.activos.length > 1) return true;
    this.gana(this.activos[0], true);
    return true;
  }

  haceTomar(j) {
    if (this.castigo) {
      const { total } = this.castigo;
      this.castigo = null;
      this.dar(j, total, { castigo: total });
      this.revisarNocaut(j);
    } else {
      // Se toma hasta que salga una que sirva, y esa se juega.
      const cartas = [];
      let sale = null;
      while (!sale && j.mano.length + cartas.length < TOPE_MANO) {
        const c = this.robar();
        if (!c) break;
        cartas.push(c);
        if (sirve(c, this.cancha)) sale = c;
      }
      j.mano.push(...cartas);
      j.debe = null;
      if (cartas.length) this.anota('toma', { quien: j.id, cuantas: cartas.length, cartas, sale: Boolean(sale) });
      if (!this.revisarNocaut(j) && sale) {
        this.forzada = sale;
        return this.abrirTurno('forzada');
      }
    }
    if (this.fase === 'fin') return;
    this.turno = this.siguiente();
    this.revisarUno();
    this.abrirTurno();
  }

  haceRuleta(j, color) {
    const cartas = [];
    this.color = color;
    let c;
    do { c = this.robar(); if (c) cartas.push(c); } while (c && leer(c).color !== color);
    j.mano.push(...cartas);
    this.anota('ruleta', { quien: j.id, color, cartas });
    this.revisarNocaut(j);
    if (this.fase === 'fin') return;
    this.turno = this.siguiente();
    this.revisarUno();
    this.abrirTurno();
  }

  gana(j, nocaut) {
    this.parar();
    this.fase = 'fin';
    this.hasta = null;
    this.castigo = null;
    const cuentas = this.jugadores.filter((o) => o !== j).map((o) => ({ id: o.id, fuera: o.fuera, cartas: ordenar(o.mano), puntos: o.fuera ? PREMIO_NOCAUT : puntosDe(o.mano) }));
    this.final = { ganador: j.id, nombre: j.nombre, nocaut, cuentas, puntos: cuentas.reduce((s, c) => s + c.puntos, 0) };
    this.anota('gana', { quien: j.id, nocaut, puntos: this.final.puntos });
    this.reloj = setTimeout(() => this.alTerminar(this), this.desde - Date.now());
  }

  // -- Los de la casa ------------------------------------------------------------

  masComun(j) {
    const cuenta = COLORES.map((color) => j.mano.reduce((s, id) => s + (leer(id).color === color ? 1 + leer(id).puntos / 40 : 0), 0));
    const max = Math.max(...cuenta);
    const van = COLORES.filter((_, i) => cuenta[i] === max);
    return van[randomInt(van.length)];
  }
  menosCartas(j) { return this.activos.filter((o) => o !== j).sort((a, b) => a.mano.length - b.mano.length)[0]; }

  pensar(j) {
    if (this.fase === 'ruleta') return { color: this.masComun(j) };
    const van = this.jugables(j);
    if (!van.length) return {};
    const proximo = this.jugadores[this.siguiente()], aprieta = proximo.mano.length <= 3;
    const valor = (id) => {
      const c = leer(id), quedan = this.quedan(j, id);
      if (!quedan) return 1000;
      let v = 10 + randomInt(6);
      if (c.mas) v += aprieta ? 30 + c.mas : this.castigo ? 20 - c.mas : 4 - c.mas;
      if (c.tipo === 'ruleta') v += aprieta ? 30 : -4;
      if (c.tipo === 'tira') v += 4 * (j.mano.length - quedan);
      if (c.tipo === 'todos') v += 12;
      if (['salta', 'reversa'].includes(c.tipo)) v += aprieta ? 25 : 5;
      if (c.numero === 7) v += 5 * (quedan - this.menosCartas(j).mano.length);
      if (c.numero === 0) v += 4 * (quedan - this.jugadores[this.siguiente(this.turno, this.activos.length - 1)].mano.length);
      if (c.numero !== null) v += c.numero / 3;
      return v;
    };
    const carta = van.map((id) => [valor(id), id]).sort((a, b) => b[0] - a[0])[0][1];
    return { carta, color: this.masComun({ mano: j.mano.filter((x) => x !== carta) }), con: this.menosCartas(j)?.id };
  }

  // -- Vistas ----------------------------------------------------------------------

  // Cada quien ve sus cartas y, de los demás, solo cuántas tienen.
  vistaDe(id = null) {
    const yo = this.de(id), mio = yo && !yo.fuera && this.fase !== 'fin';
    const turno = mio && this.actual === yo && ['turno', 'forzada'].includes(this.fase);
    return {
      marca: this.marca, n: this.n, fase: this.fase, color: this.color, sentido: this.sentido, turno: this.actual.id, castigo: this.castigo, pausada: Boolean(this.pausada),
      desde: this.desde, hasta: this.hasta, ahora: Date.now(), pila: this.pila.length, tiradas: this.tiradas.slice(-14), final: this.fase === 'fin' ? this.final : null,
      jugadores: this.jugadores.map((j) => ({ id: j.id, nombre: j.nombre, casa: j.casa, cuantas: j.mano.length, fuera: j.fuera, debe: j.debe, viva: j.casa || this.conectado(j.id), solo: j.dormido >= 2 })),
      sucesos: this.sucesos.map(({ manos, ...s }) => (manos ? { ...s, mano: manos[id], cuantas: Object.fromEntries(Object.entries(manos).map(([k, m]) => [k, m.length])) } : s.tipo === 'toma' && s.quien !== id ? { ...s, cartas: undefined } : s)),
      yo: yo ? {
        mano: ordenar(yo.mano), fuera: yo.fuera, avisado: yo.avisado,
        jugables: turno ? this.jugables(yo) : [], forzada: turno ? this.forzada : null,
        toma: Boolean(turno && this.fase === 'turno' && (this.castigo || !this.jugables(yo).length)), avisa: Boolean(mio && this.puedeAvisar(yo)),
      } : null,
    };
  }

  aJSON() {
    const { marca, tiempo, reparte, jugadores, pila, tiradas, aparte, color, sentido, turno, castigo, forzada, fase, sucesos, n, final } = this;
    return { marca, tiempo, reparte, jugadores, pila, tiradas, aparte, color, sentido, turno, castigo, forzada, fase, sucesos: sucesos.slice(-4), n, final };
  }

  static deJSON(d, opciones) {
    const mesa = new Mesa({ jugadores: d.jugadores, ...opciones });
    Object.assign(mesa, d);
    for (const j of mesa.jugadores) if (j.debe) { j.debe = null; j.dijo = true; }
    mesa.desde = Date.now() + 1500;
    return mesa;
  }
}
