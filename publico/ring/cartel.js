import {
  Color, DirectionalLight, DoubleSide, Euler, ExtrudeGeometry, Group, HemisphereLight, InstancedMesh, Matrix4, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, Quaternion, Scene, Shape, ShapePath, Vector3,
} from './tres.js';
import { cargarModelo } from './modelos.js';

const PI = Math.PI, azar = (a, b) => a + Math.random() * (b - a);
const TONO = { rojo: '#e3182d', amarillo: '#ffb400', verde: '#0f9f4a', azul: '#1c63e8', negra: '#3a2c44', oro: '#e3182d', fuego: '#ff7a12' };
const PAPELES = ['#e3182d', '#ffb400', '#0fa04b', '#1163e6', '#fff7e6', '#ffcf5a'];
const rebote = (t) => (t >= 1 ? 1 : 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2);

// Lo que va delante de todo: letreros con volumen, papelillo y el cinturón. Aquí una unidad es un pixel.
export class Cartel {
  constructor(entorno) {
    this.escena = new Scene();
    this.escena.environment = entorno;
    this.camara = new PerspectiveCamera(36, 1, 10, 9000);
    const sol = new DirectionalLight('#fff6e6', 2.6), lado = new DirectionalLight('#8fb4ff', .9);
    sol.position.set(-.5, 1, 1.3);
    lado.position.set(1, -.4, .5);
    this.escena.add(sol, lado, new HemisphereLight('#ffffff', '#5a4860', 1.25));
    this.glifos = new Map();
    this.canto = new MeshStandardMaterial({ color: '#1b1322', roughness: .42, envMapIntensity: .7 });
    this.vivos = new Set();
    this.lista = this.cargar();
  }
  async cargar() { this.letras = await (await fetch('/ring/letras.json')).json(); }
  medir(ancho, alto) {
    Object.assign(this, { ancho, alto });
    this.camara.aspect = ancho / alto;
    this.camara.position.z = alto / 2 / Math.tan(18 * PI / 180);
    this.camara.updateProjectionMatrix();
    if (this.numero?.total) this.numero.en = null;
  }
  get hay() { return this.vivos.size > 0; }

  glifo(c) {
    if (!this.glifos.has(c)) {
      const d = this.letras[c];
      let g = null;
      if (d?.d.length) {
        const s = new ShapePath();
        for (const [op, ...n] of d.d) { const v = n.map((x) => x / 1000); if (op === 'M') s.moveTo(...v); else if (op === 'L') s.lineTo(...v); else if (op === 'Q') s.quadraticCurveTo(...v); else s.bezierCurveTo(...v); }
        g = new ExtrudeGeometry(s.toShapes(true), { depth: .2, bevelThickness: .035, bevelSize: .022, bevelSegments: 2, curveSegments: 5 }).translate(-d.a / 2000, -.35, -.1);
      }
      this.glifos.set(c, { g, a: (d?.a ?? 260) / 1000 });
    }
    return this.glifos.get(c);
  }

  // Parte el texto en renglones y arma cada letra por aparte, para que caigan una por una.
  palabra(texto, tam, maximo, color) {
    const ancho = (t) => [...t].reduce((s, c) => s + this.glifo(c).a, 0) * .98, renglones = [];
    if (ancho(texto) * tam > maximo * 1.25 && texto.includes(' ')) {
      const v = texto.split(' ');
      let mejor = [texto];
      for (let i = 1; i < v.length; i++) { const p = [v.slice(0, i).join(' '), v.slice(i).join(' ')]; if (Math.max(...p.map(ancho)) < Math.max(...mejor.map(ancho))) mejor = p; }
      renglones.push(...mejor);
    } else renglones.push(texto);
    const largo = Math.max(...renglones.map(ancho)), t = Math.min(tam, maximo / largo), grupo = new Group(), cara = new MeshPhysicalMaterial({ color, roughness: .28, clearcoat: .7, clearcoatRoughness: .2, envMapIntensity: .8 });
    grupo.letras = [];
    renglones.forEach((r, f) => {
      let x = -ancho(r) / 2;
      for (const c of r) {
        const { g, a } = this.glifo(c);
        if (g) { const m = new Mesh(g, [cara, this.canto]); m.lugar = [(x + a * .49) * t, (-(f - (renglones.length - 1) / 2) * .94) * t]; m.position.set(...m.lugar, 0); m.scale.setScalar(t); grupo.add(m); grupo.letras.push(m); }
        x += a * .98;
      }
    });
    Object.assign(grupo, { cara, tam: t, ancho: largo * t, alto: renglones.length * t * .94 });
    return grupo;
  }
  estrella(color, rx, ry, puntas = 15) {
    const f = new Shape();
    for (let i = 0; i < puntas * 2; i++) { const a = i / puntas * PI, q = i % 2 ? .7 : azar(.94, 1.14); f[i ? 'lineTo' : 'moveTo'](Math.cos(a) * rx * q, Math.sin(a) * ry * q); }
    f.closePath();
    const c = new Color(color), g = new ExtrudeGeometry(f, { depth: ry * .13, bevelThickness: ry * .025, bevelSize: ry * .02, bevelSegments: 1 });
    return new Mesh(g, [new MeshPhysicalMaterial({ color: c, roughness: .4, clearcoat: .4, emissive: c, emissiveIntensity: .22, envMapIntensity: .6 }), new MeshStandardMaterial({ color: c.clone().multiplyScalar(.32), roughness: .5 })]);
  }
  quitar(x) { this.escena.remove(x.grupo); this.vivos.delete(x); x.grupo.traverse((o) => { if (!o.isMesh) return; for (const m of [o.material].flat()) if (m !== this.canto) m.dispose(); if (o.propia) o.geometry.dispose(); }); }

  // Un letrero grande: cae letra por letra contra la pantalla, se queda flotando y sale disparado.
  callar() { for (const x of [...this.vivos]) if (x.tipo === 'grito') this.quitar(x); }
  gritar(texto, { tono = 'rojo', ms = 1300, clase = '', y = .42 } = {}) {
    if (!this.letras) return false;
    this.callar();
    const v = Math.min(this.ancho, this.alto), k = { chico: [.12, .092, 100], gana: [.15, .1, 130] }[clase] ?? [.175, .11, 155];
    const tam = Math.min(v * k[0], this.ancho * k[1], k[2]) * 1.16, oro = tono === 'oro', p = this.palabra(texto, tam, this.ancho * .88, oro ? '#ffc93c' : '#fff6e0');
    const grupo = new Group(), e = this.estrella(TONO[tono] ?? TONO.rojo, p.ancho * .5 + p.tam * .62, Math.max(p.alto * .62 + p.tam * .42, p.ancho * .2));
    e.propia = true;
    e.position.z = -p.tam * .62;
    grupo.add(e, p);
    grupo.position.set(0, this.alto * (.5 - y), 0);
    this.escena.add(grupo);
    this.vivos.add({ tipo: 'grito', grupo, p, e, t: 0, dura: ms / 1000, giro: azar(-.1, -.05), fuerte: !clase });
    return { x: this.ancho / 2, y: this.alto * y + p.alto * .5 + p.tam * .34 };
  }

  // El castigo que se va acumulando: un número macizo encima del ring.
  castigo(total, x, y, k) {
    const n = this.numero ??= { tipo: 'numero', total: 0 };
    if (!this.letras) return false;
    if (n.total === total && (n.en || !total)) return true;
    if (n.grupo) { this.quitar(n); n.grupo = null; }
    n.total = total;
    if (!total) return true;
    const g = this.palabra(`+${total}`, Math.min(150, 74 * k * Math.min(1.7, .85 + total / 26)), this.ancho * .8, '#fff3d6');
    g.cara.emissive = new Color('#ff5a10');
    g.cara.emissiveIntensity = Math.min(.6, total / 34);
    Object.assign(n, { grupo: g, t: 0, en: [x, y], va: null });
    g.position.set(x - this.ancho / 2, this.alto / 2 - y, 0);
    this.escena.add(g);
    this.vivos.add(n);
    return true;
  }
  lanzarCastigo(x, y, ms) { const n = this.numero; if (!n?.total) return; n.va = { t: 0, dura: ms / 1000, de: n.grupo.position.clone(), a: new Vector3(x - this.ancho / 2, this.alto / 2 - y, 120) }; }

  papelillo(n = 240) {
    const g = new InstancedMesh(new PlaneGeometry(1, .62), new MeshStandardMaterial({ side: DoubleSide, roughness: .4, envMapIntensity: .6 }), n), van = [];
    for (let i = 0; i < n; i++) { g.setColorAt(i, new Color(PAPELES[i % PAPELES.length])); van.push({ p: new Vector3(azar(-.6, .6) * this.ancho, this.alto * azar(.52, 1.5), azar(-420, 320)), v: azar(130, 270), g: new Vector3(azar(0, 6), azar(0, 6), azar(0, 6)), w: new Vector3(azar(-5, 5), azar(-6, 6), azar(-4, 4)), s: azar(9, 19), f: azar(0, 6) }); }
    g.frustumCulled = false;
    this.escena.add(g);
    this.vivos.add({ tipo: 'papel', grupo: g, van, t: 0 });
  }

  // El cinturón: solo se carga cuando hay a quién ponérselo.
  async cinturon(caja) {
    if (!caja) { if (this.correa) { this.escena.remove(this.correa.grupo); this.vivos.delete(this.correa); } this.pidio = false; return; }
    this.pidio = true;
    if (!this.modelo) {
      const piezas = await cargarModelo('/ring/cinturon.bin'), metal = (color, roughness) => new MeshPhysicalMaterial({ color, metalness: 1, roughness, envMapIntensity: 1.7 }), gema = (color) => new MeshPhysicalMaterial({ color, roughness: .08, clearcoat: 1, envMapIntensity: 1.6 });
      const m = { cuero: new MeshStandardMaterial({ color: '#1b161d', roughness: .55 }), hilo: metal('#ffd07a', .4), oro: metal('#ffc650', .2), oro2: metal('#e89a34', .32), rojo: gema('#c3061c'), letra: new MeshPhysicalMaterial({ color: '#ffd978', metalness: .6, roughness: .25, emissive: '#c98618', emissiveIntensity: .5, envMapIntensity: 1.4 }), g0: gema('#d0061c'), g1: gema('#ffa400'), g2: gema('#0a9a3c'), g3: gema('#0f4fe0') };
      this.modelo = new Group();
      for (const [k, g] of Object.entries(piezas)) this.modelo.add(new Mesh(g, m[k]));
    }
    if (!this.pidio) return;
    const grupo = this.correa?.grupo ?? new Group();
    if (!grupo.children.length) grupo.add(this.modelo);
    if (!this.vivos.has(this.correa)) { this.correa = { tipo: 'correa', grupo, t: 0 }; this.escena.add(grupo); this.vivos.add(this.correa); }
    this.correa.caja = caja;
  }

  cuadro(dt) {
    for (const x of [...this.vivos]) {
      x.t += dt;
      const g = x.grupo;
      if (x.tipo === 'grito') {
        const sale = Math.max(0, (x.t - (x.dura - .24)) / .24), { p, e } = x, n = p.letras.length, paso = Math.min(.032, .2 / n);
        p.letras.forEach((m, i) => {
          const q = Math.min(1, Math.max(0, (x.t - i * paso) / .26)), b = rebote(q);
          m.visible = q > 0;
          m.position.set(m.lugar[0], m.lugar[1] + (1 - b) * p.tam * .4, (1 - b) * p.tam * 5.5 + Math.sin(x.t * 5 + i * .7) * p.tam * .03);
          m.rotation.set((1 - b) * -1.5, Math.sin(x.t * 3.2 + i * .45) * .09, (1 - b) * .7);
        });
        const s = rebote(Math.min(1, x.t / .24));
        e.scale.set(s, s, 1);
        e.rotation.z = Math.sin(x.t * 1.4) * .04 + (1 - s) * .9;
        g.rotation.set(-.12 + Math.sin(x.t * 2.1) * .05, Math.sin(x.t * 1.7 + .4) * .17, -x.giro + .0);
        const golpe = x.fuerte ? Math.exp(-Math.max(0, x.t - .22) * 9) * Math.sin(Math.max(0, x.t - .22) * 42) * .05 : 0;
        g.scale.setScalar((1 + golpe) * (1 - sale * .86));
        g.position.z = sale * sale * -900;
        g.rotation.x += sale * 1.1;
        if (x.t >= x.dura) this.quitar(x);
      } else if (x.tipo === 'numero') {
        const b = rebote(Math.min(1, x.t / .34)), v = x.va;
        g.scale.setScalar(.2 + .8 * b + (1 - b) * 1.6);
        g.rotation.set(-.3 + Math.sin(x.t * 2) * .07, Math.sin(x.t * 1.5) * .3 + (1 - b) * 3, Math.sin(x.t * 2.6) * .035);
        if (v) { v.t += dt; const q = Math.min(1, v.t / v.dura), c = q * q; g.position.lerpVectors(v.de, v.a, c); g.rotation.y += q * 5; g.scale.multiplyScalar(1 - c * .45); }
      } else if (x.tipo === 'papel') {
        const m4 = new Matrix4(), q = new Quaternion(), e = new Euler(), s = new Vector3();
        let queda = 0;
        x.van.forEach((h, i) => { h.p.y -= h.v * dt; h.g.addScaledVector(h.w, dt); if (h.p.y > -this.alto * .62) queda++; g.setMatrixAt(i, m4.compose(s.copy(h.p).setX(h.p.x + Math.sin(x.t * 1.7 + h.f) * 34), q.setFromEuler(e.set(h.g.x, h.g.y, h.g.z)), new Vector3(h.s, h.s, h.s))); });
        g.instanceMatrix.needsUpdate = true;
        if (!queda) { this.quitar(x); g.dispose(); }
      } else if (x.tipo === 'correa') {
        const c = x.caja, b = rebote(Math.min(1, x.t / .9));
        g.position.set(c.left + c.width / 2 - this.ancho / 2, this.alto / 2 - c.top - c.height / 2 + (1 - b) * this.alto * .8, 0);
        g.scale.setScalar(c.width / 9.7);
        g.rotation.set(.16 + Math.sin(x.t * .9) * .1, Math.sin(x.t * .75) * .42 + (1 - b) * 5, Math.sin(x.t * .6) * .02);
      }
    }
  }
}
