const axios = require('axios');
// Arma el freno de salidas a redes internas (ver src/utils/redSegura.js).
require('./redSegura');
const { computeHash } = require('./phash');
const pfpStore = require('./pfpStore');
const { recordAndMatch } = pfpStore;
const pfpCache = require('./pfpCache');
const { canonicalJid, fetchPfpUrl, esDeCasa, resolverLid } = require('./wa');
const { withTimeout } = require('./helpers');
const logger = require('./logger');

// Indexado AUTOMÁTICO de fotos de perfil. El historial de huellas se construye
// solo, con la actividad normal del grupo — no hace falta ejecutar comandos a
// mano. Fuentes que lo alimentan:
//   • cada mensaje entrante  → maybeIndex(sender)   (el motor principal)
//   • cada entrada al grupo  → maybeIndex(joiner)
//   • al conectar            → sweepAllGroups()      (backfill inicial)
//
// Una guarda TTL evita re-descargar la misma foto una y otra vez: como mucho se
// baja una vez por cuenta cada INDEX_TTL_MS.
//
// ─── EL RITMO ES LO MÁS IMPORTANTE DE ESTE FICHERO ──────────────────────────
//
// Consultar la foto de perfil de alguien es una petición a WhatsApp. Hacerlo
// cientos de veces seguidas es scraping, lo mire quien lo mire, y es de lo que
// más rápido restringe una cuenta.
//
// Antes había un tope de concurrencia (3) pero NINGUNA pausa: en cuanto un
// trabajo terminaba se lanzaba el siguiente, así que un grupo de 200 personas
// salían a unas quince consultas por segundo durante trece segundos seguidos.
// Ningún humano abre doscientos perfiles en trece segundos.
//
// Y el barrido se disparaba en CADA conexión. Con el bucle de reconexión que
// hubo —sesenta reconexiones en tres minutos— eso son sesenta barridos
// completos: miles de consultas de perfil en minutos. El log ya avisaba con un
// `rate-overlimit` que en su momento pareció menor.
//
// Ahora va de una en una, con una pausa entre cada consulta. El barrido de un
// grupo de 200 pasa de trece segundos a unos siete minutos, que para algo que
// corre en segundo plano y sin prisa es exactamente lo que debe tardar.
// SIETE DÍAS Y NO TRES (22 dic). El dueño: «Baja solo las consultas que el bot
// hace por su cuenta». Con menos cupo, volver a mirar a los de siempre cada
// tres días se lo comía y a la gente nueva no le tocaba nunca.
const INDEX_TTL_MS = 7 * 86400000; // no re-indexar la misma cuenta antes de 7 días
const MAX_CONCURRENT = 1;          // de una en una: esto no es una descarga masiva
const PAUSA_MS = 2000;             // y con dos segundos entre consulta y consulta
const MAX_TRACKED = 8000;
const MAX_QUEUE = 500; // tope de trabajos en cola (protege RAM en el barrido inicial)

// El barrido inicial NO se repite en cada reconexión: se guarda cuándo se hizo
// el último y no se vuelve a lanzar hasta pasadas seis horas. Reconectar no
// descubre miembros nuevos —para eso ya está el indexado por mensaje y por
// alta—, así que rebarrer al reconectar era puro coste sin información nueva.
const BARRIDO_CADA_MS = 6 * 3600 * 1000;
let ultimoBarrido = 0;

// CON EL CUPO GASTADO NO SE INSISTE (22 dic). Lo que quedaba en la cola iba a
// recibir el mismo «no» uno detrás de otro —cientos de topes al día en `npm
// run estado`—, así que se suelta y se deja de encolar un rato. Nadie se
// ficha: quien vuelva a escribir se encola solo.
const FRENO_MS = 10 * 60 * 1000;
let frenoHasta = 0;

const lastIndexed = new Map(); // account -> ts (última vez que se intentó)

// LA MEMORIA DE QUE YA SE INDEXO SOBREVIVE AL REINICIO, y antes no.
//
// `lastIndexed` vivia solo en RAM, asi que cada arranque empezaba en blanco:
// el TTL (tres dias entonces) se reseteaba y el bot volvia a bajarse la foto de TODO el
// grupo. Con el barrido inicial y dos segundos de pausa entre consulta y
// consulta, un grupo de 200 son siete minutos seguidos de peticiones de perfil
// a WhatsApp justo despues de conectar. Y eso pasaba en CADA despliegue y en
// cada reinicio por memoria, no una vez.
//
// El dato ya estaba en disco —pfphashes.json guarda `lastSeen` por cuenta—;
// simplemente nadie lo leia de vuelta. Ahora se siembra al arrancar y el
// barrido se queda en nada: recorre la lista, todos salen por el TTL y no se
// hace ni una consulta.
//
// Mientras la siembra esta en vuelo (unos milisegundos, y el bot tarda
// segundos en conectar) no se indexa nada. Si falla se sigue con el mapa vacio,
// que es exactamente como se comportaba antes.
let semillaLista = false;
(async () => {
  try {
    const previos = await pfpStore.ultimaVezPorCuenta();
    for (const [cuenta, ts] of previos) if (!lastIndexed.has(cuenta)) markTracked(cuenta, ts);
    if (previos.size) logger.info(`pfpIndexer: ${previos.size} cuentas ya indexadas de antes; no se rebajan sus fotos`);
  } catch { /* sin semilla se arranca en blanco, como siempre */ }
  finally { semillaLista = true; }
})();
const queue = [];
let active = 0;
let nextAt = 0;
let pauseTimer = null;
const enCola = new Set();

// UN FALLO QUE NO DICE NADA DE LA CUENTA: la red, WhatsApp frenando o el tope de
// consultas del propio bot (utils/ritmo.js). Con uno de esos no se ficha: quien
// no se ha podido mirar no está mirado.
const esTopeDeConsultas = (e) => Boolean(e && (e.code === 'TOPE_HORA' || e.code === 'TOPE_DIARIO'));
const esPasajero = (e) => esTopeDeConsultas(e)
  || /rate-overlimit|429|timeout|ETIMEDOUT|ECONNRESET|ENOTFOUND/i.test(String(e?.message || e?.data || ''));

function markTracked(account, ts) {
  if (lastIndexed.size >= MAX_TRACKED && !lastIndexed.has(account)) {
    lastIndexed.delete(lastIndexed.keys().next().value);
  }
  lastIndexed.set(account, ts);
}

function pump() {
  if (active >= MAX_CONCURRENT || !queue.length) return;
  const wait = nextAt - Date.now();
  if (wait > 0) {
    if (!pauseTimer) {
      pauseTimer = setTimeout(() => { pauseTimer = null; pump(); }, wait);
      pauseTimer.unref?.();
    }
    return;
  }
  const job = queue.shift();
  active++;
  job().catch(() => {}).finally(() => {
    active--;
    nextAt = Date.now() + PAUSA_MS;
    pump();
  });
}

// Encola (si toca) el indexado de la foto de `pfpJid` en `groupJid`. No bloquea:
// devuelve enseguida. `pfpJid` es el JID tal cual lo conoce WhatsApp (lo que
// acepta profilePictureUrl); la clave de deduplicado es su forma canónica.
function maybeIndex(sock, pfpJid, groupJid) {
  if (!sock || !pfpJid) return;
  if (!semillaLista) return;   // aun leyendo lo que ya se sabia; el proximo mensaje lo reintenta
  const account = canonicalJid(pfpJid);
  // Ni se pide: su huella no se apunta (utils/pfpStore.js).
  if (esDeCasa(account)) return;
  const now = Date.now();
  if (now < frenoHasta) return;
  const prev = lastIndexed.get(account);
  if (prev && now - prev < INDEX_TTL_MS) return; // ya indexado hace poco
  // Cap the backlog: on first boot sweepAllGroups enqueues every member of every
  // group at once (each closure retains sock+JIDs). Past the ceiling we skip
  // WITHOUT marking tracked, so this account is retried on its next message/join
  // instead of being silently dropped for the whole TTL window.
  if (queue.length >= MAX_QUEUE) return;
  if (enCola.has(account)) return;
  enCola.add(account);

  queue.push(async () => {
    try {
      // De un @lid que el bot no ha visto nunca lo sabe la sesión, en local.
      if (account.endsWith('@lid') && await resolverLid(sock, account) && esDeCasa(account)) return;
      const url = await fetchPfpUrl(sock, pfpJid, 'image', 0, { propia: true, fondo: true });
      if (!url) { markTracked(account, Date.now()); return; }
      const res = await axios.get(url, {
        responseType: 'arraybuffer', timeout: 10000,
        maxContentLength: 20 * 1024 * 1024, maxBodyLength: 20 * 1024 * 1024,
      });
      const buf = Buffer.from(res.data);
      // SIN ESPERAR AL FFMPEG. Esto es trabajo de fondo que nadie ha pedido: si
      // el unico core esta ocupado con un sticker, un *!tt* nivelando audio o
      // una accion, ponerse en la cola significa que el usuario acaba esperando
      // detras de un indexado invisible. El tope del hash son 10 s de ffmpeg;
      // en una VPS de un core eso se lee como «el bot va lento».
      //
      // Si esta ocupado se vuelve a encolar y se prueba en la siguiente vuelta,
      // con la misma pausa de dos segundos que ya lleva la cola. NO se ficha la
      // cuenta: fichar aqui la dejaria una semana sin indexar por haber pasado
      // en mal momento.
      const hash = await computeHash(buf, { sinEsperar: true });
      const matches = await recordAndMatch(groupJid || null, account, hash, Date.now());
      // Guarda la imagen (reducida) SOLO si la cuenta es sospechosa o muy activa,
      // para que !pfp pueda mostrar la última foto conocida si luego la ocultan.
      // Al resto no lo cacheamos → mínima huella en disco.
      pfpCache.maybeStore({ group: groupJid || null, rawJid: pfpJid, account, matches }, buf).catch(() => {});
      markTracked(account, Date.now());
    } catch (e) {
      // 429 / timeout: NO se ficha. El markTracked optimista de antes
      // bloqueaba la cuenta el TTL entero tras un rate-overlimit.
      // EL FFMPEG OCUPADO NO ES UN FALLO DE ESTA CUENTA: se suelta sin fichar,
      // igual que un rate-overlimit. La siguiente vez que esa persona escriba,
      // `maybeIndex` la vuelve a encolar sola.
      //
      // Y no se reencola AQUI a proposito: volver a meterla en la cola seria
      // volver a bajarse la foto —otra consulta a WhatsApp— y encima cada
      // reintento costaria los dos segundos de pausa, dando vueltas mientras el
      // ffmpeg siguiera ocupado. Esto es un indexado de fondo: puede esperar a
      // que esa cuenta hable otra vez.
      if (e && e.ffmpegOcupado) return;
      // Ni el tope de consultas (utils/ritmo.js): no dice nada de esa cuenta,
      // y ficharla la dejaría una semana sin mirar.
      if (esTopeDeConsultas(e)) {
        frenoHasta = Date.now() + FRENO_MS;
        queue.length = 0;
        enCola.clear();
        return;
      }
      if (esPasajero(e)) return;
      markTracked(account, Date.now());
    } finally {
      enCola.delete(account);
    }
  });
  pump();
}

// Barrido inicial: recorre todos los grupos del bot e indexa a sus miembros.
// Escalonado por la cola (tope de concurrencia), así un grupo de 200 no dispara
// 200 descargas de golpe. Se llama una vez al conectar.
// `yaPedidos` es el mapa que bot.js acaba de traerse. Se acepta de fuera para
// no repetir groupFetchAllParticipating, que es la consulta mas cara del bot y
// la que dispara el rate-overlimit. Si no llega, se pide (arranques sueltos).
async function sweepAllGroups(sock, yaPedidos = null) {
  const ahora = Date.now();
  if (ultimoBarrido && ahora - ultimoBarrido < BARRIDO_CADA_MS) {
    logger.info('pfpIndexer: barrido omitido (se hizo hace menos de 6 h)');
    return;
  }
  ultimoBarrido = ahora;

  let groups = yaPedidos;
  if (!groups) {
    try { groups = await withTimeout(sock.groupFetchAllParticipating(), 15000); }
    catch (e) { logger.warn(`pfpIndexer: no pude listar grupos: ${e.message}`); return; }
  }

  let enqueued = 0;
  for (const [groupJid, meta] of Object.entries(groups || {})) {
    for (const p of (meta?.participants || [])) {
      const id = typeof p === 'string' ? p : p?.id;
      if (!id) continue;
      maybeIndex(sock, id, groupJid);
      enqueued++;
    }
  }
  if (enqueued) logger.info(`pfpIndexer: barrido inicial de ${enqueued} miembros en cola.`);
}

// La foto de esta cuenta la acaba de mirar otra parte (el anti-fake al entrar,
// commands/fk.js): cuenta como indexada y no se vuelve a pedir.
const yaMirada = (jid) => { if (jid) markTracked(canonicalJid(jid), Date.now()); };

module.exports = { maybeIndex, sweepAllGroups, yaMirada, esPasajero };
