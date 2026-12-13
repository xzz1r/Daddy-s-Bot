// LA PULLA DE DESPEDIDA (dueño, 13 dic): el aviso de expulsión de siempre y,
// detrás, entre paréntesis, una frase del motivo. Ver src/data/expulsionPhrases.js.
//
//   `${aviso}${pullaExpulsion('EMPRESA', grupo)}`
//
// Devuelve el trozo con el espacio delante, o '' si el motivo no existe: un
// aviso de expulsión nunca se queda sin salir por la pulla. Solo se pone
// cuando la persona ha salido de verdad; si no, el aviso dice lo que pasó y
// nada más.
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

module.exports = { pullaExpulsion, MOTIVOS: Object.keys(F) };
