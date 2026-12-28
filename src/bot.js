const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  makeCacheableSignalKeyStore,
  getBinaryNodeChild,
  getHistoryMsg,
  downloadAndProcessHistorySyncNotification,
  Browsers,
} = require('@whiskeysockets/baileys');
const pino = require('pino');
const path = require('path');
const fs = require('fs-extra');
const qrcode = require('qrcode-terminal');
// config NO estaba importado aqui, y bot.js lo necesita para saber si el visto
// esta encendido. Sin esta linea, `config.autoRead` reventaba con un
// ReferenceError JUSTO al conectar — el peor momento posible y el unico en que
// se ejecuta, asi que no se veia hasta tener el bot delante.
const config = require('./config');
// Arma el freno de salidas a redes internas. Se carga aqui, en el arranque del
// bot, ademas de en cada modulo que sale a internet: asi ninguna ruta queda sin
// el. Ver src/utils/redSegura.js.
require('./utils/redSegura');
// Antes de abrir el socket: Baileys aprende el campo de los stickers con sonido
// (utils/stickerSonido.js), o los tira al descifrar.
require('./utils/stickerSonido').instalar();

// ─── LO QUE ESCRIBE EL BOT NO LO LEE NADIE MAS ──────────────────────────────
//
// En `data/auth` viven las credenciales de la sesion de WhatsApp. Con ellas,
// cualquiera entra en la cuenta del bot: lee todos los grupos, escribe en su
// nombre y echa a quien quiera. Y estaban naciendo con 644 —cualquier usuario
// de la maquina las lee— porque nadie habia tocado la umask y la de por defecto
// es 022.
//
// Se pone 077 aqui arriba, antes de que se cree nada: lo que el bot escriba a
// partir de ahora —credenciales, data/*.json, temporales— nace 600, y las
// carpetas 700. Lo de antes se corrige a mano mas abajo, que la umask solo vale
// para lo que se crea.
//
// No rompe nada: el bot corre con un solo usuario y nadie mas necesita leer
// esos ficheros.
process.umask(0o077);

// Temporizador del refresco de presencia. Vive aqui, junto a los imports, y no
// al lado de donde se usa: se declara con `let` y se lee desde una funcion que
// corre mucho despues, asi que ponerlo por debajo de su uso funciona por los
// pelos y se lee fatal. Fuera de la funcion para que una reconexion no deje dos
// temporizadores corriendo a la vez.
let refrescoPresencia = null;

// EL LATIDO DE PRESENCIA TIRO EL BOT, Y ESTO SE VIO EN PRODUCCION.
//
// Era esto, en linea, dentro del setInterval:
//
//     sock.sendPresenceUpdate('available').catch(() => {});
//
// `sock` es la variable del MODULO, y hay tres sitios que la ponen a null al
// desmontar (scheduleReconnect, el reenganche de connectToWhatsApp y el cierre
// por logout). Ninguno paraba este intervalo. Asi que:
//
//     conecta  -> intervalo creado
//     se cae   -> sock = null, el intervalo sigue vivo
//     +10 min  -> dispara -> sock.sendPresenceUpdate sobre null
//
// Y el `.catch(() => {})` NO salvaba nada: el TypeError es sincrono y pasa
// ANTES de que exista promesa a la que encadenar nada. Sale por el manejador de
// excepciones no capturadas, que guarda lo que puede y mata el proceso:
//
//     TypeError: Cannot read properties of null (reading 'sendPresenceUpdate')
//         at Timeout._onTimeout (src/bot.js:1038)
//     [ERROR] El estado en memoria ya no es de fiar: guardo lo que se pueda y salgo
//
// Un bot caido cada vez que la red falla mas de diez minutos. Es el mismo fallo
// que ya estaba escrito arriba para requestPairingCode —«scheduleReconnect la
// pone a null al desmontar»— y se arregla igual: se mira el socket ANTES de
// tocarlo, y ademas se para el latido al desmontar para que no quede colgando.
function latidoPresencia() {
  const miSock = sock;
  if (!miSock || typeof miSock.sendPresenceUpdate !== 'function') {
    // Sin socket no hay a quien anunciarse. El que reconecte pondra otro.
    pararLatidoPresencia();
    return;
  }
  // try/catch ademas del catch de la promesa: dentro de un temporizador, lo que
  // se lanza sincrono no lo recoge nadie y tira el proceso.
  try {
    Promise.resolve(miSock.sendPresenceUpdate('available')).catch(() => {});
  } catch { /* el socket se murio entre la comprobacion y la llamada */ }
}

function pararLatidoPresencia() {
  if (refrescoPresencia) { clearInterval(refrescoPresencia); refrescoPresencia = null; }
}

// *!visto* SE APLICA AL MOMENTO (16 nov). Antes la respuesta decia «para
// aparecer en linea hace falta reconectar: pm2 restart bot», o sea una orden de
// terminal por WhatsApp. No hace falta reconectar: la presencia se manda cuando
// se quiera, y el latido se enciende o se para aqui mismo. Lo que se negocia al
// conectar (markOnlineOnConnect) ya lee el interruptor nuevo en la proxima.
async function aplicarVisto(encendido) {
  const miSock = sock;
  if (!miSock || typeof miSock.sendPresenceUpdate !== 'function') return;
  pararLatidoPresencia();
  if (encendido) {
    refrescoPresencia = setInterval(latidoPresencia, 10 * 60 * 1000);
    refrescoPresencia.unref?.();
  }
  await withTimeout(Promise.resolve(miSock.sendPresenceUpdate(encendido ? 'available' : 'unavailable')), TOPE_RED)
    .catch((e) => logger.warn(`!visto: no se pudo cambiar la presencia (${e.message}); se aplica al reconectar`));
}

// ─── EL LATIDO PARA EL GUARDIAN ─────────────────────────────────────────────
//
// El guardian hace de anti-admin cuando el bot no esta (ver src/guardian.js).
// Para saberlo sin adivinar, el bot deja escrito aqui si esta en linea: al
// conectar y cada 30 s mientras la conexion siga abierta, y «desconectado» en
// cuanto se cae, lo cierran desde el telefono o se apaga. Si el proceso muere
// de golpe (pm2 lo mata, se queda sin memoria), el pid que va en el fichero ya
// no existe y el guardian lo da por caido al momento; y si el proceso sigue
// pero colgado, el fichero deja de refrescarse y a los 90 s tambien.
//
// Con esto el guardian no espera ni vuelve a mirar el grupo cuando el bot esta
// bien, y cuando no lo esta actua al instante en vez de esperar su turno.
let RUTA_LATIDO = path.join(__dirname, '../data/botLatido.json');
const CADA_LATIDO = 30 * 1000;
let latidoGuardian = null;

function escribirLatido(conectado, motivo = null) {
  try {
    const tmp = `${RUTA_LATIDO}.tmp`;
    require('fs').writeFileSync(tmp, JSON.stringify({ conectado, ts: Date.now(), pid: process.pid, ...(motivo ? { motivo } : {}) }));
    require('fs').renameSync(tmp, RUTA_LATIDO);
  } catch { /* sin disco no hay latido: el guardian lo dara por caido, que es lo seguro */ }
}

function arrancarLatidoGuardian() {
  if (latidoGuardian) clearInterval(latidoGuardian);
  escribirLatido(true);
  latidoGuardian = setInterval(() => {
    // Solo late si la conexion sigue abierta de verdad: un socket colgado sin
    // 'close' no puede pasar por vivo.
    if (sock && sock.ws?.isOpen !== false) escribirLatido(true);
  }, CADA_LATIDO);
  latidoGuardian.unref?.();
}

function pararLatidoGuardian(motivo) {
  if (latidoGuardian) { clearInterval(latidoGuardian); latidoGuardian = null; }
  escribirLatido(false, motivo);
}

// Los avisos de sistema que significan "alguien ha pedido entrar". El 144 es el
// caso normal (por enlace) y el 172 cuando un no-admin añade a alguien; los dos
// abren una solicitud que hay que aprobar.
const STUB_SOLICITUD = new Set([144, 172]);
const STUB_MODO_APROBACION = 145;

// Barridos de autoaccept pendientes, por grupo. Junta las rafagas: si llegan
// cinco solicitudes seguidas se hace UN barrido, no cinco.
const autoAcceptPendiente = new Map();
const { handleMessage, invalidateGroupMeta, getGroupMeta, metaFrescaParaBaileys, peekGroupMeta, sembrarGrupos, reabrirPendientes, castigarHistoriaCruda, borrarSpamReciente } = require('./handlers/messageHandler');
const { initState, isAdminNotifyEnabled, isAntiAdminEnabled, isAntiBusinessEnabled, isAntiFakeEnabled, isAutoAceptarEnabled, isBotEnabled, flushState, vistoActivo, cuandoCambieVisto } = require('./utils/state');
const { isOwner, sameUser, isBotAdmin, canonicalJid, rememberMapping, flushOwnerJids, flushLidMap, anotarRestriccionContacto, resolverLid, conocerLid, faltaConocer, esGuardian, bareJid, aprenderLidsDeDueños } = require('./utils/wa');
const { anotarDeuda, cobrarDeuda, flushDeuda } = require('./utils/adminDeuda');
const { pullaExpulsion, avisarYEchar } = require('./utils/pullaExpulsion');
// anotarAlta apunta el motivo de cada alta; motivoDelAlta lo consulta cuando hay
// que decidir si un alta fue a dedo (la unica que se sanciona).
const { anotarAlta, motivoDelAlta, ALTA_ADD } = require('./utils/joinReason');
const { notarSolicitud, olvidarSolicitud, estabaPendiente, sondear, aceptarPendientes, solicitudNueva, lecturaFallida, ESPERA_PROHIBIDO_AUTO, reactivarSondeo, frenoNuevo, estaFrenado, flushJoinRequests, sondeoReciente, colaConocida } = require('./utils/joinRequests');
const { flushCounts } = require('./utils/messageCounter');
const { flushNames, recordName, cuantosNombres } = require('./utils/nombreStore');
const { flushPickHistory } = require('./utils/helpers');
const { flushAura } = require('./utils/auraStore');
const { flushCasino } = require('./utils/casinoStore');
const { flushRacha } = require('./utils/rachaStore');
const { flushRencor } = require('./utils/rencorStore');
const { flushNicks, recordFacts } = require('./utils/nickStore');
const { flushCache } = require('./utils/musicCache');
const { flush: flushPfpHashes } = require('./utils/pfpStore');
const { flush: flushPfpCache } = require('./utils/pfpCache');
const { sweepAllGroups, maybeIndex } = require('./utils/pfpIndexer');
const { flushBanlist, banAccount, isBanned } = require('./utils/banlist');
const { flushLinkPerms } = require('./utils/linkPerms');
const { flushMutes } = require('./commands/group');
const { flushRobo } = require('./utils/roboStore');
const { cuadrarPausa } = require('./utils/pausaAura');
const consumo = require('./utils/consumo');
const { flushObjetivoDia } = require('./utils/objetivoDia');
const { guardOnJoin, allForms, vetadosAlEntrar } = require('./commands/fk');
const { businessEvidence } = require('./utils/businessCheck');
const { revisarEnLote } = require('./utils/empresaLote');
const { PERFIL_NORMAL_VALE_MS } = require('./utils/antilink');
const { aplicarParticipantes, aplicarAUno, formasDe } = require('./utils/participantes');
const { decidirPurga } = require('./utils/purgaAdmin');
const { getMemberFacts } = require('./utils/nickStore');
const { ensureTemp, barrerHuerfanos, withTimeout, atomicWriteJson, pickFresh } = require('./utils/helpers');
const { PURGA_ADMIN } = require('./data/avisos');

// Tope comun para las consultas de red que no lo tenian. Un socket colgado no
// LANZA: se queda, y el try/catch de al lado no atrapa nada porque no hay error
// que atrapar. Es el mismo numero que ya usaba la consulta de metadata.
const TOPE_RED = 8000;
cuandoCambieVisto(aplicarVisto);
const { VF_STATIC } = require('./utils/sticker');
const { recordar: recordarMensaje, recuperar: recuperarMensaje } = require('./utils/mensajesRecientes');
const { recordar: recordarHistorial, ingestarEvento: ingestarHistorial, flush: flushHistorial } = require('./utils/historialGrupo');
// Lo que cada uno sube a los grupos, para el !k a distancia (23 nov).
const registroMedios = require('./utils/registroMedios');
const logger = require('./utils/logger');
const { versionWA } = require('./utils/versionWA');
const { explicarRechazo } = require('./utils/rechazoWA');
const { ponerRitmo, estadoCola } = require('./utils/ritmo');
const { ponerMenciones } = require('./utils/mencionDelGrupo');
const bitacoraEstados = require('./utils/bitacoraEstados');
const cabeceras = require('./utils/cabeceras');
const recepcionWA = require('./utils/recepcionWA');
const rescateClaves = require('./utils/rescateClaves');
const clavesUnUso = require('./utils/clavesUnUso');
const verUnaVez = require('./utils/verUnaVez');
let pararClavesUnUso = null;
const dispositivoAndroid = () => String(process.env.WA_DISPOSITIVO || '').trim().toLowerCase() === 'android';

const AUTH_DIR = path.join(__dirname, '../data/auth');

// Deja una carpeta y todo lo que cuelga de ella en 700/600. Sin ruido si algo
// falla: no poder cerrar un permiso no es motivo para no arrancar el bot.
async function cerrarPermisos(dir) {
  try {
    await fs.chmod(dir, 0o700);
    for (const f of await fs.readdir(dir)) {
      const ruta = path.join(dir, f);
      const st = await fs.stat(ruta);
      if (st.isDirectory()) await cerrarPermisos(ruta);
      else await fs.chmod(ruta, 0o600);
    }
  } catch {}
}

// Marca de "me he parado y no voy a reintentar solo".
//
// Cuando el bot se rinde tras varios logout seguidos NO hace exit: se queda
// quieto a propósito (ver ciclosLogout). El problema es que eso es INVISIBLE
// desde fuera — pm2 sigue enseñando el proceso como "online", el bot no puede
// avisar por WhatsApp porque justo lo que ha perdido es la sesión, y el motivo
// queda enterrado en una línea del log de hace horas. Desde el grupo se ve como
// "el bot se apagó de la nada".
//
// Este fichero lo deja por escrito para que `npm run estado` lo cante en rojo.
// Se borra solo en cuanto la conexión vuelve a abrirse.
const PARADO_FILE = path.join(__dirname, '../data/parado.json');

function anotarParada(motivo, detalle) {
  try {
    fs.outputJsonSync(PARADO_FILE, { motivo, detalle, desde: new Date().toISOString() }, { spaces: 2 });
  } catch { /* si no se puede escribir, el log sigue siendo la fuente */ }
}

function limpiarParada() {
  try { fs.removeSync(PARADO_FILE); } catch {}
}

let sock = null;
// Parada deliberada: ninguna reconexion mas hasta que alguien reinicie a mano.
let detenido = false;

// PARAR ES SALIR, CON 78 (25 oct). «Dejo de reintentar» dejaba el proceso sin
// socket ni nada que hacer: Node se quedaba sin trabajo, salía con 0 y pm2 lo
// levantaba a los cinco segundos. Cada vuelta abría otra conexión con la
// sesión que WhatsApp acababa de rechazar: un 403 cada doce segundos durante
// horas, 1.579 reinicios en 42 h, con la cuenta ya en revisión. Ahora guarda lo
// pendiente y sale con 78, que ecosystem.config.js tiene en stop_exit_codes:
// pm2 lo deja PARADO hasta que alguien lo arranque a mano. Igual que el
// guardián.
const SALIDA_PARADA = 78;
function pararElProceso() {
  setImmediate(() => { gracefulShutdown(SALIDA_PARADA); });
}
let reconnectAttempts = 0;
let consecutive401 = 0;
let botIds = null; // Set<string> of bot's bare IDs (phone + LID), populated on open
const MAX_RECONNECTS = 10;          // a partir de aqui se avisa, pero NO se deja de intentar
const ESPERA_RECONEXION_MAX = 5 * 60 * 1000;
// Cuanto tiene que aguantar una conexion para considerarla buena. Por debajo de
// esto es "flapping": abre y se cae, y reiniciar los contadores ahi es lo que
// convierte la reconexion en un bucle cerrado.
const ESTABLE_MS = 60 * 1000;
let timerEstable = null;
const MAX_401 = 3;

// Ciclos de "sesion cerrada de verdad" (3 fallos de 401 -> se borran las
// credenciales -> QR nuevo). Sin un techo aqui, un numero restringido por
// WhatsApp (login/QR bloqueado, no solo la sesion) entraba en un bucle sin
// fin: cada QR sin escanear caduca, el socket se cae, y el bot generaba OTRO
// QR dos segundos despues, solo, para siempre. Eso es exactamente el patron
// de actividad automatica que agrava una restriccion.
//
// Al superar el limite, el bot deja de reintentar por su cuenta y se queda
// quieto (sin exit): si el supervisor de procesos reinicia solo tras un exit,
// reiniciar el proceso entero solo resetearia estos contadores y volveria a
// entrar en el mismo bucle. Quieto es la unica forma de parar de verdad hasta
// que una persona compruebe la cuenta y arranque el bot a mano.
let ciclosLogout = 0;

// QR EMITIDOS QUE NADIE HA ESCANEADO.
//
// Este contador existe por un agujero real, medido en produccion: el freno de
// "no encadenar QR" solo contaba ciclos de LOGOUT, y despues de borrar la
// sesion ya no llegan mas 401 —no hay credenciales que rechazar—, asi que
// ciclosLogout se quedaba congelado y no frenaba nada.
//
// Lo que pasaba de verdad: 401 x3 -> se borra data/auth -> se reconecta sin
// credenciales -> Baileys saca QR -> nadie lo escanea -> la conexion cierra con
// un codigo que NO es 401 -> cae en la rama de "reintentar siempre" -> otro QR.
// Para siempre, cada cinco minutos, contra un numero que WhatsApp acaba de
// rechazar. Justo la actividad que el comentario de abajo dice que hay que
// evitar, ocurriendo por la puerta de al lado.
//
// Baileys saca unos cinco QR por conexion antes de rendirse, asi que doce son
// un par de rondas: suficiente para que a alguien le de tiempo a escanear si
// esta delante, y poco para que no se convierta en un martilleo.
const MAX_QR_SIN_ESCANEAR = 12;
let qrSinEscanear = 0;
// Se esta vinculando por codigo: entonces el QR no se dibuja. Salian los dos a
// la vez, empujando el codigo fuera de la pantalla justo cuando hay que leerlo.
let pidiendoCodigo = false;

// Y lo mismo para el codigo de vinculacion, que se colaba por la puerta de al
// lado: el tope de arriba solo cuenta eventos `qr`, y un codigo no es un
// evento `qr`. Cada reconexion volvia a entrar en connectToWhatsApp y pedia un
// codigo NUEVO, asi que un 401 en bucle encadenaba peticiones de vinculacion
// exactamente igual que encadenar QR. Se vio en el log: dos codigos distintos
// en diez segundos.
const MAX_CODIGOS = 3;
let codigosPedidos = 0;

// ─── HAY UN CODIGO VIVO AHI FUERA ──────────────────────────────────────────
//
// Esto existe porque la limpieza de «credenciales a medias» de mas abajo estaba
// MATANDO el emparejamiento mientras se escribia.
//
// `requestPairingCode` escribe `creds.me` y la clave efimera del emparejamiento
// ANTES de devolver el codigo, y eso deja unas credenciales con `me` y sin
// `account` — que es exactamente la firma de «vinculacion sin terminar» que la
// limpieza busca para borrar. Correcto al ARRANCAR (un muñon de un intento
// anterior solo da 401), y desastroso EN VUELO: basta con que el socket se
// cierre una vez —Baileys agota sus refs de QR y cierra— para que la
// reconexion entre en connectToWhatsApp, borre data/auth y se lleve por delante
// la clave a la que estaba atado el codigo que la persona tiene en la pantalla.
// Desde fuera: «escribo el codigo y no funciona».
//
// Y encima se pedia otro distinto acto seguido, asi que en pantalla quedaban
// dos codigos y el bueno era el ultimo.
//
// La distincion que faltaba es de QUIEN es el muñon: uno de otro arranque se
// borra, y el que acaba de escribir ESTE proceso se respeta. Un proceso nuevo
// nace con esto en false, asi que la limpieza de arranque sigue igual.
let codigoEnVuelo = false;
const MAX_CICLOS_LOGOUT = 2;

// Cada cuánto se relee la lista de solicitudes pendientes de cada grupo. Es una
// consulta por grupo y el bot está en pocos, así que sale barato. Tiene que ser
// bastante más corto que SONDEO_VALIDO_MS para que la lista nunca caduque.
// Seis minutos: la mitad de consultas que con tres, y sigue muy por debajo de
// SONDEO_VALIDO_MS. Las solicitudes nuevas llegan ademas por evento.
const INTERVALO_SOLICITUDES = 6 * 60 * 1000;
let timerSolicitudes = null;
let timerCola = null;

// groupFetchAllParticipating se trae la metadata de TODOS los grupos de una
// vez. Es la consulta más cara que hace el bot y pedirla cada tres minutos es
// lo que provocaba el `rate-overlimit` que salía en el log una vez sí y otra
// no. La lista de grupos casi nunca cambia, así que se relee de tarde en tarde
// y entre medias se reutiliza la que ya se tenía.
const TTL_LISTA_GRUPOS = 30 * 60 * 1000;
const ESPERA_LISTA_MAX = 60 * 60 * 1000;
let gruposConocidos = [];
let gruposMeta = null;      // el mapa entero de la ultima consulta
let gruposTs = 0;
let gruposEsperaHasta = 0;
let gruposFallos = 0;
let gruposEnVuelo = null;   // consulta en curso, para no lanzar dos a la vez

// SE GUARDA EL MAPA ENTERO, NO SOLO LAS CLAVES. Habia dos sitios pidiendo esta
// misma consulta —aqui y pfpIndexer.sweepAllGroups()— y los dos disparaban al
// conectar, con segundos de diferencia. Es la llamada mas cara que hace el bot
// y ya habia provocado `rate-overlimit` ella sola; pedirla dos veces seguidas
// era pedirlo a gritos. Ahora sale una y el barrido de fotos reutiliza el
// resultado.
async function mapaDeGrupos() {
  const ahora = Date.now();
  if (gruposMeta && ahora - gruposTs < TTL_LISTA_GRUPOS) return gruposMeta;
  if (ahora < gruposEsperaHasta) return gruposMeta;
  // Dos llamadas simultaneas comparten la misma consulta en vuelo.
  if (gruposEnVuelo) return gruposEnVuelo;
  gruposEnVuelo = listaDeGrupos().then(() => gruposMeta).finally(() => { gruposEnVuelo = null; });
  return gruposEnVuelo;
}

async function listaDeGrupos() {
  const ahora = Date.now();
  if (gruposConocidos.length && ahora - gruposTs < TTL_LISTA_GRUPOS) return gruposConocidos;
  // Tras un rate-overlimit se espera de verdad: insistir es lo que lo mantiene.
  if (ahora < gruposEsperaHasta) return gruposConocidos;

  try {
    gruposMeta = await withTimeout(sock.groupFetchAllParticipating(), TOPE_RED);
    gruposConocidos = Object.keys(gruposMeta || {});
    // Y SE LE DA AL DISPATCHER, que si no vuelve a pedir grupo por grupo lo
    // que acaba de llegar de todos juntos. Es la consulta mas cara del proceso
    // y estaba pagandose dos veces: aqui al arrancar, y otra vez en el primer
    // comando que escribiera alguien. Ver `sembrarGrupos`.
    const sembrados = sembrarGrupos(gruposMeta);
    if (sembrados) logger.info(`grupos: ${sembrados} metadata(s) servidas a la caché sin pedirlas otra vez`);
    gruposTs = ahora;
    gruposFallos = 0;
    gruposEsperaHasta = 0;
  } catch (e) {
    gruposFallos++;
    const espera = Math.min(INTERVALO_SOLICITUDES * 2 ** gruposFallos, ESPERA_LISTA_MAX);
    gruposEsperaHasta = ahora + espera;
    // Una sola línea por bloqueo, no una por intento, y por info: no poder
    // listar los grupos en un ciclo no rompe nada, se reintenta solo.
    logger.info(
      `solicitudes: no pude listar grupos (${e.message}). ` +
      `Reintento en ${Math.round(espera / 60000)} min` +
      (gruposConocidos.length ? `; sigo con los ${gruposConocidos.length} que ya conocía.` : '.')
    );
  }
  return gruposConocidos;
}

// Relee las solicitudes pendientes de todos los grupos del bot. Los grupos que
// no dejan leerlas se apartan solos (joinRequests aplica su propio freno), así
// que esto no insiste contra una puerta cerrada.
//
// SIN RÁFAGA Y DE UNO EN UNO (5 nov). Medido con 20 grupos que piden
// aprobación: las 20 consultas salían en el mismo segundo, cada seis minutos,
// que es justo la firma de programa que utils/ritmo.js quita en todo lo demás.
// No va por el ritmo del socket porque ahí haría esperar al comando que mira
// las solicitudes a mano detrás del repaso entero; la pausa va aquí, solo
// entre grupos a los que de verdad se ha preguntado. Y si una reconexión lanza
// otro repaso mientras sigue este, se espera al que va.
const PAUSA_SONDEO = { ms: 1000, azar: 2000 };
let sondeoEnCurso = null;
function sondearSolicitudes() {
  if (!sock) return Promise.resolve();
  if (sondeoEnCurso) return sondeoEnCurso;
  sondeoEnCurso = repasarGrupos().finally(() => { sondeoEnCurso = null; });
  return sondeoEnCurso;
}
async function repasarGrupos() {
  let preguntados = 0;
  const grupos = await listaDeGrupos();
  escribirPanel(grupos);
  for (const g of grupos) {
    // De paso, el admin de los dueños (ver reponerAdminDueños). Va antes del
    // sondeo porque no depende de que el grupo tenga solicitudes.
    await reponerAdminDueños(g).catch((e) => logger.unaVez('reponer admin a los dueños', e));
    // Y la lista negra, por lo mismo (ver echarVetadosDentro).
    await echarVetadosDentro(g).catch((e) => logger.unaVez('lista negra: repaso de grupos', e));
    if (!estaFrenado(g)) {
      if (preguntados++ && PAUSA_SONDEO.ms + PAUSA_SONDEO.azar > 0) {
        await new Promise((r) => setTimeout(r, PAUSA_SONDEO.ms + Math.floor(Math.random() * PAUSA_SONDEO.azar)));
      }
      if (!sock) return;
    }
    const auto = isAutoAceptarEnabled(g);
    const frenadoAntes = estaFrenado(g);
    const n = await sondear(sock, g, auto ? { prohibidoMs: ESPERA_PROHIBIDO_AUTO } : {});
    if (n) logger.info(`solicitudes pendientes en ${g}: ${n}`);
    if (n === null) {
      // Con el autoaccept encendido y la lista sin leer no entra nadie: se
      // apunta para `npm run estado` (26 dic). Antes solo salía en el log.
      const freno = !frenadoAntes && auto ? frenoNuevo(g, true) : null;
      if (freno) await lecturaFallida(g, freno.motivo);
      await explicarFreno(g);
      continue;
    }

    // AUTOACEPTAR, si el grupo lo tiene encendido. Va aqui y no en su propio
    // temporizador porque el sondeo ya sabe cuando hay cola y cuando el grupo
    // esta frenado: montar un segundo ciclo seria preguntar dos veces lo mismo.
    if (!n || !auto) continue;
    const r = await aceptarPendientes(sock, g)
      .catch((e) => { logger.warn(`autoaceptar en ${g}: ${e.message}`); return null; });
    if (r?.aprobados) logger.info(`autoaceptar en ${g}: ${r.aprobados} solicitud(es) aprobada(s)`);
    if (r?.rechazados) logger.warn(`autoaceptar en ${g}: ${r.rechazados} rechazada(s) por lista negra`);
  }
}

// EL PANEL DE PROTECCIONES (9 nov). El dueño: «verifica qué comando de
// seguridad está flaqueando». Muchas veces no es el código: es que el bot no
// es admin en un grupo (y sin admin no borra, no echa ni veta nada) o que una
// protección está apagada allí. El anti-empresa, por ejemplo, viene APAGADO en
// cada grupo nuevo. En cada repaso se escribe data/panelGrupos.json con lo
// que hay en cada grupo, y `npm run estado` señala lo que falla. Solo lo que
// el bot ya sabe (la ficha en caché y sus interruptores): no pregunta nada.
function escribirPanel(grupos) {
  try {
    const st = require('./utils/state');
    const filas = [];
    for (const g of grupos || []) {
      const meta = peekGroupMeta(g);
      filas.push({
        id: String(g).split('@')[0].slice(-6),
        nombre: String(meta?.subject || '').slice(0, 40),
        miembros: Array.isArray(meta?.participants) ? meta.participants.length : null,
        admin: meta ? isBotAdmin(sock, meta) : null,
        bot: st.isBotEnabled(g),
        antilink: st.isAntiLinkEnabled(g),
        antiempresa: st.isAntiBusinessEnabled(g),
        antiadmin: st.isAntiAdminEnabled(g),
        antifake: st.isAntiFakeEnabled(g),
        autoaceptar: st.isAutoAceptarEnabled(g),
      });
    }
    fs.writeFileSync(path.join(__dirname, '../data/panelGrupos.json'), JSON.stringify({ ts: Date.now(), grupos: filas }));
  } catch (e) { logger.unaVez('panel de protecciones', e); }
}

// EL ADMIN DE LOS DUEÑOS, REPUESTO SOLO. Lo pidio el dueño: si un número suyo
// entra a un grupo sin admin, o se lo quitan mientras el bot estaba
// desconectado y el evento de la degradacion no llego, nadie se lo devolvia
// hasta que alguien se diera cuenta. Ahora, en cada vuelta del sondeo (cada
// INTERVALO_SOLICITUDES) y al conectar, se mira cada grupo donde el bot es
// admin y se asciende al tier dueño que este dentro sin el.
//
// Usa la metadata en cache: no añade ninguna consulta a WhatsApp salvo el
// propio ascenso, que pasa por el ritmo de groupParticipantsUpdate.
// Si WhatsApp lo rechaza, ese grupo no se reintenta en una hora: insistir cada
// seis minutos contra un no es justo el tipo de patron que no queremos dar.
const reponerFalloHasta = new Map();

// LA FICHA DEL GRUPO PARA LOS REPASOS, LA QUE YA HAY (5 nov). Medido con 20
// grupos: el repaso de cada seis minutos releía la ficha de los veinte en
// cuanto pasaba de diez minutos, 80 consultas por hora sin que nadie hiciera
// nada, y todas por la misma fila que la ficha de un comando o de un envío.
// La ficha en caché no se queda vieja sin más: cada entrada, salida o cambio
// de admin la tira (invalidateGroupMeta), la lista entera se relee cada media
// hora y al reconectar. Así que el repaso usa la que haya y solo pregunta por
// los grupos que no tienen ninguna. Lo que necesita estar fresco (el aviso
// al dueño sin admin, un envío, un comando) sigue releyendo.
async function metaDelRepaso(grupo) {
  return peekGroupMeta(grupo) || getGroupMeta(sock, grupo).catch(() => null);
}

// Los del tier dueño que están en el grupo sin admin, por su id.
function dueñosSinAdmin(meta) {
  return (meta?.participants || []).filter((p) => {
    if (!p || p.admin === 'admin' || p.admin === 'superadmin') return false;
    return [p.id, p.lid, p.phoneNumber].filter(Boolean).some((f) => isOwner(f, false, meta));
  }).map((p) => p.id);
}
// LOS DEL TIER DUEÑO QUE TRAE UN EVENTO DE DEGRADACION, por su id del evento.
// Se mira cada forma que trae (id, lid, teléfono) y, si la hay, la ficha del
// grupo para cruzar el @lid con su número.
function dueñosDelEvento(participants, meta, esBot) {
  return (participants || [])
    .map((p) => (typeof p === 'string' ? { id: p } : p))
    .filter((o) => o?.id && !esBot(o.id))
    .filter((o) => [o.id, o.lid, o.phoneNumber].filter(Boolean).some((f) => isOwner(f, false, meta)))
    .map((o) => o.id);
}

// AL TIER DUEÑO SE LE DEVUELVE EL ADMIN AL MOMENTO (9 nov). A uno de sus números
// se le devolvía al instante, a otro tardaba un poco y a otro, varios minutos. El
// dueño: «todo debe ser instantáneo». Tres cosas lo retrasaban:
//   · si quien lo quitaba era otro número del tier dueño (o el evento llegaba
//     sin autor), el evento no hacía nada y esperaba al repaso, que pasa cada
//     INTERVALO_SOLICITUDES (6 min): de ahí los minutos;
//   · antes de devolverlo se releía la ficha del grupo, y eso es una consulta
//     con su propio turno;
//   · la devolución esperaba su hueco detrás de cualquier expulsión en curso.
// Ahora sale lo primero, con la ficha que ya hubiera, quienquiera que lo haya
// quitado y sin hacer cola (URGENTE). El castigo y el aviso, si tocan, siguen
// después como siempre; y si con lo que había no se pudo reconocer a nadie,
// se reconoce con la ficha recién leída y se devuelve entonces.
async function reponerDueñosYa(grupo, ids, meta) {
  if (!sock || !ids.length) return { pedidos: [], ok: [] };
  // Con ficha y sin ser admin, ni se intenta: WhatsApp lo rechazaría seguro.
  if (meta?.participants && !isBotAdmin(sock, meta)) return { pedidos: ids, ok: [], sinAdmin: true };
  const r = await aplicarParticipantes(sock, grupo, ids, 'promote', meta, { urgente: true });
  if (r.ok.length) logger.warn(`admin devuelto al momento a ${r.ok.length} del tier dueño en ${grupo}`);
  else logger.warn(`no he podido devolver al momento el admin al tier dueño en ${grupo}: ${r.error || JSON.stringify(r.fallidos).slice(0, 160)}`);
  return { pedidos: ids, ok: r.ok };
}

async function reponerAdminDueños(grupo) {
  if (!sock) return;
  if ((reponerFalloHasta.get(grupo) || 0) > Date.now()) return;
  const meta = await metaDelRepaso(grupo);
  if (!meta?.participants || !isBotAdmin(sock, meta)) return;
  const sinAdmin = dueñosSinAdmin(meta);
  if (!sinAdmin.length) return;
  const r = await aplicarParticipantes(sock, grupo, sinAdmin, 'promote', meta);
  if (r?.ok?.length) {
    invalidateGroupMeta(grupo);
    logger.warn(`admin repuesto a ${r.ok.length} dueño(s) en ${grupo}`);
  } else {
    reponerFalloHasta.set(grupo, Date.now() + 60 * 60 * 1000);
    logger.warn(`no he podido devolverle el admin a un dueño en ${grupo}; reintento en una hora`);
  }
}

// LA LISTA NEGRA, TAMBIEN CON LOS QUE YA ESTAN DENTRO (25 oct). El dueño:
// «el bot mientras estaba en soporte, múltiples números en la lista negra se
// metieron. Una vez dentro y con el bot activo, el bot no les dio ban». El
// veto solo se miraba al ENTRAR (guardOnJoin), y el aviso de entrada llega una
// vez: si el bot no estaba, nadie lo leía y el vetado se quedaba para siempre.
//
// Ahora, en la misma vuelta que repone el admin del dueño (al conectar y cada
// INTERVALO_SOLICITUDES), se pasan los miembros de cada grupo donde el bot es
// admin por el mismo filtro de la entrada: mismas excepciones (el bot, el tier
// dueño, un veto del anti-empresa que hoy es cuenta normal) y la misma salida
// en silencio. Mirar la lista es memoria; la metadata, la de la caché.
//
// A un admin vetado no se le echa: el castigo con admins es quitar el mando,
// nunca el kick (ver aplicarAUno), y un admin en la lista negra es raro y lo
// decide una persona. Se dice en el log una vez.
const VETADOS_POR_VUELTA = 3;
async function echarVetadosDentro(grupo) {
  if (!sock) return;
  const meta = await metaDelRepaso(grupo);
  if (!meta?.participants || !isBotAdmin(sock, meta)) return;
  const esAdmin = (p) => p?.admin === 'admin' || p?.admin === 'superadmin';
  // POCOS POR VUELTA (30 oct). Un número recién vinculado que echa a veinte
  // personas en su primer minuto es de lo que mira WhatsApp, y dos números
  // del bot cayeron en revisión en pocos días. Como mucho VETADOS_POR_VUELTA
  // cada INTERVALO_SOLICITUDES: el resto sale en las vueltas siguientes.
  const vetados = [];
  for (const p of meta.participants) {
    if (!p || esAdmin(p)) continue;
    const formas = [p.id, p.lid, p.phoneNumber].filter(Boolean).map(bareJid);
    if (await isBanned(formas).catch(() => null)) vetados.push(p);
    if (vetados.length >= VETADOS_POR_VUELTA) break;
  }
  if (!vetados.length) return;
  const fuera = await vetadosAlEntrar(sock, grupo, vetados, meta);
  if (fuera.size) {
    invalidateGroupMeta(grupo);
    logger.warn(`lista negra: pedida la expulsión de ${fuera.size} vetado(s) que ya estaban dentro de ${grupo}`);
  }
}

// `forbidden` sale por dos motivos muy distintos y desde joinRequests no se
// pueden distinguir: o el bot no es admin, o el grupo no tiene activada la
// aprobacion de entradas (sin ella no existe lista que leer). Con la metadata
// del grupo sí se sabe cuál de los dos es, y se dice UNA vez por bloqueo.
async function explicarFreno(grupo) {
  const freno = frenoNuevo(grupo);
  if (!freno?.prohibido) return;
  const meta = await getGroupMeta(sock, grupo).catch(() => null);
  if (!meta) return;
    logger.info(
    isBotAdmin(sock, meta)
      ? `solicitudes: en ${grupo} SI soy admin, asi que el problema es del grupo: ` +
        `no tiene activada la aprobacion de entradas. Sin ella no hay solicitudes ` +
        `que leer, y el anti-admin no puede distinguir una aprobacion de un alta a dedo.`
      : `solicitudes: en ${grupo} NO soy admin, por eso no puedo leer las solicitudes. ` +
        `Dame admin y vuelvo a intentarlo solo.`
  );
}

// UNA reconexión en vuelo como máximo. Este candado es lo que impide que el
// bot se clone a sí mismo.
//
// Sin él, cada llamada creaba su propio setTimeout sin cancelar el anterior. Y
// a esta función se la llama desde varias ramas del mismo manejador, que es
// async: dos eventos `close` seguidos —o un `close` mientras ya había una
// reconexión programada— dejaban DOS temporizadores vivos, y cada uno abría su
// propio socket con las MISMAS credenciales.
//
// Dos sockets de la misma sesión se echan el uno al otro: WhatsApp cierra el
// viejo cuando entra el nuevo. Ese cierre programa otra reconexión, que abre
// otro socket, que echa al anterior... y el número de sockets crece en vez de
// estabilizarse. Eso es el "Daddy's Bot conectado" repetido sin fin, y por eso
// no se arreglaba solo aunque la cuenta estuviera perfectamente sana.
let timerReconexion = null;

function scheduleReconnect(delay) {
  // PARADA DELIBERADA. Se comprueba aqui y no solo en quien la decide porque
  // puede haber una reconexion ya en vuelo cuando se toma la decision, y esa
  // se saltaria el freno: volveria a abrir socket y a pedir QR.
  if (detenido) {
    logger.warn('hay una parada deliberada: no se reconecta. Arranca a mano cuando puedas.');
    return;
  }

  // Ya hay una en camino: la primera manda. Volver a programar aquí es
  // justamente lo que multiplicaba los sockets.
  if (timerReconexion) {
    logger.info('reconexión ya programada; no se encola otra');
    return;
  }

  // Tear down the old socket so its event listeners/WebSocket don't leak across
  // reconnects (long-running bots otherwise accumulate them).
  if (sock) {
    try { sock.ev.removeAllListeners(); } catch {}
    try { sock.end(); } catch {}
    sock = null;
  }
  // El latido cierra sobre el socket del modulo: si no se para aqui, sigue
  // disparando cada 10 min contra un null. Ver latidoPresencia.
  pararLatidoPresencia();
  botIds = null;
  // connectToWhatsApp awaits disk/network work BEFORE it attaches the
  // connection.update listener. If that pre-work rejects on a reconnect, the
  // rejection would otherwise be unhandled and NO new listener gets attached →
  // the bot stays silently offline until a manual restart. Catch it and retry
  // so a 24/7 deployment always keeps trying to come back.
  timerReconexion = setTimeout(() => {
    timerReconexion = null;
    connectToWhatsApp().catch((err) => {
      logger.error(`Fallo al reconectar: ${err?.message || err}`);
      scheduleReconnect(30000);
    });
  }, delay);
}

// Cache Baileys version — avoids an HTTP round-trip on every reconnect
let _baileysVersion = null;
// La versión del protocolo fetchLatestBaileysVersion sale a internet, y ESA
// llamada no lleva timeout propio: si el endpoint no contesta (red de la VPS
// regular, DNS, el servidor caído), la promesa no se resuelve NUNCA.
//
// Eso dejaba el bot colgado justo aquí, antes de abrir el socket: proceso vivo,
// 110 MB de RAM, pm2 diciendo "online", el banner impreso en el log... y ni una
// línea más ni un solo error. Imposible de distinguir de "no enciende".
//
// Ahora se le pone un tope de diez segundos. Si no llega a tiempo se sigue con
// la versión que Baileys trae embebida (devolver undefined hace que makeWASocket
// use su valor por defecto), que es lo que se usaba igualmente hasta que alguien
// publicó una nueva. Arrancar con una versión de hace unos días es infinitamente
// mejor que no arrancar.
const ESPERA_VERSION_MS = 10000;

// EL NUMERO DE --codigo, COMO SE ESCRIBA. Vale todo junto, con espacios, con
// guiones o con el + delante: se juntan los trozos hasta el siguiente --algo (la
// shell parte el numero en los espacios) y, si quedan diez digitos que empiezan
// por 3, se les pone PREFIJO_PAIS delante. Cualquier otro numero va tal cual, con
// su prefijo.
const PREFIJO_PAIS = '57';
function numeroDeVinculacion(trozos) {
  const hasta = trozos.findIndex((t) => String(t).startsWith('--'));
  const d = (hasta === -1 ? trozos : trozos.slice(0, hasta)).join('').replace(/\D/g, '');
  return /^3\d{9}$/.test(d) ? PREFIJO_PAIS + d : d;
}

// Castigo por meter gente a dedo: el admin PIERDE EL MANDO, el metido se va.
//
// AL ADMIN NO SE LE BANEA NUNCA, y es una regla dura, no una preferencia.
// Antes se le degradaba, expulsaba y vetaba de golpe. El problema es que la
// deteccion no puede ser perfecta —depende de que llegue un mensaje de sistema
// a tiempo— y un ban es irreversible desde dentro del grupo: si el bot se
// equivoca con una admin que solo estaba aceptando solicitudes, la deja fuera
// y vetada, y eso no lo arregla nadie sin tocar la lista negra a mano.
//
// Degradar, en cambio, se deshace con un !promote. Asi que el castigo se parte
// segun lo que cuesta equivocarse: al admin lo reversible, al metido lo demas.
//
//   · admin  → solo demote. Ni ban ni kick, pase lo que pase.
//   · metido → kick, y solo el que venga con alta a dedo CONFIRMADA. A la
//     lista negra NO: lo pidio el dueño. El que la lio es el admin; al metido
//     se le saca y puede volver a entrar por solicitud como cualquiera.
async function sancionarPorAñadir(sock, groupJid, autor, meta, aDedo) {
  if (!aDedo.length) return;
  if (isOwner(autor, false, meta)) return;

  const paso = async (accion, fn) => {
    try { return await fn(); }
    catch (e) { logger.warn(`anti-admin (añadir): ${accion} falló en ${groupJid}: ${e.message}.`); return null; }
  };

  // 1) El admin, sin mando. Se mira el status porque WhatsApp contesta por
  //    participante y puede rechazar sin lanzar excepcion.
  const degradado = await aplicarAUno(sock, groupJid, autor, 'demote', meta);

  // 2) Los que metió: fuera del grupo, sin lista negra. Solo se anuncia como
  //    fuera a quien salió de verdad.
  const vetados = [];
  for (const quien of aDedo) {
    if (isOwner(quien, false, meta) || esGuardian(quien, meta)) continue;
    if (await aplicarAUno(sock, groupJid, quien, 'remove', meta)) vetados.push(quien);
    else logger.warn(`anti-admin (añadir): no pude expulsar a ${quien} de ${groupJid}`);
  }

  const tag = (j) => `@${String(j).split('@')[0]}`;
  logger.warn(`anti-admin: ${autor} metió a dedo a ${vetados.join(', ')} en ${groupJid}. degradado=${degradado}`);

  await paso('aviso', () => sock.sendMessage(groupJid, {
    text:
      `*Anti-admin:* ${tag(autor)} ha metido gente a dedo.\n\n` +
      `${degradado ? '· Se le ha quitado el admin.' : '· Quitadle el admin, que lo sigue teniendo.'}\n` +
      (vetados.length ? `· ${vetados.map(tag).join(', ')} fuera del grupo.\n` : '') +
      `\n_Aquí no se mete a nadie a dedo. Aceptar solicitudes no cuenta._`,
    mentions: [autor, ...vetados],
  }));
}

// Y SE LE PREGUNTA A WHATSAPP WEB, no solo a GitHub (19 oct): ver
// utils/versionWA.js. La de GitHub se quedó vieja y WhatsApp cerraba cada
// conexión a los pocos segundos.
async function getBaileysVersion() {
  if (_baileysVersion) return _baileysVersion;
  const version = await versionWA({ espera: ESPERA_VERSION_MS });
  if (!version) {
    logger.warn('No pude consultar la versión de WhatsApp. Sigo con la que trae Baileys: el bot arranca igual.');
    return undefined;
  }
  _baileysVersion = version;
  return version;
}

async function connectToWhatsApp() {
  // Ultima defensa contra dos sockets vivos a la vez. El candado de
  // scheduleReconnect ya lo impide, pero esta funcion tambien se llama desde el
  // arranque, y un arranque que coincida con una reconexion dejaria dos
  // sesiones con las mismas credenciales echandose la una a la otra en bucle.
  // Cerrar lo que hubiera es barato y elimina el caso entero.
  if (sock) {
    logger.warn('ya había una conexión abierta: se cierra antes de abrir la nueva');
    try { sock.ev.removeAllListeners(); } catch {}
    try { sock.end(); } catch {}
    sock = null;
    botIds = null;
    pararLatidoPresencia();
  }

  await fs.ensureDir(AUTH_DIR);
  // La umask de arriba solo vale para lo que se cree a partir de ahora. Una
  // instalacion que ya venia de antes tiene las credenciales en 644, asi que se
  // cierran aqui, en cada arranque: es barato y no depende de acordarse.
  await cerrarPermisos(AUTH_DIR);
  await ensureTemp();

  // Restos de la vez anterior. Si al bot lo mataron a media escritura atomica
  // (tope de RAM de pm2, OOM killer, corte), el .tmp se quedo sin renombrar y
  // nadie lo borra nunca. Va ANTES de initState para no barrer un temporal
  // recien escrito por este mismo arranque.
  const huerfanos = await barrerHuerfanos(path.join(__dirname, '../data'));
  if (huerfanos) logger.warn(`Barridos ${huerfanos} temporales que dejo un cierre brusco anterior`);

  await initState();
  // La pausa del aura vive en dos ficheros: si un corte la dejo a medias, se
  // cuadra ANTES de atender a nadie (utils/pausaAura.js). Un fallo aqui no
  // impide arrancar: sin poder leer robo.json, el juego ya contesta que no.
  await cuadrarPausa().catch((e) => logger.error(`pausa del aura: no he podido cuadrarla al arrancar: ${e.message}`));
  // Y la medida de lo que gasta el bot cada día: antes de conectar, que de ella
  // sale cuánto lleva hoy mirado por su cuenta (utils/ritmo.js).
  consumo.arrancar();

  // Traza del arranque. Sin esto, un arranque que se atasca deja EXACTAMENTE el
  // mismo log que uno que va bien —el banner y nada más— y no hay forma de
  // saber en qué paso se quedó. Son tres líneas y solo salen al arrancar.
  logger.paso('estado cargado, leyendo la sesión...');
  // VINCULAR POR CODIGO EXIGE EMPEZAR DE CERO, Y ESTO CUESTA CINCO INTENTOS
  // ENTENDERLO SI NO SE MIRA EL CODIGO DE BAILEYS.
  //
  // Baileys elige que mandar segun UNA condicion (Socket/socket.js):
  //
  //     if (!creds.me) -> generateRegistrationNode()   registro
  //     else           -> generateLoginNode()          INICIO DE SESION
  //
  // Y `requestPairingCode` hace esto ANTES de devolver el codigo:
  //
  //     authState.creds.me = { id: jidEncode(phoneNumber, ...), name: '~' };
  //     ev.emit('creds.update', ...)   -> saveCreds -> se escribe en disco
  //
  // O sea que pedir un codigo YA deja `me` guardado. Si la vinculacion no se
  // completa —el codigo caduca, se escribe tarde, se cae la conexion— el
  // arranque siguiente encuentra ese `me`, intenta INICIAR SESION con unas
  // credenciales que nunca llegaron a registrarse, y WhatsApp responde 401.
  //
  // A partir de ahi ya da igual lo rapido que se escriba: todos los intentos
  // salen 401 hasta que alguien borra data/auth a mano. Se vio en produccion,
  // cinco intentos seguidos.
  //
  // Asi que si se pide vincular por codigo y no hay una sesion REGISTRADA, se
  // limpia antes de abrir. Una sesion que funciona no se toca: `registered`
  // solo es cierto cuando la vinculacion se completo de verdad.
  // CREDENCIALES A MEDIAS: SE MIRA `account`, NO `registered`.
  //
  // Esto lo escribi mirando `registered` y estaba MAL de una forma que borraba
  // la sesion buena. En todo Baileys `registered = true` se escribe en UN solo
  // sitio (messages-recv.js:940) y es la rama del codigo de vinculacion: EL QR
  // NUNCA LO PONE. Con esa condicion, una sesion escaneada con QR se borraba en
  // cada arranque — y como tras escanear Baileys cierra con "restart required"
  // y el bot reconecta, se borraba a los dos segundos de escanear y salia otro
  // QR. Justo lo que se vio.
  //
  // Lo que SI distingue una cosa de la otra es `account`. Una vinculacion
  // completada (QR o codigo) pasa por configureSuccessfulPairing, que escribe
  // account + me + signalIdentities + platform (validate-connection.js:183).
  // El muñon que deja requestPairingCode sin terminar solo tiene
  // `me: { id, name: '~' }` y el pairingCode: no hay account por ningun lado.
  //
  // O sea: me sin account = imposible de usar, solo da 401. Con account, es una
  // sesion de verdad y no se toca pase lo que pase.
  {
    const previo = await useMultiFileAuthState(AUTH_DIR);
    const c = previo.state?.creds;
    // `!codigoEnVuelo`: ver la nota junto a esa variable. Un muñon de otro
    // arranque se borra; el que acabamos de escribir al pedir el codigo, no,
    // porque es la clave a la que esta atado el codigo que hay en pantalla.
    if (c?.me && !c.account && !codigoEnVuelo) {
      await fs.remove(AUTH_DIR);
      logger.warn('habia credenciales a medias (vinculacion sin terminar): se parte de cero');
    }
  }

  const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
  logger.paso('sesión leída, consultando la versión de WhatsApp...');
  const version = await getBaileysVersion();
  logger.paso(`versión ${version ? version.join('.') : 'por defecto'}, abriendo la conexión...`);

  sock = makeWASocket({
    version,
    // EL BOT COMO ANDROID, SOLO SI EL DUEÑO LO PIDE (15 nov). WhatsApp no le
    // manda las fotos y vídeos de ver una vez a los dispositivos vinculados que
    // se presentan como navegador (lo que es el bot por defecto), y sin la foto
    // !s, !toimg y !tovid no tienen nada que convertir. Baileys rc14 deja
    // presentarse como Android (`Browsers.android`, marcado experimental).
    // Cambia la huella del número ante WhatsApp y obliga a volver a vincular,
    // así que va apagado: WA_DISPOSITIVO=android en el .env y vincular de nuevo.
    ...(dispositivoAndroid() ? { browser: Browsers.android('14') } : {}),
    logger: pino({ level: 'silent' }),
    auth: {
      creds: state.creds,
      keys: makeCacheableSignalKeyStore(state.keys, pino({ level: 'silent' })),
    },
    printQRInTerminal: false,
    // VA ATADO AL VISTO, Y NO ES UN CAPRICHO: WhatsApp ata las dos cosas.
    //
    // Estaba en `false` para que el bot no saliera "en linea" todo el rato.
    // Suena bien y es justo lo que impedia que se viera el doble check azul,
    // por un camino que no se ve desde aqui (Socket/messages-recv.js):
    //
    //     ev.on('connection.update', ({ isOnline }) => { sendActiveReceipts = isOnline; })
    //     ...
    //     else if (!sendActiveReceipts) { type = 'inactive'; }
    //
    // Con `false`, Baileys anuncia la sesion como 'unavailable', sendActiveReceipts
    // se queda en falso y CADA acuse sale marcado 'inactive' — o sea, "lo he
    // recibido pero no estoy delante". WhatsApp no pinta el visto de un cliente
    // que dice no estar. El readMessages se mandaba igual y no servia de nada.
    //
    // Por eso ahora depende de `autoRead` en vez de estar clavado: las dos
    // opciones contradictorias —querer que se vea el visto y anunciarse como
    // desconectado— dejan de poder coexistir. Con autoRead en false el bot
    // vuelve a ser invisible y no marca nada, que es coherente. Lo que no puede
    // haber es un ajuste encendido que otro anula en silencio.
    markOnlineOnConnect: vistoActivo(config.autoRead),
    generateHighQualityLinkPreview: false,
    // Un reintento de un mensaje NUESTRO se resuelve aqui. Devolver undefined
    // siempre significaba que quien no pudiera descifrar una respuesta se
    // quedaba sin ella para siempre. Ver mensajesRecientes.js.
    getMessage: recuperarMensaje,
    // ─── LA CACHE DE GRUPO, ENCHUFADA AL SOCKET ──────────────────────────
    //
    // El bot ya tenia cache de metadata de grupo con TTL, coalescing y
    // invalidacion por evento. Lo que NO tenia es que Baileys la usara: el
    // socket preguntaba `groupMetadata` por su cuenta en cada envio a un grupo
    // —menciones, a quien cifrar, cada reintento— y esas consultas son
    // exactamente las que ya dieron `rate-overlimit` una vez.
    //
    // Nunca se le sirve caducada: una lista de miembros vieja seria peor que
    // no servirle nada — el que acaba de entrar no estaria en ella y el
    // mensaje saldria sin cifrar para el. Si esta caducada, se relee UNA vez
    // por la cache (5 nov) en vez de dejar que Baileys pregunte en cada envio.
    // Ver `metaFrescaParaBaileys`.
    cachedGroupMetadata: async (jid) => metaFrescaParaBaileys(sock, jid),
    // El valor por defecto de la propia libreria es 30_000; este bot lo tenia
    // en 10_000 (el triple de frecuente) sin necesidad probada. Mas trafico de
    // fondo del que la libreria considera normal no aporta nada y es exactamente
    // el tipo de patron que un sistema antiabuso puede leer como no humano.
    keepAliveIntervalMs: 30_000,
    retryRequestDelayMs: 2000,
    connectTimeoutMs: 60_000,
    // ARRANQUE RAPIDO, POR DECISION DEL DUEÑO.
    //
    // Esto estuvo en `true` para que *!limpiar* alcanzara los mensajes de
    // ANTES de que el bot se conectara. El precio era permanente y se pagaba en
    // cada arranque: el telefono vuelca el historial COMPLETO de todos los
    // chats, y esta maquina es de un nucleo y 1 GB —la misma en la que hubo que
    // borrar sharp y el ffmpeg empaquetado para que cupiera—. El bot reconecta
    // en cada despliegue y en cada corte de red, asi que eso no era un coste de
    // una vez: era el arranque de siempre, mas lento y con mas RAM.
    //
    // El dueño lo zanjo: alcanzar lo viejo era util el dia que lo pidio y hoy
    // ya no. Asi que vuelve a `false` y *!limpiar* trabaja con lo que el bot ha
    // visto en vivo, que es lo que se borra el 99 % de las veces.
    //
    // La peticion bajo demanda (fetchMessageHistory) SIGUE ahi para cuando el
    // comando se queda corto: esa es acotada, va por peticion y no cuesta nada
    // mientras nadie la use.
    syncFullHistory: false,
    // Don't emit events for the bot's own outgoing messages
    emitOwnEvents: false,
    // status@broadcast YA NO SE TIRA A CIEGAS.
    //
    // Se ignoraba entero para ahorrar trabajo, y tenia sentido cuando por ahi
    // solo pasaban los estados personales de cada contacto. Pero las historias
    // que se suben AL GRUPO viajan por el mismo canal, asi que ese filtro era
    // tambien la razon de que el bot no viera ni una y no pudiera actuar.
    //
    // El ahorro se conserva donde toca: handleMessage corta en la primera linea
    // todo lo que venga de aqui y no sea una historia de grupo, que es un par
    // de comprobaciones de propiedad. Lo caro era actuar, no mirar.
    shouldIgnoreJid: (jid) => {
      if (!jid) return false;
      // status@broadcast NO se ignora: las historias subidas al grupo viajan
      // por ahí. El resto de listas de difusión y los canales sí: no hay nada
      // que el bot haga con ellos y descifrarlos era trabajo muerto.
      if (jid === 'status@broadcast') return false;
      return jid.endsWith('@broadcast') || jid.endsWith('@newsletter');
    },
  });

  // LOS `<status>`, CONFIRMADOS, Y LA COLA ENTERA (28 dic). Sin esto WhatsApp deja
  // de entregarle mensajes al bot, que sigue «conectado». Ver utils/recepcionWA.js.
  recepcionWA.instalar(sock, { logger });

  // Nada sale en rafaga: mensajes, expulsiones, solicitudes y consultas de
  // numero llevan un hueco minimo entre una y otra (utils/ritmo.js). Se pone
  // aqui, en cada socket nuevo, para que ningun comando se lo salte.
  ponerRitmo(sock);

  // Y a cada uno se le nombra como va en ese grupo: donde WhatsApp esconde los
  // teléfonos, ningún mensaje del bot los enseña (utils/mencionDelGrupo.js).
  ponerMenciones(sock, { ficha: peekGroupMeta, traer: (g) => getGroupMeta(sock, g) });

  // LA FOTO DE VER UNA VEZ, ANTES DEL BÚFER DE BAILEYS (15 nov). Ver
  // utils/verUnaVez.js: el aviso vacío que WhatsApp manda detrás de cada foto
  // de ver una vez la pisaba dentro del búfer, y el bot nunca la veía.
  verUnaVez.instalarFiltro(sock, { noEnviado: (id) => cabeceras.noEnviado(cabeceras.de(id)) });

  // LA CABECERA DE CADA MENSAJE DE GRUPO, ANTES DE DESCIFRARLO (9 nov). Ver
  // utils/cabeceras.js: las historias de grupo llegan cifradas y a menudo no
  // se pueden abrir, pero su cabecera sí se lee. Solo se mira; lo que se hace
  // con una historia lo decide la misma función que con una abierta.
  sock.ws.on('CB:message', (node) => {
    try { verUnaVez.anotarStanza(node); } catch { /* solo mira */ }
    try {
      const r = cabeceras.anotar(node);
      if (r && cabeceras.esHistoria(r)) programarHistoriaCruda(node, r);
    } catch { /* leer una cabecera nunca tira el bot */ }
  });

  // LA CLAVE DE GRUPO CON OTRO NOMBRE (13 nov). Ver utils/rescateClaves.js:
  // antes de dar un mensaje de grupo por imposible de abrir, se prueba la
  // clave del autor con su otra forma (@lid o teléfono) y con los otros grupos
  // para los que la repartió. Solo lee lo que ya está en el disco.
  rescateClaves.instalar(sock, { logger, alRescatar: (x) => bitacoraEstados.apuntarRescate(x) });

  // ── Vincular con CODIGO en vez de con QR ─────────────────────────────────
  //
  // El QR sirve cuando quien administra el servidor tiene DOS pantallas: una
  // que lo enseña y un movil que lo escanea. Administrando desde el propio
  // movil por SSH no vale: el QR sale en la misma pantalla con la que habria
  // que escanearlo, y un telefono no se lee a si mismo.
  //
  //   node index.js --codigo 34600111222
  //
  // Saca ocho caracteres por pantalla. En el movil:
  //   WhatsApp → Dispositivos vinculados → Vincular un dispositivo →
  //   "Vincular con el número de teléfono" → se escribe el codigo.
  //
  // El numero va con prefijo de pais y SOLO digitos: nada de +, espacios ni
  // guiones. Es el numero de la cuenta que va a SER el bot.
  // ─── EL NUMERO SE COMPRUEBA ANTES DE PEDIR NADA ──────────────────────────
  //
  // ESTO COSTO DOS INTENTOS Y UNA TARDE, y el fallo no estaba en WhatsApp.
  //
  // La shell parte los argumentos por los espacios. Escribir el numero como se
  // lee —`--codigo +NN NNN NNNNNNN`, con espacios— deja en `argv` tres palabras
  // sueltas, y aqui solo se recogia la primera: el prefijo, que al quitarle lo
  // que no es digito se queda en dos cifras. Con eso se pedia un codigo de
  // vinculacion PARA ESE PREFIJO, WhatsApp lo generaba tan tranquilo —como jid
  // es valido, solo que no es de nadie— y salia por pantalla un codigo que no
  // podia funcionar en ningun telefono. Desde fuera: «el codigo no funciona».
  //
  // (El ejemplo va con enes y no con un numero de verdad: este repositorio es
  // publico y el detector de la capa 26 para cualquier telefono real escrito
  // aqui dentro. Me lo paro a mi al escribir esta misma nota.)
  //
  // Y no saltaba ningun error, que es lo que lo hizo invisible: el catch de
  // abajo solo atrapa lo que LANZA requestPairingCode, y esto no lanza.
  //
  // Asi que ahora se cuenta. Un numero con prefijo de pais son entre 8 y 15
  // digitos (el tope de E.164); lo que quede por debajo casi siempre es esto
  // mismo, asi que se dice con el nombre y medio puesto en vez de dejar que la
  // persona lo descubra escribiendo codigos muertos.
  const MIN_DIGITOS_NUMERO = 8;
  const MAX_DIGITOS_NUMERO = 15;
  const argCodigo = process.argv.indexOf('--codigo');
  const numeroPar = argCodigo !== -1 ? numeroDeVinculacion(process.argv.slice(argCodigo + 1)) : '';
  if (argCodigo !== -1 && (numeroPar.length < MIN_DIGITOS_NUMERO || numeroPar.length > MAX_DIGITOS_NUMERO)) {
    // No se escribe el numero entero en el log: esto acaba pegado en un chat
    // mas veces de las que parece. Con el largo sobra para entenderlo.
    logger.error(
      `--codigo recibio ${numeroPar.length} digito(s) y hacen falta entre ` +
      `${MIN_DIGITOS_NUMERO} y ${MAX_DIGITOS_NUMERO}. No pido ningun codigo.`);
    logger.error(
      'Casi siempre es que el numero llevaba espacios y la shell lo partio. ' +
      'Va el numero del bot, con su prefijo:  node index.js --codigo 34600000000');
    detenido = true;
    pararElProceso();
    try { sock.ev.removeAllListeners(); } catch {}
    try { sock.end(); } catch {}
    return;
  }
  pidiendoCodigo = Boolean(numeroPar);
  // --codigo con una sesión ya guardada no pide nada: entra con la que hay. Se
  // dice, porque desde fuera se ve igual que un código que no llega (19 oct).
  if (numeroPar && sock.authState?.creds?.registered) {
    logger.unaVez('--codigo', { message: 'ya hay una sesión guardada en data/auth: entro con ella y no pido código' });
  }
  if (numeroPar && !sock.authState?.creds?.registered) {
    if (codigosPedidos >= MAX_CODIGOS) {
      logger.error(
        `Van ${codigosPedidos} codigos de vinculacion y ninguno se ha usado. Paro: encadenar ` +
        `peticiones es lo que agrava una restriccion.`);
      anotarParada('codigos-sin-usar',
        `Se pidieron ${codigosPedidos} codigos de vinculacion sin que ninguno llegara a usarse. ` +
        `Ten WhatsApp abierto en "Vincular con el número de teléfono" ANTES de lanzar el comando.`);
      detenido = true;
      pararElProceso();
      try { sock.ev.removeAllListeners(); } catch {}
      try { sock.end(); } catch {}
      return;
    }
    // EL SOCKET SE GUARDA EN UNA LOCAL. `sock` es la variable del modulo, y
    // scheduleReconnect la pone a null al desmontar: si llega un 401 en estos
    // tres segundos, el temporizador de abajo explotaba con
    // "Cannot read properties of null (reading 'requestPairingCode')".
    const miSock = sock;
    // Hay que dejar que el socket abra antes de pedirlo; si se pide de
    // inmediato, WhatsApp aun no escucha y la peticion se pierde.
    setTimeout(async () => {
      try {
        // SOLO CUENTA EL CÓDIGO QUE SE PIDE DE VERDAD (29 nov). Se contaba
        // al abrir cada socket, y con la red cayéndose (408 al conectar) tres
        // sockets muertos daban «van 3 códigos y ninguno se ha usado» sin que
        // el dueño hubiera visto ni uno.
        if (miSock !== sock) {
          logger.warn('la conexión con WhatsApp se cerró antes de poder pedir el código; lo pido al volver a conectar');
          return;
        }
        codigosPedidos++;
        const codigo = await miSock.requestPairingCode(numeroPar);
        codigoEnVuelo = true;
        const bonito = String(codigo).match(/.{1,4}/g)?.join('-') || codigo;
        if (codigosPedidos > 1) {
          console.log('\n  (el codigo anterior ya no vale: usa este)');
        }
        console.log(`\n  CODIGO DE VINCULACION: ${bonito}\n`);
        console.log('  WhatsApp → Dispositivos vinculados → Vincular un dispositivo');
        console.log('  → "Vincular con el número de teléfono" → escribe el codigo.');
        console.log('  Caduca en un par de minutos; si expira, vuelve a lanzar el comando.\n');
      } catch (e) {
        logger.error(`no pude pedir el codigo de vinculacion: ${e.message}`);
        logger.error('comprueba que el numero lleva prefijo de pais y solo digitos');
      }
    }, 3000).unref?.();
  }

  // EL OYENTE DE `isOnline` VA AQUI, NO DENTRO DEL `connection === open`.
  //
  // Ahi es donde lo puse la primera vez y por eso el diagnostico decia
  // "WhatsApp no ha confirmado la presencia" con todo correcto: Baileys manda
  // la presencia desde SU propio manejador de connection.update, registrado al
  // crear el socket, o sea ANTES que el mio. Cuando mi codigo llegaba a
  // suscribirse, el evento ya habia pasado. La puerta estaba abierta y yo
  // miraba tarde.
  let ultimoEnLinea = null;
  sock.ev.on('connection.update', (u) => {
    if (typeof u.isOnline !== 'undefined') ultimoEnLinea = u.isOnline;
  });

  sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr, reachoutTimeLock }) => {
    // WhatsApp restringe a las cuentas nuevas o marcadas para que no contacten
    // desconocidos. Se anota y, sobre todo, se AVISA en el log: es la señal
    // temprana de que la cuenta esta en el punto de mira (ver wa.js).
    //
    // El aviso decia que *!add* no podria añadir a nadie, y *!add* ya no
    // existe: un log que nombra un comando quitado manda a buscar un fallo
    // donde no lo hay. Lo que la restriccion corta de verdad es escribir a
    // desconocidos o meterlos en grupos.
    if (reachoutTimeLock) {
      anotarRestriccionContacto(reachoutTimeLock);
      logger.warn(reachoutTimeLock.isActive
        ? `WhatsApp ha restringido a esta cuenta para contactar desconocidos${reachoutTimeLock.timeEnforcementEnds ?` hasta ${new Date(reachoutTimeLock.timeEnforcementEnds).toLocaleString('es-ES')}`: ''}. No puede escribir a gente nueva ni meterla en grupos hasta entonces.`
        : 'WhatsApp ha levantado la restriccion de contacto: la cuenta vuelve a poder escribir a gente nueva.');
    }

    if (qr) {
      // Ya se decidio parar: ni se cuenta ni se dibuja. Sin esto, los QR que el
      // socket ya llevaba encolados entraban igual y repetian el aviso una vez
      // por cada uno.
      if (detenido) return;
      if (pidiendoCodigo) return;   // se vincula por codigo: el QR solo estorba
      qrSinEscanear++;
      if (qrSinEscanear > MAX_QR_SIN_ESCANEAR) {
        // Se para de verdad: se cierra el socket y no se programa reconexion.
        // Si no se cerrara, Baileys seguiria su ciclo y sacaria los QR que le
        // queden aunque aqui no se dibujen.
        logger.error(
          `He sacado ${qrSinEscanear} QR y no los ha escaneado nadie. Paro: seguir pidiendolos ` +
          `es lo que convierte una restriccion temporal en permanente.`);
        anotarParada('qr-sin-escanear',
          `El bot pidio ${qrSinEscanear} QR seguidos sin que nadie los escaneara y se detuvo a proposito. ` +
          `Vincula a mano cuando puedas estar delante: pm2 stop bot && node index.js --codigo <numero>`);
        detenido = true;
        pararElProceso();
        try { sock.ev.removeAllListeners(); } catch {}
        try { sock.end(); } catch {}
        return;
      }
      console.log(`\nEscanea el QR con WhatsApp → Dispositivos vinculados → Vincular dispositivo (${qrSinEscanear}/${MAX_QR_SIN_ESCANEAR}):\n`);
      qrcode.generate(qr, { small: true });
    }

    if (connection === 'close') {
      // Lo primero, que el guardian lo sepa: desde ya, el anti-admin es suyo.
      pararLatidoGuardian(`conexion cerrada (${lastDisconnect?.error?.output?.statusCode || '?'})`);
      // Se cayo: el reset pendiente ya no vale. Sin esto, una conexion que dura
      // 59 s seguiria reiniciando los contadores un segundo despues de haberse
      // caido, que es exactamente el bucle que se quiere cortar.
      clearTimeout(timerEstable);
      timerEstable = null;
      const statusCode = lastDisconnect?.error?.output?.statusCode;

      if (statusCode === DisconnectReason.loggedOut || statusCode === 401) {
        consecutive401++;

        if (consecutive401 < MAX_401) {
          // Could be a temporary WhatsApp rejection, retry before wiping session
          const delay = 5000 * consecutive401;
          logger.error(`Sesión rechazada (401), reintentando en ${delay / 1000}s... (${consecutive401}/${MAX_401})`);
          scheduleReconnect(delay);
        } else {
          consecutive401 = 0;
          ciclosLogout++;

          if (ciclosLogout > MAX_CICLOS_LOGOUT) {
            // No se borra la sesion ni se programa otro intento: generar QR
            // tras QR sin que nadie los escanee es justo la actividad que
            // puede convertir una restriccion temporal en una permanente.
            logger.error(
              `Sesión cerrada ${ciclosLogout} veces seguidas. Dejo de reintentar solo: ` +
              `puede que WhatsApp tenga la cuenta restringida (revisa el teléfono). ` +
              `Cuando esté resuelto, arranca el bot a mano: pm2 restart bot.`
            );
            anotarParada('sesion-cerrada',
              `WhatsApp cerró la sesión ${ciclosLogout} veces seguidas. El bot dejó de reintentar ` +
              `a propósito: encadenar QR puede convertir una restricción temporal en permanente. ` +
              `Revisa el teléfono (Dispositivos vinculados) y arranca a mano con: pm2 restart bot`);
            detenido = true;
            pararElProceso();
            try { sock.ev.removeAllListeners(); } catch {}
            try { sock.end(); } catch {}
            sock = null;
            pararLatidoPresencia();
            return;
          }

          // Confirmed logout — wipe and show QR
          logger.error('Sesión definitivamente cerrada. Escanea el QR de nuevo.');
          await fs.remove(AUTH_DIR);
          reconnectAttempts = 0;
          scheduleReconnect(2000);
        }
        return;
      }

      // WHATSAPP NO DEJA ENTRAR A LA CUENTA (402, 403, 406). Se para como con
      // los 401 seguidos, se dice qué ha pasado con las palabras de WhatsApp si
      // las manda, y qué hacer. Ver utils/rechazoWA.js.
      const rechazo = explicarRechazo(statusCode, lastDisconnect?.error?.data);
      if (rechazo) {
        logger.error(`${rechazo.que} (${statusCode}). Dejo de reintentar.`);
        if (rechazo.dice) logger.error(`WhatsApp dice: ${rechazo.dice}`);
        logger.error(rechazo.haz);
        anotarParada('cuenta-rechazada',
          `${rechazo.que} (${statusCode}).${rechazo.dice ? ` WhatsApp dice: ${rechazo.dice}.` : ''} ${rechazo.haz}`);
        detenido = true;
        pararElProceso();
        try { sock.ev.removeAllListeners(); } catch {}
        try { sock.end(); } catch {}
        sock = null;
        pararLatidoPresencia();
        return;
      }

      // EL MOTIVO, EN EL LOG (19 oct). El bucle de conexiones que se caían sin
      // decir por qué no dejaba ni una línea: solo se veía «abriendo la
      // conexión» cada doce segundos. Una vez por motivo, para que un corte de
      // red largo no llene el log.
      const dejado = recepcionWA.apuntarCorte(lastDisconnect?.error);
      logger.unaVez('conexión cerrada', { message: `${statusCode || '?'} ${lastDisconnect?.error?.message || ''}${dejado ? ` · sin confirmar: ${dejado}` : ''}`.trim() });
      // 405 es «cliente demasiado viejo»: la versión que se anunció ya no
      // vale. Se olvida para que la reconexión la pregunte otra vez.
      if (statusCode === 405) _baileysVersion = null;

      // Cualquier otra desconexión: reconectar con backoff, SIN rendirse nunca.
      //
      // Antes se dejaba de intentar a los 10 fallos y el bot se apagaba solo.
      // Eso tumbó el bot de verdad: una caída de red de la VPS de un par de
      // minutos se come los diez intentos (el backoff los agota en ~2 min) y
      // el bot se iba, aunque WhatsApp volviera treinta segundos después.
      //
      // Rendirse aquí nunca tuvo sentido: esto NO es el caso del logout — ahí
      // sí hay que parar, porque encadenar QR agrava una restricción, y eso se
      // trata arriba y sigue igual. Una desconexión de red es transitoria por
      // definición y lo único correcto es seguir esperando.
      //
      // El backoff se estabiliza en cinco minutos: reintentar para siempre cada
      // 30 s sí sería el patrón de actividad automática que conviene evitar.
      consecutive401 = 0;
      reconnectAttempts++;
      // Nunca por debajo de cinco segundos y con algo de azar: reconectar a
      // intervalos exactos, y muy seguidos, es otra firma de automatismo.
      const delay = Math.min(Math.max(5000, 1000 * Math.pow(2, reconnectAttempts)), ESPERA_RECONEXION_MAX)
        + Math.floor(Math.random() * 3000);
      if (reconnectAttempts === MAX_RECONNECTS) {
            logger.error(
          `Van ${reconnectAttempts} intentos de reconexión fallidos. Sigo intentándolo ` +
          `cada ${Math.round(ESPERA_RECONEXION_MAX / 60000)} min. Si esto no se arregla solo, ` +
          `mira la red de la VPS.`);
        // NO se escribe parado.json: el bot SIGUE reconectando. estado.js trata
        // ese fichero como "se paró", y mentir ahí es peor que un log.
      }
      scheduleReconnect(delay);

    } else if (connection === 'open') {
      // Y el guardian sabe que vuelve a estar el bot (ver arrancarLatidoGuardian).
      arrancarLatidoGuardian();
      // LAS CLAVES DE UN SOLO USO, LLENAS (13 nov). Ver utils/clavesUnUso.js:
      // sin ellas, quien escribe no le puede repartir su clave de grupo al bot
      // y sus mensajes —historias incluidas— le llegan cerrados. Una vez por
      // socket: la del anterior se para.
      if (pararClavesUnUso) pararClavesUnUso();
      pararClavesUnUso = clavesUnUso.arrancar(sock);
      // Los contadores NO se reinician aquí, y esto es lo importante.
      //
      // Antes sí, y con el tope de diez intentos daba igual. Al quitar el tope
      // (para que un corte de red no apagase el bot) se abrió un bucle: si
      // WhatsApp ACEPTA la conexión y la cierra un segundo después, cada
      // apertura reseteaba el contador, el backoff volvía a dos segundos y el
      // bot se pasaba la vida abriendo y cerrando. Eso llenó el log de
      // "conectado" repetido y martilleó a WhatsApp, que es justo lo que no hay
      // que hacer con una cuenta en revisión.
      //
      // Ahora una conexión solo cuenta como buena si AGUANTA. Si se cae antes
      // del minuto, el contador sigue subiendo y el backoff crece hasta cinco
      // minutos, así que el bucle se frena solo.
      clearTimeout(timerEstable);
      timerEstable = setTimeout(() => {
        reconnectAttempts = 0;
        consecutive401 = 0;
        ciclosLogout = 0;
        qrSinEscanear = 0;   // alguien escaneo y aguanto: la cuenta vuelve a cero
        codigosPedidos = 0;
        limpiarParada();   // la conexión aguantó: la marca ya no vale
      }, ESTABLE_MS);
      // Precompute bot's bare IDs (phone + LID) so participant-update events
      // don't have to rebuild the Set on every notification.
      const myJids = [sock.user?.id, sock.user?.lid].filter(Boolean);
      botIds = new Set(myJids.map(j => j.split('@')[0].split(':')[0]));

      // EL NUMERO DEL BOT, ESCRITO DONDE EL GUARDIAN PUEDA LEERLO.
      //
      // El guardian necesita saber a quien protege, y hacerselo escribir a mano
      // en el .env es pedir un numero de dieciseis digitos a un humano: un
      // digito mal y el guardian mira la degradacion sin reconocer al bot, el
      // dia que hacia falta y sin dar un solo error. Aqui sale de la sesion, que
      // es la fuente de verdad, y no lo escribe nadie.
      //
      // Y va en SU PROPIO fichero, no se le manda a leer data/auth/creds.json.
      // Ahi dentro estan las claves de la sesion: que otro proceso las abra para
      // sacar un numero de telefono —que no es un secreto— es abrir la puerta
      // equivocada por comodidad. Esto es un fichero de un campo y sin nada
      // privado.
      //
      // Y SE ANOTA TAMBIEN EL @lid, QUE ES LO QUE DE VERDAD HACIA FALTA. En un
      // grupo LID —o sea, en todos los de ahora— la degradacion del bot llega
      // identificada SOLO por su @lid, sin telefono al lado. El guardian, que
      // solo tenia el numero, no podia saber que ese @lid era el bot: veia la
      // degradacion, no reconocia a nadie y se quedaba quieto. Pasó en
      // produccion, dos pruebas seguidas, y el log lo enseño:
      //
      //   evento demote ... sobre [["<lid del bot>"]]
      //   degradacion ... y ninguno era el bot. Protejo a: <telefono>
      //
      // El bot SI sabe cual es su propio @lid. Solo habia que escribirlo.
      try {
        const soloDigitos = (x) => String(x || '').split('@')[0].split(':')[0].replace(/\D/g, '');
        const numero = soloDigitos(sock.user?.id);
        const lid = soloDigitos(sock.user?.lid);
        if (numero || lid) {
          // `desde`: cuando se vinculó ESTE número (30 oct). Se conserva
          // mientras el número sea el mismo; con uno nuevo empieza ahora. Con
          // eso, lo que pregunta mucho a WhatsApp (la precisión del
          // anti-empresa) espera a que el número tenga unos días.
          const fichero = path.join(__dirname, '../data/numeroBot.json');
          let previo = null;
          try { previo = JSON.parse(fs.readFileSync(fichero, 'utf8')); } catch {}
          const desde = previo?.numero === numero && previo?.desde ? previo.desde : Date.now();
          await atomicWriteJson(fichero, { numero, lid, ts: Date.now(), desde });
          // Y a la lista de números con los que se ha vinculado (npm run
          // vincular-bot), para no tener que escribirlos nunca más.
          require('./utils/numeroBot').recordarNumero(numero);
        }
      } catch (e) { logger.warn(`no pude anotar el numero del bot para el guardian: ${e.message}`); }

      // La despensa de las acciones se llena sola a partir de aqui, una cada
      // treinta segundos. Ver la nota en commands/acciones.js: es lo que evita
      // que la primera vez de cada accion pague el viaje entero despues de cada
      // despliegue.
      try { require('./commands/acciones').calentarDespensa(); } catch (e) { logger.warn(`despensa: ${e.message}`); }

      // Los grupos que cerro el spam y que tocaba reabrir mientras el bot no
      // estaba (ver reabrirPendientes en messageHandler).
      reabrirPendientes(sock).catch((e) => logger.warn(`reabrir tras el spam: ${e.message}`));

      // Explicit save on full connection to ensure session is complete
      await saveCreds();
      console.log(`\nDaddy's Bot conectado\n`);
      // LA HUELLA YA NO SE IMPRIME AQUI. La escribe index.js al arrancar, que es
      // cuando el dato significa algo. Repetirla aqui no añadia informacion —es
      // la misma constante— y encima dejaba DOS lineas con la misma etiqueta en
      // el log, que es justo lo que impide saber, mirando el log, si el proceso
      // que arranco llego a conectar o se quedo por el camino. Con una sola
      // huella por arranque, un "Daddy's Bot conectado" despues de ella
      // significa conectado, y su ausencia significa que no.
      const specCompliant = /pad=512:512/.test(VF_STATIC);
      console.log(`  filtro sticker : ${VF_STATIC}`);
      console.log(`canvas 512 : ${specCompliant ? 'SI (spec WhatsApp, relleno transparente, sin estirar)' : 'NO (código viejo, canvas no cuadrado)'}\n`);

      // EL VISTO NO DEPENDE SOLO DE NOSOTROS: LO CAPA LA PRIVACIDAD DE LA CUENTA.
      //
      // Esto costo un rato de no entender nada. El bot llamaba a readMessages en
      // cada mensaje —eso funcionaba— y en el grupo no aparecia el doble check
      // azul. La razon esta dentro de Baileys (Socket/messages-send.js):
      //
      //   const readType = privacySettings.readreceipts === 'all' ? 'read' : 'read-self';
      //
      // Si la cuenta tiene desactivadas las confirmaciones de lectura, el acuse
      // se manda como `read-self`: el mensaje se marca leido SOLO en los
      // dispositivos del bot y nadie mas lo ve. O sea que el codigo corria
      // perfecto y WhatsApp lo estaba degradando por un ajuste del telefono.
      //
      // Y no se podia ver desde fuera: no falla, no avisa, no devuelve error.
      //
      // Se pone en cada conexion porque el ajuste vive en la cuenta y se puede
      // cambiar desde el movil sin que el bot se entere. Solo se toca si NO
      // estaba ya en 'all', para no mandar una consulta de mas en cada arranque.
      // LAS TRES PUERTAS DEL VISTO, DICHAS EN VOZ ALTA.
      //
      // Que el doble check azul se vea depende de tres cosas, y las tres fallan
      // EN SILENCIO. Se han ido descubriendo de una en una, a base de suponer y
      // equivocarse, porque ninguna deja rastro:
      //
      //   1. La privacidad de la cuenta. Si `readreceipts` no es 'all', Baileys
      //      degrada el acuse a 'read-self' y solo se marca en el movil del bot.
      //   2. La presencia. Si la sesion se anuncia 'unavailable',
      //      sendActiveReceipts se queda en falso y cada acuse sale 'inactive':
      //      WhatsApp no pinta el visto de un cliente que dice no estar.
      //   3. EL NOMBRE DE PERFIL. Y esta es la que no se ve ni leyendo el
      //      codigo propio. En Socket/chats.js:
      //
      //          if (!me.name) { logger.warn('no name present, ignoring presence update request...'); return; }
      //
      //      Sin nombre, Baileys NO manda la presencia, no emite isOnline, y la
      //      puerta 2 se queda cerrada para siempre. Ese aviso ademas no se lee:
      //      el logger de Baileys va en 'silent'.
      //
      // Asi que se dicen las tres al conectar. Una linea en el log vale mas que
      // otra ronda de hipotesis.
      if (vistoActivo(config.autoRead)) {
        (async () => {
          const nombre = sock.authState?.creds?.me?.name || sock.user?.name || '';
          let priv = 'no consultada';
          try {
            const p = await sock.fetchPrivacySettings(true);
            priv = p?.readreceipts || 'desconocida';
            if (priv !== 'all') {
              await sock.updateReadReceiptsPrivacy('all');
              priv = 'all (recien puesta)';
            }
          } catch (e) { priv = `fallo al consultarla: ${e.message}`; }

          // SE MANDA LA PRESENCIA A PROPOSITO, no se espera a ver si llega.
          //
          // Baileys ya la manda por markOnlineOnConnect, pero depender de eso
          // deja el resultado fuera de nuestro alcance: si no sale, no hay
          // forma de saberlo desde aqui. Mandarla nosotros la hace verificable
          // —o devuelve, o lanza— y repetirla no molesta a nadie.
          let presencia = 'no mandada';
          try {
            await sock.sendPresenceUpdate('available');
            presencia = 'mandada';
          } catch (e) { presencia = `fallo: ${e.message}`; }

          await new Promise((r) => setTimeout(r, 2500));
          const enLinea = ultimoEnLinea;

          if (!nombre) {
            logger.warn('EL VISTO NO SE VA A VER: la cuenta del bot no tiene nombre de perfil, y sin nombre WhatsApp ignora la presencia. Ponle un nombre desde el movil del bot (Ajustes → Perfil) y reinicia.');
          } else if (enLinea === false) {
            logger.warn(`EL VISTO NO SE VA A VER: la sesion se anuncio como desconectada (visto=${vistoActivo(config.autoRead)}). Revisa markOnlineOnConnect.`);
          } else if (enLinea === null) {
            logger.warn(`EL VISTO PUEDE NO VERSE: WhatsApp no ha confirmado la presencia (envio: ${presencia}). nombre="${nombre}", confirmaciones=${priv}`);
          } else {
            console.log(`  visto          : activo (nombre="${nombre}", confirmaciones=${priv}, presencia=${presencia})`);
          }

          // Y SE REFRESCA. WhatsApp da por ausente al cliente que calla, y en
          // cuanto te da por ausente los acuses vuelven a salir 'inactive'. Un
          // cliente de verdad reanuncia su presencia cada pocos minutos; esto
          // hace lo mismo. Es un nodo diminuto cada diez minutos, nada que
          // moleste ni con la cuenta en revision.
          pararLatidoPresencia();
          refrescoPresencia = setInterval(latidoPresencia, 10 * 60 * 1000);
          refrescoPresencia.unref?.();
        })();
      }

      // BARRIDO INICIAL DE FOTOS: NO EN LA PRIMERA MEDIA HORA, Y NO CON LA
      // SESION RECIEN VINCULADA.
      //
      // Lo que hacia: en cuanto conecta, encolar la foto de perfil de CADA
      // miembro de CADA grupo y descargarlas una a una. En un grupo de 200 son
      // 200 consultas de perfil mas 200 descargas de imagen seguidas, y empezaba
      // a los pocos segundos de abrir la sesion.
      //
      // Visto desde fuera eso es exactamente un raspador de fotos de perfil
      // estrenando cuenta, y encaja con el patron que se estaba viendo: la
      // cuenta entrando en revision a las pocas horas de usarla.
      //
      // No se quita la funcion, se quita la PRISA. Se espera media hora de
      // conexion estable antes de empezar, y solo si la sesion no es de hoy:
      // una recien vinculada es justo la que no puede permitirse ese patron.
      // El indexado normal —una foto por persona que escribe, con siete dias de
      // margen— sigue igual y es el que de verdad mantiene !fk al dia; el
      // barrido solo rellena a los que no han escrito todavia.
      //
      // Se puede forzar con BARRIDO_INICIAL=ya en .env si hace falta.
      {
        const forzar = String(process.env.BARRIDO_INICIAL || '').toLowerCase() === 'ya';
        const edadSesion = (() => {
          try { return Date.now() - fs.statSync(path.join(AUTH_DIR, 'creds.json')).mtimeMs; }
          catch { return 0; }
        })();
        const sesionNueva = edadSesion < 24 * 3600 * 1000;
        if (forzar || !sesionNueva) {
          const arranque = setTimeout(() => {
            mapaDeGrupos()
              .then((mapa) => sweepAllGroups(sock, mapa))
              .catch(e => logger.warn(`pfpIndexer: barrido falló: ${e.message}`));
          }, forzar ? 0 : 30 * 60 * 1000);
          arranque.unref?.();
        } else {
          logger.info('pfpIndexer: barrido inicial omitido, la sesion es de hoy. Se indexa segun escriba la gente.');
        }
      }

      // Lista de solicitudes de entrada pendientes. Es lo único que permite
      // saber, cuando un admin mete a alguien, si lo estaba APROBANDO o lo
      // estaba añadiendo a dedo. Se sondea al conectar y cada pocos minutos,
      // porque WhatsApp no avisa de las aprobaciones y una solicitud puede
      // llevar semanas ahí parada.
      //
      // Lo que pasó mientras el bot no estaba no llegó por evento, y el repaso
      // se fía de la ficha en caché (ver metaDelRepaso): al reconectar se
      // relee la lista entera, una consulta, si la que hay tiene más de cinco
      // minutos.
      if (Date.now() - gruposTs > 5 * 60 * 1000) gruposTs = 0;
      // Antes, el @lid de cada número del dueño (ver aprenderLidsDeDueños): es
      // lo que deja al repaso reconocer a los números que casi no escriben.
      aprenderLidsDeDueños(sock)
        .then((r) => logger.info(`dueños: ${r.conocidos} de ${r.total} números con su @lid` + (r.aprendidos ? ` (${r.aprendidos} nuevos)` : '')))
        .catch((e) => logger.unaVez('aprender el @lid de los dueños', e))
        .then(() => sondearSolicitudes())
        .catch((e) => logger.unaVez('sondear solicitudes', e));
      if (!timerSolicitudes) {
        timerSolicitudes = setInterval(() => { sondearSolicitudes().catch((e) => logger.unaVez('sondear solicitudes', e)); }, INTERVALO_SOLICITUDES);
        timerSolicitudes.unref();
      }

      // La precisión del anti-empresa: el bot la mide solo, una vez al día, y
      // `npm run estado` la enseña. No sale en ningún grupo (dueño, 22 oct).
      require('./utils/precisionEmpresa').programar(() => sock);

      // Y cuánto espera la cola de salida (ver crearCola en utils/ritmo.js),
      // para `npm run estado`. Cada diez minutos, un fichero de una línea.
      if (!timerCola) {
        timerCola = setInterval(() => {
          atomicWriteJson(path.join(__dirname, '../data/colaSalida.json'), estadoCola())
            .catch((e) => logger.unaVez('cola de salida', e));
          // Y un latido para saber qué días ha estado en marcha enteros: con
          // medio día parado, la media por día no diría nada.
          if (sock && sock.ws?.isOpen !== false) consumo.latido();
        }, 10 * 60 * 1000);
        timerCola.unref();
      }

      // Precarga en idle de los comandos pesados (lazy en el dispatcher).
      // Uno cada 250 ms para no clavar el event loop de un golpe justo
      // después de conectar. Si un comando llega antes, lazyCmd lo carga igual.
      const pesados = [
        './commands/sticker', './commands/music', './commands/percent',
        './commands/aura', './commands/robo', './commands/roast',
        './commands/wingman', './commands/ship', './commands/activity',
        './commands/relevance',
      ];
      let iPre = 0;
      const preloadUno = () => {
        if (iPre >= pesados.length) return;
        try { require(pesados[iPre]); } catch (e) {
          logger.warn(`preload ${pesados[iPre]}: ${e.message}`);
        }
        iPre++;
        const t = setTimeout(preloadUno, 250);
        t.unref();
      };
      const tPre = setTimeout(preloadUno, 2500);
      tPre.unref();
    }
    // No hay rama para 'connecting': la que había estaba vacía y solo servía
    // para pagar una comprobación de disco (pathExists de creds.json) en cada
    // reconexión.
  });

  sock.ev.on('creds.update', saveCreds);

  // Alguien pide entrar / retira la petición / se la rechazan. WhatsApp NO
  // emite nada cuando se APRUEBA (RequestJoinAction solo tiene created, revoked
  // y rejected), y por eso hay que apuntar quién está esperando ANTES de que
  // entre: al llegar el alta ya es demasiado tarde para preguntarlo.
  sock.ev.on('group.join-request', ({ id, participant, participantPn, action }) => {
    const quien = participantPn || participant;
    if (!id || !quien) return;
    if (action === 'created') {
      notarSolicitud(id, quien).catch((e) => logger.unaVez('anotar solicitud', e));
      if (participant && participantPn) notarSolicitud(id, participant).catch(() => {});
      logger.info(`solicitud de entrada en ${id}: ${quien}`);

      // Y SI EL GRUPO TIENE AUTOACCEPT, SE APRUEBA AHORA, no en el sondeo.
      //
      // El sondeo va cada tres minutos y era la unica via: la primera solicitud
      // entraba (porque encender el modo vacia la cola en el momento) y la
      // siguiente se quedaba esperando, que es justo lo que se vio. Tres
      // minutos de espera para algo que WhatsApp avisa al instante.
      //
      // Se llama a aceptarPendientes en vez de aprobar el JID del evento: la
      // lista de solicitudes es la fuente autoritativa —de ahi sale el JID con
      // el formato que WhatsApp acepta— y es el camino que ya funciona. Fiarse
      // del JID del evento seria volver a adivinar el formato.
      //
      // El retardo junta las rafagas: cinco solicitudes de golpe son un solo
      // barrido en vez de cinco, y la lista ya las trae todas.
      //
      // TRESCIENTOS MILISEGUNDOS, NO MIL QUINIENTOS. El retardo esta para juntar
      // lo que llega junto, y lo que llega junto llega en el mismo instante: los
      // avisos de WhatsApp de una rafaga entran con milisegundos de diferencia,
      // no con segundos. Segundo y medio no juntaba mas solicitudes que
      // trescientos — lo unico que añadia era segundo y medio de espera para
      // quien esta mirando la pantalla del grupo.
      //
      // Y desde que la aprobacion va en UNA sola peticion con todos los jids
      // dentro (ver joinRequests.js), lo que venga despues del barrido no cuesta
      // una rafaga: cuesta otra peticion.
      solicitudNueva(id, [participant, participantPn]);
      if (isAutoAceptarEnabled(id)) barrerSolicitudes(id, 300);
    } else {
      // revocada o rechazada: ya no espera nada, así que si un admin la mete
      // más tarde sí es un alta a dedo.
      olvidarSolicitud(id, quien).catch(() => {});
      if (participant && participantPn) olvidarSolicitud(id, participant).catch(() => {});
    }
  });

  // Cosecha de hechos de cada cuenta que WhatsApp manda por su cuenta: si es
  // Business (!antiempresa) y si tiene foto o la ha quitado (!antifoto).
  //
  // De aqui SI se saca el nombre, y es la unica via que lo tiene listo antes de
  // que nadie hable. WhatsApp manda estos contactos en la sincronizacion
  // inicial, asi que la copia en gris del ranking sale con nombres desde el
  // primer minuto en vez de ir llenandose segun la gente escribe.
  //
  // De aqui se coge UNICAMENTE notify (el pushName). Lo que NO se coge, y es
  // deliberado, esta explicado abajo en el propio bucle.
  const guardarContactos = (lista) => {
    let n = 0;
    for (const c of (lista || [])) {
      // SOLO notify, que es el pushName: la etiqueta que esa persona se pone a
      // si misma y que WhatsApp ya enseña a todo el mundo.
      //
      // NO se toca c.name. Ese es el nombre de la LIBRETA de la cuenta a la que
      // esta enganchado el bot, o sea como tiene apuntado el dueño del telefono
      // a cada uno — y la gente se guarda entre si con el nombre real. Leerlo
      // era publicar en el grupo el nombre real de quien no lo ha dado nunca.
      //
      // Tampoco verifiedName: ese rotulo lleva el nombre fiscal de la cuenta.
      const nombre = c?.notify;
      // verifiedName solo lo lleva una cuenta de WhatsApp Business: prueba
      // directa, se apunta con su fecha (caduca a los 30 dias, nickStore.js).
      const biz = Boolean(c?.verifiedName);
      // imgUrl: null o 'removed' = sin foto; 'changed' o una url = con foto.
      const photo = c?.imgUrl === null || c?.imgUrl === 'removed' ? 'no'
                  : (typeof c?.imgUrl === 'string' && c.imgUrl) ? 'si' : undefined;
      // El nombre se anota bajo TODAS las formas conocidas de esa cuenta. En la
      // sincronizacion inicial los contactos llegan ANTES que el mapa
      // lid-telefono, asi que canonicalJid todavia no colapsa las dos formas en
      // una: guardar solo la que venga dejaria la ficha bajo una clave por la
      // que luego nadie pregunta.
      // recordName ya guarda bajo todas las formas que se le pasen, asi que va
      // una sola llamada con las tres.
      if (nombre) recordName([c.id, c.lid, c.phoneNumber], nombre).catch(() => {});
      if (!biz && !photo) continue;
      n++;
      for (const jid of [c.id, c.lid, c.phoneNumber]) {
        if (jid) recordFacts(jid, { photo, ...(biz ? { empresa: ['nombre verificado de negocio'] } : {}) }).catch(() => {});
      }
    }
    return n;
  };
  sock.ev.on('contacts.upsert', guardarContactos);
  sock.ev.on('contacts.update', guardarContactos);
  // Correspondencias LID <-> telefono directamente de WhatsApp.
  //
  // El bot ya deducia estas parejas de la metadata del grupo y del
  // participantPn de cada mensaje, pero eso solo cubre a quien aparece por ahi.
  // WhatsApp las manda de forma autoritativa (una a una por lid-mapping.update
  // y en lote dentro de la sincronizacion inicial), y de esta capa depende TODO
  // el bot: sin ella la misma persona figura como dos identidades distintas y
  // se parte su aura, su conteo de mensajes y hasta la deteccion del owner.
  const guardarMapeos = (lista) => {
    let n = 0;
    for (const m of (lista || [])) {
      if (!m?.lid || !m?.pn) continue;
      rememberMapping(m.lid, m.pn);
      n++;
    }
    return n;
  };
  sock.ev.on('lid-mapping.update', (m) => guardarMapeos([m]));
  sock.ev.on('messaging-history.set', ({ contacts, lidPnMappings }) => {
    const n = guardarContactos(contacts);
    const k = guardarMapeos(lidPnMappings);
    if (n) logger.info(`cuentas: ${n} fichas (business/foto) aprendidas de la sincronizacion de WhatsApp`);
    if (k) logger.info(`jid: ${k} correspondencias LID-teléfono aprendidas de WhatsApp`);
    // Se dice en voz alta porque es lo que decide si el top en gris sale con
    // nombres o con huecos, y no hay forma de verlo desde el grupo sin esperar
    // a que caiga un cooldown.
    logger.info(`nombres: ${cuantosNombres()} fichas para la copia en gris del ranking`);
  });

  // Group events: anti-business on join, anti-admin + notifications on promote/demote
// REINTENTO DE LO QUE NO SE PUDO COMPROBAR.
//
// En un join recien hecho la consulta de perfil falla mucho: WhatsApp acaba de
// mover a alguien y el IQ se pierde o vence. Antes eso salia como "no es
// Business" y la cuenta se quedaba dentro para siempre.
//
// Dos reintentos, a los 5 y a los 30 segundos. No es un bucle: si a los treinta
// sigue sin saberse, se abandona y lo recoge la guarda del primer mensaje, que
// tiene mas informacion (el mensaje trae su telefono aunque el grupo lo oculte).
//
// Se ficha ANTES de echar por lo mismo que en el join: si el kick falla, la
// prueba tiene que sobrevivir.
//
// Y SI LO QUE FALTA ES CUPO, NO SE REINTENTA (22 dic): no se ha llegado a
// preguntar, y a los treinta segundos tampoco habra. Con SIN_REINTENTO se deja
// ya para su primer mensaje.
const ESPERAS_EMPRESA = [5000, 30000];
const SIN_REINTENTO = ESPERAS_EMPRESA.length;
function reintentarBusiness(_sockAlJoin, groupJid, kickId, phoneJid, intento = 0) {
  if (intento >= SIN_REINTENTO) {
    // INFO y no WARN: en un grupo con mucho alta pasa decenas de veces al dia y
    // es lo previsto (lo recoge la guarda del primer mensaje). En WARN tapaba
    // los avisos de verdad: el 10 oct eran 30 de las 40 ultimas lineas.
    logger.info(`Anti-empresa: ${kickId} en ${groupJid} sigue sin poder comprobarse; queda para el primer mensaje`);
    return;
  }
  setTimeout(async () => {
    // El socket del join puede estar muerto: scheduleReconnect lo cierra.
    // `sock` es el del módulo, el vivo. Si ya no hay o el modo se apagó, se deja.
    if (!sock) return;
    if (!isAntiBusinessEnabled(groupJid)) return;
    try {
      const ev = await businessEvidence(sock, phoneJid, { propia: true, fondo: true });
      if (ev.estado === 'desconocido') return reintentarBusiness(sock, groupJid, kickId, phoneJid, ev.tope ? SIN_REINTENTO : intento + 1);
      if (ev.estado !== 'biz') {
        // Lo dice ahora su perfil: una ficha de antes, si la hubiera, se va.
        for (const forma of new Set([kickId, phoneJid])) await recordFacts(forma, { empresa: false }).catch(() => {});
        return;
      }

      for (const forma of new Set([kickId, phoneJid])) await recordFacts(forma, { empresa: ev.fields }).catch(() => {});

      const meta = await withTimeout(sock.groupMetadata(groupJid), TOPE_RED).catch(() => null);
      // El aviso primero y después fuera, como en !kick (dueño, 13 dic).
      const fuera = await avisarYEchar(sock, groupJid, kickId, {
        text: `*Anti-empresa:* @${kickId.split('@')[0]} es cuenta de WhatsApp Business. Expulsada y vetada.${pullaExpulsion('EMPRESA', groupJid)}`,
        mentions: [kickId],
      }, () => aplicarAUno(sock, groupJid, kickId, 'remove', meta, { urgente: true }), { meta });
      if (!fuera) return logger.warn(`Anti-empresa: kick rechazado para ${kickId} en ${groupJid}`);
      borrarSpamReciente(sock, groupJid, kickId).catch(() => {});

      await banAccount(allForms(kickId, meta), `cuenta business al entrar en ${groupJid} (${ev.fields.join(', ')})`, 'auto').catch(() => {});
    } catch (e) {
      logger.warn(`Anti-empresa: reintento fallo para ${kickId}: ${e.message}`);
    }
  }, ESPERAS_EMPRESA[intento]).unref?.();
}

  sock.ev.on('group-participants.update', async ({ id: groupJid, author, authorPn, participants, action }) => {
    // Quien mueve gente viene con sus DOS identidades. Se aprovecha para atar la
    // pareja lid↔telefono, que es lo que hace que una ficha guardada bajo una
    // forma se encuentre preguntando por la otra. Lo hace rememberMapping, que
    // es el sitio donde vive ese mapa; recordName solo guarda nombres.
    if (author && authorPn) rememberMapping(author, authorPn);
    // La ficha que ya hubiera, ANTES de tirarla: con ella se reconoce al tier
    // dueño sin esperar a releer el grupo (ver reponerDueñosYa).
    const metaPrevia = action === 'demote' ? peekGroupMeta(groupJid) : null;
    // Any participant change invalidates the cached metadata for that group —
    // otherwise commands run within 30s of a join/kick see stale member lists.
    invalidateGroupMeta(groupJid);

    // Bot detection covers both phone JID (older groups) and LID (newer groups).
    // botIds is precomputed at 'connection: open' to skip the rebuild per event.
    const isBotJid = (jid) => {
      if (!jid) return false;
      const base = String(jid).split('@')[0].split(':')[0];
      if (botIds) return botIds.has(base);
      // ─── Y SI TODAVIA NO ESTA CONSTRUIDO, SE MIRA LA SESION ──────────────
      //
      // `botIds` se rellena en 'connection: open' y se pone a null en CADA
      // reconexion. En esa ventana esto devolvia false para todo, o sea que un
      // movimiento del PROPIO bot se leia como de otro: se anunciaba en el
      // grupo «fulano ha dado admin a X» con el fulano siendo el bot, que es
      // justo lo que el tier dueño no hace. Y el anti-admin lo trataba como un
      // cambio ajeno, o sea que el bot podia ir a revertirse a si mismo.
      //
      // Falla hacia el lado equivocado: no reconocerse cuesta ruido en el grupo
      // y una reversion absurda; reconocerse de mas no cuesta nada, porque lo
      // unico que hay al otro lado es la sesion del propio bot.
      return [sock.user?.id, sock.user?.lid].filter(Boolean)
        .some((j) => String(j).split('@')[0].split(':')[0] === base);
    };

    // QUIÉN ES CADA UNO, ANTES DE JUZGAR A NADIE (27 dic). El evento trae a veces
    // las dos formas de cada persona y a veces solo un @lid. Si el mapa no lo
    // sabe, se mira en la sesión (una lectura local, nunca a WhatsApp): un
    // número del tier dueño que llegara solo con su @lid pasaba por un admin
    // cualquiera, y el anti-admin le quitaba el mando por dar admin, o el
    // anti-empresa lo echaba al entrar. A quien ya se conoce no se le mira, así
    // que lo de abajo sigue siendo lo primero del evento.
    for (const p of (participants || [])) {
      if (p?.phoneNumber) rememberMapping(p.id, p.phoneNumber);
      if (p?.lid) rememberMapping(p.lid, p.id);
    }
    const sinConocer = [author, ...(participants || []).map((p) => (typeof p === 'string' ? p : p?.id))]
      .filter((j) => j && faltaConocer(sock, j));
    if (sinConocer.length) await Promise.all(sinConocer.map((j) => conocerLid(sock, j)));

    // Lo primero de todo: al tier dueño degradado se le devuelve el admin ya.
    const reposicionDueños = action === 'demote' && !isBotJid(author)
      ? reponerDueñosYa(groupJid, dueñosDelEvento(participants, metaPrevia, isBotJid), metaPrevia)
        .catch((e) => { logger.unaVez('admin del dueño al momento', e); return { pedidos: [], ok: [] }; })
      : null;
    // Lo que ya salió al momento: quien siga sin admin se pide después.
    const yaRepuestos = async () => (reposicionDueños ? (await reposicionDueños).ok : []);

    // Fetch fresh metadata so isOwner() can resolve the author via the group's
    // participant list. Without it, owner/co-owner checks fall back to the
    // global LID cache only, and a co-owner whose LID hasn't been seen yet (e.g.
    // right after a restart) would have their legit promote/add wrongly reverted
    // by anti-admin. Null on failure → same cache-only behavior as before.
    const meta = await getGroupMeta(sock, groupJid).catch(() => null);

    // Newer Baileys emits participants as objects { id, phoneNumber, lid, admin, ... }.
    // Older versions used plain JID strings. Normalize to an array of JID strings.
    const partJids = (participants || [])
      .map(p => (typeof p === 'string' ? p : p?.id))
      .filter(Boolean);

    // ¿Es del owner tier? Se miran las DOS formas que trae el evento.
    //
    // Baileys entrega `authorPn` junto a `author` en cada cambio de participantes
    // (Types/Events.d.ts), igual que hace con las solicitudes de entrada. Mirar
    // solo `author` dejaba al owner comprobado en una sola forma: si venía como
    // @lid sin mapear, el bot lo trataba como a un miembro cualquiera.
    const esOwnerAmplio = (a, aPn, m) =>
      Boolean((a && isOwner(a, false, m)) || (aPn && isOwner(aPn, false, m)));

    // Anti-business: kick WhatsApp Business accounts that just joined.
    // Parallel check across all new joiners — keeps response time flat when
    // multiple users join at once via group link.
    if (action === 'add') {
      const fromBot = isBotJid(author);
      const authorTag = author ? `@${String(author).split('@')[0]}` : 'Alguien';

      // Anti-fake: lista negra y huella de fotos sobre cada entrada.
      // No bloquea al resto de handlers — sus fallos se registran y ya.
      guardOnJoin(sock, groupJid, (participants || []).filter(p => {
        const id = typeof p === 'string' ? p : p?.id;
        return id && !isBotJid(id);
      }), meta).catch(e => logger.warn(`anti-fake guard: ${e.message}`));

      // Historial de huellas automático: indexa la foto de cada entrante aunque
      // el anti-fake esté apagado (el guard de arriba solo actúa si está ON). Y
      // con él encendido, no: la acaba de pedir él y la deja indexada. Eran dos
      // consultas por la misma foto en el mismo segundo (22 dic).
      if (!isAntiFakeEnabled(groupJid)) for (const p of (participants || [])) {
        const id = typeof p === 'string' ? p : p?.id;
        if (id && !isBotJid(id)) maybeIndex(sock, id, groupJid);
      }

      if (isAntiBusinessEnabled(groupJid)) {
        // Need both forms per joiner:
        //  - kickId: what we pass to groupParticipantsUpdate('remove') and to mentions
        //  - phoneJid: what getBusinessProfile actually accepts (LIDs aren't supported)
        const candidates = [];
        for (const p of (participants || [])) {
          const obj = typeof p === 'string' ? { id: p } : p;
          if (!obj?.id || isBotJid(obj.id)) continue;
          // El owner tier NUNCA se auto-expulsa por anti-empresa (protegido como
          // en el resto de la moderación; al dueño no le toca ningún comando).
          // Ni el guardián, aunque su número sea de WhatsApp Business.
          if ([obj.id, obj.lid, obj.phoneNumber].filter(Boolean)
            .some((f) => isOwner(f, false, meta) || esGuardian(f, meta))) continue;
          // getBusinessProfile NO acepta LIDs, asi que hace falta el telefono.
          // Antes, si el evento traia al recien llegado solo como @lid (lo
          // normal en un grupo LID: los participantes del EVENTO llegan como
          // cadenas sueltas, sin phoneNumber), este `continue` lo descartaba en
          // silencio y el anti-empresa NUNCA se ejecutaba sobre el. De ahi que
          // entraran cuentas Business sin que el bot hiciera nada.
          //
          // canonicalJid resuelve el @lid a telefono con el mapa aprendido de
          // la metadata y de los propios mensajes, que es justo el dato que
          // faltaba.
          const canon = canonicalJid(obj.id);
          const phoneJid = obj.phoneNumber
            || (obj.id.endsWith('@s.whatsapp.net') ? obj.id : null)
            || (canon?.endsWith('@s.whatsapp.net') ? canon : null);
          // SIN TELEFONO YA NO SE DESCARTA. Aqui habia un `continue` que dejaba
          // dentro a cualquiera que llegara solo como @lid con el mapa frio —
          // justo lo que pasa en un grupo LID recien reiniciado el bot. Ahora
          // entra igual en la lista: la prueba observada (getMemberFacts) NO
          // necesita telefono, y solo la consulta de perfil lo pide.
          if (!phoneJid) {
            logger.info(`Anti-empresa: ${obj.id} sin telefono en el evento; se busca en la sesion`);
          }
          candidates.push({ kickId: obj.id, phoneJid, participante: obj });
        }

        await Promise.all(candidates.map(async ({ kickId, phoneJid, participante }) => {
          // LA ENTRADA MIRA LO MISMO QUE EL SCAN Y QUE LA GUARDA DE MENSAJES:
          // el perfil de hoy y, si no se puede preguntar, la ficha de este mes.
          const facts = await getMemberFacts([
            kickId, phoneJid, participante?.id, participante?.lid, participante?.phoneNumber,
          ]).catch(() => null);
          // EL PERFIL DE HOY MANDA SOBRE LA FICHA. La ficha (de este mes) solo
          // decide cuando no se puede preguntar: sin telefono, o si la consulta
          // no contesta. Con telefono se mira el perfil: quien ha dejado la app
          // Business es una cuenta normal, y echarla por una ficha vieja era lo
          // que el dueño veia como «expulsa cuentas que no lo son».
          let biz = false;
          let evidencia = [];
          let deFicha = false;
          const porFicha = () => {
            if (!facts?.empresa) return false;
            biz = true;
            deFicha = true;
            evidencia = facts.empresa.campos;
            return true;
          };
          // Comprobada como cuenta normal esta semana: no se vuelve a
          // preguntar (1 nov). Quien entra y sale varias veces costaba una
          // consulta de perfil por entrada.
          if (!facts?.empresa && facts?.normal && Date.now() - facts.normal < PERFIL_NORMAL_VALE_MS) return;
          // Sin telefono en el evento ni en el mapa, se le pregunta a la sesion.
          if (!phoneJid) phoneJid = await resolverLid(sock, kickId).catch(() => null);
          // Y CON EL TELÉFONO EN LA MANO SE VUELVE A PREGUNTAR SI ES DEL TIER
          // DUEÑO (27 dic): arriba se miró solo con el @lid.
          if (phoneJid && (isOwner(phoneJid, false, meta) || esGuardian(phoneJid, meta))) return;
          if (!phoneJid) porFicha();

          // PRIMERO, EN LOTE Y SIN GASTAR EL CUPO DE PERFILES (9 nov). El dueño:
          // «no mola que ya no banee antes de que escriban». Con el cupo de
          // perfiles bajado, a casi nadie se le podía mirar al entrar. La
          // consulta en lote (utils/empresaLote.js) junta a todos los que
          // entran en unos segundos y pregunta por su nombre de empresa
          // verificado, que solo tiene una cuenta Business.
          // Y con el @lid si no hay teléfono (13 nov): la consulta en lote lo
          // acepta, y antes quien entraba sin teléfono conocido no se miraba.
          const paraLote = phoneJid || (String(kickId).endsWith('@lid') ? kickId : null);
          if (!biz && paraLote) {
            const lote = await revisarEnLote(sock, paraLote).catch(() => null);
            if (lote?.estado === 'biz') {
              biz = true;
              evidencia = [`nombre de empresa verificado${lote.nombre ? ` «${lote.nombre}»` : ''} al entrar`];
            } else if (lote?.estado === 'sin-nombre') {
              // WhatsApp contesta que no lleva nombre de empresa: no se gasta
              // el perfil al entrar. Si escribe, lo mira la guarda de mensajes.
              return;
            }
            // 'desconocido' (sin cupo, sin respuesta): sigue el camino de antes.
          }

          // businessEvidence, NO isBusiness. Y la diferencia es todo el asunto:
          // isBusiness() aplana los tres estados a un si/no, asi que un IQ que
          // vence o un @lid sin telefono salian como `false` — o sea, como
          // cuenta personal, adentro y a otra cosa. El propio businessCheck.js
          // avisa de no usarlo para decidir una expulsion, y el join lo usaba.
          if (!biz && phoneJid) {
            let ev;
            try {
              ev = await businessEvidence(sock, phoneJid, { propia: true, fondo: true });
            } catch (err) {
              logger.warn(`Anti-empresa: chequeo fallo para ${phoneJid}: ${err.message}`);
              ev = { estado: 'desconocido', fields: [] };
            }
            if (ev.estado === 'biz') { biz = true; evidencia = ev.fields; }
            else if (ev.estado === 'personal') {
              // Lo dice ahora su perfil: una ficha de antes, si la hubiera, se va.
              for (const forma of new Set([kickId, phoneJid])) await recordFacts(forma, { empresa: false }).catch(() => {});
            } else if (ev.estado === 'desconocido' && !porFicha()) {
              // NO SE DEJA PASAR LO QUE NO SE SABE. Se reintenta a los 5 y a
              // los 30 segundos: en un join recien hecho la consulta de perfil
              // falla mucho, y treinta segundos despues suele ir. Si sigue sin
              // saberse, la guarda del primer mensaje lo recoge.
              reintentarBusiness(sock, groupJid, kickId, phoneJid, ev.tope ? SIN_REINTENTO : 0);
              return;
            }
          }
          if (!biz) return;

          // SE FICHA ANTES DE ECHAR. Si el kick falla —el bot no es admin, o
          // WhatsApp lo rechaza— la prueba tiene que quedar guardada igual: si
          // no, el mensaje siguiente de esa cuenta no se entera de nada y hay
          // que volver a descubrirlo desde cero.
          //
          // Solo lo que se acaba de comprobar: echar por la ficha no la renueva,
          // o no caducaria nunca sin que nadie volviera a mirar el perfil.
          if (!deFicha) {
            for (const forma of new Set([kickId, phoneJid].filter(Boolean))) await recordFacts(forma, { empresa: evidencia }).catch(() => {});
          }

          try {
            // WhatsApp responde por participante. Sin mirarlo, el bot anunciaba
            // expulsiones que el servidor había rechazado y la cuenta seguía dentro.
            //
            // URGENTE (13 nov): el dueño la quiere fuera antes de que escriba,
            // y la expulsión esperaba su turno detrás de cualquier otra. Sale
            // ya; sigue contando para el tope.
            // El aviso primero y después fuera, como en !kick (dueño, 13 dic).
            const num = kickId.split('@')[0];
            const fuera = await avisarYEchar(sock, groupJid, kickId, {
              text: `*Anti-empresa:* @${num} es cuenta de WhatsApp Business. Expulsada y vetada.${pullaExpulsion('EMPRESA', groupJid)}`,
              mentions: [kickId],
            }, () => aplicarAUno(sock, groupJid, kickId, 'remove', meta, { urgente: true }), { meta });
            if (!fuera) {
              logger.warn(`Anti-empresa: kick rechazado para ${kickId} en ${groupJid}`);
              return;
            }
            // Y LO QUE HAYA SOLTADO EN ESOS SEGUNDOS SE VA CON ELLA (13 nov),
            // como cuando se la pilla escribiendo.
            borrarSpamReciente(sock, groupJid, kickId)
              .then((n) => { if (n) logger.info(`Anti-empresa: borrados ${n} mensaje(s) de ${kickId} en ${groupJid} al echarla`); })
              .catch(() => {});
            // Y SE VETA, igual que hace la guarda de mensajes. Sin esto era una
            // puerta giratoria: con el enlace del grupo vuelve a entrar y hay
            // que echarlo otra vez, y otra.
            await banAccount(allForms(kickId, meta), `cuenta business al entrar en ${groupJid} (${evidencia.join(', ') || 'perfil'})`, 'auto').catch(() => {});
          } catch (err) {
            logger.warn(`Anti-empresa: kick fallo para ${kickId} en ${groupJid} (¿bot no es admin?): ${err.message}`);
          }
        }));
      }

      // ─── Meter gente a dedo: se le quita el admin y se le veta ────────────
      //
      // Esto estuvo puesto, se quitó, y VUELVE CON UNA DIFERENCIA QUE ES TODO EL
      // ASUNTO. Se quitó porque el evento de participantes no dice POR QUÉ entró
      // alguien: Baileys mete en el mismo `action: 'add'` el alta a dedo, la
      // entrada por enlace y la aprobación de una solicitud. Con eso, el bot
      // castigaba a una admin por aprobar solicitudes, que es justo para lo que
      // se da admin. Sancionar sobre una suposición irreversible no valía.
      //
      // El motivo sí existe, solo que viaja aparte: en el messageStubType del
      // mensaje de sistema (27 a dedo · 31 enlace · 71 solicitud aprobada). Ya se
      // venía anotando en utils/joinReason.js, solo que nadie lo leía. Aquí se
      // lee y se espera, porque el evento de participantes suele llegar ANTES
      // que el stub.
      //
      // La regla es estricta a propósito: solo se sanciona con un 27 confirmado.
      // Si el stub no llega a tiempo, motivoDelAlta devuelve null y eso es "no se
      // sabe", NUNCA "fue a dedo". Preferir el falso negativo es obligatorio
      // cuando el castigo es perder el admin y quedar vetado.
      if (!fromBot && author && !esOwnerAmplio(author, authorPn, meta) && isAntiAdminEnabled(groupJid)) {
        const metidos = (participants || [])
          .map(p => (typeof p === 'string' ? { id: p } : p))
          .filter(o => o?.id && !isBotJid(o.id) && !sameUser(o.id, author))
          .map(o => o.id);

        if (metidos.length) {
          // Basta con uno a dedo para que la sanción caiga: quien mete a cinco a
          // la vez no se libra porque una de las altas fuera una solicitud.
          const motivos = await Promise.all(
            metidos.map(id => motivoDelAlta(groupJid, id).catch(() => null))
          );
          // UNO A UNO, no en bloque. Antes bastaba con que una de las altas
          // fuera a dedo para castigar TODAS, asi que si un admin aceptaba dos
          // solicitudes y ademas metia a alguien, los tres se iban fuera.
          // Ahora cada alta responde de si misma y solo cae la que viene con un
          // 27 confirmado; el null (el stub no llego) sigue siendo "no se sabe"
          // y no sanciona nunca.
          // SEGUNDA RED, INDEPENDIENTE DEL STUB. El bot ya apuntaba quien tenia
          // una solicitud pendiente —se hace en group.join-request, y el propio
          // comentario de alli dice que se apunta "antes de que entre" porque
          // al llegar el alta ya es tarde para preguntarlo—, pero NADIE lo
          // consultaba nunca. La lista se mantenia para nada.
          //
          // Aqui vale su peso en oro: si el que entra estaba esperando en la
          // cola, su alta fue una APROBACION, diga lo que diga el stub. Y esa
          // es justo la confusion que ha baneado admins dos veces. Dos senyales
          // que no dependen la una de la otra: para sancionar tienen que estar
          // las dos de acuerdo.
          const pendientes = await Promise.all(
            metidos.map(id => estabaPendiente(groupJid, allForms(id, meta)).catch(() => false))
          );
          // Sin saber qué había en la cola no se castiga: un 27 llega igual al
          // aprobar una solicitud que al meter a dedo, y ese falso positivo ya
          // baneó admins.
          //
          // Pero "no se sabe" no es lo mismo que "no hay cola". Con el sondeo
          // prohibido y el bot de admin, el grupo sencillamente no pide
          // aprobación: ahí no existe cola y el alta es a dedo por definición.
          // Mirando solo el sondeo, la sanción se quedaba apagada para siempre
          // justo en esos grupos — ver colaConocida.
          if (!colaConocida(groupJid, isBotAdmin(sock, meta))) {
            logger.info(
              `alta en ${groupJid}: no puedo saber qué había en la cola de solicitudes; no se sanciona a ${author}.`);
          } else {
            const aDedo = metidos.filter((_, i) => motivos[i] === ALTA_ADD && !pendientes[i]);
            const perdonados = metidos.filter((_, i) => pendientes[i]);
            if (perdonados.length) {
              logger.info(
                `alta en ${groupJid}: ${perdonados.join(', ')} estaban en la cola de ` +
                `solicitudes, asi que fue una aprobacion. No se sanciona a ${author}.`);
            }

            if (!aDedo.length) {
              logger.info(
                `alta en ${groupJid}: ${author} metió a ${metidos.join(', ')}; ` +
                `motivos ${JSON.stringify(motivos)}. No se sanciona.`);
            } else {
              sancionarPorAñadir(sock, groupJid, author, meta, aDedo)
                .catch(e => logger.warn(`anti-admin (añadir): ${e.message}`));
            }
          }
        }
      }

      return;
    }

    // ─── Han echado a alguien del tier owner ───────────────────────────────
    //
    // Esto NO depende del interruptor de anti-admin, igual que el bot tampoco
    // se deja expulsar a sí mismo ni deja que !kick toque al owner. Que un
    // admin normal eche al dueño es un ataque a la cadena de mando del propio
    // bot, y ahí no hay ajuste que valga.
    //
    // Se le degrada a él y se intenta devolver al owner. El degradado es solo
    // eso: se le quita el admin, no se le banea ni se le echa.
    // ─── UN ADMIN VACIANDO EL GRUPO SE QUEDA SIN RANGO ────────────────────
    //
    // Lo pidio el dueño: a la quinta expulsion en menos de cinco minutos, se
    // le quita el admin. Es la unica guarda del bot que protege contra alguien
    // de DENTRO — un admin al que le han robado la cuenta, o uno que se enfada y
    // decide vaciar el grupo. En los dos casos el daño se hace en menos de un
    // minuto y a mano no se llega.
    //
    // Se cuentan las EXPULSIONES, no los eventos: WhatsApp manda uno solo cuando
    // se echa a varios de golpe, asi que contar eventos dejaria pasar justo el
    // caso que esto para — al que selecciona a veinte y le da una vez.
    //
    // El tier dueño y el propio bot quedan fuera: el dueño limpia el grupo
    // cuando quiere, y las expulsiones del bot son suyas (antilink, antifake) y
    // contarlas seria que el bot se degradara a si mismo.
    //
    // Va ANTES del bloque de abajo a proposito. Ese solo salta si el expulsado
    // es del tier dueño; una purga de miembros normales no lo despierta, que es
    // exactamente el agujero.
    if (action === 'remove') {
      const { actuar, total } = decidirPurga({
        groupJid,
        autor: author,
        cuantas: partJids.length,
        esBot: isBotJid(author),
        esDelDueno: esOwnerAmplio(author, authorPn, meta),
      });
      if (actuar) {
        const quitado = await aplicarAUno(sock, groupJid, author, 'demote', meta);
        const tag = `@${String(author).split('@')[0]}`;
        logger.warn(`purga: ${author} echo a ${total} en ${groupJid}; degradado: ${quitado ? 'si' : 'NO'}`);
        sock.sendMessage(groupJid, {
          // Si el degradado no salio —el bot no es admin, o el otro es el
          // creador del grupo, al que WhatsApp no deja tocar— NO se dice que se
          // le ha quitado el rango. Anunciar un castigo que no ha ocurrido es el
          // fallo que ya se corrigio en las expulsiones y en el antilink.
          text: quitado
            ? `${tag} ${pickFresh(PURGA_ADMIN, `purga|${groupJid}`)}`
            : `${tag} acaba de echar a ${total} personas de golpe. Quitadle el admin ya, antes de que siga.`,
          mentions: [author],
        }).catch(() => {});
      }
    }

    if (action === 'remove' && author && !isBotJid(author) && !esOwnerAmplio(author, authorPn, meta)) {
      // Se miran TODAS las formas del expulsado, no solo su id.
      //
      // Aquí es donde más falta hace: al expulsarle ya NO figura en la metadata,
      // así que el índice de participantes no puede resolver sus otras formas y
      // isOwner se queda con la caché global. Si su id vino como @lid y ese LID
      // aún no estaba mapeado, el owner quedaba sin reconocer y el bot no movía
      // un dedo. El propio evento trae el phoneNumber, que sí casa con config.
      const echados = (participants || [])
        .map(p => (typeof p === 'string' ? { id: p } : p))
        .filter(o => o?.id && !isBotJid(o.id))
        .filter(o => [o.id, o.lid, o.phoneNumber].filter(Boolean)
          .some(f => isOwner(f, false, meta)));
      if (echados.length) {
        for (const o of echados) {
          if (o.id?.endsWith?.('@lid') && o.phoneNumber) rememberMapping(o.id, o.phoneNumber);
          else if (o.lid && o.phoneNumber) rememberMapping(o.lid, o.phoneNumber);
          else if (o.lid && o.id && !String(o.id).endsWith('@lid')) rememberMapping(o.lid, o.id);
        }
        const autorTag = `@${String(author).split('@')[0]}`;
        const menciones = [author, ...echados.map(o => o.id)];

        // Primero el degradado: es lo único que depende solo del bot y sale
        // siempre, aunque el re-alta se tuerza.
        const degradado = await aplicarAUno(sock, groupJid, author, 'demote', meta);
        if (!degradado) logger.warn(`Owner echado: no pude degradar a ${author} en ${groupJid}`);

        const vueltos = [];
        const sinAdmin = [];
        const invitados = [];
        const fallidos = [];
        for (const o of echados) {
          // WhatsApp add quiere el teléfono. El evento trae lid + phoneNumber;
          // `o.id` en un grupo LID es el @lid y el alta falla. El expulsado
          // YA no está en meta, así que formasDe tampoco puede recuperarlo.
          const victima = o.phoneNumber
            || (String(o.id).endsWith('@s.whatsapp.net') ? o.id : null)
            || o.id;
          const metaAlta = {
            ...(meta || {}),
            participants: [
              ...(meta?.participants || []),
              { id: o.id, lid: o.lid, phoneNumber: o.phoneNumber },
            ],
          };
          // El alta necesita el codigo exacto: un 403 significa "tiene la
          // privacidad activa" y se le manda invitacion, que no es lo mismo que
          // un fallo. Por eso aqui se mira `fallidos`, no solo `ok`.
          const rAlta = await aplicarParticipantes(sock, groupJid, [victima], 'add', metaAlta);
          if (rAlta.error) logger.warn(`Owner echado: alta fallida de ${victima} en ${groupJid}: ${rAlta.error}`);
          const estado = rAlta.ok.length ? '200' : String(rAlta.fallidos[0]?.status ?? '');

          if (estado === '200') {
            // Vuelve con el admin que tenía. El evento de promote lo firma el
            // bot, así que el propio anti-admin no lo revierte.
            //
            // Se comprueba el resultado en vez de lanzarlo y olvidarse: el aviso
            // afirma que vuelve CON su admin, y decirlo sin haberlo verificado
            // es exactamente el tipo de mentira que el resto del bot ya no dice.
            const conAdmin = await aplicarAUno(sock, groupJid, victima, 'promote', meta);
            if (!conAdmin) logger.warn(`Owner echado: no pude devolverle el admin a ${victima}`);
            (conAdmin ? vueltos : sinAdmin).push(victima);
            continue;
          }

          // Privacidad activa: WhatsApp rechaza el alta pero devuelve dentro
          // del nodo la solicitud de invitación, que es justo lo que manda la
          // app oficial cuando no puede añadirte directamente.
          // getBinaryNodeChild de Baileys, no un find a mano: el `content` de un
          // nodo binario puede ser un array, una cadena o bytes, y hacer .find
          // sobre una cadena reventaría.
          //
          // `fila` no existía en este ámbito: aplicarParticipantes no devolvía
          // las filas crudas y `fila?.content` era un ReferenceError en strict
          // mode. Eso tumba el revert entero — el owner se queda fuera y ni
          // entra en `fallidos`. Las filas van ahora en rAlta.filas.
          const filas = rAlta.filas || [];
          const formas = formasDe(victima, metaAlta);
          const fila = filas.find(r => r?.jid && formas.some(f => sameUser(f, r.jid)))
            || (filas.length === 1 ? filas[0] : null);
          const pedido = fila?.content ? getBinaryNodeChild(fila.content, 'add_request') : null;
          const code = pedido?.attrs?.code;
          if (code) {
            try {
              await sock.sendMessage(victima, {
                groupInvite: {
                  inviteCode: code,
                  inviteExpiration: Number(pedido.attrs.expiration) || 0,
                  jid: groupJid,
                  subject: meta?.subject || 'el grupo',
                  text: 'Te han sacado del grupo. Aquí tienes la invitación para volver.',
                },
              });
              invitados.push(victima);
              continue;
            } catch (err) {
              logger.warn(`Owner echado: invitación fallida a ${victima}: ${err.message}`);
            }
          }
          fallidos.push(victima);
        }

        const lista = (a) => a.map(j => `@${j.split('@')[0]}`).join(', ');
        // El aviso NO dice a quién se echó ni por qué se revierte: nombrar el
        // rango aquí era señalar en público quién manda en el bot. Se cuenta
        // solo lo que el bot hizo, igual que el anti-admin corriente.
        const partes = ['*Expulsión revertida.*'];
        if (vueltos.length)   partes.push(`${lista(vueltos)} está de vuelta con su admin.`);
        if (sinAdmin.length)  partes.push(`${lista(sinAdmin)} está de vuelta, pero sin admin: dádselo vosotros.`);
        if (invitados.length) partes.push(`${lista(invitados)} tiene la privacidad activa: le he mandado la invitación por privado.`);
        if (fallidos.length)  partes.push(`Falta ${lista(fallidos)}: metedlo vosotros.`);
        partes.push(degradado
          ? `${autorTag} se queda sin admin.`
          : `Quitadle el admin a ${autorTag}, que lo sigue teniendo.`);

        sock.sendMessage(groupJid, { text: partes.join('\n'), mentions: menciones }).catch(() => {});
      }
      return;
    }

    if (action !== 'promote' && action !== 'demote') return;

    // EL GUARDIAN CUENTA COMO EL BOT. Repone el admin del bot y, cuando el bot
    // no esta, revierte lo que haria el anti-admin (ver src/guardian.js). Si el
    // bot leyera eso como el movimiento de un admin cualquiera, con !antiadmin
    // encendido le quitaria el admin al guardian por habersela devuelto, o
    // desharia su reversion: los dos defensores peleandose entre ellos.
    const autorEsGuardian = [author, authorPn].some((a) => esGuardian(a, meta));
    const fromBot = isBotJid(author) || autorEsGuardian;

    // Promueve o degrada y devuelve A QUIÉN se le hizo DE VERDAD.
    //
    // WhatsApp contesta por participante y puede rechazar a unos y aceptar a
    // otros sin lanzar ninguna excepción: devuelve el array con el status de
    // cada uno. Los tres reverts de aquí abajo lo ignoraban y daban por hecho
    // que "no ha petado" significaba "hecho", así que el bot anunciaba
    // reversiones que el servidor había rechazado — el atacante conservaba el
    // admin y el grupo leía que se le había quitado.
    //
    // El anti-empresa y el bloque del owner echado de este mismo fichero ya
    // miraban el status. Esto pone a los tres reverts en el mismo criterio.
    //
    // Y ya NO se asume el 200 cuando falta la fila. Aqui ponia que asumir el
    // fallo llenaria el chat de "no he podido" falsos, y era verdad mientras la
    // fila se buscaba comparando digitos: se pide por telefono, WhatsApp
    // contesta por @lid y no encontraba ninguna. El contrato unico cruza las
    // dos formas por la metadata, asi que "sin fila" pasa a ser raro de verdad
    // y ya se puede tratar como lo que es: no confirmado.
    const cambiarRango = async (jids, accion, urgente = false) => {
      if (!jids.length) return [];
      const r = await aplicarParticipantes(sock, groupJid, jids, accion, meta, { urgente });
      if (r.error) logger.warn(`anti-admin: ${accion} fallo en ${groupJid}: ${r.error}`);
      return r.ok;
    };
    const tags = (a) => a.map(j => `@${j.split('@')[0]}`).join(', ');

    const targets = partJids.map(jid => `@${jid.split('@')[0]}`).join(', ');
    const authorTag = author ? `@${String(author).split('@')[0]}` : 'Alguien';

    // LO QUE DICE EL ANTI-ADMIN AL DESHACER UNA DEGRADACION. Una sola función
    // porque sale en dos ramas, la de cualquier admin y la del tier dueño, y
    // tiene que leerse igual en las dos. Si no se hizo nada, no se dice nada.
    const anunciarReversion = (repuestos, sinReponer, castigado) => {
      if (!repuestos.length && !castigado) return;
      const parts = [`*Anti-admin: acción revertida.*`, `${authorTag} intentó quitar admin a ${targets}.`];
      const recupera = repuestos.length === 1 ? 'recupera' : 'recuperan';
      if (repuestos.length && castigado) parts.push(`${tags(repuestos)} ${recupera} el admin y ${authorTag} lo pierde.`);
      else if (repuestos.length)         parts.push(`${tags(repuestos)} ${recupera} el admin.`);
      else                               parts.push(`${authorTag} ha sido degradado.`);
      if (sinReponer.length && repuestos.length) parts.push(`Falta devolvérselo a ${tags(sinReponer)}: hacedlo vosotros.`);
      sock.sendMessage(groupJid, {
        text: parts.join('\n'),
        mentions: [...partJids, ...(author ? [author] : [])],
      }).catch(() => {});
    };

    // Si al BOT le acaban de dar admin aquí, este grupo pasa de "forbidden" a
    // legible: se levanta el freno del sondeo en vez de esperar las seis horas.
    if (action === 'promote' && partJids.some(isBotJid)) reactivarSondeo(groupJid);

    // ─── AL BOT LE HAN QUITADO EL ADMIN ────────────────────────────────────
    //
    // Es el unico caso en el que el bot no puede defenderse: sin admin no puede
    // reponerse a si mismo ni degradar a quien se lo quito, asi que los reverts
    // de mas abajo se quedan sin nada que hacer y salen callados.
    //
    // Y CALLADOS DEL TODO ERA EL PROBLEMA. A partir de ese momento el antilink
    // ve los enlaces y no los borra, las historias se quedan, *!kick* contesta
    // que no es admin y nadie se entera hasta que alguien lo nota por casualidad
    // dias despues. Lo unico que quedaba era un WARN en el log del servidor, que
    // no lo lee nadie a diario.
    //
    // EL AVISO VA AL PRIVADO DEL DUEÑO, NO AL GRUPO. En el grupo seria el bot
    // señalando a quien manda en el —y quien acaba de quitarle el admin ya sabe
    // lo que ha hecho: el aviso no es para el, es para el unico que puede
    // devolverselo.
    if (action === 'demote' && partJids.some(isBotJid) && !fromBot) {
      // La deuda se apunta SIEMPRE, este el anti-admin encendido o no. Lo que
      // decide el interruptor es si se cobra, y eso se mira al devolverle el
      // admin: apuntarla no le hace nada a nadie y no tenerla apuntada es no
      // poder decidir despues.
      if (author && !esOwnerAmplio(author, authorPn, meta)) await anotarDeuda(groupJid, author);
      await avisarDegradacion(sock, groupJid, meta, author);
    }

    // ─── AL GUARDIÁN TAMBIÉN SE LE REPONE ──────────────────────────────────
    //
    // La otra mitad del par. El guardián le devuelve el admin al bot cuando se
    // lo quitan, y esto hace lo mismo al revés: si solo se protegiera uno,
    // degradar primero al guardián y luego al bot dejaría a los dos fuera.
    //
    // Va SIEMPRE, no depende del interruptor del anti-admin: no es una
    // preferencia del grupo sobre quién manda, es el bot manteniendo en pie su
    // propia defensa. Y no se anuncia nada: la reposición ya sale en el aviso
    // de sistema de WhatsApp.
    //
    // Y SE COMPARA CON phoneMatch, NO CON ===. WhatsApp mete un 9 de movil
    // detras del 54 en unas formas del JID argentino y no en otras, y la
    // diferencia esta EN MEDIO: comparar las cadenas a pelo deja al guardian sin
    // reponer justo cuando toca, y sin ninguna señal de por que. Vive en
    // `esGuardian` (utils/wa.js), que es el mismo que usan los comandos.
    if (action === 'demote' && config.guardian && !fromBot) {
      const caido = partJids.filter((j) => esGuardian(j, meta));
      if (caido.length) {
        const r = await aplicarParticipantes(sock, groupJid, caido, 'promote', meta);
        if (r.ok?.length) logger.warn(`le he devuelto el admin al guardián en ${groupJid}`);
        else logger.error(`no he podido devolverle el admin al guardián en ${groupJid}`);
      }
    }

    // ─── Y SE COBRA CUANDO LE DEVUELVEN EL ADMIN ───────────────────────────
    //
    // Quitarle el admin al bot era la unica agresion que salia gratis: contra si
    // mismo no puede revertir nada, asi que el anti-admin no llegaba a
    // ejecutarse y ahi se acababa el asunto. Ahora se apunta y se cobra en
    // cuanto vuelve a tener con que.
    //
    // NO ES VENGANZA A DESTIEMPO: es el mismo revert de siempre, ejecutado en
    // cuanto hay permiso para ejecutarlo. Y va con las mismas dos condiciones
    // que el resto —el interruptor encendido y nunca contra el tier dueño— mas
    // una caducidad de siete dias, que vive en adminDeuda.js.
    if (action === 'promote' && partJids.some(isBotJid)) {
      await saldarDeudaDeAdmin(sock, groupJid, meta);
    }

    // Anti-admin: revert any promote that didn't come from the bot.
    // Owner/co-owner promotions are exempt — they have authority to grant admin.
    if (action === 'promote' && !fromBot && !esOwnerAmplio(author, authorPn, meta) && isAntiAdminEnabled(groupJid)) {
      // Nunca degradar al owner tier ni al bot, aunque un admin haya intentado
      // promoverlos: el autor (no-owner) sí se degrada, pero el objetivo protegido
      // se deja intacto.
      const toDemote = Array.from(new Set([...(author ? [author] : []), ...partJids]))
        .filter(jid => !isBotJid(jid) && !isOwner(jid, false, meta) && !esGuardian(jid, meta));
      if (!toDemote.length) return;

      const degradados = await cambiarRango(toDemote, 'demote');
      // Si no se pudo degradar a nadie, no se dice nada: anunciar una reversión
      // que no ocurrió es peor que callarse, porque el grupo deja de vigilar.
      if (!degradados.length) return;

      // "Ambos" era falso de dos maneras. Con un autor y dos promovidos son
      // TRES, y cuando el promovido era el owner se le dejaba el admin a
      // propósito y solo caía el autor — o sea, uno. Ahora se nombra a quien de
      // verdad se degradó y se cuenta lo que falló, si falló algo.
      const fallidos = toDemote.filter(j => !degradados.includes(j));
      const text =
        `*Anti-admin: acción revertida.*\n` +
        `${authorTag} intentó dar admin a ${targets}.\n` +
        (degradados.length === 1
          ? `${tags(degradados)} ha sido degradado.`
          : `Degradados: ${tags(degradados)}.`) +
        (fallidos.length ? `\nQuitadle el admin a ${tags(fallidos)}, que lo sigue teniendo.` : '');
      sock.sendMessage(groupJid, { text, mentions: toDemote }).catch(() => {});
      return;
    }

    // Degradar al OWNER se revierte SIEMPRE, esté el anti-admin encendido o no.
    //
    // Es el mismo criterio que con la expulsión: que un admin normal le quite el
    // admin al dueño es un ataque a la cadena de mando del bot, no una
    // preferencia del grupo. Antes esto dependía del interruptor y quedaba la
    // incoherencia de protegerle de la expulsión siempre y de la degradación
    // solo a veces — la misma agresión con dos criterios.
    // ─── TODA DEGRADACION DEJA RASTRO ────────────────────────────────────────
    //
    // Las degradaciones son raras —un puñado al mes en un grupo normal— asi que
    // apuntarlas todas no ensucia nada, y es lo unico que convierte un «no me
    // protegio» en algo que se puede mirar. Sin esta linea, cuando la proteccion
    // no llega a ejecutarse no queda ni una señal de cual de las cuatro puertas
    // se cerro.
    if (action === 'demote') {
      const tocaAlDueño = (participants || [])
        .map((p) => (typeof p === 'string' ? { id: p } : p))
        .some((o) => o?.id && [o.id, o.lid, o.phoneNumber].filter(Boolean).some((f) => isOwner(f, false, meta)));
      logger.warn(`degradacion en ${groupJid}: a ${partJids.join(', ') || '?'} · autor ${author || 'sin autor'}`
        + ` · ¿es el dueño? ${tocaAlDueño ? 'SI' : 'no'} · ¿autor del tier dueño? ${esOwnerAmplio(author, authorPn, meta) ? 'si' : 'no'}`
        + ` · ¿del bot? ${fromBot ? 'si' : 'no'} · ¿soy admin? ${meta ? (isBotAdmin(sock, meta) ? 'si' : 'NO') : 'sin metadata'}`);
      // Y si le han quitado el admin al dueño y esta rama no va a poder hacer
      // nada, se le dice a el en vez de callarse.
      // Pero no al momento: ver avisarSiSigueSinAdmin.
      if (tocaAlDueño && (!meta || !isBotAdmin(sock, meta))) {
        avisarSiSigueSinAdmin(groupJid, author).catch((e) => logger.unaVez('aviso al dueño sin admin', e));
      }
    }

    // EL GUARDIÁN NUNCA LE QUITA EL ADMIN A UN DUEÑO (2 nov). Si su cuenta lo
    // hace, es alguien usando ese móvil: el dueño lo probó así y no se revertía,
    // porque al guardián se le trata como al propio bot. Se revierte como
    // cualquier otra degradación del dueño, pero al guardián no se le castiga:
    // es la defensa del grupo.
    if (action === 'demote' && (!fromBot || autorEsGuardian) && !isBotJid(author) && author && !esOwnerAmplio(author, authorPn, meta)) {
      const ownerDegradado = dueñosDelEvento(participants, meta, isBotJid);

      if (ownerDegradado.length) {
        // Si en el mismo golpe cayeron el owner Y otros admins, se restaura a
        // todos. Antes este bloque reponía solo al owner y hacía return, así
        // que a los demás se los tragaba: el revert corriente de más abajo ya
        // no llegaba a ejecutarse y nadie les devolvía el admin ni lo decía.
        //
        // A los otros solo se les repone si el anti-admin está encendido, que
        // es la condición que gobierna ese revert; al owner, siempre.
        const otros = partJids.filter(j =>
          !isBotJid(j) && !ownerDegradado.some(o => o.split('@')[0] === j.split('@')[0]));
        const aRestaurar = Array.from(new Set([
          ...ownerDegradado,
          ...(isAntiAdminEnabled(groupJid) ? otros : []),
        ]));

        // Al tier dueño ya se le pidió al entrar el evento: aquí solo va quien
        // siga sin él (los demás admins, o un dueño que no se reconoció hasta
        // tener la ficha recién leída).
        const ya = (await yaRepuestos()).filter(j => aRestaurar.includes(j));
        const repuestos = [...ya, ...await cambiarRango(aRestaurar.filter(j => !ya.includes(j)), 'promote', true)];
        const castigado = author && !autorEsGuardian ? (await cambiarRango([author], 'demote')).length > 0 : false;
        const sinReponer = aRestaurar.filter(j => !repuestos.includes(j));

        // Se nombra a todos juntos y sin distinguir a nadie: el texto no puede
        // dejar ver cuál de los restaurados es el que manda en el bot.
        //
        // Y CON EL ANTI-ADMIN PUESTO, EL MISMO TEXTO QUE CON CUALQUIERA (27 dic).
        // A un admin normal le salía «Anti-admin: acción revertida» y solo a los
        // del tier dueño «Degradación revertida»: con quitarle el admin a dos
        // personas se sabía cuál era la que manda. «Degradación revertida» queda
        // para cuando el anti-admin está apagado.
        if (isAntiAdminEnabled(groupJid) && !autorEsGuardian) anunciarReversion(repuestos, sinReponer, castigado);
        else {
          const partes = ['*Degradación revertida.*'];
          if (repuestos.length)   partes.push(`${tags(repuestos)} ${repuestos.length === 1 ? 'lo tiene' : 'lo tienen'} de vuelta.`);
          if (sinReponer.length)  partes.push(`Falta devolvérselo a ${tags(sinReponer)}: hacedlo vosotros.`);
          if (!autorEsGuardian) {
            partes.push(castigado
              ? `${authorTag} se queda sin admin.`
              : `Quitadle el admin a ${authorTag}, que lo sigue teniendo.`);
          }

          sock.sendMessage(groupJid, {
            text: partes.join('\n'),
            mentions: [...aRestaurar, ...(author && !autorEsGuardian ? [author] : [])],
          }).catch(() => {});
        }
        // El grupo lee «no he podido devolvérselo», pero el dueño puede no estar
        // mirando el grupo en ese momento — y es el unico que puede arreglarlo.
        const dueñoSinReponer = ownerDegradado.filter((j) => !repuestos.includes(j));
        if (dueñoSinReponer.length) {
          avisarSiSigueSinAdmin(groupJid, author).catch((e) => logger.unaVez('aviso al dueño sin admin', e));
        }
        return;
      }
    }

    // ─── Y SI LO QUITÓ UN NÚMERO DEL TIER DUEÑO, O NO SE SABE QUIÉN ────────
    //
    // Antes esto no lo devolvía nadie hasta el repaso (6 min): era el número al
    // que le tardaba «múltiples minutos». Se devuelve igual que con cualquier otro
    // autor, pero callado y sin castigar a nadie: entre los del tier dueño no
    // hay agresión que anunciar.
    let dueñosRepuestos = [];
    if (action === 'demote' && !isBotJid(author) && (!author || esOwnerAmplio(author, authorPn, meta))) {
      const dueños = dueñosDelEvento(participants, meta, isBotJid);
      if (dueños.length) {
        const ya = (await yaRepuestos()).filter(j => dueños.includes(j));
        const faltan = dueños.filter(j => !ya.includes(j));
        dueñosRepuestos = [...ya, ...(faltan.length && meta && isBotAdmin(sock, meta) ? await cambiarRango(faltan, 'promote', true) : [])];
        if (dueñosRepuestos.length < dueños.length) {
          avisarSiSigueSinAdmin(groupJid, author).catch((e) => logger.unaVez('aviso al dueño sin admin', e));
        }
      }
    }

    // Anti-admin: revert any demote that didn't come from the bot
    // Admin A removes B's admin → bot restores B and removes A's admin.
    // Track each step separately so the notification reflects what actually
    // happened — a wholesale try/catch would lie if only one step succeeded.
    if (action === 'demote' && !fromBot && !esOwnerAmplio(author, authorPn, meta) && isAntiAdminEnabled(groupJid)) {
      // Al bot no se le puede reponer el admin a sí mismo: si es él el
      // degradado, ya no tiene permiso para nada. Se filtra para no gastar una
      // llamada que WhatsApp va a rechazar seguro.
      // Al tier dueño ya se le devolvió arriba: no se le pide dos veces.
      const aReponer = partJids.filter(j => !isBotJid(j) && !dueñosRepuestos.includes(j));
      const repuestos = await cambiarRango(aReponer, 'promote');
      const castigado = author ? (await cambiarRango([author], 'demote')).length > 0 : false;

      anunciarReversion(repuestos, aReponer.filter(j => !repuestos.includes(j)), castigado);
      return;
    }

    // ─── EL TIER DUEÑO NO SE ANUNCIA, Y ES DELIBERADO ─────────────────────────
    //
    // Ni lo que hace el bot con su propio numero, ni lo que hace el dueño con el
    // suyo. Decision suya, dicha con estas palabras: «cuando el numero del bot
    // da un admin no debe notificar, al igual que yo con mi numero principal;
    // basicamente tier owner».
    //
    // Lo cambie una vez en la direccion contraria por un razonamiento mio —que
    // anunciar a todos menos al dueño convierte el silencio en la señal— y me
    // equivoque de dos maneras: el silencio tampoco lo señala a el, porque los
    // movimientos del bot tambien van callados, y de todas formas no era mi
    // decision. Queda escrito para que no se vuelva a «arreglar» solo.
    //
    // `esOwnerAmplio` y NO `isOwner`: es el mismo criterio que usan los tres
    // reverts de arriba. El amplio prueba tambien el phoneNumber que trae el
    // evento, asi que un owner cuyo LID aun no estuviera mapeado pasaba los
    // reverts sin tocar (bien) pero luego SI salia anunciado aqui, que es justo
    // lo que no debe notificarse de el.
    if (!fromBot && !esOwnerAmplio(author, authorPn, meta) && isAdminNotifyEnabled(groupJid)) {
      const text = action === 'promote'
        ? `${authorTag} ha dado admin a ${targets}.`
        : `${authorTag} ha quitado admin a ${targets}.`;
      const mentions = [...partJids, ...(author ? [author] : [])];
      sock.sendMessage(groupJid, { text, mentions }).catch(() => {});
    }
  });

  // Historial que WhatsApp manda a trozos (al conectar, o cuando !limpiar
  // pide lo de ANTES). Sin esto el bot solo veía lo que llegaba en vivo.
  sock.ev.on('messaging-history.set', (data) => {
    ingestarHistorial(data);
  });

  // Lo que el dueño borra en el chat del bot sale del registro de *!k número*
  // (29 nov, ver olvidarChat en utils/registroMedios.js): vaciar o eliminar el
  // chat en su teléfono, o eliminar un mensaje para mí.
  sock.ev.on('messages.delete', (d) => {
    try {
      if (d && d.all && d.jid) registroMedios.olvidarChat(d.jid, d.hasta);
      else if (d && Array.isArray(d.keys)) registroMedios.olvidarMensajes(d.keys);
    } catch { /* el registro no tumba nada */ }
  });
  // El vaciado llega como `chats.vaciado` (scripts/parche-baileys-vaciarchat.js,
  // v2): el `messages.delete { jid, all }` de antes lo tiraba el búfer de Baileys.
  sock.ev.on('chats.vaciado', (d) => {
    try { if (d && d.jid) registroMedios.olvidarChat(d.jid, d.hasta); } catch { /* nada */ }
  });
  sock.ev.on('chats.delete', (ids) => {
    try { for (const id of ids || []) registroMedios.olvidarChat(id); } catch { /* nada */ }
  });
  // Lo eliminado PARA TODOS no sale del registro (3 dic): el bot borra al
  // momento las fotos sin ver una vez, y son justo las que se miran con *!k*.

  sock.ev.on('messages.upsert', ({ messages, type }) => {
    for (const msg of messages) {
      // Lo de ver una vez que llega, al log, venga como venga (utils/verUnaVez.js).
      verUnaVez.apuntarLlegada(msg, type, sock, cabeceras.noEnviado(cabeceras.de(msg?.key?.id)));
      // Lo que manda el bot se guarda por si hay que reenviarlo (getMessage).
      if (msg?.key?.fromMe && msg.message) recordarMensaje(msg.key, msg.message);
      // Claves (no contenido) para !limpiar: el borrado de admin necesita el
      // id y el participante. Filtra por dentro lo que no es un mensaje real.
      recordarHistorial(msg);
      // Y si es un medio, lo que hace falta para bajarlo luego con *!k número*
      // desde el privado. No baja nada ahora (utils/registroMedios.js).
      registroMedios.apuntar(msg);
      // Baileys tira el lote si fromMe sale false (LID). Lo bajamos igual.
      const notifHist = getHistoryMsg(msg.message);
      if (notifHist) {
        // info y no warn: con syncFullHistory apagado esto sale poco, pero un
        // WARN por lote llenaba el log entre dos rotaciones de pm2-logrotate.
        logger.info(`historial: lote tipo=${notifHist.syncType} fromMe=${msg.key?.fromMe}`);
        downloadAndProcessHistorySyncNotification(notifHist, {})
          .then((data) => {
            const n = ingestarHistorial(data);
            logger.info(`historial: ingestados ${n} de ${data.messages?.length || 0} en el lote`);
          })
          .catch((e) => logger.warn(`historial: no pude bajar el lote: ${e.message}`));
      }
      // Los mensajes de sistema (sin .message, solo messageStubType) traen el
      // motivo REAL de un alta. Se anotan siempre, venga el lote como 'notify' o
      // como 'append', porque de ellos depende no castigar a un admin por
      // aceptar una solicitud.
      if (msg?.messageStubType) {
        anotarAlta(msg);
        // UNA SOLICITUD NUEVA LLEGA POR AQUI, NO POR group.join-request.
        //
        // El evento de Baileys parecia lo correcto y no sirve para este caso.
        // Solo lo emite para UN tipo de aviso —el 172, cuando un NO-admin añade
        // a alguien— y lo dice su propio codigo, con un "TODO: Add other
        // events" al lado (Utils/process-message.js). El caso normal, alguien
        // que pide entrar por el enlace, llega como el aviso 144 y de ese
        // Baileys no emite nada. Por eso el modo aceptaba al encenderlo (que
        // vacia la cola a mano) y despues se quedaba mudo.
        //
        // Se engancha al aviso en crudo, que si llega siempre y ya se estaba
        // recibiendo aqui para otra cosa.
        avisarSolicitudNueva(msg);
        avisarSinDescifrar(msg);
      }
      // El reenvío de uno que no se pudo abrir llega con el mismo id: se
      // apunta como abierto, que no se ha perdido (21 nov).
      if (msg?.message && String(msg.key?.remoteJid || '').endsWith('@g.us')) bitacoraEstados.marcarAbierto(msg.key.id);
    }
    // LO QUE LLEGO MIENTRAS EL BOT NO ESTABA TAMBIEN SE MODERA.
    //
    // `append` es, palabra por palabra, `node.attrs.offline ? 'append' :
    // 'notify'` en Socket/messages-recv.js de Baileys: el lote que el servidor
    // suelta al reconectar. Descartarlo entero significaba que cualquier cosa
    // publicada durante una reconexion —y con miles de reinicios del guardian
    // eso pasa a diario— no pasaba por el antilink, ni por el guardia de
    // estados, ni por el de medios.
    //
    // Solo moderacion, y solo si es reciente: un lote de sincronizacion de
    // historial trae mensajes de hace dias, y expulsar hoy a alguien por un
    // enlace de la semana pasada seria peor que el agujero.
    if (type !== 'notify') {
      for (const msg of messages) moderarDiferido(msg);
      return;
    }
    for (const msg of messages) {
      // handleMessage runs first so its sock.sendMessage is queued BEFORE readMessages.
      // Swapping the order would add one extra WA round-trip in front of every command response.
      handleMessage(sock, msg).catch(err => logger.error(`handleMessage error: ${err.message}`));
      // El visto lo manda messageHandler, para TODO mensaje y no solo para los
      // comandos (ver la nota junto a sock.readMessages alli).
    }
  });

  return sock;
}

// Cuanto puede tardar un mensaje del lote offline en seguir mereciendo
// moderacion. Quince minutos cubren una reconexion normal (el guardian levanta
// el bot en segundos) y dejan fuera cualquier sincronizacion de historial.
const VENTANA_DIFERIDO_MS = 15 * 60 * 1000;

// Modera un mensaje que llego tarde. Nada de comandos ni contadores: eso lo
// decide handleMessage con la opcion `diferido`.
function moderarDiferido(msg) {
  // Sin abrir también, si trae el nombre de empresa verificado (13 nov): ver
  // la puerta del anti-empresa al principio de handleMessage.
  if ((!msg?.message && !msg?.verifiedBizName) || msg.key?.fromMe) return;
  // LAS HISTORIAS TAMBIEN, y este era un agujero mio. Aqui solo pasaban los
  // mensajes de grupo, y una historia subida al grupo NO viaja con el jid del
  // grupo: viaja por `status@broadcast`. O sea que justo el tipo de spam que
  // mas aparece mientras el bot se reconecta era el que este camino dejaba
  // fuera.
  const donde = msg.key?.remoteJid || '';
  if (!donde.endsWith('@g.us') && donde !== 'status@broadcast') return;
  const bruto = msg.messageTimestamp;
  const seg = Number(typeof bruto?.toNumber === 'function' ? bruto.toNumber() : bruto || 0);
  // Sin marca de tiempo no se arriesga: no hay forma de saber si es de hace un
  // minuto o de hace un mes.
  if (!seg) return;
  if (Date.now() - seg * 1000 > VENTANA_DIFERIDO_MS) return;
  handleMessage(sock, msg, { diferido: true })
    .catch(err => logger.error(`moderacion diferida: ${err.message}`));
}

// UNA HISTORIA RECONOCIDA POR SU CABECERA. Se espera unos segundos: si el
// mensaje se abre, lo atiende handleMessage como cualquier historia y esto ya
// no hace nada (castigarHistoriaCruda lleva la cuenta). Con las mismas
// condiciones que la guarda normal: el bot encendido en ese grupo, y nada de
// castigar historias viejas que llegan al reconectar.
const ESPERA_HISTORIA_CRUDA_MS = 5000;
function programarHistoriaCruda(node, r) {
  const t = Number(node?.attrs?.t || 0);
  if (t && Date.now() - t * 1000 > 15 * 60 * 1000) return;
  // El grupo al que va: el propio, o el que nombra si llega por el canal de
  // los estados (13 nov).
  const grupo = cabeceras.destino(r);
  setTimeout(() => {
    if (!sock || !grupo || !isBotEnabled(grupo)) return;
    castigarHistoriaCruda(sock, r).catch((e) => logger.unaVez('historia por su cabecera', e));
  }, ESPERA_HISTORIA_CRUDA_MS).unref?.();
}

// UN MENSAJE DE GRUPO QUE LLEGA Y NO SE PUEDE ABRIR (8 nov). Baileys lo
// entrega como un aviso CIPHERTEXT sin `message`, y handleMessage no tiene nada
// que mirar: si era una historia de grupo, el bot no la ve y no lo dice. Se
// apunta (ver bitacoraEstados.apuntarSinDescifrar) y sale en el log una vez
// por grupo cada cinco minutos, para que `npm run estado` y el log digan si
// las historias llegan cifradas o no llegan.
const STUB_CIFRADO = 2;   // WAMessageStubType.CIPHERTEXT
const sinDescifrarAvisado = new Map();
function avisarSinDescifrar(msg) {
  const grupo = msg?.key?.remoteJid;
  if (Number(msg?.messageStubType) !== STUB_CIFRADO || msg.message || !String(grupo || '').endsWith('@g.us')) return;
  const quien = msg.key.participant || '';
  const motivo = (msg.messageStubParameters || []).join(' ').slice(0, 80);
  // Con el porqué y lo que dijo la cabecera (13 nov): `npm run estado` lo
  // resume sin tener que buscar en el log.
  const r = cabeceras.de(msg.key.id);
  bitacoraEstados.apuntarSinDescifrar({
    grupo, quien, id: msg.key.id, motivo: (msg.messageStubParameters || [])[0] || '',
    noEnviado: cabeceras.noEnviado(r), historia: cabeceras.marcaDeHistoria(r),
  });
  const ahora = Date.now();
  if (ahora - (sinDescifrarAvisado.get(grupo) || 0) < 5 * 60 * 1000) return;
  sinDescifrarAvisado.set(grupo, ahora);
  if (sinDescifrarAvisado.size > 500) sinDescifrarAvisado.delete(sinDescifrarAvisado.keys().next().value);
  // Y SU CABECERA (9 nov), que sí se pudo leer: dice qué era sin abrirlo.
  const cab = cabeceras.texto(r);
  logger.warn(`mensaje de grupo sin descifrar en ${grupo} de ${String(quien).split('@')[0] || '?'}${motivo ? ` (${motivo})` : ''} · cabecera: ${cab}`);
}

// Alguien ha pedido entrar: si el grupo tiene autoaccept, se barre la cola.
//
// Con retardo para juntar rafagas —cinco solicitudes de golpe son UN barrido— y
// llamando a aceptarPendientes en vez de sacar el JID del aviso: la lista de
// solicitudes es la fuente autoritativa y es el camino que ya funciona.
function avisarSolicitudNueva(msg) {
  const grupo = msg?.key?.remoteJid;
  // Al grupo le acaban de poner la aprobación de entradas: hasta ahora no dejaba
  // leer las solicitudes y podía seguir apartado del repaso (26 dic).
  if (grupo && Number(msg.messageStubType) === STUB_MODO_APROBACION && (msg.messageStubParameters || [])[0] === 'on') reactivarSondeo(grupo);
  if (!grupo || !STUB_SOLICITUD.has(Number(msg.messageStubType))) return;
  // El 172 avisa también de la que se retira o se rechaza: ahí no hay nada que
  // aprobar (26 dic).
  const accion = (msg.messageStubParameters || [])[1];
  if (accion === 'revoked' || accion === 'rejected') return;
  if (!isAutoAceptarEnabled(grupo)) return;
  logger.info(`solicitud de entrada en ${grupo} (aviso ${msg.messageStubType}); autoaccept la va a aprobar`);
  barrerSolicitudes(grupo, 1500);
}

// Barre la cola de un grupo dentro de `espera` ms; otro aviso en ese rato es el
// mismo barrido.
//
// Y SI AL IR A MIRAR NO SE PUEDE LEER, O TODAVÍA NO SALE NADIE, SE VUELVE A MIRAR
// (26 dic): a los 5 segundos y a los 30. Había un solo intento, y uno fallido
// dejaba a la persona en la puerta hasta el repaso, seis minutos después.
const REINTENTOS_BARRIDO = [5000, 30000];
function barrerSolicitudes(grupo, espera, intento = 0) {
  clearTimeout(autoAcceptPendiente.get(grupo));
  const t = setTimeout(async () => {
    autoAcceptPendiente.delete(grupo);
    if (!isAutoAceptarEnabled(grupo)) return;
    const r = await aceptarPendientes(sock, grupo).catch((e) => { logger.warn(`autoaccept en ${grupo}: ${e.message}`); return null; });
    if (r?.aprobados) logger.info(`autoaccept en ${grupo}: ${r.aprobados} aprobada(s) al vuelo`);
    if ((!r || !r.pendientes) && intento < REINTENTOS_BARRIDO.length && !autoAcceptPendiente.has(grupo)) {
      barrerSolicitudes(grupo, REINTENTOS_BARRIDO[intento], intento + 1);
    }
  }, espera);
  t.unref?.();
  autoAcceptPendiente.set(grupo, t);
}

let _shuttingDown = false;
async function gracefulShutdown(code = 0) {
  // Re-entrancy guard: SIGINT followed by SIGTERM (or a double signal) must not
  // start two concurrent shutdowns / double process.exit.
  if (_shuttingDown) return;
  _shuttingDown = true;
  // Lo primero: el guardian se queda con el anti-admin desde este instante, no
  // cuando acaben de guardarse los datos (hasta 3 s con el grupo sin nadie).
  pararLatidoGuardian('apagado');
  // Flush all debounced writes BEFORE closing the socket — otherwise the last
  // few seconds of stats, message counts, and music index updates are lost.
  // Race against a hard 3s cap so a single hung flush can't block exit forever
  // (the supervisor would otherwise SIGKILL us and we'd lose ALL pending flushes).
  // Estos dos son síncronos y no pueden colgarse: van ANTES de la carrera.
  // Si un flush async se come los 3 s, igual se han escrito los JID de owner
  // y el mapa LID. Perderlos hace que tras el reinicio el dueño no se reconozca
  // por su @lid.
  flushOwnerJids();
  flushLidMap();
  const flushes = Promise.allSettled([
    flushState(), flushCounts(), flushAura(), flushCache(),
    flushCasino(), flushPfpHashes(), flushBanlist(), flushPfpCache(), flushNicks(), flushLinkPerms(),
    flushJoinRequests(), flushRobo(), flushMutes(), flushRacha(), flushNames(), flushPickHistory(),
    flushObjetivoDia(), flushDeuda(), flushHistorial(), flushRencor(), registroMedios.flush(),
    consumo.flush(),
  ]);
  await Promise.race([flushes, new Promise(r => setTimeout(r, 3000))]);
  if (sock) {
    try { sock.end(); } catch {}
  }
  process.exit(code);
}

process.on('SIGINT', () => gracefulShutdown(0));
process.on('SIGTERM', () => gracefulShutdown(0));

// UNA EXCEPCION NO CAPTURADA TIENE QUE MATAR EL PROCESO, NO SOLO ANOTARSE.
//
// Esto escribia una linea y seguia corriendo. Node se para por defecto en este
// caso justamente porque despues de una excepcion que nadie atrapo NO SE SABE
// EN QUE ESTADO QUEDO NADA: la pila se corto donde se corto, y si fue en mitad
// de una mutacion de un almacen, lo que queda en memoria es medio cambio. El
// bot seguia adelante con eso y lo escribia a disco en el siguiente guardado.
//
// En un bot cuya regla es que en los conteos no puede haber errores, eso es lo
// contrario de robusto: parece que aguanta y lo que hace es propagar el daño.
// Un proceso muerto lo levanta pm2 en dos segundos y arranca con lo ultimo que
// se guardo bien; un proceso vivo con el estado roto no lo arregla nadie.
//
// Se vuelca antes de salir, con el mismo tope que el apagado normal, y se sale
// con codigo 1 para que pm2 lo cuente como caida y no como parada limpia.
process.on('uncaughtException', (err) => {
  logger.error(`Excepción no capturada: ${err?.stack || err?.message || err}`);
  logger.error('El estado en memoria ya no es de fiar: guardo lo que se pueda y salgo (pm2 reinicia).');
  gracefulShutdown(1);
});

// Una promesa rechazada sin catch SI se puede anotar y seguir: el fallo esta
// contenido en esa promesa y el resto del proceso no ha perdido el hilo. Node
// tambien la mata por defecto en las versiones nuevas, y ahi si conviene
// desviarse: una consulta de red que rechaza no puede tirar el bot.
process.on('unhandledRejection', (reason) => {
  logger.error(`Promesa rechazada: ${reason?.stack || reason}`);
});

// listaDeGrupos y el inyector de socket se exportan para poder probar el freno
// del sondeo sin abrir una conexion real a WhatsApp.
// Cobrar la deuda del admin. Aparte y exportada por el mismo motivo que el
// aviso: el manejador de eventos no se puede invocar desde fuera, y esto solo
// corre el dia que alguien devuelve un admin que otro habia quitado.
//
// Devuelve lo que ha pasado de verdad, no lo que ha intentado: 'saldada',
// 'sin-deuda', 'apagado' (el interruptor), 'perdonada' (era del tier dueño) o
// 'fallo' (WhatsApp no dejo degradar). El manejador no lo usa; las pruebas si, y
// un booleano no distingue "no habia nada que cobrar" de "no he podido".
async function saldarDeudaDeAdmin(sock, groupJid, meta) {
  const deuda = await cobrarDeuda(groupJid);
  if (!deuda) return 'sin-deuda';
  if (!isAntiAdminEnabled(groupJid)) return 'apagado';
  if (isOwner(deuda.autor, false, meta)) return 'perdonada';

  const quien = `@${String(deuda.autor).split('@')[0]}`;
  let castigado = [];
  try { castigado = (await aplicarParticipantes(sock, groupJid, [deuda.autor], 'demote', meta)).ok || []; }
  catch (e) { logger.warn(`deuda de admin en ${groupJid}: ${e.message}`); }
  if (!castigado.length) {
    logger.warn(`deuda de admin en ${groupJid}: no pude degradar a ${deuda.autor}`);
    return 'fallo';
  }
  sock.sendMessage(groupJid, {
    text: '*Cuenta saldada.*\n' + `${quien} me quitó el admin. Ya lo tengo otra vez. Él no.`,
    mentions: [deuda.autor],
  }).catch(() => {});
  return 'saldada';
}

// El aviso de "me han quitado el admin". Vive aparte y se exporta para poder
// probarlo sin abrir una conexion de verdad a WhatsApp: el manejador de eventos
// no se puede invocar desde fuera, y un aviso que solo se dispara el dia que
// pasa la desgracia es justo el que no se puede dejar sin probar.
// AL DUEÑO LE HAN QUITADO EL ADMIN Y EL BOT NO HA PODIDO DEVOLVERSELO.
//
// La proteccion del dueño estaba escrita y no dejaba NINGUN rastro cuando no
// llegaba a hacer nada: si el bot no es admin, si la metadata no llego, o si
// WhatsApp rechaza el promote, el bloque entero salia callado. Desde fuera eso
// es exactamente lo que el dueño vio: «se supone que me protege y no lo hace»,
// sin una linea en ningun sitio que dijera por que.
//
// Ahora se le avisa por privado, igual que cuando al bot le quitan el admin a
// el: es el unico que puede arreglarlo y el unico que tiene que enterarse.
//
// SOLO SI ES VERDAD, Y UNA VEZ (2 nov). Al dueño le llegaron cuatro privados
// «no he podido devolvértelo… yo tampoco soy admin», tres iguales en el mismo
// minuto, y tenía el admin de vuelta: «esa notificación no está bien hecha, sí
// me devolvió admin y sí que tenía admin». Se decidía con la metadata del
// momento del evento, que puede ir por detrás (el bot recién hecho admin), y
// sin esperar a nadie: el guardián, o el propio bot, se lo devuelven en unos
// segundos. Y cada degradación del golpe mandaba el suyo.
//
// Ahora se espera ESPERA_AVISO_SIN_ADMIN, se relee el grupo y se mira lo que
// hay: si el tier dueño ya tiene el admin, no se dice nada; si el bot sí es
// admin, se lo devuelve él y solo avisa si WhatsApp se lo rechaza. Varias
// degradaciones del mismo grupo esperan juntas, y del mismo grupo no sale más
// de un privado cada AVISO_SIN_ADMIN_CADA.
const ESPERA_AVISO_SIN_ADMIN = { ms: 20 * 1000 };
const AVISO_SIN_ADMIN_CADA = 10 * 60 * 1000;
const avisoSinAdminEnCurso = new Map();
const avisoSinAdminUltimo = new Map();
function avisarSiSigueSinAdmin(groupJid, author) {
  if (avisoSinAdminEnCurso.has(groupJid)) return avisoSinAdminEnCurso.get(groupJid);
  const p = new Promise((r) => { const t = setTimeout(r, ESPERA_AVISO_SIN_ADMIN.ms); t.unref?.(); })
    .then(() => comprobarDueñoSinAdmin(groupJid, author))
    .finally(() => avisoSinAdminEnCurso.delete(groupJid));
  avisoSinAdminEnCurso.set(groupJid, p);
  return p;
}
async function comprobarDueñoSinAdmin(groupJid, author) {
  if (!sock) return 'sin socket';
  const releer = async () => {
    invalidateGroupMeta(groupJid);
    return getGroupMeta(sock, groupJid).catch(() => null);
  };
  let meta = await releer();
  let motivo = 'no pude leer la metadata del grupo';
  if (meta?.participants) {
    if (!dueñosSinAdmin(meta).length) {
      logger.info(`al dueño le quitaron el admin en ${groupJid} y ya lo tiene de vuelta: no le escribo`);
      return 'ya lo tiene';
    }
    motivo = 'yo tampoco soy admin en ese grupo';
    if (isBotAdmin(sock, meta)) {
      reponerFalloHasta.delete(groupJid);
      await reponerAdminDueños(groupJid).catch(() => {});
      meta = (await releer()) || meta;
      if (meta?.participants && !dueñosSinAdmin(meta).length) return 'repuesto';
      motivo = 'WhatsApp rechazó devolvértelo';
    }
  }
  const ultimo = avisoSinAdminUltimo.get(groupJid) || 0;
  if (Date.now() - ultimo < AVISO_SIN_ADMIN_CADA) return 'ya avisado';
  avisoSinAdminUltimo.set(groupJid, Date.now());
  return (await avisarDueñoSinAdmin(sock, groupJid, meta, author, motivo)) ? 'avisado' : 'no pude avisar';
}

async function avisarDueñoSinAdmin(sock, groupJid, meta, author, motivo) {
  logger.warn(`al dueño le quitaron el admin en ${groupJid} y no pude reponerlo (${motivo}; autor: ${author || '?'})`);
  const num = String(config.ownerNumber || '').replace(/\D/g, '');
  if (!num) return false;
  const donde = meta?.subject ? `*${meta.subject}*` : 'un grupo';
  try {
    await sock.sendMessage(`${num}@s.whatsapp.net`, {
      text: '*Te han quitado el admin y no he podido devolvértelo.*\n' +
        `Grupo: ${donde}\n` +
        `Ha sido: ${author ? `@${String(author).split('@')[0]}` : 'no lo dice WhatsApp'}\n` +
        `Por qué no pude: ${motivo}\n\n` +
        '_Devuélvetelo a mano cuando puedas._',
      mentions: author ? [author] : [],
    });
    return true;
  } catch (e) {
    logger.warn(`aviso al dueño sin admin: ${e.message}`);
    return false;
  }
}

async function avisarDegradacion(sock, groupJid, meta, author) {
  logger.warn(`me han quitado el admin en ${groupJid} (autor: ${author || '?'})`);
  const num = String(config.ownerNumber || '').replace(/\D/g, '');
  if (!num) return false;
  const donde = meta?.subject ? `*${meta.subject}*` : 'un grupo';
  const quien = author ? `@${String(author).split('@')[0]}` : 'Alguien';
  try {
    await sock.sendMessage(`${num}@s.whatsapp.net`, {
      text: '*Me han quitado el admin.*\n' +
        `Grupo: ${donde}\n` +
        `Ha sido: ${quien}\n\n` +
        '_Hasta que me lo devuelvan no borro enlaces, no borro historias y no puedo expulsar. ' +
        'Lo demás sigue igual._',
      mentions: author ? [author] : [],
    });
    return true;
  } catch (e) {
    logger.warn(`aviso de degradacion al dueño: ${e.message}`);
    return false;
  }
}

function _sockDePrueba(s) {
  sock = s;
  gruposConocidos = [];
  gruposMeta = null;
  gruposTs = 0;
  gruposEsperaHasta = 0;
  gruposFallos = 0;
}

module.exports = {
  _avisarSinDescifrar: avisarSinDescifrar,
  _pausaSondeo: (ms, azar = 0) => { PAUSA_SONDEO.ms = ms; PAUSA_SONDEO.azar = azar; },
  _avisoSinAdmin: {
    avisar: avisarSiSigueSinAdmin,
    espera: (ms) => { ESPERA_AVISO_SIN_ADMIN.ms = ms; },
    olvidar: () => { avisoSinAdminEnCurso.clear(); avisoSinAdminUltimo.clear(); reponerFalloHasta.clear(); },
  },
  _numeroDeVinculacion: numeroDeVinculacion, _latidoGuardian: { arrancar: arrancarLatidoGuardian, parar: pararLatidoGuardian, ruta: (f) => { RUTA_LATIDO = f; } }, connectToWhatsApp, listaDeGrupos, sondearSolicitudes, avisarDegradacion, _avisarSolicitudNueva: avisarSolicitudNueva, saldarDeudaDeAdmin, _sockDePrueba, _latidoPresencia: latidoPresencia, _pararLatido: pararLatidoPresencia };
