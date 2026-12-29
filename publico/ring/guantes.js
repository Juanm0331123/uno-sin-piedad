import { Color, DynamicDrawUsage, Euler, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshPhysicalMaterial, Quaternion, Vector3 } from './tres.js';

export const PARES = ['#e01a2c', '#1f62ea', '#f7b500', '#12a04c', '#8b34d6', '#ff6a13', '#f1ece2', '#1fb5c4', '#ef4f9a', '#8a5a2e', '#97c11f', '#3b3a44'];
const m4 = new Matrix4(), v = new Vector3(), q = new Quaternion(), e = new Euler(), escala = new Vector3(), c = new Color();

// Los guantes de todos: uno izquierdo y uno derecho, repetidos con su color.
export class Guantes {
  constructor(modelo, tope = 26) {
    const der = modelo.guante, izq = der.clone(), p = izq.attributes.position, n = izq.attributes.normal, ix = izq.index;
    for (let i = 0; i < p.count; i++) { p.setX(i, -p.getX(i)); n.setX(i, -n.getX(i)); }
    for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i); ix.setX(i, ix.getX(i + 1)); ix.setX(i + 1, a); }
    const mat = new MeshPhysicalMaterial({ roughness: .34, clearcoat: .55, clearcoatRoughness: .3, envMapIntensity: .9 });
    mat.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 tinte; attribute vec3 aCuero; varying vec4 vTinte; varying vec3 vCuero;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTinte = tinte; vCuero = aCuero;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vTinte; varying vec3 vCuero;')
        .replace('#include <color_fragment>', 'diffuseColor.rgb = vTinte.x > .75 ? vCuero : vTinte.x > .25 ? vec3(.86, .82, .74) : vec3(.03); diffuseColor.rgb *= mix(.28, 1.06, vTinte.y);');
    };
    this.mallas = [der, izq].map((g) => {
      const h = g.clone();
      h.setAttribute('aCuero', new InstancedBufferAttribute(new Float32Array(tope * 3), 3).setUsage(DynamicDrawUsage));
      const m = new InstancedMesh(h, mat, tope);
      m.instanceMatrix.setUsage(DynamicDrawUsage);
      m.frustumCulled = false;
      m.castShadow = true;
      return m;
    });
    this.van = [0, 0];
  }
  empezar() { this.van = [0, 0]; }
  poner(lado, p, giro, s, color, apaga = 0) {
    const m = this.mallas[lado], i = this.van[lado]++;
    m.setMatrixAt(i, m4.compose(p, giro, escala.setScalar(s)));
    c.set(color).lerp(new Color('#4a434a'), apaga);
    m.geometry.attributes.aCuero.array.set([c.r, c.g, c.b], i * 3);
  }
  acabar() { this.mallas.forEach((m, i) => { m.count = this.van[i]; m.instanceMatrix.needsUpdate = m.geometry.attributes.aCuero.needsUpdate = true; }); }
}

// Un resorte: así cada golpe se siente y se acomoda solo.
export class Resorte {
  constructor(k = 170, freno = 13) { Object.assign(this, { x: 0, v: 0, k, freno, quiere: 0 }); }
  paso(dt) { for (let t = dt; t > 0; t -= .012) { const h = Math.min(t, .012); this.v += ((this.quiere - this.x) * this.k - this.v * this.freno) * h; this.x += this.v * h; } return this.x; }
}

// Cada pelea: un par de guantes que sostiene su abanico, siempre de cara a la cámara.
export class Peleador {
  constructor(id, i) {
    Object.assign(this, { id, talla: 1.5, color: PARES[i % PARES.length], ancla: new Vector3(), em: .1, cuantas: 0, muestra: 0, fuera: false, turno: false, fase: i * 1.37 });
    this.r = { x: new Resorte(), y: new Resorte(), giro: new Resorte(210, 11), pega: new Resorte(240, 15), alza: new Resorte(120, 11), cae: new Resorte(60, 13), abre: new Resorte(130, 15) };
  }
  golpe(tipo, f = 1, [dx, dy] = [0, 1]) {
    const { r } = this;
    if (tipo === 'lanza') { r.pega.v += 26 * f; r.x.v += dx * 7 * f; r.y.v += dy * 7 * f; }
    if (tipo === 'recibe') { r.x.v -= dx * 24 * f; r.y.v -= dy * 24 * f; r.giro.v += (Math.random() < .5 ? -1 : 1) * 9 * f; }
    if (tipo === 'alza') { r.alza.v += 24 * f; r.y.v += 10 * f; }
  }
  mover(dt) {
    const { r } = this;
    r.cae.quiere = this.fuera ? 1 : 0;
    r.abre.quiere = this.turno ? 1 : 0;
    r.alza.quiere = this.celebra ? 1 : 0;
    for (const x of Object.values(r)) x.paso(dt);
    this.muestra += (Math.min(this.cuantas, 18) - this.muestra) * (1 - Math.exp(-dt * 16));
  }
  centro(giro, salida) { return salida.set(0, 2.5, 0).multiplyScalar(this.em * this.talla).applyQuaternion(giro).add(this.ancla); }

  pintar(t, giro, naipes, guantes) {
    const { r, em } = this, s = em * this.talla * (1 + r.abre.x * .13), bx = r.x.x, by = r.y.x + Math.sin(t * 2.1 + this.fase) * .07 + r.abre.x * .22 + r.alza.x * .7 - r.cae.x * 1.2, gira = r.giro.x + Math.sin(t * 1.3 + this.fase) * .025;
    const local = (x, y, z) => { const a = Math.cos(gira), b = Math.sin(gira); return v.set((x * a - y * b + bx) * s, (x * b + y * a + by - .12) * s, z * s).applyQuaternion(giro).add(this.ancla); };
    const n = Math.round(this.muestra);
    if (r.cae.x < .5) {
      const paso = Math.min(.2, 1.9 / Math.max(1, n - 1)), radio = 2.3;
      for (let i = 0; i < n; i++) {
        const a = (i - (n - 1) / 2) * paso;
        q.setFromEuler(e.set(-.16, 0, -a + gira)).multiply(GIRADA);
        naipes.poner(null, local(Math.sin(a) * radio, .35 + Math.cos(a) * radio, i * .035 - .3), q.premultiply(giro), 1.72 * s, 0, 0, 0, .45);
      }
    }
    for (const lado of [0, 1]) {
      const l = lado ? 1 : -1, pega = lado ? r.pega.x : r.pega.x * .25, a = l * (.42 - r.alza.x * .5) + l * r.cae.x * 1.1;
      q.setFromEuler(e.set(-.1 - pega * .5, -l * .3, a + gira)).premultiply(giro);
      guantes.poner(lado, local(l * (1.95 + Math.min(1, n / 18) * .35 + r.cae.x * .5), 1.25 + pega * 1.1 + r.alza.x * 1.6 - r.cae.x * .5, .5 + pega * 1.3), q, .92 * s, this.color, Math.min(1, r.cae.x) * .75);
    }
  }
}
const GIRADA = new Quaternion().setFromEuler(new Euler(0, Math.PI, 0));
