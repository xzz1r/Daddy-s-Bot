'use strict';

// LA PAUSA DEL AURA, EN TODOS LOS GRUPOS A LA VEZ (dueño, 22 dic).
//
// El dueño: «es una pausa de una semana y tiene que poder deshacerse sin
// pérdidas». Un solo interruptor para todos los grupos, tambien los que entren
// despues, que aguanta los reinicios y no toca el on/off de cada grupo.
//
// SON DOS MARCAS EN DOS FICHEROS, y cada una esta donde hace falta:
//   · state.json `auraPausa`: lo que mira isAuraEnabled. Apaga el juego.
//   · robo.json `__pausa`: para el reloj de lo que caduca (ver roboStore).
//
// EL ORDEN DE LAS ESCRITURAS es lo que hace que un corte en medio no pierda
// nada. Al pausar, primero se para el reloj y luego se apaga el juego; al
// reanudar, primero se suma el tiempo parado (y se quita la marca, en la misma
// escritura) y luego se enciende. Si el proceso muere entre las dos, el arranque
// siguiente las cuadra (cuadrarPausa): nunca se suma dos veces ni se queda el
// juego encendido con el reloj parado.
//
// NADA DE ESTO SE QUITA SOLO. Pasada la semana, `npm run estado` y *!pausaaura*
// lo dicen, y decide el dueño.

const { pausaDeAura, ponerPausaDeAura } = require('./state');
const robo = require('./roboStore');
const logger = require('./logger');

const DIAS_PREVISTOS = 7;

// Lo ganado y gastado hasta este momento, al disco antes de parar nada. Si uno
// falla, sigue con su reintento de siempre: no es motivo para no pausar.
async function volcarEconomia() {
  await Promise.allSettled([
    require('./auraStore').flushAura(),
    require('./casinoStore').flushCasino(),
    require('./rachaStore').flushRacha(),
    require('./objetivoDia').flushObjetivoDia(),
  ]);
}

async function pausarAura() {
  const ya = pausaDeAura();
  if (ya) return { ya: true, desde: ya.desde };
  await volcarEconomia();
  const desde = await robo.congelar(Date.now());
  try {
    await ponerPausaDeAura({ desde });
  } catch (e) {
    // El reloj ya esta parado y el juego no se ha podido apagar: se echa a
    // andar otra vez, o los escudos no caducarian nunca con el juego abierto.
    await robo.descongelar(Date.now())
      .catch((e2) => logger.error(`pausa del aura: el reloj se ha quedado parado (${e2.message}); al reiniciar se pone la pausa entera`));
    throw e;
  }
  logger.warn('aura EN PAUSA en todos los grupos');
  return { ya: false, desde };
}

async function reanudarAura() {
  const p = pausaDeAura();
  if (!p) return { ya: true };
  await volcarEconomia();
  const hasta = Date.now();
  await robo.descongelar(hasta);       // si falla, lanza y la pausa sigue entera
  try {
    await ponerPausaDeAura(null);
  } catch (e) {
    // El tiempo parado ya esta sumado. Se vuelve a parar el reloj desde ahora
    // para que la pausa siga siendo una pausa hasta que se pueda quitar.
    await robo.congelar(hasta)
      .catch((e2) => logger.error(`pausa del aura: no he podido volver a parar el reloj (${e2.message})`));
    throw e;
  }
  logger.warn(`aura REANUDADA en todos los grupos (${Math.round((hasta - p.desde) / 3600000)} h en pausa)`);
  return { ya: false, desde: p.desde, hasta };
}

// Al arrancar, antes de atender a nadie: las dos marcas tienen que decir lo
// mismo. Cada caso es un corte en un punto distinto.
async function cuadrarPausa() {
  const { desde, reanudada } = await robo.marcasDePausa();
  const p = pausaDeAura();
  if (desde !== null) {
    if (!p) {
      await ponerPausaDeAura({ desde });
      logger.warn('pausa del aura: el corte llego a medias; se queda en pausa');
    }
    return pausaDeAura();
  }
  if (!p) return null;
  if (reanudada === p.desde) {
    await ponerPausaDeAura(null);
    logger.warn('pausa del aura: el tiempo parado ya estaba sumado; se termina de quitar');
    return null;
  }
  // robo.json no sabe nada de esta pausa: es otro (una copia, o se perdio). Se
  // vuelve a parar desde la misma hora y sigue en pausa.
  await robo.congelar(p.desde);
  logger.warn('pausa del aura: robo.json no traia la marca; la vuelvo a poner');
  return pausaDeAura();
}

// ─── LA LINEA DE `npm run estado` ────────────────────────────────────────────
//
// `estado` y `tienda` son state.json y robo.json tal cual: ese proceso los lee
// y no carga los almacenes del bot en marcha. null si no hay nada que decir.
const DIA_MS = 86400000;
function lineaEstado(estado, tienda, ahora = Date.now()) {
  const desde = Number.isFinite(estado?.auraPausa?.desde) ? estado.auraPausa.desde : null;
  const reloj = Number.isFinite(tienda?.__pausa) ? tienda.__pausa : null;
  if (desde === null && reloj === null) return null;
  if (desde === null || reloj === null) {
    return { tipo: 'aviso', texto: 'la pausa del aura está a medias: hubo un corte justo al ponerla o al quitarla',
      arreglo: 'pm2 restart bot — al arrancar se cuadra sola, sin perder nada' };
  }
  const r = robo.contarParado(tienda, reloj);
  const parado = [`${r.golpes} golpes de la semana (${r.recompensas} con recompensa)`, `${r.escudos} escudos`, `${r.cebos} cebos`, `${r.socios} socios`].join(', ');
  const cuando = new Date(desde).toLocaleString('es-ES');
  const dias = Math.floor((ahora - desde) / DIA_MS);
  if (dias >= DIAS_PREVISTOS) {
    return { tipo: 'aviso', texto: `la semana de pausa del aura ya ha pasado: lleva ${dias} días (desde ${cuando}) · con el reloj parado: ${parado}`,
      arreglo: 'decides tú: nada se quita ni se borra solo. !pausaaura off por WhatsApp la quita sin perder nada' };
  }
  return { tipo: 'bien', texto: `Aura EN PAUSA en todos los grupos desde ${cuando} (día ${dias + 1} de ${DIAS_PREVISTOS}) · con el reloj parado: ${parado} · se quita con !pausaaura off` };
}

module.exports = { pausarAura, reanudarAura, cuadrarPausa, lineaEstado, pausaDeAura, DIAS_PREVISTOS };
