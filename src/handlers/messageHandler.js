const fs = require('fs');
const { pickFresh, withTimeout } = require('../utils/helpers');
const config = require('../config');
const { isBotEnabled, incrementStat, isAntiLinkEnabled, isSoloAdminsEnabled, isAntiBusinessEnabled, vistoActivo } = require('../utils/state');
const { auraApagada, avisarApagada, pausaDeAura } = require('../utils/auraSwitch');
const { cobrar: cobrarAura, devolver: devolverAura, textoSinSaldo, esSinServicio } = require('../utils/auraCobro');
const { increment: incrementMsgCount } = require('../utils/messageCounter');
const { aprenderDeMensaje } = require('../utils/usuarios');
const { recordName } = require('../utils/nombreStore');
const { recordFacts, recordDevice, getMemberFacts } = require('../utils/nickStore');
const { noteOffence, forget, yaAvisado, marcarAvisado, olvidarAviso } = require('../utils/mediaSpam');
const { isAllowed, noteWarning, resetWarnings, MAX_AVISOS } = require('../utils/linkPerms');
const spamTexto = require('../utils/spamTexto');
const { pullaExpulsion, avisarYEchar, echarCallado } = require('../utils/pullaExpulsion');
const stickerSonido = require('../utils/stickerSonido');
const { tienePase, gastarIndulto } = require('../utils/roboStore');
const { banAccount } = require('../utils/banlist');
const { businessEvidence } = require('../utils/businessCheck');
const { aplicarAUno } = require('../utils/participantes');
const { allForms } = require('../commands/fk');
const { checkCasinoMilestone } = require('../utils/casino');
// LOS COMANDOS YA NO SE IMPORTAN AQUI. Cada fila del registro (comandos.js)
// pide su modulo cuando se usa por primera vez: percentLabels.js son 343 KB,
// robo.js 184, aura 98, roast+wingman ~137, y parsearlos al arrancar clavaba el
// event loop antes de poder contestar. Aqui solo se queda lo que usa el camino
// caliente de cada mensaje: isMuted (group.js), allForms (fk.js) y lo del
// privado del owner y los medios citados (k.js).
const { hallarMedio } = require('../commands/k');
const { puedeOculto, respuestaOculta, nombreDe, loLeeOtro } = require('../utils/oculto');
const { isMuted } = require('../commands/group');
const { maybeIndex } = require('../utils/pfpIndexer');
const acciones = require('../commands/acciones');
const { construirListas, cargarComando } = require('./comandos');
const { dueñoEnPrivado, isOwner, isMainOwner, isGroupAdmin, isAdmin, isBotAdmin, isBotJid, esBotCreador, extractText, getSender, getTarget, contextoDe, canonicalJid, sameUser, indexGroupMeta, resolverLid, conocerLid, faltaConocer, esGuardian, rememberMapping } = require('../utils/wa');
const { sinApelativo } = require('../utils/vocativo');
const logger = require('../utils/logger');
const rival = require('../utils/rival');
const bitacoraEstados = require('../utils/bitacoraEstados');
const { archivarVerUnaVez, esperaArchivo } = require('../utils/verUnaVez');

const { clasificarMensaje, classifyLinks, textoParaEnlaces, esInvitacionNativa, PERMISO_ENLACE, puedeAnunciar, anotarTropiezo, perfilMirado, PERFIL_NORMAL_VALE_MS } = require('../utils/antilink');
const { MAL_ESCRITO, OBJETIVO_DIA_CARTEL, AL_BOT, AL_BOT_MENCION, VER_UNA_VEZ, HA_PETADO } = require('../data/avisos');
const { cartelDelDia } = require('../utils/objetivoDia');
const { aviso, pickBaraja } = require('../utils/helpers');

// LOS COMANDOS DE ACCION, EN UN SITIO. Se sacan del propio modulo para no
// tenerlos escritos seis veces —dispatcher, cobro, metadata, lentos y las dos
// vistas del menu—, que es exactamente como se desincronizan.
//
// Y se sacan las ACTIVAS, no todas: una accion sin frases escritas esta
// apagada, y aqui eso significa que no pide metadata, no entra en el
// interruptor del aura y no tiene handler. Su nombre queda reservado
// (RESERVADOS, abajo): el comando se comporta como si nadie hubiera escrito
// nada, y ningun comando futuro se lo puede llevar.
const NOMBRES_ACCION = acciones.ACTIVAS;
const ALIAS_ACCION = acciones.ALIAS_ACTIVOS;

// LAS LISTAS POR COMANDO, Y LO QUE HACE CADA UNO, SALEN DEL REGISTRO
// (src/handlers/comandos.js). Antes eran siete listas escritas a mano aqui y un
// switch de 790 lineas que repetia los alias; ahora un comando es UNA fila alli
// y hereda todo. Los comentarios de cada lista se quedan donde estaban: siguen
// explicando por que cada comando esta en cada una.
const consumo = require('../utils/consumo');
const LISTAS = construirListas({
  ALIAS_ACCION,
  familiaDe: (c) => NOMBRES_ACCION.find((n) => acciones.ACCIONES[n].cmds.includes(c)),
});
const CMDS_PORCENTAJE = LISTAS.CMDS_PORCENTAJE;
const EJECUTA = LISTAS.EJECUTA;
// Los comandos ocultos y quien puede usarlos (`oculto` en su fila). Ver la
// puerta en handleMessage y utils/oculto.js.
const OCULTO = LISTAS.OCULTO;

// Lo que el registro pide con `de(...)`: su modulo de src/commands, o este
// mismo fichero para lo poco que vive aqui dentro (*!diag* lee sus guardas).
// Es una funcion y no una tabla porque cmdDiag se declara mas abajo.
const cargarDe = (mod) => (mod === 'manejador' ? { cmdDiag } : cargarComando(mod));

// Los nombres de las acciones SIN frases: el bot no las hace, pero el nombre
// queda reservado. Se callan del todo —ni cobro, ni corrector— como si nadie
// hubiera escrito nada, y ningun comando futuro se los puede llevar.
const RESERVADOS = new Set(Object.values(acciones.ACCIONES).flatMap((a) => a.cmds)
  .filter((c) => !EJECUTA.has(c)));

// Commands that need group metadata — skip the network call for everything else
// autoaccept mira DOS cosas que solo estan en la metadata: si quien lo pide es
// admin y si el bot lo es. Sin ella daba las dos por falsas: contestaba "no
// soy admin" siendo admin, y a un admin que no fuera el owner se llevaba un
// "Solo admins". El comando acababa en manos del owner sin que nadie lo
// hubiera decidido.
// !limpiar encadena borrados de admin y comprueba isOwner: sin metadata no
// resuelve el LID del dueño y el comando mas destructivo de mensajes se le
// quedaria mudo, o peor, se lo tragaria un admin que llega por telefono.
// sacar/echar/silenciar/callar/banear/ban/desbanear/unban ESTABAN FUERA, y sus
// hermanos dentro. Sin metadata isGroupAdmin no puede resolver quien es admin
// en un grupo LID, asi que estos alias no expulsaban ni silenciaban a nadie:
// el comando existia, contestaba "solo los admins" al admin que lo escribia.
// Los detecta ahora `npm run check`.
// !r menciona a TODO el grupo para que vean el aviso; la orden es solo para
// los nuevos. Sin metadata no hay lista y el ping sale vacio.
// !p / !purge comprueban isMainOwner y sin metadata no resolverian su LID:
// el comando mas destructivo del bot se le quedaria mudo justo al unico que
// lo puede usar.
// importancia (alias de relevancia), quemar/destruir (de roast) y muertos (de
// fantasmas) COBRAN desde que se metieron en COBRO_CENTRAL, y sin metadata
// auraCobro no reconoce al owner: le cobraba a quien va exento.
// s, sticker, stk: cmdSticker SI recibe groupMeta
// Los que cobran aura SI necesitan groupMeta: auraCobro exime al owner tier y
// sin la metadata no puede resolver quien lo es, asi que al owner le cobraria.
// piropo y wingman COBRAN (30, como !rizz) y no estaban aqui, asi que cobraban
// sin metadata: sin ella isOwner no puede reconocer al owner tier en un grupo
// LID y se le cobraba a quien va exento. Lo mismo con los alias en español de
// !play, que cobran por dentro mientras 'play' si estaba en la lista.
// toimg, stimg, tovid: tambien cobran desde que el aura es moneda
// ttp, texto e iq ESTABAN FUERA y cobran los tres. Se sacaron porque sus
// handlers no usan groupMeta, asi que pedirla solo añadia una peticion de red
// —hasta 8 s con la cache fria— antes de ejecutarlos.
//
// El razonamiento era bueno y ha dejado de serlo: la metadata NO la pide el
// handler, la pide el COBRO, que exime al owner y sin ella no puede resolver
// su LID. O sea que el ahorro se pagaba cobrandole al owner en los grupos LID,
// que es justo donde esta el bot. Y desde que META_TTL son 10 min con la
// consulta compartida, el coste que justificaba el intercambio casi no existe:
// la cache fria pasa de ser cada 30 s a cada 10 min, y una sola vez.
// aura, guia, aurahelp, guiaaura: la guia entra por cmdAura, que exime al owner de pagar
// vs, versus: cmdVs receives groupMeta for isOwner/isGroupAdmin checks
// top5, top10: el sorteo cruza los conteos con la lista de miembros
// 'top' y 'ranking' NO ESTABAN, y son el ranking de aura. Sin metadata
// soloMiembros() no puede filtrar y DEVUELVE A TODO EL MUNDO, asi que *!top*
// listaba a gente que ya se habia ido del grupo mientras *!aura top* no. Dos
// formas del mismo comando dando rankings distintos.
//
// Y ahora ademas hacen falta porque *!top 10 <tema>* se desvia al sorteo, que
// cobra: sin metadata el cobro no reconoce al owner en grupos LID.
// k: isOwner necesita la metadata para resolver el LID del owner
// relevancia, relevance: isMainOwner necesita meta para resolver LID → teléfono
// !casino es la puerta directa a lo mismo que !aura hoy, y ese texto NO se le
// contesta al owner principal (le sacaba "Mensajes hoy: 0", que es justo la
// contradiccion que lo delata). Sin metadata isMainOwner no resuelve su LID en
// los grupos modernos y el aviso se le colaria por esta via.
// Owner-gated commands also need meta in groups to resolve LID → phone
// for isOwner checks (otherwise co-owners always fail in modern groups).
// !visto comprueba isMainOwner: sin metadata no resuelve su LID en un grupo
// moderno y el dueño se quedaria fuera de su propio interruptor.
// !cachelist cobra por el dispatcher. Sin metadata isOwner no resuelve el LID
// y se le cobra al owner las 12 de aura.
// Subcomandos de aura/robo/dar con puerta propia. Sin metadata:
//   · !apostar / !dar usan isOwner/canonicalJid → el owner en @lid se trata
//     como miembro (peor acierto, transferencia partida en dos identidades);
//   · !top ya estaba, pero !saldo/!hoy/!tienda/!bote/!asalto no: mismos
//     handlers, distinta puerta, distinto tratamiento. El check de hermanos
//     no los cazaba porque NINGUNO de esos grupos estaba en la lista.
//   · !help sin meta enseña el menú de miembro a un admin que llega por @lid.
// La caja mueve saldo y vive en la misma familia que el robo: entra por lo
// mismo que sus hermanos.
// Las acciones van dirigidas a alguien: sin metadata el @ no se resuelve y en
// un grupo LID acaba mencionando a quien no es.
const NEEDS_META = LISTAS.NEEDS_META;

// La familia del aura que se congela con *!aura off*: todo lo que mueve saldo.
//
// !dar entra aunque no sea un juego. Si el resto esta congelado y las
// transferencias no, el aura se sigue moviendo por el grupo con el marcador
// supuestamente en pausa, y eso es peor que no tener interruptor.
//
// !aura NO entra: se para su tirada pero no su consulta, y esa distincion la
// hace cmdAura. Meterlo aqui apagaria tambien el ranking y el propio *!aura on*.
// ─── Cobro central ───────────────────────────────────────────────────────────
//
// Qué comando cuesta qué. Va aquí y no repartido por treinta ficheros: cobrar
// dentro de cada comando obliga a acordarse de hacerlo en cada uno nuevo, y ya
// pasó — los juegos de porcentaje llevaban meses gratis por olvido, no por
// decisión.
//
// Los de esta tabla se cobran ANTES de ejecutar nada. Si no llega el saldo, el
// comando ni se lanza.
// LOS ALIAS TAMBIEN COBRAN. El cobro mira el nombre ESCRITO, asi que un alias
// que falte aqui sale gratis mientras su canonico cobra: !quemar era gratis y
// !roast costaba 35, por el mismo comando y el mismo trabajo. Cinco estaban
// asi. Ahora el precio va en la fila del registro y el alias lo hereda.
// 'coach' NO esta: cobraba 30 y despues caia en el default con un "no existe
// ese comando". Se le cobraba al usuario por un comando que el bot no tiene.
// O se implementa el comando, o no se cobra; lo segundo es lo honesto.
// Los tres de redes cobran DENTRO (estan en COBRAN_SOLOS): devuelven el aura
// si el video no llega. Aqui entran igual para que la puerta del privado
// —«eso se juega en el grupo»— los cubra como a los demas de pago.
// Y *!x*, por lo mismo. Sin esto, en un privado no pasaba por la puerta del
// «eso se juega en el grupo»: llegaba al comando y cobraba contra el JID del
// privado, que para auraStore es un grupo nuevo con su arranque. Un monedero
// paralelo al del grupo, que no es lo que cuesta un comando: es saltarselo.
// ─── Y LOS OTROS QUINCE QUE COBRAN POR DENTRO ────────────────────────────
//
// Los de redes entraron aqui a proposito y con su nota, pero el resto de
// COBRAN_SOLOS se quedo fuera: quince comandos —*!play* el primero, que es el
// lento mas usado— que por privado llegaban al comando y cobraban contra el
// JID del privado. Para auraStore eso es un grupo nuevo con su saldo de
// arranque: un monedero paralelo que nadie del grupo ve y que no se gasta
// nunca.
//
// ESTAR AQUI NO ES COBRAR DOS VECES. Mas abajo, el cobro central se salta a
// todo lo que esta en COBRAN_SOLOS; lo unico que se gana entrando en esta
// tabla es que la puerta del privado los cubra. Es lo mismo que ya hacian
// *!tt*, *!ig*, *!pin* y *!x*.
//
// El concepto es EL MISMO con el que cobra cada uno por dentro, porque es la
// clave del contador de usos: si no coincidiera, un reembolso descontaria del
// contador equivocado y el precio de otro comando se movería solo.
// 'count' e 'inactivos' NO estan, y es a proposito. El cobro central corre
// ANTES del reparto, asi que a un miembro se le cobraba y despues el comando
// contestaba "solo los admins": pagaba por un rechazo. El catch solo
// devuelve el aura si salta una excepcion, y un return no lo es. Se cobran
// dentro, despues del permiso.
const COBRO_CENTRAL = LISTAS.COBRO_CENTRAL;
// Los que le hablan a quien nombran (por su precio, que es uno por familia): para
// el apelativo, ver el reparto.
const LE_HABLAN = new Set(['percent', 'rizz', 'piropo', 'wingman', 'roast', 'relevancia']);


// Estos YA cobran por dentro, y ahí tiene que seguir: son los que gastan un
// recurso externo (descarga, ffmpeg, API) y devuelven el aura si el recurso
// falla. Cobrarlos también aquí sería cobrar dos veces.
// LOS QUE TARDAN LO BASTANTE COMO PARA QUE HAGA FALTA AVISAR.
//
// El criterio es el reloj, no la importancia: todo lo que sale de la maquina
// —descarga, ffmpeg, una API de fuera— o lo que hace varias vueltas por la
// metadata del grupo. Lo que se resuelve en memoria (un porcentaje, un saldo,
// el menu) contesta antes de que el "escribiendo…" llegue a verse, y ahi es
// ruido.
// Saca y veta a todo el grupo por tandas, con pausa entre ellas: es de lo mas
// lento que hace el bot, y a proposito.
// Hasta mil borrados, y si faltan claves pide el historial al teléfono.
// Bajan un gif de fuera y lo pasan por ffmpeg.
const LENTOS = LISTAS.LENTOS;
// Y lo que dice cada uno si tarda mas de la cuenta (ver utils/progreso.js).
const ESPERA = LISTAS.ESPERA;
const progreso = require('../utils/progreso');

// vs/versus cobran dentro de cmdVs: tienen tres salidas sin respuesta (sin
// menciones, contra uno mismo, y el silencio contra el owner) y cobrando
// fuera se pagaba por ellas.
// Las acciones cobran dentro: piden un gif a una web de fuera y devuelven el
// aura si no llega.
const COBRAN_SOLOS = LISTAS.COBRAN_SOLOS;

// Los comandos que MUEVEN AURA y que por tanto tapa el interruptor de !aura off.
//
// ESTABA A MANO Y SE HABIA PODRIDO. Listaba seis nombres —robo, robar, duel,
// duelo, 1v1, dar, donar— y desde entonces se habian ido añadiendo alias que
// llegan a los mismos comandos sin pasar por aqui: !regalar, !transferir y
// !pagar movian aura con la economia apagada, y lo mismo !asalto, !comprar,
// !contrarobo y !atraco. O sea que el interruptor tapaba el nombre principal y
// dejaba abierta la puerta de al lado.
//
// SE ESCRIBE A MANO, Y NO ES UN PASO ATRAS: LO ERA SACARLO DEL TEXTO FUENTE.
//
// La version anterior lo derivaba con un regex sobre este mismo fichero —los
// bloques de `case` consecutivos antes de un `await cmdRobo(`— para que añadir
// un alias lo metiera solo. Sonaba bien y tenia dos fallos, los dos
// comprobados ejecutandolo:
//
//   1) CAPTURABA DE MAS. `!buscados`, `!cartel`, `!bote`, `!caja` y sus alias
//      cuelgan de cmdRobo y SOLO CONSULTAN: un ranking, el saldo del bote, el
//      de la caja. Con la economia apagada el bot se negaba hasta a enseñar el
//      cartel de buscados. Y eso contradice lo que este mismo bot ya hace en
//      !aura, donde la consulta de saldo sigue respondiendo con la dinamica en
//      pausa a proposito: apagar el juego no tiene por que apagar el marcador.
//
//   2) SE ROMPIA CON UN COMENTARIO. El regex exige que el `await` vaya pegado
//      al ultimo `case`. Meter una linea de comentario entre medias —el estilo
//      de esta casa, en cada decision— vaciaba la captura de ese bloque y esos
//      comandos se quedaban SIN interruptor, en silencio y sin que nada lo
//      dijera. Probado: con un comentario en medio, `!robo` deja de estar.
//
// Una lista a mano se pudre si nadie la vigila; el problema nunca fue la lista,
// fue que no habia guarda. Ahora la hay: `npm run check` ejecuta el registro,
// mira que nombres llegan a cmdDar/cmdRobo/cmdDuel y exige que CADA UNO este
// clasificado aqui o en SOLO_CONSULTA. Un alias sin clasificar sale en rojo.
//
// cmdAura queda fuera a proposito: mira el interruptor por dentro (ver
// auraApagada en aura.js) y tiene ramas que deben seguir contestando con la
// economia apagada, como la guia y el propio !aura on. La tienda igual: el
// catalogo se enseña y la compra se para, y eso se decide dentro de laTienda
// porque el mismo comando hace las dos cosas segun lleve o no un objeto detras.
// Meter y sacar de la caja mueven saldo: con la economia apagada, no.
const CMDS_AURA = LISTAS.CMDS_AURA;

// Los que cuelgan de los mismos comandos y SOLO LEEN. Se listan aparte, y no
// como un simple "los que no estan", para que la guarda pueda distinguir un
// comando clasificado como consulta de uno que se olvido de clasificar.
//
// tienda/shop/comprar estan aqui porque su freno vive dentro de laTienda: el
// escaparate se ve siempre, la compra se para. Taparlos desde fuera apagaria
// tambien el escaparate.
// *!vault* a secas solo mira lo que hay dentro. Es el mismo caso que
// *!bote* o *!caja*: apagar el juego no puede dejar el marcador a oscuras.
// Sus dos verbos SI estan tapados, arriba.
const SOLO_CONSULTA = LISTAS.SOLO_CONSULTA;

// Comandos que TRABAJAN sobre la foto o el vídeo que llevan adjunto. La guarda
// de medios sin "ver una vez" los deja pasar: mandar una foto con el pie *!s*
// es usar el bot, no spamear, y contarlo como ofensa acababa expulsando a gente
// por hacerse cinco stickers seguidos. Con un vídeo pasaba algo peor: se
// borraba antes de llegar al comando, así que *!s* sobre un vídeo normal no
// producía sticker nunca.
//
// Es una lista cerrada a propósito. Si valiera cualquier texto que empiece por
// el prefijo, bastaría con poner *!loquesea* de pie para saltarse la norma.
// marcarfake y fake NO estan aqui: no miran el medio adjunto, trabajan sobre
// una mencion o una cita. Tenerlos dentro era justo el atajo que esta lista
// dice impedir — bastaba con poner *!marcarfake* de pie de foto para saltarse
// la norma de ver-una-vez y el contador de rafagas.
const MEDIA_CMDS = LISTAS.MEDIA_CMDS;

// Expulsa y dice si WhatsApp lo aceptó DE VERDAD.
//
// La llamada devuelve un resultado por participante y puede rechazar la
// expulsión (privacidad, el objetivo es admin, el bot perdió el admin entre
// medias). Las guardas automáticas la lanzaban sin mirar y anunciaban la
// expulsión igual, así que el bot afirmaba haber echado a alguien que seguía
// sentado en el grupo — el mismo fallo que ya se corrigió en las purgas.
// QUE ID SE BORRA CUANDO EL MENSAJE ES UNA EDICION.
//
// Al editar, WhatsApp manda un evento NUEVO (un protocolMessage) que lleva el
// texto nuevo dentro y, aparte, la key del mensaje ORIGINAL. El detector ya
// miraba dentro del sobre —por eso caza el enlace metido al editar—, pero
// despues borraba `msg.key.id`, que es el id del evento de edicion. Borrar el
// evento no quita nada de la pantalla: el mensaje original se queda ahi con el
// enlace puesto. O sea que la mitad util del arreglo anterior no llegaba a
// pasar.
//
// Se mira la key del original y, si no viene, se usa la del propio mensaje.
function idABorrar(msg) {
  const m = msg?.message;
  return (
    m?.protocolMessage?.key?.id ||
    m?.editedMessage?.message?.protocolMessage?.key?.id ||
    msg?.key?.id
  );
}

// BORRA Y DICE SI NO PUDO.
//
// Las llamadas a borrar llevaban todas `.catch(() => {})`. Si WhatsApp rechaza
// el borrado —el bot dejo de ser admin a mitad, el mensaje ya es viejo, la
// clave no es la que espera— no se enteraba nadie: el bot anunciaba "Borrado."
// con el mensaje todavia puesto delante del grupo, y en el log no quedaba ni
// rastro. Es exactamente el fallo que ya se corrigio con las expulsiones que se
// anunciaban sin haber ocurrido, y estaba repetido aqui.
async function borrarMensaje(sock, jid, msg, sender, motivo) {
  try {
    await sock.sendMessage(jid, {
      delete: {
        remoteJid: jid,
        fromMe: Boolean(msg?.key?.fromMe),
        id: idABorrar(msg),
        participant: sender,
      },
    });
    return true;
  } catch (e) {
    // CON DETALLE SUFICIENTE PARA NO NECESITAR UNA SEGUNDA VEZ.
    //
    // Baileys manda esto como borrado de ADMIN —`edit='8'`, el mismo que usa la
    // app cuando un admin quita el mensaje de otro—, asi que si el servidor lo
    // rechaza el motivo es suyo y hay que verlo entero: que tipo de sobre era,
    // con que clave se pidio y que contesto. Un `not-authorized` a secas no
    // distingue "no eres admin" de "este tipo de mensaje no se puede revocar".
    const tipos = Object.keys(msg?.message || {}).join(',') || 'sin message';
    logger.warn(`no pude borrar ${motivo} en ${jid} de +${String(sender).split('@')[0]}`
      + ` — tipos=[${tipos}] id=${idABorrar(msg)} respuesta: ${e?.output?.content?.[0]?.attrs?.type || e?.message || e}`);
    return false;
  }
}

// ─── EL BORRADO DE UNA HISTORIA DE GRUPO, TAMBIÉN CON SU MARCA (13 nov) ─────
//
// Una historia subida al grupo no vive en el chat: vive en la fila de
// historias del grupo, y quien la sube la manda con `<meta
// is_group_status="true">` para que cada teléfono la ponga ahí. El borrado de
// admin de siempre (`edit=8`) sale sin esa marca, y un teléfono que busca el
// mensaje en el chat no lo encuentra. El dueño lo vio desde el otro lado: en
// el iPhone un admin sí la quita para todos.
//
// Se mandan los dos: el de siempre, que quita lo que esté en el chat, y el
// mismo con la marca de historia. Pedir dos veces el borrado de un mismo
// mensaje no hace nada la segunda, y si el servidor no acepta el marcado, se
// queda el de siempre. Solo para historias: una mención del grupo en un
// estado (groupStatusMentionMessage) es un mensaje del chat y va sin marca.
const ES_HISTORIA_PROPIA = /groupStatusMessage|isGroupStatus|cabecera/;
async function borrarHistoria(sock, jid, msg, sender, porQue = '') {
  const borrado = await borrarMensaje(sock, jid, msg, sender, 'un estado subido al grupo');
  if (!ES_HISTORIA_PROPIA.test(porQue) || /Mention/i.test(porQue) || typeof sock.relayMessage !== 'function') return borrado;
  try {
    await sock.relayMessage(jid, {
      protocolMessage: {
        type: 0,   // REVOKE
        key: { remoteJid: jid, fromMe: Boolean(msg?.key?.fromMe), id: idABorrar(msg), participant: sender },
      },
    }, {
      additionalAttributes: { edit: '8' },
      additionalNodes: [{ tag: 'meta', attrs: { is_group_status: 'true' } }],
    });
    return true;
  } catch (e) {
    logger.warn(`historia en ${jid}: el borrado con marca de historia no salió (${e?.message || e}); queda el de siempre`);
    return borrado;
  }
}

// ─── UN SILENCIADO NO HABLA: LO QUE ESCRIBA SE BORRA PARA TODOS ─────────────
//
// El mute solo frenaba COMANDOS. Vivia ciento cincuenta lineas mas abajo, justo
// detras del reconocimiento del prefijo, asi que a quien estaba muteado se le
// caia el `!aura` y se le quedaba en pie todo lo demas: el spam, la discusion,
// los audios. Silenciar a alguien que puede seguir escribiendo no silencia a
// nadie; el castigo era «no puedes jugar con el bot».
//
// Ahora se borra. El bot quita el mensaje PARA TODOS —el mismo borrado de admin
// que usan el antilink y el anti-estados, `edit='8'`— y el mensaje deja de
// existir para el grupo.
//
// SIN ANUNCIAR NADA. El muteo ya se anuncio cuando se puso: un aviso por cada
// mensaje borrado convierte el castigo en el doble de ruido del que quita, y es
// exactamente lo que se decidio para la lista negra.
//
// LO QUE NO SE BORRA:
//   · el tier dueño, que no lo silencia nadie (misma regla que abajo)
//   · los sobres sin contenido —reacciones, votos, SKDM—: no hay mensaje que
//     quitar de la pantalla, y pedir el borrado de una reaccion es un viaje a
//     WhatsApp que no hace nada
//   · lo que el propio bot manda
const avisadoSinAdminMute = new Map();
const AVISO_MUTE_SIN_ADMIN_MS = 60 * 60 * 1000;

// Devuelve true si el mensaje se ha quitado de la pantalla del grupo.
async function borrarDeSilenciado(sock, jid, msg, sender, meta) {
  if (esSobreSinContenido(msg.message)) return false;
  // SIN ADMIN NO HAY BORRADO, y eso no puede pasar en silencio: desde el grupo
  // se ve un mute que no hace nada, que es el fallo que este cambio arregla.
  if (!isBotAdmin(sock, meta)) {
    const ultimo = avisadoSinAdminMute.get(jid) || 0;
    if (Date.now() - ultimo > AVISO_MUTE_SIN_ADMIN_MS) {
      avisadoSinAdminMute.set(jid, Date.now());
      if (avisadoSinAdminMute.size > 200) avisadoSinAdminMute.delete(avisadoSinAdminMute.keys().next().value);
      logger.warn(`mute en ${jid}: no soy admin, no puedo borrar lo que escribe +${String(sender).split('@')[0]}`);
    }
    return false;
  }
  return borrarMensaje(sock, jid, msg, sender, 'un mensaje de alguien silenciado');
}

// Esta era la UNICA de las siete copias que lo hacia bien, y solo porque ya se
// habia corregido aqui despues de que el bot anunciara expulsiones que no
// ocurrieron. Ahora la regla vive en un sitio y las siete la comparten.
//
// Lo que gana al pasar por el contrato: cruza LID↔telefono por la METADATA, no
// solo por canonicalJid. canonicalJid necesita el mapa caliente, y el mapa esta
// frio justo despues de cada reinicio; la metadata trae las dos formas siempre.
async function expulsar(sock, jid, target, meta = null, opciones = {}) {
  return aplicarAUno(sock, jid, target, 'remove', meta, opciones);
}

// EL SPAM DE TEXTO, CASTIGADO. La rafaga ya la ha medido utils/spamTexto.js, y
// quien llega aqui no es del tier dueño, y el bot si es admin.
//
// Aviso 1: se cierra el grupo y DESPUES se avisa. Lo primero es cortar la
// rafaga; el aviso puede esperar un segundo, el spam no.
// Aviso 2: lista negra, se le usa de ejemplo delante del grupo y fuera. El
// anuncio va DELANTE de echarle, como en !kick (dueño, 13 dic: «la frase
// primero y después la expulsión… que vea esa frase y los demás la vean»). Si
// no se le puede echar, se dice: ver avisarYEchar.
//
// UN ADMIN NO SE LIBRA, pero no se le banea (lo pidio el dueño el 18 oct): a la
// segunda se le quita el admin y se queda en el grupo, de ejemplo. Si no se le
// puede quitar —al creador del grupo no se lo quita nadie— no se anuncia nada.
async function castigarSpamTexto(sock, jid, sender, meta, rafaga, esAdmin = false) {
  const toca = await spamTexto.sancion(jid, sender, rafaga.desde)
    .catch((e) => { logger.unaVez('spam de texto', e); return null; });
  if (!toca) return;
  const num = sender.split('@')[0];
  if (toca === 'ban' && esAdmin) {
    const degradado = await aplicarAUno(sock, jid, sender, 'demote', meta);
    if (!degradado) {
      anotarTropiezo(`Spam de mensajes en ${jid} del admin +${num}: NO he podido quitarle el admin. Hazlo a mano.`);
      return;
    }
    await sock.sendMessage(jid, { text: spamTexto.textoSinAdmin(jid, sender), mentions: [sender] }).catch(() => {});
    return;
  }
  if (toca === 'ban') {
    await banAccount(allForms(sender, meta), `spam de mensajes repetidos en ${jid}`, 'auto')
      .catch((e) => logger.unaVez('vetar por spam de texto', e));
    // El aviso primero y después fuera, como en !kick (dueño, 13 dic).
    const fuera = await avisarYEchar(sock, jid, sender, { text: spamTexto.textoBan(jid, sender), mentions: [sender] },
      () => expulsar(sock, jid, sender, meta), { meta });
    if (!fuera) anotarTropiezo(`Spam de mensajes en ${jid} de +${num}: vetado pero NO expulsado. Hazlo a mano.`);
    return;
  }
  // ¿ESTABA YA CERRADO? Se pregunta a WhatsApp, no a la cache: su `announce`
  // se queda viejo (abrir o cerrar no la invalida). Si lo cerro un admin, el
  // bot lo deja como estaba: solo reabre lo que cierra el.
  invalidateGroupMeta(jid);
  const antes = await getGroupMeta(sock, jid);
  const yaCerrado = Boolean(antes?.announce);
  // Si no se puede cerrar, no se dice.
  let cerrado = false;
  try {
    await withTimeout(sock.groupSettingUpdate(jid, 'announcement'), 10000);
    cerrado = true;
  } catch (e) {
    anotarTropiezo(`Spam de mensajes en ${jid} de +${num}: NO he podido cerrar el grupo (${e?.message || e}).`);
  }
  // Y SE ABRE SOLO A LOS 20 SEGUNDOS (dueño, 18 oct). La reapertura se apunta
  // en disco: un reinicio en esos 20 segundos no puede dejar el grupo cerrado.
  const reabre = cerrado && !yaCerrado;
  if (reabre) {
    await spamTexto.apuntarReapertura(jid, Date.now() + spamTexto.esperaReapertura()).catch(() => {});
    programarReapertura(sock, jid, spamTexto.esperaReapertura());
  }
  await sock.sendMessage(jid, { text: spamTexto.textoAviso(jid, sender, { cerrado, admin: esAdmin, reabre }), mentions: [sender] }).catch(() => {});
}

// EL GRUPO QUE CERRO EL SPAM, SE ABRE SOLO. A la hora se mira el estado DE
// VERDAD: si alguien ya lo ha abierto, no se toca nada.
const reaperturas = new Map();   // grupo -> temporizador

function programarReapertura(sock, jid, ms) {
  clearTimeout(reaperturas.get(jid));
  const t = setTimeout(() => {
    reaperturas.delete(jid);
    reabrirGrupo(sock, jid).catch((e) => logger.unaVez('reabrir tras el spam', e));
  }, Math.max(0, ms));
  t.unref?.();
  reaperturas.set(jid, t);
}

async function reabrirGrupo(sock, jid) {
  await spamTexto.olvidarReapertura(jid).catch(() => {});
  invalidateGroupMeta(jid);
  const meta = await getGroupMeta(sock, jid);
  if (!meta) { anotarTropiezo(`No he podido mirar si ${jid} sigue cerrado tras el spam: sin metadata.`); return; }
  if (!meta.announce) return;   // ya esta abierto: no se hace nada
  if (!isBotAdmin(sock, meta)) { anotarTropiezo(`${jid} sigue cerrado tras el spam y NO soy admin para abrirlo.`); return; }
  try {
    await withTimeout(sock.groupSettingUpdate(jid, 'not_announcement'), 10000);
  } catch (e) {
    anotarTropiezo(`NO he podido reabrir ${jid} tras el spam (${e?.message || e}).`);
  }
}

// Al conectar se retoman las que quedaron pendientes de antes de un reinicio.
// Las que ya han vencido se hacen al momento.
async function reabrirPendientes(sock) {
  const pendientes = await spamTexto.reaperturasPendientes();
  for (const [jid, hasta] of Object.entries(pendientes)) programarReapertura(sock, jid, hasta - Date.now());
}

// LA MISMA PERSONA CON LA MISMA CLAVE EN LOS CUATRO SITIOS.
//
// isAllowed() recibe allForms() —todas las formas conocidas— pero el pase, los
// avisos y el indulto recibian el `sender` pelado. Los tres canonicalizan por
// dentro, y ahi esta el problema: canonicalJid solo cruza LID↔telefono cuando
// el mapa ya esta caliente. Con el mapa frio, la misma persona se apunta bajo
// su LID en un momento y bajo su telefono en otro — o sea que los tres avisos
// antes del ban se reinician solos y el ban no llega nunca.
//
// La metadata del grupo SIEMPRE trae las dos formas, asi que se saca de ahi la
// del telefono, que es la unica estable.
function claveDePersona(sender, meta) {
  const canon = canonicalJid(sender);
  if (canon && canon.endsWith('@s.whatsapp.net')) return canon;
  for (const f of allForms(sender, meta)) {
    if (f && f.endsWith('@s.whatsapp.net')) return f;
  }
  return canon || sender;
}

// Expulsa a una cuenta de WhatsApp Business detectada al escribir: por el
// nombre verificado de su mensaje, por su perfil (businessCheck.js) o por lo
// apuntado este mes. Cubre a quien ya estaba dentro antes de encender el modo
// o a quien no se pudo comprobar al entrar.
//
// Mismas garantías que el resto de la moderación: solo si el modo está
// encendido, nunca al owner tier ni a un admin ni al bot, y hace falta ser
// admin para poder echar a alguien.
const avisoBizReciente = new Map(); // `${jid}|${canonical}` -> ts

// UNA A LA VEZ POR CUENTA Y GRUPO (15 dic). Cada mensaje de una cuenta
// Business llama aquí sin esperar al anterior, y una que suelta dos seguidos
// lanzaba dos expulsiones: una avisaba, la otra la echaba callada, y la
// primera acababa diciendo en el grupo que no había podido. El cerrojo de
// utils/pullaExpulsion.js ya evita el doble aviso; esto evita, además, el
// doble veto y la doble limpieza. Quien llega tarde espera a la que está en
// marcha y, si salió, solo quita su propio mensaje si no se pudo abrir.
const bizEnMarcha = new Map(); // `${jid}|${canonical}` -> Promise<fuera>

function expulsarBusinessDetectado(sock, jid, sender, msg, motivo = 'cuenta de negocio') {
  if (!jid.endsWith('@g.us') || !isAntiBusinessEnabled(jid)) return Promise.resolve();
  const clave = `${jid}|${canonicalJid(sender)}`;
  const enCurso = bizEnMarcha.get(clave);
  if (enCurso) {
    return enCurso.then(async (fuera) => {
      if (fuera && !msg.message && msg.key?.id) await borrarMensaje(sock, jid, msg, sender, 'un mensaje de una cuenta Business');
    });
  }
  const tarea = echarBusinessDetectado(sock, jid, sender, msg, motivo, clave)
    .catch((e) => { logger.unaVez('expulsar business', e); return false; })
    .finally(() => { if (bizEnMarcha.get(clave) === tarea) bizEnMarcha.delete(clave); });
  if (bizEnMarcha.size >= 2000) bizEnMarcha.delete(bizEnMarcha.keys().next().value);
  bizEnMarcha.set(clave, tarea);
  return tarea.then(() => {});
}

// Devuelve si la cuenta está fuera del grupo.
async function echarBusinessDetectado(sock, jid, sender, msg, motivo, clave) {
  const meta = await getGroupMeta(sock, jid);
  if (!meta) return false;
  // Admins, owner tier y el guardián, sea admin o no (27 dic).
  if (isGroupAdmin(sender, msg.key.fromMe, meta) || esGuardian(sender, meta)) return false;
  if (!isBotAdmin(sock, meta)) return false;

  const ultimo = avisoBizReciente.get(clave);
  if (ultimo && Date.now() - ultimo < 10 * 60 * 1000) return false;

  logger.info(`Anti-empresa: ${sender} en ${jid} — ${motivo}`);
  // Urgente (13 nov): no espera detrás de otras expulsiones.
  const num = sender.split('@')[0];
  const echarBiz = () => expulsar(sock, jid, sender, meta, { urgente: true });
  // EL AVISO VA ANTES DE ECHAR, como en !kick (dueño, 13 dic): que lo vea quien
  // se va y lo vean los demás. SIN EL PORQUÉ: la categoría y demás van al log y
  // a la lista negra; en el grupo era ruido (dueño, 22 oct).
  const fuera = puedeAnunciar(jid, sender)
    ? await avisarYEchar(sock, jid, sender, {
      text: `*Anti-empresa:* @${num} es cuenta de WhatsApp Business. Expulsada y vetada.${pullaExpulsion('EMPRESA', jid)}`,
      mentions: [sender],
    }, echarBiz, { meta })
    : await echarCallado(sock, jid, sender, echarBiz, { meta });
  // El mensaje que la delató, si no se pudo abrir, no está en el historial del
  // grupo y borrarSpamReciente no lo ve: se borra aquí (13 nov).
  if (fuera && !msg.message && msg.key?.id) await borrarMensaje(sock, jid, msg, sender, 'un mensaje de una cuenta Business');

  if (fuera) {
    // ECHAR SIN VETAR ES UNA PUERTA GIRATORIA. Era la unica guarda automatica
    // grave que no llamaba a banAccount: los enlaces, los stickers, las fotos y
    // las historias si lo hacen. Con el enlace del grupo en la mano, a quien
    // solo se le expulsa vuelve a entrar y hay que echarlo otra vez, y otra.
    // La lista negra ya la aplica guardOnJoin al entrar, asi que no hace falta
    // inventar nada: el owner puede deshacerlo con *!fkunban*.
    await banAccount(allForms(sender, meta), `cuenta business en ${jid} (${motivo})`, 'auto')
      .catch((e) => logger.unaVez('vetar cuenta business', e));
    // Y SU SPAM SE VA CON ELLA (8 nov). El dueño: «muchas llegan a hacer spam»
    // antes de que se las detecte, y se las echaba dejando lo que habían
    // soltado. Se borran sus mensajes en este grupo de la última media hora,
    // como mucho diez, con las claves que guarda el historial del grupo. Son
    // borrados de admin y van por la cola de salida, delante de las respuestas.
    const borrados = await borrarSpamReciente(sock, jid, sender).catch(() => 0);
    if (borrados) logger.info(`Anti-empresa: borrados ${borrados} mensaje(s) de ${sender} en ${jid}`);
  } else {
    anotarTropiezo(`Anti-empresa: +${num} detectada en ${jid} y NO he podido expulsarla. Hazlo a mano.`);
  }

  // EL FRENO SE PONE AL FINAL, y antes iba arriba. Puesto antes del kick, un
  // intento que fallara porque el bot todavia no era admin dejaba diez minutos
  // de ceguera justo despues de darle admin. Solo se frena cuando ya se sabe
  // que hubo un intento de verdad.
  if (avisoBizReciente.size >= 2000) avisoBizReciente.delete(avisoBizReciente.keys().next().value);
  avisoBizReciente.set(clave, Date.now());
  return fuera;
}


const SPAM_RECIENTE_MS = 30 * 60 * 1000;
const SPAM_RECIENTE_MAX = 10;
async function borrarSpamReciente(sock, jid, sender) {
  const { dePersona, quitar } = require('../utils/historialGrupo');
  const desde = Math.floor((Date.now() - SPAM_RECIENTE_MS) / 1000);
  const suyos = dePersona(jid, (p) => Boolean(p) && sameUser(p, sender), desde, SPAM_RECIENTE_MAX);
  let n = 0;
  for (const x of suyos) {
    const key = { ...x.key, remoteJid: jid, fromMe: false, participant: x.key?.participant || x.participant || sender };
    try {
      await sock.sendMessage(jid, { delete: key });
      quitar(jid, x.id);
      n++;
    } catch (e) {
      logger.warn(`Anti-empresa: no pude borrar un mensaje de ${sender} en ${jid}: ${e?.message || e}`);
    }
  }
  return n;
}

// ─── EL CASTIGO DE UNA HISTORIA SUBIDA AL GRUPO ──────────────────────────
//
// Lo mismo venga de donde venga: del mensaje ya abierto (handleMessage) o de
// su cabecera cuando no se ha podido abrir (castigarHistoriaCruda, 9 nov).
// Cada historia se atiende UNA vez (historiaYaAtendida), así que las dos
// puertas no castigan dos veces.
const historiasAtendidas = new Set();
function historiaYaAtendida(id) {
  if (!id) return false;
  if (historiasAtendidas.has(id)) return true;
  if (historiasAtendidas.size >= 500) historiasAtendidas.delete(historiasAtendidas.values().next().value);
  historiasAtendidas.add(id);
  return false;
}

async function castigarHistoria(sock, jid, msg, sender, senderPn, deteccion) {
  const { motivo: porQue, seguro } = deteccion;
  // Se registra SIEMPRE, se actúe o no: si mañana WhatsApp cambia el sobre,
  // este log es lo que dice si el mensaje llegó a reconocerse.
  logger.info(`estado en grupo detectado por ${porQue} (${seguro ? 'sobre' : 'heuristica'}) — tipos=[${Object.keys(msg.message || {}).join(',')}]`);

  const meta = await getGroupMeta(sock, jid);
  const protegido = !meta ||
    isGroupAdmin(sender, msg.key.fromMe, meta) ||
    esOwnerDelMensaje(msg, sender, senderPn, meta);

  // EL SALTO POR PROTEGIDO YA NO ES SILENCIOSO, y era el hueco mas grande
  // del diagnostico: si quien sube el estado a diario es admin del grupo o
  // del tier dueño, el bot no hacia nada Y NO DECIA NADA. Desde fuera se ve
  // igual que un bot que no detecta el estado, que es un problema
  // completamente distinto y con otro arreglo.
  if (protegido) {
    logger.info(`estado en grupo ${jid} de +${String(sender).split('@')[0]}: no se toca, es admin o tier dueño`);
    bitacoraEstados.apuntar({ grupo: jid, quien: sender, motivo: porQue, seguro, resultado: bitacoraEstados.RESULTADOS.PROTEGIDO });
    return;
  }
  if (!isBotAdmin(sock, meta)) {
    logger.warn(`estado en grupo ${jid}: no soy admin, no puedo borrarlo ni expulsar`);
    bitacoraEstados.apuntar({ grupo: jid, quien: sender, motivo: porQue, seguro, resultado: bitacoraEstados.RESULTADOS.SIN_ADMIN });
    return;
  }

  const borrado = await borrarHistoria(sock, jid, msg, sender, porQue);
  bitacoraEstados.apuntar({
    grupo: jid, quien: sender, motivo: porQue, seguro,
    resultado: borrado ? bitacoraEstados.RESULTADOS.BORRADO : bitacoraEstados.RESULTADOS.NO_BORRADO,
  });

  // La sanción depende de lo seguro que sea el diagnóstico.
  //
  // NO se banea nunca de forma automática por esto. La lista negra es
  // GLOBAL y permanente: veta la cuenta en todos los grupos del bot. Que un
  // guardia automático la aplicara solo por reconocer un sobre significaba
  // que un fallo de detección — y hubo uno, con un vídeo corriente — dejaba
  // a una persona vetada en todas partes. Echar es reversible: se vuelve a
  // añadir. Un baneo global no lo es en la práctica. Si alguien merece la
  // lista negra, un admin lo decide con *!fkban*.
  if (!seguro) {
    // Heurística: se borra y se avisa, nada más. No cuesta el grupo.
    sock.sendMessage(jid, {
      text: `@${sender.split('@')[0]}, los estados no se publican aquí.`
        + (borrado ? ' Borrado.' : ' No he podido borrarlo: que lo quite un admin.'),
      mentions: [sender],
    }).catch(() => {});
    if (!borrado) anotarTropiezo(`Estado en ${jid} de +${sender.split('@')[0]}: detectado pero NO borrado. Quitalo a mano.`);
    return;
  }

  // AQUI SI SE BANEA, y es un cambio deliberado sobre lo que habia.
  //
  // El motivo de no banear era el falso positivo: la lista negra es GLOBAL
  // y permanente, y un guardia que se equivoca deja a alguien vetado en
  // todos los grupos. Ese miedo vale para la HEURISTICA — que ya se queda
  // arriba, solo borrando y avisando — pero no para esta rama: aqui el
  // sobre viene identificado por nombre (groupStatusMessageV2 y compañia),
  // no hay nada que interpretar. O es una historia subida al grupo o no lo
  // es.
  //
  // Y por decision del owner: subir spam a la historia del grupo se paga
  // con la lista negra, no con un "vuelve cuando quieras".
  const forms = allForms(sender, meta);
  await banAccount(forms, `historia subida al grupo ${jid}`, 'auto').catch((e) => logger.unaVez('vetar por historia', e));
  // El aviso primero y después fuera, como en !kick (dueño, 13 dic).
  const fuera = await avisarYEchar(sock, jid, sender, {
    text: `@${sender.split('@')[0]} fuera y a la lista negra por subir una historia al grupo. Aquí no se suben estados, ni con enlaces ni sin ellos.${pullaExpulsion('HISTORIA', jid)}`,
    mentions: [sender],
  }, () => expulsar(sock, jid, sender, meta), { meta });
  if (!fuera) anotarTropiezo(`Historia en ${jid} de +${sender.split('@')[0]}: vetado pero NO expulsado. Hazlo a mano.`);
}

// LA HISTORIA QUE NO SE PUEDE ABRIR, POR SU CABECERA (9 nov). bot.js la llama
// cuando la cabecera trae la marca explícita de historia de grupo
// (utils/cabeceras.js) y el mensaje no ha pasado por handleMessage como
// historia en unos segundos (porque no se pudo descifrar). Se castiga igual:
// borrar, lista negra y fuera, con las mismas exenciones.
async function castigarHistoriaCruda(sock, r) {
  const cab = require('../utils/cabeceras');
  // bot.js solo llama aquí con una historia ya reconocida (cabeceras.esHistoria):
  // en un grupo vale el propio grupo; por status@broadcast, el que nombre.
  const grupo = r && (cab.destino(r) || (String(r.grupo || '').endsWith('@g.us') ? r.grupo : ''));
  if (!r || !grupo || !r.autor || !r.id) return 'sin datos';
  if (historiaYaAtendida(r.id)) return 'ya atendida';
  // Quién es, con las dos formas que traiga la cabecera y, si solo viene un
  // @lid, con lo que sepa la sesión (27 dic): por el canal de los estados se
  // miraba nada más que `r.autor`, y una historia del dueño llegada así le
  // costaba la lista negra. rememberMapping descarta el par si está al revés.
  if (r.autorAlt) { rememberMapping(r.autor, r.autorAlt); rememberMapping(r.autorAlt, r.autor); }
  if (faltaConocer(sock, r.autor)) await conocerLid(sock, r.autor);
  // Solo en grupos del bot: una historia que nombra un grupo ajeno no es cosa
  // suya, y sin metadata castigarHistoria lo apuntaría como «protegido».
  const meta = await getGroupMeta(sock, grupo).catch(() => null);
  if (!meta) return 'grupo ajeno';
  const marca = cab.marcaDeHistoria(r) || (r.grupo === cab.DIFUSION ? 'grupo nombrado' : 'is_group_status');
  // POR EL CANAL DE LOS ESTADOS (13 nov): la misma puerta que una historia
  // abierta que llega por ahí, con el grupo que nombra la cabecera.
  if (r.grupo === cab.DIFUSION) {
    logger.info(`historia por status@broadcast reconocida por su cabecera para ${grupo} de ${r.autor} (${marca})`);
    const msg = { key: { remoteJid: cab.DIFUSION, id: r.id, participant: r.autor, fromMe: false }, statusMentionSources: [grupo], message: null };
    await historiaPorBroadcast(sock, msg, { motivo: `cabecera ${marca}`, seguro: true }, { yaAtendida: true });
    return 'castigada';
  }
  const msg = { key: { remoteJid: grupo, id: r.id, participant: r.autor, fromMe: false } };
  const alt = String(r.autorAlt || '');
  const senderPn = alt.endsWith('@s.whatsapp.net') ? alt : null;
  logger.info(`historia de grupo reconocida por su cabecera en ${grupo} de ${r.autor} (no se pudo abrir: ${marca})`);
  await castigarHistoria(sock, grupo, msg, r.autor, senderPn, { motivo: `cabecera ${marca}`, seguro: true });
  return 'castigada';
}

// ─── LA REPESCA: QUIEN ESCRIBIÓ Y NO SE PUDO COMPROBAR ────────────────────
//
// El dueño (8 nov): «muchas llegan a hacer spam y el bot a veces ni siquiera
// las detecta después de eso». Si la consulta de perfil no contestaba —el tope
// de la hora gastado, un fallo de red—, se reintentaba con el SIGUIENTE
// mensaje de esa persona. El spammer suelta lo suyo de golpe y se calla, así
// que no había siguiente mensaje y se quedaba dentro sin comprobar.
//
// Ahora queda apuntado y se vuelve a mirar en segundo plano: UNA consulta cada
// REPESCA_CADA_MS como mucho, y solo de gente que ha escrito en un grupo con
// el anti-empresa encendido. Va por el mismo tope que todo lo demás: si está
// gastado, espera a la vuelta siguiente. Lo apuntado caduca a las 24 h o tras
// ocho intentos, y en memoria: un reinicio lo olvida, que es el lado seguro.
const REPESCA_CADA_MS = 3 * 60 * 1000;
const REPESCA_VALE_MS = 24 * 60 * 60 * 1000;
const REPESCA_INTENTOS = 8;
const pendientesEmpresa = new Map();   // teléfono -> { jid, sender, ts, intentos }
let repescaSock = null;
let repescaTimer = null;
function pendienteEmpresa(sock, jid, sender, tel) {
  if (!tel) return;
  repescaSock = sock;
  if (!pendientesEmpresa.has(tel)) {
    if (pendientesEmpresa.size >= 200) pendientesEmpresa.delete(pendientesEmpresa.keys().next().value);
    pendientesEmpresa.set(tel, { jid, sender, ts: Date.now(), intentos: 0 });
  }
  if (!repescaTimer) {
    repescaTimer = setInterval(() => { repescar().catch((e) => logger.unaVez('repesca del anti-empresa', e)); }, REPESCA_CADA_MS);
    repescaTimer.unref?.();
  }
}
async function repescar() {
  for (const [tel, p] of pendientesEmpresa) {
    pendientesEmpresa.delete(tel);
    if (Date.now() - p.ts > REPESCA_VALE_MS || p.intentos >= REPESCA_INTENTOS) continue;
    if (!isAntiBusinessEnabled(p.jid)) continue;
    const sock = repescaSock;
    if (!sock) { pendientesEmpresa.set(tel, p); return 'sin socket'; }
    const perfil = await businessEvidence(sock, tel, { propia: true }).catch(() => ({ estado: 'desconocido' }));
    if (perfil.estado === 'desconocido') {
      // Con el cupo gastado no se ha preguntado: no cuenta como intento, se
      // espera (lo que caduca es el día, REPESCA_VALE_MS).
      if (!perfil.tope) p.intentos++;
      pendientesEmpresa.set(tel, p);   // al final de la cola
      return 'desconocido';
    }
    if (perfil.estado !== 'biz') {
      for (const forma of new Set([p.sender, tel])) await recordFacts(forma, { empresa: false }).catch(() => {});
      return 'normal';
    }
    for (const forma of new Set([p.sender, tel])) await recordFacts(forma, { empresa: perfil.fields }).catch(() => {});
    require('../utils/empresaLote').anotarComprobacion(tel, true);
    logger.warn(`Anti-empresa: ${tel} escribió en ${p.jid} sin poder comprobarse; la repesca dice que es Business`);
    await expulsarBusinessDetectado(sock, p.jid, p.sender, { key: { fromMe: false } }, `${perfil.fields.join(', ')} (comprobada después de escribir)`);
    return 'biz';
  }
  if (repescaTimer && !pendientesEmpresa.size) { clearInterval(repescaTimer); repescaTimer = null; }
  return 'vacía';
}

// Una historia que llega por status@broadcast en vez de por el grupo.
//
// Es el mismo delito, pero por otra puerta: WhatsApp reparte las historias por
// el canal de estados, asi que el mensaje NO trae el JID del grupo en
// remoteJid. Lo que si trae —cuando la historia va dirigida a grupos— es
// statusMentionSources, la lista de destinos. De ahi salen los grupos.
//
// Se busca en todo el objeto y no en una ruta fija a proposito: WhatsApp ha
// movido este campo de sitio mas de una vez, y una ruta exacta que deje de
// existir vuelve a dejar al bot ciego sin avisar de nada.
function gruposDeLaHistoria(obj, vistos = new Set(), salida = new Set()) {
  if (!obj || typeof obj !== 'object' || vistos.has(obj)) return salida;
  vistos.add(obj);
  for (const [k, v] of Object.entries(obj)) {
    // CUALQUIER campo `statusMention*`, no solo `statusMentionSources`.
    //
    // WAProto declara DOS que traen destinos y no uno:
    // WebMessageInfo.statusMentions = 66 y .statusMentionSources = 71. Se
    // aceptan los dos y los que WhatsApp añada con ese prefijo, que es
    // exactamente el motivo por el que esto busca por nombre en vez de por una
    // ruta fija. Solo se queda con lo que sea un grupo.
    if (/^statusMention/i.test(k) && Array.isArray(v)) {
      for (const x of v) if (typeof x === 'string' && x.endsWith('@g.us')) salida.add(x);
    } else if (v && typeof v === 'object') {
      gruposDeLaHistoria(v, vistos, salida);
    }
  }
  return salida;
}

// Grupos del bot en los que ESA persona esta dentro.
//
// La lista buena es la de WhatsApp: groupFetchAllParticipating devuelve TODOS
// los grupos del bot con sus miembros. La cache de metadata solo tiene los
// grupos por los que ha pasado un mensaje hace poco, asi que preguntarle a ella
// primero daria una respuesta a medias —«esta en este grupo» cuando esta en
// tres— y en un reinicio reciente no daria ninguna.
//
// Es la consulta mas cara del bot, y por eso no se llama desde el camino normal
// de mensajes: aqui solo llega una historia con una invitacion dentro, que es
// rara. Aun asi se guarda un minuto y se comparte el vuelo, para que una rafaga
// —cinco historias seguidas de cinco personas— no la dispare cinco veces. Un
// minuto de desfase en la lista de miembros no cambia a quien hay que echar.
//
// Si el censo falla —red caida, timeout— se tira de la cache de metadata, que
// estara incompleta pero no esta vacia. Mejor echar a alguien del grupo donde
// se le ha visto que no echarlo de ninguno.
const CENSO_MS = 60_000;
let censo = null;        // { ts, grupos }
let censoEnVuelo = null;

async function censoDeGrupos(sock) {
  if (censo && Date.now() - censo.ts < CENSO_MS) return censo.grupos;
  if (!censoEnVuelo) {
    censoEnVuelo = withTimeout(sock.groupFetchAllParticipating(), 15000)
      .then((todos) => {
        if (!todos) return null;
        censo = { ts: Date.now(), grupos: todos };
        return todos;
      })
      .catch((e) => { logger.unaVez('censo de grupos para historias', e); return null; })
      .finally(() => { censoEnVuelo = null; });
  }
  return censoEnVuelo;
}

async function gruposConEsteMiembro(sock, autor) {
  const dentro = (participantes) => (participantes || []).some((p) => {
    const formas = [p?.id, p?.lid, p?.phoneNumber].filter(Boolean);
    return formas.some((f) => sameUser(f, autor));
  });

  const todos = await censoDeGrupos(sock);
  const encontrados = [];
  if (todos) {
    for (const [jid, meta] of Object.entries(todos)) {
      if (jid.endsWith('@g.us') && dentro(meta?.participants)) encontrados.push(jid);
    }
    return encontrados;
  }

  for (const [jid, entrada] of metaCache) {
    if (!jid.endsWith('@g.us')) continue;
    if (entrada?.meta && dentro(entrada.meta.participants)) encontrados.push(jid);
  }
  return encontrados;
}

async function historiaPorBroadcast(sock, msg, deteccion, { yaAtendida = false } = {}) {
  // Una vez por historia, venga abierta o por su cabecera (13 nov).
  if (!yaAtendida && historiaYaAtendida(msg.key?.id)) return;
  const autor = msg.key.participant || msg.participant;
  // SE BUSCA EN EL SOBRE ENTERO, NO EN `msg.message`. AQUI ESTABA EL FALLO.
  //
  // `statusMentions` y `statusMentionSources` son campos de WebMessageInfo —el
  // objeto `msg`—, no del payload `Message`. Lo dice el propio WAProto de
  // Baileys: WebMessageInfo.statusMentions = 66, .statusMentionSources = 71,
  // mientras que `msg.message` es un `Message`, otra estructura entera.
  //
  // O sea que se estaba buscando la lista de destinos en el unico sitio donde
  // NO puede estar. El bot detectaba la historia (marcaDeEstadoEnSobre si mira
  // `msg`), no encontraba grupo, escribia "sin grupo identificable" en el log y
  // se callaba. Desde fuera parecia que no la veia; la veia y no sabia donde.
  const grupos = [...gruposDeLaHistoria(msg)];

  // EL ENLACE ES LA PRUEBA, y manda sobre como se detecto la historia.
  //
  // `deteccion.seguro` dice si vino el sobre de estado o si se dedujo de campos
  // sueltos, y con una deduccion no se echaba a nadie — bien pensado, porque un
  // falso positivo cuesta el grupo. Pero eso dejaba pasar justo el caso que se
  // ve en el grupo: una historia con una invitacion a OTRO grupo, detectada por
  // `statusMentionSources`, o sea heuristica, o sea aviso y nada mas.
  //
  // Un chat.whatsapp.com no es una heuristica. Es la misma infraccion que en el
  // chat le cuesta el grupo a cualquiera, y se juzga con el mismo clasificador.
  // textoParaEnlaces recibe el `Message`, no el WebMessageInfo. Pasarle `msg`
  // devuelve cadena vacia y el enlace no se ve: el mismo error de raiz que el
  // de arriba, solo que al reves.
  const veredicto = classifyLinks(textoParaEnlaces(msg.message) || '');
  const conEnlace = veredicto === 'invite' || veredicto === 'blocked' || esInvitacionNativa(msg.message);

  // ─── SIN DESTINO IDENTIFICADO, PERO CON UNA INVITACION DENTRO ─────────────
  //
  // Aqui se salia. «No sabriamos en que grupo», se apuntaba en el log y se
  // acababa. Y ese `return` es la razon por la que esto lleva meses sin
  // funcionar: el destino de una historia de grupo viene en `statusMentions` o
  // en `statusMentionSources`, WhatsApp no siempre los manda, y cuando no los
  // manda el bot se quedaba mirando.
  //
  // Que no se sepa el grupo no quiere decir que no se sepa QUIEN. El autor si
  // viene siempre — es `msg.key.participant`— y de los grupos del bot solo puede
  // haber subido la historia a aquellos en los que esta. Asi que cuando la
  // historia trae una invitacion a otro grupo dentro, se actua en todos los
  // grupos donde el bot es admin Y esa persona es miembro.
  //
  // LA INVITACION ES LA CONDICION, no un adorno: sin ella no se toca a nadie por
  // esta via. Una historia cualquiera sin destino conocido sigue saliendo por
  // donde salia. Con un chat.whatsapp.com dentro es la misma infraccion que en
  // el chat cuesta el grupo, y el dueño ya decidio que esa se paga con la lista
  // negra.
  if (autor && !grupos.length && conEnlace) {
    for (const jid of await gruposConEsteMiembro(sock, autor)) grupos.push(jid);
    if (grupos.length) {
      logger.warn(`historia sin destino declarado de ${autor}: trae invitacion, actuo en ${grupos.length} grupo(s) donde es miembro`);
    }
  }

  if (!autor || !grupos.length) {
    logger.warn(
      `historia por broadcast (${deteccion.motivo}) de ${autor || 'desconocido'}: ` +
      `sin grupo identificable y ${conEnlace ? 'CON' : 'sin'} invitacion — ` +
      `claves del sobre=[${Object.keys(msg || {}).join(',')}] tipos=[${Object.keys(msg.message || {}).join(',')}]`);
    return;
  }

  for (const g of grupos) {
    const meta = await getGroupMeta(sock, g).catch(() => null);
    if (!meta) continue;
    // Al owner y a los admins no les toca, igual que en la puerta del grupo.
    if (isGroupAdmin(autor, false, meta) || isOwner(autor, false, meta) || esGuardian(autor, meta)) continue;
    if (!isBotAdmin(sock, meta)) {
      logger.warn(`historia en ${g}: no soy admin, no puedo expulsar a ${autor}`);
      continue;
    }
    // Solo con el sobre identificado. Si vino por heuristica no se sanciona a
    // ciegas y encima sin poder borrar nada, que aqui el mensaje no esta en el
    // grupo: se avisa y que decidan los admins.
    if (!deteccion.seguro && !conEnlace) {
      sock.sendMessage(g, {
        text: `@${String(autor).split('@')[0]} parece haber subido una historia al grupo. No la puedo borrar desde aquí; miradlo.`,
        mentions: [autor],
      }).catch(() => {});
      continue;
    }
    // ─── Y SE INTENTA BORRARLA, AUNQUE VIVA EN OTRO SITIO ──────────────────
    //
    // Aqui ponia que por esta via no se puede borrar, porque el mensaje vive en
    // `status@broadcast` y un borrado de admin solo vale dentro del grupo. Lo
    // segundo es cierto y lo primero no se habia probado.
    //
    // Baileys decide el tipo de borrado por el jid que le des: su
    // `messages-send.js` pone `edit=8` —el borrado de admin, el que quita el
    // mensaje para todos— cuando `delete.remoteJid` es un GRUPO y el mensaje no
    // es tuyo, y `edit=7` —borrar solo para mi— en cualquier otro caso. Pasarle
    // `status@broadcast` era pedir el que no sirve.
    //
    // Asi que se le pasa el GRUPO como destino con el id de la historia. Si el
    // servidor lo acepta, la historia se va para todos; si no, estamos donde ya
    // estabamos. No cuesta nada intentarlo y el bot ya tiene el admin que hace
    // falta —lo comprueba tres lineas mas arriba.
    // Con la marca de historia también, si es una historia (13 nov): ver
    // borrarHistoria.
    borrarHistoria(sock, g, { key: { remoteJid: g, fromMe: false, id: msg.key.id } }, autor, deteccion.motivo)
      .catch((e) => logger.unaVez('borrar historia del grupo', e));

    // Queda apuntado para que el resumen no confunda «no se detecto» con «se
    // detecto y no se pudo quitar», que es justo la diferencia que hacia falta.
    bitacoraEstados.apuntar({ grupo: g, quien: autor, motivo: deteccion.motivo, seguro: deteccion.seguro, resultado: bitacoraEstados.RESULTADOS.BROADCAST });
    const razon = conEnlace ? `historia con enlace subida al grupo ${g}` : `historia subida al grupo ${g}`;
    await banAccount(allForms(autor, meta), razon, 'auto').catch((e) => logger.unaVez('vetar por antiadmin', e));
    // La pulla va detrás de lo que se le dice a quien se va, no de lo que se
    // les pide a los demás. Y el aviso, antes de echarle (dueño, 13 dic).
    const pullaH = pullaExpulsion('HISTORIA', g);
    const fuera = await avisarYEchar(sock, g, autor, {
      text: conEnlace
        ? `@${String(autor).split('@')[0]} fuera y a la lista negra: historia al grupo con enlace.${pullaH} He pedido que se quite; si sigue ahí, quitadla desde el estado.`
        : `@${String(autor).split('@')[0]} fuera y a la lista negra por subir una historia al grupo.${pullaH}`,
      mentions: [autor],
    }, () => expulsar(sock, g, autor, meta), { meta });
    logger.warn(`historia en ${g} de ${autor}: vetado, expulsado=${fuera}`);
    if (!fuera) anotarTropiezo(`Historia en ${g} de +${String(autor).split('@')[0]}: vetado pero NO expulsado. Hazlo a mano.`);
  }
}

// EL VISTO, Y EN LOS AUDIOS TAMBIEN EL «ESCUCHADO».
//
// Lo pidio el dueño: que se note que el bot lo ha visto y escuchado todo. Con
// las fotos y los videos basta el visto: WhatsApp no tiene otro estado para
// ellos, el doble check azul ES el «visto». Los audios y las notas de video si
// lo tienen: el microfono azul de «reproducido», que es otro acuse
// (`played`) y que el bot no mandaba nunca. Un audio con los checks azules y
// el microfono gris dice «lo he visto y no lo he querido oir».
//
// Y LO MISMO CON LO DE «VER UNA VEZ». Abrirlo es el mismo acuse que escuchar
// un audio (`played`), y es lo que al que lo manda le sale como «Abierto». Sin
// el, la foto o el video se quedaban en visto y sin abrir. Aqui el mensaje ya
// llega desenvuelto, asi que la marca la pasa quien llama (`eraViewOnce`, que
// se mira antes de abrir el sobre).
//
// VA CON EL MISMO INTERRUPTOR Y LA MISMA REGLA QUE EL VISTO. Lo pidio el
// dueño asi: *!visto* lo enciende y lo apaga todo junto. Y con los acuses de
// lectura cerrados en la cuenta se manda la version «solo para mi»
// (`played-self`), igual que Baileys hace con el visto (`read-self`).
const esParaEscuchar = (m) => {
  const x = m?.ephemeralMessage?.message || m?.viewOnceMessageV2?.message
    || m?.viewOnceMessage?.message || m?.viewOnceMessageV2Extension?.message || m;
  return Boolean(x?.audioMessage || x?.ptvMessage);
};

function marcarVisto(sock, msg, { verUnaVez = false } = {}) {
  // EL FALLO SE DICE UNA VEZ, no se traga.
  //
  // Esto era `.catch(() => {})` y ahi se fue media tarde: si readMessages
  // reventaba —o si ni siquiera existia en el socket, que la interrogacion lo
  // dejaba pasar en silencio— no habia absolutamente ninguna señal. Se veia el
  // visto sin aparecer y el codigo aparentemente perfecto.
  //
  // Una vez y no en cada mensaje: si falla, falla siempre, y llenar el log con
  // la misma linea mil veces es otra forma de no decir nada.
  //
  // En «ver una vez» el acuse espera a la descarga. `played` es el «Abierto»,
  // y WhatsApp tira el enlace en cuanto lo recibe: si sale antes, /s y /toimg
  // llegan tarde. Sin descarga en curso no hay espera (la capa 115).
  const acuse = async () => {
    if (verUnaVez) await esperaArchivo(msg?.key?.id);
    const p = sock.readMessages?.([msg.key]);
    if (!p) { avisarVistoRoto('sock.readMessages no existe en este socket'); return null; }
    const leido = p.catch((e) => avisarVistoRoto(e?.message || String(e)));
    if (!(esParaEscuchar(msg.message) || verUnaVez) || typeof sock.sendReceipts !== 'function') return leido;
    // Detras del visto: el escuchado sin el visto no existe en ningun movil.
    return leido.then(async () => {
      const priv = await sock.fetchPrivacySettings?.().catch(() => null);
      await sock.sendReceipts([msg.key], !priv || priv.readreceipts === 'all' ? 'played' : 'played-self');
    }).catch((e) => logger.unaVez('marcar audio escuchado', e));
  };
  return acuse();
}

// ¿Este comando, que va contra otra persona, apunta al bot? `aOtro` en el
// registro dice cuales van contra alguien. Con 'mencion' solo cuenta haber
// mencionado al bot a proposito: *!contrarobo* se escribe respondiendo al
// aviso del bot, y eso es justo como tiene que usarse.
function mencionaAlBot(sock, msg) {
  const menciones = [];
  for (const v of Object.values(msg.message || {})) {
    if (v && typeof v === 'object' && Array.isArray(v.contextInfo?.mentionedJid)) menciones.push(...v.contextInfo.mentionedJid);
  }
  return menciones.some((j) => isBotJid(sock, j));
}

function apuntaAlBot(sock, msg, command) {
  const modo = LISTAS.A_OTRO.get(command);
  if (!modo) return false;
  if (modo === 'mencion') return mencionaAlBot(sock, msg);
  return isBotJid(sock, getTarget(msg));
}

// !diag — herramienta de diagnostico de las guardas automaticas.
//
// Existe por un motivo concreto: el bot borra a quien MENCIONA al grupo en un
// estado pero no siempre a quien SUBE una historia al grupo, y sin ver el sobre
// real que manda WhatsApp no hay forma de saber cual falta. Esto lo enseña.
//
// El informe se manda al privado y el *!diag* se borra del grupo, igual que
// *!k*. Contestarlo en el grupo era anunciar que quien lo escribio tiene una
// herramienta que los demas no pueden usar.
async function cmdDiag(sock, msg, groupMeta) {
  const jid = msg.key.remoteJid;
  const sender = getSender(msg);
  if (!isOwner(sender, msg.key.fromMe, groupMeta) && !dueñoEnPrivado(msg)) return;

  const meta = groupMeta || (jid.endsWith('@g.us') ? await getGroupMeta(sock, jid).catch(() => null) : null);
  const decir = respuestaOculta(sock, msg, meta);
  const si = (b) => (b ? 'SI' : 'NO');
  const esElDueño = isMainOwner(sender, msg.key.fromMe, meta) || dueñoEnPrivado(msg);

  let text = '*DIAGNÓSTICO DE GUARDAS*\n';
  // Se lee en el privado: sin el nombre, «aquí» no se sabe dónde es.
  text += meta?.subject ? `_En *${meta.subject}*_\n\n` : '\n';
  // NO BASTA CON DECIR SI ES ADMIN. Lo que decide si el bot se puede desarmar es
  // COMO lo es: al creador del grupo no le puede quitar el admin nadie —lo
  // impide WhatsApp, no el codigo— y a un admin corriente se lo quita cualquier
  // otro admin en dos toques. Es la mayor debilidad que tiene el bot y no se
  // veia por ningun sitio.
  const soyAdmin = Boolean(meta && isBotAdmin(sock, meta));
  const soyCreador = Boolean(meta && esBotCreador(sock, meta));
  text += `Soy admin aquí: *${si(soyAdmin)}*`;
  if (soyAdmin) {
    text += soyCreador
      ? ' — creador del grupo, *nadie me lo puede quitar*\n'
      : ' — admin normal, *cualquier admin puede quitármelo*\n';
  } else {
    text += '\n';
  }
  // ─── EL TIER DUEÑO, VISTO DESDE DENTRO ───────────────────────────────────
  //
  // *!listanegra*, *!k* y los interruptores del grupo son del tier dueño, o sea
  // del dueño principal Y de los co-dueños. Y cuando a un co-dueño no le
  // funciona uno de esos comandos, el bot le contesta con SILENCIO a proposito
  // —contestar «no puedes» delata quien manda aqui— asi que desde fuera no hay
  // forma de distinguir «no estoy en CO_OWNERS» de «el comando esta roto».
  //
  // La causa casi siempre es la misma: el numero no esta en CO_OWNERS del .env,
  // o esta con un digito cambiado. Esto lo enseña sin abrir el .env.
  //
  // VA MASCARADO. Este informe se manda al privado, pero acaba pegado en un
  // chat mas veces de las que parece: con los dos ultimos digitos sobra para
  // reconocer un numero propio y no sirve para nada a quien no lo sepa ya.
  //
  // Y LA LISTA, SOLO AL DUEÑO (27 dic). A un co-dueño le decía cuántas líneas tiene el
  // dueño, cómo acaban y cuáles están en ese grupo, también la que ahí es un miembro
  // más. A él le basta con saber que el bot le reconoce.
  if (!esElDueño) text += '\nTe reconozco: eres co-dueño.\n\n';
  else {
    // ownerNumbers, en plural y sin respaldo al singular: config.js lo construye
    // siempre como lista. Un `|| [config.ownerNumber]` aqui seria colgar del
    // numero suelto —la PRIMERA linea— una parte del informe que habla de
    // todas, y es justo lo que la capa 71 no deja pasar.
    const propias = config.ownerNumbers
      .map((n) => String(n || '').replace(/\D/g, '')).filter(Boolean);
    const tier = [...propias, ...(config.coOwners || [])]
      .map((n) => String(n || '').replace(/\D/g, '')).filter(Boolean);
    const co = tier.length - propias.length;
    text += `\nTier dueño: *${tier.length}* número(s)`;
    text += ` (${propias.length} ${propias.length === 1 ? 'línea tuya' : 'líneas tuyas'}`;
    text += co ? ` + ${co} co-dueño/s)\n` : ', *sin co-dueños*)\n';
    for (let i = 0; i < tier.length; i++) {
      const suyo = `${tier[i]}@s.whatsapp.net`;
      const dentro = (meta?.participants || []).some((p) =>
        [p?.id, p?.lid, p?.phoneNumber].filter(Boolean).some((f) => sameUser(f, suyo)));
      // Cual es cual importa: una linea tuya no cuenta en !count y no se puede
      // usar de objetivo en las explicitas; un co-dueño si, y esa es justo la
      // pregunta que trae a nadie a leer este informe.
      const quien = i < propias.length
        ? (propias.length === 1 ? 'principal' : `tuyo ${i + 1}`)
        : `co-dueño ${i - propias.length + 1}`;
      // «Aquí no está» no es un fallo por si solo —un co-dueño puede no estar en
      // este grupo— pero si dice que el comando no le va, es lo primero que hay
      // que mirar.
      text += `  · ${quien} (…${tier[i].slice(-2)}): ${dentro ? 'en este grupo' : 'NO está en este grupo'}\n`;
    }
    text += '\n';
  }
  text += `Anti-link: *${si(isAntiLinkEnabled(jid))}*\n`;
  text += `Anti-empresa: *${si(isAntiBusinessEnabled(jid))}*\n`;
  text += `Modo admin: *${si(isSoloAdminsEnabled(jid))}*\n\n`;
  text += `Sobres de estado vigilados: *${SOBRES_ESTADO.length}*\n`;
  // De donde sale un *!ping* alto: si esto va en 0 y el ping sube, es la red.
  {
    const r = require('../utils/hijos').retrasoBucle();
    text += `Retraso del bot (${r.minutos} min): *${r.p50} ms* normal · *${r.p99} ms* en el peor 1 % · *${r.max} ms* máx.\n`;
  }

  // LA FUENTE DEL GIF EXPLICITO, VISTA DESDE DENTRO DEL PROCESO.
  //
  // Se pone en el .env y el bot la lee con dotenv, no pm2: `pm2 env` no la
  // enseña NUNCA aunque este cargada, porque pm2 no la ha inyectado el. Sin
  // esta linea la unica forma de comprobar si *!fuck* tiene fuente era
  // ejecutarlo en el grupo, que es exactamente lo que no se quiere hacer para
  // salir de dudas.
  //
  // Va el HOST, no la direccion entera: esto se lee en un movil y las capturas
  // se reenvian.
  {
    const fuente = (process.env.ACCION_NSFW_API || '').trim();
    let donde = 'sin poner — *!fuck* tira de la web normal';
    if (fuente) {
      try { donde = `*${new URL(fuente.replace('{cat}', 'x')).host}*`; }
      catch { donde = '*puesta, pero no es una dirección válida*'; }
    }
    text += `Fuente del gif explícito: ${donde}\n`;
  }

  const lista = sobresDesconocidos();
  if (!lista.length) {
    text += '\n_No ha llegado ningún sobre desconocido desde que arrancó el bot._\n';
    text += '_Si alguien sube una historia al grupo y el bot no reacciona, vuelve a ejecutar esto justo después: el sobre aparecerá aquí y con eso se puede cerrar el hueco._';
  } else {
    text += `\n*Sobres desconocidos vistos (${lista.length}):*\n`;
    for (const d of lista.slice(0, 6)) {
      const hace = Math.round((Date.now() - d.ts) / 60000);
      // UN @lid NO ES UN TELEFONO. Se imprimia con un + delante, y con quince
      // digitos eso parece un numero sin serlo: es el identificador interno que
      // WhatsApp le da a una persona cuando el grupo va por LID. Con el + al
      // lado invita a buscar a alguien que no existe.
      const quien = !d.de ? '?'
        : String(d.de).endsWith('@lid') ? `LID ${String(d.de).split('@')[0]}`
          : `+${String(d.de).split('@')[0]}`;
      // (a un co-dueño, sin decir de quién: puede ser de una línea del dueño)
      text += `\n• *${d.sobre}* — hace ${hace} min${esElDueño ? `, de ${quien}` : ''}\n`;
      text += '```' + JSON.stringify(d.forma).slice(0, 320) + '```\n';
    }
    text += '\n_Si alguno de estos coincide con una historia subida al grupo, pásamelo y lo añado a la lista vigilada._';
  }

  await decir(text);
}

// LOS COMANDOS SE ESCRIBEN CON Y SIN TILDE, Y LOS DOS TIENEN QUE VALER.
//
// En español la tilde no es opcional: quien escribe bien pone *!menú* y *!inútil*,
// y esos dos no existian —los `case` son 'menu' e 'inutil'—, asi que al que
// escribia CORRECTAMENTE no le funcionaba el bot. Al reves pasaba lo mismo con
// los cinco que si llevan tilde en el nombre (*!música*, *!canción*...), que
// habia que duplicar a mano uno por uno.
//
// Duplicar alias no arregla la clase de fallo, solo los casos de hoy: el
// proximo comando con tilde vuelve a nacer roto y nadie se entera hasta que
// alguien se queja. Se normaliza UNA vez, aqui, y los `case` se escriben todos
// sin tilde. A partir de ahora las dos formas caen en el mismo sitio por
// construccion.
//
// La ñ tambien: *!añadir* y *!anadir* son la misma intencion, y nadie escribe
// una ñ por error.
function normalizarComando(x) {
  return String(x || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')   // quita las tildes, deja la letra
    .replace(/\u00f1/g, 'n');           // la ñ ya perdio su virgulilla arriba, pero por si acaso
}

function esComandoDeMedia(text) {
  if (config.prefijoDe(text) === null) return false;
  const first = normalizarComando(config.sinPrefijo(text).trim().split(/\s+/, 1)[0]);
  return MEDIA_CMDS.has(first);
}

// ─── PEDIR UN VIDEO NO ES COLAR UN ENLACE ───────────────────────────────────
//
// `!tt <enlace>` es, para el antilink, un mensaje con un enlace de TikTok. O
// sea que el guardia lo borraba, contaba aviso, y al TERCERO baneaba — por usar
// un comando del propio bot, que ademas cobra por usarse. Un comando que te
// gana un baneo no es un comando, es una trampa.
//
// La exencion es ESTRECHA a proposito, porque aqui es facil abrir un boquete:
// no basta con que el mensaje empiece por `!tt`. Tiene que ser un comando de
// redes, el enlace tiene que ser DE SU PLATAFORMA, y no puede venir ningun otro
// enlace detras. Asi `!tt chat.whatsapp.com/...` sigue cayendo, que es
// exactamente el atajo que alguien probaria.
const CMD_REDES = {
  tt: 'tiktok', tiktok: 'tiktok',
  ig: 'instagram', insta: 'instagram', instagram: 'instagram',
  pin: 'pinterest', pinterest: 'pinterest',
  // *!x* SE AÑADIO DESPUES Y NO ENTRO AQUI. Lo de arriba lo dice: un comando
  // que te gana un baneo no es un comando, es una trampa. Con el antilink
  // puesto, `!x https://x.com/...` era un mensaje con un enlace de X — se
  // borraba, sumaba aviso, y al tercero fuera. Exactamente lo que ya paso con
  // *!tt*, otra vez, y por la misma razon: el comando se escribio y la tabla no.
  x: 'x', twitter: 'x', tuit: 'x', tweet: 'x',
  // Y *!play* TAMPOCO ESTABA (24 dic), con el propio bot diciendo que se use con
  // el enlace: con uno de YouTube, aviso, y al tercero ban; con uno de Spotify,
  // expulsado. Lleva cualquier web de música (utils/enlaceMusica.js): el comando
  // borra el enlace, y si no le sirve lo dice.
  play: 'musica', musica: 'musica', cancion: 'musica', song: 'musica', playsong: 'musica', playaudio: 'musica',
};
function esPeticionDeRedes(text) {
  if (!text || config.prefijoDe(text) === null) return false;
  const cmd = normalizarComando(config.sinPrefijo(text).trim().split(/\s+/, 1)[0]);
  const plataforma = CMD_REDES[cmd];
  if (!plataforma) return false;
  let suyo = null;
  try {
    suyo = plataforma === 'musica'
      ? (({ sitio, escrito } = {}) => sitio && escrito)(require('../utils/enlaceMusica').enlaceDeMusica(text) || {})
      : require('../utils/redes').enlaceDe(text, plataforma);
  } catch { return false; }
  if (!suyo) return false;
  // Lo que queda al quitar SU enlace no puede llevar otro.
  const resto = text.split(suyo).join(' ');
  return !/https?:\/\/|wa\.me\/|chat\.whatsapp\.com|t\.me\//i.test(resto);
}

// Throttle whitelist reminder to once per user per 5 min (no spam on every YT link).
const ANTILINK_REMINDER_TTL = 5 * 60 * 1000;
const antilinkReminders = new Map(); // 'groupJid|sender' -> timestamp
// Sus dos hermanos (antilinkReminders y videoOnceWarn) desalojan a las 2.000
// entradas; a este se le olvido. Va por grupo, asi que crece despacio, pero en
// un bot que lleva meses sin reiniciarse "despacio" tambien llega.
const MAX_AVISOS_GRUPO = 500;

// ─── "¿Querías decir...?" ────────────────────────────────────────────────────
//
// La lista de comandos SALE DEL REGISTRO, lo mismo que el reparto. Mantenerla
// a mano en un array aparte garantiza que se quede desfasada: se añade un
// comando, nadie se acuerda del array, y el bot acaba sugiriendo comandos que
// ya no existen o ignorando los nuevos.
//
// Lo que el bot acepta pero NO anuncia en ningun sitio: ni en el menu, ni en el
// "¿querias decir...?".
//
// Un comando que responde con silencio a quien no lo puede usar solo esta
// oculto si el bot no lo nombra en ningun otro sitio. El sugeridor es el hueco
// que se pasa por alto: no hace falta acertar el comando para que el bot te lo
// diga, basta con escribir algo parecido y el te lo completa. Escribir *!pf* y
// que el bot conteste "¿querias decir *!p*?" seria el propio bot enseñando la
// puerta.
//
// "p" tiene un caracter y el regex pide dos: se oculta por coincidencia.
// "purge" tiene cinco: sin esta lista, escribir "!pure" o "!purga" lo delataria.
// La exclusion se escribe aparte y `npm run check` la vigila.
const COMANDOS_OCULTOS = new Set(['p', 'purge', 'purgeall', 'visto', 'limpiar', 'wipe', 'z', 'a', 'reborn', 'premiaryo', 'despremiar', 'inmune', 'inmunes', 'pausaaura']);

// LOS COMANDOS QUE CONOCE EL CORRECTOR SALEN DEL REGISTRO, no de leer este
// fichero. Aqui se leia el propio fuente —100 KB en el arranque— y se sacaban
// los `case` con una expresion regular: cualquier `case '...'` que un dia se
// escribiera en otro switch de este fichero se habria colado como comando. El
// registro ya es la lista de verdad: ahi esta lo que el bot despacha.
//
// Las acciones apagadas no entran solas: el registro solo tiene las que tienen
// frases. Escribir "!hig" no puede ofrecer *!hug* si *!hug* no hace nada.
//
// Y LO OCULTO SE MIRA EN LOS DOS SITIOS: en la lista de arriba y en `oculto` de
// su fila (27 dic). *!listanegra* y *!diag* callan con quien no puede usarlos,
// pero en la lista no estaban, y a *!listanegr* el bot contestaba «Es
// *!listanegra*» a cualquiera.
const COMANDOS_CONOCIDOS = [...LISTAS.FAMILIA.keys()]
  .filter((c) => c.length >= 2 && !COMANDOS_OCULTOS.has(c) && !OCULTO.has(c));

// Distancia de edicion, cortada en cuanto se pasa del maximo que nos interesa.
// CUENTA LAS LETRAS CAMBIADAS DE ORDEN COMO UN SOLO FALLO, y por eso hay dos
// filas guardadas en vez de una.
//
// Esto era Levenshtein a secas, donde cambiar dos letras de sitio cuesta DOS
// —una por sacarla y otra por meterla— y el margen de un comando de cuatro
// letras es UNO. Resultado: *!anla* no se corregia. Ni *!pign*, ni *!duel*.
// Y la transposicion es la errata mas comun que hay: el dedo llega
// antes que el otro.
//
// Medido antes de tocarlo, por si acercar los comandos los volvia
// confundibles: de los 285 que hay, CERO pares pasan a estar dentro del margen
// el uno del otro. O sea que esto solo caza erratas, no inventa sugerencias
// nuevas entre comandos que ya existian.
//
// El corte temprano se queda: esta funcion se llama una vez por comando
// conocido cada vez que alguien escribe algo que no existe.
function distancia(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev2 = null;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const fila = [i];
    let mejor = i;
    for (let j = 1; j <= b.length; j++) {
      fila[j] = Math.min(prev[j] + 1, fila[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      // Las dos ultimas letras estan cruzadas: una sola operacion, no dos.
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        const conCambio = prev2[j - 2] + 1;
        if (conCambio < fila[j]) fila[j] = conCambio;
      }
      if (fila[j] < mejor) mejor = fila[j];
    }
    if (mejor > max) return max + 1;
    prev2 = prev;
    prev = fila;
  }
  return prev[b.length];
}

// El parecido exigido sube con lo corto que sea lo escrito: en algo de 3 letras
// una distancia de 2 ya es otra palabra distinta.
//
// EN UN EMPATE SE OFRECEN LOS DOS, NO EL PRIMERO DE LA LISTA. *!sip* esta igual
// de cerca de *!ship* que de *!simp*, y *!pign* de *!pin* que de *!ping*. Antes
// ganaba el que estuviera antes en el codigo, que no dice nada de lo que se
// queria escribir: acertaba o fallaba por casualidad. Medido sobre 135.000
// erratas generadas a partir de los comandos: 134.625 tienen una sola
// respuesta; 690 empataban, y ahora se dice «Es *!ship* o *!simp*». Uno por
// comando: dos alias del mismo no son una duda (*!apues* -> *!apuesta*, no
// «*!apuesta* o *!apuestas*»). Y como mucho cinco, que es el peor caso que hay
// (*!anti*: los cinco interruptores). Con tres, *!anti* se dejaba fuera justo
// *!antiadmin*, que era lo que ofrecia antes.
function sugerenciasComando(escrito) {
  if (!escrito || escrito.length < 3) return [];
  const max = escrito.length <= 4 ? 1 : 2;
  // Un comando que EMPIEZA por lo escrito casi siempre es lo que se buscaba
  // (*!apues* -> *!apuesta*), aunque la distancia sea mayor que el margen.
  let cerca = COMANDOS_CONOCIDOS.filter((c) => c.length > escrito.length && c.startsWith(escrito));
  if (!cerca.length) {
    let mejorD = max + 1;
    for (const c of COMANDOS_CONOCIDOS) {
      const d = distancia(escrito, c, max);
      if (d < mejorD) { mejorD = d; cerca = [c]; } else if (d === mejorD && d <= max) cerca.push(c);
    }
    if (mejorD > max) return [];
  }
  // Uno por familia: el primero de su fila en el registro, que es el que
  // enseña el menu (*!relevancia*, no *!relevance*). `cerca` sale en el orden
  // del registro, asi que basta con quedarse con el primero que aparezca. Y
  // luego del mas corto al mas largo, para que el orden en que se ofrecen no
  // dependa de en que linea se escribio cada comando.
  const porFamilia = new Map();
  // En la pausa del aura, lo suyo no se ofrece: seria mandar a alguien a un
  // comando que no contesta. Se quita AQUI y no de la lista de arriba, para que
  // *!robr* se quede sin respuesta en vez de llevarse el siguiente parecido.
  const enPausa = Boolean(pausaDeAura());
  for (const c of cerca) {
    if (enPausa && LISTAS.DE_AURA.has(c)) continue;
    const f = LISTAS.FAMILIA.get(c) || c;
    if (!porFamilia.has(f)) porFamilia.set(f, c);
  }
  return [...porFamilia.values()]
    .sort((a, b) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0))
    .slice(0, 5);
}

function sugerirComando(escrito) {
  return sugerenciasComando(escrito)[0] || null;
}

// Una sugerencia por persona cada 30 s. Sin esto, quien se pelea con el teclado
// convierte el chat en un hilo de correcciones del bot.
const ultimaSugerencia = new Map();
// EL FRENO SE PREGUNTA ANTES DE BUSCAR LA SUGERENCIA, y por eso esta partido
// en dos.
//
// `sugerirComando` compara el comando mal escrito contra los 267 nombres que
// existen, con distancia de edicion. Medido: 165 us. Y se estaba pagando
// SIEMPRE, incluso cuando el freno de 30 segundos iba a tirar el resultado a la
// basura un renglon mas abajo.
//
// Invertir las dos lineas a pelo no vale: `puedeSugerir` tenia efecto lateral
// —apuntaba la hora al devolver true— asi que preguntarle primero gastaria el
// freno de esa persona en un *!x* que no tiene correccion posible, y la
// siguiente errata de verdad se quedaria sin aviso. Por eso hay dos funciones:
// una mira y la otra apunta.
function frenoLibre(quien) {
  const k = String(quien);
  return Date.now() - (ultimaSugerencia.get(k) || 0) >= 30000;
}

function apuntarSugerencia(quien) {
  const k = String(quien);
  if (ultimaSugerencia.size >= MAX_AVISOS_GRUPO) ultimaSugerencia.delete(ultimaSugerencia.keys().next().value);
  ultimaSugerencia.set(k, Date.now());
}

// LO QUE SE LE CONTESTA A UNA PALABRA QUE NO ES UN COMANDO. En una función
// porque la usan dos: la errata de siempre y el comando oculto escrito por
// quien no puede usarlo, que tiene que llevarse exactamente lo mismo.
async function corregirEscrito(sock, jid, msg, sender, prefUsado, command) {
  // ¿QUERIAS DECIR...? Antes un comando mal escrito no hacia NADA.
  //
  // Ese silencio es el peor de los desenlaces: el que escribe *!apuestas* o
  // *!musica* no sabe si se equivoco, si el bot esta caido o si el comando
  // no existe, asi que o pregunta o lo deja. La mayoria lo deja.
  //
  // Ahora se busca el comando conocido mas parecido y se ofrece. Solo si se
  // parece de verdad (distancia 1 o 2 segun lo largo que sea), porque
  // sugerir cualquier cosa es peor que no sugerir nada: *!x* no "queria
  // decir" nada.
  // El freno primero: si esta persona ya se llevo una correccion hace menos
  // de treinta segundos, ni se busca.
  const sugs = frenoLibre(sender) ? sugerenciasComando(command) : [];
  if (sugs.length) {
    apuntarSugerencia(sender);
    // LA CORRECCION VA PRIMERO Y VA SIEMPRE. Lo pidio el dueño con esas
    // palabras: «debes aclarar primero que asi no se escribe el comando.
    // Siempre».
    //
    // Por eso va pegada al insulto en el MISMO mensaje y no en uno
    // aparte: si fueran dos envios, el freno de treinta segundos o una
    // caida de red podrian dejar salir el remate a secas, y entonces al
    // que escribio mal se le estaria llamando corto sin decirle siquiera
    // que estaba mal escrito. Informar y picar no compiten, pero el orden
    // no es negociable.
    const opciones = sugs.map((s) => `*${prefUsado}${s}*`);
    const es = opciones.length === 1 ? opciones[0]
      : `${opciones.slice(0, -1).join(', ')} o ${opciones[opciones.length - 1]}`;
    await sock.sendMessage(jid, {
      text: `Así no se escribe. Es ${es}, no *${prefUsado}${command}*.\n` +
            aviso(MAL_ESCRITO, jid, 'malescrito'),
    }, { quoted: msg }).catch(() => {});
  }
}

// EL OCULTO QUE SE HA ESCRITO, o el que se ha querido escribir: *!vist* no es ningún
// comando y se quedaba en el grupo, con la pista puesta. Se mira como el corrector,
// y si a la misma distancia hay uno de los de todos gana ese: es una errata normal.
// Con un signo de más (*!k.*, *!!z*) no hay duda, por corto que sea.
function ocultoEscrito(command) {
  if (OCULTO.has(command)) return command;
  const aSecas = command.replace(/[^a-z0-9]/g, '');
  if (aSecas !== command && OCULTO.has(aSecas)) return aSecas;
  if (command.length < 3 || LISTAS.FAMILIA.has(command)) return null;
  const max = command.length <= 4 ? 1 : 2;
  const lejos = (c) => (c.startsWith(command) ? 0 : distancia(command, c, max));
  let d = max + 1;
  for (const c of COMANDOS_CONOCIDOS) d = Math.min(d, lejos(c));
  let cual = null;
  for (const c of OCULTO.keys()) if (lejos(c) < d) { d = lejos(c); cual = c; }
  return cual;
}

// UN COMANDO OCULTO QUE NO SE VA A HACER TAMPOCO SE QUEDA ESCRITO EN EL GRUPO (27
// dic). Con el bot apagado o recién reconectado, mal escrito, o puesto al editar un
// mensaje, la orden no se ejecuta, pero se quedaba a la vista de todos: un *!purge*
// con su lista de números, sin que nadie lo hiciera ni lo quitara. Se borra igual, y
// a quien la escribió se le dice por privado que no ha pasado nada. A quien no puede
// usarlo, lo de siempre, como a una palabra inventada: aquí no se hace nada con él.
//
// Y con adornos delante (*«*!visto*»*, como se copia de un mensaje del bot, o un carácter
// que no se ve) no es una orden, y también se quedaba.
const ADORNOS = /^[\s*_~`\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]+/u;
const CON_ADORNOS = (grupo, cual) => `Lo que has puesto en ${grupo} lleva algo delante del ${config.prefix} y así no lo leo. Escríbelo a secas: ${config.prefix}${cual}`;
async function quitarOcultoSinHacer(sock, msg, jid, entero, porQue) {
  const text = String(entero || '').replace(ADORNOS, '');
  if (!loLeeOtro(sock, msg) || config.prefijoDe(text) === null) return false;
  const cual = ocultoEscrito(normalizarComando(config.sinPrefijo(text).trim().split(/\s+/, 1)[0]));
  if (!cual) return false;
  const meta = jid.endsWith('@g.us') ? await getGroupMeta(sock, jid) : null;
  if (!puedeOculto(OCULTO.get(cual), msg, meta)) return false;
  await respuestaOculta(sock, msg, meta)(porQue(jid.endsWith('@g.us') ? nombreDe(meta) : 'ese chat', cual));
  return true;
}

const antilinkNoAdminWarn = new Map(); // 'groupJid' -> timestamp (bot-not-admin notice)

// Ids ya atendidos, para que un mensaje no se procese dos veces. Es un anillo:
// al llegar al tope se tira el mas antiguo, que es el orden en que los devuelve
// un Set. 5.000 ids son unos pocos minutos de un grupo muy movido y ocupan
// nada; lo que importa es cubrir la ventana en la que un mensaje puede llegar
// por el lote offline Y en directo.
const mensajesAtendidos = new Set();
const MAX_IDS_ATENDIDOS = 5000;
const videoOnceWarn = new Map();       // 'groupJid|sender|vo' -> timestamp del ultimo aviso

// Group metadata cache: 30s TTL, bounded at 500 entries (FIFO eviction).
// Bot.js calls invalidateGroupMeta() on participant changes so the cache
// never serves stale member lists right after joins/kicks/promotes.
// EL TTL ERA DE 30 s Y NO HACIA FALTA. La invalidacion de esta cache es por
// EVENTO: bot.js llama a invalidateGroupMeta() en cuanto cambia un participante
// (entra, sale, lo ascienden). O sea que el TTL no protege de nada que la
// invalidacion no cubra ya; lo unico que hacia era forzar una consulta de red
// cada 30 s por grupo activo. En una VPS de 1 GB con la conexion que hay, esa
// consulta es de las que se notan en el tiempo de respuesta.
//
// Diez minutos deja la red tranquila y sigue siendo una red de seguridad por si
// algun cambio no genera evento.
// A partir de aqui un comando se considera lento y se apunta en el log.
// Un !ping normal ronda los 130 ms; kilo y medio es que algo va mal.
const LENTO_MS = 1500;

const META_TTL = 10 * 60_000;
const META_MAX = 500;
const metaCache = new Map();
// Consultas en curso por grupo. Sin esto, cinco mensajes que llegan juntos con
// la cache fria disparan cinco groupMetadata para el mismo grupo.
const metaEnVuelo = new Map();
// Generación: un join/kick invalida TAMBIÉN la consulta en vuelo. Sin esto, el
// fetch que salió antes del evento termina, escribe meta vieja en cache y el
// TTL de 10 min sirve la lista de miembros de antes del cambio.
const metaGen = new Map();

// Hard timeout on the groupMetadata call — without this, a stalled WebSocket
// can hang the entire message handler for tens of seconds (or forever).
const META_FETCH_TIMEOUT = 8000;

async function getGroupMeta(sock, jid) {
  const c = metaCache.get(jid);
  if (c && Date.now() - c.ts < META_TTL) {
    // LRU de verdad: un hit tiene que volver al final o el desalojo tira el
    // grupo activo y conserva uno visto una vez hace una hora.
    if (metaCache.size > 1) {
      metaCache.delete(jid);
      metaCache.set(jid, c);
    }
    if (c.meta) indexGroupMeta(c.meta);
    return c.meta;
  }
  const yaVa = metaEnVuelo.get(jid);
  if (yaVa) return yaVa;

  const gen = metaGen.get(jid) || 0;
  let tarea;
  tarea = (async () => {
    try {
      const meta = await withTimeout(sock.groupMetadata(jid), META_FETCH_TIMEOUT);
      if (meta) indexGroupMeta(meta);
      // Un invalidate durante el vuelo: se devuelve lo leído pero NO se cachea.
      if ((metaGen.get(jid) || 0) !== gen) return meta;
      if (metaCache.size >= META_MAX) {
        metaCache.delete(metaCache.keys().next().value);
      }
      metaCache.set(jid, { meta, ts: Date.now() });
      return meta;
    } catch {
      if (c?.meta) indexGroupMeta(c.meta);
      return c?.meta ?? null;
    } finally {
      if (metaEnVuelo.get(jid) === tarea) metaEnVuelo.delete(jid);
    }
  })();
  metaEnVuelo.set(jid, tarea);
  return tarea;
}

function invalidateGroupMeta(jid) {
  metaCache.delete(jid);
  metaEnVuelo.delete(jid);
  metaGen.set(jid, (metaGen.get(jid) || 0) + 1);
}

// Non-blocking peek: returns whatever group metadata is already cached (even if
// past its TTL) without ever triggering a network fetch. Used in the hot
// message path to resolve the owner's LID → phone for the counter exclusion,
// where a real fetch on every message would be far too expensive. Owner
// identity is stable, so a slightly stale member list is fine here.
function peekGroupMeta(jid) {
  return metaCache.get(jid)?.meta ?? null;
}

// ─── LO MISMO, PERO SOLO SI ESTA FRESCO, Y PARA BAILEYS ─────────────────────
//
// Baileys pide `groupMetadata` POR SU CUENTA cada vez que manda algo a un
// grupo: para resolver menciones, para saber a quien cifrarle, y en cada
// reintento. Esta cache no le servia de nada porque el socket no la conocia, y
// esas consultas son justo las que ya dieron `rate-overlimit` una vez.
//
// LA DIFERENCIA CON `peekGroupMeta` NO ES UN DETALLE. Aquel devuelve lo que
// haya AUNQUE ESTE CADUCADO, y para lo suyo —resolver el LID del dueño, que no
// cambia— da igual. Aqui no: si Baileys se cree una lista de miembros vieja,
// el que acaba de entrar no esta en ella y el mensaje sale sin cifrar para el.
// Se queda sin recibirlo y nadie se entera.
//
// Asi que aqui el TTL SI se respeta. Devolviendo `undefined`, Baileys pregunta
// el mismo: se pierde el ahorro en ese caso y no se pierde un mensaje.
// ─── LO QUE YA SE PAGO, NO SE TIRA ──────────────────────────────────────────
//
// `groupFetchAllParticipating` es la consulta mas cara del proceso y el bot ya
// la hace al arrancar, para las solicitudes de entrada: trae la metadata de
// TODOS los grupos de una vez. Pero ese resultado vivia en su propia variable
// de bot.js y esta cache no se enteraba.
//
// Asi que tras cada reinicio —cada despliegue, cada tope de RAM— el primer
// comando de alguien volvia a pedir `groupMetadata` de su grupo, uno a uno, y
// eso es lo que se ve como un bot mudo unos segundos justo despues de arrancar.
// Trabajo pagado y tirado.
//
// Se siembra con lo que ya vino. Va por la MISMA puerta que el resto —misma
// forma, misma marca de tiempo, misma invalidacion por evento— asi que no hay
// dos caminos que mantener: si un join la invalida, la invalida igual venga de
// donde venga.
//
// NO PISA LO QUE YA HAY. Si la cache tiene algo de ese grupo es porque se
// consulto hace menos de lo que dure el TTL, y eso es igual de fresco o mas que
// una lista traida al arrancar. Sembrar por encima solo serviria para rejuvenecer
// un dato viejo.
function sembrarGrupos(mapa) {
  if (!mapa || typeof mapa !== 'object') return 0;
  const ahora = Date.now();
  let puestos = 0;
  for (const [jid, meta] of Object.entries(mapa)) {
    if (!jid.endsWith('@g.us') || !meta || !Array.isArray(meta.participants)) continue;
    const hay = metaCache.get(jid);
    if (hay && ahora - hay.ts < META_TTL) continue;
    metaCache.set(jid, { meta, ts: ahora });
    puestos++;
  }
  return puestos;
}

function metaParaBaileys(jid) {
  const c = metaCache.get(jid);
  if (!c || !c.meta) return undefined;
  if (Date.now() - c.ts >= META_TTL) return undefined;
  return c.meta;
}

// Y SI ESTÁ CADUCADA, SE RELEE UNA VEZ PARA TODOS (5 nov). Con `undefined`,
// Baileys pregunta `groupMetadata` él solo (messages-send.js), sin espaciar y
// sin guardarlo: diez respuestas seguidas a un grupo con la caché vieja eran
// diez consultas en ráfaga, justo lo que dio `rate-overlimit`. Ahora se relee
// por getGroupMeta (una consulta compartida, con su hueco y en caché) y se le
// da a Baileys solo si ha quedado FRESCA. Si la relectura falla, `undefined`
// como antes: una lista vieja nunca se le sirve.
async function metaFrescaParaBaileys(sock, jid) {
  const fresca = metaParaBaileys(jid);
  if (fresca) return fresca;
  if (!sock || !String(jid || '').endsWith('@g.us')) return undefined;
  await getGroupMeta(sock, jid).catch(() => null);
  return metaParaBaileys(jid);
}

// ─── El disparador silencioso de !k ──────────────────────────────────────────
//
// "!k" es reconocible: es corto, raro, y cualquiera que le eche un ojo a los
// mensajes del owner lo detecta como "eso no es una frase, es un comando". Para
// la comprobación de cuentas falsas, que es justo la que tiene que pasar
// desapercibida, hacía falta algo que se leyera como conversación normal.
//
// Por eso estas dos frases funcionan como si fueran "!k" escrito: mismas
// guardas (bot apagado, mute, NEEDS_META), mismo log. Se reescribe el texto
// ANTES de cualquier otra comprobación —así que "engañar" al resto del
// pipeline para que crea que se escribió "!k" es prácticamente todo lo que
// hace este bloque.
//
// LO ÚNICO QUE NO COMPARTEN es el borrado del mensaje disparador: "!k" escrito
// a pelo se borra (canta si se queda puesto), pero "Welcome"/"diría algo" NO —
// son palabras corrientes y borrarlas llamaría más la atención que dejarlas.
// Por eso el switch (case 'k') recibe `viaTriggerK` y decide con eso; ver
// cmdK en commands/k.js.
//
// Coincidencia EXACTA del mensaje entero (sin mayúsculas ni tildes), no una
// palabra suelta dentro de una frase más larga: así un "Bienvenido, no diría
// algo así" no dispara nada por casualidad.
//
// Y SOLO si el mensaje cita o trae un archivo. "Welcome" es una palabra
// corriente — dar la bienvenida a alguien que entra al grupo es de las cosas
// más normales que hay — así que sin esta condición cualquier saludo real
// dispararía el comando entero (log, fetch de metadata, comprobación de owner)
// por una coincidencia de texto. Exigir un adjunto reduce eso a casi cero,
// porque además es el único caso en el que el comando hace algo: sin archivo,
// "!k" de verdad tampoco tiene qué reenviar.
// Se aceptan las dos formas del verbo y se IGNORA la puntuacion de los bordes.
//
// EXISTE POR UN FALLO QUE SE COMIA LA MITAD DE LOS DISPAROS. La comparacion era
// exacta contra la cadena pelada, asi que "Diría algo?" —escrito tal cual, con
// interrogante, que es como lo escribe cualquiera— NO disparaba. Ni "Welcome!".
// El comando parecia funcionar a veces si y a veces no, y lo que cambiaba era
// un signo que nadie mira al escribir.
//
// Se recortan solo los signos de los extremos: por dentro la frase tiene que
// seguir siendo la que es, asi que un "no diria algo asi" sigue sin disparar
// nada.
const TRIGGERS_K = ['welcome', 'diria algo', 'dirias algo'];
const BORDES = /^[\s¿¡"'“”«»(\[]+|[\s?!¿¡.,;:"'“”«»)\]…]+$/g;
// Y EL LARGO SE MIRA PRIMERO, que es gratis.
//
// Esto corre en CADA mensaje del grupo y hace cinco pasadas sobre el texto
// entero: trim, toLowerCase, normalize NFD, y tres replace. Medido: 0,34 us con
// siete caracteres, 1,19 us con setenta y cinco y 17,3 us con novecientos
// sesenta — o sea que cuanto mas escribe alguien, mas cuesta comprobar algo que
// ya se sabe que no es.
//
// El disparador mas largo («dirias algo») tiene once caracteres. Con el margen
// de los signos que `BORDES` recorta en los extremos, cualquier cosa por encima
// de veinte no puede ser uno, y descartarla cuesta 0,009 us.
//
// EL LARGO SE MIRA SOBRE EL TEXTO YA RECORTADO, no sobre el crudo. Mirarlo
// antes del `trim` parece igual y no lo es: treinta espacios delante de
// «welcome» son treinta y siete caracteres, y con la guarda a pelo ese mensaje
// dejaba de disparar el comando. Salio al comparar las dos versiones sobre una
// docena de casos, que es justo para lo que sirve compararlas.
const LARGO_MAXIMO_K = 20;

function esTriggerK(texto) {
  if (!texto) return false;
  const recortado = texto.trim();
  if (recortado.length > LARGO_MAXIMO_K) return false;
  const norm = recortado
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(BORDES, '')
    .replace(/\s+/g, ' ');
  return TRIGGERS_K.includes(norm);
}
function traeArchivoParaK(msg) {
  const ctx = msg.message?.extendedTextMessage?.contextInfo;
  return Boolean(hallarMedio(ctx?.quotedMessage) || hallarMedio(msg.message));
}

// Peel envelope wrappers so the real content (and its caption) is visible.
// Disappearing-message chats wrap EVERY message in ephemeralMessage; view-once
// media and the newer documentWithCaption envelope nest the same way. Without
// this, sending a video/image WITH a `!s` caption in such a chat hides the
// caption (extractText only checks top-level fields) so the command never fires
// — the exact "send the video and the command together and nothing happens" bug.
function unwrapEnvelope(message) {
  let m = message;
  for (let i = 0; i < 4 && m; i++) {
    const inner =
      m.ephemeralMessage?.message ||
      m.viewOnceMessage?.message ||
      m.viewOnceMessageV2?.message ||
      m.viewOnceMessageV2Extension?.message ||
      m.documentWithCaptionMessage?.message ||
      // Los de estado de grupo tambien son envoltorios: dentro viene la foto o
      // el video de verdad. Sin abrirlos, las guardas de medios y de enlaces se
      // quedaban mirando un sobre vacio.
      m.groupStatusMessage?.message ||
      m.groupStatusMessageV2?.message;
    if (!inner) break;
    m = inner;
  }
  return m;
}

// ─── Estados publicados al grupo ─────────────────────────────────────────────
//
// Publicar un estado dentro del grupo esta PROHIBIDO, traiga lo que traiga: da
// igual que sea un enlace o una foto del atardecer. Se borra, se banea la cuenta
// y se expulsa a quien lo publico. Admins y owner tier quedan exentos.
//
// Que este prohibido siempre es ademas lo que hace fiable al guardia. Antes solo
// se actuaba si el estado contenia un enlace, y para eso habia que leer su
// contenido — pero el mensaje que llega al grupo es un AVISO, no el estado: el
// contenido de verdad vive en la difusion de estados, no aqui. Como no habia
// texto que leer, nunca se encontraba enlace y el bot no hacia nada. Ahora no se
// lee nada: basta con reconocer el sobre.
//
// Se miran TODOS los sobres que usa WhatsApp para esto. El que faltaba, y que
// costo que esto no funcionara, era `groupStatusMessage` (WAProto/index.d.ts:
// 5264) — distinto de `groupStatusMentionMessage`, que si se comprobaba.
const SOBRES_ESTADO = [
  'groupStatusMessage',          // el estado empujado al grupo
  // FALTABA, y es el sobre nuevo. Baileys 7 lo trata a la par que
  // groupStatusMessage en getFutureProofMessage (Utils/messages.js), o sea que
  // WhatsApp ya manda historias de grupo por aqui. Sin este nombre en la lista,
  // una historia subida DIRECTAMENTE al grupo entraba como un mensaje normal y
  // no la paraba nadie. Es justo el caso que seguia colandose.
  'groupStatusMessageV2',
  'groupStatusMentionMessage',   // el grupo mencionado en un estado
  'statusMentionMessage',
  'statusAddYours',
  'statusNotificationMessage',
  'statusQuestionAnswerMessage',
  'statusStickerInteractionMessage',
  // Faltaba: es el sobre de un estado CITADO/reenviado dentro del chat
  // (WAProto: Message.statusQuotedMessage = 109, lleva originalStatusId
  // apuntando al estado original). Es la via mas probable de "subir una
  // historia al grupo", que es justo el caso que seguia colandose mientras
  // las MENCIONES si se detectaban.
  'statusQuotedMessage',
];

// ─── Marcas de estado: qué campo vive dónde ──────────────────────────────────
//
// Esta parte estaba mal de raíz y costó que el bot expulsara y metiera en la
// lista negra global a alguien por mandar un VÍDEO NORMAL. Dos errores a la vez,
// en direcciones opuestas:
//
// 1. SE MIRABAN CAMPOS QUE NO EXISTEN EN ContextInfo. `isMentionedInStatus`,
//    `statusMentions`, `statusMentionMessageInfo` y `statusMentionSources`
//    pertenecen a WebMessageInfo — el sobre del mensaje, `msg` — no a
//    `msg.message[x].contextInfo`. Preguntados donde se preguntaban, salían
//    siempre `undefined`: no detectaban nada nunca. `statusLinkType` es de
//    InteractiveAnnotation, `quotedStatus` de StatusMentionMessage y
//    `originalStatusId` de otro anidado. O sea que la mitad del guardia era
//    decorativa, y por eso los estados se colaban. Ahora se preguntan donde
//    viven (ver `marcaDeEstadoEnSobre`) y se dejan además como red defensiva
//    donde estaban, porque ahí no hacen daño.
//
// 2. LOS QUE SÍ EXISTEN SE LEÍAN CON Boolean(), Y SON ENUMS. `statusSourceType`
//    vale IMAGE=0, VIDEO=1, GIF=2, AUDIO=3, TEXT=4. `Boolean(1)` es `true`, así
//    que cualquier mensaje que trajera ese campo con valor VÍDEO quedaba marcado
//    como estado. Un vídeo corriente. Eso es exactamente lo que pasó.
//
// Ahora cada campo se pregunta donde vive y con el valor concreto que significa
// algo, no con una conversión a booleano que confunde "es un vídeo" con "es un
// estado".

// El enum StatusAttributionType: NONE(0) es "sin atribución", o sea, un mensaje
// normal. Del 1 al 4 sí son resubidas de un estado. Se compara contra el valor,
// no con Boolean, y se acepta tanto la forma numérica como la de cadena (según
// cómo se haya decodificado el proto).
const ATRIBUCION_NEUTRA = new Set([0, '0', 'NONE']);
function atribuidoAEstado(v) {
  return v !== undefined && v !== null && !ATRIBUCION_NEUTRA.has(v);
}

// Marcas dentro del contextInfo. SOLO campos que existen de verdad ahí y cuyo
// significado es inequívoco.
//
// `statusSourceType` queda fuera a propósito: solo dice de qué tipo es un medio
// (imagen, vídeo, audio...). Por sí solo no afirma que haya un estado, y es
// justo el que provocó la expulsión injusta.
function marcaDeEstado(ctx) {
  if (!ctx) return false;
  return ctx.isGroupStatus === true ||
    atribuidoAEstado(ctx.statusAttributionType) ||
    (Array.isArray(ctx.statusAttributions) && ctx.statusAttributions.length > 0) ||
    Boolean(ctx.statusAudienceMetadata) ||
    // Red defensiva. Estos tres NO viven hoy en ContextInfo — `quotedStatus` es
    // de StatusMentionMessage y los otros dos de WebMessageInfo, que ya se mira
    // aparte — así que a día de hoy no se cumplen nunca. Se dejan porque son
    // campos de OBJETO: preguntar por su presencia no puede confundir "esto es
    // un vídeo" con "esto es un estado", que es exactamente el fallo que tenían
    // los enums. Si WhatsApp mueve alguno de sitio, el guardia lo sigue viendo
    // en vez de dejar de funcionar en silencio, que es como empezó todo esto.
    Boolean(ctx.quotedStatus) ||
    Boolean(ctx.originalStatusId) ||
    Boolean(ctx.statusMentionMessageInfo) ||
    ctx.isMentionedInStatus === true ||
    (Array.isArray(ctx.statusMentions) && ctx.statusMentions.length > 0);
}

// Marcas del SOBRE del mensaje (WebMessageInfo). Aquí es donde WhatsApp pone de
// verdad lo de las menciones en estados.
function marcaDeEstadoEnSobre(msg) {
  if (!msg) return null;
  if (msg.isMentionedInStatus === true) return 'msg.isMentionedInStatus';
  if (msg.statusMentionMessageInfo) return 'msg.statusMentionMessageInfo';
  if (Array.isArray(msg.statusMentions) && msg.statusMentions.length) return 'msg.statusMentions';
  if (Array.isArray(msg.statusMentionSources) && msg.statusMentionSources.length) return 'msg.statusMentionSources';
  return null;
}

// ¿Es un estado publicado al grupo? Devuelve { motivo, seguro }:
//   seguro: true  -> vino el sobre de estado. No hay duda posible.
//   seguro: false -> se dedujo de campos sueltos. Es una heurística.
// null si no lo es.
//
// La distinción existe porque la sanción ya no es la misma para las dos: una
// heurística no puede costar el grupo (ver más abajo).
function motivoEstado(message, msg = null) {
  const enSobre = marcaDeEstadoEnSobre(msg);

  if (message) {
    for (const s of SOBRES_ESTADO) {
      if (message[s]) return { motivo: s, seguro: true };
    }
    // El sobre puede venir dentro de un envoltorio efimero o de ver-una-vez.
    const dentro = unwrapEnvelope(message);
    if (dentro !== message) {
      for (const s of SOBRES_ESTADO) {
        if (dentro?.[s]) return { motivo: s + ' (envuelto)', seguro: true };
      }
    }
    for (const m of [message, dentro]) {
      if (!m) continue;
      for (const k of Object.keys(m)) {
        const ctx = m[k]?.contextInfo;
        // `isGroupStatus` A SECAS ES LA MARCA, NO UNA PISTA (13 nov). Es un
        // booleano propio (ContextInfo 66) que pone quien sube la historia en
        // el mensaje de dentro, y una historia reenviada tras un reintento
        // puede llegar ya desenvuelta, con solo esto. Sin cita: si
        // el mensaje responde a otro (stanzaId, quotedMessage), la marca puede
        // ser de lo citado, y eso sigue siendo una pista.
        if (ctx && ctx.isGroupStatus === true && !ctx.stanzaId && !ctx.quotedMessage) {
          return { motivo: `contextInfo.${k}.isGroupStatus`, seguro: true };
        }
        if (ctx && marcaDeEstado(ctx)) return { motivo: `contextInfo.${k}`, seguro: false };
      }
    }
  }

  if (enSobre) return { motivo: enSobre, seguro: false };
  return null;
}

// Tipos de mensaje que el bot ya sabe manejar. Cualquier otro que llegue a un
// grupo se registra UNA vez, para que un sobre nuevo de WhatsApp no vuelva a
// pasar desapercibido como paso con groupStatusMessage.
const TIPOS_CONOCIDOS = new Set([
  'conversation', 'extendedTextMessage', 'imageMessage', 'videoMessage',
  'audioMessage', 'stickerMessage', 'documentMessage', 'documentWithCaptionMessage',
  'contactMessage', 'contactsArrayMessage', 'locationMessage', 'liveLocationMessage',
  'reactionMessage', 'protocolMessage', 'senderKeyDistributionMessage',
  'messageContextInfo', 'ephemeralMessage', 'viewOnceMessage', 'viewOnceMessageV2',
  'viewOnceMessageV2Extension', 'pollCreationMessage', 'pollCreationMessageV2',
  'pollCreationMessageV3', 'pollUpdateMessage', 'editedMessage', 'ptvMessage',
  'templateMessage', 'buttonsMessage', 'listMessage', 'listResponseMessage',
  'buttonsResponseMessage', 'templateButtonReplyMessage', 'interactiveMessage',
  'interactiveResponseMessage', 'albumMessage', 'eventMessage', 'commentMessage',
  'keepInChatMessage', 'stickerSyncRmrMessage', 'encReactionMessage',
  // FIJAR UN MENSAJE. Salio en el log del 10 oct como tipo nuevo: alguien fijo
  // algo en el grupo. No trae contenido propio (ver SOBRE_SIN_CONTENIDO).
  'pinInChatMessage',
  // UNA EDICION, NO UNA HISTORIA. Aparecio en *!diag* como sobre desconocido y
  // el propio aviso invita a anyadir a la lista vigilada lo que parezca un
  // estado. Este NO lo es: su proto solo admite tres variantes —UNKNOWN,
  // EVENT_EDIT y MESSAGE_EDIT—, o sea alguien editando un mensaje o un evento.
  // Meterlo entre los estados haria que el bot echara y vetara a quien corrige
  // una errata. Va aqui, entre los conocidos, para que la lista de desconocidos
  // se quede limpia y un sobre de estado NUEVO se vea a la primera.
  'secretEncryptedMessage',
  ...SOBRES_ESTADO,
]);
const tiposVistos = new Set();
// Bitacora de sobres no reconocidos, para poder mirarlos con *!diag*.
//
// El log del servidor solo dice el NOMBRE del sobre, y con eso no basta para
// saber si es un estado: hace falta ver la forma. Aqui se guarda la estructura
// (claves, no contenido) de los ultimos que llegaron, que es exactamente lo que
// se necesita para identificar el sobre de "historia subida al grupo" la
// proxima vez que alguien suba una.
const MAX_DESCONOCIDOS = 15;
const desconocidos = [];

// Solo las CLAVES, en profundidad limitada. Nunca el contenido: no se guarda ni
// texto ni media de nadie, solo la forma del sobre.
function formaDe(obj, prof = 0) {
  if (!obj || typeof obj !== 'object' || prof > 2) return typeof obj;
  if (Array.isArray(obj)) return obj.length ? [formaDe(obj[0], prof + 1)] : [];
  const out = {};
  for (const k of Object.keys(obj).slice(0, 12)) out[k] = formaDe(obj[k], prof + 1);
  return out;
}

function anotarTipoDesconocido(message, jid, sender) {
  for (const k of Object.keys(message || {})) {
    if (TIPOS_CONOCIDOS.has(k) || tiposVistos.has(k)) continue;
    if (tiposVistos.size > 200) return;
    tiposVistos.add(k);
    logger.warn(`tipo de mensaje NUEVO en grupo: ${k} — si algo deja de detectarse, empieza por aquí`);
    if (desconocidos.length >= MAX_DESCONOCIDOS) desconocidos.shift();
    desconocidos.push({
      sobre: k,
      ts: Date.now(),
      grupo: jid || null,
      de: sender || null,
      forma: formaDe(message[k]),
    });
  }
}

// Reacción, SKDM, voto de encuesta: no hay texto, ni enlace, ni foto que
// moderar. Recorrer el árbol (citas, botones, vCards) en cada uno era trabajo
// muerto en el camino caliente — en un grupo activo llegan más reacciones que
// mensajes. protocolMessage y editedMessage NO están: un edit sí puede colar
// un enlace.
const SOBRE_SIN_CONTENIDO = new Set([
  'reactionMessage', 'encReactionMessage',
  'senderKeyDistributionMessage', 'pollUpdateMessage',
  'messageContextInfo',
  // Fijar o desfijar un mensaje no es escribir: no cuenta en !count y no se
  // le borra a un silenciado (no hay nada que quitar de la pantalla).
  'pinInChatMessage',
]);
function esSobreSinContenido(message) {
  if (!message) return true;
  const keys = Object.keys(message);
  return keys.length > 0 && keys.every((k) => SOBRE_SIN_CONTENIDO.has(k));
}

function sobresDesconocidos() { return desconocidos.slice().reverse(); }

// ¿El mensaje venía marcado como "ver una vez"?
//
// Hay que preguntarlo ANTES de unwrapEnvelope: esa función abre el envoltorio
// viewOnce y a partir de ahí un vídeo efímero es indistinguible de uno normal.
// Se recorre la cadena de envoltorios porque un chat con mensajes temporales
// mete el viewOnce dentro de un ephemeralMessage.
function isViewOnce(message) {
  let m = message;
  for (let i = 0; i < 4 && m; i++) {
    if (m.viewOnceMessage || m.viewOnceMessageV2 || m.viewOnceMessageV2Extension) return true;
    const inner =
      m.ephemeralMessage?.message ||
      m.viewOnceMessage?.message ||
      m.viewOnceMessageV2?.message ||
      m.viewOnceMessageV2Extension?.message ||
      m.documentWithCaptionMessage?.message;
    if (!inner) break;
    m = inner;
  }
  // WhatsApp marca además la bandera en el propio medio.
  const inner = unwrapEnvelope(message);
  return Boolean(inner?.videoMessage?.viewOnce || inner?.imageMessage?.viewOnce);
}

// ¿El que escribe es del owner tier? Se prueban las DOS formas que trae el
// propio mensaje, no solo la que llegó como remitente.
//
// Con la metadata a medias —un grupo LID donde WhatsApp no manda el
// phone_number de cada participante— isOwner no puede resolver el teléfono a
// partir del @lid, y si ese LID aún no estaba mapeado el owner o un co-owner
// pasaba por miembro raso y se comía la guarda. El teléfono viene en el propio
// mensaje (participantAlt), así que aquí siempre hay una segunda oportunidad.
//
// Y EL GUARDIÁN CUENTA COMO DE CASA (27 dic). Es otra cuenta del dueño y casi
// siempre es admin, que ya lo libraba; sin el admin —recién metido en el grupo,
// o justo cuando se lo acaban de quitar— un enlace o un sticker mandados desde
// ese teléfono lo echaban y lo vetaban, y con él la única cuenta que devuelve el
// admin cuando el bot se cae.
function esOwnerDelMensaje(msg, sender, senderPn, meta) {
  if (isOwner(sender, msg.key.fromMe, meta) || esGuardian(sender, meta)) return true;
  return Boolean(senderPn && (isOwner(senderPn, msg.key.fromMe, meta) || esGuardian(senderPn, meta)));
}

// EL PRIVADO DEL BOT ES SOLO DEL OWNER TIER.
//
// Antes contestaba a cualquiera que le escribiera con el prefijo: *!ping*,
// *!commands*, *!whoami*, la guia entera del aura. No abria conversacion con
// nadie —eso nunca lo hizo, y es lo que de verdad tumba una cuenta— pero
// responder ya convierte el numero en un bot publico: cualquiera que lo tenga
// se pone a probar comandos, se aburre y le da a reportar. Varios reportes si
// suman.
//
// Silencio TOTAL para el que no es owner: ni "no puedes usar esto", ni visto,
// ni presencia. Un "no puedes" confirma que hay un bot detras, que es justo lo
// que no interesa confirmar. El que no sabe si hay algo al otro lado deja de
// escribir solo.
//
// Los grupos no se tocan: alli el bot es publico a proposito.
//
// Se prueban todas las formas del que escribe, no solo la que llega en la
// llave. Un privado normal llega como telefono, pero WhatsApp ya reparte
// tambien chats direccionados por @lid, y con el mapa frio ese @lid no se
// parece en nada al numero configurado. Si se resolviera de una sola forma, el
// propio dueño se quedaria fuera de su bot sin ningun mensaje que lo explique
// —el fallo mas caro de arreglar es el que no dice nada.
function ownerEnPrivado(msg, sender) {
  if (msg.key.fromMe) return true;
  const formas = [
    sender,
    canonicalJid(sender),
    msg.key.participantAlt,
    msg.key.participantPn,
    msg.key.remoteJid,
    canonicalJid(msg.key.remoteJid),
    // `remoteJidAlt` FALTABA, y es la forma que importa aqui. En un privado no
    // hay `participant` —eso es de grupo— asi que si WhatsApp direcciona el
    // chat por LID, el telefono NO aparece en ninguna de las otras cinco: solo
    // en esta. El dueño lo vio con su segunda linea, que no recibia respuesta
    // en el privado mientras la primera si.
    msg.key.remoteJidAlt,
    canonicalJid(msg.key.remoteJidAlt),
  ];
  return formas.some((f) => f && isOwner(f, false, null));
}

// Se queja UNA vez por arranque de que el visto no sale. Ver la nota en el
// sitio donde se llama.
let vistoYaAvisado = false;
function avisarVistoRoto(motivo) {
  if (vistoYaAvisado) return;
  vistoYaAvisado = true;
  logger.warn(`el visto no se esta mandando: ${motivo}`);
}

// EL LOTE `append` NO ES BASURA: ES LO QUE LLEGO MIENTRAS EL BOT NO ESTABA.
//
// Baileys marca cada mensaje con el tipo del lote, y ese tipo sale de UNA
// linea suya: `upsertMessage(msg, node.attrs.offline ? 'append' : 'notify')`
// (Socket/messages-recv.js). O sea que `append` no significa "historial
// viejo": significa "este mensaje te lo manda el servidor porque estabas
// desconectado cuando se envio". bot.js descartaba el lote entero, asi que
// TODO lo que se publicara en el grupo durante una reconexion —y el guardian
// lleva miles de reinicios— entraba sin pasar por un solo guardia. Cuatro
// enlaces de invitacion seguidos, ni borrados ni expulsado nadie, con el bot
// contestando con normalidad un minuto antes: eso es este agujero.
//
// Se reprocesa, pero SOLO la moderacion (`opciones.diferido`). Los comandos no:
// ejecutar un *!play* de hace diez minutos porque el socket volvio es una
// respuesta que ya no espera nadie, y cobrarla dos veces es peor. Tampoco
// cuentan los contadores ni el aura, por lo mismo — el conteo no puede depender
// de cuando volvio la conexion.
async function handleMessage(sock, msg, opciones = {}) {
  // `diferido`: este mensaje llego tarde (lote offline). Solo moderacion.
  const diferido = opciones.diferido === true;
  // EL NOMBRE SE ANOTA LO PRIMERO DE TODO, antes de cualquier return.
  //
  // Estaba doscientas lineas mas abajo y detras de tres puertas cerradas, y por
  // eso el ranking en gris salia lleno de "alguien":
  //
  //   · `if (!msg.message) return` — una reaccion o un mensaje de protocolo no
  //     trae `message`, pero SI trae pushName. Se tiraba.
  //   · el `return` de status@broadcast — cada historia que ve el bot trae el
  //     nombre de quien la publico. Se tiraba tambien, y es de las fuentes mas
  //     ricas que hay: la gente publica estados mas a menudo de lo que escribe.
  //   · el filtro `jid.endsWith('@g.us')` — un privado al bot tambien trae
  //     nombre, y este almacen es global (no va por grupo), asi que descartarlo
  //     no protegia nada.
  //
  // Y se anota bajo TODAS las formas de la persona que trae la llave del
  // mensaje. En un grupo LID, `participant` es el @lid y `participantAlt` el
  // telefono: guardar solo una deja la ficha bajo una clave por la que luego
  // nadie pregunta.
  if (msg.pushName && !msg.key.fromMe) {
    recordName(
      [msg.key.participant, msg.key.participantAlt, msg.key.participantPn, msg.key.remoteJid?.endsWith('@g.us') ? null : msg.key.remoteJid],
      msg.pushName,
    ).catch(() => {});
  }

  // EL @USUARIO TAMBIEN SE APUNTA ANTES DE CUALQUIER RETURN, y por el mismo
  // motivo que el nombre: viene en la llave del mensaje, no en el contenido, y
  // una reaccion o una historia lo traen igual que un mensaje normal. Es lo que
  // deja que *!purge @alguien* encuentre a alguien cuya metadata esta vieja.
  aprenderDeMensaje(msg);

  // ─── QUIÉN ESCRIBE, ANTES DE DECIDIR NADA SOBRE ÉL (27 dic) ──────────────
  //
  // Si llega solo con un @lid que el bot no conoce, se le pregunta a la sesión
  // (una lectura local, nunca a WhatsApp) antes de la primera guarda. Todas las
  // de abajo —Business, historias, enlaces, spam, silencio, comandos— preguntan
  // «¿es del tier dueño?» con lo que haya en el mapa: sin el par, al dueño se le
  // moderaba como a cualquiera y sus comandos no le contestaban.
  if (msg.message || msg.verifiedBizName) {
    const quien = getSender(msg);
    if (faltaConocer(sock, quien)) await conocerLid(sock, quien);
  }

  // ─── UNA CUENTA BUSINESS SE DELATA AUNQUE NO SE PUEDA ABRIR (13 nov) ─────
  //
  // El dueño: «te dije que lo quiero fuera antes de que siquiera puedan
  // escribir». El nombre de empresa verificado viaja en la CABECERA del
  // mensaje (`<verified_name>`, Baileys lo pone en `verifiedBizName` antes de
  // descifrar), no en el contenido. Un mensaje que el bot no puede abrir —y
  // tras volver a vincular un número son muchos— se tiraba aquí sin mirarlo, y
  // con él la prueba de que era Business. Se actúa igual que con uno abierto,
  // y el mensaje se borra.
  if (!msg.message && msg.verifiedBizName && !msg.key?.fromMe && String(msg.key?.remoteJid || '').endsWith('@g.us')) {
    const jid = msg.key.remoteJid;
    const sender = getSender(msg);
    if (sender && !isOwner(sender, false, peekGroupMeta(jid))) {
      for (const forma of new Set([sender, canonicalJid(sender)].filter(Boolean))) {
        recordFacts(forma, { empresa: ['nombre verificado de negocio'] }).catch(() => {});
      }
      await expulsarBusinessDetectado(sock, jid, sender, msg, 'nombre verificado de negocio (sin abrir)')
        .catch((e) => logger.unaVez('expulsar business sin abrir', e));
    }
    return;
  }

  if (!msg.message) return;

  // UN MENSAJE SE ATIENDE UNA SOLA VEZ, venga por donde venga.
  //
  // Con el lote offline ya reprocesandose, el mismo id puede llegar dos veces
  // (el servidor lo reenvia y despues el socket lo recibe en directo). Sin esta
  // red, eso serian dos conteos, dos cobros y dos expulsiones por un mensaje.
  const idMensaje = msg.key?.id;
  if (idMensaje) {
    if (mensajesAtendidos.has(idMensaje)) return;
    if (mensajesAtendidos.size >= MAX_IDS_ATENDIDOS) mensajesAtendidos.delete(mensajesAtendidos.values().next().value);
    mensajesAtendidos.add(idMensaje);
  }
  // Se comprueba ANTES de desenvolver: unwrapEnvelope destruye la prueba.
  const eraViewOnce = isViewOnce(msg.message);
  // Y lo mismo con el estado, por el mismo motivo: unwrapEnvelope ahora tambien
  // abre los sobres de historia de grupo, asi que mirarlo despues seria mirar
  // un mensaje del que ya se borro la prueba. Se resuelve aqui, en crudo.
  const estadoCrudo = motivoEstado(msg.message, msg);
  // Replace the wrapped message with its real inner content so extractText and
  // every command's media lookup operate on the actual image/video/caption.
  msg.message = unwrapEnvelope(msg.message);

  // El audio de cada sticker con sonido que llega, por su id: la cita de un
  // *!s2* a veces no lo trae (ver recordar en utils/stickerSonido).
  const audioSticker = stickerSonido.audioDe(msg.message?.stickerMessage);
  if (audioSticker && msg.key?.id) stickerSonido.recordar(msg.key.id, audioSticker);
  if (msg.message?.stickerMessage) stickerSonido.anotarRecibido(msg.message);

  const jid = msg.key.remoteJid;

  // Lo que llega por status@broadcast solo interesa si es una historia. El
  // resto —los estados personales de cada contacto— se descarta aqui mismo, que
  // es lo que hacia antes el filtro de Baileys, pero sin cegar al bot.
  if (jid === 'status@broadcast') {
    if (estadoCrudo) await historiaPorBroadcast(sock, msg, estadoCrudo);
    return;
  }
  if (!jid) return; // protocol/system message without a chat JID — nothing to do
  const sender = getSender(msg);
  const textoCrudo = extractText(msg).trim();
  // "Welcome" / "diría algo" citando o trayendo un archivo cuentan como si se
  // hubiera escrito "!k": ver la nota junto a esTriggerK más abajo.
  const viaTriggerK = esTriggerK(textoCrudo) && traeArchivoParaK(msg);
  const text = viaTriggerK ? `${config.prefix}k` : textoCrudo;

  // Correspondencia LID<->teléfono que WhatsApp adjunta a CADA mensaje de grupo.
  // Es la fuente más barata y fresca que hay, y de ella depende que una persona
  // no se parta en dos identidades (aura, conteo, owner).
  //
  // El campo es `participantAlt`, NO `participantPn`: este último no existe en
  // la key de un mensaje en Baileys 7 (Types/Message.d.ts declara participantAlt,
  // y Utils/decode-wa-message.js:187 es quien lo rellena). Leerlo daba undefined
  // siempre, así que esta capa entera llevaba sin funcionar.
  //
  // Y `participantAlt` es la forma ALTERNATIVA, no siempre el teléfono: en un
  // grupo direccionado por LID participant es el LID y alt el teléfono, pero en
  // uno direccionado por PN es al revés (extractAddressingContext, mismo
  // fichero, líneas 69-86). Guardar el par al revés metería basura en la caché
  // de mapeos, así que se decide por addressingMode y, si no viene, por el
  // servidor del propio JID.
  let senderPn = null;
  const alt = msg.key.participantAlt || msg.key.participantPn; // participantPn: solo compat
  if (alt && msg.key.participant) {
    const altEsLid = msg.key.addressingMode
      ? msg.key.addressingMode !== 'lid'
      : String(alt).endsWith('@lid');
    // getSender ya anotó el par en lidToPhone; aquí solo se saca el teléfono
    // para el ranking y las guardas de owner.
    senderPn = altEsLid ? msg.key.participant : alt;
    // El @lid de un inmune al spam se apunta en cuanto llega con su teléfono:
    // otro día puede llegar solo con el @lid (ver aprenderLid en spamTexto).
    if (jid.endsWith('@g.us')) spamTexto.aprenderLid(altEsLid ? alt : msg.key.participant, senderPn);
  }

  // UN OCULTO PUESTO AL EDITAR (27 dic). Un mensaje editado no se lee como orden,
  // pero el grupo sí lo lee: se quita el original, que es el que está en pantalla.
  if (idABorrar(msg) !== msg.key.id) {
    const editado = msg.message.protocolMessage || msg.message.editedMessage?.message?.protocolMessage;
    await quitarOcultoSinHacer(sock, { ...msg, key: { ...msg.key, id: idABorrar(msg) } }, jid,
      extractText({ message: editado?.editedMessage }).trim(),
      (grupo) => `Lo que has editado en ${grupo} no lo he hecho: editado no lo leo. Escríbelo de nuevo.`);
  }

  // Skip own messages that aren't commands (avoids bot responding to itself)
  // fromMe = true when the owner sends from their linked phone — still allow commands
  // El #bal o #d all del otro bot cuenta como comando (ver rival.js): el dueño
  // lo prueba desde el número del bot. Lo que contesta nunca empieza por #.
  if (msg.key.fromMe && config.prefijoDe(text) === null && !rival.esComandoRival(text)) {
    await quitarOcultoSinHacer(sock, msg, jid, text, CON_ADORNOS);
    return;
  }

  // La puerta del privado, y va aqui arriba a proposito: por delante de los
  // comandos, del visto, de la moderacion y de los contadores. Todo lo que
  // pueda enviar algo queda detras. Ver ownerEnPrivado.
  if (!jid.endsWith('@g.us') && !ownerEnPrivado(msg, sender)) return;

  // EL VISTO, A TODO, SIEMPRE. Y AQUI, NO EN EL BLOQUE DE COMANDOS.
  //
  // Estaba en el `finally` del try de los comandos, o sea DETRAS de todas las
  // puertas: solo se marcaban como leidos los mensajes que eran un comando. El
  // resto —la conversacion normal del grupo, que es casi todo— se quedaba sin
  // doble check azul y desde fuera el bot parecia dormido.
  //
  // Va con setImmediate y sin await por un motivo concreto: el acuse es una
  // escritura al socket igual que una respuesta, y puesto por delante deja la
  // respuesta esperando detras. Cediendo un tick, el comando alcanza a encolar
  // lo suyo primero y el visto sale despues sin que nadie lo note.
  //
  // En el privado de un desconocido NO se marca, y no por ahorro: el bot tiene
  // que ser invisible ahi. Un check azul sin respuesta dice "te he leido y paso
  // de ti", que es peor que no aparecer. Esta linea va detras de esa puerta a
  // proposito.
  // El interruptor manda sobre el valor de config, que solo es el arranque de
  // fabrica. Ver !visto en group.js: se apaga sin tocar ficheros ni reiniciar.
  // La foto se guarda ANTES del acuse. El `played` va dentro de marcarVisto y
  // espera a este intento; si se mandara ya, el enlace moriría antes de /s.
  //
  // LAS FOTOS DE «VER UNA VEZ» NO SE MARCAN, NI VISTAS NI ABIERTAS (dueño, 15
  // nov: «quita del visto lo de las fotos… solo las fotos»). El «abierto» hace
  // que WhatsApp la dé por vista y tire su enlace, y /s y /toimg la necesitan.
  // Los vídeos de ver una vez siguen como estaban.
  const fotoVerUnaVez = eraViewOnce && Boolean(msg.message?.imageMessage);
  if (eraViewOnce) archivarVerUnaVez(sock, msg);
  if (vistoActivo(config.autoRead) && !msg.key.fromMe && !fotoVerUnaVez) {
    setImmediate(() => {
      // EL FALLO SE DICE UNA VEZ, no se traga.
      //
      // Esto era `.catch(() => {})` y ahi se fue media tarde: si readMessages
      // reventaba —o si ni siquiera existia en el socket, que la interrogacion
      // lo dejaba pasar en silencio— no habia absolutamente ninguna señal. Se
      // veia el visto sin aparecer y el codigo aparentemente perfecto.
      //
      // Una vez y no en cada mensaje: si falla, falla siempre, y llenar el log
      // con la misma linea mil veces es otra forma de no decir nada.
      marcarVisto(sock, msg, { verUnaVez: eraViewOnce });
    });
  }

  // Non-blocking counters — never delay command execution.
  // Don't count the bot's own messages so the owner doesn't inflate their rank.
  if (!diferido) incrementStat('messagesReceived');

  // ─── EL MUTEO, ANTES QUE NADA ───────────────────────────────────────────
  //
  // Va aqui arriba, por delante del conteo, y no donde estaba (detras del
  // prefijo), por dos motivos:
  //
  //   1. Un mensaje que el bot BORRA para todo el grupo no puede contar en el
  //      ranking de actividad. Nadie lo ha llegado a leer; sumarlo seria contar
  //      algo que no existe, y la tabla de !count tiene que cuadrar con lo que
  //      se ve en la pantalla.
  //   2. Todo lo que viene despues —aura, hitos, huellas, antilink, medios,
  //      comandos— sobra para alguien que esta callado.
  //
  // Y SOLO SE DA POR NO ESCRITO SI SE HA BORRADO DE VERDAD. Si el bot no es
  // admin, o si WhatsApp rechaza el borrado, el mensaje sigue en el grupo: se
  // sigue el camino normal —el muteo frena los comandos como siempre, y desde
  // el 10 oct no cuenta en !count aunque siga puesto—
  // en vez de fingir que no esta ahi. Anunciar un borrado que no ha ocurrido es
  // el fallo que ya se corrigio en las expulsiones y en el antilink.
  if (!msg.key.fromMe && jid.endsWith('@g.us') && sender && isMuted(jid, sender)) {
    const metaMute = await getGroupMeta(sock, jid);
    if (!isOwner(sender, msg.key.fromMe, metaMute)
        && await borrarDeSilenciado(sock, jid, msg, sender, metaMute)) {
      // ─── Y EL SPAM SE CUENTA IGUAL AUNQUE ESTE CALLADO ──────────────────
      //
      // Lo conto el dueño: «cuando una persona es muteada, esta spamea varios
      // stickers y aparentemente estos no cuentan como spam».
      //
      // Y no contaban. El antispam de medios vive mas abajo, y este `return`
      // pasa por delante: al silenciado se le borraba cada sticker y ahi se
      // acababa. O sea que el que estaba callado podia meter cien stickers sin
      // consecuencia ninguna, mientras que al que no lo estaba se le borraba la
      // rafaga y se le avisaba a los cinco. Justo al reves de lo razonable.
      //
      // El contador es el MISMO y los topes son los mismos, asi que no hay dos
      // antispams que mantener. Lo unico que cambia es que aqui no hay que
      // borrar nada: el muteo ya lo hizo.
      //
      // Va para sticker, foto y video —los tres que el sistema ya vigila— y no
      // solo para stickers: el agujero era el mismo para los tres, y arreglar
      // uno dejando los otros es invitar a probar con fotos.
      const vid = msg.message?.videoMessage;
      const tipoSpam = msg.message?.stickerMessage ? 'sticker'
        : msg.message?.imageMessage ? 'image'
        : vid ? (vid.gifPlayback ? 'gif' : 'video')
        : null;
      if (tipoSpam) {
        const { spam } = noteOffence(jid, sender, tipoSpam, idABorrar(msg));
        // Al dueño y a los admins no se les cuenta, igual que abajo. Si el bot
        // no es admin tampoco: no podria expulsar, y avisar de un castigo que
        // no puede aplicar es peor que callarse.
        const protegidoM = !metaMute
          || isGroupAdmin(sender, msg.key.fromMe, metaMute)
          || esOwnerDelMensaje(msg, sender, senderPn, metaMute);
        if (spam && !protegidoM && isBotAdmin(sock, metaMute)) {
          forget(jid, sender);
          const numM = sender.split('@')[0];
          if (yaAvisado(jid, sender)) {
            olvidarAviso(jid, sender);
            await banAccount(allForms(sender, metaMute), `spam de ${tipoSpam} estando silenciado en ${jid}`, 'auto')
              .catch((e) => logger.unaVez('vetar por spam de silenciado', e));
            await avisarYEchar(sock, jid, sender, {
              text: `@${numM} baneado por seguir spameando estando callado.${pullaExpulsion(tipoSpam === 'sticker' ? 'STICKER' : 'MEDIO', jid)}`,
              mentions: [sender],
            }, () => expulsar(sock, jid, sender, metaMute), { meta: metaMute });
          } else {
            marcarAvisado(jid, sender);
            // El aviso SI se manda, aunque este silenciado: si no, el baneo de
            // la siguiente rafaga llegaria sin que nadie lo haya avisado.
            sock.sendMessage(jid, {
              text: `@${numM} estás callado y aun así spameas. A la siguiente ráfaga te vas del grupo.`,
              mentions: [sender],
            }).catch(() => {});
          }
        }
      }
      return;
    }
  }
  // El owner principal no cuenta para el ranking de actividad (!count): sus
  // mensajes no deben inflar la tabla. Los co-owners y el resto sí cuentan.
  // Se comprueba de dos formas para que sea fiable incluso en grupos LID:
  //  1) el JID del remitente resuelto con la metadata ya cacheada,
  //  2) su teléfono, sacado arriba del par que trae el propio mensaje. Esta es
  //     la que salva el caso de recién arrancado, con la caché de metadata
  //     vacía y el LID del owner aún sin aprender.
  const senderIsMainOwner =
    isMainOwner(sender, false, peekGroupMeta(jid)) ||
    (!!senderPn && isMainOwner(senderPn, false, null));

  // UNA REACCION NO ES UN MENSAJE, y hasta ahora contaba como si lo fuera.
  //
  // Reproducido: cinco 👍 seguidos subian el contador de 1 a 6. Y no solo el de
  // !count — tambien el del dia, que es el que paga los bonos y sostiene la
  // racha. O sea que se podia inflar el ranking, cobrar hitos y mantener la
  // racha a base de emojis, sin escribir una palabra.
  //
  // No es cosa del camino rapido de las reacciones: pasaba igual antes, porque
  // el conteo va por delante de esa puerta. Se corta aqui, en el conteo, que es
  // donde esta el error. Un voto de encuesta y un SKDM entran por lo mismo.
  // Y UN SILENCIADO NO CUENTA NUNCA, se haya podido borrar o no. Lo pidio el
  // dueño el 10 oct: «cuando una persona este muteada, no le cuenten los
  // mensajes en count». Antes contaba si el borrado fallaba (bot sin admin).
  if (!diferido && !msg.key.fromMe && jid.endsWith('@g.us') && sender && !senderIsMainOwner
      && !esSobreSinContenido(msg.message) && !isMuted(jid, sender)) {
    // `senderPn` es la otra forma de quien escribe, sacada del propio mensaje.
    // Va aqui para que el conteo quede cruzable con la lista de miembros.
    incrementMsgCount(jid, sender, senderPn).catch((e) => logger.unaVez('contar mensaje', e));
    // Desde qué aplicación escribe (iPhone, Android, Web, escritorio), para
    // *!z*. Bajo el teléfono si el mensaje lo trae: es la forma que se consulta.
    recordDevice(senderPn || sender, msg.key.id).catch((e) => logger.unaVez('apuntar dispositivo', e));

    // ─── EL CARTEL DEL DIA, CON EL PRIMER MENSAJE ──────────────────────────
    //
    // El objetivo del dia llevaba tiempo calculandose en silencio: daba bonus de
    // botin y de probabilidad, y nadie —ni el grupo ni el propio objetivo— se
    // enteraba jamas. Solo salia DESPUES, en una linea al final de un robo que
    // ya habia salido bien.
    //
    // Va aqui, en el primer mensaje del dia, y no en un temporizador a la hora
    // del corte: un anuncio a las cinco de la mañana lo lee el scroll. Y va con
    // setImmediate y sin await por lo mismo que el visto — mirar el ranking es
    // una lectura de disco, y ponerla por delante deja la respuesta del comando
    // esperando detras de algo que no ha pedido nadie.
    //
    // Y CON LA LISTA DE MIEMBROS DE VERDAD. Desde que el aura es una sola, el
    // ranking del que sale el objetivo es la bolsa de todos los grupos filtrada
    // por los miembros de este, y sin lista no pasa nadie. Tras un reinicio la
    // cache esta vacia, asi que mirar solo la cache dejaba al grupo sin cartel
    // hasta que alguien usara un comando que la llenara. Se pide si falta: es
    // una consulta por grupo y reinicio, y getGroupMeta ya junta las que vuelan.
    setImmediate(async () => {
      const metaCartel = peekGroupMeta(jid) || await getGroupMeta(sock, jid).catch(() => null);
      cartelDelDia(jid, metaCartel)
        .then((objetivo) => {
          if (!objetivo) return;
          const canon = canonicalJid(objetivo) || objetivo;
          const texto = pickFresh(OBJETIVO_DIA_CARTEL, `${jid}|cartel`)
            .replace(/%V/g, `@${canon.split('@')[0]}`);
          return sock.sendMessage(jid, { text: texto, mentions: [canon] });
        })
        .catch((e) => logger.warn(`cartel del dia en ${jid}: ${e?.message || e}`));
    });
    // ─── ANTI-EMPRESA: TODA CUENTA DE WHATSAPP BUSINESS ────────────────────
    //
    // El dueño, 22 oct: «el bot debe eliminar precisamente las cuentas de
    // WhatsApp Business, por ser las que más catfish suelen ser». Se busca LA
    // APP, no el negocio: también la que marca «No es una empresa».
    //
    // `verifiedBizName` es el nombre verificado que WhatsApp pone en cada
    // mensaje de una cuenta Business, y SOLO de una cuenta Business: prueba
    // directa, sin consultar nada, y vale igual con @lid. Se apunta aunque el
    // modo esté apagado aquí (sirve en los grupos donde está encendido) y se
    // actúa.
    //
    // Sin él, se mira lo ya apuntado y el perfil (businessCheck.js). Y ahí el
    // perfil de hoy manda sobre la ficha: quien ha dejado la app Business es
    // una cuenta normal, y echarla por una ficha vieja era lo que el dueño
    // veía como «expulsa cuentas que no lo son».
    //
    // Del owner tier no se mira nada: está por encima también de esto.
    if (msg.verifiedBizName && !isOwner(sender, msg.key.fromMe, peekGroupMeta(jid))) {
      for (const forma of new Set([sender, canonicalJid(sender)])) {
        recordFacts(forma, { empresa: ['nombre verificado de negocio'] }).catch(() => {});
      }
      expulsarBusinessDetectado(sock, jid, sender, msg, 'nombre verificado de negocio')
        .catch((e) => logger.unaVez('expulsar business', e));
    } else if (isAntiBusinessEnabled(jid) && !isOwner(sender, msg.key.fromMe, peekGroupMeta(jid))) {
      // EL PERFIL DE HOY MANDA SOBRE LA FICHA. La ficha (de este mes) solo
      // decide cuando no se puede preguntar: sin teléfono, o si la consulta
      // no contesta. Con teléfono se mira el perfil.
      getMemberFacts([sender, canonicalJid(sender)]).then(async (f) => {
        const porFicha = () => (f?.empresa
          ? expulsarBusinessDetectado(sock, jid, sender, msg, f.empresa.campos.join(', '))
          : null);

        // Sin el número en el mapa se le pregunta a la sesión, que lo sabe de
        // casi todo el que escribe.
        let tel = canonicalJid(sender);
        if (!tel || !tel.endsWith('@s.whatsapp.net')) tel = await resolverLid(sock, sender).catch(() => null);
        if (!tel || !tel.endsWith('@s.whatsapp.net')) return porFicha();

        // UNA consulta por persona y grupo, no una por mensaje: consultar el
        // perfil en cada línea es la forma más rápida de que WhatsApp te
        // limite el socket. Ya mirado, decide lo que se apuntó entonces (si
        // era empresa y el kick falló, se reintenta; el freno de diez minutos
        // está en expulsarBusinessDetectado).
        const clave = `${jid}|${tel}`;
        if (perfilMirado.has(clave)) return porFicha();
        // YA COMPROBADA COMO NORMAL, EN DISCO (30 oct). Lo de arriba vive en
        // memoria y se pierde en cada reinicio; esto no. Una cuenta que se
        // pase a Business en estos días se delata igual en su primer
        // mensaje: lo lleva con el nombre verificado (rama de arriba).
        if (!f?.empresa && f?.normal && Date.now() - f.normal < PERFIL_NORMAL_VALE_MS) return null;
        if (perfilMirado.size >= 5000) perfilMirado.delete(perfilMirado.keys().next().value);
        perfilMirado.add(clave);

        const ev = await businessEvidence(sock, tel, { propia: true }).catch(() => ({ estado: 'desconocido' }));
        if (ev.estado === 'desconocido') {
          // Si no se supo, se deja que otro mensaje lo reintente más adelante.
          // SALVO SI EL CUPO ESTÁ GASTADO (9 nov): reintentarlo con cada
          // mensaje fueron 8.790 intentos frenados en un día. Se queda como
          // mirado y lo recoge la repesca cuando haya cupo.
          if (!ev.tope) perfilMirado.delete(clave);
          // Y si no vuelve a escribir, la repesca (8 nov): era el «a veces ni
          // las detecta después». Ver pendienteEmpresa.
          if (!f?.empresa) pendienteEmpresa(sock, jid, sender, tel);
          return porFicha();
        }
        if (ev.estado !== 'biz') {
          // Lo dice ahora su perfil: una ficha de antes, si la hubiera, se va.
          for (const forma of new Set([sender, tel])) await recordFacts(forma, { empresa: false }).catch(() => {});
          return;
        }
        for (const forma of new Set([sender, tel])) await recordFacts(forma, { empresa: ev.fields }).catch(() => {});
        // Si la consulta en lote la había dado por «sin nombre de empresa»,
        // se cuenta: es lo que dice si ese atajo se puede creer.
        require('../utils/empresaLote').anotarComprobacion(tel, true);
        return expulsarBusinessDetectado(sock, jid, sender, msg, ev.fields.join(', '));
      }).catch(() => {});
    }
    checkCasinoMilestone(sock, jid, sender).catch((e) => logger.unaVez('hito del dia', e));
    // Historial de huellas AUTOMÁTICO: indexa la foto de quien escribe (con
    // guarda TTL, así baja cada foto como mucho una vez cada pocos días). Es el
    // motor que hace que !fk detecte multicuentas sin registrar nada a mano.
    maybeIndex(sock, msg.key.participant || sender, jid);
  }

  // Sync in-memory check — no async overhead.
  // Exact-command match so things like "!once" don't bypass disabled state.
  if (!isBotEnabled(jid)) {
    const firstWord = normalizarComando(config.sinPrefijo(text).trim().split(/\s+/, 1)[0]);
    if (firstWord !== 'on') {
      await quitarOcultoSinHacer(sock, msg, jid, text, (grupo) => `En ${grupo} estoy apagado y no he hecho nada. Enciéndeme con *!on* y repítelo.`);
      return;
    }
  }

  // Anti-link: YouTube e Instagram se llevan un aviso de "mándalo una vez";
  // cualquier otro enlace se borra y su autor se va. Admins y owner exentos.
  //
  // Anti-estados: publicar un estado en el grupo se usa casi siempre para colar
  // enlaces de otros grupos. SE ECHA CON ENLACE O SIN ÉL —el aviso que sale al
  // grupo lo dice con esas palabras— y va antes que el antilink normal, sin
  // depender de su interruptor, porque el caso es spam inequívoco.
  //
  // Este comentario decía lo contrario ("sin enlaces no se toca nada") desde
  // que la política se endureció. Quien viniera a tocar el guardia leería la
  // versión vieja y "arreglaría" lo que ya es deliberado.
  //
  // Mismas garantías que el resto de la moderación: nunca toca a admins, al
  // owner tier ni al bot, y necesita ser admin para actuar.
  // Orden de las guardas automaticas, de la mas dura a la mas blanda:
  //   1. historia publicada al grupo -> borrar + ban + expulsar
  //   2. enlace prohibido            -> borrar + expulsar
  //   3. medio sin ver-una-vez       -> borrar (+ ban si es rafaga)
  //
  // El anti-link va por delante del de medios porque si no un enlace de
  // invitacion puesto de pie de foto solo costaba el borrado, mientras que el
  // mismo enlace en texto suelto costaba el grupo. Era la via de escape
  // evidente para cualquiera que quisiera colar el suyo.
  if (jid.endsWith('@g.us')) {
    // Reacción / SKDM / voto: la actividad ya se anotó arriba. No hay nada
    // que moderar y el árbol de antilink/medios era trabajo muerto.
    if (esSobreSinContenido(msg.message) && config.prefijoDe(text) === null) return;
    anotarTipoDesconocido(msg.message, jid, sender);
    const deteccion = estadoCrudo;
    if (deteccion) {
      // Una historia se castiga UNA vez, la vea quien la vea primero: esta
      // guarda o la de la cabecera (castigarHistoriaCruda).
      if (historiaYaAtendida(msg.key.id)) return;
      await castigarHistoria(sock, jid, msg, sender, senderPn, deteccion);
      return; // un estado no sigue procesándose en ningún caso
    }
  }

  // OJO: la condición ya no exige `text`. Una invitación nativa de grupo
  // (groupInviteMessage) no tiene NI UNA letra de texto, así que con el
  // `text &&` de antes el guardia ni se ejecutaba y el enlace entraba limpio.
  if (jid.endsWith('@g.us') && isAntiLinkEnabled(jid) && !esPeticionDeRedes(text)) {
    const verdict = clasificarMensaje(msg.message, sender);
    if (verdict !== 'none') {
      const meta = await getGroupMeta(sock, jid);
      // If meta is unavailable (timeout/network error), treat sender as non-admin
      // so moderation doesn't silently no-op when connectivity is degraded.
      const senderIsAdmin = meta ? isGroupAdmin(sender, msg.key.fromMe, meta) : false;
      // CON PERMISO Y EN UN COMANDO, EL COMANDO SE HACE (24 dic). Más abajo, a
      // quien puede publicar enlaces se le deja en paz con un `return`, y eso
      // también se saltaba el comando: escribía uno con un enlace y no le
      // contestaba nadie.
      const comandoConPermiso = async () => verdict !== 'invite' && config.prefijoDe(text) !== null
        && (await isAllowed(jid, allForms(sender, meta)) || await tienePase(jid, claveDePersona(sender, meta)));
      if (!senderIsAdmin && !esOwnerDelMensaje(msg, sender, senderPn, meta) && !(await comandoConPermiso())) {
        // El permiso se mira ANTES de expulsar, salvo para las invitaciones.
        // Ese era el agujero: *!allow* se consultaba solo en la rama de
        // YouTube/Instagram, asi que para todo lo demas no existia.
        if (verdict === 'blocked') {
          if (await isAllowed(jid, allForms(sender, meta))) return;
          if (await tienePase(jid, claveDePersona(sender, meta))) return;
        }
        if (verdict === 'invite' || verdict === 'blocked') {
          // Without bot-admin (or without meta to verify it) the bot can neither
          // delete the message nor kick — warn once per group instead.
          if (!meta || !isBotAdmin(sock, meta)) {
            const lastW = antilinkNoAdminWarn.get(jid);
            if (!lastW || Date.now() - lastW > ANTILINK_REMINDER_TTL) {
              if (antilinkNoAdminWarn.size >= MAX_AVISOS_GRUPO) antilinkNoAdminWarn.delete(antilinkNoAdminWarn.keys().next().value);
              antilinkNoAdminWarn.set(jid, Date.now());
              anotarTropiezo(meta
                ? `Enlace no permitido en ${jid} y NO soy admin: no puedo borrarlo ni expulsar. Dame admin.`
                : `Enlace no permitido en ${jid} pero no pude leer la metadata del grupo para comprobar permisos.`);
            }
            return;
          }
          borrarMensaje(sock, jid, msg, sender, 'un enlace no permitido');
          // El aviso primero y después fuera, como en !kick (dueño, 13 dic).
          const echarE = () => expulsar(sock, jid, sender, meta);
          const fuera = puedeAnunciar(jid, sender)
            ? await avisarYEchar(sock, jid, sender, {
              text: `@${sender.split('@')[0]} expulsado por enviar enlaces no permitidos.${pullaExpulsion('ENLACE', jid)}`,
              mentions: [sender],
            }, echarE, { meta })
            : await echarCallado(sock, jid, sender, echarE, { meta });
          if (!fuera) anotarTropiezo(`Enlace no permitido en ${jid} de +${sender.split('@')[0]}: borrado pero NO expulsado. Hazlo a mano.`);
          return;
        }
        // YouTube / Instagram. Quien tenga el permiso de *!allow* publica y ya.
        // Al resto se le borra el enlace y se le avisa; al TERCER aviso se le
        // banea, porque a la tercera ya no es un despiste, es spam.
        if (await isAllowed(jid, allForms(sender, meta))) return;

        // El PASE hace lo mismo que el !allow de un admin, pero se compra y
        // caduca solo a las 24 h. Es la via de pagar por publicar tus redes sin
        // tener que pedirle permiso a nadie; el admin sigue pudiendo darlo
        // gratis a quien quiera, y el pase no se lo quita.
        if (await tienePase(jid, claveDePersona(sender, meta))) return;

        // Sin bot admin no se puede borrar: se avisa una vez por grupo y ya. No
        // se cuenta el aviso, que sería castigar a alguien por algo que el bot
        // ni siquiera ha podido impedir.
        if (!meta || !isBotAdmin(sock, meta)) {
          const lastW = antilinkNoAdminWarn.get(jid);
          if (!lastW || Date.now() - lastW > ANTILINK_REMINDER_TTL) {
            if (antilinkNoAdminWarn.size >= MAX_AVISOS_GRUPO) antilinkNoAdminWarn.delete(antilinkNoAdminWarn.keys().next().value);
            antilinkNoAdminWarn.set(jid, Date.now());
            anotarTropiezo(`Enlace en ${jid} y NO soy admin: no puedo borrarlo. Dame admin.`);
          }
          return;
        }
        borrarMensaje(sock, jid, msg, sender, 'un enlace de red social');

        const { avisos, restantes, ban } = await noteWarning(jid, claveDePersona(sender, meta));
        const num = sender.split('@')[0];

        if (ban) {
          // EL INDULTO PARA EL BAN AUTOMATICO, y se gasta al hacerlo. El enlace
          // ya se ha borrado y el aviso ya esta contado: lo unico que compra es
          // no acabar en la lista negra por este. Al siguiente, sin indulto, si.
          if (await gastarIndulto(jid, claveDePersona(sender, meta))) {
            await resetWarnings(jid, claveDePersona(sender, meta)).catch((e) => logger.unaVez('reiniciar avisos', e));
            sock.sendMessage(jid, {
              text: `@${num} se libra por el *indulto*, que se acaba de gastar. ` +
                    `El enlace se borra igual y el siguiente ya no lo para nadie.`,
              mentions: [sender],
            }).catch(() => {});
            return;
          }

          // Los avisos se ponen a cero al banear, igual que hace el contador de
          // rafagas de medios: si vuelve al grupo, empieza otra vez con sus dos
          // avisos y no con un ban inmediato del que nadie le habria advertido.
          await resetWarnings(jid, claveDePersona(sender, meta)).catch((e) => logger.unaVez('reiniciar avisos', e));
          await banAccount(allForms(sender, meta), `spam de enlaces sin permiso en ${jid}`, 'auto')
            .catch((e) => logger.unaVez('vetar por enlaces', e));
          const echarL = () => expulsar(sock, jid, sender, meta);
          if (puedeAnunciar(jid, sender)) {
            await avisarYEchar(sock, jid, sender, {
              text: `@${num} baneado. ${MAX_AVISOS} enlaces sin el *!allow* de un admin. Te avisamos ${MAX_AVISOS - 1} veces y pasaste de todo, así que fuera.${pullaExpulsion('ENLACE', jid)}`,
              mentions: [sender],
            }, echarL, { meta });
          } else await echarCallado(sock, jid, sender, echarL, { meta });
          return;
        }

        // El aviso va limitado a uno por persona cada 5 min: el enlace se borra
        // siempre, pero no se inunda el chat repitiéndoselo. El contador de
        // avisos sí sube siempre, que si no bastaría con spamear rápido.
        //
        // EXCEPCIÓN: el último aviso sale siempre, esté o no dentro del límite.
        // Si se lo tragara el silenciador, el siguiente enlace le costaría el
        // grupo sin que nadie le hubiera dicho que iba por ahí.
        // Mismo freno que el resto de anuncios, con UNA excepcion: el ultimo
        // aviso sale siempre. Si el silenciador se lo tragara, el siguiente
        // enlace le costaria el grupo sin que nadie se lo hubiera advertido.
        //
        // Sin esto salian cinco mensajes por diez enlaces: al banear se ponen
        // los avisos a cero, asi que el ciclo de tres empezaba otra vez y el
        // limitador propio de esta rama no lo veia.
        const rKey = `${jid}|${canonicalJid(sender)}`;
        const lastR = antilinkReminders.get(rKey);
        if ((restantes === 1 && puedeAnunciar(jid, sender, 60_000))
            || ((!lastR || Date.now() - lastR > ANTILINK_REMINDER_TTL) && puedeAnunciar(jid, sender))) {
          if (antilinkReminders.size >= 2000) antilinkReminders.delete(antilinkReminders.keys().next().value);
          antilinkReminders.set(rKey, Date.now());
          // El limite sale de linkPerms, no escrito a mano: si algun dia se
          // cambia MAX_AVISOS, el texto no puede seguir prometiendo otra cosa.
          const cola = restantes === 1
            ? ` Aviso ${avisos} de ${MAX_AVISOS}: al siguiente te vas del grupo.`
            : ` Aviso ${avisos} de ${MAX_AVISOS}.`;
          sock.sendMessage(jid, {
            text: `@${num} ${pickFresh(PERMISO_ENLACE, `${jid}|permiso`)}${cola}`,
            mentions: [sender],
          }).catch(() => {});
        }
        return;
      }
    }
  }

  // ─── SPAM DE TEXTO: EL MISMO MENSAJE, UNA Y OTRA VEZ ─────────────────────
  //
  // Lo pidio el dueño (17 oct): 5 mensajes iguales del mismo numero en menos
  // de 10 segundos (eran mas de 10 y no saltaba nunca). La primera vez se
  // cierra el grupo con un *Aviso 1 de 2*; la segunda, ban. Las cuentas, en
  // utils/spamTexto.js.
  //
  // Y SI HAY RAFAGA Y NO SE HACE NADA, SE DICE EN EL LOG. «No salta» se lee
  // igual desde el grupo si el bot no la ha visto que si la ha visto y no ha
  // podido actuar (sin admin, sin metadata), y los arreglos son opuestos.
  //
  // Y LOS ADMINS NO SE LIBRAN (18 oct), al reves que en el resto de la
  // moderacion automatica: pasan por el mismo aviso y a la segunda pierden el
  // admin en vez de llevarse el ban. Solo se libra el tier dueño.
  //
  // Va detras del antilink: un enlace repetido ya lo borra y lo castiga el
  // suyo, y aqui solo llega el texto que se queda en el grupo. Los stickers, las
  // fotos y los videos tienen su propia regla mas abajo. Y la metadata se pide
  // solo cuando hay rafaga, igual que con los stickers: contar es gratis.
  if (jid.endsWith('@g.us') && !msg.key.fromMe && sender
      && (typeof msg.message?.conversation === 'string' || msg.message?.extendedTextMessage)) {
    const rafaga = spamTexto.anotar(jid, sender, textoCrudo, msg.messageTimestamp);
    if (rafaga) {
      const meta = await getGroupMeta(sock, jid);
      const numR = sender.split('@')[0];
      if (!meta) {
        anotarTropiezo(`Spam de mensajes en ${jid} de +${numR}: sin metadata del grupo, no hago nada.`);
      } else if (esOwnerDelMensaje(msg, sender, senderPn, meta)) {
        logger.info(`spam de mensajes en ${jid} del tier dueño: no se toca`);
      } else if (await spamTexto.esInmuneAhora(sock, [sender, senderPn, msg.key.participantAlt, ...allForms(sender, meta)])) {
        // SPAM_INMUNES y *!inmune* (dueño, 15 y 16 nov): sin aviso, sin cerrar y sin ban.
        // Y aunque llegue solo con su @lid (25 nov): ver esInmuneAhora.
        logger.info(`spam de mensajes en ${jid} de +${numR}: es inmune al spam, no se toca`);
      } else if (!isBotAdmin(sock, meta)) {
        anotarTropiezo(`Spam de mensajes en ${jid} de +${numR} y NO soy admin: no puedo cerrar el grupo ni echar a nadie. Dame admin.`);
      } else {
        spamTexto.apuntarCastigo(jid, meta.subject, [sender, senderPn, msg.key.participantAlt, ...allForms(sender, meta)], 'mensajes');
        const esAdmin = isAdmin(meta.participants, sender)
          || Boolean(senderPn && isAdmin(meta.participants, senderPn));
        await castigarSpamTexto(sock, jid, sender, meta, rafaga, esAdmin);
        return;
      }
    }
  }

  // El guardia de estados va ANTES que el de medios: una historia puede venir
  // como foto o como vídeo, y si la mirara primero el de medios se quedaría en
  // "borrado y aviso" cuando lo que toca es borrar, banear y expulsar.
  // Medios sin "ver una vez".
  //
  // Fotos y vídeos van SIEMPRE en ver una vez. El que llegue normal se borra al
  // momento, sea del tipo que sea. Además, la ráfaga se castiga con ban: tres
  // vídeos en 1 minuto o cinco fotos en 30 segundos del mismo número.
  //
  // LOS GIF TAMBIÉN SE BORRAN, y antes no.
  //
  // Estaban exentos con este argumento: WhatsApp los manda como vídeo pero no
  // se pueden enviar en modo efímero, así que exigir "ver una vez" no tenía
  // sentido. El argumento es cierto y la conclusión era la equivocada.
  //
  // Lo que persigue esta regla no es que la gente pulse un botón: es que en el
  // grupo no se queden fotos ni vídeos de nadie de forma permanente. Un GIF de
  // uno mismo es eso exactamente — y al no poder ser efímero, la única manera
  // de cumplir la norma es borrarlo. La excepción dejaba justo el hueco por el
  // que se colaba lo que la regla existe para evitar.
  //
  // Y POR ESO EL AVISO CAMBIA SEGÚN EL TIPO. Decirle a alguien que su GIF iba
  // "sin ver una vez" sería pedirle algo que WhatsApp no le deja hacer. Al GIF
  // se le dice lo que es: aquí no se queda.
  // Spam de stickers: 5 en 5 segundos.
  //
  // Va a DOS tiempos, distinto de fotos y vídeos. Una foto sin "ver una vez"
  // infringe una norma por sí sola y la ráfaga va directa al ban; un sticker no
  // infringe nada — spamearlos es molesto, no grave. Así que la primera ráfaga
  // se borra entera y se avisa, y solo si el aviso no sirve se banea.
  if (jid.endsWith('@g.us') && msg.message?.stickerMessage) {
    // La metadata solo hace falta si hay ráfaga: un sticker suelto no se
    // borra, y pedir groupMetadata en cada uno (en un grupo que manda muchos)
    // era un viaje a WhatsApp por nada. Se cuenta primero; si no es spam, se
    // sigue. Si lo es, entonces sí se mira si es admin/owner y se actúa.
    const { spam, ids } = noteOffence(jid, sender, 'sticker', idABorrar(msg));
    if (spam) {
      const meta = await getGroupMeta(sock, jid);
      // Los de *!inmune* / SPAM_INMUNES tampoco reciben el castigo de los
      // stickers (dueño, 16 nov: «eximidos del ban y de las alertas»).
      const protegido = !meta ||
        isGroupAdmin(sender, msg.key.fromMe, meta) ||
        esOwnerDelMensaje(msg, sender, senderPn, meta) ||
        await spamTexto.esInmuneAhora(sock, [sender, senderPn, msg.key.participantAlt, ...allForms(sender, meta)]);

      if (!protegido && isBotAdmin(sock, meta)) {
        spamTexto.apuntarCastigo(jid, meta.subject, [sender, senderPn, msg.key.participantAlt, ...allForms(sender, meta)], 'stickers');
        // Se borra la ráfaga entera, no solo el último: los stickers no se
        // borran de uno en uno al llegar (a diferencia de las fotos), así que
        // aquí están todos los ids acumulados de la ventana.
        for (const id of ids) {
          sock.sendMessage(jid, {
            delete: { remoteJid: jid, fromMe: false, id, participant: sender },
          }).catch(() => {});
        }
        forget(jid, sender);
        const num = sender.split('@')[0];

        if (yaAvisado(jid, sender)) {
          olvidarAviso(jid, sender);
          await banAccount(allForms(sender, meta), `spam de stickers en ${jid}`, 'auto')
            .catch((e) => logger.unaVez('vetar por stickers', e));
          await avisarYEchar(sock, jid, sender, {
            text: `@${num} baneado por seguir spameando stickers después del aviso.${pullaExpulsion('STICKER', jid)}`,
            mentions: [sender],
          }, () => expulsar(sock, jid, sender, meta), { meta });
        } else {
          marcarAvisado(jid, sender);
          sock.sendMessage(jid, {
            text: `@${num} baja el ritmo con los stickers. Ráfaga borrada. A la siguiente te vas del grupo.`,
            mentions: [sender],
          }).catch(() => {});
        }
        return; // no sigue procesándose
      }
    }
  }

  const video = msg.message?.videoMessage;
  const foto  = msg.message?.imageMessage;
  const medio = video ? (video.gifPlayback ? 'gif' : 'video') : (foto ? 'image' : null);
  // Cómo se llama cada uno cuando hay que nombrarlo, y por qué cae. El GIF no
  // puede ir en "ver una vez", así que su motivo es otro y se dice otro.
  const NOMBRE_MEDIO = { video: 'vídeos', image: 'fotos', gif: 'GIF' };
  const MOTIVO_MEDIO = { video: ' sin *ver una vez*', image: ' sin *ver una vez*', gif: '' };

  if (jid.endsWith('@g.us') && medio && !eraViewOnce && !esComandoDeMedia(text)) {
    const meta = await getGroupMeta(sock, jid);
    // Ni borrado, ni aviso, ni ban para los de *!inmune* / SPAM_INMUNES (dueño,
    // 16 nov: «eximidos del ban y de las alertas cuando banean mensajes»).
    const protegido = !meta ||
      isGroupAdmin(sender, msg.key.fromMe, meta) ||
      esOwnerDelMensaje(msg, sender, senderPn, meta) ||
      await spamTexto.esInmuneAhora(sock, [sender, senderPn, msg.key.participantAlt, ...allForms(sender, meta)]);

    if (!protegido && isBotAdmin(sock, meta)) {
      const borrar = (id) => sock.sendMessage(jid, {
        delete: { remoteJid: jid, fromMe: false, id, participant: sender },
      }).catch(() => {});

      // Se borra siempre, foto o vídeo. Antes la foto suelta se dejaba pasar y
      // solo caía la ráfaga entera al llegar al quinto.
      borrar(idABorrar(msg));

      const { spam, ids } = noteOffence(jid, sender, medio, idABorrar(msg));

      if (spam) {
        // Ya se han borrado una a una al llegar, así que aquí no hay que
        // repetirlo: borrar de nuevo la ráfaga entera solo gastaba peticiones.
        forget(jid, sender);
        await banAccount(allForms(sender, meta), `spam de ${medio}s sin ver una vez en ${jid}`, 'auto')
          .catch(() => {});
        await avisarYEchar(sock, jid, sender, {
          text: `@${sender.split('@')[0]} baneado por spam de ${NOMBRE_MEDIO[medio]}${MOTIVO_MEDIO[medio]}.${pullaExpulsion('MEDIO', jid)}`,
          mentions: [sender],
        }, () => expulsar(sock, jid, sender, meta), { meta });
        return;
      }

      // Aviso limitado a uno por persona cada 5 min: se borra todo igualmente,
      // pero no se inunda el chat de avisos.
      const wKey = `${jid}|${canonicalJid(sender)}|vo`;
      const last = videoOnceWarn.get(wKey);
      if (!last || Date.now() - last > ANTILINK_REMINDER_TTL) {
        if (videoOnceWarn.size >= 2000) videoOnceWarn.delete(videoOnceWarn.keys().next().value);
        videoOnceWarn.set(wKey, Date.now());
        sock.sendMessage(jid, {
          text: medio === 'gif'
            ? `@${sender.split('@')[0]} aquí los GIF no se quedan. Borrado.`
            : `@${sender.split('@')[0]} las fotos y los videos se envían siempre en *ver una vez*. ${pickFresh(VER_UNA_VEZ, `${jid}|vo`)}`,
          mentions: [sender],
        }).catch(() => {});
      }
      return; // no sigue procesandose
    }
  }

  // Aqui acaba la moderacion y empiezan los comandos. Un mensaje diferido no
  // pasa de esta linea: ya se le han aplicado los guardias, que es para lo
  // unico que se reprocesa. Un comando oculto se quita de la vista y ya.
  if (diferido) {
    await quitarOcultoSinHacer(sock, msg, jid, text, (grupo) => `Lo que has escrito en ${grupo} me ha llegado tarde, mientras me reconectaba, y no lo he hecho. Repítelo.`);
    return;
  }

  // LA ECONOMÍA DEL OTRO BOT (dueño, 9 dic: «haz como hacía Rockstar Games:
  // tirarle mierda a otras marcas»). `#bal` y `#d all` son de otro bot del
  // grupo: se contesta con una pulla y con cómo se hace aquí (rival.js). Pasa
  // por las mismas puertas que un comando: con el bot apagado ya no se llega
  // aquí, y el silenciado, el modo solo admins y el aura en pausa lo callan.
  if (jid.endsWith('@g.us') && rival.esComandoRival(text)) {
    const metaRival = peekGroupMeta(jid);
    const esDueño = isOwner(sender, msg.key.fromMe, metaRival);
    const callado = (isMuted(jid, sender) && !esDueño)
      || (isSoloAdminsEnabled(jid) && !isGroupAdmin(sender, msg.key.fromMe, metaRival))
      || auraApagada(jid);
    if (!callado) {
      await rival.contestar(sock, msg, text, { jid, sender, esDueño })
        .catch((e) => logger.unaVez('contestar al otro bot', e));
    }
    return;
  }

  // EL PREFIJO QUE SE USO, no el canonico. A partir de aqui todo lo que le
  // conteste a esta persona lleva el suyo: quien escribe */aura* y lee "era
  // *!aurra*" piensa que el bot no entiende la barra, y deja de usarla.
  const prefUsado = config.prefijoDe(text);
  if (prefUsado === null) {
    await quitarOcultoSinHacer(sock, msg, jid, text, CON_ADORNOS);
    return;
  }

  const args = text.slice(prefUsado.length).trim().split(/\s+/);
  const command = normalizarComando(args.shift());
  if (!command) return;

  // LA SEGUNDA CERRADURA DEL MUTEO, y sigue haciendo falta.
  //
  // La primera esta arriba del todo y borra el mensaje entero; cuando borra, no
  // se llega hasta aqui. Pero cuando NO puede borrar —el bot no es admin en ese
  // grupo, o WhatsApp rechaza la revocacion— el mensaje sigue su camino, y
  // entonces esto es lo unico que impide que un silenciado siga usando el bot.
  //
  // O sea que no es codigo muerto: es el caso degradado, que es justo el que se
  // olvida. El tier dueño nunca cae en ninguna de las dos, para que un muteo
  // viejo o puesto con mala idea no deje al dueño fuera de su propio bot.
  //
  // peekGroupMeta y no null: es la unica comprobacion de owner del fichero que
  // renunciaba a la metadata, justo en la exencion que promete que a él no le
  // silencia nadie. Con la metadata resuelve todas sus formas de JID.
  if (isMuted(jid, sender) && !isOwner(sender, msg.key.fromMe, peekGroupMeta(jid))) return;

  // Visto solo aqui, y sin await: si corriera en cada mensaje del grupo
  // WhatsApp ve un lector automatico. En un comando, marcar leido en paralelo
  // con la respuesta no le pone un round-trip delante.
  // EL VISTO VA AL FINAL, EN EL `finally`. Aqui estaba, setenta lineas por
  // delante del reparto, y eso mete un viaje a WhatsApp DELANTE de cada
  // respuesta: el socket es uno y las tramas salen en el orden en que se
  // encolan, asi que el "visto" adelantaba a la contestacion en todos los
  // comandos.
  //
  // Es exactamente lo que bot.js dice que no hay que hacer, en un comentario
  // escrito para este mismo motivo. La optimizacion existia y se deshizo al
  // mover la llamada aqui dentro.

  logger.cmd(sender.split('@')[0], `${prefUsado}${command} ${args.join(' ')}`);
  // Cuanto tarda el comando en QUEDAR CONTESTADO, medido de verdad.
  //
  // "El bot va lento" no se puede arreglar a ojo: el coste local de un comando
  // es de 2-3 ms y el resto es el viaje a WhatsApp, que desde aqui no se ve.
  // Con esto, un `pm2 logs bot | grep LENTO` dice cual es y cuanto tarda.
  //
  // Solo se registra lo que pasa del umbral: un log por comando seria justo el
  // ruido que hace que nadie lea los logs.
  const t0Cmd = Date.now();
  incrementStat('commandsExecuted');

  // Only fetch group metadata for commands that actually need it
  let groupMeta = null;
  if (jid.endsWith('@g.us') && NEEDS_META.has(command)) {
    groupMeta = await getGroupMeta(sock, jid);
    // Con metadata SÍ podemos resolver el LID del remitente de forma fiable.
    // Si es el owner principal, isMainOwner lo aprende y lo guarda, así el
    // contador (que corre sin metadata) lo excluye para siempre. Basta con que
    // el owner use un comando una vez (p ej. !whoami) para quedar registrado.
    if (groupMeta) isMainOwner(sender, msg.key.fromMe, groupMeta);
  }

  // Modo solo admins: el bot ignora por completo a quien no sea admin u owner.
  //
  // Se resuelve la metadata aunque el comando no la pidiera: sin ella
  // isGroupAdmin no puede reconocer a un admin que llega por @lid, y el modo
  // acabaría bloqueando justo a quien debe dejar pasar. La metadata que se
  // traiga aquí se reutiliza abajo, así que no cuesta una segunda petición.
  //
  // Silencio deliberado: no se contesta "no puedes". Responder a cada intento
  // convertiría el modo en su propia fuente de spam.
  if (jid.endsWith('@g.us') && isSoloAdminsEnabled(jid)) {
    if (!groupMeta) groupMeta = await getGroupMeta(sock, jid);
    if (!isGroupAdmin(sender, msg.key.fromMe, groupMeta)) {
      // El antilink dejó pasar su enlace porque era para un comando (*!tt*,
      // *!play*), y el comando no se va a hacer: el enlace tampoco se queda.
      if (isAntiLinkEnabled(jid) && esPeticionDeRedes(text) && isBotAdmin(sock, groupMeta)) {
        borrarMensaje(sock, jid, msg, sender, 'un enlace para un comando en modo solo admins');
      }
      return;
    }
  }

  // ─── UN COMANDO OCULTO NO EXISTE PARA QUIEN NO PUEDE USARLO (27 dic) ─────
  //
  // El dueño: «verifica a fondo que todo mi anonimato, rangos y comandos ocultos
  // funcionen como deben. No dejes huecos si los hay». Cada uno callaba por
  // dentro, y lo de aqui abajo hablaba antes: *!purge*, *!p* y *!limpiar* ponian
  // «escribiendo…» los escribiera quien los escribiera, y una palabra inventada
  // no lo hace. Con probar unas cuantas se sabia cuales existen.
  //
  // Asi que a quien no puede se le da LO MISMO QUE CON UNA PALABRA INVENTADA, ni
  // mas ni menos, y va delante de todo lo que se nota desde fuera: la presencia,
  // el cobro, el aviso de espera y el error. Una por una se vuelve a escapar la
  // siguiente. Quien puede cada uno lo dice su fila (`oculto` en comandos.js).
  const oculto = OCULTO.get(command) || null;
  if (oculto && !puedeOculto(oculto, msg, groupMeta)) {
    await corregirEscrito(sock, jid, msg, sender, prefUsado, command);
    return;
  }
  // Y a quien si puede, donde lo lee alguien mas tampoco se le enseña el
  // «escribiendo…»: la orden se borra y la respuesta va a su privado, asi que el
  // grupo veria al bot ponerse a escribir y no decir nada.
  const calladoAqui = Boolean(oculto) && loLeeOtro(sock, msg);
  const lento = LENTOS.has(command) && !calladoAqui;

  // Si escribe el tier dueño, nada de lo que conteste el bot desde aqui lleva
  // apelativo: comando mal escrito, cooldowns, cobros. Lo de dentro de cada
  // comando lo cubre tambien el reparto, que mira ademas a quien se apunta.
  // Si lo escrito es de la familia del aura, y de que tipo (`deAura` en
  // comandos.js). Lo miran la medida y el silencio de la pausa, aqui debajo.
  let deAura = LISTAS.DE_AURA.get(command) || null;
  if (typeof deAura === 'function') deAura = deAura({ command, args, apuntado: getTarget(msg) });
  const sockEntero = sock;
  if (isOwner(sender, msg.key.fromMe, groupMeta)) sock = sinApelativo(sock, { dicho: text });
  // CUANTAS VECES SE PIDE CADA COSA DEL AURA, antes y durante la pausa (dueño,
  // 22 dic). Solo el numero: ni quien ni donde (utils/consumo.js). Va antes de
  // la puerta de abajo para contar tambien a quien se encuentra el juego
  // parado. El tier dueño no cuenta: el suyo no dice si el grupo lo usa.
  else {
    consumo.comando({ tipo: deAura, dePago: Boolean(COBRO_CENTRAL[command]) || COBRAN_SOLOS.has(command) });
  }

  // CON LA PAUSA DE TODOS LOS GRUPOS, EL AURA NO DICE NADA EN NINGUNO (dueño, 23
  // dic: «el aura debería estar callada por completo, no enviar un aviso, se
  // supone que no debe hacer más spam ni parecer automatización»). Ni el juego
  // ni las consultas ni las ordenes, lo escriba quien lo escriba, y sin el
  // «escribiendo…». La pausa se pone y se quita con *!pausaaura*, que no es de
  // esta familia; y por privado al dueño se le sigue contestando.
  //
  // MENOS LA ORDEN DE UN COMANDO OCULTO, QUE SE BORRA (27 dic). *!premiaryo* y
  // *!despremiar* se quedaban escritos en el grupo mientras durara la pausa, y a
  // quien los escribía no le llegaba nada. En el grupo sigue sin salir una palabra.
  if (deAura && jid.endsWith('@g.us') && pausaDeAura()) {
    if (oculto) {
      const porAqui = isMainOwner(sender, msg.key.fromMe, groupMeta) ? ' Repítelo por aquí y te lo hago.' : '';
      await respuestaOculta(sock, msg, groupMeta)(`El aura está en pausa en todos los grupos y no he hecho nada.${porAqui}`);
    }
    return;
  }

  // Dinamica de aura en pausa (*!aura off*): los comandos que MUEVEN aura no se
  // ejecutan. La comprobacion vive aqui, en un solo sitio y sobre una lista, en
  // vez de repetida dentro de cada comando: asi un comando nuevo de la familia
  // no puede quedarse sin interruptor por olvido.
  //
  // Y VA ANTES DEL COBRO, NO DESPUES. Estaba detras, y ese orden es el mismo
  // fallo que ya costo dos veces en este fichero: a un miembro se le cobraban
  // 25 y despues *!count* le contestaba "solo los admins", y a otro se le
  // cobraba *!vs* para salir por una puerta silenciosa. En los dos casos el
  // dinero se iba y el comando no se ejecutaba, porque el catch de abajo solo
  // devuelve el aura si salta una EXCEPCION, y un return no lo es.
  //
  // Hoy ningun comando esta a la vez en COBRO_CENTRAL y en CMDS_AURA, asi que
  // no se notaba. Pero la estructura era la que falla, y el dia que alguien
  // meta uno en las dos tablas se cobraria por un comando congelado. Comprobar
  // antes no cuesta nada: es una consulta en memoria.
  //
  // !aura no esta en la lista porque es mixto — su tirada si se para, pero
  // consultar un saldo o el ranking no, y eso se decide dentro del comando.
  //
  // Y NO SE MIRA SI ES UN GRUPO: el *!aura off* solo existe por grupo, asi que
  // en un privado sale que no; pero la pausa de todos (utils/pausaAura.js) vale
  // tambien para el privado del dueño, donde *!dar* y *!premiar* mueven la misma
  // aura. Ahi si se contesta que esta en pausa; en un grupo ya se ha salido
  // arriba sin decir nada.
  if (CMDS_AURA.has(command) && auraApagada(jid)) {
    await avisarApagada(sock, jid, msg);
    return;
  }

  // EL BOT NO SE INSULTA NI SE ROBA A SI MISMO.
  //
  // Paso en el grupo: alguien respondio con *!puta* a un mensaje del bot, y
  // como el objetivo de un comando es la mencion o, si no la hay, el autor del
  // mensaje citado, el bot se lo aplico a si mismo: «@elbot es 85 %
  // puta» y un parrafo insultandose. Lo mismo con *!robar* respondiendo a su
  // aviso de un robo.
  //
  // Casi siempre es que la persona queria a otra y ha respondido al mensaje
  // equivocado. Asi que no se ejecuta, no se cobra, y se le ataca la
  // inteligencia a quien lo escribio, que es lo que pidio el dueño. Va antes
  // del «escribiendo…» y del cobro por eso mismo: aqui no se trabaja nada.
  if (apuntaAlBot(sock, msg, command)) {
    // Y la frase dice cuál de los dos despistes ha sido: mencionar al bot o
    // responder a su mensaje (lo pidió el dueño, 20 oct: que se entienda).
    const frase = mencionaAlBot(sock, msg)
      ? pickBaraja(AL_BOT_MENCION, `${jid}|albot-mencion`)
      : pickBaraja(AL_BOT, `${jid}|albot`);
    await sock.sendMessage(jid, {
      text: `@${String(sender).split('@')[0]} ${frase}`,
      mentions: [sender],
    }, { quoted: msg }).catch(() => {});
    return;
  }

  // "ESCRIBIENDO…" EN LO QUE TARDA, Y VA AQUI Y NO EN CADA COMANDO.
  //
  // Un !fk se va treinta segundos a tres buscadores, un !tovid pasa por ffmpeg
  // con tope de 45 s y un !play puede tardar minuto y medio. Durante todo ese
  // rato el bot no daba ninguna señal, y un bot callado no se distingue de un
  // bot caido: la gente repite el comando, y repetirlo cuesta aura otra vez.
  //
  // Es lo unico que WhatsApp ofrece para decir "te he oido" sin gastar un
  // mensaje. Se manda una vez, no se espera (`catch` mudo) y no bloquea nada:
  // si falla, el comando sigue igual.
  //
  // VA ATADO AL MISMO INTERRUPTOR QUE EL VISTO. Escribir "escribiendo…" es
  // anunciar presencia, y con *!visto off* el bot esta deliberadamente
  // invisible: sin esta condicion, el comando que apaga el rastro lo volveria a
  // encender cada vez que alguien pide una foto.
  if (lento && vistoActivo(config.autoRead)) {
    sock.sendPresenceUpdate('composing', jid).catch(() => {});
  }

  // Cobro central. Va antes del reparto para que un comando sin saldo no llegue
  // ni a ejecutarse. El owner tier no paga (lo resuelve cobrarAura).
  const conceptoCobro = COBRO_CENTRAL[command];
  // Lo cobrado se guarda para poder DEVOLVERLO si el comando revienta. Ver el
  // catch del final.
  let cobradoAqui = 0;
  let pagoAqui = null;   // el cobro entero: para devolver cada parte a su sitio (suelto, banco, impuesto)

  // EL AURA SE JUEGA EN LOS GRUPOS, ASI QUE EN PRIVADO NO SE COBRA — y la
  // condicion de abajo lleva `jid.endsWith('@g.us')` justamente por eso. (El
  // saldo ya es uno por persona y no por grupo, pero el sitio donde se juega
  // sigue siendo el grupo.) El
  // efecto secundario era que los 36 comandos de pago salian GRATIS por privado:
  // !roast, !ship, !ttp y los 24 de porcentaje, ilimitados y sin tocar el saldo
  // de nadie. El precio existe para que gastar tenga coste; por privado no lo
  // tenia.
  //
  // No se arregla cobrando por privado, se arregla diciendo donde se juega.
  // Al owner no le afecta: no paga en ningun sitio y usa el privado para
  // administrar.
  //
  // Y AQUI PONE isMainOwner A PROPOSITO, aunque el owner tier ENTERO este
  // exento de pagar (lo resuelve cobrarAura). No es un descuido ni la mitad de
  // un cambio: la puerta no pregunta cuanto te cuesta, pregunta DONDE se juega.
  // Un co-dueño tampoco paga, y aun asi *!ship*, *!iq* y los 24 de porcentaje
  // siguen siendo cosa del grupo — en un DM no divierten a nadie y algunos
  // dibujan imagenes, o sea trabajo real de una VPS de un nucleo.
  //
  // Cambiarlo a isOwner «por coherencia» convierte esta linea en CODIGO MUERTO:
  // ownerEnPrivado, mucho mas arriba, ya solo deja entrar al owner tier al
  // privado, asi que si ademas se eximiera al tier entero la condicion no
  // podria cumplirse nunca. La capa 6 lo vigila.
  // dueñoEnPrivado mira todas las formas del privado: con el chat por @lid,
  // isMainOwner(sender) a secas no lo reconocía y al dueño le contestaba esto.
  if (!jid.endsWith('@g.us') && conceptoCobro && !dueñoEnPrivado(msg)) {
    await sock.sendMessage(jid, { text: 'Eso se juega en el grupo. Aquí no hay aura que gastar.' }, { quoted: msg });
    return;
  }

  if (jid.endsWith('@g.us') && conceptoCobro && !COBRAN_SOLOS.has(command)) {
    const pago = await cobrarAura(jid, sender, conceptoCobro, { fromMe: msg.key.fromMe, groupMeta });
    if (!pago.ok) {
      await sock.sendMessage(jid, { text: textoSinSaldo(conceptoCobro, pago, jid) }, { quoted: msg });
      return;
    }
    cobradoAqui = pago.pagado || 0;
    pagoAqui = pago;
  }

  // Y MIENTRAS DURE, QUE SE SEPA. El «escribiendo…» de arriba sale una vez y
  // WhatsApp lo apaga solo a los pocos segundos; un *!tt* largo se quedaba
  // despues en silencio y no se distinguia de un bot colgado. Esto lo renueva
  // y, si el comando pasa de seis segundos, pone un aviso con lo que lleva que
  // se borra al acabar. Ver utils/progreso.js.
  //
  // Va AQUI, pegado al `try`, y no junto al «escribiendo…»: entre medias hay
  // dos salidas —el privado y el que no tiene saldo— que no pasan por el
  // `finally`, y un aviso empezado ahi no lo borraria nadie.
  if (lento) {
    progreso.empezar(sock, msg, { texto: ESPERA[command] || null, presencia: vistoActivo(config.autoRead) });
  }

  try {
    let resultado;
    // EL REPARTO. Cada nombre lleva a su fila del registro (comandos.js) y la
    // fila dice lo que hace; aqui solo se ejecuta y se recoge lo que devuelve,
    // que es como llega SIN_SERVICIO al reembolso de abajo.
    const hace = EJECUTA.get(command);
    if (hace) {
      // EL APELATIVO NO LE LLEGA AL TIER DUEÑO. Ni cuando escribe ni cuando le
      // apuntan: se quita del texto por el camino (ver utils/vocativo.js).
      //
      // CUANDO SOLO LE APUNTAN, SOLO EN LO QUE LE NOMBRA (27 dic). Se quitaba
      // de todo lo que contestara el comando, también de lo que se le dice a
      // quien lo escribe: «No te llega, pequeña» se quedaba en «No te llega» si
      // el @ era el del dueño, y en ninguna otra ocasión.
      //
      // Y A QUIEN APUNTA SE LE RECONOCE ANTES. La mención o la cita traen un
      // @lid, y si el bot no ha visto nunca su teléfono no sabe que es del tier
      // dueño: el comando le trataba como a cualquiera. Se le pregunta a la
      // sesión, en local, como con quien escribe (conocerLid).
      const ctxApunta = contextoDe(msg);
      for (const j of [...(ctxApunta?.mentionedJid || []).slice(0, 20), ctxApunta?.participant]) {
        if (j && faltaConocer(sock, j)) await conocerLid(sock, j);
      }
      const apuntado = getTarget(msg);
      const delTier = isOwner(sender, msg.key.fromMe, groupMeta);
      const tierApuntado = Boolean(apuntado) && isOwner(apuntado, false, groupMeta);
      // CUANDO LO ESCRIBE ÉL SOBRE OTRO, LO QUE SE LE DICE AL OTRO VA ENTERO (27
      // dic): *!simp @ana* le habla a Ana, y sin su apelativo solo salía si lo
      // escribía uno del tier. Vale para los que le hablan a quien nombran.
      const aEseOtro = delTier && !tierApuntado && LE_HABLAN.has(COBRO_CENTRAL[command]) ? apuntado : null;
      const conQue = delTier ? sinApelativo(sockEntero, { menosA: aEseOtro, de: sender, dicho: text })
        : tierApuntado ? sinApelativo(sock, { soloSi: apuntado, dicho: text }) : sock;
      resultado = await hace({
        de: cargarDe, sock: conQue, msg, args, meta: groupMeta, command, jid, sender, viaTriggerK,
      });
    } else if (!RESERVADOS.has(command)) {
      const eraOculto = await quitarOcultoSinHacer(sock, msg, jid, text, (grupo, cual) => (
        `Así no se escribe. Es *${prefUsado}${cual}*, no *${prefUsado}${command}*. En ${grupo} no he hecho nada.`));
      if (!eraOculto) await corregirEscrito(sock, jid, msg, sender, prefUsado, command);
    }
    // Un return no es una excepción: el catch de abajo no reembolsa. Los
    // comandos que no prestaron el servicio (roast sin objetivo, ttp vacío,
    // relevancia al owner) devuelven SIN_SERVICIO y aquí se deshace el cobro,
    // en silencio, para no añadir un mensaje donde el comando eligió callarse.
    if (esSinServicio(resultado) && cobradoAqui > 0) {
      await devolverAura(jid, sender, pagoAqui || cobradoAqui, conceptoCobro)
        .catch((e) => logger.unaVez('devolver aura', e));
      cobradoAqui = 0;
    }
  } catch (err) {
    logger.error(`Command ${command} error: ${err.message}`);

    // SE DEVUELVE LO COBRADO. El cobro central ocurre ANTES del reparto, asi que
    // un comando que revienta dejaba al usuario pagando por un error: perdia el
    // aura Y se quedaba sin respuesta. Y no es hipotetico — paso con el
    // "sign is not defined" de !aura y con los pools vacios, que cobraban 25 y
    // contestaban con una excepcion.
    //
    // Los comandos que se cobran por dentro (COBRAN_SOLOS) ya devuelven ellos
    // mismos cuando falla su recurso; aqui solo se deshace lo que se cobro aqui.
    if (cobradoAqui > 0) {
      await devolverAura(jid, sender, pagoAqui || cobradoAqui, conceptoCobro)
        .catch((e) => logger.unaVez('devolver aura', e));
    }

    // LA TRAZA NO SALE AL GRUPO. `err.message` trae rutas del servidor, nombres
    // de fichero, salidas de ffmpeg y a veces el comando entero que se ejecuto.
    // Eso, en un chat que lee todo el mundo, es contarle a cualquiera como esta
    // montado el bot y donde vive. Y no le sirve de nada a quien lo lee: no va a
    // arreglar un ENOENT de un temporal.
    //
    // El detalle ya esta en el log, con el comando delante. Aqui va lo unico
    // que le importa a quien escribio: que ha fallado y que no ha pagado.
    logger.error(`Command ${command} de ${String(sender).split('@')[0]} en ${jid}: ${err?.stack || err?.message || err}`);
    // Y SI EL QUE HA PETADO ES UN COMANDO OCULTO, AL PRIVADO. En el grupo la
    // orden ya no esta, asi que esto salia citandola: el texto del comando que
    // nadie tenia que ver, con el nombre de quien lo escribio encima.
    if (oculto) {
      await respuestaOculta(sock, msg, groupMeta, { borrar: false })(`*${prefUsado}${command}* ha petado. No es cosa tuya.`);
    } else {
      sock.sendMessage(jid, {
        text: HA_PETADO
          + (cobradoAqui > 0 ? `\n_Te devuelvo los ${cobradoAqui} de aura._` : ''),
      }, { quoted: msg }).catch(() => {});
    }
  } finally {
    // El aviso de espera, si salio, se borra; y deja de renovarse el
    // «escribiendo…» antes de apagarlo, no despues.
    if (lento) await progreso.terminar(msg);
    // ─── Y SE APAGA EL «ESCRIBIENDO…» ────────────────────────────────────
    //
    // Se encendia al empezar un comando lento y no se apagaba nunca: la unica
    // presencia que mandaba el bot, aparte del `available` de arranque, era ese
    // `composing`. WhatsApp lo deja colgado hasta que caduca solo, asi que el
    // bot seguia «escribiendo» con el sticker YA puesto en el chat. Eso no se
    // lee como cortesia, se lee como que va lento.
    //
    // Mismo criterio que al encenderlo, y por lo mismo: va atado a *!visto*
    // —apagar el rastro no puede encenderlo por detras— se manda una vez, sin
    // esperar, y si falla no rompe nada. El comando ya ha contestado.
    if (lento && vistoActivo(config.autoRead)) {
      sock.sendPresenceUpdate('paused', jid).catch(() => {});
    }

    // Y la medicion: el visto se manda mucho antes, para TODO mensaje y no solo
    // para los comandos.
    const tardo = Date.now() - t0Cmd;
    if (tardo >= LENTO_MS) logger.warn(`LENTO: ${prefUsado || config.prefix}${command} tardo ${tardo} ms`);
  }

}

module.exports = { handleMessage, normalizarComando, invalidateGroupMeta, getGroupMeta, censoDeGrupos, reabrirPendientes, PERMISO_ENLACE,
  // Para que la capa pueda conducir el corrector sin montar un grupo entero.
  _sugerirComando: sugerirComando,
  _sugerenciasComando: sugerenciasComando,
  _marcarVisto: marcarVisto,
  _apuntaAlBot: apuntaAlBot,
  _mencionaAlBot: mencionaAlBot,
  // Las listas por comando, VIVAS. La puerta las lee de aqui en vez de
  // parsear el texto del fichero con regex.
  _listas: { NEEDS_META, COBRO_CENTRAL, LENTOS, COBRAN_SOLOS, CMDS_AURA, SOLO_CONSULTA, MEDIA_CMDS, CMDS_PORCENTAJE, OCULTO, LE_HABLAN },
  // Los ocultos de la lista a mano, para que la capa 198 la compare con las filas.
  _ocultos: COMANDOS_OCULTOS,
  // El reparto vivo: nombre -> lo que hace, y los nombres reservados que callan.
  // La puerta los ejecuta con los comandos sustituidos para ver adonde lleva
  // cada uno, en vez de leer un switch como texto.
  _reparto: { EJECUTA, RESERVADOS, FAMILIA: LISTAS.FAMILIA, cargarDe },
  // Para que el socket use la cache que ya existe en vez de preguntar por su cuenta.
  metaParaBaileys,
  metaFrescaParaBaileys,
  castigarHistoriaCruda,
  borrarSpamReciente,
  _repescaEmpresa: { pendiente: pendienteEmpresa, repescar, pendientes: () => pendientesEmpresa.size, olvidar: () => { pendientesEmpresa.clear(); if (repescaTimer) { clearInterval(repescaTimer); repescaTimer = null; } } },
  _borrarSpamReciente: borrarSpamReciente,
  peekGroupMeta,
  // Y para que lo que ya trajo el arranque no se vuelva a pedir comando a comando.
  sembrarGrupos,
  CMDS_AURA, SOLO_CONSULTA,
  // Exportados para poder probar la deteccion de enlaces sin montar un socket.
  clasificarMensaje, classifyLinks, textoParaEnlaces, esInvitacionNativa,
  // Y la puerta del privado, por lo mismo: se prueba sola.
  ownerEnPrivado,
  // Tira el censo de grupos guardado. Solo lo usa la capa 60 de scripts/check.js
  // para poder medir el camino de "el censo se cayo", que con el resultado del
  // minuto anterior en memoria no se llegaria a recorrer nunca.
  _olvidarCenso: () => { censo = null; } };
