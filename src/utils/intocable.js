// CUANDO UN COMANDO APUNTA A QUIEN NO SE TOCA (27 dic).
//
// El tier dueño, para cualquiera; el guardián, para cualquiera menos el dueño
// principal (es quien le devuelve el admin al bot si se lo quitan).
//
// Antes se callaba, para no señalar a nadie con un «a ese no». Pero el silencio
// también señala: *!kick*, *!mute*, *!del* o *!fkban* contestan contra cualquiera
// menos contra uno, y a la segunda vez el grupo sabe quién manda en el bot. Se
// hace lo que ya hacían las acciones explícitas: contestar con un fallo que
// existe y que le puede salir a cualquiera.
//
// Y si el apuntado es admin y quien lo pide es un admin normal, ni eso: a un
// admin no le toca otro admin, y se le dice lo mismo que con todos. Por eso esa
// comprobación va siempre ANTES que esta.
//
// Al dueño principal, además, se le dice la verdad en su privado: él sí tiene que
// saber por qué no ha salido, y con un «inténtalo de nuevo» estaría insistiendo.
// En el grupo se ve lo mismo que si lo hubiera escrito otro.
'use strict';

const { isOwner, isMainOwner, esGuardian, getSender } = require('./wa');
const { respuestaOculta, enUnGrupo, nombreDe } = require('./oculto');
const { HA_PETADO } = require('../data/avisos');

const esElDueño = (msg, groupMeta) => isMainOwner(getSender(msg), Boolean(msg.key.fromMe), groupMeta);

function noSeToca(objetivo, msg, groupMeta) {
  if (isOwner(objetivo, false, groupMeta)) return true;
  return esGuardian(objetivo, groupMeta) && !esElDueño(msg, groupMeta);
}

// `contenido`: el fallo de ese comando que ya le sale a cualquiera (texto, o el
// mensaje entero si lleva mención). Sin él, el de un comando que se rompe.
async function comoUnFallo(sock, msg, groupMeta, contenido = HA_PETADO) {
  const esEl = esElDueño(msg, groupMeta);
  const aEl = (donde) => respuestaOculta(sock, msg, groupMeta, { borrar: false })(
    `${donde}esa cuenta es de las que no toco ni aunque me lo pidas tú.`);
  if (esEl && !enUnGrupo(msg)) return aEl('No: ');
  const c = typeof contenido === 'string' ? { text: contenido } : contenido;
  const dicho = await sock.sendMessage(msg.key.remoteJid, c, { quoted: msg });
  if (esEl) await aEl(`Lo de ${nombreDe(groupMeta)} no ha fallado: `);
  return dicho;
}

module.exports = { noSeToca, comoUnFallo };
