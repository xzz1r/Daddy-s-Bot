'use strict';

// LO QUE WHATSAPP ENTREGA, CONFIRMADO, Y LA COLA PEDIDA ENTERA (28 dic).
//
// El bot se quedó sordo con todo en verde: conectado, sin un error, y sin que
// le llegara un mensaje durante horas. Antes, WhatsApp le cortaba la conexión
// cada cincuenta minutos justos con «500 Stream Errored (ack)». Son dos fallos
// de Baileys rc14, arreglados allí en diciembre (#2858 y #2954):
//
//   · Los estados llegan ahora en un nodo `<status>`, no en un `<message>`, y
//     rc14 no lo atiende: no lo confirma nunca. WhatsApp lo vuelve a mandar en
//     cada conexión y no entrega lo que va detrás, mensajes incluidos.
//   · Lo que llegó con el bot desconectado se entrega por tandas de cien, y
//     rc14 pide solo la primera. Con más de cien en espera, lo demás no llega,
//     tampoco lo nuevo.
//
// Aquí se hace lo mismo que Baileys 7.0.1 con lo primero (pasa por el camino de
// un mensaje, que lo confirma) y que WhatsApp Web con lo segundo (se pide otra
// tanda cuando deja de llegar la anterior, hasta que el servidor dice que ya
// está). No consulta nada: solo contesta a lo que llega. Lo usan el bot y el
// guardián. Si algún día se sube Baileys, `CB:status` ya tiene quien lo atienda
// y esto se aparta solo.
//
// Se cuenta sin nombres, números ni contenido, para `npm run estado`.

const fs = require('fs');
const path = require('path');

const TANDA = 100;
const ESPERA_TANDA_MS = 100;
const REINTENTO_TANDA_MS = 1000;
const MARCA = Symbol.for('daddysbot.recepcionWA');

let FICHERO = path.join(__dirname, '../../data/recepcionWA.json');

function leer() {
  try {
    const v = JSON.parse(fs.readFileSync(FICHERO, 'utf8'));
    return v && typeof v === 'object' ? v : {};
  } catch { return {}; }
}
function apuntar(cambios) {
  try {
    fs.mkdirSync(path.dirname(FICHERO), { recursive: true });
    fs.writeFileSync(FICHERO, JSON.stringify({ ...leer(), ...cambios }));
  } catch { /* contar no tumba nada */ }
}

// Se engancha a un socket recién creado, antes de que conecte.
function instalar(sock, { apunta = true, logger = null } = {}) {
  const ws = sock && sock.ws;
  if (!ws || typeof ws.on !== 'function' || ws[MARCA]) return false;
  ws[MARCA] = true;

  // El nodo va tal cual, con su etiqueta: el acuse sale con `class="status"`.
  if (!ws.listenerCount?.('CB:status')) ws.on('CB:status', (node) => { ws.emit('CB:message', node); });

  let activa = false;
  let llegadas = 0;
  let total = 0;
  let tandas = 1;
  let reloj = null;
  const parar = () => { activa = false; llegadas = 0; clearTimeout(reloj); reloj = null; };
  const dentroDe = (ms) => {
    clearTimeout(reloj);
    reloj = setTimeout(pedir, ms);
    reloj.unref?.();
  };
  async function pedir() {
    reloj = null;
    if (!activa || ws.isOpen === false) return;
    llegadas = 0;
    try {
      await sock.sendNode({ tag: 'ib', attrs: {}, content: [{ tag: 'offline_batch', attrs: { count: String(TANDA) } }] });
      tandas++;
    } catch {
      // Sin esa petición el servidor se queda callado: se repite.
      if (activa && ws.isOpen !== false) dentroDe(REINTENTO_TANDA_MS);
    }
  }
  // La primera tanda la pide Baileys al recibir este aviso.
  ws.on('CB:ib,,offline_preview', () => { parar(); activa = true; total = 0; tandas = 1; });
  ws.on('frame', (f) => {
    if (!activa || !f || !f.attrs || f.attrs.offline === undefined) return;
    llegadas++;
    total++;
    dentroDe(ESPERA_TANDA_MS);
  });
  ws.on('CB:ib,,offline', () => {
    if (activa && apunta) apuntar({ cola: { ts: Date.now(), total, tandas } });
    if (activa && total > TANDA && logger) logger.info(`cola de WhatsApp: ${total} en ${tandas} tandas`);
    parar();
  });
  ws.on('close', parar);
  return true;
}

// Qué dejó sin confirmar el bot, cuando WhatsApp corta por eso. Devuelve
// «class=status type=media» o ''. Nunca el id ni de quién era.
function sinConfirmar(error) {
  if (!/\(ack\)/.test(String(error?.message || ''))) return '';
  const a = error?.data?.attrs || {};
  const que = ['class', 'type'].filter((k) => a[k]).map((k) => `${k}=${String(a[k]).slice(0, 30)}`).join(' ');
  return que || 'sin decir qué';
}
function apuntarCorte(error) {
  const que = sinConfirmar(error);
  if (que) apuntar({ corte: { ts: Date.now(), que } });
  return que;
}

module.exports = { instalar, apuntarCorte, sinConfirmar, leer, TANDA, _prueba: ({ fichero }) => { FICHERO = fichero; } };
