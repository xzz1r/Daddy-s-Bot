const path = require('path');
const { atomicWriteJson, readJsonOrEnoent } = require('./helpers');
const { hamming } = require('./phash');
const { sameUser, esDeCasa } = require('./wa');
const logger = require('./logger');

// Store persistente de huellas de fotos de perfil. Un solo registro sirve para
// las dos detecciones: "en vivo" (misma foto que otro miembro presente ahora) e
// "histórica" (misma foto que una cuenta que ya salió, cambió de número, o fue
// marcada fake). La presencia actual NO se guarda aquí: se decide al consultar,
// cruzando estas huellas con los participantes del grupo en ese momento.
const FILE = path.join(__dirname, '../../data/pfphashes.json');
const MAX_RECORDS = 5000;     // tope para que el JSON no crezca sin fin
const MATCH_THRESHOLD = 10;   // Hamming <= 10/64 → misma foto (tolerante a recompresión)
const SAME_ACCOUNT_DIST = 4;  // misma cuenta + hash casi igual → actualizar, no duplicar

// DEL TIER DUEÑO Y DEL GUARDIÁN, NI UNA HUELLA (27 dic). Se fichaban como las de
// todos, y *!fk* con una foto cualquiera contesta qué números la han usado: con la
// foto de perfil del dueño salían todas sus líneas, y con una suya de otro sitio se
// sabía quién era en el grupo. No se apuntan, las que había se tiran al leer el
// fichero, y al comparar no cuentan: su @lid pudo aprenderse después de apuntarla.
// El precio: el anti-fake ya no avisa de quien entra con una foto suya.

let store = null;
let loadPromise = null;
let saveTimer = null;

async function load() {
  if (store) return;
  if (!loadPromise) {
    loadPromise = readJsonOrEnoent(FILE, { records: [] })
      .then((d) => {
        store = (d && Array.isArray(d.records)) ? d : { records: [] };
        const antes = store.records.length;
        store.records = store.records.filter((r) => !esDeCasa(r?.account));
        if (store.records.length !== antes) scheduleSave();
      })
      .catch((e) => {
        loadPromise = null;
        logger.warn(`pfpStore: lectura falló (${e.message}); no se toca el archivo`);
        throw e;
      });
  }
  await loadPromise;
}

function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(async () => {
    saveTimer = null;
    try { await atomicWriteJson(FILE, store); }
    catch (e) { logger.error(`pfpStore: fallo al guardar: ${e.message}`); }
  }, 4000);
}

// Registra que `account` (visto en `group`) usa la foto con este `hash`, y
// devuelve las coincidencias relevantes ANTES de registrar: otras cuentas con
// (casi) la misma foto, o fotos marcadas fake. Los `now`/timestamps permiten
// distinguir después si esa cuenta sigue o ya no está. `group` puede ser null
// (p.ej. un !pfp por número en un DM) — solo se usa como etiqueta.
async function recordAndMatch(group, account, hash, now = Date.now()) {
  await load();
  if (!hash || !account || esDeCasa(account)) return [];

  // Una sola pasada: antes se recorría el array dos veces recalculando la
  // distancia de Hamming de cada registro.
  //
  // La comparación de cuenta va por sameUser, NO por igualdad literal. Las
  // huellas se guardan con la forma canónica del momento, así que una cuenta
  // indexada por su @lid antes de conocerse la correspondencia y luego por su
  // teléfono quedaba como DOS cuentas distintas: al coincidir sus fotos el bot
  // acusaba en público a la persona de usar la foto de otra. Que es ella misma.
  const matches = [];
  let existing = null;
  for (const r of store.records) {
    const d = hamming(r.hash, hash);
    const mismaPersona = sameUser(r.account, account);
    if (mismaPersona && !existing && d <= SAME_ACCOUNT_DIST) existing = r;
    if (d > MATCH_THRESHOLD || esDeCasa(r.account)) continue;
    // La misma cuenta con su propia foto no es una alerta (salvo que esté fake).
    if (mismaPersona && !r.fake) continue;
    matches.push({
      account: r.account,
      groups: Array.isArray(r.groups) ? r.groups.slice() : [],
      firstSeen: r.firstSeen,
      lastSeen: r.lastSeen,
      fake: !!r.fake,
      distance: d,
    });
  }
  if (existing) {
    existing.lastSeen = now;
    existing.hash = hash; // deja la última variante vista
    if (group && !existing.groups.includes(group)) existing.groups.push(group);
  } else {
    store.records.push({
      hash, account, firstSeen: now, lastSeen: now,
      groups: group ? [group] : [], fake: false,
    });
    if (store.records.length > MAX_RECORDS) {
      // Prefer evicting the oldest NON-fake record (fakes are worth keeping).
      // But MAX_RECORDS must be a HARD ceiling: if every record is fake, evict
      // the oldest fake anyway — otherwise the array grows without bound once
      // enough fakes accumulate.
      let oldestIdx = -1, oldestTs = Infinity;
      let oldestFakeIdx = -1, oldestFakeTs = Infinity;
      for (let i = 0; i < store.records.length; i++) {
        const r = store.records[i];
        if (r.fake) {
          if (r.lastSeen < oldestFakeTs) { oldestFakeTs = r.lastSeen; oldestFakeIdx = i; }
        } else if (r.lastSeen < oldestTs) {
          oldestTs = r.lastSeen; oldestIdx = i;
        }
      }
      const evict = oldestIdx >= 0 ? oldestIdx : oldestFakeIdx;
      if (evict >= 0) store.records.splice(evict, 1);
    }
  }
  scheduleSave();
  return matches;
}

// Igual que recordAndMatch pero SIN registrar nada: solo consulta. Para fotos
// sueltas (una imagen citada en !fk) que no queremos meter en el historial de
// una cuenta, pero sí comparar contra lo ya visto (¿marcada fake? ¿de un miembro?).
async function matchOnly(hash) {
  await load();
  if (!hash) return [];
  const matches = [];
  for (const r of store.records) {
    const d = hamming(r.hash, hash);
    if (d > MATCH_THRESHOLD || esDeCasa(r.account)) continue;
    matches.push({
      account: r.account,
      groups: Array.isArray(r.groups) ? r.groups.slice() : [],
      firstSeen: r.firstSeen,
      lastSeen: r.lastSeen,
      fake: !!r.fake,
      distance: d,
    });
  }
  return matches;
}

// Marca como FAKE toda foto (de cualquier cuenta) cercana a este hash, para que
// futuras coincidencias salten al instante. Devuelve cuántos registros marcó.
async function markFake(hash) {
  await load();
  // Sin hash no hay nada que marcar. Devolver 0 aquí es lo que permite a !fk
  // distinguir "no marqué nada" de "marqué", en vez de anunciar un éxito falso
  // cuando el cálculo de la huella falló y llegó null.
  if (!hash) return 0;
  let n = 0;
  for (const r of store.records) {
    if (hamming(r.hash, hash) <= MATCH_THRESHOLD) { r.fake = true; n++; }
  }
  if (n) scheduleSave();
  return n;
}

async function flush() {
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
  if (store) {
    try { await atomicWriteJson(FILE, store); }
    catch (e) { logger.error(`pfpStore: fallo al flush: ${e.message}`); }
  }
}

// Ultima vez que se vio la foto de cada cuenta, sacada de lo que ya hay en
// disco. Lo usa pfpIndexer para no volver a bajar de cero las fotos de todo el
// grupo cada vez que el bot se reinicia: el dato ya estaba guardado, solo que
// nadie lo leia de vuelta.
async function ultimaVezPorCuenta() {
  await load();
  const m = new Map();
  for (const r of store.records) {
    if (!r?.account) continue;
    const ts = r.lastSeen || r.firstSeen || 0;
    if (ts > (m.get(r.account) || 0)) m.set(r.account, ts);
  }
  return m;
}

module.exports = { recordAndMatch, matchOnly, markFake, flush, ultimaVezPorCuenta, MATCH_THRESHOLD };
