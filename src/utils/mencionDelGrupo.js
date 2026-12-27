'use strict';

// CADA UNO SE NOMBRA COMO LO NOMBRA SU GRUPO (27 dic).
//
// En muchos grupos cada persona es un @lid y su teléfono no lo ve nadie. Pero lo
// que el bot guarda por persona (el aura, los mensajes) va por su teléfono, y
// *!top*, *!count*, *!fantasmas*, el cartel del objetivo del día o el pie de un
// *!tt* la nombraban con él: el número quedaba escrito delante de todo el grupo,
// los del dueño también. Y sin nombre al lado, porque para WhatsApp ese teléfono no
// es el de nadie de ahí.
//
// Se cambia al salir y para todo lo que manda el bot, no comando a comando: el
// siguiente que nombre a alguien sacado de un almacén ya sale bien. En los grupos
// que van por teléfono no se toca nada.
//
// Y NO SE DICE DE QUIÉN ES UN NÚMERO. Quien escribe *!pfp <número>* lee ese número,
// y ya: si el mensaje llevara además la mención de quien lo tiene, el bot estaría
// diciendo qué miembro es. Esa mención se quita.
//
// SIN PREGUNTAR NADA DE MÁS. Se mira la ficha que ya hay en memoria. Si no la hay y
// el mensaje lleva un teléfono, se pide: es la misma que Baileys va a pedir justo
// después para poder mandarlo. Y si tampoco llega, el @lid que el bot conozca.
const { bareJid, lidDe, esMiembroActual } = require('./wa');
const { withTimeout } = require('./helpers');
const logger = require('./logger');

const ESPERA_FICHA_MS = 3000;
const CON_ARROBA = /@(\d{6,20})(?!\d)/g;
const usuario = (jid) => String(jid || '').split('@')[0].split(':')[0];
const esTelefono = (jid) => String(bareJid(jid) || '').endsWith('@s.whatsapp.net');

// Teléfono → @lid de cada participante. null si el grupo va por teléfono.
const indices = new WeakMap();
function indiceDe(meta) {
  if (indices.has(meta)) return indices.get(meta);
  let x = null;
  for (const p of meta.participants) {
    const id = String(bareJid(p?.id) || '');
    if (!id.endsWith('@lid')) continue;
    x = x || new Map();
    if (p.phoneNumber) x.set(usuario(p.phoneNumber), id);
  }
  indices.set(meta, x);
  return x;
}

function enSuForma(indice, c) {
  const suLid = (d) => indice.get(d) || lidDe(`${d}@s.whatsapp.net`);
  const cambia = (t) => (typeof t !== 'string' ? t : t.replace(CON_ARROBA, (todo, d) => {
    const n = suLid(d);
    return n ? `@${usuario(n)}` : todo;
  }));
  const leido = `${c.text || ''} ${c.caption || ''}`;
  const nuevo = { ...c };
  if (c.text) nuevo.text = cambia(c.text);
  if (c.caption) nuevo.caption = cambia(c.caption);
  if (Array.isArray(c.mentions)) {
    const van = c.mentions.map((m) => {
      if (!esTelefono(m)) return m;
      const d = usuario(m), n = suLid(d);
      if (new RegExp(`@${d}(?!\\d)`).test(leido)) return n || m;
      // Sin nombrarla en el texto y sin saber su @lid, tampoco va: sería su teléfono,
      // que viaja en el mensaje aunque no se lea.
      return leido.includes(d) ? null : n;
    });
    nuevo.mentions = [...new Set(van.filter(Boolean))];
  }
  return nuevo;
}

const llevaTelefono = (c) => (c.mentions || []).some(esTelefono);
const nombraAlguien = (c) => llevaTelefono(c) || [c.text, c.caption].some((t) => typeof t === 'string' && t.includes('@'));

// Se llama una vez por socket nuevo, como `ponerRitmo`. `ficha(grupo)` da la que haya
// en memoria sin pedir nada; `traer(grupo)`, la que haya que pedir.
function ponerMenciones(sock, { ficha, traer }) {
  if (!sock || sock.__conMenciones || typeof sock.sendMessage !== 'function') return sock;
  const original = sock.sendMessage;
  // Con la ficha en memoria sale en la misma vuelta: dos mensajes seguidos sin
  // `await` tienen que llegar en el orden en que se mandaron.
  sock.sendMessage = function conMenciones(jid, c, ...resto) {
    const sale = (indice) => {
      let cc = c;
      if (indice) {
        try { cc = enSuForma(indice, c); } catch (e) { logger.warn(`mención: no pude ponerla como va en el grupo: ${e.message}`); }
      }
      return original.call(this, jid, cc, ...resto);
    };
    if (!c || c.delete || !String(jid).endsWith('@g.us') || !nombraAlguien(c)) return sale(null);
    const meta = ficha(jid);
    if (meta?.participants?.length) return sale(indiceDe(meta));
    if (!llevaTelefono(c)) return sale(null);
    return withTimeout(Promise.resolve(traer(jid)), ESPERA_FICHA_MS).catch(() => null)
      .then((m) => sale(m?.participants?.length ? indiceDe(m) : new Map()));
  };
  Object.defineProperty(sock, '__conMenciones', { value: true });
  return sock;
}

// Lo mismo para los textos que escriben «+número»: la cuenta como va en ese grupo, si
// está dentro. Quien no está sigue con su número, que es lo único que hay de él.
function comoVaAhi(meta, jid) {
  const indice = meta?.participants?.length ? indiceDe(meta) : null;
  if (!indice || !esTelefono(jid) || !esMiembroActual(meta, jid)) return jid;
  return indice.get(usuario(jid)) || lidDe(jid) || jid;
}

module.exports = { ponerMenciones, comoVaAhi };
