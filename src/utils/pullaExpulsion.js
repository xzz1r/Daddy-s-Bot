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
const { pickFresh, withTimeout } = require('./helpers');
const { bareJid, canonicalJid, lidDe, participantePorJid, isBotAdmin } = require('./wa');
const logger = require('./logger');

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
// segundo (AVISO_ANTES_KICK_MS de group.js) para que le llegue, y fuera.
//
// Y NUNCA «NO HE PODIDO ECHAR» (dueño, 15 dic, con la captura de un
// «Expulsada y vetada» seguido de «No he podido echar a @…»: «está
// ridiculizando al bot»). Lo que pasaba: una cuenta Business manda dos
// mensajes seguidos; el primero avisa y espera su segundo, el segundo la echa
// sin avisar, y cuando el primero va a echarla ya no está. Antes del 13 dic
// se echaba primero y se avisaba después, y ese choque no se veía. Ahora:
//
//   · UNA EXPULSIÓN POR PERSONA Y GRUPO. Quien llega mientras otra está en
//     marcha (o una que acaba de salir, unos segundos) se queda con su
//     resultado: ni avisa ni echa por su cuenta. La llave son todas sus formas (@lid y teléfono),
//     puestas antes del primer await, y la comparten todos los caminos: los
//     mensajes, la entrada al grupo, sus reintentos y !fkban.
//   · LO QUE SE COMPRUEBA DECIDE EL AVISO, NUNCA LA EXPULSIÓN. Con la ficha
//     del grupo (la de la caché; la de WhatsApp si esa dice que no): si el bot
//     no es admin o la persona ya no está, no se avisa; se intenta echar
//     igual, callado (una ficha puede equivocarse con el @lid, y una cuenta
//     Business no se queda dentro por eso). Quien ya no estaba cuenta como
//     fuera: el veto y la limpieza siguen.
//   · SI WHATSAPP NO DEJA, DECIDE LA FICHA, NO EL CÓDIGO. Si ya no está, salió.
//     Si sigue y el bot es admin, se reintenta una vez. Si aun así sigue
//     dentro, el bot borra su propio aviso: en el grupo no queda nada que no
//     haya pasado, y el porqué va al log y a `npm run estado`. Es la regla de
//     antilink.js: los tropiezos del bot no se cuentan en el grupo.
const ANTES_DE_ECHAR_MS = 1000;
const REINTENTO_MS = 2000;
const FICHA_MS = 5000;
// Lo que dura una expulsión que salió para quien llega tarde: los mensajes de
// la misma ráfaga que se abren unos segundos después y el reintento del
// anti-empresa a los 5 s no avisan ni echan otra vez. Corto a propósito: quien
// vuelve a entrar con el enlace tiene que salir otra vez, y pasado esto la
// ficha del grupo ya dice si sigue dentro. Una que no salió no se guarda: la
// siguiente infracción lo vuelve a intentar.
const VALE_MS = 15 * 1000;

let esperaMs = ANTES_DE_ECHAR_MS;
let reintentoMs = REINTENTO_MS;
let valeMs = VALE_MS;
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const esperarAntesDeEchar = () => dormir(esperaMs);

// `${grupo}|${forma}` -> { promesa, hecho, hasta }
const enMarcha = new Map();

function formasDe(quien, meta) {
  const formas = new Set();
  const bare = quien ? bareJid(quien) : null;
  if (bare) formas.add(bare);
  for (const f of [canonicalJid(quien), lidDe(quien)]) if (f) formas.add(bareJid(f));
  const p = bare && meta ? participantePorJid(meta, bare) : null;
  if (p) for (const f of [p.id, p.lid, p.phoneNumber]) if (f) formas.add(bareJid(f));
  return [...formas];
}

// ¿Está en el grupo? true, false, o null si la ficha no lo puede decir.
function estaEn(ficha, quien) {
  if (!Array.isArray(ficha?.participants) || !ficha.participants.length) return null;
  return formasDe(quien, null).some((f) => participantePorJid(ficha, f));
}

// ¿El bot es admin? true, false, o null si no se puede saber.
function soyAdmin(sock, ficha) {
  if (!Array.isArray(ficha?.participants) || !ficha.participants.length || !sock?.user) return null;
  return isBotAdmin(sock, ficha);
}

// La ficha de ahora mismo, a WhatsApp. null si no contesta.
async function fichaDeAhora(sock, grupo) {
  try {
    if (typeof sock?.groupMetadata !== 'function') return null;
    return (await withTimeout(sock.groupMetadata(grupo), FICHA_MS)) || null;
  } catch {
    return null;
  }
}

// `echar` puede devolver true/false o lo que devuelve aplicarParticipantes.
function intentar(echar) {
  return Promise.resolve()
    .then(echar)
    .then((r) => (r && typeof r === 'object' ? Array.isArray(r.ok) && r.ok.length > 0 : Boolean(r)))
    .catch(() => false);
}

function motivo(grupo, quien) {
  try { return require('./participantes').motivoDelFallo(grupo, quien) || 'sin motivo'; } catch { return 'sin motivo'; }
}

// Echa y, si WhatsApp no deja, mira si ya se ha ido y reintenta una vez.
async function echarDeVerdad(sock, grupo, quien, echar) {
  if (await intentar(echar)) return true;
  const ficha = await fichaDeAhora(sock, grupo);
  if (estaEn(ficha, quien) === false) return true;
  if (soyAdmin(sock, ficha) === false) return false;
  await dormir(reintentoMs);
  if (await intentar(echar)) return true;
  return estaEn(await fichaDeAhora(sock, grupo), quien) === false;
}

async function expulsarUnaVez(sock, grupo, quien, mensaje, echar, opciones) {
  const num = String(quien).split('@')[0].split(':')[0];
  // La ficha que trae quien llama, la de la caché (se tira con cada entrada y
  // salida del grupo). A WhatsApp solo se le pide si no hay, o si esa dice que
  // ya no está o que el bot no es admin: pedirla siempre retrasaba los avisos,
  // que en un lote de veinte al entrar cada petición espera su turno.
  let ficha = opciones.meta || null;
  if (!ficha || estaEn(ficha, quien) === false || soyAdmin(sock, ficha) === false) {
    ficha = (await fichaDeAhora(sock, grupo)) || ficha;
  }
  const dentro = estaEn(ficha, quien);
  const admin = soyAdmin(sock, ficha);

  // Ya no está: nada que anunciar. Se intenta igual por si la ficha se
  // equivoca de forma, y cuenta como fuera.
  if (dentro === false) {
    await intentar(echar);
    logger.info(`Expulsión: +${num} ya no estaba en ${grupo}${mensaje ? '; sin aviso' : ''}`);
    return true;
  }

  let enviado = null;
  if (mensaje && admin !== false) {
    enviado = await sock.sendMessage(grupo, mensaje, opciones.envio).catch(() => null);
    await esperarAntesDeEchar();
  }

  if (await echarDeVerdad(sock, grupo, quien, echar)) return true;

  if (enviado?.key) await sock.sendMessage(grupo, { delete: enviado.key }).catch(() => {});
  logger.warn(`Expulsión que no ha salido en ${grupo}: +${num} sigue dentro (${admin === false ? 'no soy admin' : motivo(grupo, quien)})${enviado ? '. He borrado el aviso.' : ''}`);
  return false;
}

// `echar` hace la expulsión. Devuelve si la persona está fuera del grupo.
// `opciones.meta`: la ficha que ya se tenga, por si WhatsApp no da la de
// ahora. `opciones.envio`: lo que va de tercer argumento a sendMessage.
// Sin `mensaje`, echa callado, con el mismo cerrojo.
function avisarYEchar(sock, grupo, quien, mensaje, echar, opciones = {}) {
  const claves = formasDe(quien, opciones.meta).map((f) => `${grupo}|${f}`);
  const ahora = Date.now();
  for (const k of claves) {
    const e = enMarcha.get(k);
    if (e && (!e.hecho || (e.fuera && ahora < e.hasta))) return e.promesa;
  }
  const entrada = { promesa: null, hecho: false, fuera: false, hasta: 0 };
  entrada.promesa = expulsarUnaVez(sock, grupo, quien, mensaje, echar, opciones)
    .catch((e) => { logger.warn(`Expulsión en ${grupo}: ${e?.message || e}`); return false; })
    .then((fuera) => {
      entrada.hecho = true;
      entrada.fuera = fuera;
      entrada.hasta = Date.now() + valeMs;
      return fuera;
    });
  for (const k of claves) {
    if (enMarcha.size >= 2000) enMarcha.delete(enMarcha.keys().next().value);
    enMarcha.set(k, entrada);
  }
  return entrada.promesa;
}

const echarCallado = (sock, grupo, quien, echar, opciones = {}) => avisarYEchar(sock, grupo, quien, null, echar, opciones);

// Solo para pruebas: las esperas (y lo que vale una expulsión hecha), y
// olvidar las expulsiones hechas.
function _espera(ms, reintento, vale) {
  esperaMs = ms ?? ANTES_DE_ECHAR_MS;
  reintentoMs = reintento ?? (ms == null ? REINTENTO_MS : ms);
  valeMs = vale ?? VALE_MS;
}
function _olvidar() { enMarcha.clear(); }

module.exports = {
  pullaExpulsion, avisarYEchar, echarCallado, echarDeVerdad, esperarAntesDeEchar,
  ANTES_DE_ECHAR_MS, MOTIVOS: Object.keys(F), _espera, _olvidar,
};
