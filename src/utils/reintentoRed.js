'use strict';

// ─── UNA DESCARGA QUE FALLA POR LA RED SE VUELVE A INTENTAR (29 nov) ────────
//
// El dueño: «también está teniendo problemas con hacer stickers a fotos de una
// vez», y «está fallando ahora mismo». En `npm run estado` salían seguidas las
// fotos de ver una vez que el guardián no pudo bajar: «fetch failed», que es la
// red (un corte, un reinicio de conexión, el DNS), no WhatsApp diciendo que no.
// Se intentaba una vez y la foto se perdía para siempre, aunque su enlace
// siguiera vivo. Ahora un fallo de red se reintenta: tres intentos, con 1,5 s
// y 4 s entre ellos. Lo que contesta el servidor (404, 410, un archivo
// demasiado grande) no se repite: eso no lo arregla esperar.

const ESPERAS_MS = [1500, 4000];

function esFalloDeRed(e) {
  if (!e) return false;
  const codigo = e?.output?.statusCode ?? e?.statusCode ?? e?.status;
  if (typeof codigo === 'number' && codigo > 0) return codigo >= 500 || codigo === 408 || codigo === 429;
  const texto = `${e?.message || ''} ${e?.code || ''} ${e?.cause?.code || ''} ${e?.cause?.message || ''}`;
  if (/demasiado grande|too large/i.test(texto)) return false;
  return /fetch failed|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|ENOTFOUND|ENETUNREACH|EHOSTUNREACH|EPIPE|socket hang up|UND_ERR|terminated|other side closed|network|timeout|tope/i.test(texto);
}

async function conReintentos(fn, { esperas = ESPERAS_MS, esperar = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  let ultimo;
  for (let i = 0; i <= esperas.length; i++) {
    try {
      return await fn(i);
    } catch (e) {
      ultimo = e;
      if (i === esperas.length || !esFalloDeRed(e)) throw e;
      await esperar(esperas[i]);
    }
  }
  throw ultimo;
}

module.exports = { conReintentos, esFalloDeRed, ESPERAS_MS };
