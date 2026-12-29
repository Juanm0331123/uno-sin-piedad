import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const PUERTO = 25000 + (process.pid % 900);
const BASE = `http://localhost:${PUERTO}`;
let datos;
let proceso;

const pedir = (ruta, cuerpo = {}, cabeza = { 'x-uno': '1' }) => fetch(BASE + ruta, { method: 'POST', headers: { 'content-type': 'application/json', ...cabeza }, body: JSON.stringify(cuerpo) });

// `fetch` no deja cambiar el encabezado Host.
const abrir = (path, headers) => new Promise((listo, falla) => {
  request({ host: 'localhost', port: PUERTO, path, headers }, (res) => { res.resume(); res.on('end', () => listo(res)); }).on('error', falla).end();
});

// Lee el canal en vivo hasta que llegue el evento pedido.
async function oir(ruta, evento) {
  const res = await fetch(BASE + ruta);
  let texto = '';
  const letras = new TextDecoder();
  for await (const trozo of res.body) {
    texto += letras.decode(trozo, { stream: true });
    const hallado = texto.match(new RegExp(`event: ${evento}\\ndata: (.*)\\n\\n`));
    if (hallado) return JSON.parse(hallado[1]);
  }
  throw new Error(`No llegó ${evento}`);
}

before(async () => {
  datos = await mkdtemp(join(tmpdir(), 'uno-'));
  proceso = spawn(process.execPath, [fileURLToPath(new URL('../servidor.js', import.meta.url))], { env: { ...process.env, UNO_PUERTO: PUERTO, UNO_DATOS: datos, UNO_URL: 'https://mi-pc.ejemplo.net', UNO_RAPIDEZ: '1' }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((listo) => { proceso.stdout.on('data', (d) => String(d).includes('/host') && listo()); });
});
after(async () => {
  proceso.kill();
  await new Promise((listo) => { proceso.on('exit', listo); });
  await rm(datos, { recursive: true, force: true });
});

test('las pantallas abren y lo que no existe da 404', async () => {
  for (const ruta of ['/', '/host', '/base.css', '/cartas.js', '/ritmo.js']) assert.equal((await fetch(BASE + ruta)).status, 200, ruta);
  assert.equal((await fetch(`${BASE}/no-existe.js`)).status, 404);
  assert.equal((await abrir('/..%2fservidor.js')).statusCode, 404);
});

test('la pantalla del host solo abre en este PC, tampoco por un túnel', async () => {
  assert.equal((await abrir('/host')).statusCode, 200);
  assert.equal((await abrir('/host', { 'x-forwarded-for': '203.0.113.9' })).statusCode, 403);
  assert.equal((await abrir('/host', { host: 'pagina-ajena.example' })).statusCode, 403);
});

test('las acciones piden el encabezado propio y una clave que exista', async () => {
  assert.equal((await pedir('/host/reiniciar', {}, {})).status, 403);
  assert.equal((await pedir('/api/tomar', { clave: 'inventada' })).status, 401);
  assert.equal((await pedir('/host/toString')).status, 404);
  assert.equal((await pedir('/api/entrar', { nombre: 'x'.repeat(5000) })).status, 409);
});

test('la dirección pública sale primero y tiene su QR', async () => {
  const { redes } = await oir('/host/eventos', 'estado');
  assert.deepEqual(redes[0], { nombre: 'Internet', url: 'https://mi-pc.ejemplo.net', internet: true });
  const qr = await fetch(`${BASE}/qr.svg?url=${encodeURIComponent(redes[0].url)}`);
  assert.match(await qr.text(), /^<svg/);
  assert.equal((await fetch(`${BASE}/qr.svg?url=https://otra.example`)).status, 404);
});

test('entran dos personas, empieza la mano y las claves nunca salen al público', async () => {
  const [ana, beto] = await Promise.all(['Ana', 'Beto'].map(async (nombre) => (await pedir('/api/entrar', { nombre })).json()));
  const repetido = await pedir('/api/entrar', { nombre: 'ana' });
  assert.equal(repetido.status, 409);
  assert.match((await repetido.json()).error, /Ya hay alguien/);
  assert.equal((await pedir('/host/empezar')).status, 200);
  const estado = await oir(`/eventos?clave=${ana.clave}`, 'estado');
  assert.equal(estado.estado, 'mano');
  assert.equal(estado.yo.nombre, 'Ana');
  assert.ok(!JSON.stringify(estado).includes(beto.clave));
  const mesa = await oir(`/eventos?clave=${beto.clave}`, 'mesa');
  assert.equal(mesa.jugadores.length, 2);
  assert.equal(mesa.yo.mano.length, 7);
  assert.ok(!JSON.stringify(mesa).includes(ana.clave));
});

test('la velada queda guardada en disco', async () => {
  await new Promise((listo) => { setTimeout(listo, 500); });
  const guardado = JSON.parse(await readFile(join(datos, 'velada.json'), 'utf8'));
  assert.deepEqual(guardado.personas.map((p) => p.nombre), ['Ana', 'Beto']);
});
