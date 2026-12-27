// Comandos de acción: *!hug*, *!kiss*, *!punch* y compañía.
//
// Traen un gif de anime de nekos.best, lo convierten a MP4 —WhatsApp NO
// reproduce bytes de GIF, hace falta un vídeo con gifPlayback, lo mismo que ya
// aprendió !toimg— y lo mandan con una frase y las dos menciones.
//
// POR QUÉ CUESTAN AURA (PRECIOS.accion en economia.js). No es por lo que gastan: bajar un gif y convertirlo es de
// lo más barato que hace el bot, muy por debajo de un sticker. Es por lo que
// invitan a hacer: son sociales, van dirigidos a alguien y piden repetirse
// contra medio grupo. El precio es el único freno que no depende de que nadie
// vigile, y con 150 de arranque son tres usos.
//
// SI LA WEB FALLA, SE DEVUELVE EL AURA. Es un recurso de fuera y se cae — al
// escribir esto, la otra fuente conocida llevaba horas dando 502. Cobrar por un
// comando que no ha traído nada es exactamente lo que el resto del bot ya
// aprendió a no hacer.
const { spawnSuave } = require('../utils/hijos');
const axios = require('axios');
// Arma el freno de salidas (ver src/utils/redSegura.js): sin esto, una URL
// que devuelva una API de fuera puede apuntar al metadata del VPS.
const { urlSegura, DestinoProhibido } = require('../utils/redSegura');
const fs = require('fs-extra');
const path = require('path');
const { getSender, getTarget, sameUser, isOwner, isMainOwner, canonicalJid, indexGroupMeta, resolverLid } = require('../utils/wa');
const { cobrar, devolver, textoSinSaldo, notaSinCobro } = require('../utils/auraCobro');
const { pausaDeAura } = require('../utils/state');
const { pickFresh, tempFile, cleanTemp, ffmpegSemaphore } = require('../utils/helpers');
const { ffmpegPath } = require('../utils/ffmpeg');
const { spawn } = require('child_process');
const RX = require('../data/accionPhrases');
const logger = require('../utils/logger');
const miniatura = require('../utils/miniatura');

// Comando -> categoría de nekos.best y pool de frases.
//
// *!spank* ESTUVO FUERA por esto: «ninguna fuente decente lo tiene en su
// catálogo sin ropa de por medio». Seguía siendo verdad de las webs SFW —lo
// comprobé otra vez contra las dos, y ni nekos.best (63 categorías) ni
// kawaii.red (76) tienen `spank`— pero dejó de serlo el día que se configuró
// ACCION_NSFW_API: ahí sí vive, igual que `fuck`, `anal` y `cum`. Entra con el
// mismo trato que esas tres y con la misma condición: `npm run acciones` es
// quien dice si la categoría existe de verdad en la fuente puesta.
// `cat` es la categoria de la web; `cmds` son los nombres que se escriben. Son
// dos cosas distintas y aqui hay dos casos donde no coinciden:
//
//   · KICK no puede llamarse *!kick*: ese comando YA existe y EXPULSA del
//     grupo. Un gif de anime robandole el nombre al comando que echa gente es
//     la peor confusion posible. Se llama *!stomp*, que es una patada y no
//     suena a echar a nadie.
//   · BITE no puede llamarse *!bite*: esta a UNA letra de *!bote*, que es la
//     caja comun y se usa a diario. Quien escriba mal el bote se comeria un
//     mordisco de aura. Se llama *!chomp*.
//
// LOS NOMBRES EN CASTELLANO SALEN EN EL MENU, entre parentesis detras del
// ingles. Antes solo estaban en *!help todo* y eso obligaba a pedir la lista
// larga para descubrir que *!abrazo* existia.
//
// Y SE ELIGEN POR QUE SE ENTIENDAN EN TODAS PARTES, no por sonar bien aqui.
// Cayeron los que solo se entienden en España o que significan otra cosa al
// cruzar el charco: *zurra* y *mazazo* por *martillazo* (que ademas es lo que
// hace el gif), *torta* por *cachetada* —torta en media America es un pastel—,
// *mimo* por *acurrucar*, y *porculo* fuera, que *!culo* ya vale.
//
// Y EL MENU LOS ESCRIBE BIEN, con su eñe y su tilde: `es` es la forma que se
// LEE, y `cmds` las que se ESCRIBEN. Son dos cosas distintas y hacian falta las
// dos.
//
// El dispatcher normaliza antes de comparar —quita tildes y eñes— asi que un
// `case` con eñe no se alcanza nunca y el alias tiene que guardarse como
// *punetazo*. Eso funciona: quien escribe "puñetazo" llega igual. Lo que no
// valia era ENSEÑARLO asi en el menu, que es donde se lee. Con `es` aparte, el
// menu dice *puñetazo* y el dispatcher sigue casando *punetazo*.
//
// (Y conste que *!punetazo* nunca estuvo roto. Lo dije y era falso: el alias
// respondia perfectamente, lo que fallaba era como se veia.)
//
// Lo comprueba `npm run check`: ningun nombre de accion puede pisar un comando
// existente ni quedarse a una letra de otro.
const ACCIONES = {
  hug:    { cat: 'hug',    es: 'abrazo',     pool: RX.HUG,    cmds: ['hug', 'abrazo', 'abrazar'] },
  kiss:   { cat: 'kiss',   es: 'beso',       pool: RX.KISS,   cmds: ['kiss', 'beso', 'besar'] },
  cuddle: { cat: 'cuddle', es: 'acurrucar',  pool: RX.CUDDLE, cmds: ['cuddle', 'acurrucar', 'arrimar'] },
  pat:    { cat: 'pat',    es: 'caricia',    pool: RX.PAT,    cmds: ['pat', 'caricia', 'acariciar'] },
  punch:  { cat: 'punch',  es: 'puñetazo',   pool: RX.PUNCH,  cmds: ['punch', 'punetazo', 'golpe'] },
  slap:   { cat: 'slap',   es: 'cachetada',  pool: RX.SLAP,   cmds: ['slap', 'cachetada', 'bofetada'] },
  bite:   { cat: 'bite',   es: 'mordisco',   pool: RX.BITE,   cmds: ['chomp', 'mordisco', 'morder'] },
  kick:   { cat: 'kick',   es: 'patada',     pool: RX.KICK,   cmds: ['stomp', 'patada', 'patear'] },
  bonk:   { cat: 'bonk',   es: 'martillazo', pool: RX.BONK,   cmds: ['bonk', 'martillazo', 'coscorron'] },
  // ─── SE QUITARON DOS, Y POR REDUNDANTES ───────────────────────────────────
  //
  // *!poke* era un dedo en el costado: *!tickle* ocupa el mismo sitio fisico y
  // tiene chiste. *!highfive* era el unico de camaraderia limpia en una lista
  // que va de cariño invasivo y palizas, y se notaba: fue el pool que mas me
  // costo escribir y el que peor quedo.
  //
  // Una accion de mas no es gratis: ensucia el menu, se lleva un hueco de la
  // despensa y reparte el uso entre veintitantos comandos en vez de concentrarlo
  // en los que funcionan.
  //
  // ─── LAS DE LA SEGUNDA TANDA ──────────────────────────────────────────────
  //
  // Se eligieron para que la lista dejara de ser "cariño o paliza". Las diez
  // primeras solo tenian esos dos registros; estas meten la burla, la
  // incomodidad, la sumision y el ridiculo, que dan mucho mas juego en un grupo.
  //
  // Todas las categorias estan COMPROBADAS contra la web (`npm run acciones`).
  // Se quedaron fuera `bully`, `glomp` y `cringe`: suenan bien pero no existen
  // alli, y una categoria inventada monta un comando que cobra, falla y
  // devuelve el aura cada vez sin que nadie sepa por que.
  //
  // `kill` estuvo en esa lista y ya no: no esta en nekos.best, pero SI en otra
  // web, y por eso existe FUENTE_POR_CAT. Ver alli.
  tickle:   { cat: 'tickle',   es: 'cosquillas', pool: RX.TICKLE,   cmds: ['tickle', 'cosquillas'] },
  // `cat` NO es 'nom', y es a proposito: ver CATALOGO.mordisquito.
  nom:      { cat: 'mordisquito', es: 'mordisquear', pool: RX.NOM,  cmds: ['nom', 'mordisquear'] },
  peck:     { cat: 'peck',     es: 'piquito',    pool: RX.PECK,     cmds: ['peck', 'piquito', 'besito'] },
  handhold: { cat: 'handhold', es: 'de la mano', pool: RX.HANDHOLD, cmds: ['handhold', 'mano', 'manos'] },
  stare:    { cat: 'stare',    es: 'mirar',      pool: RX.STARE,    cmds: ['stare', 'mirar', 'mirada'] },
  laugh:    { cat: 'laugh',    es: 'burla',      pool: RX.LAUGH,    cmds: ['laugh', 'burla', 'reirse'] },
  yeet:     { cat: 'yeet',     es: 'lanzar',     pool: RX.YEET,     cmds: ['yeet', 'lanzar', 'tirar'] },
  kill:     { cat: 'kill',     es: 'matar',      pool: RX.KILL,     cmds: ['kill', 'matar', 'rematar'] },
  feed:     { cat: 'feed',     es: 'dar de comer', pool: RX.FEED,   cmds: ['feed', 'comer', 'comida'] },
  // La cara. Cuesta el doble justamente para que no se use en bucle: el riesgo
  // de este comando no es la CPU, es la cuenta.
  //
  // DOS CATEGORIAS, Y NO ES UN CAPRICHO. La web SFW de serie no tiene ninguna
  // categoria que valga para esto —lo mas parecido es `kiss`, y de ahi salio el
  // beso sin sentido que se vio en el grupo—, mientras que las webs NSFW la
  // llaman `fuck` y no tienen `kiss`. Una sola categoria falla siempre en uno de
  // los dos lados: o manda un beso teniendo la fuente puesta, o pide una
  // categoria que no existe y devuelve el aura.
  //
  //   cat      la de la web SFW, que es a donde va si no hay fuente puesta
  //   catNsfw  la de la web NSFW, que es la que manda en cuanto la hay
  // ─── LA TERCERA TANDA: TRES QUE NO PIDEN NADA ───────────────────────────
  //
  // `sleep`, `pout` y `bleh` existen en nekos.best —comprobadas contra su
  // /endpoints, no supuestas— asi que funcionan sin configurar nada.
  //
  // Las tres son gifs de UNA persona: alguien durmiendo, alguien con morros,
  // alguien sacando la lengua. Aqui todas las acciones van dirigidas a otra, y
  // las tres aguantan la direccion sin forzarla: dormirse ENCIMA de alguien,
  // ponerle morros A alguien, sacarle la lengua A alguien. Si no aguantara, la
  // accion no entraria: un pool que pelea contra su gif se nota en la primera
  // frase.
  sleep:  { cat: 'sleep',  es: 'dormir',   pool: RX.SLEEP,  cmds: ['sleep', 'dormir', 'siesta'] },
  pout:   { cat: 'pout',   es: 'puchero',  pool: RX.POUT,   cmds: ['pout', 'puchero', 'morros'] },
  bleh:   { cat: 'bleh',   es: 'lengua',   pool: RX.BLEH,   cmds: ['bleh', 'lengua', 'mueca'] },
  // ─── LA CUARTA TANDA (10 oct): LAS QUE PIDIO EL DUEÑO ─────────────────────
  //
  // Seis categorias que ya estaban en las webs conectadas y el bot no usaba.
  // Comprobadas una a una antes de escribirlas (ver CATALOGO). `!destruir` no
  // entro: el nombre es del roast.
  facepalm:  { cat: 'facepalm',  es: 'vergüenza', pool: RX.FACEPALM,  cmds: ['facepalm', 'verguenza'] },
  baka:      { cat: 'baka',      es: 'idiota',    pool: RX.BAKA,      cmds: ['baka', 'idiota', 'tonto'] },
  // NI *!lick* NI *!babear*: estan a UNA letra de *!kick* y de *!banear*. Una
  // errata ahi no manda un gif, echa o banea a alguien.
  lick:      { cat: 'lick',      es: 'lametazo',  pool: RX.LICK,      cmds: ['lamer', 'lametazo'] },
  kabedon:   { cat: 'kabedon',   es: 'acorralar', pool: RX.KABEDON,   cmds: ['kabedon', 'acorralar'] },
  smug:      { cat: 'smug',      es: 'chulear',   pool: RX.SMUG,      cmds: ['smug', 'chulear'] },
  nosebleed: { cat: 'nosebleed', es: 'babas',     pool: RX.NOSEBLEED, cmds: ['nosebleed', 'babas', 'hemorragia'] },
  fuck:   { cat: 'kiss', catNsfw: 'fuck', es: 'follar', pool: RX.FUCK, cmds: ['fuck', 'follar', 'joder'], nsfw: true },
  // Lo mismo que *!fuck* y por los mismos motivos: cuesta el doble y la web SFW
  // no tiene nada que se le parezca, asi que sin fuente puesta cae en `kiss`
  // igual que aquel. Con la fuente, pide su propia categoria.
  anal:   { cat: 'kiss', catNsfw: 'anal', es: 'culo', pool: RX.ANAL, cmds: ['anal', 'culo'], nsfw: true },
  // El final. Mismo trato que los otros dos: 120, categoria propia comprobada
  // contra la fuente, y la web SFW no tiene nada que se le parezca.
  cum:    { cat: 'kiss', catNsfw: 'cum', es: 'correrse', pool: RX.CUM, cmds: ['cum', 'correrse', 'acabar'], nsfw: true },
  // ─── Y UNA EXPLICITA MAS: LA QUE LA FUENTE SIRVE DE VERDAD ──────────────
  //
  // Entraron seis y se queda UNA. `npm run acciones` contra la fuente de verdad
  // —la que vive en el .env del servidor, que desde fuera no se ve— contesto
  // 403 en cinco: seduce, preg, undress, lickass y grope no existen ahi. No era
  // un limite de peticiones: `spank` pasa DESPUES de tres fallos seguidos, asi
  // que el 403 es por categoria, y salio igual en dos pasadas distintas.
  //
  // Se quitan porque un comando que cobra, falla y devuelve el aura CADA vez es
  // peor que no tenerlo: desde el grupo no se lee «esa categoria no existe», se
  // lee que el bot esta roto. Las frases se quedan escritas (ver
  // accionPhrases.js): el dia que se sepa como las llama esa web es una linea.
  //
  // *!spank* SI. Y merece la pena decirlo porque este fichero llevaba una nota
  // afirmando que «ninguna fuente decente lo tiene en su catalogo»: era cierto
  // de las webs SFW —nekos.best y kawaii.red siguen sin tenerlo— y falso de la
  // NSFW. La nota se corrigio; esto lo confirma con la fuente delante.
  spank:   { cat: 'slap', catNsfw: 'spank', es: 'azote', pool: RX.SPANK, cmds: ['spank', 'azote', 'azotar'], nsfw: true },
};

// SIN FRASES NO HAY COMANDO.
//
// Las frases son de Grok y viven en accionPhrases.js. Mientras un pool no
// exista, la accion entera esta APAGADA: no sale en el menu, no se puede
// escribir, no cobra y no contesta nada. No es un caso raro que haya que
// recordar: es el estado en el que nacio esto.
//
// Se apaga sola, mirando el pool. Nada de una lista de "activas" escrita a
// mano, que es exactamente lo que se queda desincronizado el dia que llegue el
// segundo lote y nadie se acuerde de anyadir el nombre.
//
// Y ROAST_USUARIO aparte: es un pool solo, OTRO mensaje. Si falta ese, las
// acciones funcionan igual pero sin remate. No se apaga nada por el.
const hayFrases = (p) => Array.isArray(p) && p.length > 0;

// EL ROAST, CUANDO EL GIF ES GRATIS. Con la pausa del aura las acciones no
// cuestan nada (dueño, 22 dic), así que «has pagado por un gif» es mentira. Salen
// solo las que no hablan de pagar.
const DE_PAGAR = /\b(aura|pag\w*|cobr\w*|cost\w*|tienda|barato|recargo|ranking|duro)\b/i;
const ROAST_GRATIS = (RX.ROAST_USUARIO || []).filter((f) => !DE_PAGAR.test(f));
const roastDeAhora = () => (pausaDeAura() ? ROAST_GRATIS : RX.ROAST_USUARIO);
const ACTIVAS = Object.keys(ACCIONES).filter((n) => hayFrases(ACCIONES[n].pool));
const ALIAS_ACTIVOS = ACTIVAS.flatMap((n) => ACCIONES[n].cmds);

// CADA CUANTAS ACCIONES SALE EL ROAST.
//
// Decision del dueño, y con motivo: estos comandos se usan en rafaga contra
// medio grupo, asi que un segundo mensaje debajo de cada uno deja de leerse a
// las tres veces y pasa a ser ruido. Una de cada cinco lo devuelve a lo que
// era.
//
// LA CUENTA ES POR GRUPO, no por persona, porque lo que se esta dosificando es
// el ruido del chat y eso no lo mide una persona sola: cinco personas mandando
// una accion cada una llenan el grupo igual que una mandando cinco.
//
// Y VIVE EN MEMORIA a proposito. Es lo unico del bot que puede reiniciarse a
// cero sin que nadie pierda nada: un despliegue adelanta o retrasa UN roast.
// Guardarlo en disco seria una escritura mas por cada accion para cuidar un
// numero que a nadie le importa.
const ROAST_CADA = 5;
const turnoRoast = new Map();

// ─── DE DONDE SALEN LOS GIFS: CINCO WEBS, TODAS DE ANIME ────────────────────
//
// Lo pidio el dueño el 10 oct: «se necesita mas variedad, y todo de anime».
// Una sola web por categoria son diez o veinte gifs que el grupo se aprende en
// una semana. Ahora cada accion tira de TODAS las webs que la tienen: se elige
// una al azar en cada peticion, y si falla se prueba la siguiente. Eso da las
// dos cosas a la vez: el catalogo es la suma de todos (variedad) y una web
// caida ya no deja el comando cobrando y devolviendo (aguante).
//
// Las cinco son de gifs de anime y nada mas. Cada pareja accion-web de la
// tabla de abajo se comprobo contra la web de verdad antes de escribirla (51
// de 51 devolvian gif), y `npm run acciones` las vuelve a probar todas.
//
// `{cat}` es donde va el nombre de la categoria en cada web.
const FUENTES = {
  'nekos.best': 'https://nekos.best/api/v2/{cat}',
  purrbot: 'https://api.purrbot.site/v2/img/sfw/{cat}/gif',
  otakugifs: 'https://api.otakugifs.xyz/gif?reaction={cat}&format=gif',
  'kawaii.red': 'https://kawaii.red/api/gif/{cat}/token=anonymous/',
  'nekos.life': 'https://nekos.life/api/v2/img/{cat}',
};

// Para cada accion (su `cat`), como la llama cada web. Una lista es varias
// categorias de la misma web que valen para lo mismo (`slap` y `smack`): se
// elige una al azar, y eso tambien es variedad.
//
// `kick` sale como `stomp` en kawaii.red (una patada, que es lo que hace el
// gif) y `kill` tira tambien de `shoot`: las frases de *!kill* no nombran arma.
const CATALOGO = {
  hug:      { 'nekos.best': 'hug', purrbot: 'hug', otakugifs: 'hug', 'kawaii.red': 'hug', 'nekos.life': 'hug' },
  kiss:     { 'nekos.best': 'kiss', purrbot: 'kiss', otakugifs: 'kiss', 'kawaii.red': 'kiss', 'nekos.life': 'kiss' },
  cuddle:   { 'nekos.best': 'cuddle', purrbot: 'cuddle', otakugifs: ['cuddle', 'nuzzle'], 'kawaii.red': 'cuddle', 'nekos.life': 'cuddle' },
  pat:      { 'nekos.best': 'pat', purrbot: 'pat', otakugifs: 'pat', 'kawaii.red': 'pat', 'nekos.life': 'pat' },
  punch:    { 'nekos.best': 'punch', otakugifs: 'punch', 'kawaii.red': 'punch' },
  slap:     { 'nekos.best': 'slap', purrbot: 'slap', otakugifs: ['slap', 'smack'], 'kawaii.red': 'slap', 'nekos.life': 'slap' },
  bite:     { 'nekos.best': 'bite', purrbot: 'bite', otakugifs: 'bite', 'kawaii.red': 'bite' },
  kick:     { 'nekos.best': 'kick', 'kawaii.red': 'stomp' },
  bonk:     { 'nekos.best': 'bonk' },
  tickle:   { 'nekos.best': 'tickle', purrbot: 'tickle', otakugifs: 'tickle', 'kawaii.red': 'tickle', 'nekos.life': 'tickle' },
  // *!nom* ES MORDISQUEAR A ALGUIEN, Y LA CATEGORIA `nom` DE LAS WEBS ES OTRA
  // COSA: alguien comiendo solo (una mazorca, palillos, galletas). Lo vio el
  // dueño (11 oct): «le mordisquea la muñeca» debajo de una empanadilla. Las
  // cuatro webs lo llaman igual y ninguna tiene una categoria de mordisquito,
  // asi que sale de `bite`, que si es una persona mordiendo a otra (la mejilla,
  // un dedo, el brazo). Comparte gifs con *!morder*; las frases no se parecen.
  //
  // La categoria se llama distinto para que la despensa no siga sirviendo los
  // gifs de comer que tenia guardados: al arrancar borra lo que no case con
  // ninguna categoria viva.
  mordisquito: { 'nekos.best': 'bite', purrbot: 'bite', otakugifs: 'bite', 'kawaii.red': 'bite' },
  peck:     { 'nekos.best': 'peck' },
  handhold: { 'nekos.best': 'handhold', otakugifs: 'handhold' },
  stare:    { 'nekos.best': 'stare', otakugifs: ['stare', 'angrystare'], 'kawaii.red': 'stare' },
  laugh:    { 'nekos.best': 'laugh', otakugifs: ['laugh', 'evillaugh'], 'kawaii.red': 'laugh' },
  yeet:     { 'nekos.best': 'yeet', 'kawaii.red': 'yeet' },
  kill:     { 'kawaii.red': ['kill', 'shoot'], 'nekos.best': 'shoot' },
  feed:     { 'nekos.best': 'feed', 'nekos.life': 'feed' },
  sleep:    { 'nekos.best': 'sleep', otakugifs: 'sleep', 'kawaii.red': 'sleepy' },
  pout:     { 'nekos.best': 'pout', purrbot: 'pout', otakugifs: 'pout', 'kawaii.red': 'pout' },
  bleh:     { 'nekos.best': 'bleh', otakugifs: 'bleh' },
  facepalm:  { 'nekos.best': 'facepalm', otakugifs: 'facepalm', 'kawaii.red': 'facepalm' },
  baka:      { 'nekos.best': 'baka', 'kawaii.red': 'baka' },
  lick:      { purrbot: 'lick', otakugifs: 'lick', 'kawaii.red': 'lick' },
  kabedon:   { 'nekos.best': 'kabedon' },
  smug:      { 'nekos.best': 'smug', otakugifs: 'smug', 'kawaii.red': 'smug' },
  nosebleed: { otakugifs: ['nosebleed', 'drool'], 'kawaii.red': 'nosebleed' },
};

// LAS EXPLICITAS NO VIENEN PUESTAS, Y ES A PROPOSITO.
//
// Sus webs van en el .env, no aqui: este repositorio es publico y una URL de
// porno dentro lo convierte en otra cosa a ojos de GitHub, y la eleccion de a
// que web se conecta el bot para eso es del dueño. Desde el 10 oct admite
// VARIAS, separadas por espacios o comas, con el mismo trato que las normales:
// una al azar en cada peticion y la siguiente si falla.
//
//   ACCION_NSFW_API=https://una/{cat}/gif https://otra/api/{cat}
//
// Sin la variable, las explicitas caen en su `cat` de la tabla de arriba.
const API_NSFW = (process.env.ACCION_NSFW_API || '').trim();
const FUENTES_NSFW = API_NSFW.split(/[\s,]+/).filter(Boolean);

const hostDe = (u) => { try { return new URL(u.replace(/\{cat\}/g, 'x')).hostname; } catch { return 'nsfw'; } };
const unoDe = (n) => (Array.isArray(n) ? n[Math.floor(Math.random() * n.length)] : n);

// Las webs de una accion, ya con la categoria puesta. La NSFW manda cuando esta
// puesta; si no, la tabla; y una categoria que no este en la tabla va a
// nekos.best, que es de donde venia todo antes.
function fuentesDe(cat, nsfw, catNsfw) {
  if (nsfw && FUENTES_NSFW.length) {
    return FUENTES_NSFW.map((base) => ({ web: hostDe(base), url: direccionDe(base, catNsfw || cat) }));
  }
  const porWeb = CATALOGO[cat] || { 'nekos.best': cat };
  return Object.entries(porWeb)
    .filter(([web]) => FUENTES[web])
    .map(([web, n]) => ({ web, url: direccionDe(FUENTES[web], unoDe(n)) }));
}

// UNA WEB QUE DICE QUE NO TIENE ESA CATEGORIA SE APARTA UN RATO. Sin esto, con
// varias webs, cada peticion volveria a probar la que ya contesto 404 y el gif
// tardaria un viaje de mas siempre. Seis horas, y nunca todas a la vez: si
// apartarla dejaria la accion sin ninguna, se prueban todas igual.
// Y media hora con un 500: nekos.life contesta asi a lo que no tiene, pero un
// 500 tambien puede ser una caida de verdad, y esa no merece seis horas.
const APARTADA_MS = 6 * 60 * 60 * 1000;
const APARTADA_500_MS = 30 * 60 * 1000;
const apartadas = new Map();   // url -> hasta cuando
function apartar(url, ms = APARTADA_MS) {
  apartadas.set(url, Date.now() + ms);
  if (apartadas.size > 300) apartadas.delete(apartadas.keys().next().value);
}
const estaApartada = (url) => (apartadas.get(url) || 0) > Date.now();

function barajar(xs) {
  const a = xs.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const TOPE_DESCARGA = 8 * 1024 * 1024;   // un gif de reacción pesa cientos de KB

// ─── DIBUJOS: CARTOON NETWORK, NICKELODEON Y COMPAÑÍA ───────────────────────
//
// Lo pidió el dueño (18 oct): que las acciones no sean solo anime. Las webs de
// arriba solo tienen anime, así que los dibujos salen de un buscador de gifs,
// KLIPY, el que usan WhatsApp y Discord desde que Google cerró Tenor (30 jun
// 2026). Hace falta su clave, gratis, en el .env (KLIPY_API_KEY). Sin ella todo
// sigue como estaba.
//
// «QUE SEA LO QUE SE PIDE» (el dueño). Un buscador no tiene categorías como las
// webs de anime: a «spongebob slap» contesta con cualquier cosa de Bob Esponja.
// Así que un gif solo vale si su título o sus etiquetas dicen LA ACCIÓN y LA
// SERIE, las dos. Si ninguno de los que llegan las dice, se prueba otra serie,
// y si tampoco, el gif sale de anime como siempre: mejor un anime que acierta
// que un dibujo que no.
//
// SOLO EN LAS ACCIONES QUE NO VAN DE PIEL. Estas series son infantiles y media
// plantilla son niños, y las frases de !kiss, !lick, !cuddle, !bite o !tickle
// van con doble sentido: ahí no entra un dibujo. Las explícitas (!fuck, !anal,
// !cum, !spank), aún menos: no pasan nunca por aquí, ni siquiera por la cola de
// la despensa (ver claveDespensa). Lo vigila la capa 128.
//
// Y con el filtro de contenido de KLIPY al máximo (`high`): existen montajes
// guarros de estas series y no pueden colarse en un !punch.
const KLIPY = 'https://api.klipy.com/api/v1';
const KLIPY_KEY = (process.env.KLIPY_API_KEY || '').trim();
// La parte de los gifs que sale de dibujos, de 0 a 1. Un tercio por defecto.
const PARTE_DIBUJOS = (() => {
  const crudo = String(process.env.ACCION_DIBUJOS || '').trim();
  const n = Number(crudo);
  return crudo !== '' && Number.isFinite(n) && n >= 0 && n <= 1 ? n : 1 / 3;
})();

// Por acción: lo que se busca y las palabras que tiene que llevar el gif.
const DIBUJOS = {
  hug:      { busca: 'hug', dice: ['hug', 'hugs', 'hugging', 'hugged'] },
  pat:      { busca: 'head pat', dice: ['pat', 'pats', 'patting', 'headpat'] },
  punch:    { busca: 'punch', dice: ['punch', 'punches', 'punching', 'punched'] },
  slap:     { busca: 'slap', dice: ['slap', 'slaps', 'slapping', 'slapped'] },
  kick:     { busca: 'kick', dice: ['kick', 'kicks', 'kicking', 'kicked'] },
  bonk:     { busca: 'bonk', dice: ['bonk', 'bonks', 'bonked', 'bonking'] },
  stare:    { busca: 'stare', dice: ['stare', 'stares', 'staring'] },
  laugh:    { busca: 'laughing', dice: ['laugh', 'laughs', 'laughing', 'lol', 'lmao'] },
  sleep:    { busca: 'sleeping', dice: ['sleep', 'sleeps', 'sleeping', 'asleep', 'nap', 'napping'] },
  pout:     { busca: 'pout', dice: ['pout', 'pouts', 'pouting', 'sulk', 'sulking'] },
  facepalm: { busca: 'facepalm', dice: ['facepalm', 'face palm'] },
  bleh:     { busca: 'tongue out', dice: ['tongue', 'bleh', 'blep'] },
  smug:     { busca: 'smug', dice: ['smug', 'smirk', 'smirking'] },
  yeet:     { busca: 'throw', dice: ['yeet', 'yeeted', 'throw', 'throws', 'throwing', 'thrown', 'toss'] },
};

// Las series: lo que se busca y los nombres por los que se la reconoce. Solo
// nombres que no se confunden con otra cosa: «bubbles» o «panda» casan con
// cualquier gif, y «dexter» con la serie del asesino.
const SERIES = [
  { busca: 'spongebob', es: ['spongebob', 'sponge bob', 'squidward', 'patrick star', 'bob esponja'] },
  { busca: 'gumball', es: ['gumball', 'amazing world of gumball'] },
  { busca: 'adventure time', es: ['adventure time', 'finn the human', 'jake the dog'] },
  { busca: 'regular show', es: ['regular show', 'mordecai', 'rigby'] },
  { busca: 'powerpuff girls', es: ['powerpuff'] },
  { busca: 'courage the cowardly dog', es: ['courage the cowardly dog', 'cowardly dog'] },
  { busca: "dexter's laboratory", es: ["dexter's laboratory", 'dexters laboratory', "dexter's lab", 'dexters lab'] },
  { busca: 'ed edd n eddy', es: ['ed edd n eddy', 'ed edd and eddy', 'ed edd eddy'] },
  { busca: 'johnny bravo', es: ['johnny bravo'] },
  { busca: 'we bare bears', es: ['we bare bears', 'ice bear'] },
  { busca: 'steven universe', es: ['steven universe'] },
  { busca: 'fairly oddparents', es: ['fairly oddparents', 'fairly odd parents', 'timmy turner', 'cosmo and wanda'] },
  { busca: 'hey arnold', es: ['hey arnold'] },
  { busca: 'rugrats', es: ['rugrats'] },
  { busca: 'jimmy neutron', es: ['jimmy neutron'] },
  { busca: 'the loud house', es: ['loud house'] },
  { busca: 'teen titans go', es: ['teen titans'] },
  { busca: 'tom and jerry', es: ['tom and jerry', 'tom & jerry'] },
];

// ¿Dice el gif lo que se pide? Título, slug y etiquetas, en minúsculas, y las
// palabras enteras: «pat» no puede casar con «patrick».
const escaparRx = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function diceLoQueSePide(item, accion, serie) {
  const partes = [item?.title, item?.slug, ...(Array.isArray(item?.tags) ? item.tags : [])];
  const texto = ` ${partes.filter((x) => typeof x === 'string').join(' ').toLowerCase().replace(/[-_]+/g, ' ')} `;
  const tiene = (frase) => new RegExp(`(^|[^a-z0-9])${escaparRx(frase)}($|[^a-z0-9])`).test(texto);
  return accion.dice.some(tiene) && serie.es.some(tiene);
}

// El mp4 mediano si cabe, si no el pequeño, y el gif si no hay mp4. El mp4 no
// pasa por ffmpeg: en el único core de la VPS eso es lo que más cuesta.
function enlaceDelDibujo(item) {
  for (const t of ['md', 'sm', 'hd']) {
    for (const f of ['mp4', 'gif']) {
      const x = item?.file?.[t]?.[f];
      if (x?.url && (!x.size || x.size <= TOPE_DESCARGA)) return x.url;
    }
  }
  return null;
}

// Un gif de dibujos para esta acción, o null si no hay uno que diga lo que se
// pide (o no hay clave, o KLIPY está apartado). Hasta tres series por petición.
// La clave va DENTRO del enlace de KLIPY: el enlace no se escribe nunca en el log.
async function pedirDibujo(cat, clave) {
  const accion = DIBUJOS[cat];
  if (!KLIPY_KEY || !accion || estaApartada(KLIPY)) return null;
  for (const serie of barajar(SERIES).slice(0, 3)) {
    let items;
    try {
      const res = await axios.get(`${KLIPY}/${encodeURIComponent(KLIPY_KEY)}/gifs/search`, {
        timeout: 8000,
        params: {
          q: `${serie.busca} ${accion.busca}`, per_page: 30, page: 1,
          content_filter: 'high', format_filter: 'mp4,gif', customer_id: 'daddysbot',
        },
      });
      items = res.data?.data?.data;
    } catch (e) {
      // Clave mala: seis horas fuera. El tope de la clave de pruebas (100 por
      // hora): una hora. Mientras tanto, anime.
      const st = e.response?.status;
      if (st === 401 || st === 403) apartar(KLIPY);
      else if (st === 429) apartar(KLIPY, 60 * 60 * 1000);
      else if (st >= 500) apartar(KLIPY, APARTADA_500_MS);
      logger.unaVez('dibujos (KLIPY)', { message: st ? `contesta ${st}` : (e.code || 'sin respuesta') });
      return null;
    }
    const buenos = (Array.isArray(items) ? items : [])
      .filter((it) => diceLoQueSePide(it, accion, serie))
      .map((it) => ({ url: enlaceDelDibujo(it), titulo: String(it.title || ''), serie: serie.busca }))
      .filter((x) => x.url && urlSegura(x.url) && !yaSalio(clave, x.url));
    if (buenos.length) return buenos[Math.floor(Math.random() * buenos.length)];
  }
  return null;
}

// LA CACHE POR URL SE QUITO, y conviene saber por que estaba y por que ya no.
//
// Guardaba hasta cuarenta MP4 ya convertidos indexados por su direccion, para
// que un gif repetido no volviera a pasar por ffmpeg. Tenia sentido cuando
// bajar y convertir ocurria con alguien esperando delante.
//
// Con la despensa ya no: ese trabajo esta fuera del camino caliente, asi que lo
// unico que ahorraba era esfuerzo en segundo plano — y lo cobraba en memoria,
// hasta doce megas de buffers en una maquina de 1 GB donde el bot ya ronda los
// ciento cuarenta y la despensa se lleva otros veinticuatro.
//
// Dos almacenes de lo mismo, uno de ellos sin efecto visible. Fuera.

// ─── LA DESPENSA: GIFS YA LISTOS, ANTES DE QUE NADIE LOS PIDA ───────────────
//
// POR QUÉ EL COMANDO IBA LENTO. Entre que alguien escribía *!hug* y salía el
// gif pasaban tres cosas, todas por delante de la respuesta:
//
//   1. pedirle una dirección a la web    ~250-550 ms
//   2. bajarse el gif (hasta 1,5 MB)     ~200-800 ms
//   3. pasarlo por ffmpeg a MP4          ~60-200 ms aquí, mucho más en el
//                                         único core de una VPS pequeña
//
// Medido: algo más de un segundo en una máquina rápida, tres o cuatro en la de
// verdad. Y ninguno de los tres necesita que nadie esté esperando delante.
//
// Así que se hacen ANTES. Se guarda un par de gifs ya convertidos por categoría
// y el comando se lleva uno hecho: en el camino caliente solo queda subirlo a
// WhatsApp, que es lo único que no se puede adelantar. Al terminar se repone lo
// gastado sin que nadie mire.
//
// LA PRIMERA VEZ DE CADA CATEGORÍA SIGUE SIENDO LENTA, y no hay forma de
// evitarlo: no se puede tener listo lo que nadie ha pedido nunca. Se llena sola
// con el uso, y llenarla al arrancar seria pegarle veinte peticiones seguidas a
// la web en cada despliegue, que es como se consigue que te corten.
//
// EL TOPE ES DE PESO, NO DE UNIDADES. Un gif de reacción va de 27 KB a
// 1,5 MB, así que "dos por categoría" no dice nada sobre lo que ocupa. Con
// veinte acciones y este tope no pasa de 24 MB. Desde el 18 oct esos 24 MB
// están en el disco y no en la RAM: ver «el cuerpo vive en el disco», abajo.
// Las ultimas direcciones servidas de cada categoria, para no repetir gif. Seis
// es mas que las dos que caben en la despensa y menos que el catalogo de la
// categoria mas pobre: bloquear mas seria quedarse sin de donde elegir.
// Doce desde que hay varias webs por accion: el catalogo junto es de decenas o
// cientos de gifs, y seis se quedaba corto para no ver repetidos en una tarde.
const RECIENTES_POR_CAT = 12;
const gifsRecientes = new Map();   // clave -> [direcciones]

function yaSalio(clave, url) {
  return (gifsRecientes.get(clave) || []).includes(url);
}

function apuntarGif(clave, url) {
  const lista = gifsRecientes.get(clave) || [];
  if (!lista.includes(url)) lista.push(url);
  while (lista.length > RECIENTES_POR_CAT) lista.shift();
  gifsRecientes.set(clave, lista);
  // Sin tope, una instalacion con veinte categorias guarda ciento veinte
  // direcciones y ya esta; el tope esta por si alguien mete cien categorias.
  if (gifsRecientes.size > 200) gifsRecientes.delete(gifsRecientes.keys().next().value);
}

// Tres y no dos desde el 10 oct: dos explicitas seguidas vaciaban la cola y la
// tercera esperaba web + descarga + ffmpeg en el unico core. Un mp4 de estos
// pesa ~100 KB, asi que la tercera unidad no se acerca al tope de memoria.
const LISTOS_POR_CAT = 3;
const TOPE_DESPENSA = 24 * 1024 * 1024;
const despensa = new Map();      // clave -> { cola: [], ts }
const reponiendo = new Set();    // para no pedir dos veces lo mismo a la vez

// ─── Y LA DESPENSA SOBREVIVE AL REINICIO ───────────────────────────────────
//
// EL PROBLEMA QUE QUEDABA. La despensa vivía solo en memoria, así que cada
// despliegue la vaciaba y la primera vez de cada acción volvía a pagar el
// viaje entero. Medido en la VPS el 9 de septiembre, justo después de un
// `npm run update`:
//
//   accion fuck: 15105 ms (traer 15105, subir 0, 37 KB, despensa 0)
//   accion anal:  7606 ms (traer 7606,  subir 0, 55 KB, despensa 2)
//
// Quince segundos. Y el calentado no llega a tiempo a propósito: va de una en
// una con treinta segundos de pausa, así que tarda unos once minutos en dejarlo
// todo listo. Esa lentitud es deliberada —pegarle veintiuna peticiones seguidas
// a la misma web es como te cortan el acceso, y ya pasó una vez— así que la
// respuesta NO es calentar más rápido.
//
// La respuesta es no tener que calentar. Lo que se preparó antes del reinicio
// sigue siendo válido después: son ficheros MP4 ya convertidos. Se guardan en
// disco según se preparan y se leen al arrancar. El comando que se usa un
// minuto después de un despliegue va tan rápido como el de ayer, y de paso la
// web recibe MENOS peticiones, que es justo lo que la pausa larga protegía.
//
// LOS FICHEROS SON EL ÍNDICE. Un `indice.json` aparte se desincroniza el día
// que el proceso muera a mitad de escritura y deje un fichero sin apuntar o un
// apunte sin fichero. Aquí el nombre del fichero LLEVA la clave dentro, así que
// leer el directorio es reconstruir la despensa, y lo que sobre se borra solo.
//
// LO QUE HAY DENTRO. Los MP4 de las acciones normales son gifs de anime; los de
// las NSFW, lo que sean. Van a `data/`, que está fuera de git entero —el
// repositorio es público y esto no se sube nunca— y ocupan como mucho el tope
// de la despensa, 24 MB.
//
// ─── Y EL CUERPO VIVE EN EL DISCO, NO EN LA RAM ────────────────────────────
//
// Lo pidió el dueño (18 oct): «optimiza el espacio de RAM sin perder calidad».
// La despensa ya se escribía entera en disco para sobrevivir al reinicio, y
// además se quedaba entera en memoria: los mismos bytes dos veces, hasta 24 MB
// de RAM en una máquina de 1 GB para tener a mano gifs que salen de uno en uno.
//
// Ahora, en cuanto el fichero está escrito, la memoria suelta los bytes y se
// queda con la ruta, el peso y la miniatura, que son unos KB. Al servirlo se
// lee del disco: milisegundos para un MP4 de ~100 KB, contra los segundos de
// la web que la despensa viene a ahorrar. Son los mismos bytes: la calidad no
// cambia en nada.
//
// Si el disco falla, sigue como antes: los bytes no se sueltan hasta que el
// fichero está escrito entero, y una unidad cuyo fichero ha desaparecido se
// salta y se pide a la web, en vez de mandar un vídeo vacío.
let DESPENSA_DIR = path.join(__dirname, '../../data/despensa');
// Un MP4 de hace dos días sigue reproduciéndose igual, pero una despensa que no
// caduca deja de rotar: las mismas dos unidades por categoría para siempre. Con
// un día se conserva lo que vale —el hueco después de un despliegue— y se sigue
// renovando el contenido.
const EDAD_MAXIMA = 24 * 60 * 60 * 1000;

// El nombre lleva la clave dentro, y la clave lleva la URL de la fuente, que en
// las NSFW es justo lo que no puede quedar escrito en claro en ningún sitio. Se
// guarda su hash: sirve igual para agrupar y no dice de dónde salió.
const huella = (clave) => require('crypto').createHash('sha1').update(clave).digest('hex').slice(0, 16);
// El lote se calcula UNA VEZ por unidad y lo comparten sus dos ficheros. La
// primera version lo calculaba dentro de cada nombre, asi que el MP4 y su
// miniatura salian con sufijos distintos, no se agrupaban al leer, y la
// miniatura se quedaba huerfana y se borraba sola. Sintoma: acciones que
// volvian del disco sin miniatura y Baileys lanzando su propio ffmpeg.
const loteNuevo = (clave) => `${huella(clave)}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

// Escribir y borrar no pueden tocar el camino caliente ni tumbar el bot: la
// despensa es una optimización, y una optimización que rompe el comando al que
// ayuda no ayuda. Todo va sin esperar y con el fallo tragado.
const enDisco = new Map();       // item -> { ficheros, escrito }
let avisadoDisco = false;
function disco(fn) {
  return Promise.resolve().then(fn).catch((e) => {
    if (avisadoDisco) return;
    avisadoDisco = true;
    logger.warn(`despensa en disco: ${e.message} (sigue funcionando en memoria)`);
  });
}

// Del sufijo del fichero al campo del medio.
const CAMPO = { mp4: 'mp4', img: 'imagen' };

// `_cuerpo` = { campo, fichero, peso }: los bytes están en el disco y no en el
// medio. Sin `_cuerpo` siguen en memoria: recién llegado, o el disco falló.
function soltarCuerpo(medio, fichero) {
  const campo = medio.mp4 ? 'mp4' : 'imagen';
  medio._cuerpo = { campo, fichero, peso: medio[campo].length };
  delete medio[campo];
}

function guardarEnDisco(clave, medio) {
  const partes = [];
  if (medio.mp4) partes.push(['mp4', medio.mp4]);
  else if (medio.imagen) partes.push(['img', medio.imagen]);
  else return;
  if (medio.thumb) partes.push(['thb', medio.thumb]);
  const lote = loteNuevo(clave);
  const ficheros = partes.map(([tipo]) => path.join(DESPENSA_DIR, `${lote}.${tipo}`));
  const apunte = { ficheros, escrito: null };
  enDisco.set(medio, apunte);
  apunte.escrito = disco(async () => {
    await fs.ensureDir(DESPENSA_DIR);
    // Con otro nombre y luego se renombra: ahora el fichero es la única copia,
    // y uno escrito a medias no puede pasar por bueno al arrancar. El `.tmp` no
    // casa con el patrón de abajo, así que si se queda huérfano se borra solo.
    for (let i = 0; i < partes.length; i++) {
      await fs.writeFile(`${ficheros[i]}.tmp`, partes[i][1]);
      await fs.rename(`${ficheros[i]}.tmp`, ficheros[i]);
    }
    // Escrito entero y todavía en la despensa: la memoria suelta los bytes.
    if (enDisco.get(medio) === apunte) soltarCuerpo(medio, ficheros[0]);
  });
}

// Se borra cuando la escritura ha terminado, no antes. Borrar durante la
// escritura dejaba el fichero vivo detrás del borrado, y al arrancar volvía
// como una unidad que nadie tenía. `antes` es la lectura que tiene que acabar
// primero, cuando la unidad se está sirviendo. El `.tmp` va también: es lo que
// queda de una escritura que falló.
function borrarDeDisco(medio, antes = null) {
  const apunte = enDisco.get(medio);
  if (!apunte) return;
  enDisco.delete(medio);
  disco(async () => {
    await apunte.escrito;
    await antes;
    await Promise.all(apunte.ficheros.flatMap((f) => [fs.remove(f), fs.remove(`${f}.tmp`)]));
  });
}

// Lo contrario de soltarCuerpo, justo antes de mandarla. Devuelve false si el
// fichero ya no está: esa unidad no se puede servir.
async function recuperarCuerpo(medio) {
  const c = medio._cuerpo;
  if (!c) return true;
  try {
    medio[c.campo] = await fs.readFile(c.fichero);
  } catch (e) {
    logger.unaVez('despensa: una unidad sin su fichero, se salta', { message: e.code || e.message });
    return false;
  }
  delete medio._cuerpo;
  return true;
}

// Al arrancar: se lee el directorio, se agrupa por huella y se reconstruye. Lo
// caducado y lo que no case con ninguna categoría viva se borra aquí mismo, que
// es la única limpieza que necesita este sitio.
async function restaurarDespensa() {
  if (!await fs.pathExists(DESPENSA_DIR)) return 0;
  const vivas = new Map();
  for (const nombre of ACTIVAS) {
    const a = ACCIONES[nombre];
    vivas.set(huella(claveDespensa(a.cat, a.nsfw, a.catNsfw)), claveDespensa(a.cat, a.nsfw, a.catNsfw));
  }
  const porLote = new Map();
  for (const f of await fs.readdir(DESPENSA_DIR)) {
    const m = /^([0-9a-f]{16})-(\d+)-([a-z0-9]+)\.(mp4|img|thb)$/.exec(f);
    const lleno = path.join(DESPENSA_DIR, f);
    if (!m || !vivas.has(m[1]) || Date.now() - Number(m[2]) > EDAD_MAXIMA) { await fs.remove(lleno); continue; }
    const lote = `${m[1]}-${m[2]}-${m[3]}`;
    if (!porLote.has(lote)) porLote.set(lote, { clave: vivas.get(m[1]), ts: Number(m[2]), ficheros: {} });
    porLote.get(lote).ficheros[m[4]] = lleno;
  }
  let n = 0;
  for (const { clave, ficheros } of [...porLote.values()].sort((a, b) => a.ts - b.ts)) {
    const cuerpo = ficheros.mp4 || ficheros.img;
    // Un lote al que le falta el cuerpo es una escritura que se quedó a medias.
    if (!cuerpo) { for (const f of Object.values(ficheros)) await fs.remove(f); continue; }
    // El cuerpo NO se lee: se queda en el disco hasta que alguien lo pida. De
    // aquí solo sale la miniatura, que va en el mensaje y pesa unos KB.
    const { size } = await fs.stat(cuerpo);
    if (!size) { for (const f of Object.values(ficheros)) await fs.remove(f); continue; }
    const medio = { _cuerpo: { campo: CAMPO[ficheros.mp4 ? 'mp4' : 'img'], fichero: cuerpo, peso: size } };
    if (ficheros.thb) medio.thumb = await fs.readFile(ficheros.thb);
    // Si la categoría ya está llena, este lote sobra: se borra en vez de
    // quedarse ocupando disco para siempre sin que nadie lo lea.
    const d = despensa.get(clave);
    if (d && d.cola.length >= LISTOS_POR_CAT) { for (const f of Object.values(ficheros)) await fs.remove(f); continue; }
    enDisco.set(medio, { ficheros: Object.values(ficheros), escrito: null });
    guardarEnDespensa(clave, medio, true);
    n++;
  }
  return n;
}

// UN SOLO TRABAJO DE FONDO A LA VEZ, Y ESTO NO ES UN DETALLE.
//
// ffmpeg corre detras de un semaforo compartido con los stickers, *!toimg* y
// *!ttp*, con DOS plazas para todo el bot. Rellenar la despensa tambien pasa por
// ahi, y sin este freno varias categorias rellenandose a la vez podian ocupar
// las dos plazas: entonces alguien manda una foto para hacer un sticker y su
// comando se queda esperando a un trabajo que no le importa a nadie.
//
// Con el tope en uno, el fondo nunca puede llenar el semaforo: siempre queda
// una plaza para quien esta esperando delante de la pantalla.
//
// Y EL TOPE VIVE EN UNA SOLA PUERTA, `enFondo`, porque la primera vez lo escribi
// suelto y me quedo a medias: la reposicion miraba el contador antes de subirlo,
// pero el calentado del arranque lo subia sin mirar nada. O sea que durante los
// diez minutos posteriores a cada despliegue —cuando el calentado esta en
// marcha— bastaba con que alguien usara una accion para tener DOS trabajos de
// fondo a la vez y las dos plazas de ffmpeg ocupadas. Medido: pico de 2.
//
// El validador tampoco lo veia: buscaba el texto del freno en el fichero y
// contaba subidas y bajadas dentro de la reposicion, que estaba bien. Con una
// puerta unica no hay dos sitios que puedan discrepar.
let fondoEnCurso = 0;

// Corre `fn` como trabajo de fondo si hay hueco. Devuelve null —y no hace nada—
// cuando ya hay uno en marcha, para que quien llama decida: la reposicion se
// rinde (esa categoria se rellenara la proxima vez que alguien la use, que es
// cuando importa) y el calentado reintenta, porque su trabajo es dejarlas todas
// listas y saltarse una es dejar esa accion lenta hasta el proximo despliegue.
function enFondo(fn) {
  if (fondoEnCurso >= 1) return null;
  fondoEnCurso++;
  return Promise.resolve().then(fn).finally(() => { fondoEnCurso--; });
}

// LA CLAVE SE CALCULA EN UN SITIO. Escrita dos veces —al sacar y al reponer—
// se desincroniza el dia que alguien toque la fuente, y el sintoma seria que la
// despensa se llena y nunca se usa: cada comando volveria a pagar el viaje
// entero sin que nada pareciera roto.
// La clave ya no lleva la web: desde que una accion tira de varias, su cola
// mezcla gifs de todas a proposito. Lleva si es explicita con fuente puesta,
// para que un cambio en el .env no sirva gifs de la otra mitad.
//
// Y UNA EXPLÍCITA SIN WEB PROPIA TIENE SU COLA, aunque tire de la misma
// categoría que una normal (!spank de `slap`). La cola normal lleva dibujos, y
// a una explícita no puede llegarle un dibujo ni por la despensa.
function claveDespensa(cat, nsfw, catNsfw) {
  const conFuente = nsfw && FUENTES_NSFW.length > 0;
  if (nsfw && !conFuente) return `explicita|${cat}`;
  return `${conFuente ? 'nsfw' : 'sfw'}|${conFuente ? (catNsfw || cat) : cat}`;
}

// Lo que pesa, esté en memoria o en el disco. Sin el `_cuerpo`, una despensa
// en disco pesaría cero y la poda dejaría de frenar el disco.
const pesaDe = (m) => (m?._cuerpo?.peso || m?.mp4?.length || m?.imagen?.length || 0);

function pesoDespensa() {
  let t = 0;
  for (const { cola } of despensa.values()) for (const m of cola) t += pesaDe(m);
  return t;
}

// Se tira por CATEGORÍA entera, la menos usada. Quitar una unidad suelta de
// cada sitio dejaría todas a medias, que es el peor reparto posible: ninguna
// llegaría a estar lista y el trabajo de haberlas preparado se pierde igual.
function podarDespensa() {
  while (pesoDespensa() > TOPE_DESPENSA && despensa.size) {
    let vieja = null;
    for (const [k, v] of despensa) if (!vieja || v.ts < despensa.get(vieja).ts) vieja = k;
    for (const m of despensa.get(vieja).cola) borrarDeDisco(m);
    despensa.delete(vieja);
  }
}

// Fuera de la cola y del disco en el mismo paso, ANTES de esperar a nada: dos
// comandos a la vez no se pueden llevar la misma unidad, y una escritura que
// termine ahora ya no le puede soltar los bytes al que la está mandando. El
// fichero se borra cuando ya se ha leído.
//
// Si el fichero no está, se prueba con la siguiente, y sin ninguna devuelve
// null: el comando va a la web como con la despensa vacía, que es lo que hay.
async function sacarDeDespensa(clave) {
  const d = despensa.get(clave);
  while (d?.cola.length) {
    d.ts = Date.now();
    const medio = d.cola.shift();
    const leido = recuperarCuerpo(medio);
    borrarDeDisco(medio, leido);
    if (await leido) return medio;
  }
  return null;
}

function guardarEnDespensa(clave, medio, delDisco = false) {
  if (!medio) return;
  // El desglose de tiempos es de ESTA peticion. Guardado en la despensa se
  // serviria manana como si fuera de manana, y el log mentiria.
  delete medio._t;
  const d = despensa.get(clave) || { cola: [], ts: Date.now() };
  if (d.cola.length >= LISTOS_POR_CAT) return;
  d.cola.push(medio);
  d.ts = Date.now();
  despensa.set(clave, d);
  if (!delDisco) guardarEnDisco(clave, medio);
  podarDespensa();
}

// Repone en segundo plano. No se espera, no se avisa y no se propaga: si la web
// está caída, el siguiente comando lo descubrirá por el camino normal y
// devolverá el aura como siempre. Un fallo aquí no puede tocar a nadie.
//
// EL catNsfw TIENE QUE VIAJAR HASTA AQUI, y aqui lo perdi. Reponia llamando con
// `catNsfw = null`, asi que para *!fuck* bajaba un gif de la categoria SFW de
// respaldo —un beso— y lo guardaba bajo la clave de la explicita. El siguiente
// *!fuck* se llevaba ese beso de la despensa: exactamente el fallo que ya se vio
// en el grupo, resucitado por la puerta de atras y sin que ningun validador lo
// mirara, porque el que existia comprobaba la peticion en vivo y no la reposicion.
// ─── LLENAR LA DESPENSA AL ARRANCAR, MUY DESPACIO ──────────────────────────
//
// La despensa empieza vacía en cada reinicio, y hay un reinicio en cada
// despliegue. O sea que la primera vez de CADA acción pagaba el viaje entero:
// medido en la VPS, 2987 ms de traer para un *!cum* con la despensa a cero.
// Veintiuna acciones son veintiuna primeras veces lentas después de cada
// actualización.
//
// Así que se llena sola al arrancar. Pero DE UNA EN UNA Y CON PAUSA LARGA: un
// bot recién conectado que le pega veintiuna peticiones seguidas a la misma web
// es exactamente el patrón por el que cortan el acceso, y esa web ya me bloqueó
// una vez esta semana por menos. Con treinta segundos entre cada una tarda diez
// minutos en estar todo listo y no se parece a nada.
//
// Empieza un minuto después de conectar: al arrancar, el bot tiene cosas más
// importantes que hacer con ese único core.
const ESPERA_PRIMER_CALENTADO = 60 * 1000;
const ESPERA_ENTRE_CALENTADOS = 30 * 1000;
// Cuando el hueco de fondo esta cogido no se espera media pausa entera: en
// cuanto se libere hay trabajo que hacer, y cinco segundos no se parecen a una
// rafaga contra la web porque en ese hueco no se pide nada.
const ESPERA_OCUPADO = 5 * 1000;
let calentando = null;

// Todos los temporizadores del calentado por el mismo sitio: `unref` para que
// una despensa a medias no impida que el proceso termine, y una sola variable
// que apunte al pendiente.
function luego(fn, ms) {
  calentando = setTimeout(fn, ms);
  calentando.unref?.();
}

function calentarDespensa() {
  if (calentando) return;
  // Ocupado desde ya: leer el disco es asincrono y sin esta marca una segunda
  // llamada durante la lectura arrancaria una segunda cola de calentado.
  calentando = true;
  const cola = ACTIVAS.slice();
  const siguiente = () => {
    const nombre = cola.shift();
    if (!nombre) { calentando = null; logger.info('despensa de acciones lista'); return; }
    const a = ACCIONES[nombre];
    const clave = claveDespensa(a.cat, a.nsfw, a.catNsfw);
    if (despensa.get(clave)?.cola.length) { luego(siguiente, 50); return; }
    // Si el hueco de fondo esta cogido —lo tipico es que lo tenga la reposicion
    // de una accion que alguien acaba de usar—, esta categoria se DEVUELVE a la
    // cola y se reintenta. Saltarsela dejaria esa accion sin preparar hasta el
    // proximo despliegue, que es justo lo que el calentado viene a evitar.
    const trabajo = enFondo(() => traerAccion(a.cat, a.nsfw, a.catNsfw, true)
      .then((m) => guardarEnDespensa(clave, m))
      .catch(() => { /* la web falla: ya se vera cuando alguien lo pida */ }));
    if (!trabajo) { cola.unshift(nombre); luego(siguiente, ESPERA_OCUPADO); return; }
    trabajo.finally(() => luego(siguiente, ESPERA_ENTRE_CALENTADOS));
  };
  // LO PRIMERO ES EL DISCO. Lo que quedo preparado antes del reinicio ya esta
  // convertido: leerlo cuesta milisegundos y ahorra una peticion a la web por
  // cada categoria que vuelva llena. El calentado empieza despues y se salta
  // solo las que ya lo estan.
  restaurarDespensa()
    .then((n) => { if (n) logger.info(`despensa: ${n} unidad(es) recuperadas de antes del reinicio`); })
    .catch((e) => logger.warn(`despensa en disco: ${e.message} (se calienta desde cero)`))
    .finally(() => luego(siguiente, ESPERA_PRIMER_CALENTADO));
}

function reponerDespensa(cat, nsfw, catNsfw, clave) {
  const d = despensa.get(clave);
  if (d && d.cola.length >= LISTOS_POR_CAT) return;
  if (reponiendo.has(clave)) return;
  reponiendo.add(clave);
  // El contador de fondo lo sube y lo baja `enFondo`, y lo baja en un `finally`:
  // pase lo que pase ahi dentro, el hueco se devuelve. Escrito a mano eran
  // cuatro sitios que tenian que cuadrar, y bastaba con que uno se quedara
  // arriba para que la despensa dejara de rellenarse hasta el siguiente
  // reinicio, sin un solo mensaje de error.
  // SE MIRA SI LA DESPENSA HA CRECIDO, NO SI LA PETICION HA IDO BIEN. Y esto
  // es lo que separa un relleno de un bot colgado.
  //
  // Antes bastaba con que la peticion trajera algo para volver a intentarlo. El
  // problema: `guardarEnDespensa` llama a `podarDespensa`, y si lo que acaba de
  // llegar pesa mas que el tope entero, la poda borra esa categoria completa.
  // La peticion habia ido bien, la cola seguia vacia, y la funcion se llamaba a
  // si misma. Sin timer de por medio.
  //
  // Reproducido con un fichero de 30 MB contra un tope de 24: noventa peticiones
  // por segundo y el event loop MUERTO — un `setTimeout` de cuatro segundos
  // programado antes del bucle no llego a dispararse nunca. En la VPS de un core
  // eso es el bot entero colgado, sin excepcion y sin una linea en el log.
  //
  // Hoy no se puede alcanzar: el tope de descarga son 8 MB y caben dos por
  // categoria, o sea 16 contra 24. Pero eso son tres constantes, y basta con
  // mover una. La condicion correcta no es "ha traido algo", es "hay mas que
  // antes": si lo que meto desaparece, no lo vuelvo a intentar.
  let crecio = false;
  const trabajo = enFondo(() => traerAccion(cat, nsfw, catNsfw, true)
    .then((m) => {
      const antes = despensa.get(clave)?.cola.length || 0;
      guardarEnDespensa(clave, m);
      crecio = (despensa.get(clave)?.cola.length || 0) > antes;
    })
    .catch((e) => { logger.warn(`despensa ${clave}: ${e.message}`); }));
  if (!trabajo) { reponiendo.delete(clave); return; }
  trabajo.finally(() => {
    reponiendo.delete(clave);
    // Y otra vuelta hasta llenar, PERO SOLO SI LA ANTERIOR TRAJO ALGO. De una
    // en una y encadenadas: dos peticiones a la vez a la misma web es como se
    // empieza a parecer a un scraper.
    //
    // Y con la web caida no se reintenta: la despensa nunca llegaria a llenarse,
    // asi que reintentar seria un bucle de peticiones a una web que ya esta
    // fallando, a toda velocidad y sin que nadie lo vea. Se deja como esta y ya
    // lo intentara la proxima accion que alguien use.
    if (!crecio) return;
    const d2 = despensa.get(clave);
    if (!d2 || d2.cola.length < LISTOS_POR_CAT) reponerDespensa(cat, nsfw, catNsfw, clave);
  });
}

// `fondo` en true = esto lo esta preparando la despensa y no hay nadie
// esperandolo. Entonces NO se hace cola: se coge la plaza de ffmpeg solo si esta
// libre ahora mismo, y si no, se abandona. En la VPS el semaforo tiene UNA plaza
// (ver la nota de NUCLEOS en helpers), asi que ponerse en la cola significaria
// que alguien espera su sticker detras de un trabajo que no ha pedido nadie.
//
// Abandonar no pierde nada: esa categoria se rellena la proxima vez que alguien
// la use, que es justo el momento en el que importa.
async function gifAMp4(gif, fondo = false) {
  const entrada = tempFile('gif');
  const salida = tempFile('mp4');
  // LA PLAZA SE COGE PEGADA AL `try`, Y ESTO NO ES ESTILO.
  //
  // Estaba cogida DOS LINEAS ANTES, con un `await fs.writeFile` en medio. El
  // `finally` que la suelta vive dentro del `try`, asi que si esa escritura
  // reventaba —sin disco, sin permisos, demasiados ficheros abiertos— la plaza
  // se quedaba cogida PARA SIEMPRE.
  //
  // Reproducido con el semaforo de verdad: tras un fallo de escritura, la
  // siguiente peticion de plaza devuelve false. Y en la VPS hay UNA plaza, o
  // sea que a partir de ese momento no vuelve a salir ni un sticker, ni un
  // !toimg, ni un !ttp, ni un vídeo de !tt hasta el siguiente reinicio. Sin una
  // linea en el log, porque `acquire()` no tiene tope de espera: se queda ahi.
  //
  // Ahora se escribe primero y se pide la plaza despues, justo antes del `try`.
  await fs.writeFile(entrada, gif);
  if (fondo && !ffmpegSemaphore.tryAcquire()) throw new Error('ffmpeg ocupado, ya se rellenara');
  if (!fondo) await ffmpegSemaphore.acquire();
  try {
    await new Promise((resolve, reject) => {
      // Las dimensiones PARES son obligatorias para H.264, y un gif de
      // reacción viene a 500x281 con toda tranquilidad. Sin el scale, ffmpeg
      // falla con "height not divisible by 2" y el comando muere entero.
      // MAS PEQUEÑO, QUE ES LO QUE QUEDA POR OPTIMIZAR. Con la despensa, bajar y
      // convertir ya no le hacen esperar a nadie: lo unico que queda en el
      // camino caliente es SUBIRLO a WhatsApp, y eso depende del tamaño.
      //
      // Medido sobre un gif de 2 MB:
      //
      //   crf 23, tamaño original   376 KB
      //   crf 28, tamaño original   171 KB
      //   crf 28, ancho <= 400      101 KB   <- este
      //   crf 30, ancho <= 320       55 KB   (ya se ve blando)
      //
      // Cuatro veces menos que subir. Y 400 px de ancho sobran: la burbuja de
      // WhatsApp pinta esto a unos 300, asi que lo que se recorta no se veia.
      //
      // `min(400,iw)` solo ENCOGE — un gif pequeño no se estira, que quedaria
      // peor que dejarlo como estaba. El -2 mantiene la altura par, que es
      // obligatorio para H.264 y ya costo un fallo aqui.
      const ff = spawnSuave(ffmpegPath, ['-y', '-i', entrada,
        '-movflags', 'faststart', '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
        '-vf', "scale='min(400,iw)':-2", '-crf', '28',
        '-preset', 'veryfast', '-an', salida]);
      const mata = setTimeout(() => { try { ff.kill('SIGKILL'); } catch {} reject(new Error('ffmpeg tardo demasiado')); }, 20000);
      ff.on('error', (e) => { clearTimeout(mata); reject(e); });
      ff.on('close', (code) => {
        clearTimeout(mata);
        code === 0 ? resolve() : reject(new Error(`ffmpeg salio con ${code}`));
      });
    });
    const buf = await fs.readFile(salida);
    if (buf.length < 100) throw new Error('MP4 vacio');

    // LA MINIATURA, AQUI Y NO AL ENVIAR. Baileys, si el mensaje de video no
    // trae `jpegThumbnail`, lanza OTRO ffmpeg en el momento de mandarlo para
    // sacar una miniatura de 32x32 (Utils/messages-media.js: generateThumbnail).
    // O sea: un proceso mas, dentro del camino caliente, en el unico core de la
    // VPS — y eso explica que subir 13 KB tardara 1699 ms.
    //
    // Hecha aqui va con el resto del trabajo pesado: en la despensa, antes de
    // que nadie pida nada. Si falla, se manda sin ella y Baileys hace lo de
    // siempre: una miniatura no vale un comando roto.
    let thumb = null;
    try {
      const jpg = tempFile('jpg');
      try {
        await new Promise((resolve, reject) => {
          const ff2 = spawnSuave(ffmpegPath, ['-y', '-i', salida, '-frames:v', '1',
            '-vf', "scale='min(64,iw)':-2", '-q:v', '8', jpg]);
          const mata2 = setTimeout(() => { try { ff2.kill('SIGKILL'); } catch {} reject(new Error('thumb')); }, 8000);
          ff2.on('error', (e) => { clearTimeout(mata2); reject(e); });
          ff2.on('close', (c) => { clearTimeout(mata2); c === 0 ? resolve() : reject(new Error(`thumb ${c}`)); });
        });
        thumb = await fs.readFile(jpg);
      } finally { await cleanTemp(jpg); }
    } catch { /* sin miniatura: Baileys la hara, que es como estaba antes */ }

    return { buf, thumb };
  } finally {
    ffmpegSemaphore.release();
    await cleanTemp(entrada);
    await cleanTemp(salida);
  }
}

// Monta la direccion para una categoria. Las APIs de gifs de anime no usan
// todas la misma forma:
//
//   nekos.best   https://nekos.best/api/v2/CATEGORIA
//   purrbot      https://purrbot.site/api/img/sfw/CATEGORIA/gif
//
// Por eso ACCION_NSFW_API admite un {cat} donde vaya la categoria. Si no lo
// lleva, se pega al final, que es el caso facil. Asi cambiar de fuente es pegar
// UNA linea en el .env, sin tocar codigo ni volver a desplegar nada nuevo.
function direccionDe(base, cat) {
  return base.includes('{cat}') ? base.replace(/\{cat\}/g, cat) : `${base}${cat}`;
}

// Y LA RESPUESTA TAMPOCO TIENE LA MISMA FORMA EN DOS WEBS.
//
//   nekos.best   { results: [ { url } ] }
//   purrbot      { link }
//   kawaii.red   { response }
//   la mayoria   { url }
//
// Va en su propia funcion para que se pueda comprobar sin salir a internet: una
// forma que falte no da error, da «la web no ha devuelto ningun gif» con la web
// contestando perfectamente, y eso es de las cosas que se tarda una tarde en
// encontrar mirando el sitio equivocado.
function direccionDelGif(data) {
  const directa = (x) => (typeof x === 'string' && /^https?:\/\//i.test(x) ? { url: x } : null);
  return directa(data?.results?.[0]?.url)
    || directa(data?.url)
    || directa(data?.link)
    || directa(data?.response)
    || directa(data?.images?.[0]?.url)
    || null;
}

// `deDespensa` en true significa "estoy rellenando por adelantado": se salta la
// despensa para no devolver lo que ya estaba guardado y volver a guardarlo.
async function traerAccion(cat, nsfw, catNsfw, deDespensa = false) {
  // La fuente y la categoria van JUNTAS: cambiar de web sin cambiar de
  // categoria es pedirle a una el nombre que usa la otra.
  const conFuente = nsfw && FUENTES_NSFW.length > 0;
  const cual = conFuente ? (catNsfw || cat) : cat;
  const clave = claveDespensa(cat, nsfw, catNsfw);
  if (!deDespensa) {
    const listo = await sacarDeDespensa(clave);
    if (listo) return listo;
  }
  // EL DESGLOSE DE LOS TRES PASOS. El log decia `traer 15105` y ese numero no
  // se puede arreglar: pedirle la direccion a la web, bajarse el fichero y
  // pasarlo por ffmpeg son tres problemas distintos y el arreglo de cada uno es
  // otro. Con el reparto, la proxima vez que tarde ya dice cual fue.
  const t = { api: 0, bajar: 0, convertir: 0 };
  const marca = Date.now();
  // UNA WEB AL AZAR, Y SI FALLA LA SIGUIENTE. Ver FUENTES y CATALOGO arriba.
  // Ocho segundos por web y no doce: con otras detras, esperar a una lenta es
  // peor que pasar a la siguiente.
  const pedir = async () => {
    const todas = barajar(fuentesDe(cat, nsfw, catNsfw));
    const vivas = todas.filter((f) => !estaApartada(f.url));
    let ultimo = null;
    for (const f of (vivas.length ? vivas : todas)) {
      try {
        const data = (await axios.get(f.url, { timeout: 8000 })).data;
        if (direccionDelGif(data)) return data;
        ultimo = new Error(`${f.web} contesta sin gif`);
      } catch (e) {
        ultimo = e;
        const st = e.response?.status;
        if (st >= 400 && st < 500 && st !== 429) apartar(f.url);
        else if (st >= 500) apartar(f.url, APARTADA_500_MS);
        logger.warn(`accion ${cual}: ${f.web} falló (${st || e.message}); pruebo otra web`);
      }
    }
    throw ultimo || new Error('ninguna web tiene esa categoria');
  };

  // ─── QUE NO SALGA DOS VECES EL MISMO GIF ──────────────────────────────────
  //
  // El dueño lo vio en el grupo: «se repitió dos veces seguidas un mismo GIF».
  //
  // Y es de esperar sin hacer nada: estas webs tienen entre diez y veinte gifs
  // por categoria y sirven uno AL AZAR, sin memoria. Con diez, la probabilidad
  // de que el siguiente sea el mismo es una de cada diez — y la despensa lo
  // empeora, porque guarda dos por categoria y los pide por separado: si los
  // dos salen iguales, el grupo ve el mismo gif dos veces seguidas seguro.
  //
  // Se lleva la cuenta de las ultimas direcciones servidas de cada categoria y,
  // si la que llega ya esta en esa lista, se vuelve a pedir. Dos reintentos
  // como mucho: con diez gifs, tres tiradas dejan la probabilidad de repetir en
  // una de cada mil, y mas intentos serian peticiones de mas contra una web que
  // ya se sabe que corta si se la aprieta.
  //
  // La memoria es por CATEGORIA y no por grupo: lo que se esta evitando es que
  // la fuente sirva lo mismo, y eso no depende de quien lo pida.
  //
  // Y DE DIBUJOS, una parte de las veces (ver DIBUJOS): nunca en una explícita,
  // solo en las acciones de la tabla y solo con clave. Si no hay uno que diga
  // lo que se pide, de anime como siempre.
  const conDibujo = !nsfw && Boolean(DIBUJOS[cat]) && Boolean(KLIPY_KEY) && Math.random() < PARTE_DIBUJOS;
  const pedirUno = async () => (conDibujo && await pedirDibujo(cat, clave)) || pedir();
  let data = await pedirUno();
  for (let intento = 0; intento < 2; intento++) {
    const dir = direccionDelGif(data)?.url;
    if (!dir || !yaSalio(clave, dir)) break;
    logger.info(`accion ${cual}: la web repitió gif; pido otro`);
    data = await pedirUno();
  }
  const elegido = direccionDelGif(data)?.url;
  if (elegido) apuntarGif(clave, elegido);
  t.api = Date.now() - marca;
  // Cada web contesta a su manera: nekos.best mete todo en results[], y las
  // demas suelen devolver {url} a secas. Se aceptan las dos para que cambiar de
  // fuente sea poner una linea en el .env y nada mas.
  // Cada API llama de otra forma al campo con la direccion: nekos.best lo mete
  // en results[], purrbot lo llama `link` y la mayoria `url`. Se aceptan las
  // tres para que la fuente sea intercambiable de verdad.
  const r = direccionDelGif(data);
  if (!r?.url) throw new Error('la web no ha devuelto ningun gif');
  // La direccion del gif la pone la web, no el grupo. Mismo motivo que en
  // downloader.js: el freno de IPs no mira el esquema y aqui hace falta.
  if (!urlSegura(r.url)) throw new DestinoProhibido('la web devolvió un enlace que no es http(s)');
  const marca2 = Date.now();
  const bajado = await axios.get(r.url, {
    responseType: 'arraybuffer', timeout: 15000,
    maxContentLength: TOPE_DESCARGA, maxBodyLength: TOPE_DESCARGA,
  });
  t.bajar = Date.now() - marca2;
  const bytes = Buffer.from(bajado.data);

  // NO TODA FUENTE DEVUELVE UN GIF. La de las acciones normales si, pero en
  // cuanto se apunta a otra web —lo que hace ACCION_NSFW_API— empiezan a llegar
  // jpeg, png y mp4 sueltos. Pasar un jpeg por el conversor de gifs da un mp4 de
  // un fotograma o un error, y el comando moria diciendo que no pudo traer nada.
  //
  // Se mira lo que ha llegado DE VERDAD, por los bytes y no por la extension de
  // la URL, que miente a menudo:
  //   · GIF -> a MP4, que es lo unico que WhatsApp reproduce en bucle.
  //   · MP4 -> tal cual.
  //   · imagen fija -> se manda como imagen, sin tocar ffmpeg.
  const tipo = queEs(bytes);
  if (tipo === 'imagen') return { imagen: bytes, _t: t };
  if (tipo === 'mp4') return { mp4: bytes, _t: t };
  const marca3 = Date.now();
  const { buf: mp4, thumb } = await gifAMp4(bytes, deDespensa);
  t.convertir = Date.now() - marca3;
  return { mp4, thumb, _t: t };
}

// Por la cabecera, no por la extension.
function queEs(b) {
  if (b.length < 12) return 'otro';
  if (b.slice(0, 3).toString('latin1') === 'GIF') return 'gif';
  if (b.slice(4, 8).toString('latin1') === 'ftyp') return 'mp4';
  if (b[0] === 0xFF && b[1] === 0xD8) return 'imagen';                     // jpeg
  if (b.slice(1, 4).toString('latin1') === 'PNG') return 'imagen';          // png
  if (b.slice(0, 4).toString('latin1') === 'RIFF'
      && b.slice(8, 12).toString('latin1') === 'WEBP') return 'imagen';     // webp
  return 'gif';   // que lo intente el conversor; si no puede, se devuelve el aura
}

function hazAccion(nombre) {
  const { cat, catNsfw, pool, nsfw } = ACCIONES[nombre];

  return async function ejecutar(sock, msg, args, groupMeta) {
    const jid = msg.key.remoteJid;
    if (!jid.endsWith('@g.us')) {
      return sock.sendMessage(jid, { text: 'Esto es de grupo. Aquí no hay a quién.' }, { quoted: msg });
    }

    const quien = getSender(msg);
    const objetivo = getTarget(msg);
    // SIN OBJETIVO NO HAY ACCION, y se avisa ANTES de cobrar. Cobrar y luego
    // decir "menciona a alguien" es cobrar por un rechazo.
    if (!objetivo) {
      return sock.sendMessage(jid, {
        text: `¿A quién? *!${ACCIONES[nombre].cmds[0]} @alguien*.`,
      }, { quoted: msg });
    }
    if (sameUser(objetivo, quien)) {
      return sock.sendMessage(jid, {
        text: '¿A ti? Eso en tu casa, a solas y con la puerta cerrada.',
      }, { quoted: msg });
    }

    // ─── LAS EXPLICITAS NO VAN CONTRA EL DUEÑO ──────────────────────────────
    //
    // *!fuck* y *!anal* no se le pueden mandar al dueño PRINCIPAL. Las otras
    // nueve si: un abrazo o una torta van a quien sea, el incluido.
    //
    // Y SOLO A EL, no al tier owner entero: es decision suya y la escribio asi.
    // Un co-owner es una persona del grupo como las demas para estos dos.
    //
    // Y SE NIEGA COMO SI FALLARA LA WEB, no con un "a ese no". Esto es lo unico
    // delicado del comando y conviene que quede escrito:
    //
    // Un rechazo con nombre y apellidos —"a ese no puedes"— solo ocurre con UNA
    // persona del grupo, asi que a la segunda vez el grupo ha aprendido quien
    // manda en el bot. Y que eso no se sepa es la regla que esta por encima de
    // todo lo demas aqui.
    //
    // La respuesta de la web caida, en cambio, ya existe, sale de verdad cada
    // pocos dias —es un recurso de fuera— y no enseña ninguna regla: enseña que
    // una API va regular, que es cierto. Cuesta lo mismo (nada: no se cobra) y
    // no delata a nadie.
    //
    // Se cobra y se devuelve, como cuando la web falla de verdad. Se comprobaba
    // antes de cobrar, y a quien no le llegaba el aura el bot le decia «no te
    // llega» con cualquiera menos con el dueño, que daba el fallo de la web (27
    // dic).
    //
    // Y SI NO SE PUEDE SABER QUIEN ES, TAMPOCO. Medido: con la metadata del
    // grupo caida y el mapa de @lid frio —o sea, en los primeros segundos
    // despues de un reinicio—, la mencion llega como un @lid que no se puede
    // traducir a un telefono, isMainOwner no encuentra a nadie y el blindaje se
    // abria. Las tres explicitas funcionaban contra el dueño.
    //
    // Se niega igual. La cuenta es facil: negar de mas cuesta que un dia raro
    // *!fuck* diga que la web va mal —que es lo que dice cuando la web va mal de
    // verdad, y pasa cada pocos dias—, y no cobra. Dejarlo pasar cuesta que el
    // blindaje no exista justo el rato en que nadie lo esta mirando. No hay
    // discusion: la regla del anonimato esta por encima de que un comando salga
    // siempre.
    //
    // Y solo aplica al @lid SIN TRADUCIR. Una mencion en forma de telefono se
    // compara por digitos y no necesita metadata para nada, asi que este caso no
    // le toca y el comando sigue funcionando como siempre.
    //
    // Y EL MAPA SE LLENA ANTES DE PREGUNTAR. Lo escribi al reves y salio caro:
    // canonicalJid traduce con un mapa que llena indexGroupMeta, y quien lo
    // llamaba era isMainOwner, DESPUES. Asi que la primera pregunta se hacia
    // siempre con el mapa vacio: todas las menciones parecian sin resolver y las
    // tres explicitas se negaban contra CUALQUIERA, no solo contra el dueño.
    // Escrito aqui, y no confiado al efecto lateral de otra funcion, que es
    // justo lo que hizo falta para verlo.
    if (groupMeta) indexGroupMeta(groupMeta);
    let sinResolver = String(objetivo).endsWith('@lid')
      && String(canonicalJid(objetivo) || objetivo).endsWith('@lid');

    // ANTES DE NEGAR, SE INTENTA RESOLVERLO UNA VEZ MÁS.
    //
    // La guarda de arriba niega cuando el @lid no se puede traducir a un
    // teléfono, y eso es correcto: sin traducir no se puede saber si el
    // objetivo es el dueño, y la regla del anonimato manda. Pero el aviso que
    // suelta es el mismo que cuando la web falla, así que desde fuera parece
    // que el bot está roto.
    //
    // Y PASA MÁS DE LO QUE DEBERÍA. El mapa de @lid se llena con la metadata
    // del grupo, y justo después de un reinicio está vacío: hasta que se llena,
    // TODOS los @lid están sin traducir y la guarda niega contra cualquiera. En
    // un grupo LID —o sea, en todos los de ahora— y respondiendo a un mensaje
    // —que es como se usa esto— el objetivo SIEMPRE llega como @lid. Con
    // despliegues a diario, eso es un rato de "no he podido traer el gif" cada
    // vez, sin que nada vaya mal.
    //
    // Pedir la metadata cierra ese hueco sin tocar la regla: si se resuelve, se
    // sabe quién es y se decide de verdad; si no, se niega igual que antes. La
    // consulta va por getGroupMeta, que cachea y lleva su propio tope, así que
    // pedirla aquí no abre la puerta a que alguien la dispare en bucle.
    //
    // El require va DENTRO a propósito: el manejador ya carga este fichero, y
    // pedirlo arriba cerraría el círculo al arrancar.
    if (nsfw && sinResolver) {
      const fresca = await require('../handlers/messageHandler')
        .getGroupMeta(sock, jid).catch(() => null);
      if (fresca) {
        indexGroupMeta(fresca);
        sinResolver = String(canonicalJid(objetivo) || objetivo).endsWith('@lid');
      }
    }

    // Y SI LA METADATA NO LO TRAE, SE LE PREGUNTA A LA SESION (resolverLid).
    // Es el telefono de verdad, no una suposicion: con el, isMainOwner decide
    // igual que con cualquier mencion por telefono. Si tampoco lo sabe, se
    // niega como siempre.
    if (nsfw && sinResolver && await resolverLid(sock, objetivo)) {
      sinResolver = String(canonicalJid(objetivo) || objetivo).endsWith('@lid');
    }

    const negar = nsfw && (sinResolver || isMainOwner(objetivo, false, groupMeta));
    if (negar) {
      // En el log SI se dice por que, para poder distinguir este caso de la web
      // caida sin adivinar: desde el grupo los dos se leen igual.
      if (sinResolver) logger.warn(`accion ${nombre}: niego, la mencion es un @lid que no puedo traducir a telefono`);
    }

    const concepto = nsfw ? 'accionNsfw' : 'accion';
    const pago = await cobrar(jid, quien, concepto, { fromMe: msg.key.fromMe, groupMeta });
    if (!pago.ok) {
      return sock.sendMessage(jid, { text: textoSinSaldo(concepto, pago, jid) }, { quoted: msg });
    }

    let traido;
    const t0 = Date.now();
    try {
      if (negar) throw new Error('no va contra ese objetivo');
      traido = await traerAccion(cat, nsfw, catNsfw);
    } catch (e) {
      logger.warn(`accion ${nombre}: ${e.message}`);
      await devolver(jid, quien, pago, concepto).catch((e) => logger.unaVez('acciones: devolver', e));
      return sock.sendMessage(jid, {
        text: `No he podido traer el gif.${notaSinCobro()}`,
      }, { quoted: msg });
    }

    // SE MENCIONA EL TELEFONO, NO EL @lid. En un grupo LID —o sea, en todos los
    // de ahora— lo que trae la mencion del mensaje es un @lid, y WhatsApp no
    // sabe a quien pintar con eso: en el grupo sale un "@UnNameD" en vez del
    // nombre. Se vio en produccion, en un *!cuddle*.
    //
    // canonicalJid traduce el @lid al telefono con el mapa que el bot ya
    // mantiene (lo llena indexGroupMeta, que corre porque estas acciones piden
    // metadata). Si no hubiera traduccion, se queda como estaba: peor un @lid
    // crudo que un comando que revienta.
    const objCanon = canonicalJid(objetivo) || objetivo;
    const quienCanon = canonicalJid(quien) || quien;
    const nA = `@${quienCanon.split('@')[0]}`;
    const nV = `@${objCanon.split('@')[0]}`;
    const frase = pickFresh(pool, `${jid}|accion|${nombre}`)
      .replace(/%A/g, nA)
      .replace(/%V/g, nV);

    // EL NOMBRE DEL ANIME NO VA. Rompia el chiste: la frase remata, y debajo
    // aparecia un titulo japones que devolvia al lector a que esto es un gif
    // sacado de una web. Se sigue pidiendo a la API porque viene en la misma
    // respuesta, pero no se enseña.
    // Una imagen fija, con su miniatura y su tamaño (21 nov, utils/miniatura.js);
    // el gif ya los lleva de la despensa.
    const media = traido.imagen
      ? { image: traido.imagen, ...(await miniatura.deFoto(traido.imagen, { topeMs: 800 })), caption: frase, mentions: [quienCanon, objCanon] }
      : {
          video: traido.mp4,
          gifPlayback: true,
          mimetype: 'video/mp4',
          // Va aunque sea null: `undefined` es lo que hace que Baileys lance su
          // propio ffmpeg, y null no. Ver la nota en gifAMp4.
          jpegThumbnail: traido.thumb || null,
          caption: frase,
          mentions: [quienCanon, objCanon],
        };
    const tTraer = Date.now() - t0;
    const t1 = Date.now();
    try {
      await sock.sendMessage(jid, media, { quoted: msg });
    } catch (e) {
      // El gif estaba y no ha salido: se devuelve lo cobrado (24 dic). Esta
      // acción cobra ella, así que el reembolso del manejador no la cubre.
      logger.warn(`accion ${nombre}: no se ha podido mandar: ${e.message}`);
      await devolver(jid, quien, pago, concepto).catch((x) => logger.unaVez('acciones: devolver', x));
      return sock.sendMessage(jid, { text: `No he podido mandar el gif.${notaSinCobro()}` }, { quoted: msg });
    }
    const tSubir = Date.now() - t1;

    // EL DESGLOSE, SOLO CUANDO TARDA. Sin esto, "va lento" no se puede
    // diagnosticar: traer el gif y subirlo a WhatsApp son dos problemas
    // distintos, con arreglos distintos, y el log decia solo el total.
    if (tTraer + tSubir > 1500) {
      const t = traido._t;
      const reparto = t ? ` [web ${t.api}, bajar ${t.bajar}, ffmpeg ${t.convertir}]` : '';
      logger.warn(`accion ${nombre}: ${tTraer + tSubir} ms (traer ${tTraer}${reparto}, subir ${tSubir}, `
        + `${Math.round(pesaDe(traido) / 1024)} KB, despensa ${despensa.get(claveDespensa(cat, nsfw, catNsfw))?.cola.length ?? 0})`);
    }

    // SE REPONE LO GASTADO, sin esperar. Va DESPUES de mandar el gif a
    // proposito: si fuera antes, el comando estaria esperando a que se prepare
    // el de la proxima vez, que es justo lo que se venia a quitar de en medio.
    reponerDespensa(cat, nsfw, catNsfw, claveDespensa(cat, nsfw, catNsfw));

    // EL ROAST VA EN OTRO MENSAJE. Pegarlo al caption lo convierte en pie de
    // foto: se lee como continuacion de la escena y no como paliza. Quien usa
    // el comando se lleva, delante del grupo, lo que dice de el usarlo. Al tier
    // dueño no: el bot no le falta al respeto al que lo administra.
    //
    // PERO NO EN TODAS. Una de cada cinco, y esa es la diferencia entre un
    // remate y una coletilla: un segundo mensaje debajo de CADA accion —y estos
    // se usan en rafaga, contra medio grupo— deja de leerse a las tres veces.
    // Espaciado, vuelve a ser lo que era, un corte que nadie esperaba.
    //
    // SOLO CUENTAN LAS QUE PUEDEN LLEVARLO. Las del tier dueño no suman: si
    // sumaran, sus acciones se comerian el turno de otro y el roast saldria
    // cada seis, cada ocho, o no saldria — y desde fuera pareceria roto.
    if (!isOwner(quien, msg.key.fromMe, groupMeta) && hayFrases(RX.ROAST_USUARIO)) {
      const n = (turnoRoast.get(jid) || 0) + 1;
      turnoRoast.set(jid, n % ROAST_CADA);
      if (n % ROAST_CADA === 0) {
        const remate = `_${pickFresh(roastDeAhora(), `${jid}|accion|remate`).replace(/%A/g, nA)}_`;
        await sock.sendMessage(jid, { text: remate, mentions: [quienCanon] }, { quoted: msg });
      }
    }
  };
}

// Solo se fabrica el handler de las que tienen frases. Las demas ni existen
// como funcion: quien pregunte por ellas se lleva un undefined, que es lo que
// el dispatcher y el menu miran para no ofrecerlas.
const comandos = {};
for (const nombre of ACTIVAS) comandos[nombre] = hazAccion(nombre);

// Del nombre ESCRITO a su accion: *!follar* y *!joder* son *!fuck*. Los alias
// no pueden colgar de una lista a mano que llame al canonico: se olvida uno y
// ese alias sale gratis o revienta.
//
// Y SIN FRASES, NADA. Una accion apagada no tiene handler: se sale en
// silencio, sin cobrar y sin contestar, igual que si el comando no se hubiera
// escrito nunca. Su nombre sigue reservado (ver RESERVADOS en messageHandler)
// para que ningun comando futuro se lo lleve por delante.
const ACCION_DE = {};
for (const n of ACTIVAS) for (const c of ACCIONES[n].cmds) ACCION_DE[c] = comandos[n];

async function ejecutarAccion(escrito, sock, msg, args, groupMeta) {
  const hacer = ACCION_DE[escrito];
  return hacer ? hacer(sock, msg, args, groupMeta) : undefined;
}

module.exports = { ACCIONES, ACTIVAS, ALIAS_ACTIVOS, ROAST_CADA, ejecutarAccion, calentarDespensa, _restaurarDespensa: restaurarDespensa, _guardarEnDespensa: guardarEnDespensa, _sacarDeDespensa: sacarDeDespensa, get _DESPENSA_DIR() { return DESPENSA_DIR; }, _usarDirectorio: (dir) => { DESPENSA_DIR = dir; }, _fondo: () => fondoEnCurso, _despensa: despensa, _traerAccion: traerAccion, _claveDespensa: claveDespensa, _yaSalio: yaSalio, _apuntarGif: apuntarGif, _gifsRecientes: gifsRecientes, _fuentesDe: fuentesDe, _FUENTES: FUENTES, _CATALOGO: CATALOGO, _apartadas: apartadas, _RECIENTES_POR_CAT: RECIENTES_POR_CAT, _direccionDe: direccionDe, _direccionDelGif: direccionDelGif, _DIBUJOS: DIBUJOS, _SERIES: SERIES, _diceLoQueSePide: diceLoQueSePide, _pedirDibujo: pedirDibujo, _PARTE_DIBUJOS: PARTE_DIBUJOS, ...comandos, _turnoRoast: turnoRoast, _ROAST_GRATIS: ROAST_GRATIS };
