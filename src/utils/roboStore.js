// Estado persistente de las dinámicas del robo: el bote del grupo, los objetos
// que ha comprado cada uno y el registro de golpes para el ranking.
//
// Va aparte de auraStore a propósito. El aura es dinero y se mueve en
// operaciones serializadas; esto es utillaje del juego y puede escribirse con
// el patrón normal de guardado diferido. Mezclarlos obligaría a pasar cada
// compra por la cola de escrituras del aura sin ninguna necesidad.
//
// Forma del fichero:
//   { [grupo]: {
//       bote: <numero>,
//       objetos: { [personaCanonica]: { escudo: <ts fin>, ganzua: <usos>, cebo: <ts fin> } },
//       golpes:  [ { quien, cuanto, premio, victima?, ts } ]  // solo los de la última semana
//   },
//   __pausa: <ts>        // solo con el aura en pausa: la hora en que se paró el reloj
//   __reanudada: <ts>    // el `__pausa` de la última pausa que se quitó
//   }

const path = require('path');
const { canonicalJid, sameUser } = require('./wa');
const { juntarPersona, esObjeto } = require('./persona');
const { readJsonOrEnoent, createDebouncedSaver } = require('./helpers');
const { OBJETOS } = require('./economia');
const logger = require('./logger');

// Los objetos que se CUENTAN, sacados del catalogo: los que tienen usos. El
// resto son ventanas de tiempo y se guardan como una caducidad.
//
// Iba escrito a mano —['ganzua','amuleto','seguro']— y era correcto el dia que
// se escribio. Es una copia de un dato que ya vive en economia.js, asi que el
// dia que la tienda venda un cuarto objeto con usos, esa lista se queda corta
// sin avisar: al juntar el inventario LID con el del telefono, en vez de sumar
// los usos se quedaria el mayor. Comprar dos y quedarse con uno.
const CON_USOS = new Set(Object.entries(OBJETOS)
  .filter(([, o]) => typeof o.usos === 'number')
  .map(([nombre]) => nombre));

const ROBO_FILE = path.join(__dirname, '../../data/robo.json');

// Ventana del ranking. Una semana es lo que hace que el título se pueda perder:
// con un ranking histórico el primero lo sería para siempre y el resto dejaría
// de intentarlo a los dos días.
const VENTANA_RANKING_MS = 7 * 86400000;

// Tope de golpes guardados por grupo. Se podan por antigüedad, pero un grupo
// muy activo podría meter miles en una semana y esto es un fichero, no una
// base de datos.
const MAX_GOLPES = 400;

let store = null;
let loadPromise = null;
const saver = createDebouncedSaver(
  () => store,
  ROBO_FILE,
  3000,
  (e) => logger.error(`roboStore: fallo al guardar: ${e.message}`),
);

async function load() {
  if (store) return;
  if (!loadPromise) {
    // UN FALLO DE LECTURA NO PUEDE ACABAR EN UN FICHERO VACIO.
    //
    // Esto ponia `store = {}` y seguia. Un JSON corrupto, un EMFILE o un EACCES
    // dejaban el almacen en blanco, y como loadPromise no se anulaba tampoco se
    // reintentaba: el siguiente !robo, el siguiente scheduleSave o el volcado
    // del apagado escribian ese vacio ENCIMA del fichero bueno. Bote, caja,
    // escudos, indultos y el ranking de la semana, fuera, sin un solo error a
    // la vista porque el bot seguia contestando.
    //
    // auraStore, casinoStore, rachaStore y messageCounter ya hacian lo
    // contrario —lanzar y no tocar el archivo— y state.js acaba de sumarse.
    // Este era el que quedaba, y es el que mueve dinero.
    loadPromise = readJsonOrEnoent(ROBO_FILE, {})
      .then((d) => { store = d && typeof d === 'object' ? d : {}; })
      .catch((e) => {
        loadPromise = null;   // se puede reintentar; NUNCA vaciar y sobrescribir
        logger.error(`roboStore: no pude leer data/robo.json (${e.message}); no se toca el archivo`);
        throw e;
      });
  }
  await loadPromise;
}

function scheduleSave() { saver.schedule(); }

async function flushRobo() {
  await saver.flush();
}

// ─── LA PAUSA DEL AURA: EL RELOJ DEL JUEGO SE PARA ───────────────────────────
//
// Lo pidio el dueño (22 dic): «congela lo que caduca y no se puede usar en la
// pausa… Al reanudar, cada uno conserva el tiempo que le quedaba». Los golpes
// (los buscados y las recompensas) se podan a los siete dias, y un escudo se
// compra por horas: con el juego parado una semana, se perdia todo sin que
// nadie pudiera usarlo.
//
// NO SE TOCA NI UN DATO AL PAUSAR. Se apunta la hora (`__pausa`) y lo congelado
// se mide contra ELLA en vez de contra el reloj: a efectos del juego no pasa el
// tiempo. Al reanudar se suma lo que ha durado la pausa a cada fecha congelada,
// en la MISMA escritura que quita la marca: o se hace entero o no se hace, y no
// hay forma de sumarlo dos veces.
//
// LA MARCA VIVE AQUI, junto a lo que congela, y no solo en state.json. Si ese
// fichero se perdiera a media semana, sin esta marca la siguiente lectura
// podaria los golpes. Ver utils/pausaAura.js, que es quien pone las dos.
//
// Que se congela y que no:
//   · golpes, seguridad de la tienda (atracos), escudo, cebo, socio y el limite
//     de los objetos de ventaja: CONGELADOS. En la pausa no sirven para nada (el
//     socio es un descuento, y en la pausa los comandos no tienen precio);
//   · pase, indulto y el veto de la tienda: SIGUEN CORRIENDO. Los dos primeros
//     son permisos que se usan igual, y la tienda los sigue vendiendo.
//   · ganzua, amuleto y seguro van por usos: no caducan, no hay nada que parar.
const MARCA_PAUSA = '__pausa';
const MARCA_HECHA = '__reanudada';
const CON_RELOJ_DEL_JUEGO = new Set(['escudo', 'cebo', 'socio', 'ultimaVentaja']);

const pausadoDesde = () => (store && Number.isFinite(store[MARCA_PAUSA]) ? store[MARCA_PAUSA] : null);

// La hora del juego: la de la pausa mientras dura, la de verdad si no. Todo lo
// congelado se lee Y SE ESCRIBE con esta. Sin await a proposito: quien pregunta
// ya ha leido el almacen.
const ahoraJuego = () => pausadoDesde() ?? Date.now();
// Y la que le toca a cada campo del cajon de una persona.
const ahoraDe = (campo) => (CON_RELOJ_DEL_JUEGO.has(campo) ? ahoraJuego() : Date.now());

async function marcasDePausa() {
  await load();
  return { desde: pausadoDesde(), reanudada: store[MARCA_HECHA] ?? null };
}

// Las dos escriben con flush({ estricto: true }): el normal se traga el error de
// disco y reintenta luego, y aqui hay que SABER si se ha escrito, para decir «en
// pausa» o deshacerlo.
async function congelar(desde) {
  await load();
  if (pausadoDesde() !== null) return pausadoDesde();
  store[MARCA_PAUSA] = desde;
  scheduleSave();
  try {
    await saver.flush({ estricto: true });
  } catch (e) {
    delete store[MARCA_PAUSA];
    throw e;
  }
  return desde;
}

// Suma `d` a cada fecha congelada. Con un `d` negativo la deshace.
function moverFechas(d) {
  for (const g of Object.keys(store)) {
    const x = store[g];
    if (!esObjeto(x)) continue;
    for (const gp of Array.isArray(x.golpes) ? x.golpes : []) {
      if (gp && Number.isFinite(gp.ts)) gp.ts += d;
    }
    if (Array.isArray(x.atracos)) x.atracos = x.atracos.map((ts) => (Number.isFinite(ts) ? ts + d : ts));
    for (const o of Object.values(esObjeto(x.objetos) ? x.objetos : {})) {
      if (!esObjeto(o)) continue;
      for (const campo of CON_RELOJ_DEL_JUEGO) if (Number.isFinite(o[campo])) o[campo] += d;
    }
  }
}

async function descongelar(hasta) {
  await load();
  const desde = pausadoDesde();
  if (desde === null) return 0;
  const pasado = Math.max(0, hasta - desde);
  const antes = store[MARCA_HECHA];
  moverFechas(pasado);
  delete store[MARCA_PAUSA];
  store[MARCA_HECHA] = desde;
  scheduleSave();
  try {
    await saver.flush({ estricto: true });
  } catch (e) {
    moverFechas(-pasado);
    store[MARCA_PAUSA] = desde;
    if (antes === undefined) delete store[MARCA_HECHA]; else store[MARCA_HECHA] = antes;
    throw e;
  }
  return pasado;
}

// Lo que hay parado, en recuentos y sin nombres: para la respuesta al dueño y
// para `npm run estado`, que lee el fichero por su cuenta y se lo pasa a
// `contarParado`: ese proceso no carga el almacen del bot en marcha.
async function recuentoCongelado() {
  await load();
  return contarParado(store, ahoraJuego());
}

function contarParado(todo, t) {
  const r = { golpes: 0, recompensas: 0, escudos: 0, cebos: 0, socios: 0 };
  for (const x of Object.values(esObjeto(todo) ? todo : {})) {
    if (!esObjeto(x)) continue;
    for (const gp of Array.isArray(x.golpes) ? x.golpes : []) {
      if (!gp || !(gp.ts > t - VENTANA_RANKING_MS)) continue;
      r.golpes++;
      if (gp.premio > 0) r.recompensas++;
    }
    for (const o of Object.values(esObjeto(x.objetos) ? x.objetos : {})) {
      if (o?.escudo > t) r.escudos++;
      if (o?.cebo > t) r.cebos++;
      if (o?.socio > t) r.socios++;
    }
  }
  return r;
}

// Junta inventario LID/teléfono. Sin esto, el escudo comprado bajo @lid
// desaparece al resolverse el teléfono y se puede volver a pagar.
//
// Encontrar las dos formas es cosa de utils/persona.js; lo de aqui es como se
// juntan dos inventarios: los usos (ganzúa, amuleto, seguro) se suman, y las
// caducidades y marcas de tiempo se quedan con la más lejana, que es la que
// todavía protege.
function combinarObjetos(partes) {
  const merged = {};
  for (const o of partes) {
    for (const [campo, valor] of Object.entries(o)) {
      if (valor == null) continue;
      if (typeof valor !== 'number') { merged[campo] = valor; continue; }
      if (CON_USOS.has(campo)) {
        merged[campo] = (merged[campo] || 0) + valor;
      } else {
        merged[campo] = Math.max(merged[campo] || 0, valor);
      }
    }
  }
  return merged;
}

function foldObjetos(objetos, persona) {
  const { clave, cambio } = juntarPersona(objetos, persona, combinarObjetos, { valido: esObjeto });
  if (cambio) scheduleSave();
  return clave;
}

function grupo(g) {
  if (!store[g]) store[g] = { bote: 0, objetos: {}, golpes: [] };
  const x = store[g];
  if (typeof x.bote !== 'number') x.bote = 0;
  if (!x.objetos) x.objetos = {};
  if (!Array.isArray(x.golpes)) x.golpes = [];
  // La tienda. Se añade sobre la marcha para que los ficheros que ya existen
  // sigan valiendo: un grupo con partida empezada no pierde nada.
  if (typeof x.caja !== 'number') x.caja = 0;
  if (!Array.isArray(x.atracos)) x.atracos = [];   // ts de cada intento
  return x;
}

// ─── La caja de la tienda ────────────────────────────────────────────────────
//
// Se llena con una parte de cada objeto que compra el grupo. El resto de la
// compra se sigue destruyendo, asi que la tienda no deja de ser sumidero: lo
// unico que cambia es que ahora devuelve parte de lo que traga, y solo a quien
// se atreva a entrar a por ello.

async function verCaja(g) {
  await load();
  return grupo(g).caja;
}

async function aportarACaja(g, cuanto) {
  if (!(cuanto > 0)) return 0;
  await load();
  const x = grupo(g);
  x.caja += Math.round(cuanto);
  scheduleSave();
  return x.caja;
}

// Saca una fraccion de la caja y devuelve lo que se ha llevado. No la vacia
// entera nunca: la tienda cierra a tiempo y salva parte.
async function sacarDeCaja(g, fraccion) {
  await load();
  const x = grupo(g);
  const sale = Math.max(0, Math.min(x.caja, Math.round(x.caja * fraccion)));
  x.caja -= sale;
  scheduleSave();
  return sale;
}

// ─── La seguridad ────────────────────────────────────────────────────────────
//
// Cada intento la sube y el tiempo la baja. Es lo que convierte la caja en un
// recurso que se agota y se regenera, en vez de en una tragaperras con una
// probabilidad fija: hay que decidir cuando entrar y cuanto esperar.
//
// Se calcula al vuelo desde los timestamps en vez de guardar un numero que
// habria que ir bajando con un temporizador. Cada intento aporta lo suyo y ese
// aporte se desvanece en linea recta hasta enfriarse del todo.
async function seguridadTienda(g, { subePorIntento, maximo, enfriaMs }) {
  await load();
  const x = grupo(g);
  const ahora = ahoraJuego();
  // De paso se podan los ya enfriados: si no, la lista crece sin parar.
  x.atracos = x.atracos.filter((ts) => ahora - ts < enfriaMs);
  const suma = x.atracos.reduce((acc, ts) => acc + subePorIntento * (1 - (ahora - ts) / enfriaMs), 0);
  return Math.min(maximo, suma);
}

async function anotarAtraco(g) {
  await load();
  const x = grupo(g);
  x.atracos.push(ahoraJuego());
  scheduleSave();
}

// ─── El limite de los objetos de ventaja ─────────────────────────────────────
//
// Uno cada 12 h y compartido entre los tres. Vive en el mismo cajon que el resto
// del estado con caducidad de cada persona. Es lo que sostiene que esos objetos
// puedan ser positivos sin convertirse en una imprenta: ver VENTAJA en
// economia.js.
async function ultimaVentaja(_g, quien) {
  await load();
  return deTodosLosGrupos(quien).ultimaVentaja || 0;
}

async function anotarVentaja(g, quien) {
  await load();
  const x = grupo(g);
  const k = foldObjetos(x.objetos, quien);
  if (!x.objetos[k]) x.objetos[k] = {};
  x.objetos[k].ultimaVentaja = ahoraJuego();
  scheduleSave();
}

// ─── El veto ─────────────────────────────────────────────────────────────────
//
// Quien la lia en la tienda no puede comprar en ella un rato. Vive en el mismo
// cajon de objetos que el escudo y el cebo, porque es lo mismo: un estado con
// fecha de caducidad colgando de una persona.
async function vetarDeTienda(g, quien, hasta) {
  await load();
  const x = grupo(g);
  const k = foldObjetos(x.objetos, quien);
  if (!x.objetos[k]) x.objetos[k] = {};
  x.objetos[k].vetoTienda = hasta;
  scheduleSave();
}

async function vetoTienda(g, quien) {
  await load();
  const x = grupo(g);
  const k = foldObjetos(x.objetos, quien);
  const v = x.objetos[k]?.vetoTienda || 0;
  return v > Date.now() ? v : 0;
}

// ─── El bote ─────────────────────────────────────────────────────────────────
//
// Se alimenta de los robos que salen mal: parte de lo que pierde el ladrón no
// se evapora, va al bote. Eso convierte cada fracaso ajeno en algo que el grupo
// entero mira, y es lo que hace que la gente siga escribiendo cifras.

async function verBote(g) {
  await load();
  return grupo(g).bote;
}

async function aportarAlBote(g, cuanto) {
  if (!(cuanto > 0)) return 0;
  await load();
  const x = grupo(g);
  x.bote += Math.round(cuanto);
  scheduleSave();
  return x.bote;
}

// Saca del bote hasta `cuanto` (lo que haya, si hay menos). Para deshacer un
// impuesto que entro por un cobro que luego se devolvio.
async function retirarDelBote(g, cuanto) {
  if (!(cuanto > 0)) return 0;
  await load();
  const x = grupo(g);
  const sale = Math.min(x.bote, Math.round(cuanto));
  x.bote -= sale;
  if (sale) scheduleSave();
  return sale;
}

async function vaciarBote(g) {
  await load();
  const x = grupo(g);
  const habia = x.bote;
  x.bote = 0;
  scheduleSave();
  return habia;
}

// ─── Objetos ─────────────────────────────────────────────────────────────────
//
// Escudo y cebo caducan por tiempo; la ganzúa se gasta por usos. Los tres se
// guardan por persona canónica, así que comprar desde el @lid y usarlo desde el
// teléfono es la misma cuenta.

// LO QUE PROTEGE O FRENA EL MONEDERO VALE EN TODOS LOS GRUPOS.
//
// El aura es una sola (auraStore, CLAVE_TODOS), y con estos tres por grupo no
// cuadraba: un escudo comprado en un grupo dejaba robar el mismo saldo desde
// otro, el cebo solo engañaba en el grupo donde se compro, y el limite de un
// objeto de ventaja cada 12 h se multiplicaba por el numero de grupos — que es
// justo el freno que deja que esos objetos sean positivos (VENTAJA).
//
// Se siguen escribiendo en el grupo donde se compran y se leen del que mas
// lejos llegue: no hay nada que migrar. El resto del cajon sigue siendo del
// grupo, y a proposito: el pase y el indulto son moderacion de ese grupo, el
// veto es de esa tienda, y los usos se gastan en la mesa donde se compraron.
const DE_LA_PERSONA = ['escudo', 'cebo', 'ultimaVentaja'];

function deTodosLosGrupos(persona) {
  const fuera = {};
  for (const g of Object.keys(store)) {
    const x = store[g];
    if (!esObjeto(x) || !esObjeto(x.objetos)) continue;
    const o = x.objetos[foldObjetos(x.objetos, persona)];
    if (!o) continue;
    for (const c of DE_LA_PERSONA) {
      if (typeof o[c] === 'number' && o[c] > (fuera[c] || 0)) fuera[c] = o[c];
    }
  }
  return fuera;
}

// Una COPIA, con lo de la persona ya mirado en todos los grupos. Para escribir
// estan darObjeto y compañia.
async function objetosDe(g, persona) {
  await load();
  const x = grupo(g);
  const k = foldObjetos(x.objetos, persona);
  return { ...(x.objetos[k] || {}), ...deTodosLosGrupos(persona) };
}

async function darObjeto(g, persona, objeto, valor) {
  await load();
  const x = grupo(g);
  const k = foldObjetos(x.objetos, persona);
  if (!x.objetos[k]) x.objetos[k] = {};
  x.objetos[k][objeto] = valor;
  scheduleSave();
}

async function gastarGanzua(g, persona) {
  await load();
  const x = grupo(g);
  const k = foldObjetos(x.objetos, persona);
  const o = x.objetos[k];
  if (!o || !(o.ganzua > 0)) return false;
  o.ganzua -= 1;
  if (o.ganzua <= 0) delete o.ganzua;
  scheduleSave();
  return true;
}

// ¿Tiene escudo AHORA? De paso limpia el que ya caducó, para que el fichero no
// acumule marcas de hace semanas.
async function tieneEscudo(g, persona) {
  const o = await objetosDe(g, persona);
  if (!o.escudo) return false;
  if (o.escudo > ahoraJuego()) return true;
  olvidarCaducado(persona, 'escudo');
  return false;
}

// Lo caducado, fuera de todos los grupos donde este: el escudo se lee de todos
// (DE_LA_PERSONA), asi que limpiarlo solo en uno dejaba los demas engordando.
function olvidarCaducado(persona, campo) {
  const ahora = ahoraDe(campo);
  for (const g of Object.keys(store)) {
    const x = store[g];
    if (!esObjeto(x) || !esObjeto(x.objetos)) continue;
    const o = x.objetos[foldObjetos(x.objetos, persona)];
    if (o && typeof o[campo] === 'number' && o[campo] <= ahora) {
      delete o[campo];
      scheduleSave();
    }
  }
}

// ¿Tiene el pase de redes activo? Mismo criterio que el escudo: se mira la
// caducidad y se limpia lo vencido para que el fichero no engorde.
async function tienePase(g, persona) {
  const o = await objetosDe(g, persona);
  if (!o.pase) return false;
  if (o.pase > Date.now()) return true;
  await darObjeto(g, persona, 'pase', undefined);
  return false;
}

// ¿Tiene indulto? Solo frena sanciones AUTOMATICAS del bot.
async function tieneIndulto(g, persona) {
  const o = await objetosDe(g, persona);
  if (!o.indulto) return false;
  if (o.indulto > Date.now()) return true;
  await darObjeto(g, persona, 'indulto', undefined);
  return false;
}

// Se gasta al usarlo: para UN ban automatico y desaparece, aunque le quedaran
// horas. Si no se consumiera, 1.500 de aura comprarian dos dias de barra libre
// para spamear enlaces, y eso no es un seguro: es apagar la moderacion.
async function gastarIndulto(g, persona) {
  if (!(await tieneIndulto(g, persona))) return false;
  await darObjeto(g, persona, 'indulto', undefined);
  return true;
}

// ¿Tiene el descuento de socio activo?
async function tieneSocio(g, persona) {
  const o = await objetosDe(g, persona);
  if (!o.socio) return false;
  if (o.socio > ahoraJuego()) return true;
  await darObjeto(g, persona, 'socio', undefined);
  return false;
}

// Objetos de un solo uso que se consumen al resolver una apuesta. Devuelve true
// si lo tenia (y lo gasta). Sirve para amuleto y seguro: los dos son de un uso.
async function gastarUso(g, persona, objeto) {
  await load();
  const x = grupo(g);
  const k = foldObjetos(x.objetos, persona);
  const o = x.objetos[k];
  if (!o || !(o[objeto] > 0)) return false;
  o[objeto] -= 1;
  if (o[objeto] <= 0) delete o[objeto];
  scheduleSave();
  return true;
}

async function tieneUso(g, persona, objeto) {
  const o = await objetosDe(g, persona);
  return Boolean(o[objeto] > 0);
}

async function tieneCebo(g, persona) {
  const o = await objetosDe(g, persona);
  return Boolean(o.cebo && o.cebo > ahoraJuego());
}

// ─── El reset del aura ───────────────────────────────────────────────────────
//
// EL RESET DEL AURA VACIA TAMBIEN TODO ESTO, en todos los grupos (ver
// utils/reinicioEconomia.js). El bote y la caja de la tienda son aura; los
// objetos —escudo, ganzua, cebo, amuleto, seguro, socio, pase, indulto— se
// pagaron con aura, y con ellos se van el veto y el limite de ventaja; y los
// golpes son el ranking de los buscados, las recompensas por cada cabeza y el
// «quien me robo» de una economia que ya no existe. La seguridad de la tienda
// sale de los atracos recientes, asi que tambien vuelve a cero.
async function vaciarTodo() {
  await load();
  for (const g of Object.keys(store)) {
    const x = store[g];
    if (!esObjeto(x)) continue;
    x.bote = 0;
    x.caja = 0;
    x.objetos = {};
    x.golpes = [];
    x.atracos = [];
  }
  scheduleSave();
  await flushRobo();
}

// ─── Golpes y ranking ────────────────────────────────────────────────────────

// `victima` solo va en los golpes a una persona (robo y contrarobo). El bote y
// la caja de la tienda no son de nadie y no salen en ningun historial.
async function anotarGolpe(g, quien, cuanto, premio = 0, victima = null) {
  await load();
  const x = grupo(g);
  const gp = { quien: canonicalJid(quien), cuanto: Math.round(cuanto), premio: Math.round(premio), ts: ahoraJuego() };
  if (victima) gp.victima = canonicalJid(victima);
  x.golpes.push(gp);
  podar(x);
  scheduleSave();
}

// Poda lo que ya salio de la semana y pone cada golpe a nombre de la forma
// canonica de quien lo dio.
//
// LO SEGUNDO ES LO QUE SOSTIENE LA RECOMPENSA. Un golpe se apunta con la forma
// que tenia el ladron EN ESE MOMENTO: si robo con su @lid y luego el bot
// aprendio su telefono, esos golpes se quedaban a nombre de alguien que ya no
// existe. Medido: 120 de recompensa por su cabeza se quedaban en 0 al mirarla,
// el ladron salia DOS veces en *!buscados* y al cazarlo se cobraba solo la
// mitad nueva. Se renombran aqui porque por aqui pasa toda lectura.
function podar(x) {
  const corte = ahoraJuego() - VENTANA_RANKING_MS;
  x.golpes = x.golpes.filter(gp => gp && gp.ts > corte);
  if (x.golpes.length > MAX_GOLPES) x.golpes = x.golpes.slice(-MAX_GOLPES);
  let renombrados = false;
  for (const gp of x.golpes) {
    for (const campo of ['quien', 'victima']) {
      if (!gp[campo] || !String(gp[campo]).endsWith('@lid')) continue;
      const c = canonicalJid(gp[campo]);
      if (c !== gp[campo]) { gp[campo] = c; renombrados = true; }
    }
  }
  if (renombrados) scheduleSave();
}

// Ranking de la semana: quién ha robado más aura, no quién ha robado más veces.
// Contar intentos premiaría al que hace veinte robos de cinco; contar botín
// premia al que se arriesga, que es lo que interesa que pase.
async function rankingLadrones(g) {
  await load();
  const x = grupo(g);
  podar(x);
  const por = new Map();
  for (const gp of x.golpes) {
    const p = por.get(gp.quien) || { jid: gp.quien, total: 0, golpes: 0, premio: 0 };
    p.total += gp.cuanto;
    p.golpes++;
    p.premio += gp.premio || 0;
    por.set(gp.quien, p);
  }
  return [...por.values()].sort((a, b) => b.total - a.total);
}

// ─── La recompensa por cada cabeza ───────────────────────────────────────────
//
// Se guarda dentro del propio golpe (`premio`) en vez de en un contador aparte,
// y eso resuelve la caducidad gratis: los golpes ya se podan a los siete dias,
// asi que la recompensa de una racha vieja se va con ella sin ningun codigo
// extra. Quien robo mucho hace un mes no sigue valiendo una fortuna hoy.
async function recompensaDe(g, quien) {
  await load();
  const x = grupo(g);
  podar(x);
  return x.golpes.reduce((acc, gp) => acc + (sameUser(gp.quien, quien) ? (gp.premio || 0) : 0), 0);
}

// Se cobra la cabeza: devuelve lo que habia y lo deja a cero.
async function cobrarRecompensa(g, quien) {
  await load();
  const x = grupo(g);
  podar(x);
  let total = 0;
  for (const gp of x.golpes) {
    if (gp.premio && sameUser(gp.quien, quien)) { total += gp.premio; gp.premio = 0; }
  }
  if (total) scheduleSave();
  return total;
}

// LOS QUE TE HAN ROBADO A TI esta semana, del mas reciente al mas viejo. Lo
// pidio el dueño: ver quien te robo y cuanto.
async function robosContra(g, persona) {
  await load();
  const x = grupo(g);
  podar(x);
  return x.golpes
    .filter(gp => gp.victima && sameUser(gp.victima, persona))
    .map(gp => ({ quien: gp.quien, cuanto: gp.cuanto, ts: gp.ts }))
    .reverse();
}

// El número uno de la semana. Devuelve null si no hay ninguno todavía: sin esto
// el "más buscado" saldría siendo cualquiera con un robo de cinco de aura.
async function masBuscado(g) {
  const r = await rankingLadrones(g);
  return r.length && r[0].total > 0 ? r[0] : null;
}

module.exports = {
  vaciarTodo,
  tieneSocio, gastarUso, tieneUso,
  tienePase, tieneIndulto, gastarIndulto,
  verBote, aportarAlBote, retirarDelBote, vaciarBote,
  verCaja, aportarACaja, sacarDeCaja, seguridadTienda, anotarAtraco, vetarDeTienda, vetoTienda,
  ultimaVentaja, anotarVentaja,
  objetosDe, darObjeto, gastarGanzua, tieneEscudo, tieneCebo,
  anotarGolpe, rankingLadrones, robosContra, masBuscado, recompensaDe, cobrarRecompensa,
  flushRobo,
  ahoraJuego, ahoraDe, congelar, descongelar, marcasDePausa, recuentoCongelado, contarParado,
  VENTANA_RANKING_MS,
};
