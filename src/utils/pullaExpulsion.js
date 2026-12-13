// LA PULLA DE DESPEDIDA (dueño, 13 dic): el aviso de expulsión de siempre y,
// detrás, entre paréntesis, una frase del motivo. Ver src/data/expulsionPhrases.js.
//
//   `${aviso}${pullaExpulsion('EMPRESA', grupo)}`
//
// Devuelve el trozo con el espacio delante, o '' si el motivo no existe: un
// aviso de expulsión nunca se queda sin salir por la pulla. El aviso sale
// ANTES de echarle, como en !kick: ver avisarYEchar.
'use strict';

const F = require('../data/expulsionPhrases');
const { pickFresh } = require('./helpers');

function pullaExpulsion(motivo, grupo = '') {
  try {
    const pool = F[motivo];
    if (!Array.isArray(pool) || !pool.length) return '';
    const frase = pickFresh(pool, `${grupo}|expulsion|${motivo}`)
      .replace(/%Y/g, String(new Date().getFullYear()));
    return ` (${frase})`;
  } catch {
    return '';
  }
}

// EL AVISO, ANTES DE ECHAR (dueño, 13 dic): «cuando esté configurado como en
// el comando de kick. La frase primero y después la expulsión. La idea es que
// vea esa frase y los demás la vean». Como !kick: se manda el aviso, un
// segundo (AVISO_ANTES_KICK_MS de group.js) para que le llegue, y fuera. Si
// WhatsApp no deja echarle, se dice en el grupo, como hace !kick.
const ANTES_DE_ECHAR_MS = 1000;
let esperaMs = ANTES_DE_ECHAR_MS;
const esperarAntesDeEchar = () => new Promise((r) => setTimeout(r, esperaMs));

async function noPudeEchar(sock, grupo, quien) {
  await sock.sendMessage(grupo, {
    text: `No he podido echar a @${String(quien).split('@')[0].split(':')[0]}.`,
    mentions: [quien],
  }).catch(() => {});
}

// `echar` hace la expulsión y devuelve si salió. Devuelve lo mismo.
async function avisarYEchar(sock, grupo, quien, mensaje, echar) {
  await sock.sendMessage(grupo, mensaje).catch(() => {});
  await esperarAntesDeEchar();
  const fuera = await Promise.resolve().then(echar).catch(() => false);
  if (!fuera) await noPudeEchar(sock, grupo, quien);
  return Boolean(fuera);
}

// Solo para pruebas.
function _espera(ms) { esperaMs = ms ?? ANTES_DE_ECHAR_MS; }

module.exports = { pullaExpulsion, avisarYEchar, esperarAntesDeEchar, noPudeEchar, ANTES_DE_ECHAR_MS, MOTIVOS: Object.keys(F), _espera };
