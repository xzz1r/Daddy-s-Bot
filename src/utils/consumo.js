'use strict';

// ─── LO QUE GASTA EL BOT CADA DÍA, SOLO EN NÚMEROS (22 dic) ─────────────────
//
// El dueño, al pausar el aura una semana: «Guarda envíos y consultas de
// perfiles por día, antes y durante la pausa, y cuántas veces piden comandos
// de aura. Solo recuentos, sin nombres ni números. Que salga en npm run
// estado».
//
// AQUÍ NO ENTRA NINGÚN IDENTIFICADOR: ni grupo, ni persona, ni id de mensaje.
// Quien llama dice QUÉ ha salido y esto suma uno al día de hoy, que es el
// mismo día del bot que usan la racha y el objetivo (DIA en economia.js).
//
// Se cuenta en el momento de SALIR hacia WhatsApp (utils/ritmo.js, después de
// los topes y de la cola): lo que un tope para no es una consulta.
//
// De aquí sale también cuánto lleva hoy lo que el bot mira por su cuenta, para
// que ese tope no vuelva a cero con cada reinicio (ver PROPIA en ritmo.js).
//
// SOLO ESCRIBE EL BOT (`arrancar`, en bot.js). La puerta y `npm run estado`
// cargan estos mismos módulos en la VPS con el bot en marcha: si guardaran, un
// `npm run update` pisaría la medida con envíos de mentira.

const fs = require('fs');
const path = require('path');
const { claveDia, createDebouncedSaver } = require('./helpers');
const { DIA } = require('./economia');
const logger = require('./logger');

const FILE = path.join(__dirname, '../../data/consumo.json');
const COLA = path.join(__dirname, '../../data/colaSalida.json');
const DIAS_GUARDADOS = 60;
// Un latido cada diez minutos con la conexión abierta: 144 en un día entero.
// Con menos de 20 horas en marcha, el día no entra en las medias.
const LATIDOS_ENTERO = 120;

let datos = null;
let guarda = false;
const saver = createDebouncedSaver(() => datos, FILE, 20000, (e) => logger.unaVez('consumo: no he podido guardarlo', e));

const diaDe = (ts = Date.now()) => claveDia(ts, DIA.zona, DIA.horaCorte);
// Perezoso y sin lanzar: medir no puede tirar un envío.
const enPausa = () => { try { return Boolean(require('./state').pausaDeAura()); } catch { return false; } };

function arrancar() {
  if (guarda) return datos;
  let leido = null;
  try { leido = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (e) {
    // Ilegible no es lo mismo que nuevo: se aparta, no se pisa.
    if (e.code !== 'ENOENT') {
      logger.warn(`consumo: no pude leer la medida (${e.message}); la aparto y empiezo otra`);
      try { fs.renameSync(FILE, `${FILE}.roto`); } catch { /* se intenta igual */ }
    }
  }
  if (leido && typeof leido === 'object' && leido.dias && typeof leido.dias === 'object') datos = leido;
  else {
    datos = { desde: Date.now(), dias: {} };
    // LO ÚNICO QUE HABÍA DE ANTES: los envíos de las últimas 24 horas que el
    // bot ya apuntaba en su cola de salida. Se copian antes de que la cola los
    // pise a los diez minutos de conectar.
    try {
      const c = JSON.parse(fs.readFileSync(COLA, 'utf8'));
      if (c && c.ts && Date.now() - c.ts < 2 * 86400000) datos.previo = { ts: c.ts, desde: c.desde || null, envios: c.n || 0, topes: c.topes || {} };
    } catch { /* número nuevo o sin medir */ }
  }
  guarda = true;
  saver.schedule();
  return datos;
}

function sumar(clave, n = 1) {
  try {
    if (!datos) datos = { desde: Date.now(), dias: {} };
    const ahora = Date.now();
    const k = diaDe(ahora);
    const pausa = enPausa();
    let d = datos.dias[k];
    if (!d) {
      d = datos.dias[k] = { pausa, n: {} };
      const claves = Object.keys(datos.dias).sort();
      for (const vieja of claves.slice(0, Math.max(0, claves.length - DIAS_GUARDADOS))) delete datos.dias[vieja];
    }
    // Un día con las dos cosas no vale ni para el antes ni para el durante.
    if (d.pausa !== pausa) d.pausa = 'parte';
    d.n[clave] = (d.n[clave] || 0) + n;
    if (guarda) saver.schedule();
  } catch (e) { logger.unaVez('consumo: no he podido contar', e); }
}

const hoy = (clave) => datos?.dias?.[diaDe()]?.n?.[clave] || 0;

// ─── QUÉ ES CADA COSA QUE SALE ───────────────────────────────────────────────
//
// `propia`: la hace el bot por su cuenta. Sin eso, la ha pedido alguien con un
// comando.
const CONSULTAS = { profilePictureUrl: 'fotos', getBusinessProfile: 'perfiles', fetchStatus: 'info', onWhatsApp: 'numeros' };
const claveConsulta = (metodo, propia) => (CONSULTAS[metodo] ? `${CONSULTAS[metodo]}${propia ? 'Propias' : 'Pedidas'}` : null);

function salida(metodo, args, propia = false) {
  if (metodo === 'sendMessage') {
    const c = (args && args[1]) || {};
    return sumar(c.delete ? 'borrados' : c.edit ? 'ediciones' : c.react ? 'reacciones' : 'mensajes');
  }
  // En crudo salen los stickers con sonido y el borrado de una historia.
  if (metodo === 'relayMessage') return sumar(args && args[1] && args[1].protocolMessage ? 'borrados' : 'mensajes');
  const clave = claveConsulta(metodo, propia);
  if (clave) sumar(clave);
}

// Un comando escrito por alguien que no es del tier dueño.
//   tipo: 'juego' (tirar, apostar, robar…) | 'consulta' (saldo, top, tienda…).
//         Lo demas ('orden', las del dueño) no se cuenta
//   dePago: cuesta aura cuando no hay pausa
function comando({ tipo = null, dePago = false } = {}) {
  if (tipo === 'juego') sumar('auraJuego');
  else if (tipo === 'consulta') sumar('auraConsulta');
  if (dePago) sumar('dePago');
}

const latido = () => sumar('latidos');

// ─── LAS LÍNEAS DE `npm run estado` ──────────────────────────────────────────
//
// Van aquí para que la capa las pruebe. `d` es el fichero tal cual.
const num = (x) => (Math.round(x * 10) / 10).toLocaleString('es-ES', { maximumFractionDigits: x < 10 ? 1 : 0 });
const s = (n, k) => n[k] || 0;
const envios = (n) => s(n, 'mensajes') + s(n, 'borrados') + s(n, 'ediciones') + s(n, 'reacciones');

const de = (x, una, varias) => `${num(x)} ${num(x) === '1' ? una : varias}`;

function frase(n) {
  const otras = s(n, 'infoPedidas') + s(n, 'numerosPedidas');
  const propias = [de(s(n, 'fotosPropias'), 'foto', 'fotos'), de(s(n, 'perfilesPropias'), 'perfil', 'perfiles'), de(s(n, 'lotes'), 'consulta en lote', 'consultas en lote')];
  const pedidas = [de(s(n, 'fotosPedidas'), 'foto', 'fotos'), de(s(n, 'perfilesPedidas'), 'perfil', 'perfiles'), ...(otras ? [`${num(otras)} de info o de número`] : [])];
  return `${de(envios(n), 'envío', 'envíos')} (${num(s(n, 'borrados'))} de borrar)`
    + ` · mirado por el bot solo: ${propias.join(', ')}`
    + ` · pedido por alguien: ${pedidas.join(', ')}`
    + ` · comandos de aura: ${num(s(n, 'auraJuego') + s(n, 'auraConsulta'))} (${num(s(n, 'auraJuego'))} de jugar)`
    + ` · comandos que tienen precio: ${num(s(n, 'dePago'))}`;
}

const mediaDe = (dias) => {
  const n = {};
  for (const d of dias) for (const [k, v] of Object.entries(d.n || {})) n[k] = (n[k] || 0) + v;
  for (const k of Object.keys(n)) n[k] /= dias.length;
  return n;
};

// { antes, durante, despues, hoy, dias }: cada tramo, { dias, n } o null.
function resumen(d, ahora = Date.now()) {
  const claves = Object.keys((d && d.dias) || {}).sort();
  const k0 = diaDe(ahora);
  const primero = d && d.desde ? diaDe(d.desde) : null;
  const dias = claves.map((k) => {
    const x = d.dias[k];
    return { dia: k, pausa: x.pausa, n: x.n || {}, entero: k !== k0 && k !== primero && s(x.n || {}, 'latidos') >= LATIDOS_ENTERO };
  });
  const enPausaYa = dias.findIndex((x) => x.pausa !== false);
  const tramo = (lista) => (lista.length ? { dias: lista.length, n: mediaDe(lista) } : null);
  const limpios = dias.map((x, i) => ({ ...x, i })).filter((x) => x.entero && x.pausa === false);
  return {
    antes: tramo(limpios.filter((x) => enPausaYa < 0 || x.i < enPausaYa)),
    durante: tramo(dias.filter((x) => x.entero && x.pausa === true)),
    despues: tramo(limpios.filter((x) => enPausaYa >= 0 && x.i > enPausaYa)),
    hoy: dias.find((x) => x.dia === k0) || null,
    dias,
  };
}

const enDias = (n) => `${n} ${n === 1 ? 'día entero' : 'días enteros'}`;

function lineasEstado(d, ahora = Date.now()) {
  if (!d || !d.dias) return [{ texto: 'Consumo por día: sin medir todavía (empieza con el primer arranque de esta versión)', clave: true }];
  const r = resumen(d, ahora);
  const l = [];
  if (r.antes) l.push({ texto: `Consumo ${r.durante || r.despues ? 'antes de la pausa' : 'sin pausa'}, media de ${enDias(r.antes.dias)}: ${frase(r.antes.n)}`, clave: true });
  else {
    const p = d.previo;
    l.push({ texto: `Consumo sin pausa: ningún día entero medido todavía${p && p.envios ? `. Lo que había apuntado de antes: ${num(p.envios)} envíos en las 24 h hasta la actualización (o desde su último arranque); las consultas no se contaban` : ''}`, clave: true });
  }
  if (r.durante) l.push({ texto: `Consumo en la pausa, media de ${enDias(r.durante.dias)}: ${frase(r.durante.n)}`, clave: true });
  if (r.despues) l.push({ texto: `Consumo después de la pausa, media de ${enDias(r.despues.dias)}: ${frase(r.despues.n)}`, clave: true });
  if (r.hoy) l.push({ texto: `Consumo de hoy, hasta ahora: ${frase(r.hoy.n)}`, clave: true });
  for (const x of r.dias.slice(-21)) {
    l.push({ texto: `  ${x.dia}${x.pausa === true ? ' (en pausa)' : x.pausa === 'parte' ? ' (parte en pausa)' : ''}${x.entero || x.dia === r.hoy?.dia ? '' : ` (a medias: ${num(s(x.n, 'latidos') / 6)} h en marcha)`}: ${frase(x.n)}`, clave: false });
  }
  return l;
}

module.exports = { arrancar, sumar, hoy, salida, comando, latido, diaDe, claveConsulta, resumen, lineasEstado, flush: (o) => (guarda ? saver.flush(o) : Promise.resolve()),
  _datos: () => datos };
