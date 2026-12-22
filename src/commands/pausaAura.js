'use strict';

// *!pausaaura on / off* — LA PAUSA DEL AURA EN TODOS LOS GRUPOS (dueño, 22 dic).
//
// Lo que hace vive en utils/pausaAura.js. Esto es solo la puerta: del dueño
// principal y de nadie mas, OCULTA (COMANDOS_OCULTOS) y en silencio para el
// resto. «No anuncies la pausa en masa»: en un grupo la orden se borra y la
// respuesta va a su privado, como *!visto*. A secas dice como esta.

const { getSender, isMainOwner, dueñoEnPrivado } = require('../utils/wa');
const { pausarAura, reanudarAura, pausaDeAura, DIAS_PREVISTOS } = require('../utils/pausaAura');
const { reiniciarAvisos } = require('../utils/auraSwitch');
const { recuentoCongelado } = require('../utils/roboStore');
const { fmt } = require('../utils/helpers');
const config = require('../config');
const logger = require('../utils/logger');

const SI = new Set(['on', 'si', 'sí', 'poner']);
const NO = new Set(['off', 'no', 'quitar']);

function cuantoLleva(desde, ahora = Date.now()) {
  const h = Math.max(0, Math.floor((ahora - desde) / 3600000));
  if (h < 1) return 'menos de una hora';
  if (h < 24) return `${h} h`;
  const d = Math.floor(h / 24);
  return `${d} ${d === 1 ? 'día' : 'días'}${h % 24 ? ` y ${h % 24} h` : ''}`;
}

const cosa = (n, una, varias) => `*${fmt(n)}* ${n === 1 ? una : varias}`;
function parado(r) {
  return [
    cosa(r.golpes, 'golpe de la semana', 'golpes de la semana') + (r.recompensas ? ` (${fmt(r.recompensas)} con recompensa)` : ''),
    cosa(r.escudos, 'escudo', 'escudos'),
    cosa(r.cebos, 'cebo', 'cebos'),
    cosa(r.socios, 'socio', 'socios'),
  ].join(' · ');
}

async function cmdPausaAura(sock, msg, args, groupMeta) {
  const jid = msg.key.remoteJid;
  const sender = getSender(msg);
  if (!isMainOwner(sender, msg.key.fromMe, groupMeta) && !dueñoEnPrivado(msg)) return;   // silencio

  const enGrupo = jid.endsWith('@g.us');
  if (enGrupo) {
    sock.sendMessage(jid, {
      delete: { remoteJid: jid, fromMe: Boolean(msg.key.fromMe), id: msg.key.id, participant: sender },
    }).catch(() => {});
  }
  const destino = enGrupo ? require('./k').privadoDelOwner(sender, groupMeta) : jid;
  const decir = (text) => (destino
    ? sock.sendMessage(destino, { text }, enGrupo ? {} : { quoted: msg })
      .catch((e) => logger.warn(`!pausaaura: no pude escribir al privado: ${e.message}`))
    : null);

  const p = config.prefix;
  const arg = String(args[0] || '').toLowerCase();

  if (!SI.has(arg) && !NO.has(arg)) {
    const pausa = pausaDeAura();
    if (!pausa) {
      return decir('*EL AURA ESTÁ EN MARCHA*\n' +
        `_Con *${p}pausaaura on* se para en todos los grupos, sin perder nada y sin avisar a nadie._`);
    }
    const cumplida = Date.now() - pausa.desde >= DIAS_PREVISTOS * 86400000;
    return decir('*AURA EN PAUSA, EN TODOS LOS GRUPOS*\n' +
      `Lleva ${cuantoLleva(pausa.desde)}.\n` +
      `Con el reloj parado: ${parado(await recuentoCongelado())}.\n` +
      (cumplida ? '_Ya ha pasado la semana. No se quita ni se borra nada sin ti._\n' : '') +
      `_Se quita con *${p}pausaaura off*._`);
  }

  try {
    if (SI.has(arg)) {
      const r = await pausarAura();
      if (r.ya) return decir(`_El aura ya estaba en pausa, desde hace ${cuantoLleva(r.desde)}._`);
      reiniciarAvisos();
      return decir('*AURA EN PAUSA, EN TODOS LOS GRUPOS*\n' +
        'Nadie tira, apuesta, roba ni transfiere. Escribir sigue dando aura, sin avisos, y los comandos no cuestan nada.\n' +
        `Con el reloj parado: ${parado(await recuentoCongelado())}.\n` +
        `_En los grupos no he dicho nada. Se quita con *${p}pausaaura off*._`);
    }
    const r = await reanudarAura();
    if (r.ya) return decir('_El aura ya estaba en marcha._');
    reiniciarAvisos();
    return decir('*AURA EN MARCHA*\n' +
      `Ha estado parada ${cuantoLleva(r.desde, r.hasta)}, y cada cosa sigue con el tiempo que le quedaba: ${parado(await recuentoCongelado())}.\n` +
      '_Los comandos vuelven a tener precio. Los grupos que la tenían apagada siguen con ella apagada._');
  } catch (e) {
    logger.error(`!pausaaura ${arg}: ${e.message}`);
    return decir(`No he podido guardar el cambio, así que el aura sigue ${pausaDeAura() ? 'en pausa' : 'en marcha'}. No se ha perdido nada: prueba otra vez.`);
  }
}

module.exports = { cmdPausaAura, _cuantoLleva: cuantoLleva };
