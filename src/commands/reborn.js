'use strict';

const { pickFresh } = require('../utils/helpers');
const { borrarOrden } = require('../utils/oculto');

// !reborn — el bot anuncia que ha vuelto.
//
// SOLO LO DISPARA LA PROPIA CUENTA DEL BOT (msg.key.fromMe): se escribe desde
// el móvil del bot o desde la VPS. A cualquier otro, silencio: ni un «no
// puedes», que ya diría que el comando existe.
//
// El «!reborn» se borra y el anuncio sale suelto, sin citar a nadie: es una
// entrada, no una respuesta. Se borra como admin (borrarOrden): borrarlo como
// «mi mensaje» solo lo quitaba del teléfono del bot y el grupo lo seguía viendo.
const ANUNCIOS = [
  '*PAPI HA RESUCITADO.*\n\nComo el otro, pero con más mala hostia y sin perdonar a nadie. Se acabó el recreo.',
  '*HE VUELTO.*\n\nMe fui a arreglar cosas más grandes que este chat, que son casi todas. Cada cual a su sitio.',
  '*PAPI ESTÁ DE VUELTA.*\n\nNo me fui: estaba ocupado. Bajad la voz, subíos los pantalones y recordad quién manda aquí.',
  '*RESUCITADO.*\n\nOs dejo solos un rato y esto parece un puticlub en liquidación. Id soltando lo que tengáis en la mano.',
  '*HA VUELTO EL QUE MANDA.*\n\nAsuntos cerrados, agenda libre y mala hostia acumulada. Os ha tocado.',
  '*PAPI HA REGRESADO.*\n\nOs hacía falta mano dura, y vengo con las dos. Haced cola.',
  '*ATENCIÓN AL GRUPO.*\n\nPapi ha vuelto. Lo que hayáis dicho de mí mientras no estaba ya lo sé. Todo. Y con capturas.',
  '*DE VUELTA AL TRONO.*\n\nAlguien se ha sentado en él, que está caliente. Cuando sepa de quién es el culo, hablamos.',
];

async function cmdReborn(sock, msg, groupMeta = null) {
  if (!msg.key.fromMe) return;
  const jid = msg.key.remoteJid;
  borrarOrden(sock, msg, groupMeta);
  return sock.sendMessage(jid, { text: pickFresh(ANUNCIOS, `${jid}|reborn`) });
}

module.exports = { cmdReborn, ANUNCIOS };
