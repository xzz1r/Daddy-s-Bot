'use strict';

// `!tt`, `!ig`, `!pin` — el vídeo que alguien pega, sin marca de agua.
//
// TRES COMANDOS Y NO UNO, por decisión del dueño: son tres plataformas
// distintas y se piden distinto. Lo que comparten —cobrar, bajar, mandar desde
// disco, borrar y devolver el aura si no llega nada— vive en `hazRed` y se
// escribe una vez; lo único propio de cada uno es su nombre y su enlace.
//
// El motor está en utils/redes.js, con el porqué de cada decisión: no se
// reencoda, no se carga en memoria y no se guarda nada.

const fs = require('fs-extra');
const { traer, buscar, buscarVarios, enlaceDe, plataformaDe, esPerfil, hayComoTraer, datosDeGif, prepararGif, PLATAFORMAS } = require('../utils/redes');
const { getSender, canonicalJid } = require('../utils/wa');
const { cobrar, devolver, textoSinSaldo, notaSinCobro, SIN_SERVICIO } = require('../utils/auraCobro');
const logger = require('../utils/logger');
const progreso = require('../utils/progreso');
const miniatura = require('../utils/miniatura');

// UN ENLACE CADA OCHO SEGUNDOS POR PERSONA. No es por el precio —el aura ya
// frena eso— sino por los dos huecos de descarga que hay para todo el bot: sin
// esto, alguien pegando cinco enlaces seguidos deja a los demás sin `!play` y
// sin acciones mientras duran. Es el mismo freno que ya tenía !play.
const ESPERA_MS = 8000;
const MAX_RECORDADOS = 2000;
const ultimoUso = new Map();

// ─── MIRAR NO ES MARCAR ─────────────────────────────────────────────────────
//
// Esto hacia las dos cosas de golpe, y marcaba AL ENTRAR AL COMANDO. O sea que
// un *!tt* con un enlace roto, o de alguien sin aura, fallaba al instante y
// dejaba a esa persona ocho segundos castigada sin haber ocupado nada. El freno
// existe para que uno no acapare los dos huecos de descarga; quien no llega a
// usar ninguno no tiene por que esperar a nada.
//
// Ahora se mira aqui y se marca abajo, justo antes de ponerse a bajar, que es
// cuando de verdad se ocupa el hueco.
function cuantoFalta(jid) {
  const antes = ultimoUso.get(canonicalJid(jid));
  if (!antes) return 0;
  const va = Date.now() - antes;
  return va < ESPERA_MS ? ESPERA_MS - va : 0;
}

function marcarUso(jid) {
  const k = canonicalJid(jid);
  if (ultimoUso.size >= MAX_RECORDADOS && !ultimoUso.has(k)) {
    ultimoUso.delete(ultimoUso.keys().next().value);
  }
  ultimoUso.set(k, Date.now());
}

// Y DESHACERLO. Si la cola estaba llena, no se llego a ocupar ningun hueco: el
// comando se quedo en la puerta. Cobrarle a esa persona ocho segundos de espera
// es el mismo fallo que marcar al entrar, solo que un poco mas abajo.
function olvidarUso(jid) {
  ultimoUso.delete(canonicalJid(jid));
}

// ─── *!next*: OTRO RESULTADO DE LA MISMA BUSQUEDA ───────────────────────────
//
// Lo pidio el dueño: «viene bien que al responderle a la imagen que el bot haya
// enviado, se le ponga /next, y ponga otro resultado de la misma busqueda».
//
// La busqueda se recuerda por el ID DEL MENSAJE QUE MANDO EL BOT, no por
// persona ni por grupo. Es lo que hace que funcione con varias busquedas vivas
// a la vez: en un grupo donde tres han pedido tres cosas distintas, cada *!next*
// continua la que tiene delante, porque se responde a UNA imagen concreta.
//
// Y encadena: el resultado de un *!next* se apunta igual, asi que se puede
// seguir dandole a la ultima imagen indefinidamente.
//
// Se guarda la lista ya ranqueada (huellas y URLs, no las fotos). *!next*
// baja al siguiente de ESA lista en vez de volver a preguntar a Pinterest
// y que el orden cambie. Las fotos no viven aqui: se bajan al mandarlas y
// se borran igual que siempre.
const MAX_BUSQUEDAS = 500;
const busquedas = new Map();   // id del mensaje del bot -> { consulta, jid, pines }

function recordarBusqueda(id, jid, consulta, pines) {
  if (!id) return;
  if (busquedas.size >= MAX_BUSQUEDAS) busquedas.delete(busquedas.keys().next().value);
  busquedas.set(id, {
    consulta,
    jid,
    pines: Array.isArray(pines) && pines.length ? pines : undefined,
  });
}

function busquedaCitada(msg) {
  const ctx = msg.message?.extendedTextMessage?.contextInfo;
  const id = ctx?.stanzaId;
  if (!id) return null;
  const v = busquedas.get(id);
  // Del mismo grupo: un id de otro chat no continua aqui.
  if (!v || v.jid !== msg.key.remoteJid) return null;
  return v;
}

// ─── CUANTAS FOTOS MANDA UN *!pin* ──────────────────────────────────────────
//
// Cinco. El dueño lo vio en otros bots —«envian mas de 10 fotos al mismo
// tiempo»— y eligio cinco a proposito: «para que no sea mucho spam».
//
// Solo la BUSQUEDA manda varias. *!next* sigue dando una —«otra» es una, no
// otras cinco— y un enlace concreto trae lo que hay en ese enlace y ya.
const FOTOS_POR_PIN = 5;
// WhatsApp corta los pies largos con un «ver más» y un tuit puede llevar cuatro
// mil caracteres. Por encima de esto el pie deja de ser un pie.
const TOPE_PIE = 900;
// Un tuit de solo texto va en su propio mensaje, sin «ver más» que esconda el
// pie de una foto: cabe un post largo entero. X deja hasta 25.000 caracteres a
// algunas cuentas, y un mensaje de WhatsApp pasa de 65.000 (4 dic, el dueño:
// «no sale completo el tuit»; con 6.000 los más largos seguían cortados).
const TOPE_TEXTO_TUIT = 25000;
// Ver la nota del envio en hazRed.
const SUBIDA_PARADA_MS = 60000;

async function hazRed(sock, msg, args, groupMeta, plataforma, consultaDada = null, pinesDados = null) {
  const jid = msg.key.remoteJid;
  const nombre = PLATAFORMAS[plataforma].nombre;
  const texto = args.join(' ');

  // SIN ENLACE NO SE COBRA. Cobrar y después decir "pon un enlace" es cobrar
  // por un rechazo, que es lo mismo que ya se corrigió en las acciones.
  const url = enlaceDe(texto, plataforma);

  // ─── *!pin* TAMBIÉN BUSCA, QUE ES PARA LO QUE SE USA ──────────────────────
  //
  // Lo pidió el dueño después de que una del grupo, que usa otros bots, dijera
  // que «el comando pin es para que pongas pin y el nombre de lo que quieras
  // buscar, no el enlace». Y es lo natural: a Pinterest se va a buscar cosas,
  // no a abrir un pin que ya tienes delante.
  //
  // El enlace no se toca: son dos usos del mismo comando y se distinguen solos
  // —si detrás hay una dirección de Pinterest se trae ese pin, y si hay texto
  // se busca—, así que nadie pierde lo que ya sabía escribir.
  //
  // Y NO SE LE CUELA UN ENLACE DE OTRA RED COMO BÚSQUEDA. Quien pega un TikTok
  // en *!pin* se ha equivocado de comando; buscar «https://vt.tiktok.com/…» en
  // Pinterest sería contestarle cualquier cosa en vez de decírselo.
  const otra = plataformaDe(texto);
  const busqueda = consultaDada || (!url && plataforma === 'pinterest' && texto.trim() && !otra
    ? texto.trim()
    : null);

  if (!url && !busqueda) {
    // Y si pegó uno de OTRA red, se le dice cuál era el suyo en vez de un "uso:"
    // genérico: el error casi siempre es ese, no el de no poner nada.
    const aviso = otra && otra !== plataforma
      ? `Ese enlace es de ${PLATAFORMAS[otra].nombre}. Aquí va el de ${nombre}.`
      : plataforma === 'pinterest'
        ? `Escribe qué buscar detrás del comando, o pega el enlace de ${nombre}.`
        : `Pega el enlace de ${nombre} detrás del comando.`;
    // SIN_SERVICIO PARA QUE EL COBRO SE DESHAGA. El cobro de `redes` es central
    // y ocurre ANTES de llegar aqui, asi que escribir *!ig* a secas —o pegar un
    // enlace de otra red— costaba 50 de aura por leer un «pega el enlace».
    // Devolver un mensaje cualquiera no lo deshace; este centinela si.
    await sock.sendMessage(jid, { text: aviso }, { quoted: msg });
    return SIN_SERVICIO;
  }

  // UN PERFIL NO SE INTENTA. Se sabe leyendo la direccion, sin tocar la red.
  //
  // Antes entraba en la cola, ocupaba un hueco de descarga durante veinte
  // segundos y acababa en «no he podido traerlo», que ademas es mentira: no es
  // que no pudiera, es que ahi no hay nada. Y el aura se cobraba igual.
  if (url && esPerfil(url, plataforma)) {
    const que = plataforma === 'x' ? 'un tuit' : plataforma === 'tiktok' ? 'un vídeo' : 'una publicación';
    await sock.sendMessage(jid, {
      text: `Eso es un *perfil* de ${nombre}, no ${que}. Ahí no hay nada que bajar.\n\n` +
        `_Abre ${que === 'un tuit' ? 'el tuit' : que === 'un vídeo' ? 'el vídeo' : 'la publicación'} y pega ESE enlace._`,
    }, { quoted: msg });
    return SIN_SERVICIO;
  }

  // SIN POR DONDE TRAERLO, NI SE COBRA NI SE INTENTA. Sin API para esa
  // plataforma y sin yt-dlp no hay nada que probar: cobrar, esperar veinte
  // segundos y devolver el aura es gastarle el tiempo a alguien para acabar
  // donde ya se sabía. Y el mensaje no dice qué falta: eso es cosa del dueño y
  // sale en `npm run estado`, no en el grupo.
  // La búsqueda no pasa por la API ni por yt-dlp: lee la página de resultados y
  // ya. Así que esta puerta no la afecta — y si la afectara, *!pin gatos*
  // diría «no está disponible» en una máquina donde funciona perfectamente.
  if (!busqueda && !hayComoTraer(plataforma)) {
    logger.warn(`${plataforma}: sin API y sin yt-dlp, no hay por dónde traerlo`);
    await sock.sendMessage(jid, { text: `${nombre} no está disponible ahora mismo.` }, { quoted: msg });
    return SIN_SERVICIO;
  }

  const quien = getSender(msg);
  // ESTE FRENO ES TUYO, NO DEL GRUPO. El aviso decia «hay dos descargas a la vez
  // para todo el grupo y las estas ocupando tu», y eso es falso: este reloj es
  // por persona y salta aunque los dos huecos esten libres. Decirle a alguien
  // que esta ocupando algo que no ocupa es mentirle, y ademas le manda a
  // esperar por el motivo equivocado. La cola llena es otra cosa y ahora se
  // dice aparte, mas abajo.
  const espera = cuantoFalta(quien);
  if (espera) {
    return sock.sendMessage(jid, {
      text: `Vas muy rápido. Espera ${Math.ceil(espera / 1000)} s antes de pedir otro.`,
    }, { quoted: msg });
  }

  // EL RELOJ SE COGE YA, antes de esperar al cobro (20 oct). Se miraba aquí y
  // se marcaba después del cobro, y en esa espera cabían más: cinco *!tt*
  // iguales a la vez pasaban cuatro, y eran cuatro cobros y cuatro vídeos. Se
  // coge sin un await por medio y se suelta si no llega a usarse: sin saldo,
  // o con la cola llena más abajo. Sigue sin castigar a quien no ocupa nada.
  marcarUso(quien);
  let pago;
  try {
    pago = await cobrar(jid, quien, 'redes', { fromMe: msg.key.fromMe, groupMeta });
  } catch (e) {
    olvidarUso(quien);
    throw e;
  }
  if (!pago.ok) {
    olvidarUso(quien);
    return sock.sendMessage(jid, { text: textoSinSaldo('redes', pago, jid) }, { quoted: msg });
  }
  const devolverAura = () => devolver(jid, quien, pago, 'redes').catch((e) => logger.unaVez('redes: devolver', e));

  // ─── EL ENLACE SE BORRA EN CUANTO EL BOT SE PONE A ELLO ───────────────────
  //
  // Lo pidio el dueño: «que no haya links en el grupo». El comando lleva la
  // direccion dentro, asi que dejarlo puesto es dejar el enlace puesto, y el
  // grupo se llena de direcciones de TikTok que ya nadie va a tocar.
  //
  // SE BORRA DESPUES DE COBRAR, no antes. Antes estan las tres salidas en las
  // que el comando no llega a ejecutarse —sin enlace, en espera, sin saldo— y
  // en esas el mensaje tiene que seguir ahi: la respuesta va citandolo, y citar
  // a un muerto no se entiende.
  //
  // Y LO QUE SALE DESPUES YA NO LO CITA (dueño, 20 nov). Se llego a citar a
  // proposito, para que se viera de quien era el video, y el dueño lo cambio
  // con la captura de un *!ig*: el recuadro de la cita lleva dentro el texto
  // del citado, asi que el enlace que se acababa de borrar volvia a salir
  // debajo del video. «¿Que sentido tiene eliminar el mensaje si sigue ahi?»
  //
  // Lo de quien es lo dice ahora el @ en el pie del video o de la foto, que es
  // lo que se pidio: «que simplemente ponga el arroba de la persona que lo
  // pidio». El aviso de «Bajando…» tampoco cita (progreso.sinCita), y los de
  // error ya iban con mencion.
  //
  // Una busqueda (*!pin gatos*) no se borra, asi que sigue citando: ahi el
  // recuadro no enseña ningun enlace y la cita dice lo que se busco.
  //
  // Y SOLO SI HAY ENLACE QUE BORRAR. Un *!pin gatos* no tiene ninguno, asi que
  // borrarlo no quita nada del grupo: deja un «este mensaje fue eliminado por
  // el admin» a cambio de nada, y encima hace desaparecer lo que se pidio.
  const quienCanon = canonicalJid(quien) || quien;
  const deQuien = { mentions: [quienCanon] };
  if (url) {
    sock.sendMessage(jid, {
      delete: { remoteJid: jid, fromMe: Boolean(msg.key.fromMe), id: msg.key.id, participant: quien },
    }).catch(() => {});
    progreso.sinCita(msg, quienCanon);
  }
  // Lo que va colgado del comando: la cita si sigue ahí, el @ si se ha borrado.
  const citar = !url;
  const firma = url ? `@${String(quienCanon).split('@')[0]}` : '';

  // El reloj ya está cogido desde antes del cobro (ver arriba). De aquí no se
  // sale sin ocupar un hueco de descarga: el enlace es bueno, la plataforma
  // está, y el aura ya está cobrada.

  let traido = null;
  const t0 = Date.now();
  try {
    traido = busqueda
      ? await buscarVarios(busqueda, `pin|${jid}|${busqueda.toLowerCase()}`, pinesDados,
        pinesDados ? 1 : FOTOS_POR_PIN)
      : await traer(url, plataforma, {
        // Si hay que recodificar, quien espera ve que va para rato y cuanto.
        avisar: (texto, segundos) => progreso.etapa(msg, texto, segundos),
        // La vista previa que hizo el móvil de quien lo pegó: de un /share/
        // trae la publicación sin preguntarle a Instagram desde la VPS.
        vistaPrevia: vistasPrevias(msg),
      });
  } catch (e) {
    logger.warn(`${plataforma}: ${e.message}`);
    await devolverAura();
    // HAY DOS MOTIVOS QUE SE DICEN EN EL GRUPO, y los dos por lo mismo: no se
    // arreglan reintentando y no son cosa del dueño, asi que quien pego el
    // enlace merece saberlo. Que pese de mas, y que eso no sea un video. El
    // resto de motivos salen en `npm run estado`, no aqui.
    const porTamano = /WhatsApp no pasa de|pesa \d+ MB/.test(e.message);
    // «ni fotos ni vídeo» es el tuit de solo texto: se dice tal cual, que es
    // distinto de «no he podido traerlo».
    // «ya no está» es el tuit borrado, y solo sale cuando X lo dice con todas
    // las letras (un +18 llega tapado sin motivo y NO es eso: dueño, 15 dic);
    // «cuenta privada», cuando fxtwitter lo dice. Se repiten tal cual: echarle
    // la culpa al bot de un tuit que no existe hace que quien lo pego lo
    // reintente tres veces.
    const sinVideo = /no es un vídeo|no trae vídeo|no trae ni fotos|ya no está|cuenta privada|no me deja abrir enlaces/.test(e.message);
    // Y el tercero: no hay nada con ese nombre. Es el unico motivo de una
    // busqueda que quien la escribio puede arreglar — escribiendo otra cosa.
    const sinResultados = /no encontré nada/.test(e.message);
    // Y LA COLA LLENA, que hasta ahora se perdia. Los dos huecos estan cogidos
    // y hay ocho esperando: reintentar no lo arregla, lo empeora. Antes esto
    // caia en «no he podido traerlo de TikTok», que suena a que el enlace es
    // malo — asi que la gente lo reintentaba, y cada reintento llenaba mas la
    // cola. Va por la marca y no por el texto, que el texto cambia.
    const colaLlena = e.colaLlena === true;
    // Con la cola llena no se ocupo ningun hueco, asi que el reloj se borra:
    // si no, reintentar «en un momento» se encuentra con otros ocho segundos
    // de castigo por algo que no llego a pasar.
    if (colaLlena) olvidarUso(quien);
    const num = `@${String(quienCanon).split('@')[0]}`;
    const texto = colaLlena
      ? `${num} ahora mismo hay cola de descargas. Espera un momento y vuelve a pedirlo.${notaSinCobro()}`
      : porTamano
      ? `${num} ese vídeo ${e.message.replace(/^.*?(pesa)/, '$1')} MB.${notaSinCobro()}`
      : sinVideo || sinResultados
        ? `${num} ${e.message}.${notaSinCobro()}`
        : busqueda
          ? `${num} no he podido buscar en ${nombre} ahora mismo.${notaSinCobro()}`
          : `${num} no he podido traerlo de ${nombre}.${notaSinCobro()}`;
    // La busqueda no borra el mensaje, asi que el aviso puede citarlo y no
    // hace falta la mencion.
    // Sin la mención por delante, la frase empezaba en minúscula: «no he
    // podido buscar en Pinterest…» (20 oct). Se le sube la primera letra.
    const sinNum = texto.replace(`${num} `, '');
    return busqueda
      ? sock.sendMessage(jid, { text: sinNum.charAt(0).toUpperCase() + sinNum.slice(1) }, { quoted: msg })
      : sock.sendMessage(jid, { text: texto, ...deQuien });
  }

  const tBajar = Date.now() - t0;

  // ─── UN TUIT DE SOLO TEXTO, COMO TEXTO (3 dic) ───────────────────────────
  //
  // El dueño: «haz que el comando /x pueda pasar textos de tweets». Un tuit sin
  // foto ni vídeo contestaba «ese tuit no trae ni fotos ni vídeo». Ahora va el
  // texto: quién lo pidió, quién lo escribió y lo que dice, con los enlaces de
  // verdad en vez de los t.co. Sin cita, como lo demás de un enlace borrado.
  if (traido && traido.soloTexto) {
    const autor = traido.autor;
    const cabecera = autor
      ? `*${autor.nombre || autor.usuario}*${autor.usuario && autor.nombre ? ` (@${autor.usuario})` : ''}`
      : '';
    let cuerpo = String(traido.texto || '').trim();
    if (cuerpo.length > TOPE_TEXTO_TUIT) cuerpo = `${cuerpo.slice(0, TOPE_TEXTO_TUIT - 1).trimEnd()}…`;
    const texto = [firma, [cabecera, cuerpo].filter(Boolean).join('\n')].filter(Boolean).join('\n\n');
    try {
      await sock.sendMessage(jid, { text: texto, ...(firma ? deQuien : {}) }, citar ? { quoted: msg } : {});
    } catch (e) {
      logger.warn(`${plataforma}: no pude mandar el texto del tuit (${e.message})`);
      await devolverAura();
      return sock.sendMessage(jid, { text: `@${String(quienCanon).split('@')[0]} no he podido mandarlo.${notaSinCobro()}`, ...deQuien });
    }
    return undefined;
  }

  const t1 = Date.now();
  progreso.etapa(msg, 'Subiéndolo a WhatsApp');
  try {
    // DESDE EL DISCO, NO DESDE UN BUFFER: Baileys abre un createReadStream con
    // una ruta, así que un vídeo de 25 MB no son 25 MB de RAM del bot.
    //
    // Y `jpegThumbnail: null`, no `undefined`: lo que dispara el ffmpeg interno
    // de Baileys al enviar es `undefined`, y ese proceso de más en el único core
    // de la VPS es lo que hacía que subir 13 KB tardara 1699 ms.
    // ─── UNA BUSQUEDA MANDA VARIAS; UN ENLACE, LA SUYA ────────────────────
    //
    // `buscarVarios` devuelve una lista; `traer` (un enlace concreto) devuelve
    // un medio suelto. Se normalizan aqui para que abajo haya un solo camino.
    const lote = Array.isArray(traido.medios) ? traido.medios : [traido];

    // ─── EN ALBUM, NO EN CINCO MENSAJES ───────────────────────────────────
    //
    // Cinco fotos sueltas son cinco burbujas empujando el chat hacia arriba, y
    // lo que pidio el dueño fue justo lo contrario: varias fotos SIN que sea
    // mucho spam. WhatsApp las agrupa en una sola burbuja si van colgadas de un
    // `albumMessage`.
    //
    // EL SOBRE SE MANDA DESPUES DE BAJARLAS, y ese orden es todo el asunto:
    // lleva escrito CUANTAS fotos esperar. Mandarlo antes y que luego falle una
    // descarga deja un album esperando para siempre una foto que no existe.
    // Aqui se manda con el numero que de verdad hay en la mano.
    //
    // Con una sola no hay album que montar: una burbuja de album con una foto
    // dentro se ve peor que la foto.
    const ids = [];
    let padre = null;
    if (lote.length > 1) {
      // El numero de cada tipo, contado de verdad. Escrito fijo en «todo
      // imagenes» valia mientras el album solo salia de *!pin*; un tuit puede
      // traer fotos y video a la vez, y un album que anuncia cuatro fotos y
      // recibe tres y un video se queda esperando la que falta.
      const fotos = lote.filter((m) => m.tipo === 'imagen').length;
      padre = await sock.sendMessage(jid, {
        album: { expectedImageCount: fotos, expectedVideoCount: lote.length - fotos },
      }, citar ? { quoted: msg } : {}).catch((e) => {
        // Si el album no sale, no se pierde el comando: van sueltas.
        logger.warn(`${plataforma}: no pude abrir el album (${e.message}); las mando sueltas`);
        return null;
      });
      if (padre?.key?.id) ids.push(padre.key.id);
    }

    // ─── EL TEXTO DEL TUIT VA DE PIE ──────────────────────────────────────
    //
    // Lo pidio el dueño: «hay alguna forma de ver los headlines del tweet?».
    // Sin el, lo que llega al grupo es una imagen suelta sin contexto —y en un
    // tuit el texto SUELE SER la mitad del chiste, o la noticia entera—.
    //
    // Va como pie del PRIMER medio y no en un mensaje aparte: un mensaje mas es
    // otra burbuja empujando el chat, que es justo lo que se evito montando el
    // album. Y WhatsApp corta los pies muy largos con un «ver mas», asi que se
    // recorta antes: un tuit puede llevar cuatro mil caracteres.
    let pieTuit = String(traido.texto || '').trim();
    // El @ de quien lo pidió va delante del texto, y cuenta para el tope.
    const topePie = TOPE_PIE - (firma ? firma.length + 2 : 0);
    if (pieTuit.length > topePie) pieTuit = `${pieTuit.slice(0, topePie - 1).trimEnd()}…`;

    // ─── Y SI LA BUSQUEDA SE HA DADO LA VUELTA, SE DICE ───────────────────
    //
    // Cuando ya no quedan resultados sin ver, la busqueda vuelve a empezar. Eso
    // esta bien —mejor volver a empezar que no dar nada— pero se hacia EN
    // SILENCIO: alguien escribia *!next* esperando otra y recibia una de hace
    // cinco, sin ninguna señal. Pidio otra, no las de antes otra vez.
    //
    // Va en el pie y no en un mensaje aparte, por lo mismo que el texto de un
    // tuit: una burbuja mas es justo lo que el album evita. Aqui no chocan: un
    // tuit no se recicla y una busqueda no trae texto.
    if (traido.seAcabaron && !pieTuit) {
      pieTuit = `Ya te he enseñado todo lo que hay de «${busqueda}». Vuelvo a empezar.`;
    }

    // ─── CADA FOTO Y CADA VIDEO, CON SU VISTA PREVIA (21 nov) ──────────────
    //
    // Miniatura, tamaño y, en un video, duración (utils/miniatura.js): la
    // burbuja sale con su forma y su imagen antes de bajar nada, el album
    // enseña sus fotos y la notificacion lleva foto. Sale casi siempre gratis,
    // porque el video ya se analizo por el camino con el mismo ffmpeg. Se van
    // preparando en orden, de una en una, mientras sube la anterior: en un
    // album solo se espera la de la primera. Los gif no: se rehacen antes de
    // mandarlos y su vista va con ellos (datosDeGif).
    let cadena = Promise.resolve();
    const vistas = lote.map((m) => {
      if (m.animado) return null;
      cadena = cadena
        .then(() => (m.tipo === 'imagen' ? miniatura.deFoto(m.fichero) : miniatura.deVideo(m.fichero)))
        .catch(() => (m.tipo === 'imagen' ? {} : { jpegThumbnail: null }));
      return cadena;
    });

    let primero = true;
    for (const [i, m] of lote.entries()) {
      // `animado` viene marcado desde utils/redes.js cuando lo que se bajo es
      // un MP4 sin pista de audio, que es como X sirve los GIF. Con
      // gifPlayback WhatsApp lo pone en bucle y sin controles, igual que se ve
      // en la propia red; sin el llega como un clip mudo con boton de play.
      // El @ de quien lo pidió va delante, y el texto del tuit debajo.
      const textoPie = primero ? [firma, pieTuit].filter(Boolean).join('\n\n') : '';
      const pie = textoPie ? { caption: textoPie, ...(firma ? deQuien : {}) } : {};
      primero = false;

      // ─── UN GIF NECESITA MINIATURA Y TAMAÑO; UN VIDEO NO ───────────────
      //
      // Aqui va `jpegThumbnail: null` a proposito en todo: lo que dispara el
      // ffmpeg interno de Baileys es `undefined`, y ese proceso de mas en el
      // unico core de la VPS es lo que hacia que subir 13 KB tardara 1699 ms.
      //
      // Pero esa misma puerta es la que rellena el ANCHO y el ALTO
      // (Utils/messages.js:135 de Baileys), asi que con null el mensaje sale
      // sin ninguno de los dos. A un video le da igual —tiene su burbuja y su
      // boton de play—, pero un `gifPlayback` se pinta en linea y en bucle: sin
      // relacion de aspecto no hay nada que dibujar, y en el grupo no pasa
      // nada. Es lo que el dueño veia: «los GIFs siguen sin funcionar», con el
      // fichero bajado y bien.
      //
      // Se los damos hechos, que ademas es lo que ya hacen las acciones y
      // *!tovid* —los dos sitios donde el gif si funcionaba—. Y desde el 21 nov
      // un video corriente tambien lleva los suyos (`vistas`, arriba), sin
      // pagar ningun ffmpeg: salen del analisis que ya se hizo por el camino.
      // Y EL GIF SE REHACE ANTES DE MEDIRLO. Con la miniatura puesta el gif ya
      // se dibujaba, pero seguia sin poder bajarse: WhatsApp lo descargaba, se
      // le daba a reproducir y volvia el boton de descarga. El fichero de X era
      // correcto por todos lados, asi que en vez de adivinar que campo del
      // contenedor le sienta mal se rehace con la receta de *!acciones*, cuyos
      // gif llevan meses reproduciendose en este grupo.
      if (m.animado) m.fichero = await prepararGif(m.fichero);
      const extraGif = m.animado ? await datosDeGif(m.fichero).catch(() => ({})) : null;
      const vista = vistas[i] ? await vistas[i] : null;

      const medio = m.tipo === 'imagen'
        ? { image: { url: m.fichero }, ...(vista || {}), ...pie }
        : {
          video: { url: m.fichero },
          mimetype: 'video/mp4',
          jpegThumbnail: (extraGif && extraGif.thumb) || null,
          ...(m.animado ? { gifPlayback: true } : {}),
          ...(extraGif && extraGif.ancho ? { width: extraGif.ancho, height: extraGif.alto } : {}),
          // Baileys solo calcula la duracion del audio, asi que un video sale
          // siempre sin ella. Un gif se pinta en bucle y la necesita.
          ...(extraGif && extraGif.segundos ? { seconds: extraGif.segundos } : {}),
          // Un video corriente: su miniatura, su tamaño y su duracion.
          ...(vista || {}),
          ...pie,
        };
      // La cita solo en la primera cuando no hay album: colgar las cinco del
      // mismo mensaje repite el recuadro cinco veces.
      const extra = padre?.key ? { albumParentKey: padre.key } : {};
      const opciones = (citar && !padre && ids.length === 0) ? { quoted: msg } : {};
      // UNA SUBIDA PARADA NO PUEDE DEJAR EL COMANDO COLGADO. Baileys sube sin
      // limite de tiempo si no se le pide: una conexion que se queda muda a
      // medio video espera lo que tarde el sistema en rendirse, que son
      // minutos, y quien lo pidio no recibe ni el video ni el aviso. Con esto,
      // un minuto sin mover un byte corta, se prueba el siguiente servidor de
      // WhatsApp, y si ninguno va, sale el «no lo aceptó» y se devuelve el aura.
      // Cuenta el tiempo PARADA, no el total: una subida lenta pero viva sigue.
      const enviado = await sock.sendMessage(jid, { ...medio, ...extra }, { ...opciones, mediaUploadTimeoutMs: SUBIDA_PARADA_MS });
      if (enviado?.key?.id) ids.push(enviado.key.id);
    }

    // Para que *!next* pueda continuar por aqui. Solo las busquedas: a un
    // enlace concreto no hay «siguiente» que darle.
    //
    // Se apuntan TODOS los ids, el del album incluido: si se mandan cinco
    // fotos, *!next* tiene que funcionar respondiendo a cualquiera de ellas y
    // no solo a una que nadie sabria cual es.
    if (busqueda) {
      for (const id of ids) recordarBusqueda(id, jid, busqueda, traido.pines || pinesDados);
    }
  } catch (e) {
    logger.warn(`${plataforma}: no pude mandarlo (${e.message})`);
    await devolverAura();
    return sock.sendMessage(jid, {
      text: `@${String(quienCanon).split('@')[0]} lo bajé pero WhatsApp no lo aceptó.${notaSinCobro()}`,
      ...deQuien,
    });
  } finally {
    // SE BORRA SIEMPRE, salga bien o mal. El bot no guarda vídeos de nadie: lo
    // que se quede atrás por un corte lo recoge el barrido horario de temp.
    for (const m of (Array.isArray(traido.medios) ? traido.medios : [traido])) {
      if (m?.fichero) await fs.remove(m.fichero).catch(() => {});
    }
  }

  const tSubir = Date.now() - t1;
  // EL DESGLOSE, SOLO CUANDO TARDA, igual que en las acciones. Bajar y subir son
  // dos problemas distintos con arreglos distintos, y un solo número no se puede
  // arreglar.
  if (tBajar + tSubir > 4000) {
    logger.warn(`${plataforma}: ${tBajar + tSubir} ms (bajar ${tBajar}, subir ${tSubir}, `
      + `${Math.round(((Array.isArray(traido.medios) ? traido.medios : [traido])
        .reduce((a, m) => a + (m?.bytes || 0), 0)) / 1024)} KB, ${traido.ext || 'jpg'})`);
  }
}

// *!next* sobre la imagen que mando el bot: otra de la misma busqueda.
// Las vistas previas de enlace del mensaje y de lo que cita: lo que el móvil
// de quien lo pegó vio al abrirlo (`canonicalUrl`) y el enlace que abrió.
function vistasPrevias(msg) {
  const out = [];
  const mirar = (m, prof = 0) => {
    if (!m || prof > 4) return;
    for (const sobre of ['ephemeralMessage', 'viewOnceMessage', 'viewOnceMessageV2', 'documentWithCaptionMessage', 'editedMessage']) {
      if (m[sobre]?.message) mirar(m[sobre].message, prof + 1);
    }
    const e = m.extendedTextMessage;
    if (e?.canonicalUrl) out.push({ canonica: e.canonicalUrl, texto: `${e.matchedText || ''} ${e.text || ''}` });
    const citado = e?.contextInfo?.quotedMessage;
    if (citado) mirar(citado, prof + 1);
  };
  try { mirar(msg?.message); } catch { /* sin vista previa */ }
  return out;
}

async function cmdNext(sock, msg, args, groupMeta) {
  const jid = msg.key.remoteJid;
  const v = busquedaCitada(msg);
  if (!v) {
    return sock.sendMessage(jid, {
      text: 'Responde con *!next* a una foto que haya mandado el bot buscando algo.',
    }, { quoted: msg });
  }
  return hazRed(sock, msg, [], groupMeta, 'pinterest', v.consulta, v.pines);
}

const cmdTikTok    = (sock, msg, args, groupMeta) => hazRed(sock, msg, args, groupMeta, 'tiktok');
const cmdInstagram = (sock, msg, args, groupMeta) => hazRed(sock, msg, args, groupMeta, 'instagram');
const cmdPinterest = (sock, msg, args, groupMeta) => hazRed(sock, msg, args, groupMeta, 'pinterest');
const cmdX         = (sock, msg, args, groupMeta) => hazRed(sock, msg, args, groupMeta, 'x');

module.exports = { cmdTikTok, cmdInstagram, cmdPinterest, cmdX, cmdNext, _busquedas: busquedas, _hazRed: hazRed, _ESPERA_MS: ESPERA_MS, _vistasPrevias: vistasPrevias };
