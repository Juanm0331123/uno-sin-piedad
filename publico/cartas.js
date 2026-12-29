// El mazo real de 168 cartas. Lo usan el servidor y las pantallas.
export const COLORES = ['rojo', 'amarillo', 'verde', 'azul'];
export const TOPE_MANO = 25;
export const REPARTO = 7;

// Cartas de acción de cada color: cuántas trae el mazo y cuánto hacen tomar.
export const ACCIONES = {
  salta: { copias: 3, nombre: 'Salta' },
  reversa: { copias: 3, nombre: 'Reversa' },
  mas2: { copias: 3, nombre: 'Toma 2', mas: 2 },
  tira: { copias: 3, nombre: 'Tira un color' },
  mas4: { copias: 2, nombre: 'Toma 4', mas: 4 },
  todos: { copias: 2, nombre: 'Salta a todos' },
};
export const COMODINES = {
  reversa4: { copias: 8, nombre: 'Reversa toma 4', mas: 4 },
  mas6: { copias: 4, nombre: 'Toma 6', mas: 6 },
  mas10: { copias: 4, nombre: 'Toma 10', mas: 10 },
  ruleta: { copias: 8, nombre: 'Ruleta de color' },
};

// Cada carta es un texto: «rojo-7.0», «azul-mas4.1», «negra-ruleta.3». Lo que va tras el punto es la copia.
const leidas = new Map();
export function leer(id) {
  if (!leidas.has(id)) {
    const [clave] = id.split('.');
    const [color, tipo] = clave.split('-');
    const numero = /^\d$/.test(tipo) ? Number(tipo) : null;
    const comodin = color === 'negra';
    const datos = numero === null ? (comodin ? COMODINES : ACCIONES)[tipo] : null;
    leidas.set(id, Object.freeze({
      id, clave, color: comodin ? null : color, tipo: numero === null ? tipo : 'numero', numero, comodin,
      mas: datos?.mas ?? 0,
      puntos: numero ?? (comodin ? 50 : 20),
      nombre: comodin ? `Comodín ${datos.nombre.toLowerCase()}` : `${datos?.nombre ?? numero} ${color}`,
    }));
  }
  return leidas.get(id);
}

export function mazo(cajas = 1) {
  const cartas = [];
  for (let caja = 0; caja < cajas; caja++) {
    const poner = (clave, copias) => { for (let i = 0; i < copias; i++) cartas.push(`${clave}.${caja * copias + i}`); };
    for (const color of COLORES) {
      for (let n = 0; n <= 9; n++) poner(`${color}-${n}`, 2);
      for (const [tipo, { copias }] of Object.entries(ACCIONES)) poner(`${color}-${tipo}`, copias);
    }
    for (const [tipo, { copias }] of Object.entries(COMODINES)) poner(`negra-${tipo}`, copias);
  }
  return cartas;
}

// ¿Se puede poner esta carta? Con un castigo encima solo vale otra de tomar, igual o mayor.
export function sirve(id, { tope, color, castigo }) {
  const c = leer(id);
  if (castigo) return c.mas >= castigo.valor;
  if (c.comodin || c.color === color) return true;
  const t = leer(tope);
  return !t.comodin && c.tipo === t.tipo && c.numero === t.numero;
}

// Así se ordena la mano: por color, del número a las de acción, y los comodines al final.
const ORDEN = ['numero', ...Object.keys(ACCIONES), ...Object.keys(COMODINES)];
const peso = (id) => { const c = leer(id); return (c.comodin ? 9 : COLORES.indexOf(c.color)) * 1000 + ORDEN.indexOf(c.tipo) * 20 + (c.numero ?? 0); };
export const ordenar = (mano) => [...mano].sort((a, b) => peso(a) - peso(b) || a.localeCompare(b));
export const puntosDe = (mano) => mano.reduce((s, id) => s + leer(id).puntos, 0);

// Qué hace cada carta, en una frase, y sobre qué se puede jugar.
const PLURAL = { rojo: 'rojas', amarillo: 'amarillas', verde: 'verdes', azul: 'azules' };
export function explica(id, { dos = false } = {}) {
  const c = leer(id), toma = `El siguiente toma ${c.mas} y pierde el turno, salvo que apile ${c.mas === 10 ? 'otro +10' : `un +${c.mas} o más`}.`;
  if (c.tipo === 'numero') {
    const va = `Va sobre ${c.color} o sobre otro ${c.numero}.`;
    if (c.numero === 7) return { titulo: 'El 7: cambias tu mano', texto: 'Le entregas tus cartas a quien tú escojas y te quedas con las de esa persona. Es obligatorio.', va };
    if (c.numero === 0) return { titulo: 'El 0: rotan las manos', texto: dos ? 'Cambian de mano entre los dos.' : 'Todos le pasan su mano al vecino, en el sentido de las flechas. Aquí no se escoge.', va };
    return { titulo: `Un ${c.numero}`, texto: 'Es un número: no tiene efecto.', va };
  }
  const [titulo, texto] = {
    salta: ['Salta', dos ? 'La otra persona pierde el turno: juegas otra vez.' : 'El siguiente pierde el turno.'],
    reversa: ['Reversa', dos ? 'Entre dos, juegas otra vez.' : 'El juego se devuelve: cambia el sentido.'],
    mas2: ['Toma 2', toma],
    mas4: ['Toma 4', toma],
    tira: ['Tira un color', `Botas de una vez todas tus cartas ${PLURAL[c.color]}.`],
    todos: ['Salta a todos', 'Nadie más juega: repites turno.'],
    reversa4: ['Reversa y toma 4', dos ? 'Escoges el color y el +4 te cae a ti: responde con un +4 o más.' : 'Escoges el color, cambia el sentido y le caen 4 a quien venía detrás de ti, salvo que apile un +4 o más.'],
    mas6: ['Toma 6', `Escoges el color. ${toma}`],
    mas10: ['Toma 10', `Escoges el color. ${toma}`],
    ruleta: ['Ruleta de color', 'El siguiente escoge un color y destapa cartas hasta que salga. Se queda con todas y pierde el turno.'],
  }[c.tipo];
  return { titulo, texto, va: c.comodin ? 'Es negra: va sobre cualquier color.' : `Va sobre ${c.color} o sobre otra igual.` };
}
