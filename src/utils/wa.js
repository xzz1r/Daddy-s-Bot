// Shared WhatsApp/Baileys helpers. Centralizing these kills the 4x duplicates
// of isAdmin and 2x of getTarget that were drifting across command files.

const fs = require('fs');
const path = require('path');
const config = require('../config');
const { withTimeout } = require('./helpers');

// NINGUNA CONSULTA A WHATSAPP SE ESPERA PARA SIEMPRE.
//
// Un socket colgado no LANZA: se queda. El try/catch de abajo no atrapa nada
// porque no hay error, hay una promesa que no se resuelve. Ocho segundos es lo
// mismo que ya usa la consulta de metadata del grupo, por el mismo motivo y con
// el mismo comentario escrito al lado desde hace tiempo.
const TOPE_CONSULTA = 8000;

// LAS LINEAS DEL DUEÑO VAN PRIMERO, Y PUEDEN SER VARIAS.
//
// El orden de esta lista no es cosmetico: matchOwnerIndex devuelve la POSICION
// del que ha coincidido, y de esa posicion sale la respuesta a «¿es el dueño o
// un co-dueño?». Con las del dueño delante, la pregunta es un `<` en vez de
// otro barrido entero de participantes.
const OWNER_DIGITS_LISTA = (config.ownerNumbers && config.ownerNumbers.length
  ? config.ownerNumbers
  : [config.ownerNumber]).map(n => String(n || '').replace(/\D/g, '')).filter(Boolean);
// La canonica, para lo poco que sigue necesitando UNA sola.
const OWNER_DIGITS = OWNER_DIGITS_LISTA[0] || '';
const ALL_OWNER_DIGITS = [
  ...OWNER_DIGITS_LISTA,
  ...(config.coOwners || []).map(n => String(n).replace(/\D/g, '')),
];

// ── Learned owner-JID set ────────────────────────────────────────────────────
// The message counter runs in the hot path, BEFORE any group metadata fetch, so
// resolving an incoming LID → phone there is unreliable (in LID-only groups the
// mapping simply isn't available yet). But whenever a command runs we DO have
// metadata and can positively confirm the sender is the main owner. The moment
// we confirm it, we record that exact LID here and persist it — so from then on
// every message from that LID is recognized instantly, with zero resolution.
// LIDs are stable per account, so a learned entry never goes stale.
const OWNER_JIDS_FILE = path.join(__dirname, '../../data/ownerJids.json');
const knownOwnerJids = new Set();

// Synchronous load at startup: the file is tiny (a handful of JIDs) and having
// it ready before the first message avoids counting the owner right after a
// restart.
try {
  const raw = fs.readFileSync(OWNER_JIDS_FILE, 'utf8');
  const arr = JSON.parse(raw);
  if (Array.isArray(arr)) for (const j of arr) if (j) knownOwnerJids.add(j);
} catch { /* ENOENT o JSON inválido: se empieza vacío, se re-aprende solo */ }

let ownerSaveTimer = null;
function scheduleOwnerSave() {
  if (ownerSaveTimer) return;
  ownerSaveTimer = setTimeout(() => {
    ownerSaveTimer = null;
    const tmp = OWNER_JIDS_FILE + '.tmp';
    try {
      fs.mkdirSync(path.dirname(OWNER_JIDS_FILE), { recursive: true });
      fs.writeFileSync(tmp, JSON.stringify([...knownOwnerJids]));
      fs.renameSync(tmp, OWNER_JIDS_FILE);
    } catch { /* si falla el guardado, el set en memoria sigue válido */ }
  }, 5000);
}

function noteOwnerJid(jid) {
  if (!jid) return;
  const b = bareJid(jid);
  if (knownOwnerJids.has(b)) return;
  knownOwnerJids.add(b);
  scheduleOwnerSave();
}

// LO APRENDIDO SOLO VALE MIENTRAS EL NUMERO SIGA EN LA LISTA (27 dic).
//
// Este set se guardaba para siempre y nadie lo contrastaba: quien estuvo un dia
// en OWNER_NUMBER y ya no esta —un numero que se cambio, uno que se escribio
// mal— seguia siendo dueño PRINCIPAL aunque se quitara del .env, y el guardian,
// que lee el mismo fichero, le devolvia el admin. Un rango que no se puede
// quitar no es un rango, es un agujero.
//
// Ahora, si se sabe que telefono hay detras y no es ninguno de los de ahora, se
// olvida en ese momento. Un @lid del que no se sabe el telefono se queda: no hay
// con que compararlo, y quitarlo dejaria al dueño sin reconocer tras un reinicio.
function yaNoEsDelDueño(bare) {
  const tel = bare.endsWith('@lid') ? lidToPhone.get(bare) : bare;
  if (!tel) return false;
  const num = String(tel).split('@')[0].replace(/\D/g, '');
  return !OWNER_DIGITS_LISTA.some((o) => phoneMatch(num, o));
}

function isKnownOwnerJid(jid) {
  if (!jid) return false;
  const bare = bareJid(jid);
  if (!knownOwnerJids.has(bare)) return false;
  if (!yaNoEsDelDueño(bare)) return true;
  knownOwnerJids.delete(bare);
  scheduleOwnerSave();
  return false;
}

// Vuelca ya lo que estuviera pendiente. El guardado normal espera 5 s, así que
// un apagado dentro de esa ventana se llevaba los JID de owner recién
// aprendidos y el bot volvía a arrancar sin reconocer al dueño hasta que algún
// comando trajera metadata otra vez.
function flushOwnerJids() {
  if (ownerSaveTimer) { clearTimeout(ownerSaveTimer); ownerSaveTimer = null; }
  const tmp = OWNER_JIDS_FILE + '.tmp';
  try {
    fs.mkdirSync(path.dirname(OWNER_JIDS_FILE), { recursive: true });
    fs.writeFileSync(tmp, JSON.stringify([...knownOwnerJids]));
    fs.renameSync(tmp, OWNER_JIDS_FILE);
  } catch { /* si falla, el set en memoria sigue válido */ }
}

// Strip device suffix (xxx:1@lid → xxx@lid). Baileys' msg.key.participant
// can carry a device tag that groupMeta.participants[].id does not, which
// breaks exact-equality lookups by JID.
function bareJid(j) {
  if (!j) return j;
  const at = String(j).indexOf('@');
  if (at < 0) return String(j);
  return String(j).slice(0, at).split(':')[0] + '@' + String(j).slice(at + 1);
}

// Global LID → phone-JID cache. Populated whenever isOwner sees a groupMeta,
// so a co-owner whose LID we've seen in any group will resolve correctly
// even in DMs where we have no metadata to look up.
const lidToPhone = new Map();
const MAX_LID_CACHE = 2000;
// Y el camino de vuelta, telefono -> @lid, con las mismas parejas. Lo usa
// utils/persona.js para encontrar lo que alguien dejo apuntado con su @lid
// cuando ahora llega por su telefono (una mencion, un privado). Se toca en los
// mismos sitios que el otro, alta y desalojo, asi que nunca guarda una pareja
// que el de ida ya no tiene.
const phoneToLid = new Map();

// Y se guardan en disco, no solo en memoria.
//
// Sin esto, CADA reinicio del bot abria una ventana en la que su @lid no
// significaba nada: !inactivos lo listaba, y !relevancia y !vs contestaban
// sobre el, porque los filtros que lo ocultan preguntan "¿este @lid es el
// owner?" y sin el mapeo la respuesta era que no. El bot se reinicia a menudo
// —actualizaciones, tope de RAM, cortes— asi que esa ventana se reabria sola
// una y otra vez.
//
// Se persiste el mapa entero, no solo el del owner: es el mismo dato que evita
// que a cualquiera se le parta el aura y el conteo en dos identidades tras un
// reinicio.
const LID_MAP_FILE = path.join(__dirname, '../../data/lidMap.json');

try {
  const obj = JSON.parse(fs.readFileSync(LID_MAP_FILE, 'utf8'));
  if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) {
      if (k.endsWith('@lid') && typeof v === 'string' && !v.endsWith('@lid')) {
        lidToPhone.set(k, v);
        phoneToLid.set(v, k);
      }
    }
  }
} catch { /* ENOENT o JSON invalido: se empieza vacio y se re-aprende solo */ }

// Y al arrancar se repasa entero, ya con el mapa cargado: el guardian lee el
// fichero, no este set, y no puede esperar a que alguien pregunte por ese JID.
{
  const sobran = [...knownOwnerJids].filter(yaNoEsDelDueño);
  for (const j of sobran) knownOwnerJids.delete(j);
  if (sobran.length) scheduleOwnerSave();
}

let lidSaveTimer = null;
function guardarLidMap() {
  const tmp = LID_MAP_FILE + '.tmp';
  try {
    fs.mkdirSync(path.dirname(LID_MAP_FILE), { recursive: true });
    fs.writeFileSync(tmp, JSON.stringify(Object.fromEntries(lidToPhone)));
    fs.renameSync(tmp, LID_MAP_FILE);
  } catch { /* si falla, el mapa en memoria sigue valido */ }
}
function scheduleLidSave() {
  if (lidSaveTimer) return;
  lidSaveTimer = setTimeout(() => { lidSaveTimer = null; guardarLidMap(); }, 5000);
}
function flushLidMap() {
  if (lidSaveTimer) { clearTimeout(lidSaveTimer); lidSaveTimer = null; }
  guardarLidMap();
}

function rememberMapping(lid, phone) {
  if (!lid || !phone) return;
  const k = bareJid(lid);
  // Solo se guardan pares en el sentido correcto. Si llega invertido se
  // descarta: una entrada telefono->lid ocupa hueco en la caché y además
  // matchesOwners consulta el mapa sin comprobar el sufijo, así que un par al
  // revés puede convertir a cualquiera en candidato a owner.
  if (!k.endsWith('@lid')) return;
  const v = bareJid(phone);
  if (v.endsWith('@lid')) return;
  // LRU de verdad: al reescribir una clave hay que borrarla primero para que
  // vuelva al final del orden de inserción. Sin esto el desalojo es FIFO puro y
  // acaba tirando mapeos que se están usando cada minuto mientras conserva
  // otros vistos una vez y nunca más.
  const yaEstaba = lidToPhone.get(k) === v;
  const suelta = (lid) => {
    const tel = lidToPhone.get(lid);
    if (phoneToLid.get(tel) === lid) phoneToLid.delete(tel);
    lidToPhone.delete(lid);
  };
  if (lidToPhone.has(k)) suelta(k);
  else if (lidToPhone.size >= MAX_LID_CACHE) suelta(lidToPhone.keys().next().value);
  lidToPhone.set(k, v);
  phoneToLid.set(v, k);
  // Solo se guarda cuando el par es NUEVO. Reordenar el LRU pasa en cada
  // mensaje y programar un guardado por cada uno seria escribir el fichero
  // entero cada cinco segundos para nada.
  if (!yaEstaba) scheduleLidSave();
}

// Aprende las correspondencias de la metadata de un grupo.
//
// Baileys rellena `phoneNumber` y `lid` de forma EXCLUYENTE, según cómo esté
// direccionado el grupo (Socket/groups.js:333-341):
//   • grupo LID → id es el @lid y phoneNumber trae el teléfono; lid va vacío.
//   • grupo PN  → id es el teléfono y lid trae el @lid; phoneNumber va vacío.
// Por eso pedir los dos a la vez era una rama imposible, y los grupos
// direccionados por teléfono no aportaban ni una correspondencia.
function indexGroupMeta(groupMeta) {
  if (!groupMeta?.participants) return;
  // Una vez por objeto. Lo llamaban matchOwnerIndex y clavesDeMiembros cada
  // uno con su propio WeakSet-check; si se olvidaba uno, se recorría la lista
  // entera otra vez. Ahora el candado vive aqui y getGroupMeta puede indexar
  // en cuanto llega la metadata, sin esperar a un isOwner posterior.
  if (metasIndexadas.has(groupMeta)) return;
  metasIndexadas.add(groupMeta);
  for (const p of groupMeta.participants) {
    if (!p) continue;
    if (p.phoneNumber && p.id?.endsWith?.('@lid')) rememberMapping(p.id, p.phoneNumber);
    else if (p.lid && p.id) rememberMapping(p.lid, p.id);
    // Y el @usuario, que Baileys ya trae en cada participante. Se aprende aqui
    // y no en el manejador porque esto corre una vez por metadata —da igual si
    // vino de la cache, de una consulta o de la siembra del arranque— y ya
    // esta recorriendo la lista. Requerirlo aqui no cierra ningun circulo:
    // usuarios.js no depende de nadie.
    if (p.username) require('./usuarios').recordarUsuario(p.id, p.username);
  }
}

// Resolve any JID to a stable canonical key. A LID we've already mapped to a
// phone (via the lidToPhone cache populated from groupMeta / participantPn)
// collapses to its bare phone JID; everything else returns its bareJid unchanged.
// This lets stores and lookups compare consistently whether a JID arrived as a
// LID (incoming group messages) or as a phone JID (taps/mentions). When the
// mapping is unknown it falls back to bareJid — i.e. never worse than before.
function canonicalJid(jid) {
  if (!jid) return jid;
  const bare = bareJid(jid);
  if (bare.endsWith('@lid')) {
    const phone = lidToPhone.get(bare);
    if (phone) return phone;
  }
  return bare;
}

// UN @lid QUE EL MAPA NO SABE, SE LE PREGUNTA A LA SESION.
//
// Baileys guarda su propio libro de pares @lid -> telefono (Signal/lid-mapping)
// con todo lo que ha visto al cifrar y descifrar: casi todo el que ha escrito en
// un grupo con el bot dentro esta ahi. Es una lectura LOCAL —cache y disco de
// la sesion, sin una sola peticion a WhatsApp—, asi que no cuesta nada.
//
// Lo usan las explicitas: negaban contra cualquiera cuyo @lid no viniera en la
// metadata (los grupos que esconden el telefono no lo traen nunca), y desde el
// grupo eso era «no he podido traer el gif» todo el rato. Con el telefono real
// delante, el blindaje del dueño decide de verdad en vez de negar por las dudas.
async function resolverLid(sock, jid) {
  if (!jid) return null;
  const bare = bareJid(jid);
  if (!bare.endsWith('@lid')) return bare;
  const ya = lidToPhone.get(bare);
  if (ya) return ya;
  try {
    const pn = await withTimeout(sock?.signalRepository?.lidMapping?.getPNForLID?.(bare), 1500);
    const tel = pn ? String(pn).split('@')[0].split(':')[0].replace(/\D/g, '') : '';
    if (!tel) return null;
    const phone = `${tel}@s.whatsapp.net`;
    rememberMapping(bare, phone);
    return phone;
  } catch { return null; }
}

// LO MISMO, PARA LO QUE SE PREGUNTA CON CADA MENSAJE (27 dic).
//
// Casi todos los mensajes traen las dos formas de quien escribe, y con eso
// basta. El que llega solo con un @lid que el mapa no sabe se quedaba sin
// dueño: si era uno del dueño, el bot le callaba, le contaba los mensajes y le
// pasaba la moderacion como a cualquiera, con el par guardado en su propia
// sesion. Ahora se pregunta antes de decidir nada sobre el.
//
// Es la misma lectura local, y lo que la sesion tampoco sabe no se vuelve a
// buscar en diez minutos: sin eso serian dos lecturas de disco por mensaje.
const lidSinRespuesta = new Map();
const LID_SIN_RESPUESTA_MS = 10 * 60 * 1000;
function faltaConocer(sock, jid) {
  const bare = bareJid(jid);
  if (!bare || !String(bare).endsWith('@lid') || lidToPhone.has(bare)) return false;
  if (typeof sock?.signalRepository?.lidMapping?.getPNForLID !== 'function') return false;
  return !(Date.now() - (lidSinRespuesta.get(bare) || 0) < LID_SIN_RESPUESTA_MS);
}
async function conocerLid(sock, jid) {
  if (!faltaConocer(sock, jid)) return;
  const bare = bareJid(jid);
  if (await resolverLid(sock, bare)) { lidSinRespuesta.delete(bare); return; }
  if (lidSinRespuesta.size >= MAX_LID_CACHE) lidSinRespuesta.delete(lidSinRespuesta.keys().next().value);
  lidSinRespuesta.set(bare, Date.now());
}

// El @lid de un telefono, si el bot lo sabe. null si no.
function lidDe(jid) {
  if (!jid) return null;
  return phoneToLid.get(bareJid(jid)) || null;
}

// True when two JIDs refer to the same person, bridging LID↔phone through the
// cache. Use this instead of `bareJid(a) === bareJid(b)` whenever one side may
// be a mention (phone form) and the other an incoming message (LID form).
function sameUser(a, b) {
  if (!a || !b) return false;
  if (bareJid(a) === bareJid(b)) return true;
  return canonicalJid(a) === canonicalJid(b);
}

// Metadatas ya indexadas. Es un WeakSet a propósito: la clave es el propio
// objeto, así que en cuanto la caché de metadata lo tira y se pide uno nuevo
// (cualquier alta o baja en el grupo la invalida) el nuevo se vuelve a indexar
// solo, y esto no retiene memoria de grupos que ya no se usan.
//
// Sin este control, indexGroupMeta recorría la lista ENTERA de participantes en
// cada comprobación de owner: una por mensaje, y una por miembro dentro de cada
// scan, lo que volvía cuadrático un escaneo de purga.
const metasIndexadas = new WeakSet();

// Índice por metadata: cualquiera de las formas de un participante -> el
// participante. Se construye una vez por objeto de metadata en lugar de
// recorrer la lista entera en cada búsqueda, que es lo que hacía cuadrático
// cualquier comando que comprobara algo miembro a miembro.
const indicePorMeta = new WeakMap();

function participantePorJid(groupMeta, bare) {
  if (!groupMeta?.participants) return null;
  let idx = indicePorMeta.get(groupMeta);
  if (!idx) {
    idx = new Map();
    for (const p of groupMeta.participants) {
      if (!p) continue;
      for (const f of [p.id, p.lid, p.phoneNumber]) {
        if (f) idx.set(bareJid(f), p);
      }
    }
    indicePorMeta.set(groupMeta, idx);
  }
  return idx.get(bare) || null;
}

// Devuelve el ÍNDICE del owner que coincide con `jid` (en cualquiera de sus
// formas), o -1 si ninguno. Devolver el índice y no un booleano permite a
// isOwner saber si el que coincidió es el principal sin repetir toda la
// resolución una segunda vez. Compartido por isOwner e isMainOwner.
function matchOwnerIndex(jid, groupMeta, owners) {
  if (!jid) return -1;

  // Efecto lateral: toda comprobación de owner que traiga metadata refresca el
  // mapa global de LID. Una sola vez por objeto de metadata (lo guarda
  // indexGroupMeta).
  if (groupMeta) indexGroupMeta(groupMeta);

  const bare = bareJid(jid);
  const candidates = new Set([jid, bare]);

  // Match against any participant whose id / lid / phoneNumber form equals
  // the sender's JID. Modern groups inconsistently store the canonical id
  // (sometimes the LID, sometimes the phone JID), so a single-field lookup
  // misses half the cases.
  const p = participantePorJid(groupMeta, bare);
  if (p) {
    if (p.id) candidates.add(p.id);
    if (p.lid) candidates.add(p.lid);
    if (p.phoneNumber) candidates.add(p.phoneNumber);
  }

  // Fallback: global cache populated from prior group metas. Works for DMs
  // and for groups where the current meta fetch failed.
  const cachedPhone = lidToPhone.get(bare);
  if (cachedPhone) candidates.add(cachedPhone);

  // LOS DIGITOS DE UN @lid NO SE COMPARAN CONTRA UN TELEFONO.
  //
  // Aqui entraba TODO candidato, el @lid crudo incluido, y sus digitos pasaban
  // por phoneMatch, que hace coincidencia POR SUFIJO a partir de diez digitos.
  // O sea que un @lid cuyos ultimos digitos coincidieran con el numero del
  // owner lo convertia en owner.
  //
  // La probabilidad es minima; la contradiccion no. isBotJid, en este mismo
  // fichero, dice literalmente que LID y telefono viven en espacios distintos y
  // que cruzar sus digitos arriesga un falso positivo, y por eso solo compara
  // cuando los dos lados son telefono. Dos funciones del mismo fichero no
  // pueden seguir criterios opuestos sobre la misma pregunta.
  //
  // Un @lid sigue sirviendo para ENCONTRAR a la persona —por el indice de
  // participantes y por el mapa aprendido, que es como se resuelve de verdad—,
  // pero no para compararse contra un numero de telefono.
  for (const c of candidates) {
    const cs = String(c);
    if (cs.endsWith('@lid')) continue;
    const num = cs.replace(/@[^@]+$/, '').replace(/\D/g, '');
    if (!num) continue;
    const i = owners.findIndex(o => phoneMatch(num, o));
    if (i >= 0) return i;
  }
  return -1;
}

function matchesOwners(jid, groupMeta, owners) {
  return matchOwnerIndex(jid, groupMeta, owners) >= 0;
}

// Argentina inserts a mobile "9" right after the country code 54 (549 11...)
// that is present in some JID forms and absent in others. A plain suffix match
// misses that because the difference is in the MIDDLE, not a prefix. Normalize
// by dropping that "9" so both forms collapse to the same canonical string.
function stripArNine(d) {
  return d.startsWith('549') ? '54' + d.slice(3) : d;
}

// True when two phone-digit strings refer to the same number. Handles:
//  - exact equality,
//  - optional country-code prefix (suffix match, only for full-length numbers),
//  - the Argentina mobile "9" (via canonicalization).
// Kept strict (shorter operand must be >= 10 digits) so a short/misconfigured
// owner value can never suffix-match an arbitrary member.
function phoneMatch(a, b) {
  if (!a || !b) return false;
  const variants = [[a, b], [stripArNine(a), stripArNine(b)]];
  for (const [x, y] of variants) {
    if (x === y) return true;
    const shorter = x.length <= y.length ? x : y;
    const longer  = x.length <= y.length ? y : x;
    if (shorter.length >= 10 && longer.endsWith(shorter)) return true;
  }
  return false;
}

function isOwner(jid, fromMe, groupMeta) {
  if (fromMe) return true;
  // Mismo atajo que isMainOwner: un JID ya confirmado como owner en una
  // comprobación anterior (con metadata) vale igual aquí. Sin esto, para el
  // MISMO jid isMainOwner devolvía true e isOwner false en cuanto faltaba la
  // metadata, y toda la maquinaria de exención (que se apoya en isOwner)
  // dejaba de proteger al dueño. El set solo contiene el owner principal ya
  // verificado, así que no relaja nada.
  if (isKnownOwnerJid(jid)) return true;
  // Las del dueño van SIEMPRE delante, así que un índice por debajo de cuántas
  // hay significa que el que coincidió es él. Antes se resolvía todo una
  // segunda vez solo para averiguar eso, repitiendo el barrido completo de
  // participantes.
  //
  // Era `i === 0` de cuando el dueño era un numero y solo uno. Con dos lineas,
  // ese cero dejaba la segunda fuera del set de JID aprendidos: seguiria siendo
  // dueño, pero solo cuando hubiera metadata delante — y el contador de
  // mensajes, que es el que la excluye del ranking, corre sin ella.
  const i = matchOwnerIndex(jid, groupMeta, ALL_OWNER_DIGITS);
  if (i >= 0 && i < OWNER_DIGITS_LISTA.length) noteOwnerJid(jid);
  return i >= 0;
}

// True only for the owner's own lines (config.ownerNumbers), not the co-owners.
// Used to exclude the owner's own messages from the activity ranking (!count)
// without also excluding co-owners.
//
// Fast path: a LID we've already confirmed as the owner (learned from a prior
// check that had metadata) matches instantly, with no resolution — this is what
// makes the exclusion reliable in the counter's hot path. Slow path: resolve
// against config numbers, and if it matches, LEARN the JID so next time is
// instant even without metadata.
function isMainOwner(jid, fromMe, groupMeta) {
  if (fromMe) return true;
  if (isKnownOwnerJid(jid)) return true;
  const ok = matchesOwners(jid, groupMeta, OWNER_DIGITS_LISTA);
  if (ok) noteOwnerJid(jid);
  return ok;
}

// True if `jid` is the bot's own account, in any JID form. Used to stop the bot
// from kicking or demoting itself (which would remove it from the group or
// strip the admin it needs to moderate).
function isBotJid(sock, jid) {
  if (!jid || !sock?.user) return false;
  const t = bareJid(jid);
  const mine = [sock.user.id, sock.user.lid].filter(Boolean).map(bareJid);
  if (mine.includes(t)) return true;
  // Phone-form comparison only when both sides are phone JIDs — LID and phone
  // live in different namespaces, so cross-comparing their digits would risk a
  // false positive.
  if (t.endsWith('@s.whatsapp.net')) {
    const tnum = t.replace(/@.*/, '').replace(/\D/g, '');
    return mine.some(m => m.endsWith('@s.whatsapp.net') && m.replace(/@.*/, '').replace(/\D/g, '') === tnum);
  }
  return false;
}

// EL GUARDIAN, EN CUALQUIERA DE SUS FORMAS. Es el numero de GUARDIAN: la segunda
// cuenta que le devuelve el admin al bot. Sin GUARDIAN puesto, nadie lo es.
//
// Aqui y no repetido en cada sitio: el purge lo miraba, la sancion de admins lo
// miraba con otro codigo, y *!fkban*, *!listanegra*, *!p* y *!kick* no lo miraban
// — cualquier admin podia vetarlo de todos los grupos con un comando.
function esGuardian(jid, groupMeta = null) {
  const g = String(config.guardian || '').replace(/\D/g, '');
  if (!jid || !g) return false;
  const bare = bareJid(jid);
  const p = participantePorJid(groupMeta, bare) || participantePorJid(groupMeta, canonicalJid(jid));
  return [bare, canonicalJid(jid), p?.id, p?.lid, p?.phoneNumber].filter(Boolean)
    .map((f) => bareJid(f)).filter((f) => !String(f).endsWith('@lid'))
    .some((f) => phoneMatch(String(f).split('@')[0].replace(/\D/g, ''), g));
}

// EL TIER DUEÑO Y EL GUARDIÁN, de una vez: de quien no se guarda ni se cuenta nada.
const esDeCasa = (jid, groupMeta = null) => isOwner(jid, false, groupMeta) || esGuardian(jid, groupMeta);

// El contacto que enseñan el menú y *!adm*. Con uno de casa puesto en CONTACTO, el
// bot le daría a todo el grupo el número de quien lo lleva: ese no sale (27 dic).
const contactoPublico = () => (config.contacto && !esDeCasa(`${config.contacto}@s.whatsapp.net`) ? config.contacto : '');

// True if the bot itself holds admin in this group. Lets moderation features
// tell the difference between "nobody broke a rule" and "I can't act because
// I'm not admin".
const botAdminPorMeta = new WeakMap();
function isBotAdmin(sock, groupMeta) {
  if (!groupMeta?.participants || !sock?.user) return false;
  const cached = botAdminPorMeta.get(groupMeta);
  if (cached !== undefined) return cached;
  let ok = false;
  const mine = [sock.user.id, sock.user.lid].filter(Boolean);
  for (const j of mine) {
    const p = participantePorJid(groupMeta, bareJid(j));
    if (p && (p.admin === 'admin' || p.admin === 'superadmin')) { ok = true; break; }
  }
  if (!ok) {
    ok = groupMeta.participants.some(p =>
      p && (p.admin === 'admin' || p.admin === 'superadmin') &&
      [p.id, p.lid, p.phoneNumber].some(f => f && isBotJid(sock, f))
    );
  }
  botAdminPorMeta.set(groupMeta, ok);
  return ok;
}

// ¿Es el bot el CREADOR del grupo? Es la unica proteccion de verdad que existe
// contra que le quiten el admin, y no la da el codigo: la da WhatsApp. Al
// creador —`superadmin` en la metadata— no le puede quitar el admin ningun otro
// admin. Al resto, cualquiera de ellos.
//
// De ahi que esto no sea un detalle informativo: mientras el bot sea un admin
// corriente, cualquier admin del grupo puede desarmarlo entero —antilink,
// historias, expulsiones— y lo unico que el bot puede hacer es avisar y apuntar
// la deuda. Si el bot creo el grupo, ese ataque no existe.
//
// No se puede cambiar sobre un grupo ya creado: se decide el dia que se crea.
function esBotCreador(sock, groupMeta) {
  if (!groupMeta?.participants || !sock?.user) return false;
  const mine = [sock.user.id, sock.user.lid].filter(Boolean);
  for (const j of mine) {
    const p = participantePorJid(groupMeta, bareJid(j));
    if (p?.admin === 'superadmin') return true;
  }
  return groupMeta.participants.some(p =>
    p?.admin === 'superadmin' &&
    [p.id, p.lid, p.phoneNumber].some(f => f && isBotJid(sock, f))
  );
}

const adminPorLista = new WeakMap();
function isAdmin(participants, jid) {
  if (!participants || !jid) return false;
  let idx = adminPorLista.get(participants);
  if (!idx) {
    idx = new Map();
    for (const x of participants) {
      if (!x) continue;
      const flag = x.admin === 'admin' || x.admin === 'superadmin';
      for (const f of [x.id, x.lid, x.phoneNumber]) {
        if (f) idx.set(bareJid(f), flag);
      }
    }
    adminPorLista.set(participants, idx);
  }
  const bare = bareJid(jid);
  if (idx.has(bare)) return idx.get(bare);
  const can = canonicalJid(jid);
  if (can !== bare && idx.has(can)) return idx.get(can);
  // Forma que no está en la metadata (teléfono vs @lid, mapeo aprendido
  // después). Se recorre una vez y, SI HAY HIT, se cachea.
  //
  // El NO no se cachea: el mapeo lid→teléfono puede aprenderse un mensaje
  // después y un negativo congelado dejaría de reconocer a un admin para
  // siempre en este objeto de metadata (10 min de TTL).
  const claves = new Set([bare, can].filter(Boolean));
  for (const x of participants) {
    if (!x) continue;
    const hit = [x.id, x.lid, x.phoneNumber].some(f => f && (
      claves.has(bareJid(f)) || claves.has(canonicalJid(f))
    ));
    if (hit) {
      const flag = x.admin === 'admin' || x.admin === 'superadmin';
      idx.set(bare, flag);
      if (can) idx.set(can, flag);
      return flag;
    }
  }
  return false;
}

// Claves de todos los que están AHORA MISMO en el grupo, en todas sus formas
// (id, lid, phoneNumber) y también en su forma canónica. Se construye una vez
// por objeto de metadata: cualquier alta o baja invalida la caché de metadata,
// así que el WeakMap se vacía solo y no hay riesgo de listar a un ex-miembro.
//
// El índice se levanta DESPUÉS de indexGroupMeta para que canonicalJid ya
// conozca las correspondencias LID↔teléfono de este grupo; si no, un conteo
// guardado bajo el teléfono no encontraría al participante guardado por @lid.
const indiceMiembros = new WeakMap();

function clavesDeMiembros(groupMeta) {
  let set = indiceMiembros.get(groupMeta);
  if (set) return set;
  indexGroupMeta(groupMeta);
  set = new Set();
  for (const p of groupMeta.participants) {
    if (!p) continue;
    for (const f of [p.id, p.lid, p.phoneNumber]) {
      if (!f) continue;
      set.add(bareJid(f));
      set.add(canonicalJid(f));
    }
  }
  indiceMiembros.set(groupMeta, set);
  return set;
}

// ¿Sigue esta persona en el grupo?
//
// Sin metadata (el fetch pudo fallar) devuelve true: preferimos un ranking con
// algún ex-miembro colado a un ranking vacío por un fallo de red.
function esMiembroActual(groupMeta, jid) {
  if (!groupMeta?.participants?.length) return true;
  if (!jid) return false;
  const set = clavesDeMiembros(groupMeta);
  if (set.has(bareJid(jid)) || set.has(canonicalJid(jid))) return true;
  // El índice se hizo con lo que se sabía al llegar la ficha. En un grupo que
  // esconde los teléfonos, el par de cada uno se aprende cuando escribe: su
  // @lid sí está en la lista.
  //
  // Y NADA MÁS (27 dic). Aquí había un respaldo para el dueño, «si es él, está»,
  // de cuando su @lid se aprendía tarde. El aura es una sola para todos los grupos
  // desde el 11 de octubre, así que cualquier línea suya salía en el *!top* de
  // cualquier grupo, estuviera dentro o no: un número que ahí nadie conoce, el
  // primero de la lista. Ahora se pregunta como a todos.
  return set.has(lidDe(jid));
}

// Deja en la lista solo a los que siguen en el grupo. `users` es un array de
// objetos con `.jid` (lo que devuelve getActiveUsers). Va en O(n) gracias al
// índice: cruzar cada conteo contra cada participante era cuadrático y en un
// grupo grande se notaba en cada ranking.
//
// `estricto`: sin lista de miembros no pasa nadie. Lo usa el aura, que es una
// sola para todos los grupos: sin esto, un fallo al pedir los miembros pintaba
// en un grupo el ranking con la gente de los demas, menciones incluidas.
function soloMiembros(users, groupMeta, estricto = false) {
  if (!groupMeta?.participants?.length) return estricto ? [] : users;
  return users.filter(u => esMiembroActual(groupMeta, u?.jid));
}

// Canonical sender. In groups msg.key.remoteJid is the GROUP JID;
// the actual sender lives in msg.key.participant. Falls back to remoteJid for DMs.
function getSender(msg) {
  const p = msg?.key?.participant || msg?.key?.remoteJid;
  const alt = msg?.key?.participantAlt || msg?.key?.participantPn;
  if (alt && msg.key.participant) {
    const altEsLid = msg.key.addressingMode
      ? msg.key.addressingMode !== 'lid'
      : String(alt).endsWith('@lid');
    if (altEsLid) rememberMapping(alt, msg.key.participant);
    else rememberMapping(msg.key.participant, alt);
  }

  // ─── Y TAMBIEN SE APRENDE DE UN PRIVADO ─────────────────────────────────
  //
  // Lo de arriba solo mira `participant`, que EN UN PRIVADO NO EXISTE: es un
  // campo de grupo. Asi que de un chat a solas no se aprendia nunca la
  // equivalencia entre el LID de alguien y su telefono.
  //
  // Eso se nota justo donde mas duele. Si WhatsApp direcciona a una persona por
  // LID y esa persona NUNCA ha escrito en el grupo, el bot no tiene forma de
  // saber que ese `@lid` es su numero — y en el privado se queda mudo, porque
  // `ownerEnPrivado` no la reconoce. Le paso al dueño con su segunda linea: el
  // +33 funcionaba porque su LID se habia aprendido en el grupo, y el +57 no
  // habia hablado alli todavia.
  //
  // En un privado los dos lados de la pareja vienen en la clave: `remoteJid` es
  // como se dirige WhatsApp al chat, y `remoteJidAlt` es la otra forma del
  // mismo. Con eso basta, y se aprende igual que en un grupo.
  const rj = msg?.key?.remoteJid;
  const rAlt = msg?.key?.remoteJidAlt;
  if (rj && rAlt && !String(rj).endsWith('@g.us')) {
    if (String(rAlt).endsWith('@lid')) rememberMapping(rAlt, rj);
    else if (String(rj).endsWith('@lid')) rememberMapping(rj, rAlt);
  }

  return p;
}

// Combined owner-or-admin gate. Owner is checked first because it's the cheap
// path and short-circuits the participants scan.
function isGroupAdmin(sender, fromMe, groupMeta) {
  return isOwner(sender, fromMe, groupMeta) || isAdmin(groupMeta?.participants, sender);
}

// Mention/reply target. Returns null when neither is present.
function contextoDe(msg) {
  if (!msg?.message) return null;
  const nodos = [msg.message];
  for (const v of Object.values(msg.message)) {
    if (v && typeof v === 'object') nodos.push(v);
  }
  for (const nodo of nodos) {
    const ctx = nodo?.contextInfo;
    if (ctx?.mentionedJid?.[0] || ctx?.participant) return ctx;
  }
  return null;
}
function getTarget(msg) {
  const ctx = contextoDe(msg);
  return ctx ? (ctx.mentionedJid?.[0] || ctx.participant) : null;
}

// Same as getTarget but defaults to the sender — used by !sexy/!gay/etc.
function getTargetOrSelf(msg) {
  return getTarget(msg) || getSender(msg);
}

function extractText(msg) {
  const m = msg.message;
  return (
    m?.conversation ||
    m?.extendedTextMessage?.text ||
    m?.imageMessage?.caption ||
    m?.videoMessage?.caption ||
    m?.documentMessage?.caption ||
    ''
  );
}

function extractQuotedText(msg) {
  const q = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
  if (!q) return null;
  return (
    q.conversation ||
    q.extendedTextMessage?.text ||
    q.imageMessage?.caption ||
    q.videoMessage?.caption ||
    q.documentMessage?.caption ||
    null
  );
}

// El "info" (bio) de una cuenta y cuándo lo escribió.
//
// OJO con la forma del dato, que ya costó 25 frases muertas en !roast: Baileys
// resuelve fetchStatus por USync y devuelve `result.list`, es decir un ARRAY de
// { id, status: { status, setAt } } — NO un objeto con .status de texto
// (Socket/chats.js:170-179 y WAUSync/Protocols/USyncStatusProtocol.js). Leer
// `res.status` directamente da undefined SIEMPRE, sin fallar ni avisar.
//
// Devuelve { status, setAt } con status string o null, y setAt en ms (0 si no
// se sabe). Nunca lanza: quien llama solo tiene que mirar el resultado.
async function fetchAbout(sock, jid) {
  try {
    // Tope: fetchStatus se queda colgado con el socket a medias y !roast se
    // quedaba esperando una bio que no iba a llegar nunca.
    const list = await withTimeout(sock.fetchStatus(jid), TOPE_CONSULTA);
    const entry = Array.isArray(list) ? list[0] : list;
    // Segun la version, el nodo llega envuelto en .status o plano.
    const st = entry?.status && typeof entry.status === 'object' ? entry.status : entry;
    if (!st) return null;
    const setAt = st.setAt instanceof Date ? st.setAt.getTime() : (st.setAt ? +st.setAt : 0);
    const text = typeof st.status === 'string' ? st.status : null;
    return { status: text, setAt: Number.isFinite(setAt) ? setAt : 0 };
  } catch { return null; }
}

// Cuando WhatsApp responde con un nodo <error>, Baileys lo convierte en
// Boom(texto, { data: codigo }) (WABinary/generic-utils.js:assertNodeErrorFree).
// El único código que significa "de verdad no hay foto" es el de recurso no
// encontrado. Cualquier otro fallo — timeout, límite de peticiones, conexión
// caída — NO dice nada sobre si la foto existe, y tratarlo igual es mentir con
// seguridad sobre algo que en realidad no se pudo comprobar.
const SIN_FOTO_CODIGOS = new Set([404, 421]);
const SIN_FOTO_TEXTO = /item-not-found|not-found/i;

function esFalloDeSinFoto(err) {
  if (SIN_FOTO_CODIGOS.has(err?.data)) return true;
  const texto = err?.output?.payload?.message || err?.message || '';
  return SIN_FOTO_TEXTO.test(texto);
}

// FOTO RESTRINGIDA POR PRIVACIDAD. Es un tercer caso y no estaba contemplado:
// solo habia "no tiene foto" y "hipo de red".
//
// Cuando alguien tiene la foto limitada a sus contactos, WhatsApp no responde
// 404 —la foto EXISTE— sino no-autorizado. Eso caia en el saco de los fallos
// pasajeros, asi que el bot reintentaba tres veces, se comia 2,1 s y acababa
// diciendo "fallo de red o limite de peticiones, prueba otra vez en un rato".
//
// Las dos mitades de esa frase son falsas. No es un fallo de red, y probar otra
// vez no va a funcionar nunca: la restriccion no se cae sola. Quien lo pide se
// queda reintentando contra una pared que el bot le describe como un charco.
const RESTRINGIDA_CODIGOS = new Set([401, 403]);
const RESTRINGIDA_TEXTO = /not-authorized|forbidden|unauthorized|privacy/i;

function esFotoRestringida(err) {
  if (RESTRINGIDA_CODIGOS.has(err?.data)) return true;
  const texto = err?.output?.payload?.message || err?.message || '';
  return RESTRINGIDA_TEXTO.test(texto);
}

// Foto de perfil con reintento. Diferencia "confirmado sin foto" (null, sin
// reintentar — no tiene sentido reintentar un hecho) de "fallo pasajero"
// (reintenta un par de veces con una pausa corta, y si persiste, LANZA en vez
// de devolver null, para que quien llama no confunda un hipo de red con una
// foto oculta). Sin esto, cualquier timeout o límite de peticiones de
// WhatsApp hacía que el bot dijera "no tiene foto" cuando en realidad no supo.
// SE PIDE POR LAS DOS FORMAS DE LA PERSONA, Y ESTE ERA EL FALLO GORDO.
//
// En un grupo LID la mencion llega como @lid, y a `profilePictureUrl` se le
// pasaba tal cual. WhatsApp rechaza esa consulta —no sirve la foto por un LID
// crudo— con un 403/not-authorized, que es EXACTAMENTE la misma respuesta que
// da cuando la foto es privada de verdad. El bot lo leia como privacidad y
// contestaba "tiene la foto limitada a sus contactos" a gente con la foto
// PUBLICA. Y pasaba casi siempre, porque casi todas las menciones son @lid.
//
// Se prueba primero la forma canonica (el telefono, cuando se conoce) y solo
// despues la cruda. Y una foto solo se declara restringida si LAS DOS formas
// lo dicen: con una sola no se distingue "no me la enseña" de "no sabes
// preguntar".
// Y DOS INTENTOS MAS antes de rendirse, por lo que se vio el 10 oct con un
// numero de Mexico: el dueño veia la foto y el bot decia «limitada».
//   · El otro formato del numero mexicano. onWhatsApp devuelve 521XXXXXXXXXX
//     (el 1 de movil de antes) y hay cuentas que solo contestan por 52XXXXXXXXXX,
//     o al reves.
//   · La miniatura ('preview') cuando la grande ('image') se deniega. WhatsApp
//     las trata aparte, y una foto pequeña es mejor que un «no se puede».
function variantesMx(jid) {
  const m = /^52(1?)(\d{10})@s\.whatsapp\.net$/.exec(bareJid(jid) || '');
  if (!m) return [];
  return [m[1] ? `52${m[2]}@s.whatsapp.net` : `521${m[2]}@s.whatsapp.net`];
}

// `fondo`: va detrás y solo puede gastar la mitad del cupo de fotos (índice de
// huellas, *!scan*, limpieza). `propia`: nadie la ha pedido con un comando, la
// hace el bot por su cuenta, y lleva además su propio tope (utils/ritmo.js).
//
// LO PROPIO PREGUNTA UNA VEZ (22 dic). Los intentos de arriba son para quien
// está esperando una foto. Al índice cada foto privada le costaba hasta cuatro
// consultas (dos formas, y la miniatura de cada una) para acabar sin nada.
async function fetchPfpUrl(sock, jid, tipo = 'image', intentos = 2, { fondo = false, propia = false } = {}) {
  const marca = sock?.__conRitmo ? require('./ritmo').marcaDe({ fondo, propia }) : null;
  const extra = marca ? [marca] : [];
  const canon = canonicalJid(jid);
  if (propia) return intentarPfp(sock, canon || jid, tipo, 0, extra);
  const base = canon && canon !== bareJid(jid) ? [canon, jid] : [jid];
  const formas = [...base, ...base.flatMap(variantesMx).filter((f) => !base.includes(f))];
  let restringidaEnTodas = null;
  for (const forma of formas) {
    try {
      return await intentarPfp(sock, forma, tipo, intentos, extra);
    } catch (err) {
      if (!err?.restringida) throw err;   // fallo de red: no lo tapa otra forma
      restringidaEnTodas = err;
    }
  }
  if (tipo === 'image') {
    for (const forma of formas) {
      try {
        const url = await intentarPfp(sock, forma, 'preview', 0, extra);
        if (url) return url;
      } catch (err) {
        if (!err?.restringida) break;
      }
    }
  }
  throw restringidaEnTodas;
}

async function intentarPfp(sock, jid, tipo, intentos, extra = []) {
  let ultimoError = null;
  for (let i = 0; i <= intentos; i++) {
    try {
      return await withTimeout(sock.profilePictureUrl(jid, tipo, ...extra), TOPE_CONSULTA);
    } catch (err) {
      if (esFalloDeSinFoto(err)) return null;
      // Restringida: NO se reintenta. Reintentar un permiso denegado es gastar
      // tres peticiones y dos segundos para que te lo denieguen tres veces.
      if (esFotoRestringida(err)) { err.restringida = true; throw err; }
      // Un tope del ritmo (utils/ritmo.js) no se arregla reintentando: se
      // devuelve tal cual, como «no se sabe».
      if (err?.code === 'TOPE_HORA' || err?.code === 'TOPE_DIARIO') throw err;
      ultimoError = err;
      // 700 ms y no 250, y la diferencia no es de rendimiento.
      //
      // Bajarlo a 250 ahorraba poco mas de un segundo en el caso raro de que
      // los tres intentos fallen, y a cambio apretaba tres consultas de perfil
      // en 750 ms. Con la cuenta en revision de WhatsApp, tres peticiones
      // seguidas contra el mismo endpoint en menos de un segundo es justo la
      // forma de una automatizacion; repartidas en dos segundos, no.
      //
      // El reintento existe para un fallo de red pasajero, y un fallo de red
      // pasajero no se arregla en 250 ms.
      if (i < intentos) await new Promise((r) => setTimeout(r, 700 * (i + 1)));
    }
  }
  throw ultimoError;
}


// ─── Restricción de contacto de WhatsApp ("reachout timelock") ───────────────
//
// WhatsApp limita a las cuentas nuevas o marcadas para que no puedan escribir a
// desconocidos ni meterlos en grupos. Cuando está activa, *!add* falla con
// `account_reachout_restricted` — y el error NO es del número al que se intenta
// añadir: es del bot. Eso confunde muchísimo, porque el owner prueba con otro
// número y también falla.
//
// Baileys avisa por `connection.update` con la fecha en que se levanta.
//
// Ya no lo consulta ningún comando: existía para que *!add* pudiera explicar
// por qué fallaba, y *!add* se ha quitado. Lo que se conserva es el AVISO EN EL
// LOG, y se conserva a propósito: que WhatsApp marque la cuenta es justo la
// señal temprana de que algo la está poniendo en el punto de mira. Quitar el
// canario por haber quitado el comando sería quedarse sin la alarma.
// ─── EL @lid DE CADA NÚMERO DEL DUEÑO, APRENDIDO AL CONECTAR (2 nov) ─────────
//
// El dueño: «no le da el admin automáticamente a mis otros números +57». En
// los grupos de ahora la gente llega por su @lid, y el bot solo sabía cuál era
// el de un número del dueño si alguna vez lo había visto con el teléfono al
// lado (una metadata con phoneNumber, un evento con authorPn). De los números
// que el dueño casi no usa no lo había visto nunca: para el bot eran un @lid
// cualquiera, y ni el repaso de admin ni el revert los reconocían.
//
// Al conectar se le pregunta a la sesión por el @lid de cada número del tier
// dueño. Baileys mira primero lo que ya tiene guardado y solo consulta a
// WhatsApp los que no sabe: un puñado de números, una vez, y lo que aprende se
// queda guardado (en su almacén y en el mapa de aquí). Los que no salen se
// vuelven a intentar al día siguiente, no en cada reconexión.
//
// Y se escriben en data/lidsDuenos.json, que lee el guardián: es otro proceso
// y sin esto tenía el mismo hueco.
let FICHERO_LIDS_DUENOS = path.join(__dirname, '../../data/lidsDuenos.json');
let lidsDueñosIntento = new Map();   // teléfono -> cuándo se preguntó
async function aprenderLidsDeDueños(sock, ahora = Date.now()) {
  const tels = [...new Set(ALL_OWNER_DIGITS)].filter((d) => d.length >= 8).map((d) => `${d}@s.whatsapp.net`);
  const faltan = tels.filter((t) => !phoneToLid.get(t) && !(ahora - (lidsDueñosIntento.get(t) || 0) < 24 * 60 * 60 * 1000));
  let aprendidos = 0;
  const lm = sock?.signalRepository?.lidMapping;
  if (faltan.length && lm?.getLIDsForPNs) {
    for (const t of faltan) lidsDueñosIntento.set(t, ahora);
    let pares = null;
    try { pares = await withTimeout(lm.getLIDsForPNs(faltan), 15000); } catch { pares = null; }
    for (const par of pares || []) {
      const lid = bareJid(par?.lid || '');
      const tel = bareJid(par?.pn || '');
      if (!lid.endsWith('@lid') || !tel.endsWith('@s.whatsapp.net')) continue;
      const nuevo = !phoneToLid.get(tel);
      rememberMapping(lid, tel);
      // Al set de JID del dueño solo van los del dueño: ese set hace dueño
      // PRINCIPAL a quien esté dentro, y un co-dueño no lo es.
      const num = tel.split('@')[0];
      if (OWNER_DIGITS_LISTA.some((o) => phoneMatch(num, o))) noteOwnerJid(lid);
      if (nuevo) aprendidos++;
    }
  }
  const lista = tels.map((t) => ({ lid: phoneToLid.get(t), tel: t.split('@')[0] })).filter((x) => x.lid);
  try {
    fs.mkdirSync(path.dirname(FICHERO_LIDS_DUENOS), { recursive: true });
    const tmp = FICHERO_LIDS_DUENOS + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(lista.map((x) => x.lid)));
    fs.renameSync(tmp, FICHERO_LIDS_DUENOS);
  } catch { /* el guardián se queda con lo que ya tuviera */ }
  return { aprendidos, conocidos: lista.length, total: tels.length };
}

let restriccionContacto = null;   // { hasta: Date } o null

function anotarRestriccionContacto(info) {
  if (!info || !info.isActive) { restriccionContacto = null; return; }
  restriccionContacto = { hasta: info.timeEnforcementEnds || null };
}

// EL PRIVADO DEL DUEÑO PRINCIPAL (11 nov). El dueño: «solo yo puedo tener
// acceso a esos comandos al DM». Los del aura (*!aura*, *!premiar*, *!dar*,
// *!banco*…) contestaban «eso en el grupo» también a él. El aura es una sola
// en todos los grupos, así que jugarla por privado es la misma cuenta: a él
// se le deja; a nadie más, ni a los co-dueños. Se miran todas las formas del
// privado (por @lid el teléfono solo viene en remoteJidAlt).
function dueñoEnPrivado(msg) {
  const k = msg?.key || {};
  if (String(k.remoteJid || '').endsWith('@g.us')) return false;
  if (k.fromMe) return true;
  const formas = [getSender(msg), k.remoteJid, k.remoteJidAlt, k.participantAlt, k.participantPn]
    .filter(Boolean).flatMap((f) => [f, canonicalJid(f)]).filter(Boolean);
  return formas.some((f) => isMainOwner(f, false, null));
}
// ¿Puede ir aquí un comando de grupo? En un grupo, sí; por privado, solo él.
const enGrupoODueño = (msg) => String(msg?.key?.remoteJid || '').endsWith('@g.us') || dueñoEnPrivado(msg);

// AL DUEÑO NO LE FRENA NINGUNA ESPERA DEL AURA (11 nov). «Haz que yo no
// tenga cooldown en ningún comando de aura.» Tirada, apuesta, top, robo y
// asalto, butrón, objeto de ventaja y banco. Solo el dueño principal, como
// todo lo suyo del aura; lo que protege a OTRO (su escudo, su caja blindada)
// sigue valiendo contra él.
function sinEsperaAura(msg, groupMeta = null) {
  return isMainOwner(getSender(msg), Boolean(msg?.key?.fromMe), groupMeta) || dueñoEnPrivado(msg);
}

// Por privado no hay a quién mencionar, así que se le nombra por su número:
// *!premiar 573001234567 500*. Un token de 8 a 15 cifras (con + delante si
// se quiere); una cantidad de aura no llega a tanto (el premio máximo tiene 7).
// Devuelve el JID y los argumentos sin ese token, para que la cantidad no lo lea.
function numeroEnArgs(args) {
  const lista = Array.isArray(args) ? args : [];
  const i = lista.findIndex((a) => /^\+?\d{8,15}$/.test(String(a || '').trim()));
  if (i < 0) return { jid: null, resto: lista };
  const digitos = String(lista[i]).replace(/\D/g, '');
  return { jid: `${digitos}@s.whatsapp.net`, resto: lista.filter((_, j) => j !== i) };
}

module.exports = {
  sinEsperaAura,
  dueñoEnPrivado,
  enGrupoODueño,
  numeroEnArgs,
  resolverLid,
  conocerLid,
  contextoDe,
  faltaConocer,
  esGuardian,
  esDeCasa,
  contactoPublico,
  aprenderLidsDeDueños,
  _ficheroLidsDueños: (f) => { FICHERO_LIDS_DUENOS = f; lidsDueñosIntento = new Map(); },
  anotarRestriccionContacto,
  isOwner,
  isMainOwner,
  noteOwnerJid,
  flushOwnerJids,
  isKnownOwnerJid,
  fetchAbout,
  fetchPfpUrl,
  esFotoRestringida,
  isAdmin,
  esMiembroActual,
  soloMiembros,
  isBotJid,
  isBotAdmin,
  esBotCreador,
  phoneMatch,
  isGroupAdmin,
  getSender,
  getTarget,
  getTargetOrSelf,
  extractText,
  extractQuotedText,
  rememberMapping,
  indexGroupMeta,
  flushLidMap,
  bareJid,
  canonicalJid,
  lidDe,
  sameUser,
  participantePorJid,
};
