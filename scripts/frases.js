#!/usr/bin/env node
// LAS FRASES BASURA: ocho defectos de escritura, medidos sobre todo el bot.
//
//   npm run frases                  resumen: cuantas hay de cada cosa y donde
//   npm run frases <familia>        solo esa familia, con su sitio y su texto
//   npm run frases <familia> --pool <trozo>   filtra por pool
//   npm run frases -- --techo      falla si alguna familia ha crecido
//                                 (el `--` es de npm: sin el no pasa la opcion)
//
// El dueño lo dijo asi: «todos los insultos del bot son analogias baratas, sin
// coherencia, estupidas y sin jugo real. Prefiero ataques directos y con
// coherencia». La primera vez busque solo la analogia y salieron 229 de 7.935,
// que no explicaba lo que el veia leyendo el chat. Buscando a fondo salieron
// seis defectos mas, y esos si suman. Este script los mide todos.
//
// `npm run analogias` es otra cosa: cuenta las lineas marcadas a mano con
// `// ANALOGIA`. Ese encargo esta cerrado y da cero; sigue de puerta por si
// alguna vuelve. Este de aqui no cuenta marcas: mide el texto.
//
// LO QUE BUSCA CADA FAMILIA
//
//   nadie      La frase no habla de nadie. Ni «tú», ni «te», ni un verbo en
//              segunda persona, ni el nombre, ni una coletilla que llame a
//              alguien. Es la version medible de lo que dijo el dueño: «se le
//              puede mandar a cualquiera del grupo sin cambiar una letra».
//              Fue la familia que explico !aura: 74 de las 120 frases del
//              antiguo `gain` no mencionaban a quien acababa de ganar.
//              Y es la que NINGUNA expresion regular de comparacion veia,
//              porque estas frases no comparan con «como» ni con «mas que»:
//              sueltan una imagen y se van. «Cafe de maquina: dos sorbos y a
//              cenicero.» No hay comparacion que cazar. No hay persona.
//
//   analogia   El chiste es el OBJETO, no la persona.
//              «Tu lealtad es como el wifi del vecino.»
//              Se le puede mandar a cualquiera del grupo sin cambiar una letra.
//              NO entra «como quien + verbo» (`besa como quien firma algo`):
//              ahi la comparacion describe una actitud, no sustituye al insulto.
//
//   coletilla  La frase es neutra y el insulto va pegado al final con una coma.
//              «El marcador no miente, pringado.»
//              Marcadas [cuerpo limpio] las que no llevan ni una palabra de
//              insulto fuera de la coletilla. Suelen ser las mejor escritas:
//              atacan describiendo, y el epiteto pegado detras sobra. En esas,
//              el arreglo entero es borrar la coma y lo que va despues.
//
//   eco        La frase abre repitiendo la etiqueta del comando.
//              En !rata: «Rata de manual...». Ya lo sabe: lo acaba de leer en
//              el titulo del mensaje. Gasta la apertura en no decir nada.
//
//   molde      Cuatro o mas frases del mismo pool empiezan igual, palabra por
//              palabra. Al usuario le llegan de una en una, pero el molde se
//              nota igual: el bot suena a plantilla rellenada.
//              No cuenta la apertura que lleva un placeholder (`%A besa…` en
//              un pool de besos) ni la que son solo conectores (`y se…` en un
//              pool de remates): ahi la repeticion la impone la gramatica, no
//              el que escribio. Solo cuentan las palabras que se eligieron.
//
//   enlatado   Un trozo de cinco palabras que se repite en cuatro frases o mas
//              de todo el bot. No es una frase parecida: es el mismo bloque
//              copiado. «la multa de los inutiles», en doce sitios.
//              Pide dos palabras con contenido dentro del trozo: `el aura de
//              %V y` sale doce veces tambien, pero eso es el TEMA de un pool
//              de robos, no un bloque copiado.
//
//   roto       Daño mecanico de alguna edicion masiva anterior: oracion que
//              empieza en minuscula despues de punto, o un bloque de seis
//              palabras pegado dos veces dentro de la misma frase. A cinco
//              palabras el filtro empezaba a cazar paralelismos buscados
//              («Con la mitad de tu potencial… Con la mitad de tu pereza»),
//              que son de lo mejor que hay escrito aqui.
//
//   signo      Raya larga o punto y coma. Nadie escribe eso en un grupo de
//              WhatsApp, y delata que la frase no la ha escrito una persona.
//              El arreglo es un punto. Lo decia la guia y no lo miraba nadie:
//              el 24 dic quedaban 20 frases con punto y coma.
'use strict';

const fs = require('fs');
const path = require('path');

const D = path.join(__dirname, '../src/data');
const args = process.argv.slice(2);
const FAMILIAS = ['nadie', 'analogia', 'coletilla', 'eco', 'molde', 'enlatado', 'roto', 'signo'];
const soloFam = args.find((a) => FAMILIAS.includes(a)) || null;
const iPool = args.indexOf('--pool');
const soloPool = iPool >= 0 ? args[iPool + 1] : null;
const TECHO_MODO = args.includes('--techo');
const POOLS_MODO = args.includes('--pools');

// El techo es la foto del dia que se midio esto. No es un objetivo: es un
// tope. Reescribir un pool tiene que BAJAR estos numeros; si alguno sube,
// alguien acaba de meter frases con el mismo defecto que veniamos a quitar.
// Cuando bajen de verdad, se bajan aqui tambien y el techo se queda apretado.
//
// Bajado con el recorte de los tramos de porcentaje y de !rizz a 25/10/10, que
// se quedo con las mejores frases y dejo fuera la mayoria de los defectos.
// Enlatado estaba en 517 con el techo en 410, o sea en rojo: ahora 257.
//
// Y SUBIDO DESPUES, SIN QUE HAYA ENTRADO NI UNA FRASE MALA. El informe miraba
// 6.208 frases y el bot tiene 8.084: se dejaba fuera los pools que viven en
// src/commands/ (veredictos de !ship, tramos de !iq, contadores, !mog, !duel,
// gainPobre y gainRico) y los avisos de !kick. Y la coletilla se buscaba en el
// texto con tildes contra una lista sin ellas, asi que «, cabrón.» o
// «, inútil.» no casaban nunca: contaba 169 y son 601. La foto de abajo es la
// primera que mira el bot entero.
//
// Bajado el 8 oct 2026, despues de reescribir en el sitio las 1.066 frases
// marcadas ese dia (humor soso y palabra que no se dice, sin las 5 de muestra
// del dueño). Misma foto: el numero de ahora, no una meta.
// Y otra vez el mismo dia, al acortar los avisos y el aura que no cabian en
// la capa 26: nadie 515, enlatado 228. El resto no se movio.
// Y al quitar el apelativo (pequeña, mi niña y el resto): enlatado 224.
// Y al quitar el dedo/pantalla del cooldown y de los avisos: nadie 511, coletilla 89.
// Y al quitar el dedo/pantalla de los rankings de !count: nadie 508.
// Y al quitar los cierres de pantalla en percent: nadie 507, enlatado 218.
// Y al quitar el dedo y el móvil de !vs, fantasmas y la purga: enlatado 217.
// Y al quitar el dedo y la pantalla de iq, relevance, aura, robo, casino,
// rencor, racha, kick, antilink, duel y el gif: nadie 502, enlatado 212.
// Y el 9 oct, al revisar las de Grok contra el suelo de oro: de sus mil
// reescrituras se quedaron las que golpeaban, el resto volvio a la de antes o
// se reescribio. Los numeros de arriba eran una meta que nunca se midio entera
// (nadie 502 con 520 dentro): esta es la foto real, y aun asi por debajo de
// lo que habia antes de Grok en todas las familias.
// Y el 14 oct, al afilar el aviso de «Solo admins» y sus cierres (cuatro
// empezaban por «Ese comando» y varios no le hablaban a nadie): nadie 483,
// molde 151.
// Y el 17 oct, con los avisos del spam de texto (entran sin ningún defecto):
// nadie 482.
// Y el 18 oct, al quitarle el veneno a lo que se le dice a la peña activa
// (rachas, bonos, relevancia alta, duelos ajustados, podio): nadie 479,
// coletilla 89.
// Y el 20 oct, en la revisión a fondo: 68 coletillas con el insulto metido en
// el golpe (quedan las de los avisos de !kick, que cierran con «Fuera, X.», los
// piropos, «Hoy cenas, muerto de hambre.», «Borrado, gilipoyas.» y el roast
// del dueño) y tres ecos fuera: nadie 477, coletilla 21, eco 1. Y los
// arranques calcados de ocho pools (el aviso del privado, las amenazas a los
// fantasmas, el bote, la ganzúa, el inventario, la caja, la mesa y la subida de
// los ricos), a tres como mucho por pool: nadie 476, molde 96. Y en la
// segunda pasada, el ship perfecto, el remate del robo fallido, la bio vacía,
// el admin de recados, los cierres del sorteo y un «En privado» que yo mismo
// había repetido: molde 66.
// Y en la tercera pasada: el detector no conocía muchas formas de segunda
// persona (tuyo, vais, irías, llévalo…) ni el vocativo a media frase, y 78
// frases de !ship, !iq, saldo, esperas y !aura pasan a hablarle a la persona:
// nadie 245. La coletilla SUBE a 23, y no por frases malas: son dos de los
// ejemplos del dueño en !aura, marcados intocables, que la revisión a fondo
// había reescrito. Vuelven tal cual y el check los vigila.
// Y el mismo día, al quitarle el género al podio de !count: los dos «rotos»
// de !mog eran paralelos a propósito, pero uno tenía «a quien todos quieren
// hablar»; y el eco de !ganador abría con su propia etiqueta. Eco 0, roto 0,
// nadie 244.
// Y el 21 oct, con las comisiones del banco: «Guardado. Miedo con forma de
// candado.» pasa a hablarle a quien guarda. Nadie 243.
// Y el 23 oct, al reescribir los avisos de !kick: ya no cierran en «Fuera, X.».
// Coletilla 7. Quedan aura, el roast del dueño, «Borrado, gilipoyas.» y los piropos.
// Y el 1 nov, al reescribir lo soso (el cartel de la diana, «esto es de
// grupo», el cierre de «no tienes acceso» y el «habla más» del aura): nadie 232.
// Y el 13 nov, en el barrido de lo cursi y lo que no se entendía (222
// frases reescritas en el sitio): nadie 228, molde 65, enlatado 122.
// El 16 nov, con el doble sentido estilo Rockstar, bajó a nadie 217, coletilla
// 6, enlatado 113. Y el 20 nov el dueño lo hizo deshacer («solo parecen frases
// de pajero, mal hechas y sin humor ni gracia»): las frases vuelven a las de
// antes, y el techo con ellas.
// Ese mismo 20 nov, al fortalecer las frases de dinámicas (aura, apuesta,
// robo, esperas, duelo, rencor, tienda, bote, banco y cobro), con el taco
// solo donde suena natural: nadie 188, analogía 3, enlatado 120.
// El 21 nov, cuando el bot dejó de escudarse en «el grupo» («el grupo ha
// decidido», «el grupo te ha visto») y pasó a decirlo él: enlatado 116.
// El 24 dic, al cambiar las que no se entendían (casi todas de !gay, !femboy y
// !maricon) y los puntos y coma: nadie 187, y signo entra en cero.
// El 26 dic, con el repaso de todas las frases del bot (dueño: «reescribe lo que
// parezca IA»): coletilla 5, molde 40, enlatado 55.
// Y ese mismo día los piropos vuelven a ser los de antes del repaso (dueño:
// «las has dañado»), y el techo con ellos: coletilla 7, molde 54, enlatado 59. Y las de
// !rizz y !wingman, que el dueño también quiso como antes: enlatado 63.
const TECHO = { nadie: 185, analogia: 2, coletilla: 7, eco: 0, molde: 54, enlatado: 63, roto: 0, signo: 0 };

// ─── corpus ────────────────────────────────────────────────────────────────
const vistos = new Set();
const pools = [];

// LOS POOLS QUE VIVEN EN src/commands/ Y src/utils/, leídos del texto.
//
// Hacer `require` de esos ficheros arrastraría medio bot, así que se leen como
// los lee `npm run progreso`: una lista empieza en `NOMBRE = [`, `clave: [` o
// `return [`, cada frase va en su línea y la lista acaba en `]`. Antes solo se
// miraban cinco pools de `aura.js`, y por nombre: `gainPobre` y `gainRico` se
// quedaron fuera el día que `gain` se partió en dos, y con ellos los veredictos
// de `!ship`, los tramos de `!iq`, `!mog`, `!duel`, los contadores y el resto
// de pools que siguen dentro de un comando. Casi dos mil frases que el grupo
// lee y que este informe no veía.
const CADENA = /^\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1\s*,?\s*(?:\/\/.*)?$/;
function poolsDeTexto(rel) {
  const lineas = fs.readFileSync(path.join(__dirname, '..', rel), 'utf8').split('\n');
  const base = path.basename(rel, '.js');
  const pila = [];
  let funcion = null;
  let actual = null;
  let anonimas = 0;
  let padre = null;
  const cerrar = () => {
    if (actual && actual.frases.length >= 2) {
      const media = actual.frases.reduce((a, t) => a + t.length, 0) / actual.frases.length;
      if (media >= 22 && actual.frases.some((t) => / \S+ /.test(t))) pools.push(actual);
    }
    actual = null;
  };
  for (const l of lineas) {
    const fn = /^(?:async\s+)?function\s+([A-Za-z_]\w*)/.exec(l);
    if (fn) { funcion = fn[1]; anonimas = 0; }
    const obj = /^\s*(?:(?:const|let|var)\s+([A-Za-z_]\w*)\s*=|([A-Za-z_]\w*)\s*:)\s*\{\s*$/.exec(l);
    if (obj && !actual) { pila.push(obj[1] || obj[2]); continue; }
    const lista = /^\s*(?:(?:const|let|var)\s+([A-Za-z_]\w*)\s*=|([A-Za-z_]\w*)\s*:|(return))\s*\[\s*$/.exec(l);
    if (lista) {
      cerrar();
      const nombre = lista[3] ? `${funcion || 'anonima'}()#${++anonimas}` : [...pila, lista[1] || lista[2]].join('.');
      actual = { pool: `${base}:${nombre}`, frases: [] };
      padre = { nombre, hijas: 0 };
      continue;
    }
    // Una lista de listas (los contadores guardan una por puesto del ranking):
    // cada `[` suelto abre una hija de la última lista con nombre.
    if (/^\s*\[\s*$/.test(l) && padre && (!actual || !actual.frases.length)) {
      actual = { pool: `${base}:${padre.nombre}[${padre.hijas++}]`, frases: [] };
      continue;
    }
    if (actual) {
      if (/^\s*\][,;)]?\s*$/.test(l)) { cerrar(); continue; }
      const m = CADENA.exec(l);
      if (m) actual.frases.push(m[2].replace(/\\(['"`\\])/g, '$1').replace(/\\n/g, '\n'));
      continue;
    }
    if (/^\s*\}[,;]?\s*$/.test(l) && pila.length) pila.pop();
  }
  cerrar();
}
for (const dir of ['src/commands', 'src/utils']) {
  for (const f of fs.readdirSync(path.join(__dirname, '..', dir)).filter((x) => x.endsWith('.js')).sort()) {
    poolsDeTexto(`${dir}/${f}`);
  }
}
for (const f of fs.readdirSync(D).filter((x) => x.endsWith('.js'))) {
  let mod;
  try { mod = require(path.join(D, f)); } catch { continue; }
  const rec = (o, ruta, d) => {
    if (d > 3) return;
    if (Array.isArray(o) && o.length && o.every((x) => typeof x === 'string')) {
      // percentLabels reexporta los arrays de fidelityPhrases: contarlos dos
      // veces doblaria el problema en el informe.
      if (vistos.has(o)) return;
      vistos.add(o);
      pools.push({ pool: `${f.replace('.js', '')}:${ruta}`, frases: o });
      return;
    }
    // Listas de objetos con texto dentro, como los avisos de !kick: cada uno
    // trae su versión para una persona y para varias. Cada clave es un pool.
    if (Array.isArray(o) && o.length && o.every((x) => x && typeof x === 'object' && !Array.isArray(x)
      && Object.values(x).every((v) => typeof v === 'string'))) {
      for (const k of Object.keys(o[0])) {
        pools.push({ pool: `${f.replace('.js', '')}:${ruta}.${k}`, frases: o.map((x) => x[k]).filter((v) => typeof v === 'string') });
      }
      return;
    }
    if (o && typeof o === 'object') for (const k of Object.keys(o)) rec(o[k], ruta ? `${ruta}.${k}` : k, d + 1);
  };
  rec(mod, '', 0);
}

const pelado = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const palabras = (s) => pelado(s).replace(/[^a-z0-9%\s]/g, ' ').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);

// ─── familia: analogia ─────────────────────────────────────────────────────
const ANALOGIA = [
  /\b(?:m[áa]s|menos)\s+[\wáéíóúñ]+\s+que\s+(?:un|una|el|la|los|las)\s+[\wáéíóúñ]/i,
  /\btien(?:es|e)\s+m[áa]s\s+[\wáéíóúñ]+\s+que\s+(?:un|una|el|la|los|las)?\s*[\wáéíóúñ]/i,
  /\b(?:es|eres|son|sois)\s+como\s+(?:un|una|el|la|los|las)\s+[\wáéíóúñ]/i,
  /\btan\s+[\wáéíóúñ]+\s+como\s+(?:un|una|el|la)\s+[\wáéíóúñ]/i,
  /\bsi\s+[^.]{0,45}\bfuera[ns]?\b[^.]{0,45}\bser[íi]as\b/i,
];

// ─── familia: coletilla ────────────────────────────────────────────────────
// Medida sobre el propio corpus: son las que aparecen pegadas al final cuatro
// veces o mas. No entra «joder» ni «hostia», que ahi son interjeccion.
const EPITETOS = [
  'cabron', 'cabrona', 'gilipoyas', 'pringado', 'pringada', 'inutil', 'puto inutil',
  'patetico', 'patetica', 'basura', 'fracasado', 'fracasada', 'don nadie', 'mierda',
  'asco', 'muerto de hambre', 'desperdicio', 'ridiculo', 'ridicula', 'cutre', 'guarra',
  'guarro', 'puto guarro', 'cabronazo', 'perdedor', 'perdedora', 'cobarde', 'parasito',
  'el cabron', 'el muy imbecil', 'imbecil', 'subnormal', 'payaso', 'payasa', 'mamon',
];
const rxColetilla = new RegExp(`,\\s*(?:${EPITETOS.map((e) => e.replace(/ /g, '\\s+')).join('|')})\\s*[.!]?\\s*$`, 'i');
// Vocabulario de ataque: si el resto de la frase no tiene NADA de esto, el
// insulto entero es la coletilla.
const ATAQUE = /\b(?:mierd|puta|puto|puti|joder|jodid|asco|asquer|patet|pring|inutil|fracas|ridicul|basura|cutre|imbecil|gilipoll|cabron|idiot|tont|est[úu]pid|penos|lament|misera|verguenz|verg[üu]enz|humill|pierde|perde|fall|cag|torpe|blando|cobard|nadie te|no vale|vac[íi]o|triste|pobre|desperdic|sobra|repugn|nefast|desastr|fea|feo|gorda|gordo|rata|guarr|zorra|parasit)/i;

// ─── familia: nadie ────────────────────────────────────────────────────────
// Segunda persona por cualquier via: pronombre, posesivo, verbo conjugado en
// -as/-es/-aste/-iste, placeholder de nombre, o un epiteto en vocativo.
// Se prueba contra el texto SIN tildes (`pelado`), y por un motivo concreto:
// en JavaScript `ú` no es caracter de palabra, asi que `\bt[úu]\b` no casa con
// «Tú machacas» —el limite final no existe— y la familia entera se llenaba de
// falsos positivos. Sin tildes, `\btu\b` casa y ya no miente.
// Los huecos de persona son los del contrato (scripts/placeholders.js): %A,
// %V, %N, %W y %L, %M en !mog y en los avisos de !kick, y [nombre]. Y quien
// habla a dos (!ship, !duel) lo hace en plural: «sois», «os», «vuestro».
const PERSONA = new RegExp(
  '%[avndwlm]\\b|\\[nombre\\]|\\$\\{'
  + '|\\b(?:tu|tus|te|ti|contigo|usted|ustedes|vosotros|vosotras|os|sois|vuestr[oa]s?)\\b'
  + '|\\b\\w{3,}(?:ais|eis)\\b'
  + '|\\b(?:eres|estas|tienes|vas|has|habias|puedes|sabes|quieres|sigues|acabas|vienes'
  + '|haces|dices|llevas|pareces|mereces|necesitas|crees|vives|sales|pides|miras|buscas'
  + '|juegas|apuestas|aprende|relaja|mira|cuenta|deja|para|vete|calla)\\b'
  // LAS QUE SE LE ESCAPABAN (20 oct): segunda persona que el detector no
  // conocía, sacada de las propias frases marcadas. Con ellas, «cada mensaje
  // tuyo» o «Vais a discutir» ya no cuentan como frases que no hablan a nadie.
  // Lista a mano y no por terminación: «ganas», «cuentas» o «tonterías» son
  // también sustantivos, y una regla por terminación las daría por buenas.
  + '|\\b(?:tuyo|tuya|tuyos|tuyas|vais|compartis|seguis|juntaros'
  + '|llegas|escribes|vuelves|hablas|pones|pagas|cambias|llamas|entras|mandas|aguantas|pegas|cenas|subes'
  + '|pierdes|piensas|entiendes|borras|preguntas|arriesgas|picas|generas|consigues|gastas|compras|atinas'
  + '|tocas|confirmas|robas|compartes|confundes|gritas|opinas|tomas|cometes|terminas|corriges|sueltas'
  + '|relees|dejas|firmas|entregas|evitas|levantas|disfrutas|eliges|hueles|cancelas|prometes|sostienes'
  + '|anuncias|friegas|follas|arreglas|lloras|abres|cruzas|contestas|callas|empeoras|das|ves'
  + '|estarias|irias|sacarias|celebrarias|guardarias|pondrias|podrias|podias|querias|estabas|quisieras'
  + '|siguieras|tendras|puedas|tengas|respondas|abras|pegues|toques|apuntes'
  + '|debes|verte|haberte|decirte|decirtelo|callate|mirate|enmarcate|comprate'
  + '|pruebalo|llevalo|sacalo|ahorrate|apanatelas|compruebalo|enmarcalo|canjealos'
  + '|buscate|rebatirte|mirarte|asumelo|robad|atracas|follaros|intentes|salis|rozas'
  // Las del 25 dic: el plural de vosotros y las que salieron al releerlo todo.
  + '|escribis|abris|dais|contad|escribid|decidid|borrad|guardad|dejad|dormid|disfrutadlo|hablad'
  + '|conviertes|caes|insultas|sacabas|sacas|votas|apareces|echas|cuelgalo|sientate|denunciame'
  + '|sepas|revientes|pillarte|ibas|bajad|recordad|sacad|poned|escuchad)\\b'
  + '|\\b\\w+(?:aste|iste)\\b'
  // El vocativo le habla a la persona esté donde esté: al final («…, cabrón.»),
  // en medio («…, imbécil: no sale más botín») o abriendo («Cabrón, …»).
  + `|(?:,|^)\\s*(?:${EPITETOS.map((e) => e.replace(/ /g, '\\s+')).join('|')})\\s*(?:[,:;.!?]|$)`);

// ─── familia: eco ──────────────────────────────────────────────────────────
// Para los pools que llevan el nombre del comando (`rata.high`), mirar si la
// frase abre repitiendo esa misma palabra.
const RAIZ = { inutil: 'inutil', rata: 'rata', puta: 'put', guarra: 'guarr', simp: 'simp', incel: 'incel', friki: 'frik', cerdo: 'cerd', perdedor: 'perdedor', ganador: 'ganador', fea: 'fe', gorda: 'gord', linda: 'lind', lindo: 'lind', sexy: 'sexy', crack: 'crack', maricon: 'maric', femboy: 'femboy', feminidad: 'femenin', masculinidad: 'masculin', gay: 'gay', virgen: 'virgen', pobre: 'pobre' };

// Una apertura solo cuenta como molde si la eligio quien escribio: ni
// placeholder ni conectores sueltos.
const VACIAS = new Set(['y', 'e', 'o', 'u', 'pero', 'que', 'si', 'no', 'ni', 'ya', 'se', 'le', 'les', 'la', 'el', 'lo', 'los', 'las', 'un', 'una', 'de', 'del', 'al', 'a', 'en', 'con', 'por', 'para', 'su', 'tu', 'mi', 'es', 'te', 'me', 'hay', 'cuando', 'como', 'mas', 'muy', 'esa', 'ese', 'esta', 'este']);
const aperturaDe = (w) => {
  if (w.length < 2) return null;
  const k = w.slice(0, 2);
  if (k.some((x) => x.startsWith('%'))) return null;
  if (k.every((x) => VACIAS.has(x))) return null;
  return k.join(' ');
};

// `npm run frases -- --pools`: la lista de lo que se revisa, para ver que no
// falta nada.
if (POOLS_MODO) {
  for (const p of pools) console.log(`${String(p.frases.length).padStart(5)}  ${p.pool}`);
  console.log(`${pools.length} pools, ${pools.reduce((a, p) => a + p.frases.length, 0)} frases`);
  process.exit(0);
}

// ─── indices que necesitan ver todo el corpus ──────────────────────────────
const aperturas = new Map();     // pool → Map(2 palabras → veces)
const enlatados = new Map();     // 5-grama → nº de frases distintas
for (const p of pools) {
  const m = new Map();
  for (const t of p.frases) {
    const w = palabras(t);
    const k = aperturaDe(w);
    if (k) m.set(k, (m.get(k) || 0) + 1);
    const seen = new Set();
    for (let i = 0; i + 5 <= w.length; i++) {
      const trozo = w.slice(i, i + 5);
      if (trozo.filter((x) => !x.startsWith('%') && !VACIAS.has(x)).length < 2) continue;
      const g = trozo.join(' ');
      if (seen.has(g)) continue;
      seen.add(g);
      enlatados.set(g, (enlatados.get(g) || 0) + 1);
    }
  }
  aperturas.set(p.pool, m);
}

// ─── clasificacion ─────────────────────────────────────────────────────────
const hallazgos = [];
const tam = {};
for (const p of pools) {
  tam[p.pool] = p.frases.length;
  const etiqueta = p.pool.startsWith('percentLabels:') ? RAIZ[p.pool.split(':')[1].split('.')[0]] : null;
  const ap = aperturas.get(p.pool);
  p.frases.forEach((t, i) => {
    const add = (familia, nota) => hallazgos.push({ familia, pool: p.pool, i, texto: t, nota });
    const w = palabras(t);

    if (!PERSONA.test(pelado(t))) add('nadie', '');

    if (ANALOGIA.some((rx) => rx.test(t))) add('analogia', '');

    // Sin tildes, como `nadie`: la lista de epítetos va sin ellas, y contra el
    // texto tal cual «, cabrón.», «, inútil.» o «, patético.» no casaban nunca.
    // El informe contaba 169 coletillas y se dejaba fuera las más repetidas.
    const col = pelado(t).match(rxColetilla);
    if (col) {
      const cuerpo = pelado(t).slice(0, col.index);
      add('coletilla', ATAQUE.test(cuerpo) ? '' : '[cuerpo limpio]');
    }

    if (etiqueta && w.slice(0, 3).some((x) => x.startsWith(etiqueta))) add('eco', '');

    const abre = aperturaDe(w);
    if (abre && (ap.get(abre) || 0) >= 4) add('molde', `«${abre}…» ×${ap.get(abre)}`);

    let lata = null;
    for (let k = 0; k + 5 <= w.length && !lata; k++) {
      const g = w.slice(k, k + 5).join(' ');
      if ((enlatados.get(g) || 0) >= 4) lata = g;
    }
    if (lata) add('enlatado', `«${lata}» ×${enlatados.get(lata)}`);

    let roto = null;
    if (/[^.]\.\s+[a-záéíóúüñ]/.test(t)) roto = 'minúscula tras punto';
    if (!roto) {
      for (let L = 8; L >= 6 && !roto; L--) {
        const vis = new Map();
        for (let k = 0; k + L <= w.length; k++) {
          const g = w.slice(k, k + L).join(' ');
          if (vis.has(g) && k - vis.get(g) >= L) { roto = `«${g}» dos veces`; break; }
          if (!vis.has(g)) vis.set(g, k);
        }
      }
    }
    if (roto) add('roto', roto);

    if (/[—–;]/.test(t)) add('signo', '');
  });
}

// ─── informe ───────────────────────────────────────────────────────────────
const TOTAL = pools.reduce((a, b) => a + b.frases.length, 0);
const TITULOS = {
  nadie: 'la frase no menciona a la persona: vale para cualquiera',
  analogia: 'el chiste es el objeto, no la persona',
  coletilla: 'frase neutra + insulto pegado con una coma',
  eco: 'abre repitiendo la etiqueta del comando',
  molde: 'cuatro o más del pool empiezan igual',
  enlatado: 'el mismo bloque de 5 palabras en 4 frases o más',
  roto: 'daño mecánico de una edición anterior',
  signo: 'raya larga o punto y coma: nadie los escribe en WhatsApp',
};

if (TECHO_MODO) {
  let mal = 0;
  for (const f of FAMILIAS) {
    const n = hallazgos.filter((h) => h.familia === f).length;
    const t = TECHO[f];
    if (n > t) { console.log(`  ✗ ${f}: ${n} (el techo era ${t}, han entrado ${n - t})`); mal++; } else if (n < t) console.log(`  · ${f}: ${n} (bajó ${t - n}; baja el techo en scripts/frases.js)`);
  }
  if (mal) { console.log('\nHan entrado frases con defectos que ya estaban catalogados.'); process.exit(1); }
  console.log('  ✓ ninguna familia ha crecido');
  process.exit(0);
}

if (!soloFam) {
  console.log('\n──────────────────────────────────────────────────────────────────────');
  console.log(`FRASES BASURA — ${TOTAL} frases revisadas en ${pools.length} pools`);
  console.log('──────────────────────────────────────────────────────────────────────\n');
  const tocadas = new Set();
  for (const f of FAMILIAS) {
    const x = hallazgos.filter((h) => h.familia === f);
    x.forEach((h) => tocadas.add(`${h.pool}#${h.i}`));
    const pc = Math.round((x.length * 100) / TOTAL);
    console.log(`${f.padEnd(11)}${String(x.length).padStart(5)}  ${String(`${pc}%`).padStart(4)}   ${TITULOS[f]}`);
  }
  console.log(`\n${tocadas.size} frases distintas tienen al menos un defecto: el ${Math.round((tocadas.size * 100) / TOTAL)} % del bot.\n`);

  console.log('DÓNDE SE CONCENTRA (pools con 30 % o más de sus frases tocadas)\n');
  const porPool = {};
  for (const h of hallazgos) (porPool[h.pool] = porPool[h.pool] || new Set()).add(h.i);
  const filas = Object.entries(porPool)
    .map(([k, v]) => [k, v.size, tam[k], Math.round((v.size * 100) / tam[k])])
    .filter(([, , n, pc]) => pc >= 30 && n >= 20)
    .sort((a, b) => b[3] - a[3] || b[1] - a[1]);
  console.log('pool'.padEnd(36) + 'tocadas  pool     %');
  for (const [k, v, n, pc] of filas) {
    console.log(k.padEnd(36) + String(v).padStart(5) + String(n).padStart(7) + String(`${pc}%`).padStart(7));
  }
  console.log(`\n(npm run frases <familia> para verlas: ${FAMILIAS.join(', ')})\n`);
} else {
  let x = hallazgos.filter((h) => h.familia === soloFam);
  if (soloPool) x = x.filter((h) => h.pool.includes(soloPool));
  console.log(`\n═══ ${soloFam.toUpperCase()} — ${TITULOS[soloFam]} — ${x.length} frases ═══\n`);
  let pool = null;
  for (const h of x.sort((a, b) => a.pool.localeCompare(b.pool) || a.i - b.i)) {
    if (h.pool !== pool) { pool = h.pool; console.log(`\n─── ${pool} ───`); }
    console.log(`  [${String(h.i).padStart(3)}]${h.nota ? ` ${h.nota}` : ''} ${h.texto}`);
  }
  console.log();
}
