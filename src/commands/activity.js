const { getActiveUsers } = require('../utils/messageCounter');
const { isOwner, isMainOwner, isGroupAdmin, isAdmin, isBotAdmin, getSender, sameUser, soloMiembros, bareJid, canonicalJid, isBotJid, esGuardian } = require('../utils/wa');
const { cobrar, textoSinSaldo, SIN_SERVICIO } = require('../utils/auraCobro');
const { shuffle, pickFresh } = require('../utils/helpers');
const { A_TI_MISMO, SOLO_GRUPOS, SOLO_ADMINS } = require('../data/avisos');
const { aviso, avisoPermiso } = require('../utils/helpers');
const { aplicarParticipantes } = require('../utils/participantes');
const logger = require('../utils/logger');

// ---- !vs : real-activity head-to-head -------------------------------------

// %W = winner tag, %L = loser tag. Filled in per call.
// Dos pools, porque !vs sale igual si %L pierde por uno que por mil. Antes
// todas le llamaban fantasma, y eso a quien escribe cientos es castigar al que
// aporta (GUIA, «A quién pega el bot»). La paliza es para quien no llega ni a
// la mitad de los mensajes de %W; el resto es un duelo ajustado.
let VS_ROASTS = [
  '%W gana. %L va a protestar, y será lo más largo que ha escrito en su vida.',
  '%W habla y %L mira. En el porno eso tiene categoría propia.',
  '%L ha perdido de calle. Para competir con %W hay que abrir la boca de vez en cuando.',
  'Paliza. %W pone los mensajes y %L pone el visto.',
  '%L, ponerte al lado de %W es una puta humillación, y te la has comido en público.',
  '%W escribe por los dos. %L solo tiene que firmar, y hasta eso le da pereza.',
  '%L no alcanza a %W ni copiando y pegando.',
  '%W gana por goleada. %L ha venido al partido a mirar.',
  '%W no sabía ni que estaba jugando contra %L. Yo tampoco lo habría notado.',
  '%W podría estar un año sin escribir y %L seguiría perdiendo.',
  '%W da el espectáculo y %L aplaude flojito, no vaya a ser que cuente como mensaje.',
  '%W pone el salseo y %L se lo lleva calentito sin dar ni las gracias.',
  'Paliza histórica. %L ha perdido sin enterarse de que había partido.',
  '%L, para ganarle a %W primero hay que aparecer, y eso no va contigo.',
  '%W ya ha llegado, se ha duchado y ha cenado. %L sigue buscando la salida.',
  '%W arranca las conversaciones y %L se las lee de gorra sin soltar ni un puto jaja.',
  '%W da la cara en cada tema. %L asoma, mira quién ha escrito y vuelve a esconderse como la rata que es.',
  'Esto no ha sido un duelo. %W ha atropellado a %L y ni ha notado el bache.',
  '%L lleva tan pocos mensajes que he mirado dos veces si contaba bien. Contaba bien.',
  '%L le ha durado a %W lo que un polvo de portal.',
];

let VS_AJUSTADO = [
  '%W gana a %L. Con la tensión que hay aquí, o hay revancha o hay polvo.',
  '%W gana y %L va a soñar con los mensajes que le han faltado.',
  '%W se lo lleva. %L ha perdido con más estilo del que otros ganan.',
  '%W gana. %L, de esto se sale con dos cafés y muy mala hostia.',
  '%W por delante y %L detrás enseñando los dientes. Que alguien guarde los cuchillos.',
  '%W gana, pero %L le ha hecho sudar cada mensaje.',
  '%L pierde hoy. %W, duerme con un ojo abierto.',
  '%W ha ganado por lo que tardó %L en ir a mear.',
  '%W manda hoy. %L ya está haciendo estiramientos.',
  '%W levanta los brazos y %L pide el VAR.',
  '%W y %L hablan por los codos. %W tiene un codo más.',
  'Duelo de gente que sabe. %W ha sabido un poco más que %L.',
  'Los dos escriben como si el grupo dependiera de sus mensajes, y depende. Hoy %W un poco más que %L.',
  '%W gana. A %L habría que darle algo también, que el espectáculo ha sido cosa de dos.',
  '%L ha dado guerra y ha perdido igual. Ojo, que %W lo va a recordar toda la semana.',
  '%W se lo lleva. %L ya está escribiendo el siguiente mensaje, y el de después.',
  'Se enfrentan %W y %L y el resto nos apartamos, por si salpica. Gana %W.',
  '%W gana y %L le da la mano mirando para otro lado.',
  '%W gana y %L está recontando con los dedos de los pies.',
  '%W y %L, buscaos un chat aparte, que aquí saltan chispas. Gana %W.',
];

function lookupCount(users, jid) {
  // sameUser bridges LID↔phone so a phone-form mention still matches a count
  // stored under the sender's @lid (otherwise active users show as "fantasmas").
  const u = users.find(x => sameUser(x.jid, jid));
  return u ? u.count : 0;
}

// !vs @a @b  (or  !vs @a  → tú vs @a)
async function cmdVs(sock, msg, args, groupMeta) {
  const jid = msg.key.remoteJid;
  if (!jid.endsWith('@g.us')) {
    return sock.sendMessage(jid, { text: aviso(SOLO_GRUPOS, jid, 'grupos') }, { quoted: msg });
  }

  const ctx = msg.message?.extendedTextMessage?.contextInfo;
  const mentioned = ctx?.mentionedJid || [];
  const sender = getSender(msg);

  let a, b;
  if (mentioned.length >= 2) [a, b] = mentioned.slice(0, 2);
  else if (mentioned.length === 1) { a = sender; b = mentioned[0]; }
  // RESPONDER A UN MENSAJE CON *!vs* TAMBIEN VALE. El resto del bot resuelve el
  // objetivo con getTarget(), que acepta cita o mencion indistintamente; este
  // comando era el unico que solo miraba menciones, asi que responderle a
  // alguien contestaba "menciona a dos" con la persona citada delante.
  else if (ctx?.participant) { a = sender; b = ctx.participant; }
  else {
    return sock.sendMessage(jid, {
      text: 'Menciona a dos (*!vs @uno @otro*) o responde al mensaje de alguien con *!vs*.',
    }, { quoted: msg });
  }

  if (sameUser(a, b)) {
    return sock.sendMessage(jid, { text: aviso(A_TI_MISMO, jid, 'yo') }, { quoted: msg });
  }

  // Si el owner principal es uno de los dos, no se contesta. Igual que en
  // !count y !relevancia: una respuesta especial para él lo delata tanto como
  // enseñar la cifra, porque es la única comparación que el bot rechaza.
  if (isMainOwner(a, false, groupMeta) || isMainOwner(b, false, groupMeta)) return;

  // EL COBRO VA AQUI, NO EN EL DISPATCHER, y es el mismo motivo que en !count.
  // El cobro central corre ANTES del comando, asi que se cobraba y despues este
  // comando podia irse por tres puertas sin responder: sin menciones, contra uno
  // mismo, o —peor— contra el owner, donde el return es SILENCIOSO. Ahi el
  // usuario pagaba y no recibia ni un mensaje. El catch del handler solo
  // devuelve el aura si salta una excepcion, y un return no lo es.
  const pago = await cobrar(jid, sender, 'vs', { fromMe: msg.key.fromMe, groupMeta });
  if (!pago.ok) {
    return sock.sendMessage(jid, { text: textoSinSaldo('vs', pago, jid) }, { quoted: msg });
  }

  const users = await getActiveUsers(jid, 0); // everyone tracked
  const ca = lookupCount(users, a);
  const cb = lookupCount(users, b);
  const numA = a.split('@')[0];
  const numB = b.split('@')[0];

  const fmt = (n) => `${n} ${n === 1 ? 'msg' : 'msgs'}`;
  let verdict;

  if (ca === 0 && cb === 0) {
    verdict = 'Cero a cero. Ninguno de los dos ha escrito una mierda. Pierde quien haya preguntado.';
  } else if (ca === cb) {
    verdict = 'Empate clavado. Que alguno mande un puto mensaje más, que esto no puede acabar así.';
  } else {
    const winNum = ca > cb ? numA : numB;
    const loseNum = ca > cb ? numB : numA;
    const diff = Math.abs(ca - cb);
    const paliza = Math.min(ca, cb) * 2 < Math.max(ca, cb);
    const line = pickFresh(paliza ? VS_ROASTS : VS_AJUSTADO, `${jid}|vs|${paliza ? 'paliza' : 'ajustado'}`)
      .replace(/%W/g, `@${winNum}`).replace(/%L/g, `@${loseNum}`);
    verdict = `@${winNum} domina por *${diff}* ${diff === 1 ? 'mensaje' : 'mensajes'}.\n${line}`;
  }

  const text =
    `*VS — quién manda*\n\n` +
    `@${numA} — ${fmt(ca)}\n` +
    `@${numB} — ${fmt(cb)}\n\n` +
    `${verdict}`;

  await sock.sendMessage(jid, { text, mentions: [a, b] }, { quoted: msg });
}

// ---- !inactivos : wall of shame for the quietest members ------------------

let GHOST_ROASTS = [
  'Se traga el chat entero y no escupe nada. En la cama sería una virtud.',
  'Baja el chat con un dedo y con el otro se rasca. Eso es todo lo que hace aquí.',
  'Suelta un «jaja», cuenta como mensaje y se toma el resto del año libre.',
  'Deja en visto a un grupo entero. Hay que tener los cojones muy gordos y la lengua muy corta.',
  'Viene a cotillear, se ríe de todos y sale de puntillas.',
  'Se ríe con los memes mientras caga, y ahí acaba su aportación al grupo.',
  'Si un día contesta, alguien va a preguntar quién coño es.',
  'Entra, lee y se larga. Ni un polvo de una noche se va tan callado.',
  'Boca cosida y ojo pegado a la cerradura. Cotilla, y encima no comparte.',
  'Si mañana se le cae el móvil al váter, aquí ni se nota en un mes.',
  'Su mayor aportación al grupo es contar como uno. Y redondeando hacia arriba.',
  'Nadie recuerda su último mensaje. Normal: hay que subir mucho para encontrarlo.',
  'Se ríe con lo que escriben los demás y no pone nada de su parte, la rata.',
  'No se le conoce ni una opinión. Ni siquiera una mala, y aquí hay barra libre.',
  'Aparece en la lista de miembros y en ningún otro sitio. Ni en una broma, ni en una bronca.',
  'La cifra de arriba no es un error. Ya quisiera.',
  'Mira, no toca y se va sin pagar. De un puticlub ya le habrían echado.',
  'Nadie le pregunta nada porque ya se sabe la respuesta: no va a contestar.',
  'Si dieran premio por no decir nada, ni subiría a recogerlo, por no tener que hablar.',
  'Parásito de chat: vive de lo que escriben otros y no devuelve ni un «jaja».',
  'Lee todo, no pilla nada y se calla. Lo tercero es lo mejor que hace.',
  'Se calla para que parezca que piensa. No cuela.',
  'Cuando escribe, parece que se ha sentado encima del móvil.',
  'Okupa de chat: no habla, no aporta y no se va.',
  'Ni un amigo ni un enemigo en todo el puto grupo. Ni para caer mal le da.',
  'El grupo podría cambiar de nombre, de tema y de gente, y ni se enteraría.',
  'El día que se salga, el aviso de WhatsApp será su mensaje más leído.',
  'Bufé libre de cotilleos: come de todos y nunca trae nada.',
  'Lo único que ha compartido con el grupo es su número de teléfono. Y fue sin querer.',
  'Si alguna vez dice algo, que sea para despedirse. Sería lo más útil que ha escrito.',
];

// !fantasmas — ranking de los que MENOS escriben (pero escriben). Antes se
// llamaba !inactivos; ese nombre pasó a un comando distinto, ver más abajo.
async function cmdFantasmas(sock, msg, groupMeta) {
  const jid = msg.key.remoteJid;
  if (!jid.endsWith('@g.us')) {
    return sock.sendMessage(jid, { text: aviso(SOLO_GRUPOS, jid, 'grupos') }, { quoted: msg });
  }

  // Everyone tracked, minus the owner tier (the bot never roasts its own owner).
  // isMainOwner además atrapa al owner vía su JID aprendido en grupos LID donde
  // isOwner podría no resolverlo — así el owner nunca cae en la lista.
  let users = await getActiveUsers(jid, 1);
  users = users.filter(u => !isOwner(u.jid, false, groupMeta) && !isMainOwner(u.jid, false, groupMeta));

  // Solo miembros actuales: quien se salió no debe salir en "fantasmas" aunque
  // su conteo siga guardado. Sin metadata no se filtra, para no vaciar la lista.
  users = soloMiembros(users, groupMeta);

  if (users.length < 3) {
    await sock.sendMessage(jid, { text: 'Aquí todavía no ha hablado casi nadie. Fantasmas sois todos.' }, { quoted: msg });
    return SIN_SERVICIO;   // no ha salido ningún ranking: no se cobra
  }

  // Least active first.
  users.sort((a, b) => a.count - b.count);
  const bottom = users.slice(0, Math.min(5, users.length));
  // Distinct roast per line (no repeats within one list).
  const roasts = shuffle(GHOST_ROASTS).slice(0, bottom.length);

  let text = `*TOP FANTASMAS DEL GRUPO*\n_Los que más miran y menos escriben._\n\n`;
  const mentions = [];
  bottom.forEach((u, i) => {
    const phone = u.jid.split('@')[0];
    const msgs = u.count === 1 ? '1 mensaje' : `${u.count} mensajes`;
    text += `*${i + 1}.* @${phone} — ${msgs}\n${roasts[i]}\n\n`;
    mentions.push(u.jid);
  });
  text += '_O escribís algo, o seguís dando asco en esta lista._';

  await sock.sendMessage(jid, { text: text.trimEnd(), mentions }, { quoted: msg });
}

// ---- !inactivos : los que no llegan al minimo de actividad ----------------
//
// Distinto de !fantasmas: aquel ORDENA a los que hablan poco (un ranking de
// vergüenza), este SEÑALA a los que están por debajo del umbral y les avisa de
// que el bot los va a sacar. Es la lista de aviso previo, no un top.
//
// El umbral es 10 mensajes. Antes era cero — solo salían los que no habían
// escrito nunca — y eso dejaba fuera al que suelta tres "jaja" en seis meses y
// se cree a salvo. Con 10 el corte separa de verdad al que participa del que
// solo ocupa plaza.
//
// La fuente son las DOS listas: los miembros con menos de 10 mensajes contados
// y los que no aparecen en el contador (cero mensajes, el contador ni los
// conoce, así que hay que sacarlos de la lista de participantes).

// Remate de !inactivos: va en cursiva al final, debajo de la lista de nombres.
// Dos cosas que cumplen todas: atacan el VALOR SOCIAL de la persona en el
// grupo (no su físico ni su vida) y terminan en un remate. Sin remate no es un
// chiste, es una queja.
let AVISO_PURGA = [
  'He mirado lo que habéis escrito por si había algo que salvar. No hay ni para insultaros bien.',
  'Hay gente que ha escrito más que vosotros solo discutiendo dónde se cenaba. Vosotros ni os enterasteis de que había cena.',
  'Si os vais, me entero por esta lista, no porque os eche de menos.',
  'Hay gatos que han escrito más que vosotros pisando el móvil.',
  'No habláis, no molestáis y no folláis. Por lo menos molestad.',
  'Más ruido que vosotros hace una pareja follando con los suegros en casa.',
  'He contado vuestros mensajes mientras me rascaba los huevos. Me ha sobrado tiempo para los dos.',
  'Cambio a cualquiera de vosotros por una piedra. La piedra no deja en visto.',
  'Sois relleno. Y del malo, del que se aparta con el tenedor.',
  'Os he tenido que buscar en la lista de miembros. En el chat no había ni rastro.',
  'No habéis abierto la boca ni para bostezar.',
  'Vuestra relevancia en el grupo, calculada dos veces por si acaso: cero.',
  'No sé si estáis callados o atragantados. Por si acaso, os doy en la espalda con el pie.',
  'Podéis hablar, que no estáis en la sala de espera del dentista.',
  'Un bot de spam aporta más que vosotros. Y a ese por lo menos lo puedo bloquear.',
  'Os leéis el grupo entero cada día como mirones de mierda y no soltáis ni un puto jaja.',
  'Ese número al lado de vuestro nombre son todos vuestros mensajes. No falta ninguno, lo he mirado.',
  'Aquí hay gente que habla y gente que hace bulto. El bulto sois los de arriba.',
  'Ni una bronca habéis tenido. Con la de gilipoyas que hay aquí para elegir.',
  'Estáis en un grupo de amigos y no habéis hecho ni uno.',
  'No os echo por caerme mal. Para caerme mal tendríais que haber dicho algo.',
  'Todo lo que habéis escrito aquí se lee en lo que tarda un pedo en oler.',
  'Vuestro silencio no da misterio. Da sueño.',
  'Os invitan a la fiesta y os quedáis en la puerta oliendo los abrigos.',
  'Si alguien os fuera a echar de menos, ya lo habría dicho. Nadie ha dicho nada.',
  'Este aviso ya es más largo que cualquier cosa que hayáis escrito.',
  'Habéis pasado por el grupo como quien entra en un bar solo a mear: sin pedir, sin saludar y dejando peste.',
  'Cualquiera de aquí escribe más que vosotros mientras espera el ascensor.',
  'Si esto fuera una orgía, vosotros estaríais guardando los bolsos.',
  'Os tengo en una lista, y no es la de invitados.',
  'Entráis, miráis y os vais. Ni un gato es tan rancio.',
  'La lista pone el número de cada uno y ninguno pasa de diez. Os sobran dedos para contar todo lo que habéis dicho.',
  'Os leéis las broncas como quien ve porno: en silencio y borrando el historial.',
  'Diez mensajes o menos, y ni uno para hacerle captura.',
  'De vosotros solo sabemos la foto de perfil. Y tampoco es que ayude.',
  'Unos aportan chistes y otros mierda, pero aportan. Vosotros ni mierda habéis dejado.',
  'Estáis por debajo del corte, y el corte era escribir algo. Lo que fuera. Un puto «ok».',
  'Estaba esperando a que dijerais algo para meterme con vosotros. Me he cansado de esperar.',
  'Tenéis el grupo en silencio, y el grupo a vosotros también.',
  'Si os cruzan por la calle, nadie de aquí sabría que sois vosotros. Ni ganas.',
  'Se os abrió la puerta, entrasteis y ahí seguís, en el felpudo.',
  'Ahí tenéis la cifra. Enmarcadla, que más alto no vais a llegar.',
  'Seguro que en otro grupo sois la hostia. En este sois la lista de arriba.',
  'He tenido que hacer una lista solo para poder nombraros. Si no, no salía el tema.',
  'Diez mensajes o menos. La gente entra, hace amigos, los pierde y se va, y vosotros seguís cargando.',
]

const UMBRAL_INACTIVO = 10;

// Cabecera de !inactivos: va en negrita y es lo primero que se lee. La amenaza
// tiene que aparecer SIEMPRE y en el mismo sitio: si dependiera del azar, la
// mitad de las veces la lista se leería como un ranking cualquiera.
let AMENAZAS = [
  'Escribid algo o a la calle. Y no va a preguntar nadie por vosotros.',
  'La próxima vez que pase por aquí, esta lista va a estar vacía. O escribís o la vacío yo.',
  'Tenéis lo que tarde yo en aburrirme. Luego, a la puta calle y sin despedida.',
  'O dais señales de vida o doy la orden de desahucio.',
  'Una palabra. Una. O estáis fuera.',
  'Os voy a echar, y no os iban a echar de menos ni en un grupo de dos.',
  'De esta lista se sale escribiendo o de una patada en el culo.',
  'Voy a pasar la escoba. Quien no hable, al recogedor.',
  'Tengo el dedo en el botón y vuestros nombres delante. Vosotros veréis.',
  'Os voy a sacar y aquí no se va a notar ni el aire al cerrar la puerta.',
  'Escribid o fuera. Y no me vengáis luego con quejas, que eso también es escribir.',
  'Ya os tengo en la lista de expulsión. No me corre prisa, que vosotros tampoco la habéis tenido.',
  'Abrís la boca o abro yo la puerta.',
  'Hablad ahora o callad para siempre, pero fuera de aquí.',
  'Quedáis avisados: echo sin preguntar y duermo de puta madre.',
  'Un punto. Una coma. Un pedo. Algo, o a la calle.',
  'Sobráis. Y lo que sobra lo tiro.',
  'Hoy toca limpieza, y la mierda está en la lista de abajo.',
  'Os vais a ir igual que habéis estado: sin que nadie se entere.',
  'Esta es la lista de expulsar. Si veis vuestro nombre, id recogiendo.',
  'Escribid u os borro. Total, para lo que hay que borrar.',
  'Me sobran motivos y me sobráis vosotros. Escribid o fuera.',
  'No os echo por nada que hayáis hecho. Es que no habéis hecho una mierda.',
  'Escribid ya o le doy vuestro sitio a alguien con sangre en las venas.',
  'Aquí no se negocia ni se llora: o escribís o fuera.',
  'Se me ha acabado la paciencia. Lo siguiente que se acaba sois vosotros.',
  'Lo próximo que os llegue de este grupo va a ser la expulsión.',
  'Voy a hacer hueco, y de momento el hueco sois vosotros.',
  'Última oportunidad. Y la doy porque hoy me pilláis de buenas.',
  'El grupo ya funciona sin vosotros. Yo solo voy a hacerlo oficial.',
  'Contad algo, aunque sea mentira. O fuera.',
  'Salir de esta lista cuesta un mensaje. Quedarse cuesta el grupo.',
  'Os va a expulsar un bot. Ni una persona del grupo se ha tomado la molestia.',
  'Escribid, joder, lo que sea. No pido calidad, pido pulso.',
  'Esto no es un aviso, es una cuenta atrás. Y voy por el dos.',
]


async function calcularInactivos(sock, jid, groupMeta) {
  // Dos fuentes que hay que cruzar:
  //  · el contador sabe cuantos mensajes tiene cada uno QUE HAYA ESCRITO;
  //  · a los de cero mensajes el contador ni los conoce, asi que salen de la
  //    lista de participantes restando a todo el que aparezca en el contador.
  //
  // Se guardan TODAS las formas conocidas de cada uno (id, lid, telefono)
  // porque el conteo pudo anotarse bajo una y el participante figurar con otra.
  // El indice apunta cada forma a la ENTRADA del contador, no a su numero. Antes
  // guardaba el numero y luego se tomaba el maximo entre las formas, y eso
  // infravaloraba a quien tiene el conteo partido en dos entradas (por ejemplo
  // 6 bajo su @lid y 7 bajo su telefono, porque el par LID<->telefono no se
  // conocia cuando se anotaron): la cuenta real son 13 y salia como 7, o sea
  // marcado de inactivo sin serlo. Guardando la entrada se pueden sumar las
  // distintas SIN contar dos veces la misma cuando dos formas apuntan a ella.
  const contados = await getActiveUsers(jid, 1);
  const entradaPorForma = new Map();
  for (const u of contados) {
    for (const f of [bareJid(u.jid), canonicalJid(u.jid)]) {
      if (!entradaPorForma.has(f)) entradaPorForma.set(f, u);
    }
  }

  // Entradas del contador que no casan con NINGUN miembro y estan bajo un @lid:
  // son identidades sin resolver, no ex-miembros (un ex-miembro con telefono se
  // reconoce por su forma). Su existencia significa que este cruce esta
  // incompleto y que un cero puede no serlo.
  const formasDeMiembros = new Set();
  for (const p of groupMeta.participants) {
    for (const f of [p?.id, p?.lid, p?.phoneNumber].filter(Boolean)) {
      formasDeMiembros.add(bareJid(f));
      formasDeMiembros.add(canonicalJid(f));
    }
  }
  const hayLidsSinResolver = contados.some((u) => {
    const c = canonicalJid(u.jid);
    return String(c).endsWith('@lid') && !formasDeMiembros.has(c) && !formasDeMiembros.has(bareJid(u.jid));
  });

  const sinCruzar = [];
  const flojos = [];
  for (const p of groupMeta.participants) {
    const formas = [p?.id, p?.lid, p?.phoneNumber].filter(Boolean);
    if (!formas.length) continue;
    // Ni el bot ni el owner tier salen en la lista. Ni el guardián (27 dic): no
    // escribe nunca, así que salía siempre el primero, con un 0 y siendo admin, y
    // si le habían quitado el admin *!inactivos purge* lo echaba.
    if (isBotJid(sock, p.id)) continue;
    if (formas.some((f) => esGuardian(f, groupMeta))) continue;
    if (isOwner(p.id, false, groupMeta) || isMainOwner(p.id, false, groupMeta)) continue;

    // Se reunen las entradas distintas que casan con alguna de sus formas y se
    // suman una sola vez cada una.
    const suyas = new Set();
    for (const f of formas) {
      for (const forma of [bareJid(f), canonicalJid(f)]) {
        const e = entradaPorForma.get(forma);
        if (e) suyas.add(e);
      }
    }
    let n = 0;
    for (const e of suyas) n += e.count;

    // NO SE ACUSA DE CERO CUANDO EL CRUCE ES IMPOSIBLE.
    //
    // Si en el contador hay entradas bajo un @lid que no casan con ningun
    // miembro, es que hay identidades sin resolver: esas entradas SON de
    // alguien de la lista, solo que no se sabe de quien. Decir "0 mensajes" de
    // uno al que no se le puede cruzar nada es inventarse un dato, y de ahi
    // salio el que aparecio con cero habiendo escrito veinticinco.
    //
    // Solo se calla en el caso en que el cruce es DEMOSTRABLEMENTE imposible:
    // hay huerfanos por @lid Y la metadata no da ninguna forma @lid de esta
    // persona. En un grupo sano no salta, porque la metadata trae las dos
    // formas de cada miembro; y sin huerfanos tampoco.
    if (n === 0 && hayLidsSinResolver && !formas.some((f) => String(f).endsWith('@lid'))) {
      sinCruzar.push(p.id);
      continue;
    }
    // "entre 0 y 10" incluye el 10: quien lleva justo diez esta igual de
    // ausente que quien lleva nueve, y dejarlo fuera por uno era un corte que no
    // significaba nada.
    if (n <= UMBRAL_INACTIVO) flojos.push({ jid: p.id, count: n });
  }

  return { flojos, sinCruzar };
}

async function cmdInactivos(sock, msg, groupMeta, args = []) {
  const jid = msg.key.remoteJid;
  if (!jid.endsWith('@g.us')) {
    return sock.sendMessage(jid, { text: aviso(SOLO_GRUPOS, jid, 'grupos') }, { quoted: msg });
  }
  const sender = getSender(msg);
  if (PURGA.has(String(args?.[0] || '').toLowerCase())) {
    return purgaInactivos(sock, msg, groupMeta, args);
  }
  // Mass-mention + amenaza de expulsión: es de admins, como !tagall. El cobro
  // va DESPUES del permiso, igual que !count: si no, un miembro pagaba 35 por
  // un "solo admins".
  if (!isGroupAdmin(sender, msg.key.fromMe, groupMeta)) {
    return sock.sendMessage(jid, { text: aviso(SOLO_ADMINS, jid, 'admins') }, { quoted: msg });
  }
  if (!groupMeta?.participants?.length) {
    return sock.sendMessage(jid, {
      text: 'No pude leer la lista de miembros del grupo ahora mismo. Prueba otra vez en un rato.',
    }, { quoted: msg });
  }
  const { flojos, sinCruzar } = await calcularInactivos(sock, jid, groupMeta);

  const pago = await cobrar(jid, sender, 'inactivos', { fromMe: msg.key.fromMe, groupMeta });
  if (!pago.ok) {
    return sock.sendMessage(jid, { text: textoSinSaldo('inactivos', pago, jid) }, { quoted: msg });
  }

  if (sinCruzar.length) {
    logger.warn(
      `!inactivos en ${jid}: ${sinCruzar.length} miembro(s) sin cruzar por identidades @lid sin resolver; ` +
      `no se les cuenta como cero. Se arregla solo en cuanto escriban una vez.`);
  }

  if (!flojos.length) {
    return sock.sendMessage(jid, {
      text: `Todo el mundo pasa de ${UMBRAL_INACTIVO} mensajes. Hoy me quedo con las ganas de echar a alguien.`,
    }, { quoted: msg });
  }

  // Los mas callados primero: son los que primero se van.
  flojos.sort((a, b) => a.count - b.count);

  // UN SOLO MENSAJE. Trocearlo en tandas quedaba fatal: el grupo recibía tres
  // mensajes seguidos del bot y la broma se diluía en el tercero.
  //
  // Y aun así los notifica a TODOS, incluso a los que no caben en el texto: la
  // notificación de WhatsApp la dispara el array `mentions`, no el hecho de que
  // el @ aparezca escrito. Así que se listan los que quepan y se mencionan
  // todos. Al que no sale escrito le llega el aviso igual, que es lo que
  // importa — el que menos entra al grupo es justo el que no puede quedarse sin
  // enterarse.
  // LA AMENAZA VA ARRIBA, de título.
  //
  // Estaba al final, después de la lista de nombres, y ahí no la leía nadie: en
  // WhatsApp un mensaje largo llega plegado y lo único que se ve sin desplegarlo
  // son las primeras líneas. El aviso de expulsión — que es el motivo entero del
  // comando — quedaba justo en la parte que hay que pulsar para leer.
  //
  // Ahora es lo primero que se ve, en negrita y solo. El recuento pasa a ser una
  // línea de contexto debajo, que es lo que es.
  const cuantos = flojos.length === 1 ? '1 miembro' : `${flojos.length} miembros`;
  const cabecera =
    `*${pickFresh(AMENAZAS, `${jid}|inactivos|amenaza`)}*\n` +
    `_${cuantos} con ${UMBRAL_INACTIVO} mensajes o menos:_\n\n`;
  const amenaza = `\n\n_${pickFresh(AVISO_PURGA, `${jid}|inactivos`)}_`;

  // Se van metiendo nombres mientras el mensaje quepa holgado en uno de
  // WhatsApp (el límite real ronda los 4096; se deja margen para la cabecera,
  // la amenaza y los emojis que meta el cliente).
  const TOPE_TEXTO = 3200;
  const lineas = [];
  let usado = cabecera.length + amenaza.length;
  for (const u of flojos) {
    const linea = `@${u.jid.split('@')[0]} — ${u.count === 1 ? '1 mensaje' : `${u.count} mensajes`}`;
    if (usado + linea.length + 1 > TOPE_TEXTO) break;
    lineas.push(linea);
    usado += linea.length + 1;
  }
  const sobran = flojos.length - lineas.length;

  const text = cabecera + lineas.join('\n') +
    (sobran ? `\n_y ${sobran} más, que también acaban de recibir la notificación._` : '') +
    amenaza;

  await sock.sendMessage(jid, { text, mentions: flojos.map(u => u.jid) }, { quoted: msg });
}


// !inactivos purge — el dueño echa de golpe a los de la lista.
//
// Lo pidio el dueño: la lista amenazaba con una expulsion que nunca pasaba.
// Ahora pasa, pero solo si la lanza el tier dueño, y en dos tiempos: el primer
// !inactivos purge dice a cuantos va a echar, y hace falta un
// !inactivos purge confirmar en los dos minutos siguientes. Una expulsion en
// masa por una tecla mal pulsada no se deshace.
//
// No se echa a los admins (un admin que no escribe es cosa de quitarle el
// admin primero), ni al tier dueño, ni al bot, ni a quien no se pudo cruzar
// (calcularInactivos ya los deja fuera: no se echa a nadie por un cero que no
// es seguro). Sin cobro: es del dueño.
const PURGA = new Set(['purge', 'purga', 'echar']);
const CONFIRMA = new Set(['confirmar', 'confirmo', 'si', 'sí', 'ya']);
const PURGA_VENTANA_MS = 2 * 60 * 1000;
const PURGA_TANDA = 20;
const purgasPendientes = new Map();   // grupo -> caducidad

async function purgaInactivos(sock, msg, groupMeta, args) {
  const jid = msg.key.remoteJid;
  const sender = getSender(msg);
  if (!isOwner(sender, msg.key.fromMe, groupMeta)) {
    return sock.sendMessage(jid, { text: avisoPermiso(jid, sender, groupMeta) }, { quoted: msg });
  }
  if (!groupMeta?.participants?.length) {
    return sock.sendMessage(jid, {
      text: 'No pude leer la lista de miembros del grupo ahora mismo. Prueba otra vez en un rato.',
    }, { quoted: msg });
  }
  if (!isBotAdmin(sock, groupMeta)) {
    return sock.sendMessage(jid, { text: 'No soy admin aquí. Hacedme admin o dejad de pedirme cosas.' }, { quoted: msg });
  }

  const { flojos } = await calcularInactivos(sock, jid, groupMeta);
  const echables = flojos.filter((u) => !isAdmin(groupMeta.participants, u.jid));
  const admins = flojos.length - echables.length;
  if (!echables.length) {
    purgasPendientes.delete(jid);
    return sock.sendMessage(jid, {
      text: admins
        ? `Los únicos que no pasan de ${UMBRAL_INACTIVO} mensajes son admins. Quítales el admin primero.`
        : `Todo el mundo pasa de ${UMBRAL_INACTIVO} mensajes. Hoy me quedo con las ganas de echar a alguien.`,
    }, { quoted: msg });
  }

  const confirma = CONFIRMA.has(String(args?.[1] || '').toLowerCase());
  const caduca = purgasPendientes.get(jid) || 0;
  if (!confirma || caduca < Date.now()) {
    purgasPendientes.set(jid, Date.now() + PURGA_VENTANA_MS);
    const n = echables.length === 1 ? '1 miembro' : `${echables.length} miembros`;
    return sock.sendMessage(jid, {
      text: `*${n}* con ${UMBRAL_INACTIVO} mensajes o menos van a la calle.` +
        (admins ? ` Hay ${admins} admin${admins === 1 ? '' : 's'} en la lista que no se tocan.` : '') +
        `

Para hacerlo: *!inactivos purge confirmar* en los próximos dos minutos.`,
    }, { quoted: msg });
  }
  purgasPendientes.delete(jid);

  const ids = echables.map((u) => u.jid);
  const { avisoDeKick } = require('./group');
  await sock.sendMessage(jid, avisoDeKick(ids, jid));

  const hechos = [], fallidos = [];
  for (let i = 0; i < ids.length; i += PURGA_TANDA) {
    const tanda = ids.slice(i, i + PURGA_TANDA);
    const r = await aplicarParticipantes(sock, jid, tanda, 'remove', groupMeta);
    hechos.push(...r.ok);
    fallidos.push(...r.fallidos.map((f) => f.jid));
    if (i + PURGA_TANDA < ids.length) await new Promise((res) => setTimeout(res, 1500));
  }
  logger.info(`!inactivos purge en ${jid}: ${hechos.length} fuera, ${fallidos.length} fallidos`);
  if (!fallidos.length) return;
  return sock.sendMessage(jid, {
    text: `Fuera ${hechos.length}. No pude echar a ${fallidos.map((j) => `@${String(j).split('@')[0]}`).join(' ')}.`,
    mentions: fallidos,
  }, { quoted: msg });
}

module.exports = { cmdVs, cmdFantasmas, cmdInactivos, _VS_AJUSTADO: VS_AJUSTADO };
