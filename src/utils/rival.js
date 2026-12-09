// LA ECONOMÍA DE OTRO BOT, CONTESTADA (dueño, 9 dic: «haz como hace Rockstar
// Games o hacía en sus días: tirarle mierda a otras marcas, en este caso bots.
// Cuando alguien ponga #bal #d all, haz que el bot le tire mierda a ese
// comando del otro bot o usuario y les diga cuál es el comando de economía
// del bot (aura). No te contengas»).
//
// SOLO LOS DOS QUE DIJO: `#bal` y `#d` con «all» o una cantidad. Del otro bot
// no se sabe nada más, y contestar a comandos suyos que no existen sería hacer
// el ridículo delante de quien lo usa.
//
// LA RESPUESTA: la mención, una pulla (rivalPhrases.js) y debajo cómo se hace
// eso aquí. Al tier dueño no se le insulta: le sale la pulla al otro bot.
//
// SIN INUNDAR EL GRUPO. Una vez por persona cada diez minutos y una por grupo
// cada treinta segundos: si cinco personas miran su saldo seguidas, el bot no
// contesta cinco veces. Al tier dueño no le frena nada, que es quien lo prueba.
// Lo que no se contesta no se apunta: la espera solo corre tras contestar.

const { pickFresh } = require('./helpers');
const { canonicalJid } = require('./wa');
const { CAJA } = require('./economia');
const config = require('../config');
const F = require('../data/rivalPhrases');

const ESPERA_PERSONA_MS = 10 * 60 * 1000;
const ESPERA_GRUPO_MS = 30 * 1000;
const TOPE_MEMORIA = 2000;

// La primera palabra manda: «hola #bal» es hablar de ese bot, no usarlo.
// `#bal` admite lo que venga detrás (una mención, para mirar el de otro).
// `#d` pide «all» o una cifra: un «#d» suelto es cualquier cosa.
const RX_BAL = /^#bal(?:\s|$)/i;
const RX_DEPOSITO = /^#d\s+(?:all|\d[\d.,]*[kKmM]?)(?:\s|$)/i;

function cualEs(texto) {
  const t = String(texto || '').trim();
  if (RX_BAL.test(t)) return 'bal';
  if (RX_DEPOSITO.test(t)) return 'deposito';
  return null;
}
const esComandoRival = (texto) => cualEs(texto) !== null;

const ultimaPersona = new Map();
const ultimoGrupo = new Map();
function apuntar(mapa, clave) {
  if (mapa.size >= TOPE_MEMORIA) mapa.delete(mapa.keys().next().value);
  mapa.set(clave, Date.now());
}

// Lo de aquí, con el prefijo de aquí y la comisión que cobra la caja hoy.
function comoSeHaceAqui(cual) {
  const p = config.prefix;
  if (cual === 'bal') {
    return `Aquí la economía es el aura: *${p}aura* para tirar, *${p}saldo* para ver lo que tienes y *${p}top* para ver quién manda.`;
  }
  const pct = Math.round(CAJA.comisionGuardar * 100);
  return `Aquí se guarda con *${p}lock todo* y se mira con *${p}banco*. Cuesta un ${pct} % que va al bote: lo que vale algo se paga.`;
}

// Devuelve el texto que mandaría, o null si no toca (esperas). `esDueño`
// cambia el pool y se salta las esperas.
function respuesta(texto, { jid, sender, esDueño = false } = {}) {
  const cual = cualEs(texto);
  if (!cual || !jid || !sender) return null;
  const ahora = Date.now();
  const clavePersona = `${jid}|${canonicalJid(sender) || sender}`;
  if (!esDueño) {
    if (ahora - (ultimoGrupo.get(jid) || 0) < ESPERA_GRUPO_MS) return null;
    if (ahora - (ultimaPersona.get(clavePersona) || 0) < ESPERA_PERSONA_MS) return null;
  }
  const bot = cual === 'bal' ? F.BAL_BOT : F.DEPOSITO_BOT;
  const tu = cual === 'bal' ? F.BAL_TU : F.DEPOSITO_TU;
  const pool = esDueño ? bot : [...bot, ...tu];
  const frase = pickFresh(pool, `${jid}|rival|${cual}${esDueño ? '|dueño' : ''}`);
  if (!esDueño) {
    apuntar(ultimoGrupo, jid);
    apuntar(ultimaPersona, clavePersona);
  }
  return `@${String(sender).split('@')[0]} ${frase}\n\n${comoSeHaceAqui(cual)}`;
}

// La manda. Devuelve true si contestó.
async function contestar(sock, msg, texto, opciones) {
  const text = respuesta(texto, opciones);
  if (!text) return false;
  await sock.sendMessage(opciones.jid, { text, mentions: [opciones.sender] }, { quoted: msg });
  return true;
}

module.exports = {
  esComandoRival, contestar, respuesta,
  ESPERA_PERSONA_MS, ESPERA_GRUPO_MS,
  _reset: () => { ultimaPersona.clear(); ultimoGrupo.clear(); },
};
