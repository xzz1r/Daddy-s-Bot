// EL RITMO DEL BOT: que nunca dispare en ráfaga.
//
// Lo pidió el dueño al cambiar de número, porque el anterior se iba a revisión
// cada poco. Una cuenta que contesta diez cosas en el mismo segundo, expulsa a
// tres seguidas o pregunta por cincuenta números en fila no se parece a una
// persona, y eso es lo que WhatsApp mira.
//
// No cambia QUÉ hace el bot, solo CUÁNDO: cada tipo de llamada sale con un
// hueco mínimo desde la anterior del mismo tipo, más un poco de azar para que
// el hueco no sea siempre idéntico (un intervalo exacto también es una firma).
//
// SE ESPACIAN LOS ARRANQUES, NO SE ESPERA A QUE TERMINEN. Si una llamada se
// queda colgada, la siguiente sale igual cuando le toca: una cola que esperase
// a la anterior dejaría al bot mudo detrás de un envío que no vuelve nunca.
//
// El visto y el «en línea» NO pasan por aquí, por decisión del dueño.
'use strict';

const consumo = require('./consumo');

// TOPES POR HORA Y POR DÍA (1 nov). El hueco solo espacia: con dos segundos
// entre consulta y consulta caben mil ochocientas en una hora, y eso es lo que
// hizo la medida de precisión del anti-empresa (unas 630 seguidas) con tres
// números que cayeron en revisión entre el 25 y el 30 de octubre. El tope es
// la red de debajo: da igual qué función nueva se escriba mañana, el socket no
// deja pasar más. Quien llama ya trata el error como «no se sabe».
//
// `rodaje`: los topes mientras el número lleva menos de siete días vinculado
// (utils/numeroBot.js). Sustituyen a los normales, no se suman.
const RITMOS = {
  // Mensajes, stickers, borrados y reacciones: todo es sendMessage.
  sendMessage: { hueco: 600, azar: 500, cola: true },
  // El borrado de una historia de grupo con su marca (13 nov) sale en crudo,
  // porque sendMessage no deja añadirle nodos. Con el mismo hueco.
  relayMessage: { hueco: 600, azar: 500 },
  // Expulsar, ascender, degradar. Sin tope normal (una purga del dueño tiene
  // que poder acabar), pero un número recién vinculado echando a decenas de
  // personas en una hora es justo lo que no debe hacer.
  // El tope cuenta PERSONAS, no peticiones: una sola petición puede llevar
  // diez (`porPersona`).
  groupParticipantsUpdate: { hueco: 2500, azar: 1500, porPersona: true, rodaje: { porHora: 30 } },
  // Aceptar o rechazar solicitudes de entrada.
  groupRequestParticipantsUpdate: { hueco: 3000, azar: 1500, porPersona: true, rodaje: { porHora: 30 } },
  // Preguntar si un número tiene WhatsApp. Es lo más vigilado: consultar
  // números en serie es exactamente lo que hace un programa de spam. 150 al
  // día (dueño, 18 oct): eran 60 y una sola *!purge* grande se los comía.
  onWhatsApp: { hueco: 2000, azar: 1500, porDia: 150, rodaje: { porDia: 50 } },
  // Mirar perfiles ajenos: foto, «info» y si es cuenta de empresa. Una a una
  // está bien; en serie es exactamente lo que hace un raspador.
  //
  // LOS DE RODAJE SON YA LOS DE SIEMPRE (9 nov). El 321 aguantó sus siete días
  // de rodaje con 10 consultas de empresa a la hora y 60 al día, 15 y 100 de
  // fotos, 8 y 40 de info. El 8 acabó el rodaje, todo se multiplicó por cuatro
  // —y a la vez empezaron la precisión y el barrido de fotos— y el 9 estaba en
  // revisión. `npm run estado` decía que el bot gastaba el cupo entero cada día
  // (8.790 intentos frenados en 24 h). No es una prueba, pero es la única pista
  // con fechas, y apunta a lo mismo que la regla de siempre: mirar perfiles en
  // serie es lo que hace un raspador. Las cifras que aguantaron pasan a ser las
  // normales, y las de un número recién vinculado, la mitad.
  // LA FOTO QUE PIDE ALGUIEN VA PRIMERO (15 nov). El dueño, con captura del
  // grupo riéndose: «no tiene una simple capacidad de pasar comandos simples
  // como /pfp». El índice de huellas mira la foto de todo el que escribe o
  // entra y se comía el cupo entero (1.184 topes en un día): a quien escribía
  // *!pfp* no le quedaba ni una. Lo de fondo (índice, !scan, limpieza) va con
  // FONDO y solo puede gastar la mitad; la otra mitad queda para quien pide.
  //
  // `propia`: EL TOPE DE LO QUE EL BOT MIRA SIN QUE NADIE SE LO PIDA (22 dic).
  // El dueño: «Baja solo las consultas que el bot hace por su cuenta. No toques
  // las que pide una persona, como !pfp». Hasta ese día un cupo servía para las
  // dos cosas y el bot se lo gastaba entero. Lo suyo lleva ahora además este,
  // a la mitad o menos de lo que podía gastar, y lo que pide alguien se queda
  // con el de siempre. También lo suyo guarda la reserva: con el anti-fake
  // encendido, la foto de quien entra va por delante del índice.
  profilePictureUrl: { hueco: 1500, azar: 1000, porHora: 15, porDia: 100, rodaje: { porHora: 8, porDia: 50 }, reservaUrgente: 0.5,
    propia: { porHora: 6, porDia: 40, rodaje: { porHora: 4, porDia: 20 } } },
  fetchStatus: { hueco: 1500, azar: 1000, porHora: 8, porDia: 40, rodaje: { porHora: 4, porDia: 20 } },
  // QUIEN ESCRIBE VA PRIMERO (8 nov). El dueño: «tarda en detectar cuentas
  // Business; muchas llegan a hacer spam y a veces ni las detecta después».
  // Con el número en rodaje caben 10 por hora, y las entradas al grupo se las
  // comían antes de que escribiera nadie: el spammer que escribía se quedaba
  // en la cola detrás de veinte que acababan de entrar, o sin cupo. Ahora lo
  // de fondo (entradas, sus reintentos, la precisión, !scan) va con la marca
  // FONDO: sale detrás de quien escribe y solo puede gastar el 60 % de cada
  // tope; el 40 % queda para quien escribe. Los topes no suben.
  // `propia` (22 dic): casi todo lo de aquí lo mira el bot solo (quien escribe,
  // quien entra, los reintentos, la precisión). La mitad de lo que gastaba.
  getBusinessProfile: { hueco: 2000, azar: 1500, porHora: 10, porDia: 60, rodaje: { porHora: 5, porDia: 30 },
    cola: true, reservaUrgente: 0.4, propia: { porHora: 5, porDia: 30, rodaje: { porHora: 3, porDia: 15 } } },
  // La metadata de los grupos. Casi siempre sale de la caché; cuando no, que
  // no salgan varias peticiones pegadas.
  groupMetadata: { hueco: 1000, azar: 500 },
  groupFetchAllParticipating: { hueco: 5000, azar: 2000 },
};

// Cada tipo lleva su propio reloj: un borrado no tiene por qué esperar a una
// expulsión, y al revés.
function crearRitmo({ hueco, azar = 0 }, ahora = Date.now, aleatorio = Math.random) {
  let libre = 0;
  // `urgente`: sale ya, sin ponerse detrás de lo que espera, y lo siguiente
  // guarda su hueco después de ella. Lo que ya tenía turno lo conserva.
  return function turno(urgente = false) {
    const t = ahora();
    const sale = urgente ? t : Math.max(t, libre);
    libre = Math.max(libre, sale + hueco + Math.floor(aleatorio() * azar));
    return sale - t;   // cuánto hay que esperar antes de salir
  };
}

const esperar = (ms) => (ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve());

// El tope se cuenta en memoria. Un reinicio lo pone a cero, y está bien: lo
// que se frena es la ráfaga, no una auditoría.
//
// crearTope(porDia) a secas sigue valiendo. Con opciones: `porHora` (ventana
// móvil de una hora) y `limites()`, que devuelve { porHora, porDia } en cada
// llamada para que el rodaje de un número los cambie sin rehacer el socket.
// Tras un «no», `gastar.motivo` dice cuál saltó: 'hora' o 'dia'.
// `gastar.cabe(n, factor)` contesta lo mismo sin gastar nada. Y con `previos`,
// lo que se lleva gastado hoy no empieza en cero: lo dice quien lo tiene en
// disco (utils/consumo.js), con su misma forma de partir los días (`diaDe`).
function crearTope(porDia, ahora = Date.now, { porHora = 0, limites = null, previos = null, diaDe = (t) => new Date(t).toISOString().slice(0, 10) } = {}) {
  let dia = null;
  let usados = 0;
  const enLaHora = [];
  // `n`: cuántas unidades gasta esta llamada (una expulsión de diez cuenta
  // diez). Si no caben enteras, no sale ninguna.
  // `factor` < 1: lo de fondo solo llega a esa parte del tope (el resto queda
  // reservado para lo urgente). El contador es el mismo para los dos.
  function cabe(n = 1, factor = 1) {
    const t = ahora();
    const base = limites ? limites() : { porHora, porDia };
    const parte = (x) => (x && factor < 1 ? Math.max(1, Math.floor(x * factor)) : x);
    const lim = { porHora: parte(base.porHora), porDia: parte(base.porDia) };
    const hoy = diaDe(t);
    if (hoy !== dia) { dia = hoy; usados = previos ? previos() : 0; }
    while (enLaHora.length && t - enLaHora[0] >= 60 * 60 * 1000) enLaHora.shift();
    if (lim.porDia && usados + n > lim.porDia) { gastar.motivo = 'dia'; return false; }
    if (lim.porHora && enLaHora.length + n > lim.porHora) { gastar.motivo = 'hora'; return false; }
    gastar.motivo = null;
    return true;
  }
  function gastar(n = 1, factor = 1) {
    if (!cabe(n, factor)) return false;
    const t = ahora();
    usados += n;
    for (let i = 0; i < n; i++) enLaHora.push(t);
    while (enLaHora.length > 5000) enLaHora.shift();
    return true;
  }
  gastar.cabe = cabe;
  return gastar;
}

// LA COLA DE SALIDA: EL MISMO RITMO, EN MEJOR ORDEN (5 nov).
//
// El dueño pidió el cuello de botella del bot. Medido: no es la CPU (un mensaje
// normal cuesta 0,2 ms y un comando 3,4 ms); es esta fila. Todo sendMessage
// sale de uno en uno con ~0,85 s de media entre envío y envío: unos 70 por
// minuto para todos los grupos juntos. Y salía por orden de llegada: con doce
// respuestas en cola, un borrado del antilink en otro grupo esperaba 8,8 s, y
// el enlace de spam seguía a la vista todo ese rato.
//
// El hueco NO se acorta: es lo que protege al número (tres cayeron en
// revisión). Lo que cambia es quién sale primero:
//   · los borrados (moderación) pasan delante de todo;
//   · el resto, por turnos entre chats: un grupo con veinte comandos en fila
//     no deja a los demás esperando detrás, y dentro de cada chat se respeta
//     el orden;
//   · y las ediciones, al final: solo las usa el «⏳ sigo con ello…» de
//     utils/progreso.js, que es cosmético. No le quitan el sitio a nadie.
// Se sigue espaciando el arranque, sin esperar a que el envío termine.
//
// Y se apunta cuánto espera cada envío (estadoCola), por horas: `npm run
// estado` lo enseña, y es lo que dice si hace falta tocar el hueco o no.
const HORA = 60 * 60 * 1000;
const LENTO_MS = 5000;
// Las medidas viven en memoria: tras un reinicio empiezan de cero, y la línea
// de `npm run estado` dice desde cuándo mide en vez de llamar «24 h» a diez
// minutos.
const ARRANQUE = Date.now();
let medidas = [];   // [{ h, n, suma, max, lentos, borrados, maxBorrado, fila }]
function apuntarEspera(ms, prioritario, enFila, ahora) {
  const h = Math.floor(ahora / HORA);
  let m = medidas[medidas.length - 1];
  if (!m || m.h !== h) {
    m = { h, n: 0, suma: 0, max: 0, lentos: 0, borrados: 0, maxBorrado: 0, fila: 0 };
    medidas.push(m);
    while (medidas.length > 24) medidas.shift();
  }
  m.n++; m.suma += ms; m.max = Math.max(m.max, ms);
  if (ms >= LENTO_MS) m.lentos++;
  if (prioritario) { m.borrados++; m.maxBorrado = Math.max(m.maxBorrado, ms); }
  m.fila = Math.max(m.fila, enFila);
}
// Lo de las últimas 24 horas, sumado.
function estadoCola(ahora = Date.now()) {
  const desde = Math.floor(ahora / HORA) - 23;
  const r = { ts: ahora, desde: Math.max(ARRANQUE, (desde) * HORA), topes: topesDelDia(ahora), n: 0, mediaMs: 0, maxMs: 0, lentos: 0, borrados: 0, maxBorradoMs: 0, filaMax: 0, horaPunta: null };
  let suma = 0, punta = -1;
  for (const m of medidas) {
    if (m.h < desde) continue;
    r.n += m.n; suma += m.suma; r.maxMs = Math.max(r.maxMs, m.max); r.lentos += m.lentos;
    r.borrados += m.borrados; r.maxBorradoMs = Math.max(r.maxBorradoMs, m.maxBorrado); r.filaMax = Math.max(r.filaMax, m.fila);
    if (m.n > punta) { punta = m.n; r.horaPunta = { ts: m.h * HORA, n: m.n }; }
  }
  r.mediaMs = r.n ? Math.round(suma / r.n) : 0;
  return r;
}

// La línea de `npm run estado`. `dato` es lo que vuelca el bot en
// data/colaSalida.json cada diez minutos.
const seg = (ms) => `${(ms / 1000).toLocaleString('es-ES', { maximumFractionDigits: 1 })} s`;
function lineaCola(dato, ahora = Date.now()) {
  if (!dato || !dato.ts) return { tipo: 'ok', texto: 'Cola de salida: sin medir todavía (el bot la apunta cada diez minutos)' };
  const min = Math.round((ahora - dato.ts) / 60000);
  const hace = min < 1 ? 'ahora mismo' : min < 120 ? `hace ${min} min` : `hace ${Math.round(min / 60)} h`;
  if (!dato.n) return { tipo: 'ok', texto: `Cola de salida: ningún envío en 24 h · ${hace}` };
  const punta = dato.horaPunta
    ? ` · hora punta: ${dato.horaPunta.n} envíos a las ${new Date(dato.horaPunta.ts).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'America/New_York' })} (NY)`
    : '';
  const horasMedidas = dato.desde ? (dato.ts - dato.desde) / HORA : 24;
  const ventana = horasMedidas >= 23 ? '24 h'
    : horasMedidas >= 1 ? `últimas ${Math.floor(horasMedidas)} h, desde el arranque` : 'menos de una hora, desde el arranque';
  const texto = `Cola de salida (${ventana}): ${dato.n.toLocaleString('es-ES')} envíos, espera media ${seg(dato.mediaMs)}, la peor ${seg(dato.maxMs)}`
    + (dato.lentos ? ` (${dato.lentos} de más de ${seg(LENTO_MS)})` : '')
    + (dato.borrados ? `; borrados de moderación: el peor ${seg(dato.maxBorradoMs)}` : '')
    + `${punta} · ${hace}`;
  if (dato.lentos / dato.n >= 0.05) {
    return {
      tipo: 'aviso', texto,
      arreglo: 'la fila se llena en las horas punta. Opciones: quitar respuestas que no hacen falta, o bajar el hueco de sendMessage en src/utils/ritmo.js sabiendo que sube el riesgo de revisión',
    };
  }
  return { tipo: 'ok', texto };
}

function crearCola({ hueco, azar = 0 }, ahora = Date.now, aleatorio = Math.random, medir = true) {
  let libre = 0;
  let esperando = 0;
  let temporizador = null;
  // Tres filas (0: borrados, 1: el resto, 2: ediciones), y en cada una un
  // turno por chat. Un Map recuerda el orden de inserción: sacar un chat y
  // volver a meterlo lo manda al final, y eso es el turno rotatorio.
  const filas = [new Map(), new Map(), new Map()];
  function siguiente() {
    for (const fila of filas) {
      for (const [chat, lista] of fila) {
        const item = lista.shift();
        fila.delete(chat);
        if (lista.length) fila.set(chat, lista);
        return item;
      }
    }
    return null;
  }
  function bombear() {
    if (temporizador) return;
    while (esperando) {
      const falta = libre - ahora();
      if (falta > 0) {
        temporizador = setTimeout(() => { temporizador = null; bombear(); }, falta);
        return;
      }
      const item = siguiente();
      esperando--;
      const t = ahora();
      libre = t + hueco + Math.floor(aleatorio() * azar);
      if (medir) apuntarEspera(t - item.desde, item.prioridad === 0, esperando + 1, t);
      item.salir();
    }
  }
  return function pedirTurno(chat, prioridad = 1) {
    return new Promise((salir) => {
      const fila = filas[prioridad === 0 || prioridad === 2 ? prioridad : 1];
      const clave = String(chat || '');
      if (!fila.has(clave)) fila.set(clave, []);
      fila.get(clave).push({ salir, desde: ahora(), prioridad });
      esperando++;
      bombear();
    });
  };
}

// LO DE FONDO SE MARCA CON ESTO, como último argumento de la llamada:
//   sock.getBusinessProfile(jid, FONDO)
// El ritmo lo quita antes de llamar a Baileys, que no lo ve nunca.
const FONDO = Object.freeze({ ritmoFondo: true });

// Y LO QUE NO PUEDE ESPERAR, CON ESTO (9 nov). El dueño: «cuando se le quita
// admin al 333 se le devuelve instantáneo; a mi número francés tarda un poco,
// y con Jean Claude tarda múltiples minutos. Todo debe ser instantáneo». La
// devolución del admin al tier dueño esperaba su hueco detrás de cualquier
// expulsión en curso. Con URGENTE sale ya. Sigue contando para el tope: lo que
// se salta es la cola, no el límite.
//   sock.groupParticipantsUpdate(grupo, [jid], 'promote', URGENTE)
const URGENTE = Object.freeze({ ritmoUrgente: true });

// Y LA ORDEN DEL DUEÑO, CON ESTO (17 nov). El dueño, tras un !purge de 47
// que el tope del rodaje dejó en nada: «es mejor que banee a todos al mismo
// tiempo e instantáneamente; de igual forma hay un número de repuesto». Lo que
// él manda echar (!purge, !p, !purgeall y el purge del !scan) sale entero y al
// momento: sin tope y sin cola. Lo que el bot hace por su cuenta sigue con su
// tope. Es una decisión del dueño sobre su número: no se usa en nada más.
//   sock.groupParticipantsUpdate(grupo, ids, 'remove', ORDEN)
const ORDEN = Object.freeze({ ritmoOrden: true });

// Y LO QUE EL BOT MIRA POR SU CUENTA, CON ESTAS DOS (22 dic): nadie ha escrito
// un comando. Gasta del cupo de siempre y además del suyo (`propia` en
// RITMOS), que es más bajo. PROPIA_FONDO va encima detrás de lo urgente y solo
// llega a su parte de cada tope, como FONDO. Un !scan es FONDO, no PROPIA: lo
// ha pedido alguien.
//   sock.profilePictureUrl(jid, 'image', PROPIA_FONDO)
const PROPIA = Object.freeze({ ritmoPropia: true });
const PROPIA_FONDO = Object.freeze({ ritmoPropia: true, ritmoFondo: true });
const MARCAS = new Set([FONDO, URGENTE, ORDEN, PROPIA, PROPIA_FONDO]);
// La marca de una consulta de foto o de perfil. null: la ha pedido alguien y
// no es de fondo.
const marcaDe = ({ fondo = false, propia = false } = {}) => (propia ? (fondo ? PROPIA_FONDO : PROPIA) : fondo ? FONDO : null);

// LOS CONTADORES DE LO SUYO VIVEN FUERA DEL SOCKET. Los demás se crean con
// cada socket, o sea que cada reconexión los ponía a cero: con tres cortes al
// día, un «50 al día» eran 200. Este es uno por método para todo el proceso, y
// lo gastado hoy sale de la medida en disco, así que tampoco lo borra un
// reinicio. La ventana de la hora sí empieza de nuevo al reiniciar.
const topesPropios = new Map();   // método -> { gastar, limites }
function topePropio(metodo, limites) {
  let t = topesPropios.get(metodo);
  if (!t) {
    t = { limites };
    t.gastar = crearTope(0, Date.now, { limites: () => t.limites(), diaDe: consumo.diaDe, previos: () => consumo.hoy(consumo.claveConsulta(metodo, true)) });
    topesPropios.set(metodo, t);
  }
  t.limites = limites;   // el del socket vivo
  return t.gastar;
}

// Cuántas veces se ha llegado a un tope, por hora y método: `npm run estado`
// lo enseña. Es lo que dice si el anti-empresa tarda porque se acaba el cupo.
let topesVistos = [];   // [{ h, metodos: { metodo: n } }]
function apuntarTope(metodo, ahora = Date.now()) {
  const h = Math.floor(ahora / HORA);
  let m = topesVistos[topesVistos.length - 1];
  if (!m || m.h !== h) {
    m = { h, metodos: {} };
    topesVistos.push(m);
    while (topesVistos.length > 24) topesVistos.shift();
  }
  m.metodos[metodo] = (m.metodos[metodo] || 0) + 1;
}
function topesDelDia(ahora = Date.now()) {
  const desde = Math.floor(ahora / HORA) - 23;
  const r = {};
  for (const m of topesVistos) {
    if (m.h < desde) continue;
    for (const [k, v] of Object.entries(m.metodos)) r[k] = (r[k] || 0) + v;
  }
  return r;
}

// Un tope alcanzado. `code` es 'TOPE_DIARIO' o 'TOPE_HORA'.
class TopeDiario extends Error {
  constructor(que, limite, motivo = 'dia') {
    super(motivo === 'hora'
      ? `tope por hora de ${que} alcanzado (${limite})`
      : `tope diario de ${que} alcanzado (${limite})`);
    this.code = motivo === 'hora' ? 'TOPE_HORA' : 'TOPE_DIARIO';
    this.limite = limite;
  }
}
const esTope = (e) => e?.code === 'TOPE_DIARIO' || e?.code === 'TOPE_HORA';

// Envuelve los métodos del socket. Se llama una vez por socket nuevo: cada
// reconexión trae un objeto distinto y sin envolver.
//
// `enRodaje` se pregunta en cada llamada (por defecto, utils/numeroBot.js):
// mientras dice que sí, mandan los topes de `rodaje` de cada método.
function ponerRitmo(sock, ritmos = RITMOS, { enRodaje = null } = {}) {
  if (!sock || sock.__conRitmo) return sock;
  const rodaje = enRodaje || (() => require('./numeroBot').enRodaje());
  for (const [metodo, cfg] of Object.entries(ritmos)) {
    const original = sock[metodo];
    if (typeof original !== 'function') continue;
    const turno = cfg.cola ? null : crearRitmo(cfg);
    const cola = cfg.cola ? crearCola(cfg, Date.now, Math.random, metodo === 'sendMessage') : null;
    const reserva = Math.min(0.9, Math.max(0, Number(cfg.reservaUrgente) || 0));
    const conTope = cfg.porDia || cfg.porHora || cfg.rodaje;
    const limitesDe = (c) => () => {
      if (c.rodaje && rodaje()) return { porHora: c.rodaje.porHora || 0, porDia: c.rodaje.porDia || 0 };
      return { porHora: c.porHora || 0, porDia: c.porDia || 0 };
    };
    const limites = limitesDe(cfg);
    const gastar = conTope ? crearTope(0, Date.now, { limites }) : null;
    const limitesPropios = cfg.propia ? limitesDe(cfg.propia) : null;
    const gastarPropio = cfg.propia ? topePropio(metodo, limitesPropios) : null;
    sock[metodo] = async function conRitmo(...args) {
      const marca = args.length > 0 && MARCAS.has(args[args.length - 1]) ? args[args.length - 1] : null;
      if (marca) args = args.slice(0, -1);
      if (marca === ORDEN) return original.apply(this, args);
      const urgente = marca === URGENTE;
      const fondo = marca === FONDO || marca === PROPIA_FONDO;
      const propia = marca === PROPIA || marca === PROPIA_FONDO;
      const n = cfg.porPersona && Array.isArray(args[1]) ? Math.max(1, args[1].length) : 1;
      const parte = fondo ? 1 - reserva : 1;
      const parar = (tope, lims) => {
        apuntarTope(propia ? `${metodo}·propia` : metodo);
        const lim = lims();
        throw new TopeDiario(metodo, tope.motivo === 'hora' ? lim.porHora : lim.porDia, tope.motivo);
      };
      // El suyo se mira antes de gastar el de todos, y se gasta después: lo
      // que para uno de los dos no le quita sitio en el otro.
      if (propia && gastarPropio && !gastarPropio.cabe(n, parte)) parar(gastarPropio, limitesPropios);
      if (gastar && !gastar(n, parte)) parar(gastar, limites);
      if (propia && gastarPropio) gastarPropio(n, parte);
      if (cola) {
        const prioridad = metodo === 'sendMessage'
          ? (args[1] && args[1].delete ? 0 : args[1] && args[1].edit ? 2 : 1)
          : (fondo ? 2 : urgente ? 0 : 1);
        await cola(args[0], prioridad);
      } else await esperar(turno(urgente));
      consumo.salida(metodo, args, propia);
      return original.apply(this, args);
    };
  }
  Object.defineProperty(sock, '__conRitmo', { value: true });
  return sock;
}

module.exports = { ponerRitmo, crearRitmo, crearCola, crearTope, estadoCola, lineaCola, RITMOS, TopeDiario, esTope, FONDO, URGENTE, ORDEN, PROPIA, PROPIA_FONDO, marcaDe, topesDelDia, apuntarTope, esperar,
  _olvidarMedidas: () => { medidas = []; topesVistos = []; topesPropios.clear(); } };
