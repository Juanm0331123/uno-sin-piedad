import { randomBytes } from 'node:crypto';
import { ErrorDeJuego, Mesa, barajar } from './mesa.js';
import { EMOJIS, FRASES, OBJETOS } from './publico/ritmo.js';

export { ErrorDeJuego };
export const METAS = [0, 500, 1000];
export const TIEMPOS = [15, 30, 45, 0];
export const TOPE_JUGADORES = 12;
const TOPE_PERSONAS = 60;
const TOPE_VALOR = 1_000_000;
const ENTRE_MANOS = 30000;
const DE_LA_CASA = ['Kid Guarapo', 'La Pantera', 'El Zurdo', 'La Aplanadora', 'Kid Panela', 'Doña Derechazo', 'El Ñato', 'La Muñeca', 'Kid Suero', 'La Fiera', 'El Chócolo'];

const exigir = (condicion, mensaje) => { if (!condicion) throw new ErrorDeJuego(mensaje); };
const limpiar = (texto, largo) => String(texto ?? '').replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, largo).trim();
const comparable = (nombre) => nombre.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

// Toda la noche: quiénes hay, los pagos, los puntos y una mano tras otra.
export class Velada {
  constructor({ alCambiar = () => {}, alMover = () => {}, alReaccionar = () => {}, rapidez = 1 } = {}) {
    Object.assign(this, { alCambiar, alMover, alReaccionar, rapidez });
    this.guardar = () => {};
    this.vaciar();
  }

  vaciar() {
    clearTimeout(this.reloj);
    this.mesa?.parar();
    Object.assign(this, { estado: 'sala', meta: 0, tiempo: 30, valor: 0, mano: 0, premio: 0, hasta: null, mesa: null, podio: null, cinturones: [], personas: new Map() });
  }

  cambio() { this.guardar(); this.alCambiar(); }

  // -- Personas --------------------------------------------------------------

  entrar(nombreCrudo) {
    const nombre = limpiar(nombreCrudo, 16);
    exigir(nombre.length >= 2, 'Escribe tu nombre, de 2 letras en adelante.');
    const igual = [...this.personas.values()].find((p) => comparable(p.nombre) === comparable(nombre));
    if (igual?.liberado) {
      igual.liberado = false;
      igual.clave = randomBytes(18).toString('base64url');
      this.cambio();
      return igual;
    }
    exigir(!igual, `Ya hay alguien que se llama ${nombre}. Agrega tu apellido, o pide al host que pase tu puesto a este aparato.`);
    exigir(this.personas.size < TOPE_PERSONAS, 'La arena está llena.');
    return this.sumar({ nombre, clave: randomBytes(18).toString('base64url') });
  }

  sumar(datos) {
    const persona = { id: randomBytes(6).toString('hex'), clave: null, casa: false, ver: false, pagado: false, conexiones: 0, liberado: false, puntos: 0, manos: 0, nocauts: 0, cinturones: 0, ...datos };
    this.personas.set(persona.id, persona);
    this.cambio();
    return persona;
  }

  sumarDeLaCasa() {
    exigir(this.estado === 'sala', 'Los de la casa entran antes de empezar.');
    exigir(!this.valor, 'Con inscripción solo juegan personas que hayan pagado.');
    exigir(this.inscritos().length < TOPE_JUGADORES, `Al ring suben hasta ${TOPE_JUGADORES}.`);
    const usados = new Set([...this.personas.values()].map((p) => comparable(p.nombre)));
    const nombre = DE_LA_CASA.find((n) => !usados.has(comparable(n)));
    exigir(nombre, 'Ya están todos los de la casa.');
    this.sumar({ nombre, casa: true, conexiones: 1 });
  }

  porClave(clave) { return clave ? [...this.personas.values()].find((p) => p.clave === clave) : undefined; }

  quitar(id) {
    exigir(this.personas.get(id), 'Esa persona ya no está.');
    this.personas.delete(id);
    const j = this.estado === 'mano' ? this.mesa.de(id) : null;
    if (j) {
      // Su mano la termina la casa, para no dañarle el juego a los demás.
      j.casa = true;
      if (this.mesa.actual === j && this.mesa.fase !== 'fin') this.mesa.poner();
      this.movio();
    }
    this.cambio();
  }

  liberar(id) {
    const persona = this.personas.get(id);
    exigir(persona && !persona.casa, 'Esa persona ya no está.');
    persona.liberado = !persona.liberado;
    this.cambio();
  }

  ver(persona, si) {
    exigir(this.estado !== 'mano' || !this.mesa.de(persona.id), 'Termina esta mano primero.');
    exigir(!si || !persona.pagado, 'Ya pagaste la inscripción. Pídele al host que quite tu pago.');
    persona.ver = si === true;
    this.cambio();
  }

  juega(p) { return !p.ver && (this.valor === 0 || p.pagado); }
  inscritos() { return [...this.personas.values()].filter((p) => this.juega(p)); }
  conectada(id) { const p = this.personas.get(id); return Boolean(p && (p.casa || p.conexiones > 0)); }

  // -- Antes de empezar --------------------------------------------------------

  configurar({ meta, tiempo, valor }) {
    exigir(this.estado === 'sala', 'Eso se cambia antes de empezar.');
    if (valor !== undefined && valor !== this.valor) {
      exigir(Number.isInteger(valor) && valor >= 0 && valor <= TOPE_VALOR, 'La inscripción va hasta $1.000.000.');
      exigir(![...this.personas.values()].some((p) => p.pagado), 'Ya hay pagos marcados. Quítalos antes de cambiar el valor.');
      exigir(!valor || ![...this.personas.values()].some((p) => p.casa), 'Para cobrar inscripción, primero quita a los de la casa.');
    }
    exigir(meta === undefined || METAS.includes(meta), 'Esa meta no existe.');
    exigir(tiempo === undefined || TIEMPOS.includes(tiempo), 'Ese tiempo no existe.');
    Object.assign(this, { meta: meta ?? this.meta, tiempo: tiempo ?? this.tiempo, valor: valor ?? this.valor });
    this.cambio();
  }

  pagar(id, pagado) {
    exigir(this.estado === 'sala', 'Los pagos se marcan antes de empezar.');
    exigir(this.valor > 0, 'Primero escribe el valor de la inscripción.');
    const persona = this.personas.get(id);
    exigir(persona, 'Esa persona ya no está.');
    persona.pagado = pagado;
    if (pagado) persona.ver = false;
    this.cambio();
  }

  pozo() { return [...this.personas.values()].filter((p) => p.pagado).length * this.valor; }

  // -- Manos -------------------------------------------------------------------

  empezar() {
    exigir(this.estado === 'sala', 'Ya están jugando.');
    const van = this.inscritos();
    exigir(van.length >= 2, this.valor ? 'Marca el pago de al menos 2 personas.' : 'Se necesitan al menos 2 personas.');
    exigir(van.length <= TOPE_JUGADORES, `Al ring suben hasta ${TOPE_JUGADORES}. Los demás pueden pasar a la tribuna.`);
    this.premio = this.pozo();
    this.mano = 0;
    this.podio = null;
    for (const p of this.personas.values()) Object.assign(p, { puntos: 0, manos: 0, nocauts: 0 });
    // Los puestos se sortean y se conservan toda la velada.
    this.puestos = barajar(van.map((p) => p.id));
    this.reparte = 0;
    this.repartir();
  }

  repartir() {
    clearTimeout(this.reloj);
    const quedan = this.puestos.filter((id) => this.personas.has(id) && this.juega(this.personas.get(id)));
    const nuevos = this.inscritos().map((p) => p.id).filter((id) => !quedan.includes(id));
    this.puestos = [...quedan, ...nuevos].slice(0, TOPE_JUGADORES);
    exigir(this.puestos.length >= 2, 'Se necesitan al menos 2 personas.');
    this.mano += 1;
    this.mesa?.parar();
    this.mesa = this.conectarMesa(new Mesa({
      jugadores: this.puestos.map((id) => { const { nombre, casa } = this.personas.get(id); return { id, nombre, casa }; }),
      reparte: (this.mano - 1) % this.puestos.length, tiempo: this.tiempo, rapidez: this.rapidez,
    }));
    this.pasarA('mano');
    this.mesa.empezar();
  }

  conectarMesa(mesa) {
    mesa.conectado = (id) => this.conectada(id);
    mesa.alCambiar = () => this.movio();
    mesa.alTerminar = () => this.termino();
    return mesa;
  }

  movio() { this.guardar(); this.alMover(); }

  pasarA(estado, ms = 0, hacer = null) {
    clearTimeout(this.reloj);
    this.estado = estado;
    this.hasta = hacer ? Date.now() + ms / this.rapidez : null;
    if (hacer) this.reloj = setTimeout(() => { try { hacer(); } catch (error) { if (!(error instanceof ErrorDeJuego)) throw error; this.hasta = null; this.cambio(); } }, ms / this.rapidez);
    this.cambio();
  }

  termino() {
    const { ganador, nombre, puntos, cuentas } = this.mesa.final;
    const p = this.personas.get(ganador);
    if (p) { p.puntos += puntos; p.manos += 1; p.nocauts += cuentas.filter((c) => c.fuera).length; }
    const tabla = this.tabla();
    if (p && this.meta && p.puntos < this.meta) return this.pasarA('cierre', ENTRE_MANOS, () => this.repartir());
    this.podio = { id: ganador, nombre, puntos: p?.puntos ?? puntos, premio: this.premio, manos: this.mano, tabla };
    if (p) p.cinturones += 1;
    this.cinturones.push({ nombre, premio: this.premio, personas: this.mesa.jugadores.length });
    this.pasarA('podio');
  }

  // Primero los puntos; con una sola mano, el que cayó más tarde o quedó con menos.
  tabla() {
    const { cuentas, ganador } = this.mesa.final, cayo = (id) => this.mesa.de(id).cayo ?? 99;
    const deuda = (id) => { const c = cuentas.find((x) => x.id === id); return !c ? -1 : c.fuera ? 10000 - cayo(id) : c.puntos; };
    return this.mesa.jugadores.map((j) => ({ id: j.id, nombre: j.nombre, casa: j.casa, puntos: this.personas.get(j.id)?.puntos ?? 0, manos: this.personas.get(j.id)?.manos ?? 0, gano: j.id === ganador, fuera: j.fuera, cartas: cuentas.find((c) => c.id === j.id)?.cartas ?? [], suma: cuentas.find((c) => c.id === j.id)?.puntos ?? 0 }))
      .sort((a, b) => (this.meta ? b.puntos - a.puntos : 0) || deuda(a.id) - deuda(b.id));
  }

  seguir() { exigir(this.estado === 'cierre', 'No hay nada que adelantar.'); this.repartir(); }

  pausar(si) {
    exigir(this.estado === 'mano' && this.mesa.fase !== 'fin', 'Solo se pausa mientras juegan.');
    this.mesa.pausar(si === true);
  }

  // Vuelve a la sala con la misma gente. Los pagos solo se cobran de nuevo si ya hubo campeón.
  otra() {
    const entregado = this.estado === 'podio';
    this.mesa?.parar();
    Object.assign(this, { mesa: null, podio: null, mano: 0 });
    for (const p of this.personas.values()) { Object.assign(p, { puntos: 0, manos: 0, nocauts: 0 }); if (entregado) p.pagado = false; }
    this.pasarA('sala');
  }

  reiniciar() { this.vaciar(); this.cambio(); }

  // -- Jugadas y tribuna ---------------------------------------------------------

  enMesa(persona) {
    exigir(this.estado === 'mano' && this.mesa.de(persona.id), 'No estás jugando en este momento.');
    return this.mesa;
  }

  reaccionar(persona, { tipo, cual, para }) {
    const ahora = Date.now(), objeto = tipo === 'objeto' && OBJETOS.find((x) => x.clave === cual);
    exigir(objeto || (tipo === 'emoji' && EMOJIS.includes(cual)) || (tipo === 'frase' && Number.isInteger(cual) && FRASES[cual]), 'Esa reacción no existe.');
    if (objeto) {
      exigir(ahora >= (persona.tiraDesde ?? 0), 'Espera unos segundos para tirar otra cosa.');
      if (!objeto.atodos) exigir(this.mesa?.de(para), 'Escoge a quién se lo tiras.');
      persona.tiraDesde = ahora + 3500 / this.rapidez;
    } else {
      // Un balde con diez reacciones que se llena solo, a tres por segundo.
      persona.balde = Math.min(10, (persona.balde ?? 10) + ((ahora - (persona.balde1 ?? ahora)) / 1000) * 3);
      persona.balde1 = ahora;
      if (persona.balde < 1) return;
      persona.balde -= 1;
    }
    this.lote ??= [];
    this.lote.push({ de: persona.id, nombre: persona.nombre, tipo, cual, ...(objeto && !objeto.atodos && { para }) });
    this.envio ??= setTimeout(() => { this.envio = null; const van = this.lote; this.lote = null; this.alReaccionar(van); }, 90);
  }

  // -- Vistas ----------------------------------------------------------------------

  vista() {
    const { estado, meta, tiempo, valor, mano, hasta, podio, cinturones } = this;
    const enJuego = new Set(estado === 'mano' ? this.mesa.jugadores.map((j) => j.id) : []);
    return {
      estado, meta, tiempo, valor, mano, hasta, podio, cinturones: cinturones.slice(-8), ahora: Date.now(), pozo: estado === 'sala' ? this.pozo() : this.premio,
      inscritos: this.inscritos().length, tope: TOPE_JUGADORES, tabla: estado === 'cierre' ? this.tabla() : null,
      personas: [...this.personas.values()].map((p) => ({ id: p.id, nombre: p.nombre, casa: p.casa, ver: p.ver, pagado: p.pagado, viva: this.conectada(p.id), liberado: p.liberado, puntos: p.puntos, cinturones: p.cinturones, juega: enJuego.has(p.id) })),
    };
  }

  vistaDe(persona, vista = this.vista()) {
    return { ...vista, yo: { id: persona.id, nombre: persona.nombre, ver: persona.ver, pagado: persona.pagado, entra: this.juega(persona) } };
  }

  // -- Respaldo ----------------------------------------------------------------------

  aJSON() {
    const { estado, meta, tiempo, valor, mano, premio, podio, cinturones, puestos } = this;
    const personas = [...this.personas.values()].map(({ conexiones, balde, balde1, tiraDesde, ...p }) => p);
    return { estado, meta, tiempo, valor, mano, premio, podio, cinturones, puestos, personas, mesa: this.mesa?.aJSON() ?? null };
  }

  restaurar({ personas, mesa, ...resto }) {
    Object.assign(this, resto);
    this.personas = new Map(personas.map((p) => [p.id, { ...p, conexiones: p.casa ? 1 : 0 }]));
    this.mesa = mesa ? this.conectarMesa(Mesa.deJSON(mesa, { rapidez: this.rapidez })) : null;
    if (this.estado === 'cierre') this.pasarA('cierre', ENTRE_MANOS, () => this.repartir());
    if (this.estado === 'mano') {
      if (this.mesa.fase === 'fin') this.reloj = setTimeout(() => this.termino(), 1500);
      // Mientras vuelven a conectarse no corre el reloj de nadie.
      else this.reloj = setTimeout(() => this.mesa.poner(), 4000 / this.rapidez);
    }
  }
}
