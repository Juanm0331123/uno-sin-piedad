import { BoxGeometry, Euler, Mesh, MeshBasicMaterial, NeutralToneMapping, PCFShadowMap, PMREMGenerator, PerspectiveCamera, Quaternion, SRGBColorSpace, Scene, Vector3, WebGLRenderer } from './tres.js';
import { Camara } from '/camara.js';
import { esperar, sinMovimiento } from '/comun.js';
import { Arena } from './arena.js';
import { Cartel } from './cartel.js';
import { Guantes, PARES, Peleador, Resorte } from './guantes.js';
import { cargarModelo } from './modelos.js';
import { Naipes, cara, cargarCaras } from './naipes.js';

const PI = Math.PI, RAD = PI / 180, CLAVE = 'uno-nivel';
const NIVELES = [
  { puntos: .75, filas: 4, salto: .95, sombra: 0, haces: 0, fondo: .25, cada: 3 },
  { puntos: 1, filas: 6, salto: .85, sombra: 512, haces: 2, fondo: .28, cada: 2 },
  { puntos: 1.5, filas: 8, salto: .76, sombra: 1024, haces: 4, fondo: .34, cada: 2 },
  { puntos: 2, filas: 10, salto: .72, sombra: 2048, haces: 4, fondo: .4, cada: 2 },
];
const BASE = { h: { dist: 7.5, alza: 49, mira: [0, -.42, 0] }, v: { dist: 10.4, alza: 54, mira: [0, -1.45, 0] } };
const TOMAS = {
  sala: { h: { dist: 9.6, alza: 30, mira: [0, 0, .35] }, v: { dist: 15, alza: 34, mira: [0, 0, 1.4] } },
  cierre: { h: { dist: 8.6, alza: 38, mira: [0, 0, 0] }, v: { dist: 14, alza: 42, mira: [0, 0, 1] } },
  podio: { h: { dist: 8.8, alza: 25, mira: [0, 0, .9] }, v: { dist: 14, alza: 30, mira: [0, 0, 1.6] } },
};
const VOLTEADA = new Quaternion().setFromEuler(new Euler(0, PI, 0)), CERCA = 2.55, SOBRE = 1.55;
const v1 = new Vector3(), v2 = new Vector3(), q1 = new Quaternion(), q2 = new Quaternion(), e1 = new Euler();

export class Hondo {
  constructor(raiz, { mano = null, alCuadro = () => {}, alRendirse = () => {} } = {}) {
    Object.assign(this, { raiz, mano, alCuadro, alRendirse, hondo: true, carta_: 0, vuelos: new Set(), gente: new Map(), pila: null, tope: [], cuadros: 0, modo: 'sala', t: 0 });
    this.lienzo = document.createElement('canvas');
    this.lienzo.className = 'hondo';
    const contexto = this.lienzo.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true });
    if (!contexto) throw new Error('Este equipo no tiene aceleración 3D.');
    // Sin tarjeta de video el 3D se dibuja con el procesador y se traba: ahí queda mejor la imagen.
    const quien = contexto.getParameter(contexto.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? contexto.RENDERER);
    if (/swiftshader|llvmpipe|softpipe|basic render|software/i.test(quien)) throw new Error('Este equipo dibuja sin tarjeta de video.');
    const guardado = localStorage.getItem(CLAVE);
    this.nivel = guardado === null ? (matchMedia('(pointer: coarse)').matches ? 2 : 3) : Number(guardado);
    this.render = new WebGLRenderer({ canvas: this.lienzo, context: contexto });
    this.render.autoClear = false;
    this.render.outputColorSpace = SRGBColorSpace;
    this.render.toneMapping = NeutralToneMapping;
    this.render.shadowMap.enabled = NIVELES[this.nivel].sombra > 0;
    this.render.shadowMap.type = PCFShadowMap;
    this.lienzo.addEventListener('webglcontextlost', (ev) => { ev.preventDefault(); this.apagar(); this.alRendirse(); });
    this.base = new Camara();
    this.camara = new PerspectiveCamera(40, 1, .4, 60);
    this.toma = { az: 40, alza: 30, dist: 10, mira: new Vector3(0, 0, .3) };
    this.quiere = { az: 0, alza: 49, dist: 7.5, mira: new Vector3() };
    this.ritmo = 2.2;
    this.empuje = new Resorte(90, 9);
    this.rol = new Resorte(26, 8);
    this.temblor = 0;
    this.raton = { x: 0, y: 0, vx: 0, vy: 0 };
    this.naipesMano = new Map();
    this.mio = { pega: new Resorte(230, 14), alza: new Resorte(110, 11), y: new Resorte(120, 13), x: new Resorte(170, 13), cae: new Resorte(40, 11) };
    this.lentos = [];
    addEventListener('pointermove', (ev) => { this.raton.x = ev.clientX / innerWidth - .5; this.raton.y = ev.clientY / innerHeight - .5; this.dedo = { x: ev.clientX, y: ev.clientY }; this.fino = ev.pointerType === 'mouse'; }, { passive: true });
  }

  async cargar() {
    const n = NIVELES[this.nivel], e = this.escena = new Scene();
    const pm = new PMREMGenerator(this.render), estudio = this.estudio(), entorno = pm.fromScene(estudio, .03).texture;
    e.environment = entorno;
    e.environmentRotation.set(PI / 2, 0, 0);
    e.environmentIntensity = .55;
    this.arena = new Arena(e, n);
    this.cartel = new Cartel(entorno);
    const [atlas, guante] = await Promise.all([cargarCaras(Math.min(8, this.render.capabilities.getMaxAnisotropy())), cargarModelo('/ring/guante.bin'), this.cartel.lista, ...this.arena.esperan]);
    this.naipes = new Naipes(atlas);
    this.guantes = new Guantes(guante);
    e.add(this.naipes.malla, this.naipes.sellos, ...this.guantes.mallas);
    this.medir();
    this.armarCamara(0);
    await Promise.all([this.render.compileAsync(e, this.camara), this.render.compileAsync(this.arena.detras, this.camara)]);
    // Las letras que más se usan quedan listas de una vez.
    for (const c of '+0123456789¡!UnoNcautRersSl') this.cartel.glifo(c);
    return this;
  }
  estudio() {
    const s = new Scene(), pon = (color, fuerza, [x, y, z], [a, b, c]) => { const m = new Mesh(new BoxGeometry(a, b, c), new MeshBasicMaterial({ color })); m.material.color.multiplyScalar(fuerza); m.position.set(x, y, z); s.add(m); };
    pon('#ffffff', 9, [0, 9, 0], [9, .2, 6]);
    pon('#ffd9a0', 5, [-9, 3, 3], [.2, 4, 6]);
    pon('#9fc0ff', 4, [9, 2, 2], [.2, 3, 7]);
    pon('#ffffff', 5, [0, 3, 10], [7, 1.2, .2]);
    pon('#3a2c40', 1, [0, -9, 0], [24, .2, 24]);
    pon('#241c2c', 1, [0, 0, -12], [24, 24, .2]);
    return s;
  }

  encender() { this.vivo = true; this.antes = performance.now(); requestAnimationFrame((t) => this.cuadro(t)); }
  apagar() { this.vivo = false; for (const v of this.vuelos) v.fin?.(); this.vuelos.clear(); }

  // -- Medidas, iguales a las del ring en imagen ------------------------------------------

  get forma() { return this.base.forma; }
  get k() { return this.base.k; }
  get carta() { return this.base.carta; }
  medir() {
    const b = this.base.medir(), n = NIVELES[this.nivel];
    Object.assign(this, { ancho: b.ancho, alto: b.alto, cx: b.cx, cy: b.cy, f: b.f });
    this.render.setPixelRatio(Math.min(devicePixelRatio, n.puntos) * (this.rebaja ?? 1));
    this.render.setSize(this.ancho, this.alto, false);
    this.camara.fov = 2 * Math.atan(this.alto / 2 / this.f) / RAD;
    this.camara.aspect = this.ancho / this.alto;
    this.camara.updateProjectionMatrix();
    this.arena?.medir(this.ancho, this.alto);
    this.cartel?.medir(this.ancho, this.alto);
    return this;
  }
  proyecta(p) { v1.copy(p).project(this.camara); return { x: (v1.x + 1) / 2 * this.ancho, y: (1 - v1.y) / 2 * this.alto }; }
  ve(x, y, z = 0) { return this.proyecta(v2.set(x, y, z)); }
  // Lo mismo, pero con la cámara en su sitio.
  enBase(x, y, z = 0) {
    const b = BASE[this.forma], a = b.alza * RAD, dy = y - b.mira[1] + b.dist * Math.cos(a), dz = z - b.mira[2] - b.dist * Math.sin(a), hondo = dy * Math.cos(a) - dz * Math.sin(a);
    return { x: this.cx + x / hondo * this.f, y: this.cy - (dy * Math.sin(a) + dz * Math.cos(a)) / hondo * this.f };
  }
  // El punto del aire, a cierta altura, que queda bajo un pixel con la cámara en su sitio.
  punto(px, py, z = 0) {
    const b = BASE[this.forma], a = b.alza * RAD, ojo = new Vector3(b.mira[0], b.mira[1] - b.dist * Math.cos(a), b.mira[2] + b.dist * Math.sin(a));
    const d = new Vector3((px - this.cx) / this.f, -(py - this.cy) / this.f, -1), dy = d.y * Math.sin(a) + Math.cos(a), dz = d.y * Math.cos(a) - Math.sin(a), n = (z - ojo.z) / dz;
    return { p: new Vector3(ojo.x + d.x * n, ojo.y + dy * n, z), hondo: n };
  }
  pisa(px, py) { const { p } = this.punto(px, py); return [p.x, p.y]; }

  // Poses: fijas en el ring, o pegadas a la cámara.
  suelo(x, y, { z = 0, giro = 0, ancho = this.carta, abajo = false } = {}) {
    const q = new Quaternion().setFromEuler(new Euler(0, 0, giro));
    if (abajo) q.multiply(VOLTEADA);
    return { p: new Vector3(x, y, z + .01), q, s: ancho, propia: 0 };
  }
  pantalla(x, y, ancho, { giro = 0, abajo = false, z = 0 } = {}) {
    const d = CERCA - z / 260;
    return { propia: 1, vivo: (p, q) => { p.set((x - this.cx) / this.f * d, -(y - this.cy) / this.f * d, -d).applyMatrix4(this.camara.matrixWorld); q.setFromEuler(e1.set(0, 0, -giro)); if (abajo) q.multiply(VOLTEADA); q.premultiply(this.camara.quaternion); return ancho / this.f * d; } };
  }
  poseDe(id, giro = 0) {
    const g = this.gente.get(id);
    if (!g) return this.pantalla(this.cx, this.alto + 40, 60, { abajo: true });
    return { propia: .45, vivo: (p, q) => { g.centro(this.camara.quaternion, p); q.setFromEuler(e1.set(-.16, 0, -giro)).multiply(VOLTEADA).premultiply(this.camara.quaternion); return 1.72 * g.em * g.talla; } };
  }
  leer(pose, p, q) { if (pose.vivo) return pose.vivo(p, q); p.copy(pose.p); q.copy(pose.q); return pose.s; }

  // -- Lo que hay en el ring -----------------------------------------------------------------

  luz(color, ya) { this.arena.luz(color, ya); }
  tiradas(van) { this.tope = van.map(({ id, pose }) => ({ cual: cara(id), ...pose })); }
  monton(n, lugar) {
    const van = Math.ceil(n / 4), s = (i, k) => { const x = Math.sin(i * 91.7 + k * 47.3) * 43758.5; return (x - Math.floor(x)) * 2 - 1; };
    this.pila = Array.from({ length: van }, (_, i) => this.suelo(lugar[0] + s(i, 1) * .012, lugar[1] + s(i, 2) * .012, { z: i * .0128 * this.carta, giro: .03 + s(i, 3) * .022, abajo: true }));
  }
  get altoPila() { return (this.pila?.length ?? 0) * .0128 * this.carta + .02; }
  sentido(s, visible = true) { this.arena.voltear(s); this.arena.vuelta.visible = visible; }
  senalar(id, soy) {
    if (!id) return this.arena.senalar(null);
    if (soy) return this.arena.senalar(new Vector3(0, -2.6, 0));
    const g = this.gente.get(id);
    return g && this.arena.senalar(g.ancla);
  }

  // Una carta suelta en el aire, que se puede mandar de un lado a otro.
  suelta(id, pose) {
    const v = { cual: cara(id), de: pose, a: pose, t: 1, dura: 1, espera: 0, o: {} };
    this.vuelos.add(v);
    return {
      ir: (hasta, { ms, retardo = 0, ...o }) => {
        v.fin?.();
        const de = { p: new Vector3(), q: new Quaternion(), propia: v.a.propia };
        Object.assign(v, { de: v.a.vivo ? v.a : Object.assign(de, { s: this.leer(v.a, de.p, de.q) }), a: hasta, t: 0, dura: ms / 1000, espera: retardo / 1000, o });
        // Con la pestaña escondida no hay cuadros: el reloj lo resuelve igual.
        return Promise.race([new Promise((si) => { v.fin = si; }), esperar(ms + retardo + 350)]);
      },
      quitar: () => { v.fin?.(); this.vuelos.delete(v); },
    };
  }
  limpiar() { for (const v of this.vuelos) v.fin?.(); this.vuelos.clear(); }

  peleadores(van, letra) {
    const hay = new Set(van.map((x) => x.id));
    for (const id of this.gente.keys()) if (!hay.has(id)) this.gente.delete(id);
    for (const { id, i, x, y } of van) {
      const g = this.gente.get(id) ?? new Peleador(id, i), { p, hondo } = this.punto(x, y, SOBRE);
      g.ancla.copy(p);
      g.em = letra * hondo / this.f;
      g.talla = van.length > 8 || this.forma === 'v' ? 1.18 : 1.5;
      this.gente.set(id, g);
    }
  }
  color(i) { return PARES[i % PARES.length]; }
  miColor(i) { this.mio.color = PARES[i % PARES.length]; }
  ponerDe(id, { cuantas, fuera, turno }) {
    const g = this.gente.get(id);
    if (g) Object.assign(g, cuantas !== undefined && { cuantas }, fuera !== undefined && { fuera }, turno !== undefined && { turno });
  }
  enPantalla(id) { const g = this.gente.get(id); return g ? this.proyecta(g.ancla) : null; }
  sitio(id) { const g = this.gente.get(id); return g ? this.proyecta(g.centro(this.camara.quaternion, v2)) : null; }
  golpe(id, tipo, f = 1, soy = false) {
    if (soy) {
      const m = this.mio;
      if (tipo === 'lanza') { m.pega.v += 15 * f; }
      if (tipo === 'recibe') { m.y.v -= 9 * f; m.x.v += (Math.random() < .5 ? -1 : 1) * 7 * f; this.rol.v += (Math.random() < .5 ? -1 : 1) * .45 * f; }
      if (tipo === 'alza') m.alza.v += 14 * f;
      if (tipo === 'cae') { this.rol.v += 5.5; this.caida = this.t + 1.5; m.cae.quiere = 1; }
      return;
    }
    const g = this.gente.get(id);
    if (!g) return;
    const a = this.proyecta(g.ancla), d = [this.cx - a.x, a.y - this.cy], l = Math.hypot(...d) || 1;
    g.golpe(tipo, f, [d[0] / l, d[1] / l]);
  }
  celebrar(id) { for (const g of this.gente.values()) g.celebra = g.id === id; this.mio.alza.quiere = id === 'yo' ? 1 : 0; this.festeja = Boolean(id); }

  sacudir(f = 1) {
    this.temblor = Math.min(2.6, Math.max(this.temblor, f));
    this.empuje.v += 2.6 * f;
    this.arena.vibra = Math.min(1.5, this.arena.vibra + f * .55);
    this.arena.animar(.25 + f * .32);
  }
  acercar(id, ms = 1500) { const g = this.gente.get(id); if (g) this.mirada = { p: g.ancla, hasta: this.t + ms / 1000 }; }
  presentar() { Object.assign(this.toma, { az: 48, alza: 22, dist: BASE[this.forma].dist * 1.55 }); this.toma.mira.set(0, 0, .6); this.ritmo = 1.9; }
  poner(modo) {
    if (this.modo === modo) return;
    if (modo === 'juego') this.toma.az = ((this.toma.az % 360) + 540) % 360 - 180;
    this.modo = modo;
    this.ritmo = 1.8;
    this.arena.emocionBase = { sala: .12, juego: .1, cierre: .35, podio: .8 }[modo];
    this.arena.animar(this.arena.emocionBase);
  }
  callar() { this.cartel.callar(); }
  gritar(texto, o) { return this.cartel.gritar(texto, { ...o, y: this.altoGrito ?? .42 }); }
  castigo(total, x, y) { return this.cartel.castigo(total, x, y, this.k); }
  papelillo(n) { this.cartel.papelillo(Math.round(n * (this.nivel < 2 ? .5 : 1))); return true; }

  // -- La cámara -------------------------------------------------------------------------------

  armarCamara(dt) {
    const { toma: c, quiere: w, forma } = this, quieto = sinMovimiento(), juego = this.modo === 'juego', b = juego ? BASE[forma] : TOMAS[this.modo][forma];
    this.ritmo += ((juego ? 3.2 : 2) - this.ritmo) * (1 - Math.exp(-dt * .8));
    w.alza = b.alza;
    w.dist = b.dist;
    w.mira.set(...b.mira);
    if (juego) {
      const g = this.arena.quiereSenal ? this.arena.focoQuiere : null, t = this.t;
      w.az = quieto ? 0 : Math.sin(t * .23) * 1.1 + (g ? -g.x * .75 : 0) + (this.fino ? this.raton.vx * -4.5 : 0);
      w.alza += quieto ? 0 : Math.sin(t * .17) * .5 + (this.fino ? this.raton.vy * 3 : 0);
      if (g && !quieto) { w.mira.x += g.x * .035; w.mira.y += g.y * .02; }
      if (this.mirada && !quieto) { if (this.t < this.mirada.hasta) { w.mira.lerp(this.mirada.p, .42); w.dist *= .74; w.alza -= 7; w.az -= this.mirada.p.x * 2.4; } else this.mirada = null; }
      if (this.caida && !quieto) { if (this.t < this.caida) { w.alza = 26; w.dist *= .82; w.mira.z += .5; } else { this.caida = null; this.mio.cae.quiere = 1; } }
      if (this.festeja && !quieto) { w.alza -= 9; w.dist *= .93; w.az += Math.sin(t * .5) * 9; }
    } else if (!quieto) w.az = this.modo === 'podio' ? Math.sin(this.t * .22) * 28 : c.az + 6;
    else w.az = c.az;
    const va = dt ? 1 - Math.exp(-dt * this.ritmo) : 1;
    if (!juego && this.modo !== 'podio' && !quieto) c.az += dt * 6;
    else c.az += (w.az - c.az) * va;
    c.alza += (w.alza - c.alza) * va;
    c.dist += (w.dist - c.dist) * va;
    c.mira.lerp(w.mira, va);

    this.temblor *= Math.exp(-dt * 5.2);
    const z = this.empuje.paso(dt), s = quieto ? 0 : this.temblor * .035, t = this.t, a = c.az * RAD, h = c.alza * RAD, d = c.dist * (1 - Math.min(.16, Math.max(-.1, z * .055)));
    const { camara: k } = this;
    k.position.set(c.mira.x + d * Math.cos(h) * Math.sin(a), c.mira.y - d * Math.cos(h) * Math.cos(a), c.mira.z + d * Math.sin(h));
    k.up.set(0, 0, 1);
    k.lookAt(c.mira);
    k.rotateZ((quieto ? 0 : this.rol.paso(dt)) + Math.sin(t * 57) * s * .22);
    k.translateX(Math.sin(t * 71) * s);
    k.translateY(Math.cos(t * 63) * s);
    k.updateMatrixWorld();
    k.matrixWorldInverse.copy(k.matrixWorld).invert();
  }

  // -- Cada cuadro --------------------------------------------------------------------------------

  cuadro(ahora) {
    if (!this.vivo) return;
    requestAnimationFrame((t) => this.cuadro(t));
    const dt = Math.min(.05, Math.max(.001, (ahora - this.antes) / 1000));
    this.vigilar(ahora - this.antes);
    this.antes = ahora;
    this.t += dt;
    this.cuadros++;
    const r = this.raton, va = 1 - Math.exp(-dt * 4), { render, naipes, guantes } = this;
    r.vx += (r.x - r.vx) * va;
    r.vy += (r.y - r.vy) * va;
    this.armarCamara(dt);
    this.arena.cuadro(dt, this.camara, this.cuadros, render);

    naipes.empezar();
    guantes.empezar();
    if (this.modo === 'juego') {
      for (const c of this.pila ?? []) naipes.poner(null, c.p, c.q, c.s);
      for (const c of this.tope) naipes.poner(c.cual, c.p, c.q, c.s);
      const g = this.camara.quaternion;
      for (const p of this.gente.values()) { p.mover(dt); p.pintar(this.t, g, naipes, guantes); }
      this.volar(dt);
      if (this.mano) this.pintarMano(dt);
    }
    naipes.acabar();
    guantes.acabar();

    render.clear();
    render.render(this.escena, this.camara);
    if (this.cartel.hay) { this.cartel.cuadro(dt); render.clearDepth(); render.render(this.cartel.escena, this.cartel.camara); }
    this.alCuadro();
  }

  volar(dt) {
    const pa = v1, pb = v2;
    for (const v of this.vuelos) {
      if (v.t < 1) {
        if (v.espera > 0) { v.espera -= dt; continue; }
        v.t = Math.min(1, v.t + dt / v.dura);
      }
      const { arco = 1, vueltas = 0, giros = 0, ritmo = (t) => 1 - (1 - t) ** 2.4 } = v.o, t = ritmo(v.t), sa = this.leer(v.de, pa, q1), sb = this.leer(v.a, pb, q2);
      pa.lerp(pb, t);
      pa.z += 4 * t * (1 - t) * arco * .8;
      q1.slerp(q2, t);
      if (vueltas) q1.multiply(q2.setFromEuler(e1.set(0, vueltas * 2 * PI * t, 0)));
      if (giros) q1.multiply(q2.setFromEuler(e1.set(0, 0, giros * 2 * PI * (1 - t))));
      this.naipes.poner(v.cual, pa, q1, sa + (sb - sa) * t, Math.sin(PI * t) * .75 * (v.t < 1 ? 1 : 0), 0, 0, (v.de.propia ?? 0) + ((v.a.propia ?? 0) - (v.de.propia ?? 0)) * t);
      if (v.t >= 1 && v.fin) { v.fin(); v.fin = null; }
    }
  }

  // La mano propia: cartas de verdad frente a la cámara, entre los dos guantes.
  pintarMano(dt) {
    const m = this.mano, { lugares, cartas, caja } = m, k = this.camara, f = this.f, va = 1 - Math.exp(-dt * 17), toca = m.sirven !== null && m.sirven !== undefined, n = cartas.length;
    this.alerta = (this.alerta ?? 0) + ((toca ? 1 : 0) - (this.alerta ?? 0)) * (1 - Math.exp(-dt * 7));
    for (const id of this.naipesMano.keys()) if (!m.naipes.has(id)) this.naipesMano.delete(id);
    const lleva = (x, y, d, salida) => salida.set((x - this.cx) / f * d, -(y - this.cy) / f * d, -d).applyMatrix4(k.matrixWorld);
    if (lugares && caja) cartas.forEach((id, i) => {
      const l = lugares.get(id), nodo = m.naipes.get(id);
      if (!l || !nodo) return;
      if (nodo.classList.contains('oculta')) { this.naipesMano.delete(id); return; }
      const alzada = m.alzada === id, sirve = m.sirven?.has(id), u = (l.x / caja.width - .5) * 2, baja = (1 - this.alerta) * l.ancho * .1;
      const x = caja.left + l.x, y = caja.top + l.y - (alzada ? Math.max(l.ancho * .46, 34) : sirve ? l.ancho * .13 : 0) + baja, w = l.ancho * (alzada ? 1.26 : 1);
      let c = this.naipesMano.get(id);
      // Llega volteada desde el centro y se destapa sola.
      if (!c) this.naipesMano.set(id, c = m.recien?.has(id) ? { x: caja.left + caja.width / 2, y: caja.top + caja.height * .5, w, g: 0, rx: 0, ry: PI, z: 0, si: 0, no: 0 } : { x, y, w, g: l.giro, rx: 0, ry: 0, z: 0, si: 0, no: 0 });
      const d = this.dedo, px = alzada && d ? Math.max(-1, Math.min(1, (d.x - x) / w * 1.6)) : 0, py = alzada && d ? Math.max(-1, Math.min(1, (d.y - y) / w)) : 0;
      const h = { x, y, w, g: alzada ? 0 : l.giro, rx: alzada ? py * .3 : -.1 - (1 - this.alerta) * .22, ry: alzada ? px * .42 : u * -.16, z: alzada ? .2 : 0, si: sirve ? 1 : 0, no: toca && !sirve ? (alzada ? .2 : .56) : 0 };
      for (const j in h) c[j] += (h[j] - c[j]) * va;
      if (m.niega?.id === id && performance.now() < m.niega.hasta) c.x += Math.sin((m.niega.hasta - performance.now()) * .06) * 3;
      const hondo = CERCA - i * .0065 - (l.fila ?? 0) * .1 - c.z, s = c.w / f * hondo;
      q1.setFromEuler(e1.set(c.rx, c.ry, -c.g)).premultiply(k.quaternion);
      lleva(c.x, c.y, hondo, v1);
      this.naipes.poner(cara(id), v1, q1, s, 0, c.no, 0, 1);
      const brillo = c.si * (.72 + .28 * Math.sin(this.t * 5 + i * .5));
      this.naipes.sello(lleva(c.x - c.w * .05, c.y + c.w * .06, hondo + .004, v2), q1, s * 1.78, s * 2.2, brillo * .92, brillo * .6, brillo * .15, .62 - brillo * .2);
    });

    const g = this.mio;
    if (m.sinCartas) g.cae.quiere = 1; else if (!this.caida) g.cae.quiere = 0;
    for (const r of [g.pega, g.alza, g.y, g.x, g.cae]) r.paso(dt);
    const orden = cartas.map((id) => lugares?.get(id)).filter(Boolean);
    // Al ganar ya no hay cartas, pero los guantes siguen arriba.
    if ((!orden.length && !g.alza.quiere) || !g.color || !caja) return;
    const medio = caja.width / 2, w = orden[0]?.ancho ?? Math.min(140, caja.width * .27), xs = orden.length ? orden.map((l) => l.x) : [medio - w * .3, medio + w * .3], varias = orden.at(-1)?.fila > 0 ? 1 : 0, base = caja.top + caja.height;
    g.esconde = (g.esconde ?? 1) + (Math.max(varias, g.cae.x) - (g.esconde ?? 1)) * va;
    for (const lado of [0, 1]) {
      const l = lado ? 1 : -1, borde = lado ? Math.max(...xs) : Math.min(...xs), pega = lado ? g.pega.x : g.pega.x * .2, d = CERCA + .16 - pega * .35;
      const x = Math.min(this.ancho - w * .12, Math.max(w * .12, caja.left + borde + l * w * .78)) + g.x.x * 12 - l * pega * w * .7;
      const y = base - w * .5 - this.alerta * w * .12 - pega * w * 1.1 - g.alza.x * w * .9 - g.y.x * 14 + g.esconde * w * 2.4 + Math.sin(this.t * 1.9 + lado) * w * .02;
      q1.setFromEuler(e1.set(-.25 - pega * .4, -l * .35, l * (.3 - g.alza.x * .35))).premultiply(k.quaternion);
      this.guantes.poner(lado, lleva(x, y, d, v1), q1, w * .92 / f * d, g.color);
    }
  }

  // -- Fluidez: si el equipo se ahoga, baja el detalle solo ------------------------------------------

  vigilar(ms) {
    if (document.hidden || this.t < 2.5 || ms > 900) return;
    this.lentos.push(ms);
    this.suma = (this.suma ?? 0) + ms;
    if (this.lentos.length < 75 && this.suma < 2500) return;
    const medio = this.lentos.sort((a, b) => a - b)[Math.floor(this.lentos.length * .6)];
    this.lentos = [];
    this.suma = 0;
    if (medio < 23) { this.malas = 0; return; }
    this.malas = (this.malas ?? 0) + (medio > 45 ? 2 : 1);
    if (this.malas < 2) return;
    this.malas = 0;
    if (this.nivel > 0) this.bajar(medio > 45 ? 2 : 1);
    else if (!this.rebaja) { this.rebaja = .72; this.medir(); }
    else if (medio > 48) { this.apagar(); this.alRendirse(); }
  }
  bajar(cuanto = 1) {
    this.nivel = Math.max(0, this.nivel - cuanto);
    localStorage.setItem(CLAVE, this.nivel);
    const n = NIVELES[this.nivel], a = this.arena;
    a.nivel = n;
    a.gente.forEach((m, i) => { m.count = Math.min(m.count, a.porFila[i][n.filas - 1] ?? m.count); });
    a.moviles.forEach((r, i) => { r.visible = i < n.haces; });
    a.sol.castShadow = n.sombra > 0;
    this.medir();
  }
}
