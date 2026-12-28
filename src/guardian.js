// EL GUARDIÁN. Una segunda cuenta que le devuelve el admin al bot cuando alguien
// se lo quita, y que hace de anti-admin cuando el bot no está para hacerlo (ver
// alCambioDeAdmin).
//
// ─── POR QUÉ HACE FALTA UNA SEGUNDA CUENTA ──────────────────────────────────
//
// El anti-admin del bot revierte cualquier degradación: repone al degradado y
// le quita el admin a quien lo hizo. Contra el propio bot no puede hacer
// ninguna de las dos cosas, porque sin admin no tiene permiso para nada. Era la
// única agresión del grupo que salía gratis, y encima lo desarmaba entero: sin
// admin no borra enlaces, no borra historias y no expulsa.
//
// Eso no se arregla con más código en el bot. Hace falta OTRA cuenta que sí sea
// admin en el momento del golpe. Esto es esa cuenta.
//
// ─── QUÉ HACE, Y QUÉ NO ─────────────────────────────────────────────────────
//
// Escucha un solo evento —quién sube, baja o sale del grupo— y reacciona a
// tres casos: al bot le han quitado el admin, se lo devuelve al momento; un
// admin cualquiera ha dado o quitado admin y el bot no esta para revertirlo
// (en soporte, caido o sin admin), lo revierte el con las reglas del
// anti-admin; y un admin echa a cinco en menos de cinco minutos o echa al dueño
// con el bot fuera, le quita el admin (ver alExpulsar).
//
// NO responde comandos. NO cuenta nada, no toca el aura. No manda un solo
// mensaje al grupo: la reposición ya aparece sola en el aviso de sistema de
// WhatsApp y un texto encima solo sería el bot explicando su propia defensa a
// quien acaba de atacarla.
//
// Lo único que mira de los mensajes son las fotos y vídeos de ver una vez, y
// solo para dejarle al bot una copia en data/verUnaVez/ (16 nov, ver
// «LAS FOTOS DE VER UNA VEZ»). No contesta, no marca nada como visto y no las
// abre: las baja como haría el móvil al recibirlas.
//
// Esa lista de "no" es la mitad del diseño. Una segunda cuenta automatizada es
// una segunda cuenta que WhatsApp puede vetar, y lo que hace que la veten es
// comportarse como un bot: contestar, mandar, escribir. Esta calla.
//
// ─── SE PROTEGEN LOS DOS ────────────────────────────────────────────────────
//
// El bot repone al guardián por su cuenta (ver bot.js). Así, para desarmarlo
// hay que degradar a los dos en menos de lo que tardan en reponerse, que es un
// segundo. Uno solo no sirve de nada: el otro lo deshace.
//
// ─── LO QUE EL GRUPO VE ─────────────────────────────────────────────────────
//
// WhatsApp anuncia solo quién asciende a quién. O sea que cada reposición deja
// escrito "<el número del guardián> ha nombrado admin a <el bot>", y eso ATA
// las dos cuentas a la vista de todo el grupo. No es un fallo, es el precio: no
// hay forma de ascender a nadie en silencio. Quien ponga aquí su número
// personal tiene que saberlo antes, no después.
//
// ─── CÓMO SE ENCIENDE ───────────────────────────────────────────────────────
//
//   .env:   GUARDIAN_DE=<número del bot, solo dígitos>
//   pm2:    pm2 start src/guardian.js --name guardian
//
// Se vincula igual que el bot, con su propio QR, y guarda su sesión en
// data/authGuardian: no comparte una sola credencial con el bot.
// ─── SE PUEDE CORRER SUELTO, FUERA DE ESTE REPOSITORIO ──────────────────────
//
// Este fichero no necesita NADA del bot. Ni un módulo, ni una carpeta, ni el
// resto del repositorio: basta con copiarlo a un directorio vacío e instalar
// una sola dependencia.
//
//   npm init -y
//   npm install @whiskeysockets/baileys --omit=optional
//   GUARDIAN=<su número> GUARDIAN_DE=<el del bot> node guardian.js
//
// Eso son 31 MB de dependencias contra los 125 MB del bot, y ninguna copia de
// su código. Importa porque el guardián está pensado para correr en la máquina
// de OTRA persona —la dueña de esa cuenta de WhatsApp, que así no cede su
// sesión a nadie— y pedirle que se clone el bot entero para usar 369 líneas no
// tiene ningún sentido.
//
// Todo lo que sigue está escrito con esa condición: lo poco que hacía falta de
// utils/ va copiado aquí abajo, cortado a lo mínimo, y las tres dependencias
// que no son imprescindibles se cargan sólo si están.
'use strict';

const path = require('path');
const fs = require('fs');
const fsp = require('fs/promises');
const {
  default: makeWASocket,
  useMultiFileAuthState,
  makeCacheableSignalKeyStore,
  fetchLatestWaWebVersion,
  fetchLatestBaileysVersion,
  DisconnectReason,
  downloadContentFromMessage,
  getBinaryNodeChild,
  derivePairingCodeKey,
  aesEncryptCTR,
  bytesToCrockford,
  jidEncode,
} = require('@whiskeysockets/baileys');
const { randomBytes } = require('crypto');
const { pipeline } = require('stream/promises');
const { Transform } = require('stream');

// LA VERSIÓN DE WHATSAPP WEB, la más nueva entre lo que dice WhatsApp Web y lo
// que publica Baileys en GitHub (19 oct). Con la de GitHub sola, WhatsApp
// cerraba cada conexión del bot: se había quedado vieja. Es la misma cuenta que
// utils/versionWA.js, copiada a propósito, porque el guardián no carga nada del
// repositorio. Cada consulta con su tope: una colgada no cuelga el arranque.
async function versionWA(espera = 10000) {
  const conTope = (p) => new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), espera);
    p.then((r) => { clearTimeout(t); resolve(r); }, () => { clearTimeout(t); resolve(null); });
  });
  const respuestas = await Promise.all([fetchLatestWaWebVersion, fetchLatestBaileysVersion]
    .map((f) => conTope(Promise.resolve().then(() => f()))));
  return respuestas
    .filter((r) => r && r.isLatest && Array.isArray(r.version))
    .map((r) => r.version)
    .sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2])
    .pop();
}

// OPCIONALES, LAS TRES. Están en el repositorio del bot y no tienen por qué
// estar fuera. Ninguna hace falta para lo que este proceso hace.
const opcional = (m) => { try { return require(m); } catch { return null; } };
// POR IPV4, Y CON TIEMPO PARA CONECTAR (29 nov): la misma cuenta que
// utils/redIpv4.js, copiada porque el guardián no carga nada del bot. La VPS no
// sale por IPv6 y Node le daba 250 ms a IPv4: «fetch failed» y conexiones que
// morían con «WebSocket Error ()». RED_IPV6=1 lo deja como estaba.
if (String(process.env.RED_IPV6 || '') !== '1') {
  try { opcional('dns')?.setDefaultResultOrder?.('ipv4first'); } catch { /* Node viejo */ }
  try { opcional('net')?.setDefaultAutoSelectFamilyAttemptTimeout?.(2500); } catch { /* Node viejo */ }
}

// dotenv: sin él se leen las variables del entorno a secas, o de un .env al
// lado con un lector de cuatro líneas. No merece una dependencia.
const dotenv = opcional('dotenv');
if (dotenv) dotenv.config({ quiet: true });
else {
  try {
    for (const l of fs.readFileSync(path.join(process.cwd(), '.env'), 'utf8').split('\n')) {
      const m = l.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)\s*$/);
      if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
    }
  } catch { /* sin .env: se usan las variables del entorno */ }
}

// pino: viene dentro de Baileys, así que en la práctica siempre está. Si algún
// día deja de venir, un objeto mudo hace el mismo papel: a Baileys se le pasa
// el logger en silencio de todas formas.
const pino = opcional('pino');
const mudo = () => { const l = { level: 'silent', child: () => mudo() }; for (const n of ['trace', 'debug', 'info', 'warn', 'error', 'fatal']) l[n] = () => {}; return l; };
const silencioso = () => (pino ? pino({ level: 'silent' }) : mudo());

// qrcode-terminal: sólo para el QR de respaldo. La vinculación normal es por
// código y no lo necesita.
const qrcode = opcional('qrcode-terminal');

// EL LOG, CORTADO A LO MÍNIMO. El del bot pinta con colores y trae niveles que
// aquí no se usan; esto es la misma forma de línea sin la dependencia.
const hora = () => new Date().toLocaleTimeString('es-AR', { hour12: false });
const logger = {
  info: (m) => console.log(`[${hora()}] [INFO] ${m}`),
  warn: (m) => console.log(`[${hora()}] [WARN] ${m}`),
  error: (m) => console.error(`[${hora()}] [ERROR] ${m}`),
  // UNA VEZ POR MOTIVO. Se llamaba en dos sitios y NO EXISTIA: si la ficha del
  // grupo no llegaba justo cuando degradaban al bot, el guardian reventaba con
  // un TypeError en vez de reponerlo; y si fallaba la consulta de version de
  // WhatsApp al arrancar, se moria entero.
  unaVez: (() => {
    const dichos = new Set();
    return (que, e) => {
      if (dichos.has(que)) return;
      dichos.add(que);
      console.log(`[${hora()}] [WARN] ${que}: ${(e && e.message) || e}`);
    };
  })(),
};

// CALLAR A libsignal. Imprime con console.info directamente —el logger
// silencioso de Baileys no le afecta— y no vuelca una línea: vuelca el objeto
// de sesión entero, treinta líneas por cada sesión que cierra. En una máquina
// pequeña eso es escribir megas de log por nada. Se filtran SOLO sus mensajes
// conocidos, por su texto: un silenciador general de console.info se llevaría
// por delante avisos que sí importan.
{
  const RUIDO = [/^Closing session:/, /^Removing old closed session:/,
    /^Closing open session in favor of incoming prekey bundle/, /^Session error:/,
    /^Failed to decrypt message with any known session/];
  for (const nivel of ['info', 'warn', 'log']) {
    const original = console[nivel].bind(console);
    console[nivel] = (...args) => {
      if (typeof args[0] === 'string' && RUIDO.some((r) => r.test(args[0]))) return;
      original(...args);
    };
  }
}

// EL TOPE VA AQUÍ DENTRO, NO SE IMPORTA DE helpers.js, Y NO ES POR PEREZA AL
// REVÉS. helpers.js es el módulo del bot: trae el historial de frases, el
// barrido de temporales y un gancho de salida que escribe en `data/`. Nada de
// eso hace falta aquí, y traerlo por ocho líneas deja al guardián con un pie
// dentro del estado del bot — dos procesos escribiendo los mismos ficheros es
// exactamente lo que no puede pasar.
//
// Son ocho líneas. Que el guardián no dependa de nada del bot vale más.
// Se llama IGUAL que la de helpers.js a proposito: es el mismo concepto y la
// guarda que exige un tope en toda llamada a WhatsApp (check 32a) busca ese
// nombre. Un sinonimo aqui dejaria al guardian fuera de esa comprobacion.
function withTimeout(promesa, ms) {
  let t;
  return Promise.race([
    promesa.finally(() => clearTimeout(t)),
    new Promise((_, rechaza) => { t = setTimeout(() => rechaza(new Error('timeout')), ms); t?.unref?.(); }),
  ]);
}

const AUTH_DIR = path.join(__dirname, '../data/authGuardian');

// ─── POR QUÉ SE MUERE ───────────────────────────────────────────────────────
//
// El contador de pm2 dice CUÁNTAS veces se ha reiniciado y no dice ni una
// palabra de por qué. Con el techo de RAM apretado eso ya costó caro: pm2 lo
// mataba y lo levantaba, y en el log no quedaba nada, porque un proceso al que
// matan por memoria no escribe ningún error — se lee exactamente igual que un
// reinicio limpio.
//
// Así que el proceso deja escrito él mismo cuándo nace y cómo muere. Son cuatro
// finales posibles y se distinguen entre sí:
//
//   · SIGTERM con la RAM cerca del techo   → lo mató pm2 por memoria
//   · SIGTERM con la RAM baja              → un despliegue o un `pm2 restart`
//   · excepción sin capturar               → un fallo de verdad, con su línea
//   · la sesión cerrada desde el teléfono  → hay que volver a vincular
//
// Sin dependencias y con todo el fallo tragado: esto es un cuaderno, y un
// cuaderno que tira el proceso al que apunta no vale nada.
// EX_CONFIG de sysexits: la configuracion esta mal y no se arregla sola. Va
// emparejado con `stop_exit_codes: [78]` en ecosystem.config.js.
const SALIDA_SESION_MUERTA = 78;

const VIDAS = path.join(__dirname, '../data/guardianVidas.json');
const VIDAS_QUE_CABEN = 20;

let finalApuntado = false;
function apuntarVida(que, detalle) {
  if (que !== 'arranca') finalApuntado = true;
  try {
    let v = [];
    try { v = JSON.parse(fs.readFileSync(VIDAS, 'utf8')); } catch { /* aún no hay */ }
    if (!Array.isArray(v)) v = [];
    v.push({ ts: Date.now(), que, detalle: detalle || '', rss: Math.round(process.memoryUsage.rss() / 1048576) });
    fs.writeFileSync(VIDAS, JSON.stringify(v.slice(-VIDAS_QUE_CABEN)));
  } catch { /* si no se puede escribir, el guardián sigue siendo lo primero */ }
}

// ─── Y SE MUERE SIN DECIRLO SI SE QUEDA SIN MEMORIA DE JAVASCRIPT (8 nov) ───
//
// El cuaderno de la VPS: seis «arranca» seguidos entre las 16:16 y las 3:07,
// uno cada dos horas y pico, sin un solo final entre medias. Un SIGTERM o un
// SIGINT se apuntan, una excepción también; lo único que mata a un proceso de
// Node sin dejarle escribir nada es quedarse sin montón: el guardián corre con
// `--max-old-space-size=96` (ecosystem.config.js) y al llegar ahí V8 aborta en
// seco. Y abortar en seco es peligroso: si pilla al proceso escribiendo las
// claves de la sesión, la sesión queda a medias y hay que volver a vincular.
//
// Así que se mide cada minuto (se guardan las últimas en
// data/guardianMemoria.json, para `npm run estado`) y, si el montón pasa del
// LIMITE_MONTON de lo que V8 deja, el guardián se despide él: apunta el motivo,
// cierra la conexión con WhatsApp como es debido y sale con 1. pm2 lo levanta
// a los cinco segundos, igual que antes, pero limpio y diciendo por qué. Si es
// una fuga, las medidas dicen cuánto crece por hora.
const v8 = require('v8');
const MEMORIA = path.join(__dirname, '../data/guardianMemoria.json');
const MEDIDAS_QUE_CABEN = 30;
const LIMITE_MONTON = 0.85;
function medirMemoria() {
  const h = v8.getHeapStatistics();
  const m = {
    ts: Date.now(),
    rss: Math.round(process.memoryUsage.rss() / 1048576),
    monton: Math.round(h.used_heap_size / 1048576),
    limite: Math.round(h.heap_size_limit / 1048576),
  };
  try {
    let v = [];
    try { v = JSON.parse(fs.readFileSync(MEMORIA, 'utf8')); } catch { /* aún no hay */ }
    if (!Array.isArray(v)) v = [];
    v.push(m);
    fs.writeFileSync(MEMORIA, JSON.stringify(v.slice(-MEDIDAS_QUE_CABEN)));
  } catch { /* el cuaderno nunca tira el proceso */ }
  return m;
}
// Devuelve true si toca despedirse. `salir` se pasa para poder probarlo.
function vigilarMemoria(salir = () => process.exit(1)) {
  const m = medirMemoria();
  if (!m.limite || m.monton < m.limite * LIMITE_MONTON) return false;
  apuntarVida('memoria al límite', `montón ${m.monton} MB de ${m.limite}: me reinicio antes de que V8 me tire en seco`);
  console.error(`guardián: montón en ${m.monton} MB de ${m.limite}; me reinicio limpio antes de reventar`);
  try { sock?.ev?.removeAllListeners(); } catch {}
  try { sock?.end(); } catch {}
  // Un respiro para que el cierre salga por el socket antes de irse.
  setTimeout(salir, 1500).unref?.();
  return true;
}

// SÍNCRONO Y AL FINAL, a propósito: cuando llega SIGTERM quedan milisegundos, y
// un `writeFile` asíncrono no llega a terminar. Es la única escritura del
// proceso y pesa menos de 2 KB.
// Y SI PM2 NO ENTIENDE `stop_exit_codes`, QUE NO INSISTA CADA VEINTE SEGUNDOS.
//
// El de arriba es el arreglo bueno, pero depende de una opcion que las versiones
// viejas de pm2 ignoran, y entonces el bucle vuelve. Esto es el cinturon: si la
// vida anterior murio por la sesion cerrada hace menos de diez minutos, se
// espera cinco antes de volver a intentarlo. No arregla nada —no hay nada que
// arreglar desde aqui— pero convierte tres intentos por minuto en uno cada
// cinco, que es la diferencia entre un log ilegible y una linea cada rato.
function esperaAntesDeInsistir() {
  // SALVO QUE ALGUIEN ESTE ESPERANDO DELANTE. La espera existe para que un
  // proceso que no puede arreglarse solo no renazca cada cinco segundos; pero si
  // acaban de armar la vinculacion es que hay una persona con el movil abierto
  // en la pantalla de vincular, y el codigo caduca en un par de minutos. Hacerle
  // esperar cinco es garantizar que llegue tarde.
  if (vinculacionArmada()) return 0;
  try {
    const v = JSON.parse(fs.readFileSync(VIDAS, 'utf8'));
    const finales = Array.isArray(v) ? v.filter((x) => x.que !== 'arranca') : [];
    const ultimo = finales[finales.length - 1];
    // LAS DOS FORMAS DE «esto no se arregla reintentando»: la sesion cerrada y
    // el estar esperando a que alguien pida vincular. La primera version solo
    // miraba la sesion cerrada, asi que con la puerta de vinculacion puesta el
    // proceso volvia a arrancar cada cinco segundos: no mandaba codigos —para
    // eso esta la puerta— pero se pasaba el dia naciendo y muriendo. Y desde el
    // 19 oct, una tercera: la cuenta rechazada por WhatsApp (402, 403, 406).
    if (!ultimo || !/sesión cerrada|cuenta rechazada|esperando a que alguien pida vincular/.test(ultimo.que)) return 0;
    if (Date.now() - ultimo.ts > 10 * 60 * 1000) return 0;
    return 5 * 60 * 1000;
  } catch { return 0; }
}

// LA PISTA DE UNA MUERTE MUDA (14 nov). `npm run estado`: «el guardián murió
// 17 veces sin poder decir nada», con el montón en 41 MB de 102. No es V8: lo
// que mata así a un proceso es una señal que no se puede atender (el sistema
// sin RAM, un SIGKILL). Al arrancar, si la vida anterior no se despidió, se
// apunta la última medida de memoria que dejó: con eso y el registro del
// sistema se sabe quién lo mató.
function pistaMuerteMuda() {
  try {
    const v = JSON.parse(fs.readFileSync(VIDAS, 'utf8'));
    if (!Array.isArray(v) || !v.length || v[v.length - 1].que !== 'arranca') return '';
    const med = JSON.parse(fs.readFileSync(MEMORIA, 'utf8'));
    const m = Array.isArray(med) ? med[med.length - 1] : null;
    if (!m || m.ts < v[v.length - 1].ts) return 'la vida anterior no se despidió (sin medidas de memoria)';
    const hace = Math.round((Date.now() - m.ts) / 1000);
    return `la vida anterior no se despidió; su última medida, ${hace} s antes: rss ${m.rss} MB, montón ${m.monton} de ${m.limite} MB`;
  } catch { return ''; }
}

if (require.main === module) {
  apuntarVida('arranca', pistaMuerteMuda());
  process.on('uncaughtException', (e) => {
    apuntarVida('excepción sin capturar', `${e && e.message} · ${String((e && e.stack) || '').split('\n')[1] || ''}`.trim());
    console.error('guardián: excepción sin capturar:', e);
    process.exit(1);
  });
  // UNA PROMESA RECHAZADA SE ANOTA Y SE SIGUE (1 nov), como en el bot
  // (bot.js). Salía con 1: pm2 lo levantaba y el guardián volvía a conectarse
  // a WhatsApp, y Baileys deja promesas sueltas al cerrar consultas de un
  // socket que se cae. Veinticinco reinicios en 128 horas sin un solo
  // despliegue. El fallo está contenido en esa promesa; el resto del proceso
  // no ha perdido el hilo. No va al cuaderno de vidas: no es un final.
  let ultimaQueja = 0;
  process.on('unhandledRejection', (e) => {
    if (Date.now() - ultimaQueja < 60 * 1000) return;   // una por minuto basta
    ultimaQueja = Date.now();
    console.error('guardián: promesa rechazada sin capturar (sigo):', (e && e.stack) || e);
  });
  for (const señal of ['SIGTERM', 'SIGINT']) {
    process.on(señal, () => { apuntarVida(señal, 'de fuera: despliegue, pm2 restart, o el tope de RAM'); process.exit(0); });
  }
  // Y CUALQUIER OTRA SALIDA, TAMBIÉN (14 nov): si el proceso se va sin haber
  // apuntado por qué —p. ej. porque se quedó sin nada pendiente—, se dice.
  process.on('exit', (codigo) => {
    if (!finalApuntado) apuntarVida('salida sin aviso', `código ${codigo}: el proceso se quedó sin nada pendiente o salió sin decirlo`);
  });
  // La memoria, cada minuto (ver vigilarMemoria).
  let despidiendo = false;
  setInterval(() => {
    if (despidiendo) return;
    try { despidiendo = vigilarMemoria(); } catch { /* medir nunca tira el proceso */ }
  }, 60 * 1000).unref();
}

// ─── A QUIÉN PROTEGE ────────────────────────────────────────────────────────
//
// NO HACE FALTA ESCRIBIRLO EN NINGÚN SITIO. El bot anota su propio número al
// conectarse, y el guardián lo lee de ahí. Pedirle a una persona que escriba
// dieciséis dígitos en un .env es pedir el fallo: un dígito mal y el guardián
// mira la degradación sin reconocer al bot —el día que hacía falta, y sin dar
// un solo error, porque para él simplemente degradaron a otro.
//
// GUARDIAN_DE sigue existiendo y MANDA por encima del fichero, para el caso en
// que el guardián corra en otra máquina y no tenga el `data/` del bot delante.
//
// SE LEE CADA VEZ, no se fija al cargar. Fijarlo haría que dependiera del orden
// en que arrancan los dos procesos: un guardián levantado antes de que el bot
// llegue a conectarse se quedaría con la cadena vacía para siempre. Así, en
// cuanto el bot conecta, el guardián lo sabe sin reiniciar nada.
const FICHERO_NUMERO = path.join(__dirname, '../data/numeroBot.json');

// ─── LOS GRUPOS DONDE EL BOT ES ADMIN ───────────────────────────────────────
//
// El guardián solo sirve si está conectado en el momento del golpe, y eso no se
// puede garantizar: se reinicia, se le cae la red, se despliega. En esa ventana
// pueden quitarle el admin al bot y el evento no lo ve nadie — no vuelve más
// tarde, se pierde.
//
// Así que al conectar REPASA en vez de esperar: mira los grupos y, si en alguno
// el bot ya no es admin, se lo devuelve. Es el mismo trabajo, aplicado al estado
// en vez de al aviso.
//
// PERO SOLO DONDE LO VIO SIENDO ADMIN ANTES, y esto es lo que lo hace seguro. Sin
// esa condición, el primer repaso ascendería al bot en TODOS los grupos
// compartidos, incluidos aquellos donde el dueño decidió a propósito no dárselo.
// Un guardián que reparte admin por su cuenta es peor que no tenerlo.
//
// Se aprende solo: cada repaso apunta dónde lo ve admin. El primero no hace
// nada, que es la dirección segura.
const FICHERO_VISTOS = path.join(__dirname, '../data/guardianVistos.json');

function leerVistos() {
  try { return JSON.parse(fs.readFileSync(FICHERO_VISTOS, 'utf8')) || {}; }
  catch { return {}; }
}

function guardarVistos(v) {
  try {
    fs.mkdirSync(path.dirname(FICHERO_VISTOS), { recursive: true });
    const tmp = `${FICHERO_VISTOS}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(v));
    fs.renameSync(tmp, FICHERO_VISTOS);
  } catch (e) { logger.warn(`guardián: no pude guardar la lista de grupos: ${e.message}`); }
}
let _cache = { mtime: -1, numero: '', lid: '' };

function anotado() {
  try {
    // Por mtime: el caso normal es leer una vez y no volver a tocar el disco.
    // Se vuelve a leer solo si el fichero cambió, o sea si el bot se vinculó a
    // otro número — que es justo cuando esto tiene que enterarse.
    const m = fs.statSync(FICHERO_NUMERO).mtimeMs;
    if (m !== _cache.mtime) {
      const d = JSON.parse(fs.readFileSync(FICHERO_NUMERO, 'utf8'));
      _cache = {
        mtime: m,
        numero: String(d?.numero || '').replace(/\D/g, ''),
        lid: String(d?.lid || '').replace(/\D/g, ''),
      };
    }
    return _cache;
  } catch {
    return { numero: '', lid: '' };   // aún no ha conectado nunca, u otra máquina
  }
}

const numeroAnotado = () => anotado().numero;

// EL @lid DEL BOT, QUE ES LO QUE DE VERDAD LLEGA. En un grupo LID —o sea, en
// todos los de ahora— la degradación del bot llega identificada solo por su
// @lid, sin teléfono al lado. Sin esto, el guardián veía la degradación, no
// reconocía a nadie y se quedaba quieto: pasó dos veces en producción.
//
// Va aparte del número porque un @lid NO es un teléfono: no se le puede quitar
// el 9 argentino ni comparar por sufijo. Se compara entero o no se compara.
const lidProtegido = () => String(process.env.GUARDIAN_LID || '').replace(/\D/g, '') || anotado().lid;

const protegido = () => String(process.env.GUARDIAN_DE || '').replace(/\D/g, '') || numeroAnotado();

// SU PROPIO número: el de la cuenta que va a ser el guardián. Es el mismo
// GUARDIAN que ya lleva el .env para que el bot sepa a quién reponer, así que no
// hay una segunda variable que mantener igual a mano.
const miNumero = () => String(process.env.GUARDIAN || '').replace(/\D/g, '');

// Cuántos códigos se piden antes de parar. Encadenar peticiones de vinculación
// es de las cosas que agravan una restricción de cuenta, y una cuenta guardiana
// vetada no guarda nada. Si tres códigos no se han usado, el problema no es el
// código: es que nadie está delante del móvil.
const MAX_CODIGOS = 3;
let codigosPedidos = 0;

// ─── VINCULAR SE PIDE A MANO, Y ESTO NO ES BUROCRACIA ───────────────────────
//
// Paso de verdad: la sesión del guardián se cerró desde el teléfono, pm2 lo
// reiniciaba en bucle, y cada arranque pedía código de vinculación otra vez. Al
// co-owner le llegaron los códigos en ráfaga al móvil, sin haber pedido
// ninguno. El tope de tres códigos existía, pero es POR PROCESO: cada reinicio
// lo ponía a cero, así que no topaba nada.
//
// Así que ahora pedir un código es un acto DELIBERADO de una persona que tiene
// el móvil delante:
//
//   1. se crea el fichero  data/vincularGuardian
//   2. se arranca el guardián
//   3. pide UN código y BORRA el fichero
//
// Sin fichero no se pide nada: se dice qué falta y el proceso sale con 78, o
// sea que pm2 lo deja parado en vez de volver a intentarlo. Un bucle ya no
// puede spamear a nadie, porque el bucle no crea ficheros.
const ARMADO = path.join(__dirname, '../data/vincularGuardian');
const vinculacionArmada = () => { try { return fs.existsSync(ARMADO); } catch { return false; } };
const desarmarVinculacion = () => { try { fs.rmSync(ARMADO, { force: true }); } catch { /* da igual */ } };

// Reconexión con espera creciente, igual que el bot: reintentar cada segundo
// contra un WhatsApp que dice que no es la forma de que te veten la cuenta.
// TOPE PARA CUALQUIER LLAMADA AL SOCKET. Baileys no lo trae: si la conexion se
// queda a medias, una peticion se queda esperando para siempre y el guardian se
// pierde el unico momento en el que tenia que hacer algo, sin dar señal.
const TOPE_RED = 15000;
const ESPERA_MIN = 2000;
const ESPERA_MAX = 60000;
let espera = ESPERA_MIN;
let sock = null;

// A QUIÉN SE PROTEGE, CON LAS TRES FORMAS EN QUE WHATSAPP NOMBRA A ALGUIEN.
//
// El número puede llegar como teléfono, como @lid o dentro de la ficha del
// participante. Comparar en crudo contra una sola forma es el fallo que se
// repite en todo el bot: el evento llega por @lid, la comparación se hace
// contra el teléfono y no coincide nunca, así que el guardián se quedaría
// mirando sin hacer nada el día que hiciera falta.
// COMPARAR DOS NÚMEROS NO ES COMPARAR DOS CADENAS, y el caso que lo obliga es
// argentino: WhatsApp mete un 9 de móvil detrás del 54 en unas formas del JID y
// no en otras, y la diferencia está EN MEDIO, así que ni la igualdad ni un
// sufijo la salvan. Un número argentino configurado con el 9 no coincidiría con
// el mismo número sin él, y el guardián se quedaría mirando el día del golpe.
//
// El bot ya tiene esto resuelto en utils/wa.js, pero ese módulo arrastra estado
// y ficheros del bot. Aquí van las cuatro líneas propias: quitar el 9 y aceptar
// el sufijo a partir de diez dígitos, que es el mismo criterio y el mismo
// mínimo (por debajo, un número corto mal puesto coincidiría con cualquiera).
const digitos = (x) => String(x || '').split('@')[0].split(':')[0].replace(/\D/g, '');
const sinNueveAr = (d) => (/^549\d{8,}$/.test(d) ? '54' + d.slice(3) : d);
function mismoNumero(a, b) {
  if (!a || !b) return false;
  for (const [x, y] of [[a, b], [sinNueveAr(a), sinNueveAr(b)]]) {
    if (x === y) return true;
    const corto = x.length <= y.length ? x : y;
    const largo = x.length <= y.length ? y : x;
    if (corto.length >= 10 && largo.endsWith(corto)) return true;
  }
  return false;
}

// LOS PARTICIPANTES LLEGAN COMO OBJETOS, NO COMO CADENAS, y aquí estuvo el
// fallo que dejó al guardián mirando dos degradaciones sin mover un dedo.
//
// Baileys entrega { id, phoneNumber, lid, username, admin } en cada cambio de
// participantes (Utils/process-message.js: `messageStubParameters.map(JSON.parse)`).
// Tratando eso como un JID, `String(objeto)` da "[object Object]", no hay un
// dígito que sacar, no coincide con nadie y la función devuelve `false` sin
// hacer ruido. Que es exactamente lo que se vio: el bot degradado, el guardián
// conectado, y nada.
//
// El bot ya normalizaba esto en bot.js con su comentario y todo. El guardián
// no. Escribí su prueba pasándole cadenas —inventé la forma del evento en vez
// de sacarla de Baileys— así que la prueba pasaba en verde sobre algo que en
// producción no ocurre nunca.
//
// Y el objeto trae REGALO: `phoneNumber` y `lid` juntos. O sea que en un grupo
// LID ya no hace falta la ficha del grupo para saber de quién es ese @lid: viene
// en el propio evento.
function formasDe(p) {
  if (!p) return [];
  if (typeof p === 'string') return [p];
  return [p.id, p.phoneNumber, p.lid].filter(Boolean);
}

const idDe = (p) => (typeof p === 'string' ? p : p?.id);

// Vive aparte para poder ejecutarlo en las pruebas: un filtro que decide si el
// unico evento que importa llega o no, no puede comprobarse leyendo una linea.
function filtroJid(jid) {
  const j = String(jid || '');
  return j.endsWith('@s.whatsapp.net') || j.endsWith('@lid')
    || j === 'status@broadcast' || j.endsWith('@broadcast') || j.endsWith('@newsletter');
}

function esElProtegido(p, meta) {
  const PROTEGIDO = protegido();
  const LID = lidProtegido();
  if (!p || (!PROTEGIDO && !LID)) return false;

  const formas = formasDe(p).map(digitos);
  // El @lid primero: es la forma en la que llega de verdad. Igualdad exacta,
  // sin los apaños de teléfono.
  if (LID && formas.includes(LID)) return true;
  if (PROTEGIDO && formas.some((f) => mismoNumero(f, PROTEGIDO))) return true;

  // Y si el evento solo trajo un @lid a secas, se busca su teléfono en la ficha
  // del grupo. Es el camino de respaldo: con los objetos de arriba casi nunca
  // hace falta, pero un @lid sin pareja seguiría sin resolverse.
  for (const q of (meta?.participants || [])) {
    const suyas = [q?.id, q?.lid, q?.phoneNumber].filter(Boolean).map(digitos);
    if (suyas.some((x) => formas.includes(x))) {
      return suyas.some((f) => mismoNumero(f, PROTEGIDO));
    }
  }
  return false;
}

async function reponer(groupJid, quienes) {
  try {
    const r = await withTimeout(sock.groupParticipantsUpdate(groupJid, quienes, 'promote'), TOPE_RED);
    // WhatsApp contesta POR PARTICIPANTE y puede rechazar sin lanzar nada. Dar
    // por hecho que "no ha petado" es "hecho" es cómo se acaba anunciando una
    // defensa que no ocurrió — el bot ya aprendió eso en sus tres reverts.
    const ok = (Array.isArray(r) ? r : []).filter((x) => String(x?.status) === '200');
    if (ok.length) logger.warn(`guardián: le he devuelto el admin al bot en ${groupJid}`);
    else logger.error(`guardián: NO he podido devolverle el admin al bot en ${groupJid} (${JSON.stringify(r).slice(0, 200)})`);
    return ok.length > 0;
  } catch (e) {
    logger.error(`guardián: fallo al reponer en ${groupJid}: ${e.message}`);
    return false;
  }
}

async function alDegradar(groupJid, participants, action, author) {
  if (action !== 'demote') return false;
  if (!protegido() && !lidProtegido()) {
    // Callarse aquí sería lo peor: es el único momento en que este proceso
    // tenía que servir para algo.
    logger.error(`guardián: han degradado a alguien en ${groupJid} y no sé a quién protejo. Revisa data/numeroBot.json o pon GUARDIAN_DE.`);
    return false;
  }

  // Si lo hizo el propio guardián, no hay nada que deshacer.
  const mios = [sock?.user?.id, sock?.user?.lid].filter(Boolean).map(digitos);
  if (author && mios.some((m) => mismoNumero(m, digitos(author)))) return false;

  // AL INSTANTE (16 nov, «toca el techo»). El aviso ya trae el @lid y el
  // teléfono del bot (Baileys rc14): si con eso se le reconoce, se le asciende
  // sin leer antes la ficha del grupo, que es un viaje entero a WhatsApp. La
  // ficha solo se lee si el aviso no basta.
  let caidos = (participants || []).filter((p) => esElProtegido(p, null));
  if (!caidos.length) {
    const meta = await fichaDelGrupo(groupJid);
    caidos = (participants || []).filter((p) => esElProtegido(p, meta));
  }
  if (!caidos.length) {
    // NO SE SALE EN SILENCIO. Este era el agujero: si la comparación fallaba
    // —y falló— no quedaba ni una línea en el log, así que desde fuera el
    // guardián parecía dormido y por dentro estaba trabajando y sin acertar.
    // Con esto, el próximo fallo se lee en `pm2 logs guardian` y ya dice qué
    // llegó y contra qué se comparó.
    logger.warn(`guardián: degradación en ${groupJid} y ninguno era el bot. `
      + `Llegó: ${JSON.stringify((participants || []).map(formasDe))}. Protejo a: ${protegido() || '(sin numero)'} / lid ${lidProtegido() || '(sin lid)'}`);
    return false;
  }

  // Primero el ascenso; lo demás, mientras viaja.
  const hecho = reponer(groupJid, caidos.map(idDe).filter(Boolean));
  logger.warn(`guardián: le han quitado el admin al bot en ${groupJid}. Reponiendo.`);
  // Se apunta el grupo: si el bot estaba admin aquí, el repaso de la próxima
  // reconexión tiene derecho a reponerlo sin preguntar.
  const vistos = leerVistos();
  if (!vistos[groupJid]) { vistos[groupJid] = Date.now(); guardarVistos(vistos); }
  return hecho;
}

// ─── EL ANTI-ADMIN, CUANDO EL BOT NO ESTA ───────────────────────────────────
//
// Lo pidio el dueño: «muchas veces el bot se va a soporte y el grupo queda
// vulnerable». Con el bot restringido, caido o sin admin, nadie deshace un
// ascenso o una degradacion hechos por un admin cualquiera. El guardian si
// puede: es admin y esta en linea.
//
// SABE SI EL BOT ESTA, SIN ADIVINAR. El bot deja escrito en data/botLatido.json
// si esta en linea (lo refresca cada 30 s y lo apaga al caerse o apagarse). Con
// eso, ante un cambio de admin hecho por alguien que no es de confianza:
//   · bot en linea y admin en ese grupo: es su trabajo. El guardian no hace
//     nada, ni espera ni vuelve a mirar el grupo;
//   · bot caido, en soporte o sin admin en ese grupo: lo revierte el guardian
//     AL INSTANTE, sin esperar turno;
//   · sin latido (el guardian corriendo en otra maquina, sin la carpeta del
//     bot): le deja su turno (ESPERA_AL_BOT), vuelve a mirar el grupo y solo
//     hace lo que siga sin hacer.
//
// LAS MISMAS REGLAS QUE EL ANTI-ADMIN DEL BOT (bot.js), y ninguna mas:
//   · un ascenso hecho por un admin cualquiera, con !antiadmin encendido en ese
//     grupo: pierden el admin el autor y los ascendidos (menos el tier dueño);
//   · una degradacion, con !antiadmin encendido: se repone a los degradados y
//     el autor pierde el admin;
//   · degradar al tier dueño se revierte SIEMPRE, este encendido o no.
// De confianza son el bot, el guardian y el tier dueño (OWNER_NUMBER y
// CO_OWNERS del .env): lo que hacen ellos no se toca nunca.
//
// Y SIGUE CALLADO. No manda nada al grupo: el aviso de sistema de WhatsApp ya
// dice quien ha quitado el admin a quien, y una cuenta que escribe es una
// cuenta que WhatsApp mira mas de cerca (ver arriba). El detalle va al log.
//
// Sin el tier dueño en el .env no hace nada de esto: sin saber quien manda,
// revertiria los ascensos del propio dueño.
let ESPERA_AL_BOT = 10000;
let ESTADO_BOT = path.join(__dirname, '../data/state.json');
let LATIDO_BOT = path.join(__dirname, '../data/botLatido.json');
// Tres latidos perdidos: el bot refresca cada 30 s.
const LATIDO_VIGENTE = 90 * 1000;

// 'vivo', 'caido' o 'desconocido' (no hay fichero: no se sabe nada del bot).
function estadoDelBot() {
  let l;
  // Sin fichero, no se sabe nada. Con el fichero roto (no deberia: se escribe
  // de golpe con un rename) se da por caido: esperar por un bot que no se sabe
  // si esta es lo que deja el grupo abierto.
  try { l = JSON.parse(fs.readFileSync(LATIDO_BOT, 'utf8')); } catch (e) { return e.code === 'ENOENT' ? 'desconocido' : 'caido'; }
  if (!l || l.conectado !== true || !(Date.now() - Number(l.ts || 0) < LATIDO_VIGENTE)) return 'caido';
  // Muerto de golpe no llega a escribir «desconectado»: su pid lo delata. Un
  // EPERM es que existe pero es de otro usuario: sigue vivo.
  if (Number.isInteger(l.pid) && l.pid > 0) {
    try { process.kill(l.pid, 0); } catch (e) { if (e.code === 'ESRCH') return 'caido'; }
  }
  return 'vivo';
}

// El interruptor es el del bot (!antiadmin), leido de su estado. Se lee en cada
// evento: son pocos y asi un !antiadmin on/off vale al momento. Sin el fichero
// (el guardian corriendo en otra maquina) cuenta como apagado.
function antiadminEncendido(groupJid) {
  try {
    const s = JSON.parse(fs.readFileSync(ESTADO_BOT, 'utf8'));
    return Array.isArray(s.antiAdminEnabled) && s.antiAdminEnabled.includes(groupJid);
  } catch { return false; }
}

const numerosDueno = () => [String(process.env.OWNER_NUMBER || ''), String(process.env.CO_OWNERS || '')]
  .join(',').split(',').map(digitos).filter((d) => d.length >= 8);

// Los TELEFONOS de una persona, con los que trae el evento y los de su ficha en
// el grupo. Solo telefonos: los digitos de un @lid no se comparan contra un
// numero (un @lid que acabara igual que el del dueño lo convertiria en dueño).
function telefonosDe(p, meta) {
  const o = typeof p === 'string' ? { id: p } : (p || {});
  const esTel = (j) => String(j || '').endsWith('@s.whatsapp.net');
  const propias = [o.id, o.lid, o.phoneNumber].filter(Boolean);
  const tels = new Set(propias.filter((j) => esTel(j) || j === o.phoneNumber).map(digitos));
  const cortas = propias.map(digitos);
  for (const q of (meta?.participants || [])) {
    const suyas = [q?.id, q?.lid, q?.phoneNumber].filter(Boolean);
    if (suyas.map(digitos).some((x) => cortas.includes(x))) {
      for (const j of suyas) if (esTel(j) || j === q.phoneNumber) tels.add(digitos(j));
    }
  }
  return [...tels].filter(Boolean);
}

// Su ficha en el grupo, buscada por cualquiera de sus formas.
function fichaEn(p, meta) {
  const cortas = formasDe(typeof p === 'string' ? { id: p } : p).map(digitos);
  return (meta?.participants || []).find((q) =>
    [q?.id, q?.lid, q?.phoneNumber].filter(Boolean).map(digitos).some((x) => cortas.includes(x))) || null;
}

// LOS @lid DEL DUEÑO, LOS QUE EL BOT YA HA CONFIRMADO (25 oct). El dueño
// dijo que parecía proteger solo uno de sus números. Un aviso de
// WhatsApp puede traer al dueño solo por su @lid, sin teléfono, y si ya no está
// en la ficha del grupo (lo acaban de echar) no hay de dónde sacar el número:
// esDueno daba que no. El bot apunta en data/ownerJids.json cada forma del
// dueño que ha confirmado con la ficha delante (noteOwnerJid en utils/wa.js), y
// ese fichero solo lleva formas verificadas. Se compara el @lid entero, nunca
// por sufijo: un @lid no es un teléfono.
let FICHERO_DUENO = path.join(__dirname, '../data/ownerJids.json');
// Y los de TODOS los números del tier dueño, co-dueños incluidos (2 nov): el
// bot los pregunta a su sesión al conectar (aprenderLidsDeDueños en
// utils/wa.js) y los escribe aquí. Sin esto, un número del dueño que casi no
// escribe no tenía ningún @lid confirmado y el guardián no lo reconocía.
let FICHERO_LIDS_DUENOS = path.join(__dirname, '../data/lidsDuenos.json');
let _lidsDueno = { mtime: -1, lids: [] };
function lidsDueno() {
  let m = '';
  for (const f of [FICHERO_DUENO, FICHERO_LIDS_DUENOS]) {
    try { m += `${fs.statSync(f).mtimeMs};`; } catch { m += '-;'; }
  }
  if (m !== _lidsDueno.mtime) {
    const lids = new Set();
    for (const f of [FICHERO_DUENO, FICHERO_LIDS_DUENOS]) {
      try {
        const arr = JSON.parse(fs.readFileSync(f, 'utf8'));
        for (const j of Array.isArray(arr) ? arr : []) if (String(j).endsWith('@lid') && digitos(j)) lids.add(digitos(j));
      } catch { /* sin fichero o roto: se sigue con el otro */ }
    }
    _lidsDueno = { mtime: m, lids: [...lids] };
  }
  return _lidsDueno.lids;
}

const esAdminFicha = (q) => q?.admin === 'admin' || q?.admin === 'superadmin';
function esDueno(p, meta) {
  if (telefonosDe(p, meta).some((t) => numerosDueno().some((n) => mismoNumero(t, n)))) return true;
  const lids = lidsDueno();
  if (!lids.length) return false;
  const o = typeof p === 'string' ? { id: p } : (p || {});
  const susLids = [o.id, o.lid].filter((j) => String(j || '').endsWith('@lid')).map(digitos);
  const ficha = fichaEn(o, meta);
  if (ficha) for (const j of [ficha.id, ficha.lid]) if (String(j || '').endsWith('@lid')) susLids.push(digitos(j));
  return susLids.some((l) => lids.includes(l));
}

// A quién protege, para el log de arranque: el dueño quiere poder comprobar que
// están todos sus números. Sin el número entero, que el log acaba pegado en un
// chat: el prefijo y las cuatro últimas cifras bastan para reconocerlo.
const tapado = (d) => (d.length > 6 ? `+${d.slice(0, 2)}···${d.slice(-4)}` : `+${d}`);
function lineaDuenos() {
  const nums = numerosDueno();
  if (!nums.length) return 'al tier dueño no: no hay OWNER_NUMBER en el .env';
  const lids = lidsDueno().length;
  return `y al tier dueño: ${nums.map(tapado).join(', ')}` + (lids ? ` (${lids} @lid del dueño aprendidos)` : '');
}
function soyYo(p, meta) {
  const mios = [sock?.user?.id, sock?.user?.lid].filter(Boolean).map(digitos);
  const suyas = [...formasDe(typeof p === 'string' ? { id: p } : p).map(digitos), ...telefonosDe(p, meta)];
  return mios.some((m) => suyas.includes(m));
}
const deConfianza = (p, meta) => soyYo(p, meta) || esElProtegido(p, meta) || esDueno(p, meta);

// UNA LECTURA POR AVISO (16 nov). Las tres guardas miran el mismo aviso a la
// vez y cada una pedía la ficha del grupo: tres viajes a WhatsApp. Ahora la
// que está en camino se comparte. Lo que se relee tras una espera va con
// `fresca`: ahí hace falta lo de ahora, no lo de antes.
const leyendo = new Map();
function fichaDelGrupo(groupJid, { fresca = false } = {}) {
  if (!fresca && leyendo.has(groupJid)) return leyendo.get(groupJid);
  const p = (async () => {
    try { return await withTimeout(sock.groupMetadata(groupJid), TOPE_RED); }
    catch (e) { logger.unaVez('guardian: ficha del grupo', e); return null; }
  })();
  if (!fresca) {
    leyendo.set(groupJid, p);
    p.finally(() => { if (leyendo.get(groupJid) === p) leyendo.delete(groupJid); });
  }
  return p;
}

async function cambiarRangos(groupJid, ids, que) {
  if (!ids.length) return [];
  try {
    const r = await withTimeout(sock.groupParticipantsUpdate(groupJid, ids, que), TOPE_RED);
    return (Array.isArray(r) ? r : []).filter((x) => String(x?.status) === '200').map((x) => x.jid);
  } catch (e) {
    logger.error(`guardián: no pude hacer ${que} en ${groupJid}: ${e.message}`);
    return [];
  }
}

// ¿Le toca al guardian? Con el bot en linea y admin en el grupo, no: devuelve
// null y ni espera ni relee. Si no, devuelve la ficha del grupo con la que
// actuar (null si no se pudo leer), el estado del bot y si el guardian es
// admin ahi.
//
// EL RESPALDO DEL TIER DUEÑO (16 nov). Con el bot en línea y admin, lo que
// toca al dueño también es trabajo del bot, pero el bot puede estar conectado
// y no poder: en soporte, con el tope de acciones gastado, con la conexión
// medio colgada. Entonces lo dejaba «para dentro de una hora» y el dueño se
// quedaba sin admin. Con `respaldo`, el guardián le da ESPERA_RESPALDO al
// bot, vuelve a mirar el grupo y, si al dueño le sigue faltando, se lo
// devuelve él. El castigo al autor sigue siendo cosa del bot.
let ESPERA_RESPALDO = 3000;
// `botGolpeado`: el mismo aviso le quitó el admin al bot. Ese aviso el bot lo
// recibió sin admin y no lo va a deshacer, aunque cuando se lea la ficha el
// guardián ya se lo haya devuelto: le toca al guardián, sin esperar.
async function leToca(groupJid, meta, que, respaldo = false, botGolpeado = false) {
  const estado = estadoDelBot();
  let deRespaldo = false;
  if (estado === 'desconocido') {
    // Sin latido no se sabe si el bot esta: se le deja su turno y se vuelve a
    // mirar el grupo, para hacer solo lo que siga sin hacer.
    await new Promise((r) => setTimeout(r, ESPERA_AL_BOT));
    meta = await fichaDelGrupo(groupJid, { fresca: true });
  } else {
    if (!meta) meta = await fichaDelGrupo(groupJid);
    const bot = (meta?.participants || []).find((q) => esElProtegido(q, meta));
    // El bot esta y es admin aqui: es su trabajo, y lo hace el.
    if (estado === 'vivo' && esAdminFicha(bot) && !botGolpeado) {
      if (!respaldo) return null;
      await new Promise((r) => setTimeout(r, ESPERA_RESPALDO));
      meta = await fichaDelGrupo(groupJid, { fresca: true });
      deRespaldo = true;
    }
    // Y si no, al instante: esperar a un bot que no esta es dejar el grupo
    // abierto diez segundos para nada.
  }
  const yo = (meta?.participants || []).find((q) => soyYo(q, meta));
  const soyAdmin = esAdminFicha(yo);
  if (meta && !soyAdmin) logger.error(`guardián: habría que ${que} en ${groupJid} y no soy admin ahí`);
  return { meta, estado, soyAdmin, deRespaldo };
}

// Los que siguen sin admin según la ficha recién leída. Sin ficha que los
// reconozca, se va con el id del aviso: mejor un ascenso de más que uno menos.
function sinAdminAun(personas, meta) {
  return [...new Set((personas || []).map((p) => {
    const q = fichaEn(p, meta);
    return q ? (esAdminFicha(q) ? null : q.id) : idDe(p);
  }).filter(Boolean))];
}

const comoVaElBot = (estado) => (estado === 'vivo' ? 'en linea pero sin admin ahi' : estado);

// Devuelve lo que hizo ({ quitados, repuestos }), o null si no le tocaba.
async function alCambioDeAdmin(groupJid, participants, action, author, authorPn) {
  if (action !== 'promote' && action !== 'demote') return null;
  if (!author && action !== 'demote') return null;
  if (!numerosDueno().length) {
    logger.unaVez('guardian: anti-admin apagado', 'no hay OWNER_NUMBER en el .env y sin saber quien manda revertiria al propio dueño');
    return null;
  }
  // AL INSTANTE (16 nov, «toca el techo»). Con el bot caído, al tier dueño se
  // le devuelve el admin nada más llegar el aviso, sin leer antes la ficha:
  // se le devuelve siempre, lo haya quitado quien lo haya quitado, y el aviso
  // ya trae su @lid y su teléfono. La ficha se lee a la vez, para lo demás (el
  // castigo), y a quien ya se repuso aquí no se le vuelve a pedir.
  const rapidos = action === 'demote' && estadoDelBot() === 'caido'
    ? (participants || []).filter((p) => esDueno(p, null)) : [];
  const idsRapidos = [...new Set(rapidos.map(idDe).filter(Boolean))];
  const rapido = idsRapidos.length ? cambiarRangos(groupJid, idsRapidos, 'promote') : Promise.resolve([]);
  let meta = await fichaDelGrupo(groupJid);
  const yaRepuestos = await rapido;
  const formasRapidas = new Set(yaRepuestos.length && yaRepuestos.length >= idsRapidos.length
    ? rapidos.flatMap(formasDe).map(digitos) : []);
  const pendiente = (p) => !formasDe(typeof p === 'string' ? { id: p } : p).map(digitos).some((x) => formasRapidas.has(x));
  if (yaRepuestos.length) logger.warn(`guardián: le quitaron el admin a un dueño en ${groupJid} con el bot caído; devuelto al momento a ${yaRepuestos.length}/${idsRapidos.length}`);
  const autor = { id: author, phoneNumber: authorPn };
  const botGolpeado = action === 'demote' && (participants || []).some((p) => esElProtegido(p, meta));
  // SU PROPIA CUENTA QUITÁNDOLE EL ADMIN A UN DUEÑO (2 nov). El guardián no
  // lo hace nunca por su cuenta (al dueño no se le toca), así que es alguien
  // con ese móvil en la mano: el dueño lo probó así y nadie lo revertía. Se
  // le devuelve al dueño y ya está, sin castigar a nadie.
  //
  // Y LO MISMO SI LO QUITA OTRO NÚMERO DEL TIER DUEÑO, O SI EL AVISO LLEGA SIN
  // AUTOR (9 nov). El dueño: «tarda múltiples minutos; todo
  // debe ser instantáneo». Eso solo lo devolvía el repaso del bot, cada seis
  // minutos. Con el bot fuera, lo devuelve el guardián al momento.
  if (action === 'demote' && (!author || deConfianza(autor, meta))) {
    const duenos = (participants || []).filter((p) => esDueno(p, meta) && pendiente(p));
    if (!duenos.length) return yaRepuestos.length ? { quitados: [], repuestos: yaRepuestos } : null;
    const turno = await leToca(groupJid, meta, 'devolverle el admin al dueño', true, botGolpeado);
    if (!turno || !turno.meta || !turno.soyAdmin) return turno ? { quitados: [], repuestos: [] } : null;
    // Solo a quien le siga faltando: con el bot en línea, lo normal es que ya
    // se lo haya devuelto él.
    const faltan = sinAdminAun(duenos, turno.meta);
    if (!faltan.length) return { quitados: [], repuestos: yaRepuestos };
    const repuestos = await cambiarRangos(groupJid, faltan, 'promote');
    const quien = !author ? 'alguien (el aviso no dice quién)' : soyYo(autor, meta) ? 'mi propia cuenta' : 'un número de confianza';
    logger.warn(`guardián: ${quien} le quitó el admin a un dueño en ${groupJid}; repuesto a ${repuestos.length}/${faltan.length}`
      + (turno.deRespaldo ? ' (el bot estaba en línea y no lo devolvió)' : ''));
    return { quitados: [], repuestos: [...yaRepuestos, ...repuestos] };
  }
  if (deConfianza(autor, meta)) return yaRepuestos.length ? { quitados: [], repuestos: yaRepuestos } : null;

  const encendido = antiadminEncendido(groupJid);
  // El bot y el guardian no entran nunca: al bot lo repone alDegradar al
  // momento, y el guardian no se toca a si mismo.
  const tocados = (participants || []).filter((p) => !esElProtegido(p, meta) && !soyYo(p, meta));
  let quitar = [];
  let reponer = [];
  if (action === 'promote') {
    if (!encendido) return null;
    quitar = [autor, ...tocados.filter((p) => !esDueno(p, meta))];
  } else {
    reponer = encendido ? tocados : tocados.filter((p) => esDueno(p, meta));
    if (!reponer.length) return null;
    quitar = [autor];
  }

  const tocaAlDueno = action === 'demote' && reponer.some((p) => esDueno(p, meta));
  const turno = await leToca(groupJid, meta, 'revertir un cambio de admin', tocaAlDueno, botGolpeado);
  if (!turno) return null;
  ({ meta } = turno);
  const { estado } = turno;
  if (!meta || !turno.soyAdmin) return { quitados: [], repuestos: [] };
  // De respaldo, solo se le devuelve el admin al dueño: lo demás es del bot.
  if (turno.deRespaldo) {
    const faltan = sinAdminAun(reponer.filter((p) => esDueno(p, meta)), meta);
    if (!faltan.length) return { quitados: [], repuestos: [] };
    const repuestos = await cambiarRangos(groupJid, faltan, 'promote');
    logger.warn(`guardián: el bot estaba en línea y no le devolvió el admin al dueño en ${groupJid}; repuesto a ${repuestos.length}/${faltan.length}`);
    return { quitados: [], repuestos };
  }

  const aQuitar = quitar.map((p) => fichaEn(p, meta)).filter((q) => q && esAdminFicha(q) && !deConfianza(q, meta)).map((q) => q.id);
  const aReponer = reponer.filter(pendiente).map((p) => fichaEn(p, meta)).filter((q) => q && !esAdminFicha(q)).map((q) => q.id);
  if (!aQuitar.length && !aReponer.length) return { quitados: [], repuestos: yaRepuestos };   // ya lo hizo el bot

  // A la vez: devolver y quitar son dos peticiones independientes.
  const [repuestos, quitados] = await Promise.all([
    cambiarRangos(groupJid, [...new Set(aReponer)], 'promote'),
    cambiarRangos(groupJid, [...new Set(aQuitar)], 'demote'),
  ]);
  logger.warn(`guardián: el bot no estaba (${comoVaElBot(estado)}) y lo revierto yo en ${groupJid} (${action} de ${author}); `
    + `repuestos ${repuestos.length + yaRepuestos.length}/${aReponer.length + yaRepuestos.length}, degradados ${quitados.length}/${aQuitar.length}`);
  return { quitados, repuestos: [...yaRepuestos, ...repuestos] };
}

// ─── LAS EXPULSIONES, TAMBIEN SIN EL BOT ────────────────────────────────────
//
// Las dos guardas del bot sobre expulsiones (bot.js), con las mismas reglas:
//   · un admin que echa a CINCO en menos de cinco minutos pierde el
//     admin (las cifras de utils/purgaAdmin.js, con su propia cuenta);
//   · un admin que echa al tier dueño pierde el admin, y el guardian intenta
//     meter al dueño de vuelta y devolverle el admin.
// El bot y el tier dueño echan a quien quieran. Callado, como todo lo demas:
// el bot avisa; el guardian no.
//
// Las expulsiones se cuentan SIEMPRE, este o no el bot: si se cae a la mitad
// de una purga, el guardian ya lleva la cuenta. Lo que depende del latido es
// quien actua al llegar al tope.
// La cuenta, aqui y no con utils/purgaAdmin.js: el guardian corre suelto, sin
// cargar nada del bot. Mismas cifras: a la quinta, ventana deslizante de
// cinco minutos, por grupo y por autor, y se cuentan expulsiones, no eventos.
const PURGA_TOPE = 5;
const PURGA_VENTANA = 5 * 60 * 1000;
const purgas = new Map();   // 'grupo|autor' -> [marcas de tiempo]
function apuntarPurga(groupJid, autor, cuantas) {
  const k = `${groupJid}|${digitos(autor)}`;
  const ahora = Date.now();
  if (purgas.size >= 500 && !purgas.has(k)) purgas.delete(purgas.keys().next().value);
  const marcas = (purgas.get(k) || []).filter((t) => ahora - t < PURGA_VENTANA);
  for (let i = 0; i < cuantas; i++) marcas.push(ahora);
  if (marcas.length >= PURGA_TOPE) { purgas.delete(k); return true; }
  purgas.set(k, marcas);
  return false;
}

// Mete al dueño de vuelta con su teléfono (un @lid no sirve para meterle) y le
// devuelve el admin. Devuelve con qué entró, o null.
async function meterDueno(groupJid, o) {
  const tel = [o?.phoneNumber, o?.id].find((j) => String(j || '').endsWith('@s.whatsapp.net'));
  if (!tel) return null;
  const [dentro] = await cambiarRangos(groupJid, [tel], 'add');
  if (dentro && (await cambiarRangos(groupJid, [dentro], 'promote')).length) return dentro;
  return null;
}

async function alExpulsar(groupJid, participants, action, author, authorPn) {
  if (action !== 'remove' || !author) return null;
  if (!numerosDueno().length) return null;   // ya avisado en alCambioDeAdmin
  const autor = { id: author, phoneNumber: authorPn };
  const echados = (participants || []).map((p) => (typeof p === 'string' ? { id: p } : p)).filter((o) => o?.id);
  // Quien se va por su pie tambien llega como 'remove', con el mismo de autor.
  const fuera = echados.filter((o) => !formasDe(o).map(digitos).some((x) => formasDe(autor).map(digitos).includes(x)));
  if (!fuera.length) return null;

  // AL INSTANTE (16 nov, «toca el techo»). Con el bot caído, al dueño echado
  // se le mete de vuelta y se le devuelve el admin sin esperar a la ficha del
  // grupo, salvo que el aviso ya diga que lo echó alguien de confianza. La
  // ficha se lee a la vez, para el castigo.
  const rapidosEx = estadoDelBot() === 'caido' && !deConfianza(autor, null) ? fuera.filter((o) => esDueno(o, null)) : [];
  const meterYa = Promise.all(rapidosEx.map((o) => meterDueno(groupJid, o)));
  let meta = await fichaDelGrupo(groupJid);
  const yaDentro = (await meterYa).filter(Boolean);
  const formasDentro = new Set(yaDentro.length && yaDentro.length >= rapidosEx.length ? rapidosEx.flatMap(formasDe).map(digitos) : []);
  const pendienteEx = (o) => !formasDe(o).map(digitos).some((x) => formasDentro.has(x));
  if (yaDentro.length) logger.warn(`guardián: echaron al dueño en ${groupJid} con el bot caído; de vuelta con admin al momento ${yaDentro.length}/${rapidosEx.length}`);
  if (deConfianza(autor, meta)) return yaDentro.length ? { quitados: [], repuestos: yaDentro } : null;
  const purga = apuntarPurga(groupJid, authorPn || author, fuera.length);
  const duenos = fuera.filter((o) => esDueno(o, meta));
  if (!purga && !duenos.length) return null;

  const turno = await leToca(groupJid, meta, 'quitar el admin a quien echa gente', duenos.length > 0);
  if (!turno) return null;
  ({ meta } = turno);
  if (!meta || !turno.soyAdmin) return { quitados: [], repuestos: [] };

  // De respaldo (el bot en línea no lo hizo), solo se mete al dueño de vuelta.
  const ficha = fichaEn(autor, meta);
  // El castigo sale ya; meter al dueño de vuelta va a la vez.
  const quitando = !turno.deRespaldo && ficha && esAdminFicha(ficha) && !deConfianza(ficha, meta)
    ? cambiarRangos(groupJid, [ficha.id], 'demote') : Promise.resolve([]);
  // El dueño vuelve con su telefono: un @lid no sirve para meterle.
  const repuestos = [...yaDentro];
  for (const o of duenos) {
    if (!pendienteEx(o)) continue;   // ya lo metió el camino rápido
    const vuelta = fichaEn(o, meta);
    if (vuelta) {
      // Ya ha vuelto (lo metió el bot). Si sigue sin admin, se le devuelve.
      if (turno.deRespaldo && !esAdminFicha(vuelta) && (await cambiarRangos(groupJid, [vuelta.id], 'promote')).length) repuestos.push(vuelta.id);
      continue;
    }
    const dentro = await meterDueno(groupJid, o);
    if (dentro) repuestos.push(dentro);
  }
  const quitados = await quitando;
  if (turno.deRespaldo) {
    if (repuestos.length) logger.warn(`guardián: echaron al dueño en ${groupJid} y el bot, en línea, no lo devolvió; de vuelta ${repuestos.length}/${duenos.length}`);
    return { quitados, repuestos };
  }
  logger.warn(`guardián: el bot no estaba (${comoVaElBot(turno.estado)}) y ${author} ${purga ? 'vaciaba el grupo' : 'echo al dueño'} en ${groupJid}; `
    + `degradado: ${quitados.length ? 'si' : 'NO'}, dueño de vuelta ${repuestos.length}/${duenos.length}`);
  return { quitados, repuestos };
}

// ─── LAS FOTOS DE VER UNA VEZ, PARA EL BOT (16 nov) ─────────────────────────
//
// El dueño: «intenta arreglar esto vía guardián». A un dispositivo vinculado
// que se presenta como navegador —el bot— WhatsApp le manda de cada foto o
// vídeo de ver una vez solo el aviso vacío, y /toimg y /s no tienen nada que
// sacar. El guardián es otra cuenta, en los mismos grupos, y vinculado como
// Android (ver «COMO QUÉ SE VINCULA») a él tiene que llegarle la foto entera.
//
// La baja en cuanto llega y la deja en data/verUnaVez/<id>.bin, que es donde
// el bot ya busca su copia (utils/verUnaVez.js). El id de un mensaje es el
// mismo para todos los del grupo: el /toimg de quien responda a la foto la
// encuentra, la haya abierto o no. Mientras baja, deja <id>.pend al lado, y el
// bot espera a que termine en vez de contestar que no le llega.
//
// No la abre: bajar no manda ningún acuse, y el guardián no marca nada como
// visto. Hasta tres descargas a la vez, de la red al disco sin pasar enteras
// por la memoria, con el mismo tope de tamaño, de vida y de carpeta que el bot.
//
// SOLO SI EL BOT ESTÁ EN ESTA MÁQUINA (su latido existe). El guardián puede
// correr en el ordenador de otra persona, y ahí no guarda fotos de nadie.
//
// Y deja dicho qué le llega (data/guardianVerUnaVez.json) para `npm run
// estado`: si como Android tampoco le llega la foto, se ve ahí.
let DIR_VER_UNA_VEZ = path.join(__dirname, '../data/verUnaVez');
let FICHERO_VER_UNA_VEZ = path.join(__dirname, '../data/guardianVerUnaVez.json');
const TOPE_FOTO = 24 * 1024 * 1024;          // MAX_MEDIA_BYTES, el tope de medios del bot
const VIDA_FOTO = 6 * 60 * 60 * 1000;        // TTL_MS de utils/verUnaVez.js
const TOPE_FOTOS = 400;                      // TOPE_DISCO_FICHEROS
const TOPE_MEGAS_FOTOS = 300 * 1024 * 1024;  // TOPE_DISCO_BYTES
const VIDA_PEND = 3 * 60 * 1000;
const TOPE_DESCARGA = 90 * 1000;
let ESPERA_FOTO = 8000;   // tras el aviso vacío, lo que se espera a la foto

const copiarVerUnaVez = () => String(process.env.GUARDIAN_VER_UNA_VEZ || '').trim() !== '0'
  && estadoDelBot() !== 'desconocido';

// El mismo nombre de fichero que el bot (nombreDisco en utils/verUnaVez.js).
const nombreFoto = (id) => String(id || '').split('|').pop().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 80);

// La foto o el vídeo de ver una vez de un mensaje, dentro de sus envoltorios.
function medioVerUnaVez(m, capa = 0, vista = false) {
  if (!m || capa > 6) return null;
  for (const [k, tipo] of [['imageMessage', 'image'], ['videoMessage', 'video']]) {
    if (m[k]) return vista || m[k].viewOnce === true ? { nodo: m[k], tipo } : null;
  }
  const envoltorio = m.viewOnceMessage || m.viewOnceMessageV2 || m.viewOnceMessageV2Extension;
  const dentro = envoltorio?.message || m.ephemeralMessage?.message || m.documentWithCaptionMessage?.message;
  return dentro ? medioVerUnaVez(dentro, capa + 1, vista || Boolean(envoltorio)) : null;
}

// Lo que llega, junto y como mucho cada cinco segundos.
let porApuntar = [];
let sinAbrir = 0;
let relojApunte = null;
function volcarVerUnaVez() {
  relojApunte = null;
  if (sinAbrir) { porApuntar.push({ ts: Date.now(), que: 'sin abrir', n: sinAbrir }); sinAbrir = 0; }
  if (!porApuntar.length) return;
  const nuevos = porApuntar;
  porApuntar = [];
  try {
    let v = [];
    try { v = JSON.parse(fs.readFileSync(FICHERO_VER_UNA_VEZ, 'utf8')); } catch { v = []; }
    if (!Array.isArray(v)) v = [];
    v.push(...nuevos);
    fs.mkdirSync(path.dirname(FICHERO_VER_UNA_VEZ), { recursive: true });
    fs.writeFileSync(FICHERO_VER_UNA_VEZ, JSON.stringify(v.slice(-300)));
  } catch { /* contar no tumba nada */ }
}
function apuntarVerUnaVez(que) {
  if (que === 'sin abrir') sinAbrir++;
  else porApuntar.push({ ts: Date.now(), que });
  if (relojApunte) return;
  relojApunte = setTimeout(volcarVerUnaVez, 5000);
  relojApunte.unref?.();
}

let descargar = (nodo, tipo) => downloadContentFromMessage(nodo, tipo);

async function bajarAFichero(nodo, tipo, ruta) {
  const tmp = `${ruta}.${process.pid}.tmp`;
  let total = 0;
  const flujo = await withTimeout(Promise.resolve(descargar(nodo, tipo)), TOPE_RED);
  const cuenta = new Transform({
    transform(trozo, _cod, listo) {
      total += trozo.length;
      if (total > TOPE_FOTO) listo(new Error('demasiado grande'));
      else listo(null, trozo);
    },
  });
  try {
    await withTimeout(pipeline(flujo, cuenta, fs.createWriteStream(tmp)), TOPE_DESCARGA);
    if (total < 100) throw new Error('vino vacía');
    await fsp.rename(tmp, ruta);
    return total;
  } catch (e) {
    try { flujo?.destroy?.(); } catch { /* ya cerrado */ }
    await fsp.rm(tmp, { force: true }).catch(() => {});
    throw e;
  }
}

// UN FALLO DE RED SE VUELVE A INTENTAR (29 nov). El dueño: «también está
// teniendo problemas con hacer stickers a fotos de una vez… está fallando
// ahora mismo», y en estado salían seguidas fotos que el guardián no pudo
// guardar por «fetch failed»: la red, no WhatsApp diciendo que no. Se
// intentaba una vez y la foto se perdía, aunque su enlace siguiera vivo. Ahora
// tres intentos (a los 1,5 s y a los 4 s), y si ni así, el enlace de `url` en
// vez del que Baileys rehace con `directPath` (como ya hace el bot). Lo que
// contesta el servidor (404, 410, demasiado grande) no se repite. Va aquí
// dentro y no en utils/: el guardián no carga nada del bot.
let ESPERAS_RED = [1500, 4000];
function esFalloDeRed(e) {
  const codigo = e?.output?.statusCode ?? e?.statusCode ?? e?.status;
  if (typeof codigo === 'number' && codigo > 0) return codigo >= 500 || codigo === 408 || codigo === 429;
  const texto = `${e?.message || ''} ${e?.code || ''} ${e?.cause?.code || ''} ${e?.cause?.message || ''}`;
  if (/demasiado grande|vino vacía/i.test(texto)) return false;
  return /fetch failed|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|ENOTFOUND|ENETUNREACH|EHOSTUNREACH|EPIPE|socket hang up|UND_ERR|terminated|other side closed|network|timeout|timed out/i.test(texto);
}
async function bajarConReintentos(nodo, tipo, ruta) {
  const variantes = [nodo];
  if (nodo?.directPath && nodo?.url) variantes.push({ ...nodo, directPath: undefined });
  let ultimo;
  let intentos = 0;
  for (const v of variantes) {
    for (let i = 0; i <= ESPERAS_RED.length; i++) {
      try {
        return await bajarAFichero(v, tipo, ruta);
      } catch (e) {
        intentos++;
        ultimo = e;
        if (!esFalloDeRed(e)) break;
        if (i < ESPERAS_RED.length) await new Promise((r) => setTimeout(r, ESPERAS_RED[i]));
      }
    }
    if (ultimo && !esFalloDeRed(ultimo) && /demasiado grande/i.test(ultimo.message || '')) break;
  }
  if (ultimo && typeof ultimo === 'object') { try { ultimo.intentos = intentos; } catch { /* congelado */ } }
  throw ultimo;
}

// Fuera lo caducado y, si aun así se pasa, lo más viejo: las reglas de
// barrerDisco del bot, que solo barre cuando guarda él.
let ultimoBarrido = 0;
function barrerFotos(ahora = Date.now()) {
  if (ahora - ultimoBarrido < 10 * 60 * 1000) return 0;
  ultimoBarrido = ahora;
  let nombres = [];
  try { nombres = fs.readdirSync(DIR_VER_UNA_VEZ); } catch { return 0; }
  const vivas = [];
  let borradas = 0;
  for (const n of nombres) {
    const ruta = path.join(DIR_VER_UNA_VEZ, n);
    try {
      const st = fs.statSync(ruta);
      const edad = ahora - st.mtimeMs;
      if (((n.endsWith('.tmp') || n.endsWith('.pend')) && edad > VIDA_PEND) || edad > VIDA_FOTO) { fs.unlinkSync(ruta); borradas++; continue; }
      if (n.endsWith('.bin')) vivas.push({ ruta, ts: st.mtimeMs, tam: st.size });
    } catch { /* ya no está */ }
  }
  vivas.sort((a, b) => a.ts - b.ts);
  let total = vivas.reduce((a, v) => a + v.tam, 0);
  while (vivas.length && (vivas.length > TOPE_FOTOS || total > TOPE_MEGAS_FOTOS)) {
    const v = vivas.shift();
    total -= v.tam;
    try { fs.unlinkSync(v.ruta); borradas++; } catch { /* ya no está */ }
  }
  return borradas;
}

// HASTA TRES A LA VEZ (16 nov, «toca el techo»). Bajan de la red al disco
// sin pasar enteras por memoria, así que tres juntas no pesan: lo que manda
// es la red, y una foto no espera a que termine el vídeo de antes.
const A_LA_VEZ = 3;
let bajando = 0;
const turnos = [];
const pedirTurno = () => new Promise((r) => { if (bajando < A_LA_VEZ) { bajando++; r(); } else turnos.push(r); });
const soltarTurno = () => { const sig = turnos.shift(); if (sig) sig(); else bajando--; };
const enVuelo = new Set();
const enCola = new Set();
function guardarFoto(id, { nodo, tipo }) {
  const nombre = nombreFoto(id);
  if (!nombre || enCola.has(nombre)) return null;
  const ruta = path.join(DIR_VER_UNA_VEZ, `${nombre}.bin`);
  if (fs.existsSync(ruta)) return null;
  if (!nodo?.mediaKey || !(nodo.directPath || nodo.url)) { apuntarVerUnaVez('sin clave'); return null; }
  enCola.add(nombre);
  const pend = path.join(DIR_VER_UNA_VEZ, `${nombre}.pend`);
  try { fs.mkdirSync(DIR_VER_UNA_VEZ, { recursive: true }); fs.writeFileSync(pend, ''); } catch { /* sin marca, el bot no espera */ }
  const p = pedirTurno().then(() => bajarConReintentos(nodo, tipo, ruta).finally(soltarTurno)).then(
    (bytes) => { apuntarVerUnaVez('guardada'); return bytes; },
    (e) => {
      apuntarVerUnaVez('no se pudo bajar');
      // «fetch failed» solo dice que falló la red; el porqué va en `cause` (29 nov).
      const causa = [e?.cause?.code, e?.cause?.message].filter(Boolean).join(': ');
      logger.warn(`guardián: no pude guardar una foto de ver una vez (${e?.message || e}${causa ? ` — ${causa}` : ''}${e?.intentos ? `; ${e.intentos} intentos` : ''})`);
      return 0;
    },
  ).finally(() => {
    enCola.delete(nombre);
    try { fs.rmSync(pend, { force: true }); } catch { /* da igual */ }
    try { barrerFotos(); } catch { /* barrer no tumba nada */ }
  });
  enVuelo.add(p);
  p.finally(() => enVuelo.delete(p));
  return p;
}

// Las que llegaron con la foto, y los avisos vacíos esperando a la suya.
const conFoto = new Map();   // id -> ts
const avisos = new Map();    // id -> reloj
function recordarFoto(id) {
  conFoto.delete(id);
  conFoto.set(id, Date.now());
  while (conFoto.size > 2000) conFoto.delete(conFoto.keys().next().value);
}
const CIPHERTEXT = 2;   // proto.WebMessageInfo.StubType.CIPHERTEXT: no se pudo abrir

function mirarMensaje(m) {
  const id = m?.key?.id ? String(m.key.id) : '';
  if (!id || !String(m.key.remoteJid || '').endsWith('@g.us')) return null;
  const medio = m.message ? medioVerUnaVez(m.message) : null;
  if (medio) {
    if (!copiarVerUnaVez()) return null;
    if (!conFoto.has(id)) apuntarVerUnaVez('foto');
    recordarFoto(id);
    if (avisos.has(id)) { clearTimeout(avisos.get(id)); avisos.delete(id); }
    return guardarFoto(id, medio);
  }
  if (m.message) return null;
  if (m.key.isViewOnce === true) {
    if (conFoto.has(id) || avisos.has(id) || !copiarVerUnaVez()) return null;
    const t = setTimeout(() => {
      avisos.delete(id);
      if (!conFoto.has(id)) apuntarVerUnaVez('solo el aviso');
    }, ESPERA_FOTO);
    t.unref?.();
    avisos.set(id, t);
    return null;
  }
  if (m.messageStubType === CIPHERTEXT && copiarVerUnaVez()) apuntarVerUnaVez('sin abrir');
  return null;
}

// Se mira ANTES del búfer de eventos de Baileys, como en el bot
// (instalarFiltro): ahí dentro el aviso vacío sustituye a la foto si llegan
// con el mismo id. Solo se mira; todo sigue su camino igual.
const MARCA_VER_UNA_VEZ = Symbol.for('daddy.guardian.verUnaVez');
function vigilarVerUnaVez(s) {
  const ev = s?.ev;
  if (!ev || typeof ev.emit !== 'function') return false;
  if (ev[MARCA_VER_UNA_VEZ]) return true;
  const emitir = ev.emit.bind(ev);
  ev.emit = (evento, datos, ...resto) => {
    if (evento === 'messages.upsert' && Array.isArray(datos?.messages)) {
      for (const m of datos.messages) {
        try { mirarMensaje(m); } catch { /* mirar no se come ningún mensaje */ }
      }
    }
    return emitir(evento, datos, ...resto);
  };
  ev[MARCA_VER_UNA_VEZ] = true;
  return true;
}

// ─── LAS CLAVES DE UN SOLO USO, COMO EL BOT (16 nov) ────────────────────────
//
// Para mandarle la foto, cada persona del grupo abre primero un canal con el
// dispositivo del guardián, y para eso gasta una de sus claves de un solo uso
// del servidor. Recién vinculado no tiene canal con nadie, y Baileys solo
// repone cinco: es lo que dejó al bot sordo (utils/clavesUnUso.js). Mismas
// cifras: por debajo de 200 se sube hasta 812, como mucho una vez por hora, y
// solo si guarda fotos para el bot.
const CLAVES_UMBRAL = 200;
const CLAVES_OBJETIVO = 812;
let ultimaSubidaClaves = 0;
async function reponerClaves() {
  if (!sock || typeof sock.query !== 'function' || typeof sock.uploadPreKeys !== 'function') return null;
  const r = await withTimeout(sock.query({
    tag: 'iq',
    attrs: { id: sock.generateMessageTag(), xmlns: 'encrypt', type: 'get', to: 's.whatsapp.net' },
    content: [{ tag: 'count', attrs: {} }],
  }), TOPE_RED);
  const n = Number(getBinaryNodeChild(r, 'count')?.attrs?.value);
  if (!Number.isFinite(n) || n >= CLAVES_UMBRAL || Date.now() - ultimaSubidaClaves < 60 * 60 * 1000) return n;
  ultimaSubidaClaves = Date.now();
  await withTimeout(sock.uploadPreKeys(CLAVES_OBJETIVO - n), 60000);
  logger.info(`guardián: quedaban ${n} claves de un solo uso; subidas ${CLAVES_OBJETIVO - n}`);
  return CLAVES_OBJETIVO;
}
let relojClaves = null;
function vigilarClaves() {
  // Se mira en cada ronda: el bot puede arrancar después que el guardián.
  const una = () => {
    if (!copiarVerUnaVez() || dispositivoDeSesion() !== 'android') return;
    reponerClaves().catch((e) => logger.unaVez('guardián: claves de un solo uso', e));
  };
  setTimeout(una, 20000).unref?.();
  if (!relojClaves) { relojClaves = setInterval(una, 3 * 60 * 60 * 1000); relojClaves.unref?.(); }
}

// ─── COMO QUÉ SE VINCULA (16 nov) ───────────────────────────────────────────
//
// Como Android, para que le llegue lo de ver una vez. Es Browsers.android de
// Baileys rc14, el mismo que el bot tiene detrás de WA_DISPOSITIVO, y se fija
// al vincular: una sesión de navegador no pasa a Android sin volver a
// vincularla. Con GUARDIAN_DISPOSITIVO=navegador se vincula como antes.
//
// La sesión guarda como qué se vinculó en data/authGuardian/dispositivo.json
// (sin ese fichero, es de antes: navegador). NO SE CAMBIA SOLA: una sesión que
// funciona no se toca hasta que alguien, con el móvil del guardián delante,
// pide vincular (`npm run vincular-guardian`). Entonces la de navegador se
// aparta entera —se mueve, no se borra— y se vincula la nueva.
const dispositivoDeseado = () => (String(process.env.GUARDIAN_DISPOSITIVO || '').trim().toLowerCase() === 'navegador' ? 'navegador' : 'android');
const ficheroDispositivo = () => path.join(AUTH_DIR, 'dispositivo.json');
function leerDispositivo() {
  try { return JSON.parse(fs.readFileSync(ficheroDispositivo(), 'utf8')) || {}; } catch { return {}; }
}
function apuntarDispositivo(d) {
  try { fs.mkdirSync(AUTH_DIR, { recursive: true }); fs.writeFileSync(ficheroDispositivo(), JSON.stringify(d)); } catch { /* sin marca: cuenta como navegador */ }
}
const dispositivoDeSesion = () => (leerDispositivo().dispositivo === 'android' ? 'android' : 'navegador');
// Lo que Baileys lee como [sistema, navegador, versión]. Con 'Android' en el
// segundo, se registra como móvil Android (ANDROID_PHONE, Browsers.android de
// rc14); el sistema va como «Android», que es lo que manda whatsapp-rust.
const navegadorDe = (d) => (d === 'android' ? ['Android', 'Android', ''] : ['Ubuntu', 'Chrome', '120.0.0']);

// EL CÓDIGO, PIDIÉNDOLO DE VERDAD (16 nov). En la VPS, el móvil del guardián
// contestó «No se pudo vincular el dispositivo» a cada código, y era porque
// esos códigos no existían: requestPairingCode de Baileys se inventa el
// código, manda la petición y lo devuelve SIN esperar a WhatsApp. Si WhatsApp
// la rechaza —un nombre de dispositivo sin sistema operativo, como el
// «Android (14)» de Browsers.android, o demasiados códigos seguidos para ese
// número—, el código que se enseña no vale.
//
// Aquí se pide igual que Baileys (mismas claves y mismo cifrado, para que
// Baileys complete la vinculación cuando el móvil escriba el código) pero con
// `query`, que espera la respuesta y falla si WhatsApp dice que no. Y con lo
// que WhatsApp acepta (whatsapp-rust #601 y #979): plataforma 1 (Chrome) y un
// nombre con un sistema operativo de verdad entre paréntesis.
async function pedirCodigo(conexion, numero, nombre = 'Chrome (Android)') {
  const creds = conexion.authState.creds;
  const codigo = bytesToCrockford(randomBytes(5));
  creds.pairingCode = codigo;
  creds.me = { id: jidEncode(numero, 's.whatsapp.net'), name: '~' };
  conexion.ev.emit('creds.update', creds);
  const sal = randomBytes(32);
  const iv = randomBytes(16);
  const clave = await derivePairingCodeKey(codigo, sal);
  const envuelta = Buffer.concat([sal, iv, aesEncryptCTR(creds.pairingEphemeralKeyPair.public, clave, iv)]);
  await withTimeout(conexion.query({
    tag: 'iq',
    attrs: { to: 's.whatsapp.net', type: 'set', id: conexion.generateMessageTag(), xmlns: 'md' },
    content: [{
      tag: 'link_code_companion_reg',
      attrs: { jid: creds.me.id, stage: 'companion_hello', should_show_push_notification: 'true' },
      content: [
        { tag: 'link_code_pairing_wrapped_companion_ephemeral_pub', attrs: {}, content: envuelta },
        { tag: 'companion_server_auth_key_pub', attrs: {}, content: creds.noiseKey.public },
        { tag: 'companion_platform_id', attrs: {}, content: '1' },
        { tag: 'companion_platform_display', attrs: {}, content: nombre },
        { tag: 'link_code_pairing_nonce', attrs: {}, content: '0' },
      ],
    }],
  }), TOPE_RED);
  return codigo;
}

// El código de vinculación, también en un fichero: `npm run vincular-guardian`
// lo lee de ahí y lo enseña, sin buscarlo en el log.
const FICHERO_CODIGO = path.join(__dirname, '../data/guardianCodigo.json');

// Devuelve a dónde la movió, o null si no tocaba.
async function apartarSesionSiCambia() {
  if (!vinculacionArmada()) return null;
  const deseado = dispositivoDeseado();
  const actual = dispositivoDeSesion();
  if (actual === deseado) return null;
  const previo = await useMultiFileAuthState(AUTH_DIR);
  const c = previo.state?.creds;
  if (!c?.registered || !c?.account) return null;   // no hay sesión hecha que apartar
  const d = new Date();
  const marca = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}${String(d.getSeconds()).padStart(2, '0')}`;
  const destino = `${AUTH_DIR}.${actual}-${marca}`;
  await fsp.rename(AUTH_DIR, destino);
  await fsp.mkdir(AUTH_DIR, { recursive: true });
  logger.warn(`guardián: aparto la sesión de ${actual} en data/${path.basename(destino)} y me vinculo como ${deseado}`);
  return destino;
}

// Aparte y exportada: es un borrado de credenciales, o sea lo que mas cuesta si
// se equivoca de condicion, y solo ocurre en un arranque tras una vinculacion a
// medias. Sin poder probarla, la unica forma de saber si acierta seria dejar una
// vinculacion a medias a proposito y ver que pasa.
async function limpiarCredencialesAMedias() {
  const previo = await useMultiFileAuthState(AUTH_DIR);
  const c = previo.state?.creds;
  if (!c?.me || c.account) return false;
  await fsp.rm(AUTH_DIR, { recursive: true, force: true });
  await fsp.mkdir(AUTH_DIR, { recursive: true });
  logger.warn('guardián: había credenciales a medias (una vinculación sin terminar). Empiezo de cero.');
  return true;
}

// El repaso al conectar. Devuelve cuantos ha repuesto, para poder probarlo.
async function repasarGrupos() {
  if (!protegido() && !lidProtegido()) return 0;
  let grupos;
  try { grupos = await withTimeout(sock.groupFetchAllParticipating(), TOPE_RED); }
  catch (e) { logger.warn(`guardián: no pude repasar los grupos: ${e.message}`); return 0; }

  const vistos = leerVistos();
  let repuestos = 0;
  let cambio = false;

  for (const [gJid, meta] of Object.entries(grupos || {})) {
    const bot = (meta?.participants || []).find((p) => esElProtegido(p, meta));
    if (!bot) continue;

    const esAdmin = bot.admin === 'admin' || bot.admin === 'superadmin';
    if (esAdmin) {
      if (!vistos[gJid]) { vistos[gJid] = Date.now(); cambio = true; }
      continue;
    }
    // No es admin. Solo se repone donde ya se le vio siéndolo.
    if (!vistos[gJid]) continue;

    logger.warn(`guardián: al reconectar, el bot ya no era admin en ${gJid}. Reponiendo.`);
    if (await reponer(gJid, [bot.id])) repuestos++;
  }

  if (cambio) guardarVistos(vistos);
  if (repuestos) logger.warn(`guardián: repuestos ${repuestos} admin(es) que se perdieron mientras no estaba`);
  return repuestos;
}

// Reconexion programada UNA sola vez. Sin este candado, dos 'close' seguidos
// —que los hay: WhatsApp cierra y el socket avisa mas de una vez— programaban
// dos reconexiones, y a los pocos segundos habia DOS sesiones con las mismas
// credenciales echandose la una a la otra en bucle. El bot ya tropezo con esto y
// lleva su propia defensa; aqui no habia ninguna.
let reconexionPendiente = null;

function programarReconexion(ms) {
  if (reconexionPendiente) return;
  reconexionPendiente = setTimeout(() => {
    reconexionPendiente = null;
    conectar().catch((e) => logger.error(`guardián: ${e.message}`));
  }, ms);
  // SIN unref (14 nov). Con él, al caerse la conexión no quedaba nada que
  // mantuviera vivo el proceso —el socket ya cerrado, el resto de relojes con
  // unref— y Node salía solo, con código 0 y sin despedirse, antes de que
  // saltara la reconexión. pm2 lo levantaba a los cinco segundos: las
  // «muertes mudas» de `npm run estado` (16 de 20). Esta espera es lo que
  // mantiene al guardián en pie hasta volver a conectar.
}

async function conectar() {
  // Y LA OTRA MITAD DEL CANDADO: si ya habia un socket, se cierra antes de abrir
  // el siguiente. El temporizador de arriba impide dos reconexiones a la vez,
  // pero conectar() tambien se llama al arrancar, y un arranque que coincida con
  // una reconexion deja las dos sesiones vivas igual.
  if (sock) {
    logger.warn('guardián: ya había una conexión abierta, la cierro antes de abrir la nueva');
    try { sock.ev.removeAllListeners(); } catch {}
    try { sock.end(); } catch {}
    sock = null;
  }

  // NO SE MUERE SI TODAVÍA NO HAY NÚMERO, y antes sí: en un arranque en frío los
  // dos procesos suben a la vez, el bot tarda unos segundos en conectar y el
  // guardián se moría antes de que el número existiera. Con el reinicio
  // automático de pm2 eso era un bucle de diez intentos y a la basura.
  //
  // Se avisa y se sigue: el número se lee en cada evento, así que en cuanto el
  // bot conecte, el guardián ya sabe a quién protege sin tocar nada.
  if (!protegido() && !lidProtegido()) {
    logger.warn('guardián: todavía no sé a quién protejo (el bot no ha conectado aún). Sigo esperando; lo sabré en cuanto conecte.');
  }

  await fsp.mkdir(AUTH_DIR, { recursive: true });

  // Si alguien pidió vincular y la sesión es de otro dispositivo (la de
  // navegador de antes), se aparta entera antes de nada (ver «COMO QUÉ SE
  // VINCULA»).
  await apartarSesionSiCambia();

  // CREDENCIALES A MEDIAS: SE MIRA `account`, NO `registered`.
  //
  // Es la misma trampa que ya costó cinco intentos en el bot, y aquí habría
  // costado otros cinco. Pedir un código de vinculación deja escrito `creds.me`
  // ANTES de que nadie lo escriba. Si la vinculación no se completa —el código
  // caduca, se escribe tarde, se cae la conexión— el arranque siguiente encuentra
  // ese `me`, intenta INICIAR SESIÓN con unas credenciales que nunca llegaron a
  // registrarse, y WhatsApp contesta 401. A partir de ahí da igual lo rápido que
  // se escriba: todos los intentos salen 401 hasta que alguien borra la carpeta a
  // mano.
  //
  // Lo que distingue una sesión de verdad de ese muñón es `account`, que solo se
  // escribe cuando la vinculación se completó. `registered` NO vale: el QR no lo
  // pone nunca, así que mirarlo borraría una sesión buena en cada arranque.
  await limpiarCredencialesAMedias();

  const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
  // Una sesión hecha entra como lo que es; una nueva se vincula como Android.
  const hayQueVincular = !state.creds?.registered;
  const dispositivo = hayQueVincular ? dispositivoDeseado() : dispositivoDeSesion();
  const navegador = navegadorDe(dispositivo);
  const version = await versionWA();
  if (!version) logger.unaVez('guardian: version de whatsapp', new Error('no contesta nadie; sigo con la de Baileys'));

  sock = makeWASocket({
    version,
    logger: silencioso(),
    auth: {
      creds: state.creds,
      keys: makeCacheableSignalKeyStore(state.keys, silencioso()),
    },
    printQRInTerminal: false,
    // NI VISTO NI PRESENCIA. El guardián no tiene por qué aparecer en línea: no
    // habla con nadie, y una cuenta permanentemente conectada que nunca escribe
    // llama más la atención que una que no se anuncia.
    markOnlineOnConnect: false,
    syncFullHistory: false,
    browser: navegador,

    // ─── TODO LO QUE NO ES UN GRUPO, NI SE MIRA ──────────────────────────
    //
    // Esto es lo que hace que el guardián no pese. Un dispositivo vinculado
    // recibe TODO lo de la cuenta: los privados, los estados que sube medio
    // mundo, las novedades. Baileys los descifra uno a uno —CPU, memoria, y una
    // sesión de cifrado guardada en disco por cada interlocutor nuevo—, y aquí
    // no se usa ni uno solo: este proceso solo mira quién sube y quién baja de
    // admin, que llega como aviso de grupo.
    //
    // Con esto, WhatsApp los sigue mandando pero se descartan ANTES de
    // descifrarlos, con su acuse y sin tocar el almacén de claves.
    //
    // LOS GRUPOS NO SE PUEDEN IGNORAR, y hay que saber por qué: el filtro
    // trabaja por interlocutor y no por tipo de aviso, así que ignorar un grupo
    // se llevaría por delante justo el evento que este proceso existe para ver.
    // SE DESCARTA LO QUE SE SABE QUE SOBRA, NO "TODO LO QUE NO SEA UN GRUPO".
    //
    // Estaba al reves —ignorar todo lo que no fuera @g.us— y esa forma tiene un
    // fallo que no se ve: si un aviso de grupo llega con un remitente de una
    // forma que no esperabamos, se descarta ENTERO y en silencio. O sea que la
    // optimizacion podia estar comiendose justo el evento por el que existe este
    // proceso. Con la lista al derecho, lo raro pasa: como mucho cuesta un
    // descifrado de mas, y eso es infinitamente mas barato que un guardian mudo.
    shouldIgnoreJid: filtroJid,

    // Y el historial tampoco. Al vincular, WhatsApp empuja lo reciente de la
    // cuenta; procesarlo es trabajo y memoria para armar unos chats que nadie va
    // a leer. Ni se abre.
    shouldSyncHistoryMessage: () => false,

    // Ni los ecos de lo que hace este mismo proceso: el único que hace es
    // ascender al bot, y ya sabe que lo ha hecho.
    emitOwnEvents: false,
  });

  // Los `<status>` confirmados y la cola entera: sin eso se queda sordo como el
  // bot (28 dic). Solo contesta a lo que llega; no abre ni marca nada.
  opcional('./utils/recepcionWA')?.instalar(sock, { apunta: false });

  sock.ev.on('creds.update', saveCreds);
  // Las fotos de ver una vez, para el bot (ver arriba).
  vigilarVerUnaVez(sock);

  // ─── VINCULACIÓN POR CÓDIGO ─────────────────────────────────────────────
  //
  // Sin QR y sin cámara. El guardián ya sabe su propio número —es el GUARDIAN
  // del .env— así que pide el código él solo la primera vez y lo saca por
  // pantalla. Ocho caracteres que se le pasan al co-owner por donde sea, y este
  // los escribe en:
  //
  //   WhatsApp → Dispositivos vinculados → Vincular un dispositivo
  //   → "Vincular con el número de teléfono"
  //
  // El QR sigue saliendo si no hay número puesto, como respaldo.

  // NADIE PIDE UN CODIGO QUE NADIE ESPERA. Si hace falta vincular pero no se ha
  // armado, se dice y se para: pm2 lo deja quieto (stop_exit_codes) y el movil
  // del co-owner no recibe nada.
  if (hayQueVincular && !vinculacionArmada()) {
    logger.error('guardián: hay que vincular, pero nadie lo ha pedido. NO voy a mandar ningún código.');
    logger.error('guardián: cuando tengas el móvil abierto en «Vincular con el número de teléfono»:');
    logger.error(`guardián:   touch ${ARMADO} && pm2 start ecosystem.config.js --only guardian`);
    apuntarVida('esperando a que alguien pida vincular', 'toca data/vincularGuardian con el móvil delante');
    try { sock.ev.removeAllListeners(); } catch {}
    try { sock.end(); } catch {}
    process.exit(SALIDA_SESION_MUERTA);
  }
  // La sesión nueva apunta como qué se vincula. Si no llega a completarse,
  // limpiarCredencialesAMedias se lleva la carpeta entera, marca incluida.
  if (hayQueVincular) apuntarDispositivo({ dispositivo, pedido: Date.now() });

  const porCodigo = Boolean(miNumero()) && hayQueVincular;
  if (porCodigo) {
    if (codigosPedidos >= MAX_CODIGOS) {
      logger.error(`guardián: van ${codigosPedidos} códigos y ninguno se ha usado. Paro: encadenar peticiones es lo que agrava una restricción de cuenta.`);
      logger.error('guardián: ten el móvil ABIERTO en "Vincular con el número de teléfono" ANTES de arrancarlo.');
      try { sock.ev.removeAllListeners(); } catch {}
      try { sock.end(); } catch {}
      return;
    }
    codigosPedidos++;
    // El socket se guarda en una local: si la conexión se cae en estos tres
    // segundos, `sock` ya apunta a otro (o a nada) y esto reventaría.
    const miSock = sock;
    setTimeout(async () => {
      if (miSock !== sock) return;
      let codigo = null;
      try {
        codigo = await pedirCodigo(miSock, miNumero(), dispositivo === 'android' ? 'Chrome (Android)' : 'Chrome (Linux)');
      } catch (e) {
        // WHATSAPP DICE QUE NO, y se dice: sin esto se enseñaba un código que
        // no existía. Se desarma igual: insistir es lo que frena al número.
        desarmarVinculacion();
        const porque = `${e?.message || e}${e?.data ? ` (${e.data})` : ''}`;
        logger.error(`guardián: WhatsApp no acepta pedir el código: ${porque}`);
        try { fs.writeFileSync(FICHERO_CODIGO, JSON.stringify({ ts: Date.now(), error: porque, dispositivo })); } catch { /* queda el log */ }
        return;
      }
      try {
        // SE DESARMA EN CUANTO SALE UNO. Si nadie lo escribe, el siguiente
        // arranque no manda otro: hay que volver a pedirlo a mano. Es la
        // diferencia entre un código y una ráfaga de códigos.
        desarmarVinculacion();
        const bonito = String(codigo).match(/.{1,4}/g)?.join('-') || codigo;
        try { fs.writeFileSync(FICHERO_CODIGO, JSON.stringify({ ts: Date.now(), codigo: bonito, dispositivo })); } catch { /* queda el log */ }
        console.log(`\n  CÓDIGO DE VINCULACIÓN DEL GUARDIÁN: ${bonito}\n`);
        console.log(`  En el móvil de +${miNumero()}:`);
        console.log('  WhatsApp → Dispositivos vinculados → Vincular un dispositivo');
        console.log('  → "Vincular con el número de teléfono" → escribe el código.');
        console.log('  Caduca en un par de minutos.\n');
      } catch (e) {
        logger.error(`guardián: no pude pedir el código (${e.message}). Comprueba que GUARDIAN lleva prefijo de país y solo dígitos.`);
      }
    }, 3000).unref?.();
  }

  sock.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
    if (qr && !porCodigo) {
      if (qrcode) {
        console.log('\nEscanea este QR con el número del guardián:\n');
        qrcode.generate(qr, { small: true });
      } else {
        logger.error('guardián: hay que vincular y no tengo con qué. Pon GUARDIAN=<tu número> y se vincula por código, que es lo normal.');
      }
    }
    if (connection === 'open') {
      espera = ESPERA_MIN;
      const d = leerDispositivo();
      if (d.dispositivo && !d.abierto) apuntarDispositivo({ ...d, abierto: Date.now() });
      try { fs.rmSync(FICHERO_CODIGO, { force: true }); } catch { /* da igual */ }
      vigilarClaves();
      const aQuien = protegido();
      logger.info(aQuien || lidProtegido()
        ? `guardián en línea. Repongo el admin del bot (+${aQuien || '?'}, lid ${lidProtegido() || 'sin anotar'}) ${lineaDuenos()}.`
        : `guardián en línea, pero aún no sé cuál es el bot: esperando a que conecte. Protejo ${lineaDuenos()}.`);
      logger.info(`guardián vinculado como ${dispositivo}` + (!copiarVerUnaVez() ? '; no guardo fotos de ver una vez (el bot no está en esta máquina)'
        : dispositivo === 'android' ? '; guardo las fotos de ver una vez para el bot'
          : '; como navegador no me llegan las fotos de ver una vez: npm run vincular-guardian'));
      // El repaso va DESPUÉS de anunciar la conexión y sin bloquearla: si la
      // consulta de grupos tarda o falla, el guardián sigue en pie y escuchando,
      // que es su trabajo principal.
      repasarGrupos().catch((e) => logger.warn(`guardián: repaso al conectar: ${e.message}`));
    }
    if (connection === 'close') {
      const code = lastDisconnect?.error?.output?.statusCode;
      if (code === DisconnectReason.loggedOut) {
        logger.error('guardián: la sesión se ha cerrado desde el teléfono. Borra data/authGuardian y vuelve a vincular.');
        apuntarVida('sesión cerrada desde el teléfono', 'hay que volver a vincular: borra data/authGuardian');
        // SALE CON 78 Y NO CON 1, y no es cosmético: ecosystem.config.js lleva
        // `stop_exit_codes: [78]`, así que pm2 lo deja PARADO en vez de volver a
        // levantarlo. Reiniciar no arregla una sesión cerrada —hace falta borrar
        // las credenciales y volver a vincular, a mano— así que el bucle solo
        // quemaba CPU y log: mil doscientos reinicios en siete horas, tres por
        // minuto, en una máquina de un core.
        process.exit(SALIDA_SESION_MUERTA);
      }
      // WHATSAPP NO DEJA ENTRAR A ESTA CUENTA (19 oct). 402 es un bloqueo por
      // un tiempo, 403 una sesión que ya no vale (el número pasó a otro
      // teléfono, se reinstaló WhatsApp o bloquearon la cuenta) y 406 lo que
      // WhatsApp Web llama cuenta bloqueada. Reintentar no lo arregla: como
      // arriba, sale con 78. La versión larga está en utils/rechazoWA.js, que
      // el guardián no carga.
      if (code === 402 || code === 403 || code === 406) {
        const datos = lastDisconnect?.error?.data || {};
        const dice = [datos.logout_message_header, datos.logout_message_subtext]
          .filter((t) => typeof t === 'string' && t.trim())
          .map((t) => t.replace(/\s+/g, ' ').trim().slice(0, 200))
          .join(' · ');
        logger.error(`guardián: WhatsApp no deja entrar a esta cuenta (${code}). Dejo de reintentar.${dice ? ` WhatsApp dice: ${dice}` : ''}`);
        apuntarVida(`cuenta rechazada por WhatsApp (${code})`, code === 402
          ? 'bloqueada por un tiempo: cuando se levante, pm2 restart guardian'
          : 'mira el teléfono del guardián; si funciona normal, aparta data/authGuardian y vuelve a vincular');
        process.exit(SALIDA_SESION_MUERTA);
      }
      logger.warn(`guardián: conexión caída (${code || '?'}), reintento en ${Math.round(espera / 1000)}s`);
      programarReconexion(espera);
      espera = Math.min(espera * 2, ESPERA_MAX);
    }
  });

  // SE APUNTA TODO LO QUE LLEGA, no solo lo que se actua. Sin esta linea, un
  // guardian que no reacciona y un guardian al que no le llega nada se leen
  // exactamente igual en el log —vacio— y son dos problemas en sitios opuestos.
  sock.ev.on('group-participants.update', ({ id, participants, action, author, authorPn }) => {
    logger.info(`guardián: evento ${action} en ${id} por ${author || '?'} sobre ${JSON.stringify((participants || []).map(formasDe))}`);
    alDegradar(id, participants, action, author)
      .catch((e) => logger.error(`guardián: ${e.message}`));
    // Y el anti-admin, por si el bot no esta para hacerlo (ver alCambioDeAdmin).
    alCambioDeAdmin(id, participants, action, author, authorPn)
      .catch((e) => logger.error(`guardián: anti-admin: ${e.message}`));
    alExpulsar(id, participants, action, author, authorPn)
      .catch((e) => logger.error(`guardián: expulsiones: ${e.message}`));
  });
}

if (require.main === module) {
  console.log(`\n  Guardián de Daddy's Bot — repone el admin del bot y hace de anti-admin cuando el bot no está\n`);
  const arrancar = () => conectar().catch((err) => {
    apuntarVida('no pudo ni conectar', (err && err.message) || String(err));
    console.error('guardián: error fatal:', err);
    process.exit(1);
  });
  const espera = esperaAntesDeInsistir();
  if (espera) {
    logger.error(`guardián: la sesión seguía cerrada hace un momento. Espero ${Math.round(espera / 60000)} min antes de reintentar. Esto NO se arregla solo: borra data/authGuardian y vuelve a vincular.`);
    setTimeout(arrancar, espera);
  } else arrancar();
}

module.exports = { esDueno, lineaDuenos, _ficheroDueno: (f, g) => { FICHERO_DUENO = f; if (g) FICHERO_LIDS_DUENOS = g; _lidsDueno = { mtime: -1, lids: [] }; }, alDegradar, alCambioDeAdmin, alExpulsar, _olvidarPurgas: () => purgas.clear(), _esperaAlBot: (ms) => { ESPERA_AL_BOT = ms; }, _esperaRespaldo: (ms) => { ESPERA_RESPALDO = ms; }, _estadoBot: (f) => { ESTADO_BOT = f; }, _latidoBot: (f) => { LATIDO_BOT = f; }, esElProtegido, mismoNumero, formasDe, repasarGrupos, lidProtegido, _filtroJid: filtroJid, _VIDAS: VIDAS, _apuntarVida: apuntarVida, _vigilarMemoria: vigilarMemoria, _pistaMuerteMuda: pistaMuerteMuda, _MEMORIA: MEMORIA, _ARMADO: ARMADO, _vinculacionArmada: vinculacionArmada, _desarmarVinculacion: desarmarVinculacion, _reconexion: () => reconexionPendiente, limpiarCredencialesAMedias, _sock: (s) => { sock = s; }, AUTH_DIR,
  // Ver una vez (16 nov).
  vigilarVerUnaVez, medioVerUnaVez, reponerClaves, barrerFotos, apartarSesionSiCambia,
  dispositivoDeseado, dispositivoDeSesion, navegadorDe, pedirCodigo, apuntarDispositivo, FICHERO_CODIGO,
  _verUnaVez: ({ dir, fichero, descarga, espera } = {}) => {
    if (dir) DIR_VER_UNA_VEZ = dir;
    if (fichero) FICHERO_VER_UNA_VEZ = fichero;
    if (descarga) descargar = descarga;
    ESPERAS_RED = [1, 1];
    if (espera) ESPERA_FOTO = espera;
    ultimoBarrido = 0; conFoto.clear(); enCola.clear();
    for (const t of avisos.values()) clearTimeout(t);
    avisos.clear();
  },
  _volcarVerUnaVez: volcarVerUnaVez,
  _esperarFotos: () => Promise.all([...enVuelo]),
};
