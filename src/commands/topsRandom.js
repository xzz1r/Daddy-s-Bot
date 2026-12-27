const { getActiveUsers } = require('../utils/messageCounter');
const { isMainOwner, soloMiembros, getSender } = require('../utils/wa');
const { shuffle, pickFresh } = require('../utils/helpers');
const { cobrar, devolver, textoSinSaldo } = require('../utils/auraCobro');
const { SOLO_GRUPOS } = require('../data/avisos');
const { aviso } = require('../utils/helpers');
const logger = require('../utils/logger');

// Remate del ranking. Sale UNO por top, al final del bloque.
//
// Cuatro reglas para escribirlos:
//   1. Se burlan de LOS {N} A LA VEZ. Nunca de uno solo: si el remate se ceba
//      con el primero, los otros cuatro se quedan sin nada y el top parece un
//      premio individual.
//   2. NO SE ASUME NADA. Un remate no puede afirmar lo que alguien hizo, pensó,
//      sintió o va a hacer: el bot no lo sabe y queda de mentiroso. Nada de
//      "ya tiene la captura hecha" ni "llevan un minuto releyendo esto". La
//      burla está en el TONO, no en inventarse una reacción.
//   3. CORTOS. Una línea. Un párrafo explicando la lista no es un remate, es un
//      comunicado.
//   4. NEUTROS RESPECTO AL TEMA. El tema lo elige quien escribe el comando y
//      puede ser un insulto ("los más feos") o un halago ("los mejores"). Un
//      remate que dé por hecho que salir es malo chirría en la mitad de los
//      tops, así que la burla apunta a estar en la lista, no a lo que la lista
//      dice.
//
// Mínimo de mensajes para entrar en el sorteo. Con un umbral alto el bot
// elegía siempre entre los cuatro habladores de siempre; con 1 entra todo el
// que haya escrito alguna vez y el azar reparte de verdad.
const MIN_MENSAJES = 1;

// Único marcador: {N} = cuántos salen.
const CIERRES = [
  'Los {N} de la vergüenza, servidos en bandeja de mierda.',
  'Ahí tenéis a los {N}. Si alguien se ofende, que levante la mano y se la meta donde quiera.',
  '{N} nombres y ni una puta excusa entre todos.',
  'Enhorabuena, gilipoyas. Sois {N} y os jodéis igual.',
  'He meado al aire y os ha caído a los {N}.',
  'Sois {N} de mierda, repartíos la vergüenza como podáis.',
  '{N} nombres, cero dignidad y ni una hostia de sorpresa.',
  'Que os folle un pez a los {N}. De uno en uno, que el pez es pequeño.',
  'Coño, sois {N} y ninguno se libra del ridículo.',
  'El azar os ha cagado encima a los {N}. De nada.',
  'Entre los {N} no juntáis una persona decente.',
  'Os jodéis los {N}. Por riguroso orden de asco.',
  'Menuda cuadrilla de mierda, los {N} que han salido.',
  'Buen provecho, cabrones. Tocáis a ridículo por cabeza.',
  'Con vosotros {N} montamos un circo y sobran payasos.',
  'Ahí os quedáis, los {N}, con el culo al aire.',
  'He dicho los {N}, y que os den por el culo por orden de lista.',
  'Mañana salen otros {N} y vosotros seguiréis siendo vosotros, que es lo grave.',
  'Ahí quedáis los {N}. Esto también va en el currículum.',
  '{N} menciones de golpe. A alguno os acaba de vibrar el culo.',
  'Os quiero a los {N} en fila y agachados. El orden da igual.',
  'Sois {N} y os ha tocado por sorteo. Ni el sorteo os quería.',
  'Los demás no os riáis tan alto, que estos {N} también se reían.',
  '{N} nombres metidos en el mismo saco, y el saco huele.',
  'El título lo ha puesto alguien que os quiere muy poco a los {N}.',
  'Por esto se os va a recordar a los {N}. Por lo demás, no.',
  'Tanta gente en el grupo y han salido justo estos {N}. Qué puntería.',
  'Reclamad lo que queráis, los {N}. Tengo el culo sin limpiar y hace falta papel.',
  'Os menciono a los {N} para que os enteréis por mí y no por la calle.',
  'Enhorabuena a los {N}: es lo más cerca de un premio que vais a estar en la vida.',
];

function rellenar(plantilla, picked) {
  return plantilla.replace(/\{N\}/g, String(picked.length));
}

// EL TEMA, CON SUS MENCIONES. «!top5 los que se liarían con @Ana» llega como
// «@34600…»: quien pone el nombre es cada teléfono, y solo si la mención viaja con
// el mensaje. Sin ella, la cabecera enseñaba el número a pelo (24 dic).
//
// CON EL DUEÑO, IGUAL (27 dic). Su @ se quitaba del tema, y «los que se liarían
// con @Ana y @él» salía «LOS QUE SE LIARÍAN CON @ANA Y»: era el único al que se
// le borraba el nombre, y se veía. La mención la ha escrito quien pide el top;
// lo que no hace el bot es sacarle en el sorteo.
function temaDe(msg, args) {
  const tema = (args || []).join(' ');
  const citados = [];
  for (const j of msg.message?.extendedTextMessage?.contextInfo?.mentionedJid || []) {
    const arroba = `@${String(j).split('@')[0].split(':')[0]}`;
    if (tema.includes(arroba)) citados.push(j);
  }
  return { tema: tema.replace(/\s+/g, ' ').trim(), citados };
}

async function cmdTopRandom(sock, msg, n, args, groupMeta) {
  const jid = msg.key.remoteJid;

  if (!jid.endsWith('@g.us')) {
    return sock.sendMessage(jid, { text: aviso(SOLO_GRUPOS, jid, 'grupos') }, { quoted: msg });
  }

  const { tema: topic, citados } = temaDe(msg, args);
  // Sin tema no hay sorteo y el bot no da tutoriales: se calla.
  if (!topic) return;

  // Un top menciona a media docena de personas de golpe, asi que cuesta aura.
  // Se cobra antes de sortear y se devuelve si no hay gente suficiente.
  const quienPide = getSender(msg);
  const concepto = `top${n}`;
  const pago = await cobrar(jid, quienPide, concepto, { fromMe: msg.key.fromMe, groupMeta });
  if (!pago.ok) {
    return sock.sendMessage(jid, { text: textoSinSaldo(concepto, pago, jid) }, { quoted: msg });
  }

  // Solo miembros actuales. El contador guarda los mensajes de todo el que haya
  // hablado alguna vez, así que sin este filtro el top seguía nombrando (y
  // mencionando) a gente que se salió o fue expulsada hace meses.
  //
  // El umbral es 1 mensaje, no 10: con 10 el sorteo elegía siempre entre el
  // mismo puñado de habladores del grupo y por eso "salían siempre los mismos".
  // Con 1, entra cualquiera que haya abierto la boca una vez y el azar tiene
  // material de verdad para repartir.
  //
  // El owner principal nunca entra en el sorteo (invisible en toda salida).
  // Este comando resuelve isMainOwner con groupMeta cuando lo hay y, si no,
  // vía config y el caché de JIDs aprendidos.
  const users = soloMiembros(await getActiveUsers(jid, MIN_MENSAJES), groupMeta)
    .filter(u => !isMainOwner(u.jid, false, groupMeta));
  if (users.length < n) {
    await devolver(jid, quienPide, pago, concepto).catch((e) => logger.unaVez('devolver aura (tops)', e));
    return sock.sendMessage(jid, {
      text: `Para esto hacen falta ${n} que hayan abierto la boca, y aquí van ${users.length}.`,
    }, { quoted: msg });
  }

  const picked = shuffle(users).slice(0, n);
  const mentions = [...new Set([...picked.map(u => u.jid), ...citados])];

  // Los numeros se alinean a la derecha para que en un top 10 la columna de
  // arrobas quede recta y no bailando entre el 9 y el 10.
  //
  // El relleno va FUERA de los asteriscos: WhatsApp no aplica la negrita si el
  // asterisco de apertura lleva un espacio detras, asi que `* 1.*` saldria con
  // los asteriscos a la vista en vez de en negrita.
  const ancho = String(picked.length).length;
  const lineas = picked.map((u, i) => {
    const num = String(i + 1);
    return `${' '.repeat(ancho - num.length)}*${num}.*  @${u.jid.split('@')[0]}`;
  });

  const text =
    `*TOP ${n} — ${topic.toUpperCase()}*\n` +
    `\n` +
    lineas.join('\n') +
    `\n\n` +
    `_${rellenar(pickFresh(CIERRES, `${jid}|top`), picked)}_`;

  await sock.sendMessage(jid, { text, mentions }, { quoted: msg });
}

module.exports = { cmdTopRandom, CIERRES };
