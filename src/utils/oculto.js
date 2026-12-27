'use strict';

// LOS COMANDOS OCULTOS, EN UN SOLO SITIO (27 dic).
//
// El dueño: «verifica a fondo que todo mi anonimato, rangos y comandos ocultos
// funcionen como deben. No dejes huecos si los hay». Cada comando oculto llevaba
// su puerta dentro y callaba con quien no podía usarlo, pero lo de alrededor
// hablaba por él: con *!purge* o *!limpiar* salía «escribiendo…» lo escribiera
// quien lo escribiera (una palabra inventada no lo hace), el corrector ofrecía
// *!listanegra*, y a quien sí podía el bot le contestaba en el grupo, citando
// la orden, en la mitad de ellos.
//
// Tres reglas, y las tres salen de aquí:
//
//   1. PARA QUIEN NO PUEDE USARLO, NO EXISTE. El manejador pregunta a
//      `puedeOculto` antes de hacer nada, y si dice que no le hace a la orden lo
//      mismo que a una palabra inventada. Ni una cosa más, ni una menos.
//   2. EN UN GRUPO, LA ORDEN SE BORRA Y LA RESPUESTA VA AL PRIVADO de quien la
//      escribió (`respuestaOculta`). Que alguien reciba respuesta donde los
//      demás reciben silencio ya dice quién es.
//   3. LO QUE TENGA QUE SALIR EN EL GRUPO (el aviso de *!p*, los anuncios de
//      *!adm* y *!reborn*) sale suelto, sin citar a nadie.
//
// Quién puede usar cada uno lo dice `oculto` en su fila de comandos.js:
//   'dueño'  el dueño principal, con cualquiera de sus líneas
//   'tier'   el dueño y los co-dueños
//   'bot'    solo la propia cuenta del bot

const config = require('../config');
const logger = require('./logger');
const { getSender, isOwner, isMainOwner, isBotAdmin, isBotJid, dueñoEnPrivado, enGrupoODueño, canonicalJid, bareJid } = require('./wa');

const enUnGrupo = (msg) => String(msg?.key?.remoteJid || '').endsWith('@g.us');

// ¿LO LEE ALGUIEN MÁS? En un grupo, siempre. Y en el chat de otra persona, cuando la
// orden se escribe desde el propio número del bot (27 dic): se contestaba ahí mismo,
// delante de ella. El chat del bot consigo mismo y los de las líneas del dueño son
// suyos; el de un co-dueño, no.
function loLeeOtro(sock, msg) {
  if (enUnGrupo(msg)) return true;
  const k = msg?.key || {};
  return Boolean(k.fromMe) && ![k.remoteJid, k.remoteJidAlt].filter(Boolean)
    .some((f) => isBotJid(sock, f) || isMainOwner(canonicalJid(f) || f, false, null));
}

// ¿VALE AQUÍ EL AURA? En un grupo, sí; por privado, solo al dueño, y no en el chat de otra
// persona: para el bot, en un privado escribe siempre la persona del chat, y desde el número
// del bot *!despremiar todo* le quemaba el aura a ella y *!premiaryo* se la daba.
const enGrupoOSuyo = (sock, msg) => enGrupoODueño(msg) && (enUnGrupo(msg) || !loLeeOtro(sock, msg));

function puedeOculto(quien, msg, groupMeta = null) {
  const fromMe = Boolean(msg?.key?.fromMe);
  if (quien === 'bot') return fromMe;
  const sender = getSender(msg);
  if (quien === 'dueño') return isMainOwner(sender, fromMe, groupMeta) || dueñoEnPrivado(msg);
  if (quien === 'tier') return isOwner(sender, fromMe, groupMeta) || dueñoEnPrivado(msg);
  return false;   // un valor que no se conoce no abre nada
}

// El privado al que se manda. En un grupo con LID el remitente llega como @lid
// y ese JID no sirve para abrir un privado, así que se busca su teléfono: en el
// mapa LID→teléfono, en la ficha del participante y, en último caso, en el
// número configurado del owner.
//
// ESE ÚLTIMO CASO ES SOLO PARA ÉL. De un co-dueño del que no se sepa el teléfono
// no se sabe el privado, y mandar lo suyo al dueño principal sería contarle a
// uno lo que ha hecho el otro: mejor no mandarlo (sale en el log).
function privadoDelOwner(sender, groupMeta) {
  const canon = canonicalJid(sender);
  if (canon?.endsWith('@s.whatsapp.net')) return canon;

  const bare = bareJid(sender);
  for (const p of (groupMeta?.participants || [])) {
    const formas = [p?.id, p?.lid, p?.phoneNumber].filter(Boolean).map(bareJid);
    if (formas.includes(bare) && p?.phoneNumber) return bareJid(p.phoneNumber);
  }

  if (isOwner(sender, false, groupMeta) && !isMainOwner(sender, false, groupMeta)) return null;
  const num = String(config.ownerNumber || '').replace(/\D/g, '');
  return num ? `${num}@s.whatsapp.net` : null;
}

// LA CLAVE CON LA QUE SE BORRA LA ORDEN.
//
// Escrita desde el propio número del bot (`fromMe`), Baileys manda el borrado
// de «mi mensaje» (edit 7) y ese solo lo quita del teléfono del bot: la orden se
// quedaba a la vista de todo el grupo. Es lo que ya sabía *!limpiar* (ver
// claveBorrado en limpiar.js). Siendo admin se borra como la de cualquiera
// (edit 8, para todos); sin serlo, la de siempre es lo único que hay. Y en el chat
// de una persona tampoco hay otra.
function claveDeOrden(sock, msg, groupMeta = null) {
  const k = msg.key;
  if (!enUnGrupo(msg)) return { remoteJid: k.remoteJid, fromMe: true, id: k.id };
  let participant = k.participant;
  if (!participant) participant = (k.addressingMode === 'lid' && sock.user?.lid) ? sock.user.lid : sock.user?.id;
  const comoAdmin = !k.fromMe || isBotAdmin(sock, groupMeta);
  return {
    remoteJid: k.remoteJid,
    fromMe: !comoAdmin,
    id: k.id,
    ...(participant ? { participant: bareJid(participant) } : {}),
  };
}

function borrarOrden(sock, msg, groupMeta = null) {
  if (!loLeeOtro(sock, msg)) return Promise.resolve(false);
  return Promise.resolve(sock.sendMessage(msg.key.remoteJid, { delete: claveDeOrden(sock, msg, groupMeta) }))
    .then(() => true)
    .catch((e) => { logger.warn(`comando oculto: no pude borrar la orden en ${msg.key.remoteJid}: ${e?.message || e}`); return false; });
}

// Borra la orden y devuelve con qué contestar: en un grupo, al privado de quien
// la escribió y sin citar; por privado, ahí mismo y citando, como siempre. Y desde el
// número del bot en el chat de otra persona, al chat del bot consigo mismo.
//
// SI LA ORDEN NO SE HA PODIDO QUITAR, SE DICE. Sin ser admin en ese grupo, la
// orden se queda a la vista, y el único que puede borrarla a tiempo es quien la
// escribió. Va una vez, con la primera respuesta. En el chat de otra persona se
// borra como mensaje propio y no hay forma de saber si a ella se le ha quitado: se
// dice igual, que la ha podido leer (`EN_CHAT_AJENO`).
//
// `decir` no lanza nunca: lo que no sale queda en el log. Quien necesite saber
// si ha salido (*!k*, con el archivo) usa `decir.oLanza`.
const EN_CHAT_AJENO = '_Lo has escrito en el chat de otra persona. Lo he borrado, pero ha podido leerlo: mejor escríbemelo aquí._';

function respuestaOculta(sock, msg, groupMeta = null, { borrar = true } = {}) {
  const jid = msg.key.remoteJid;
  const grupo = enUnGrupo(msg);
  const aLaVista = loLeeOtro(sock, msg);
  if (borrar) borrarOrden(sock, msg, groupMeta);
  const destino = grupo ? privadoDelOwner(getSender(msg), groupMeta) : aLaVista ? bareJid(sock.user?.id) : jid;
  let sigueAhi = Boolean(grupo && borrar && groupMeta?.participants?.length && !isBotAdmin(sock, groupMeta));
  let enAjeno = !grupo && borrar && aLaVista;
  const oLanza = async (contenido) => {
    if (!destino) throw new Error('no sé cuál es el privado de quien lo escribió');
    let c = typeof contenido === 'string' ? { text: contenido } : contenido;
    const campo = typeof c?.text === 'string' ? 'text' : typeof c?.caption === 'string' ? 'caption' : null;
    if (sigueAhi && campo) {
      sigueAhi = false;
      c = { ...c, [campo]: `${c[campo]}\n\n_Tu mensaje sigue en ${nombreDe(groupMeta)}: ahí no soy admin y no puedo borrarlo. Bórralo tú._`.trim() };
    }
    if (enAjeno && campo) {
      enAjeno = false;
      c = { ...c, [campo]: `${c[campo]}\n\n${EN_CHAT_AJENO}`.trim() };
    }
    return sock.sendMessage(destino, c, aLaVista ? {} : { quoted: msg });
  };
  const decir = (contenido) => oLanza(contenido)
    .catch((e) => { logger.warn(`comando oculto: no pude escribir al privado: ${e?.message || e}`); return null; });
  decir.oLanza = oLanza;
  // Para los que acaban sin decir nada en el privado (*!adm*): si la orden se ha
  // quedado puesta, se dice igual.
  decir.siSigue = () => (sigueAhi ? decir('') : Promise.resolve(null));
  return decir;
}

// DE QUIÉN SE HABLA, SEGÚN QUIÉN LO LEE (27 dic). En un grupo que va por @lid nadie ve los
// teléfonos, y un co-dueño que señalara al dueño con *!z*, o respondiera a una foto suya
// con *!k*, lo leía entero en su privado. El dueño ve el teléfono de quien sea; a un
// co-dueño le sale, CON CUALQUIERA, lo que él ha mencionado o escrito. Taparle solo los de
// casa era decirle cuáles son: a uno «esa persona» y a los demás su número.
const cuentaQueLee = (msg, groupMeta, jid) => (puedeOculto('dueño', msg, groupMeta) && canonicalJid(jid)) || bareJid(jid);

// Por privado hay que decir de qué grupo se habla: «aquí» ya no es el grupo.
function nombreDe(groupMeta) {
  return groupMeta?.subject ? `*${groupMeta.subject}*` : 'ese grupo';
}

module.exports = { puedeOculto, privadoDelOwner, claveDeOrden, borrarOrden, respuestaOculta, cuentaQueLee, nombreDe, enUnGrupo, loLeeOtro, enGrupoOSuyo, EN_CHAT_AJENO };
