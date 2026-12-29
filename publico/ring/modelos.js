import { BufferAttribute, BufferGeometry } from './tres.js';

// Lee los modelos propios (.bin): cabecera en JSON y luego los números de cada pieza.
export async function cargarModelo(ruta) {
  const r = await fetch(ruta);
  if (!r.ok) throw new Error(`No se pudo leer ${ruta}`);
  const b = await r.arrayBuffer(), largo = new DataView(b).getUint32(0, true), piezas = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, largo))), base = 4 + largo;
  return Object.fromEntries(piezas.map(({ nombre, n, i, largo: ancho, lo, hi, en }) => {
    let a = base + en;
    const crudo = new Uint16Array(b.slice(a, a + n * 8)), normal = new Int8Array(b.slice(a += n * 8, a + n * 4)), tinte = new Uint8Array(b.slice(a += n * 4, a + n * 4)), indice = b.slice(a += n * 4, a + i * ancho), p = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) for (let j = 0; j < 3; j++) p[k * 3 + j] = lo[j] + crudo[k * 4 + j] / 65535 * (hi[j] - lo[j]);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(p, 3));
    g.setAttribute('normal', new BufferAttribute(normal, 4, true));
    g.setAttribute('tinte', new BufferAttribute(tinte, 4, true));
    g.setIndex(new BufferAttribute(ancho === 2 ? new Uint16Array(indice) : new Uint32Array(indice), 1));
    return [nombre, g];
  }));
}
