import { VOCES } from '/voz/lista.js';

// Todo lo que suena se fabrica aquí con osciladores y ruido; solo la voz viene de archivos.
const azar = (a, b) => a + Math.random() * (b - a);
const tono = (n) => 440 * 2 ** ((n - 69) / 12);

// Salsa brava propia de este juego: una clave dura dieciséis corcheas y un acorde dura una clave.
const RUEDA = [[45, 57, 60, 64, 67], [50, 57, 62, 65, 69], [40, 56, 59, 62, 64], [45, 57, 60, 64, 69], [41, 57, 60, 65, 69], [48, 55, 60, 64, 67], [47, 56, 59, 62, 65], [40, 56, 59, 62, 68]];
const CLAVE = new Set([2, 4, 8, 11, 14]);
const CASCARA = new Set([0, 2, 3, 5, 7, 8, 10, 12, 13, 15]);
const TUMBAO = { 0: 'punta', 1: 'punta', 2: 'seco', 3: 'punta', 4: 'punta', 5: 'punta', 6: 'abre', 7: 'abre', 8: 'punta', 9: 'punta', 10: 'seco', 11: 'punta', 12: 'punta', 13: 'punta', 14: 'abre', 15: 'abre' };
const MONTUNO = { 0: 1, 2: 3, 3: 2, 5: 4, 7: 2, 9: 3, 11: 1, 13: 4, 15: 2 };
const NOTAS = { E: 64, G: 67, H: 68, A: 69, B: 71, c: 72, d: 74, e: 76, f: 77, g: 79, h: 80, a: 81 };
const MAMBO = ['--a-a--g--e---c-', '--f-f--e--d---A-', '--h-h--f--e-d-B-', 'c-----A-----c-e-', '--a-a--g-f--e-d-', '--g-g--e--c---e-', 'f-f-----d-f-h---', 'e---e---e-e-----'].join('');

// Lo que dice el narrador en cada momento: [voz, probabilidad, ¿interrumpe?]
const DICE = {
  empieza: ['empieza', 1, true], salta: ['salta', .4], todos: ['todos', .8], reversa: ['reversa', .5], tira: ['tira', .8], cambio: ['cambio', .9], pasan: ['pasan', .9], baraja: ['baraja', 1],
  uno: ['uno', 1, true], pillado: ['pillado', 1, true], fuera: ['fuera', 1, true], peligro: ['peligro', .8], dormido: ['dormido', 1],
};

export class Sonido {
  constructor({ efectos = true, voz = true, musica = true } = {}) {
    this.activos = { efectos, voz, musica };
    this.voces = new Map();
    this.bolsas = new Map();
    this.quiereMusica = false;
    this.hablando = [];
  }

  activar() {
    this.preparar();
    if (this.ctx.state !== 'running') this.ctx.resume().then(() => { if (this.quiereMusica) this.musica(true); }).catch(() => {});
    else if (this.quiereMusica) this.musica(true);
  }

  preparar(ctx) {
    if (this.ctx) return;
    this.ctx = ctx ?? new (window.AudioContext ?? window.webkitAudioContext)({ latencyHint: 'interactive' });
    const c = this.ctx;
    const limite = c.createDynamicsCompressor();
    limite.threshold.value = -10;
    limite.ratio.value = 12;
    limite.attack.value = .003;
    limite.release.value = .2;
    const salida = c.createGain();
    salida.gain.value = .86;
    limite.connect(salida).connect(c.destination);
    const bus = (volumen, destino = limite) => { const g = c.createGain(); g.gain.value = volumen; g.connect(destino); return g; };
    this.paso_ = bus(1);
    this.efectos = bus(this.activos.efectos ? .8 : 0, this.paso_);
    this.canto = bus(this.activos.voz ? 1 : 0);
    this.fondo = bus(0);

    const sala = c.createConvolver();
    sala.buffer = this.fabricar(1.9, (t) => (Math.random() * 2 - 1) * Math.exp(-t * 3.4), 2);
    this.eco = c.createGain();
    this.eco.gain.value = .2;
    this.eco.connect(sala);
    sala.connect(this.efectos);
    this.ecoFondo = c.createGain();
    this.ecoFondo.gain.value = .16;
    const salaFondo = c.createConvolver();
    salaFondo.buffer = sala.buffer;
    this.ecoFondo.connect(salaFondo);
    salaFondo.connect(this.fondo);
    const alto = c.createGain();
    alto.gain.value = .3;
    this.canto.connect(alto).connect(sala);

    const golpe = (modos, ruido, cae = 900) => (t) => modos.reduce((s, [f, a, d]) => s + a * Math.sin(6.2832 * f * t) * Math.exp(-t * d), 0) + (Math.random() * 2 - 1) * ruido * Math.exp(-t * cae);
    // Cartas: papel que roza y golpecito sobre la lona
    let q = 0;
    this.papel = this.fabricar(.12, (t) => { q += ((Math.random() * 2 - 1) - q) * .55; return q * Math.min(1, t * 160) * Math.exp(-t * 34) * 1.5; });
    this.carton = this.fabricar(.14, golpe([[196, .5, 46], [410, .28, 70], [1240, .12, 130]], .5, 210));
    this.hoja = this.fabricar(.045, (t) => (Math.random() * 2 - 1) * Math.exp(-t * 150) * .8);
    this.puno = this.fabricar(.42, (t) => Math.sin(6.2832 * (96 * t - 74 * t * t)) * Math.exp(-t * 11) * .95 + (Math.random() * 2 - 1) * .5 * Math.exp(-t * 95) + Math.sin(6.2832 * 48 * t) * Math.exp(-t * 7) * .4);
    this.bomba = this.fabricar(1.8, (t) => { q += ((Math.random() * 2 - 1) - q) * (.02 + .34 * Math.exp(-t * 5)); return Math.tanh((q * 4.4 * Math.exp(-t * 2.3) + Math.sin(6.2832 * (62 * t - 11 * t * t)) * Math.exp(-t * 3)) * 1.5); });
    this.campanazo = this.fabricar(2.6, golpe([[1046, .34, 2.1], [2093, .2, 3], [2793, .2, 3.6], [4210, .12, 6], [5380, .08, 9], [528, .12, 2.4]], .3, 700));
    this.soplo = this.fabricar(1, () => Math.random() * 2 - 1);
    this.plop = this.fabricar(.1, (t) => Math.sin(6.2832 * (420 * t + 2600 * t * t)) * Math.min(1, t * 400) * Math.exp(-t * 42));
    // Orquesta
    this.piano = this.fabricar(1.1, (t) => [1, 2.003, 3.01, 4.03, 5.05, 6.1].reduce((s, m, i) => s + Math.sin(6.2832 * 220 * m * t) * [.6, .36, .2, .13, .08, .05][i] * Math.exp(-t * (2.6 + i * 1.7)), 0) + (Math.random() * 2 - 1) * .12 * Math.exp(-t * 260));
    this.conga = this.fabricar(.36, golpe([[206, .8, 11], [338, .24, 21], [502, .1, 34]], .2, 420));
    this.congaSeca = this.fabricar(.12, golpe([[318, .4, 44], [905, .3, 66], [1630, .18, 95]], .6, 130));
    this.congaPunta = this.fabricar(.06, golpe([[182, .3, 70]], .22, 260));
    this.palo = this.fabricar(.09, golpe([[2380, .7, 52], [2920, .22, 80]], .12, 700));
    this.cencerro = this.fabricar(.26, golpe([[562, .4, 15], [845, .42, 18], [1610, .15, 40], [2540, .08, 60]], .14, 500));
    this.casco = this.fabricar(.05, golpe([[1720, .4, 110], [3150, .3, 140]], .5, 380));
  }

  fabricar(segundos, onda, canales = 1) {
    const { sampleRate } = this.ctx;
    const buffer = this.ctx.createBuffer(canales, Math.ceil(segundos * sampleRate), sampleRate);
    for (let c = 0; c < canales; c++) { const datos = buffer.getChannelData(c); for (let i = 0; i < datos.length; i++) datos[i] = onda(i / sampleRate); }
    return buffer;
  }

  ajustar(cual, encendido) {
    this.activos[cual] = encendido;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (cual === 'efectos') this.efectos.gain.setTargetAtTime(encendido ? .8 : 0, t, .03);
    if (cual === 'voz') this.canto.gain.setTargetAtTime(encendido ? 1 : 0, t, .03);
    if (cual === 'musica') this.musica(this.quiereMusica);
  }

  get listo() { return this.ctx?.state === 'running'; }

  // La pelea pide los sonidos por su nombre.
  suena(que, ...datos) { if (this.listo && this.activos.efectos) this[que]?.(...datos); }

  toca(buffer, { t = this.ctx.currentTime, volumen = 1, paso = 1, lado = 0, eco = false, filtro = null, destino = this.efectos } = {}) {
    const fuente = this.ctx.createBufferSource(), g = this.ctx.createGain(), p = this.ctx.createStereoPanner();
    fuente.buffer = buffer;
    fuente.playbackRate.value = paso;
    g.gain.value = volumen;
    p.pan.value = lado;
    let sale = fuente;
    if (filtro) { const b = this.ctx.createBiquadFilter(); [b.type, b.frequency.value, b.Q.value] = filtro; sale = fuente.connect(b); }
    sale.connect(g).connect(p).connect(destino);
    if (eco) p.connect(eco === true ? this.eco : eco);
    fuente.start(t);
    return fuente;
  }

  tono({ f, t, dura, volumen, tipo = 'sine', ataque = .004, destino = this.efectos, eco = this.eco, filtro }) {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = tipo;
    o.frequency.value = f;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(volumen, t + ataque);
    g.gain.exponentialRampToValueAtTime(.0001, t + dura);
    let salida = o;
    if (filtro) {
      const b = this.ctx.createBiquadFilter();
      b.type = 'lowpass';
      b.frequency.setValueAtTime(filtro * .4, t);
      b.frequency.linearRampToValueAtTime(filtro, t + ataque * 1.6);
      b.frequency.exponentialRampToValueAtTime(filtro * .35, t + dura);
      salida = o.connect(b);
    }
    salida.connect(g).connect(destino);
    if (eco) g.connect(eco);
    o.start(t);
    o.stop(t + dura + .05);
    return o;
  }

  tecla(n, t, volumen = .3, destino = this.efectos, eco = true) { this.toca(this.piano, { t, volumen, paso: tono(n) / 220, destino, eco }); }
  metal(f, t, dura, volumen, destino = this.efectos, eco = this.eco) { for (const d of [-5, 0, 6]) this.tono({ f, t, dura, volumen: volumen / 3, tipo: 'sawtooth', ataque: .022, filtro: Math.min(5600, f * 6.5), destino, eco }).detune.value = d; }

  aire(t, dura, volumen, desde, hasta, q = .8, tipo = 'bandpass') {
    const b = this.ctx.createBiquadFilter(), g = this.ctx.createGain(), s = this.ctx.createBufferSource();
    b.type = tipo; b.Q.value = q;
    b.frequency.setValueAtTime(desde, t);
    b.frequency.exponentialRampToValueAtTime(hasta, t + dura);
    g.gain.setValueAtTime(.0001, t);
    g.gain.linearRampToValueAtTime(volumen, t + dura * .25);
    g.gain.exponentialRampToValueAtTime(.0001, t + dura);
    s.buffer = this.soplo; s.loop = true;
    s.connect(b).connect(g).connect(this.efectos);
    s.start(t); s.stop(t + dura + .02);
  }

  // -- Las cartas ----------------------------------------------------------------

  desliza() { this.toca(this.papel, { volumen: 1.6, paso: azar(.85, 1.2), lado: azar(-.3, .3) }); }
  reparte() { this.toca(this.papel, { volumen: 1, paso: azar(1.1, 1.5), lado: azar(-.5, .5) }); this.toca(this.hoja, { volumen: .6, paso: azar(.8, 1.1) }); }
  pone() { this.toca(this.carton, { volumen: 2.3, paso: azar(.92, 1.1) }); this.toca(this.hoja, { volumen: 1 }); }
  roba(i = 0) { this.toca(this.papel, { volumen: 1.4, paso: Math.min(1.8, 1 + i * .035) }); this.toca(this.carton, { volumen: .8, paso: 1.6 + Math.min(i, 12) * .04 }); }
  baraja() {
    const t = this.ctx.currentTime;
    for (const [d, n, sube] of [[0, 26, 1], [.52, 26, 1.12]]) for (let i = 0; i < n; i++) this.toca(this.hoja, { t: t + d + i * .0155 + azar(0, .004), volumen: .16 + .2 * Math.sin(i / n * 3.14), paso: (.8 + i / n * .5) * sube, lado: i % 2 ? .25 : -.25 });
    this.aire(t + 1.02, .3, .2, 2600, 700, .7);
    this.toca(this.carton, { t: t + 1.28, volumen: .7, paso: .8 });
  }
  tic(q = 0) { const t = this.ctx.currentTime; this.toca(this.papel, { volumen: 1, paso: 1.3 }); this.tecla(64 + Math.round(q * 17), t, .6); }

  // -- Los golpes ----------------------------------------------------------------

  golpe(f = 1) {
    const t = this.ctx.currentTime;
    this.toca(this.puno, { volumen: Math.min(2, 1 + f * .42), paso: azar(1.05, 1.14) / (1 + f * .1), eco: f > .7 });
    this.toca(this.congaSeca, { volumen: 1, paso: .8 });
    if (f > .9) { this.aire(t, .35, .22 * f, 1900, 260, .7); this.bulla(f); }
    if (f >= 1.5) this.toca(this.puno, { t: t + .09, volumen: .7, paso: .7, eco: true });
  }
  explota() { const t = this.ctx.currentTime; this.toca(this.bomba, { volumen: 1.1, eco: true }); this.toca(this.puno, { volumen: 1.2, paso: .62 }); for (let i = 0; i < 12; i++) this.toca(this.palo, { t: t + azar(.15, 1.2), volumen: azar(.03, .1), paso: azar(.6, 1.7), lado: azar(-.9, .9), eco: true }); this.bulla(2.4); }
  silba() { const t = this.ctx.currentTime; this.tono({ f: 1500, t, dura: .62, volumen: .17, tipo: 'triangle', ataque: .05 }).frequency.exponentialRampToValueAtTime(420, t + .58); this.aire(t, .6, .6, 3200, 600, 1.3); }
  // El público responde: ruido con garganta que sube y se apaga.
  bulla(f = 1) { const t = this.ctx.currentTime + .08; for (const [x, v] of [[620, .34], [1180, .24], [2500, .08]]) this.aire(t + azar(0, .08), .9 + f * .5, v * Math.min(1.5, .35 + f * .35), x * .8, x * 1.25, 1.7); }
  campana() { this.toca(this.campanazo, { volumen: .55 }); this.toca(this.campanazo, { t: this.ctx.currentTime + .22, volumen: .5 }); this.toca(this.campanazo, { t: this.ctx.currentTime + .44, volumen: .55 }); }
  salta() { const t = this.ctx.currentTime; this.tono({ f: 300, t, dura: .3, volumen: .22, tipo: 'triangle' }).frequency.exponentialRampToValueAtTime(980, t + .16); this.toca(this.congaSeca, { t: t + .2, volumen: .8 }); }
  reversa() { const t = this.ctx.currentTime; this.aire(t, .3, .32, 500, 2400, 1.2); this.aire(t + .28, .36, .32, 2400, 460, 1.2); [71, 67, 64, 67, 71].forEach((n, i) => this.tecla(n, t + i * .075, .3)); }
  cambio() { const t = this.ctx.currentTime; this.aire(t, .85, .4, 300, 1700, 1); for (let i = 0; i < 12; i++) this.toca(this.papel, { t: t + i * .055, volumen: .9, paso: azar(.8, 1.5), lado: Math.sin(i) * .7 }); }
  gira() { const t = this.ctx.currentTime; let x = 0; for (let i = 0; i < 20; i++) { this.toca(this.casco, { t: t + x, volumen: 1.2, paso: 1.1 - i * .012 }); x += .024 + i * .0036; } }
  uno() { const t = this.ctx.currentTime; [[69, 0], [73, .09], [76, .18], [81, .27]].forEach(([n, d]) => { this.tecla(n, t + d, .5); this.metal(tono(n), t + d, d > .2 ? .7 : .14, .2); }); this.toca(this.cencerro, { t: t + .27, volumen: .5, eco: true }); this.bulla(1); }
  silbato() { const t = this.ctx.currentTime; for (const [d, l] of [[0, .16], [.22, .5]]) for (const f of [2050, 2135]) { const o = this.tono({ f, t: t + d, dura: l, volumen: .2, tipo: 'square', ataque: .01 }), m = this.ctx.createOscillator(), g = this.ctx.createGain(); m.frequency.value = 34; g.gain.value = 90; m.connect(g).connect(o.frequency); m.start(t + d); m.stop(t + d + l); } this.bulla(.8); }
  nocaut() {
    const t = this.ctx.currentTime;
    this.toca(this.puno, { volumen: 1.5, paso: .8, eco: true });
    this.toca(this.puno, { t: t + .55, volumen: 1.2, paso: .5, eco: true });
    this.toca(this.bomba, { t: t + .55, volumen: .5, paso: .8 });
    for (let i = 0; i < 3; i++) this.toca(this.campanazo, { t: t + 1.1 + i * .26, volumen: .6 });
    this.bulla(3);
  }
  victoria() {
    const t = this.ctx.currentTime + .1, p = .158;
    // Mambo de metales en clave, con campana y aplausos
    [[2, 76, .8], [4, 76, .8], [7, 74, .8], [8, 76, 2.4], [14, 72, .8], [16, 74, .8], [18, 76, .8], [20, 81, 7]].forEach(([i, n, d]) => { for (const x of [0, -5, -9]) this.metal(tono(n + x), t + i * p, d * p * 1.4, .24); this.metal(tono(n - 12), t + i * p, d * p * 1.4, .18); });
    for (let i = 0; i < 28; i++) { if (i % 2 === 0) this.toca(this.cencerro, { t: t + i * p, volumen: i % 4 ? .2 : .42 }); if (CLAVE.has(i % 16)) this.toca(this.palo, { t: t + i * p, volumen: .5 }); }
    this.toca(this.puno, { t: t + 20 * p, volumen: 1, eco: true });
    this.toca(this.campanazo, { t: t + 20 * p, volumen: .5 });
    this.bulla(3);
    for (let i = 0; i < 90; i++) this.toca(this.congaSeca, { t: t + azar(.6, 4.6), volumen: azar(.03, .1), paso: azar(1.4, 2.4), lado: azar(-.9, .9) });
  }
  turno() { const t = this.ctx.currentTime; [[76, 0], [81, .1]].forEach(([n, d]) => { this.tecla(n, t + d, .55); }); this.toca(this.cencerro, { t: t + .1, volumen: .35 }); }
  apura() { this.toca(this.palo, { volumen: 1.7 }); }
  falla() { const t = this.ctx.currentTime; [233, 220].forEach((f, i) => this.tono({ f, t: t + i * .13, dura: .18, volumen: .34, tipo: 'sawtooth', filtro: 1100 })); }
  toque() { this.toca(this.casco, { volumen: 1.5 }); }
  entra() { const t = this.ctx.currentTime; this.toca(this.conga, { volumen: .6 }); this.toca(this.conga, { t: t + .11, volumen: .7, paso: 1.33 }); this.tecla(76, t + .11, .3); }
  caja() { const t = this.ctx.currentTime; this.toca(this.cencerro, { volumen: .5, paso: 1.5 }); [84, 88, 93].forEach((n, i) => this.tecla(n, t + .05 + i * .05, .3)); }

  // -- La tribuna ----------------------------------------------------------------

  pop() { const t = this.ctx.currentTime; if (t < (this.otroPop ?? 0)) return; this.otroPop = t + .05; this.toca(this.plop, { volumen: 1, paso: azar(.8, 1.5), lado: azar(-.6, .6) }); }
  lanza() { this.aire(this.ctx.currentTime, .55, .7, 500, 1600, 1.4); }
  tomate() { const t = this.ctx.currentTime; this.toca(this.puno, { volumen: 1.2, paso: 1.7 }); this.aire(t, .28, .7, 1500, 260, .9); for (let i = 0; i < 4; i++) this.toca(this.plop, { t: t + .06 + i * .05, volumen: .28, paso: azar(.4, .8) }); }
  porrazo() { this.toca(this.puno, { volumen: 1.7, paso: 1.2, eco: true }); this.toca(this.cencerro, { volumen: .35, paso: .7 }); this.bulla(.6); }
  flores() { const t = this.ctx.currentTime; [76, 81, 85, 88].forEach((n, i) => this.tecla(n, t + i * .06, .3)); }

  // Murmullo de arena llena. Sube con la bulla.
  murmullo(nivel) {
    if (!this.listo) return;
    if (!this.publico) {
      const g = this.ctx.createGain();
      g.gain.value = 0;
      for (const [f, q, v] of [[430, 1.4, .5], [950, 2.2, .3], [2200, 2.6, .1]]) {
        const aire = this.ctx.createBufferSource(), boca = this.ctx.createBiquadFilter(), va = this.ctx.createGain(), vaiven = this.ctx.createOscillator(), cuanto = this.ctx.createGain();
        aire.buffer = this.soplo; aire.loop = true; aire.playbackRate.value = azar(.92, 1.08);
        boca.type = 'bandpass'; boca.frequency.value = f; boca.Q.value = q;
        va.gain.value = v; vaiven.frequency.value = azar(.18, .5); cuanto.gain.value = v * .35;
        vaiven.connect(cuanto).connect(va.gain);
        vaiven.start();
        aire.connect(boca).connect(va).connect(g);
        aire.start(0, Math.random());
      }
      g.connect(this.efectos);
      this.publico = g;
    }
    this.publico.gain.setTargetAtTime(nivel, this.ctx.currentTime, .4);
  }

  // -- Narrador ------------------------------------------------------------------

  // Reparte las frases de cada momento sin repetir hasta que salgan todas.
  escoger(tema) {
    if (!VOCES[tema]) return null;
    let bolsa = this.bolsas.get(tema);
    if (!bolsa?.length) { const n = VOCES[tema], ultima = this.ultimas?.[tema]; bolsa = Array.from({ length: n }, (_, i) => i).sort(() => Math.random() - .5); if (n > 1 && bolsa.at(-1) === ultima) bolsa.reverse(); this.bolsas.set(tema, bolsa); }
    const i = bolsa.pop();
    (this.ultimas ??= {})[tema] = i;
    return `${tema}-${i}`;
  }

  // Lo que pasa en el ring, contado en voz alta.
  contar(que, s) {
    if (!this.activos.voz || !this.listo) return;
    if (que === 'juega') {
      const mas = { 2: 'mas2', 4: 'mas4', 6: 'mas6', 10: 'mas10' }[/mas(\d+)|reversa(4)/.exec(s.carta)?.slice(1).find(Boolean)];
      if (/ruleta/.test(s.carta)) return this.decir(this.escoger('ruleta'));
      if (mas) {
        const fuerte = mas !== 'mas2';
        if (fuerte || !this.habla) this.decir(this.escoger(/reversa4/.test(s.carta) ? 'reversa4' : mas), fuerte ? .1 : 0);
        if (s.total >= 6 && s.apilada !== false && s.total > Number(mas.slice(3)) && VOCES[`van-${s.total}`]) this.decir(`van-${s.total}`, .05, true);
      }
      return undefined;
    }
    if (que === 'come') { if (s.cuantas >= 6) this.decir(this.escoger('comio'), .15); return undefined; }
    if (que === 'gana') return this.decir(this.escoger(s.nocaut ? 'solo' : 'gana'), .5);
    const [tema, cuanto, fuerza] = DICE[que] ?? [];
    if (!tema || Math.random() > cuanto || (!fuerza && this.habla)) return undefined;
    return this.decir(this.escoger(tema), .1);
  }

  async cargarVoz(clave) {
    if (!this.voces.has(clave)) this.voces.set(clave, fetch(`/voz/${clave}.mp3`).then((r) => r.arrayBuffer()).then((b) => this.ctx.decodeAudioData(b)).catch(() => { this.voces.delete(clave); return null; }));
    return this.voces.get(clave);
  }

  get habla() { return this.listo && (this.hastaVoz ?? 0) > this.ctx.currentTime; }

  // Con despues, espera a que termine lo que se está diciendo; sin él, lo interrumpe.
  decir(clave, espera = 0, despues = false) {
    if (!this.listo || !clave) return;
    const pedido = this.ctx.currentTime;
    if (!despues) this.vez = (this.vez ?? 0) + 1;
    const { vez, fila } = this;
    this.fila = (async () => {
      const buffer = await this.cargarVoz(clave);
      if (despues) await fila;
      if (!buffer || vez !== this.vez) return;
      const t = Math.max((despues ? Math.max(this.hastaVoz ?? 0, pedido) : pedido) + espera, this.ctx.currentTime);
      if (!despues) { for (const voz of this.hablando) voz.stop(t); this.hablando = []; }
      this.hablando.push(this.toca(buffer, { t, volumen: 1.25, destino: this.canto }));
      this.hastaVoz = t + buffer.duration;
      if (this.activos.voz) { this.paso_.gain.setTargetAtTime(.5, t, .06); this.paso_.gain.setTargetAtTime(1, this.hastaVoz, .3); }
      if (this.sonando) { this.fondo.gain.setTargetAtTime(this.volumen * .35, t, .1); this.fondo.gain.setTargetAtTime(this.volumen, this.hastaVoz, .5); }
    })();
  }

  // -- Salsa en vivo ---------------------------------------------------------------

  get volumen() { return { sala: .4, juego: .17, cierre: .34, podio: .44 }[this.modo] ?? .3; }

  musica(quiere) {
    this.quiereMusica = quiere;
    if (!this.listo) return;
    const suena = quiere && this.activos.musica;
    const pieza = suena ? this.modo : null;
    if (pieza === this.pieza) return;
    const seguia = this.pieza && pieza;
    this.pieza = pieza;
    const t = this.ctx.currentTime;
    this.fondo.gain.cancelScheduledValues(t);
    this.fondo.gain.setTargetAtTime(suena ? this.volumen : 0, t, .35);
    if (seguia) return;
    clearInterval(this.sonando);
    this.sonando = null;
    if (!suena) return;
    this.pulso = 0;
    this.siguiente = t + .1;
    this.sonando = setInterval(() => { while (this.siguiente < this.ctx.currentTime + .5) this.salsa(this.siguiente); }, 200);
  }

  // sala, juego, cierre, podio o silencio.
  ambiente(modo) { this.modo = modo; this.musica(modo !== 'silencio'); }

  salsa(t) {
    const d = { destino: this.fondo }, eco = this.ecoFondo, i = this.pulso % 16, clave = Math.floor(this.pulso / 16), acorde = RUEDA[clave % 8], sigue = RUEDA[(clave + 1) % 8];
    const tranqui = this.modo === 'juego', vuelta = Math.floor(clave / 8) % 4, figura = { sala: .162, juego: .168, cierre: .162, podio: .15 }[this.modo] ?? .162, columpio = i % 2 ? .006 : 0;
    t += columpio;
    if (CLAVE.has(i)) this.toca(this.palo, { t, volumen: .3, lado: .35, eco, ...d });
    const mano = TUMBAO[i];
    if (mano === 'abre') this.toca(this.conga, { t, volumen: i % 2 ? .62 : .5, paso: i === 14 ? 1 : 1.18, lado: -.3, ...d });
    else if (mano === 'seco') this.toca(this.congaSeca, { t, volumen: .42, lado: -.3, eco, ...d });
    else this.toca(this.congaPunta, { t, volumen: .3, lado: -.3, ...d });
    // Bajo anticipado: suelta la fundamental del acorde que viene
    const bajo = { 3: acorde[0] + 7, 6: acorde[0], 11: acorde[0] + 7, 14: sigue[0] }[i];
    if (bajo) this.tono({ f: tono(bajo > 52 ? bajo - 12 : bajo), t, dura: .44, volumen: .52, tipo: 'triangle', ataque: .006, eco: null, ...d });
    if (MONTUNO[i] !== undefined && !(tranqui && vuelta % 2)) { const n = acorde[MONTUNO[i]], v = (i === 0 ? .4 : .3) * (tranqui ? .8 : 1); this.tecla(n, t, v, this.fondo, eco); this.tecla(n + 12, t, v * .8, this.fondo, eco); }
    if (!tranqui || vuelta === 3) {
      if (vuelta % 2) { if (i % 2 === 0) this.toca(this.cencerro, { t, volumen: i % 4 ? .1 : .26, lado: .25, ...d }); } else if (CASCARA.has(i)) this.toca(this.casco, { t, volumen: i % 4 ? .22 : .32, lado: .25, ...d });
    }
    const nota = !tranqui && vuelta % 2 ? NOTAS[MAMBO[(clave % 8) * 16 + i]] : 0;
    if (nota) { let largo = 1; while (largo < 4 && MAMBO[(clave % 8) * 16 + i + largo] === '-') largo += 1; for (const [x, v] of [[0, .13], [-12, .07], [-5, .05]]) this.metal(tono(nota + x), t, figura * largo * .9, v, this.fondo, eco); }
    // Repique al cerrar la vuelta
    if (clave % 8 === 7 && i >= 10 && !tranqui) this.toca(this.congaSeca, { t, volumen: .45, paso: 1.5 - (i - 10) * .09, lado: .3, eco, ...d });
    this.pulso += 1;
    this.siguiente += figura;
  }
}
