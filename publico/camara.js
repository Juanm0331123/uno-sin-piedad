import { CAMARAS } from '/ring/camara.js';

// La misma cámara con la que se hizo la imagen del ring: así las cartas se acuestan justo sobre la lona.
export const CARTA = { ancho: 240, alto: 360 };
const SEGURO = { h: [1600, 900], v: [900, 1700] };

const q4 = ([a, b, c]) => { // columnas de una rotación → cuaternión
  const [m00, m10, m20] = a, [m01, m11, m21] = b, [m02, m12, m22] = c, t = m00 + m11 + m22;
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; return [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, s / 4]; }
  if (m00 > m11 && m00 > m22) { const s = Math.sqrt(1 + m00 - m11 - m22) * 2; return [s / 4, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s]; }
  if (m11 > m22) { const s = Math.sqrt(1 + m11 - m00 - m22) * 2; return [(m01 + m10) / s, s / 4, (m12 + m21) / s, (m02 - m20) / s]; }
  const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
  return [(m02 + m20) / s, (m12 + m21) / s, s / 4, (m10 - m01) / s];
};
const por = ([ax, ay, az, aw], [bx, by, bz, bw]) => [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz];
const eje = (i, a) => { const q = [0, 0, 0, Math.cos(a / 2)]; q[i] = Math.sin(a / 2); return q; };
const mezcla = (a, b, t) => {
  let d = a.reduce((s, x, i) => s + x * b[i], 0);
  const signo = d < 0 ? -1 : 1;
  d *= signo;
  if (d > .9995) return a.map((x, i) => x + (b[i] * signo - x) * t);
  const o = Math.acos(Math.min(1, d)), s = Math.sin(o), u = Math.sin((1 - t) * o) / s, v = Math.sin(t * o) / s * signo;
  return a.map((x, i) => x * u + b[i] * v);
};
const n4 = (n) => (Math.abs(n) < 1e-5 ? 0 : +n.toFixed(5));

export class Camara {
  medir(ancho = innerWidth, alto = innerHeight) {
    this.forma = ancho / alto < .95 ? 'v' : 'h';
    const cam = CAMARAS[this.forma], [w, h] = SEGURO[this.forma];
    this.k = Math.max(Math.min(ancho / w, alto / h), ancho / cam.ancho, alto / cam.alto);
    Object.assign(this, { cam, ancho, alto, cx: ancho / 2, cy: alto / 2, f: cam.f * this.k });
    this.S = this.f / Math.abs(cam.vista[2][3]);
    this.carta = this.forma === 'h' ? .95 : 1.22;
    this.arriba = this.gira([0, 0, 1]).map((x) => x * this.S);
    return this;
  }
  gira([x, y, z]) { const v = this.cam.vista, r = (i) => v[i][0] * x + v[i][1] * y + v[i][2] * z; return [r(0), -r(1), r(2)]; }
  lugar(x, y, z = 0) { const v = this.cam.vista, r = (i) => v[i][0] * x + v[i][1] * y + v[i][2] * z + v[i][3]; return [r(0) * this.S, -r(1) * this.S, this.f + r(2) * this.S]; }
  // Dónde se ve en pantalla un punto de la lona.
  ve(x, y, z = 0) { const [a, b, c] = this.lugar(x, y, z), e = this.f / (this.f - c); return { x: this.cx + a * e, y: this.cy + b * e, e }; }
  // Al revés: qué punto de la lona queda bajo un punto de la pantalla.
  pisa(px, py) {
    const v = this.cam.vista, d = [(px - this.cx) / this.f, -(py - this.cy) / this.f, -1], t = [v[0][3], v[1][3], v[2][3]];
    const mundo = (a) => [0, 1, 2].map((j) => v[0][j] * a[0] + v[1][j] * a[1] + v[2][j] * a[2]);
    const o = mundo(t.map((x) => -x)), r = mundo(d), n = -o[2] / r[2];
    return [o[0] + r[0] * n, o[1] + r[1] * n];
  }

  // Poses: una carta acostada en la lona, o de frente en la pantalla.
  suelo(x, y, { z = 0, giro = 0, ancho = this.carta, abajo = false, base = CARTA.ancho } = {}) {
    const c = Math.cos(giro), s = Math.sin(giro);
    let q = q4([this.gira([c, s, 0]), this.gira([s, -c, 0]), this.gira([0, 0, 1])]);
    if (abajo) q = por(q, eje(1, Math.PI));
    return { p: this.lugar(x, y, z), q, s: ancho * this.S / base };
  }
  pantalla(x, y, ancho, { giro = 0, abajo = false, z = 0 } = {}) {
    let q = eje(2, giro);
    if (abajo) q = por(q, eje(1, Math.PI));
    return { p: [x - this.cx, y - this.cy, z], q, s: ancho / CARTA.ancho };
  }
  matriz({ p, q: [x, y, z, w], s }) {
    const l = Math.hypot(x, y, z, w);
    x /= l; y /= l; z /= l; w /= l;
    return `matrix3d(${[
      (1 - 2 * (y * y + z * z)) * s, 2 * (x * y + z * w) * s, 2 * (x * z - y * w) * s, 0,
      2 * (x * y - z * w) * s, (1 - 2 * (x * x + z * z)) * s, 2 * (y * z + x * w) * s, 0,
      2 * (x * z + y * w) * s, 2 * (y * z - x * w) * s, (1 - 2 * (x * x + y * y)) * s, 0, p[0], p[1], p[2], 1].map(n4).join()})`;
  }
  // El camino de una carta en el aire: sube, gira y cae.
  camino(a, b, { arco = 1, vueltas = 0, giros = 0, pasos = 16, ritmo = (t) => 1 - (1 - t) ** 2.4 } = {}) {
    return Array.from({ length: pasos + 1 }, (_, i) => {
      const t = ritmo(i / pasos), alto = 4 * t * (1 - t) * arco;
      let q = mezcla(a.q, b.q, t);
      if (vueltas) q = por(q, eje(1, vueltas * 2 * Math.PI * t));
      if (giros) q = por(q, eje(2, giros * 2 * Math.PI * (1 - t)));
      return { transform: this.matriz({ p: a.p.map((x, j) => x + (b.p[j] - x) * t + this.arriba[j] * alto), q, s: a.s + (b.s - a.s) * t }) };
    });
  }
}
