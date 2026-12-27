// !p <número> — saca ese número de TODOS los grupos donde está el bot.
// !purge <lista> — igual, pero con varios números a la vez.
//
// ES EL COMANDO MÁS DESTRUCTIVO DEL BOT y por eso lleva las guardas que lleva.
// Todo lo demás actúa sobre el grupo donde se escribe; esto barre la cuenta de
// todos los grupos a la vez y la mete en la lista negra, así que un número mal
// escrito echa a alguien de cinco sitios sin forma cómoda de deshacerlo. De
// ahí que:
//
//   · solo lo pueda usar el owner principal, no el tier owner entero;
//   · nunca toque al owner ni al propio bot;
//   · el número se resuelva con onWhatsApp ANTES de tocar nada, para no barrer
//     por un dígito de más;
//   · los grupos se recorran de uno en uno y con pausa. Expulsar de golpe en
//     seis grupos es la clase de ráfaga que WhatsApp corta con rate-overlimit,
//     y a mitad de purga eso deja el trabajo hecho a medias.
//
// !p y !purge comparten el barrido. !p deja el aviso de número virtual; !purge
// deja uno frío: no cumplen las reglas, uno más que se va. En los dos el
// aviso se manda ANTES del ban: la idea es que lo vean. Si el kick falla, el
// grupo vio el aviso igual — mejor eso que echar a alguien en silencio.
//
// LO DEMÁS, AL PRIVADO (27 dic). El listado, el «Purgando…», los errores y el
// resumen salían en el grupo citando la orden: quién la había escrito, que el
// comando existe y, con los *Omitidos*, qué números no se tocan. La orden se
// borra y todo eso lo lee solo quien la escribió (utils/oculto.js). En el grupo
// queda lo que tiene que verse: el aviso de *!p*.
const { getSender, isMainOwner, isOwner, isBotJid, isBotAdmin, esGuardian, dueñoEnPrivado, bareJid, canonicalJid, lidDe, extractText, extractQuotedText } = require('../utils/wa');
const { respuestaOculta, nombreDe } = require('../utils/oculto');
// Tope a onWhatsApp: sin el, el comando mas destructivo del bot podia quedarse
// colgado sin decir si hizo algo o no.
const { withTimeout, pickBaraja } = require('../utils/helpers');
const { PURGE_UNO, PURGE_VARIOS } = require('../data/avisos');
const { banAccount } = require('../utils/banlist');
// Costura para las pruebas. El veto es lo UNICO que este comando escribe en
// disco, y es global: sin poder sustituirlo, comprobar que un @usuario no
// acaba dentro de la lista negra obliga a escribir en la banlist de verdad y a
// saltarse la prueba entera cuando el bot esta en marcha — que en el VPS es
// siempre. Mismo patron que el bajador de downloader.js.
let _banAccount = banAccount;
function _conBanlist(fn) {
  const antes = _banAccount;
  _banAccount = fn || banAccount;
  return () => { _banAccount = antes; };
}
const { extractNumber } = require('./pfp');
const { RITMOS } = require('../utils/ritmo');
const { findPhoneNumbersInText } = require('libphonenumber-js');
const logger = require('../utils/logger');
const { aplicarParticipantes } = require('../utils/participantes');
const { extraerUsuarios, sinUsuarios, buscarEnGrupos, jidDeUsuario } = require('../utils/usuarios');
const config = require('../config');

// Pausa entre grupos. No es paranoia: groupParticipantsUpdate en ráfaga es
// justo lo que dispara el rate-overlimit que ya sale en el log del bot.
const PAUSA_MS = 2500;
// Margen entre el aviso y el kick. sendMessage espera el ack del servidor;
// esto es para que el mensaje llegue al teléfono antes de que WhatsApp los
// saque del grupo. Si es demasiado corto, la frase no la ven.
const AVISO_ANTES_MS = 1000;
const PAUSA_ONWA_MS = 1000;
// Tope por ráfaga. Un pegado internacional con formato ("+54 9 11 …") ronda
// las treinta cuentas; 30 se quedaba corto en el caso real (33) y encima los
// trozos falsos del parser llenaban el cupo antes de llegar a los de verdad.
const MAX_PURGE = 50;
// TODOS A LA VEZ Y AL MOMENTO (17 nov). El dueño, con un !purge de 47 cuentas
// en INTERLUDE: «no surtió efecto y no sacó a nadie». El tope de expulsiones
// (30 personas por hora con el número en rodaje) cuenta personas y 47 no
// cabían; se probó por tandas, y el dueño: «es mejor que banee a todos al mismo
// tiempo e instantáneamente; de igual forma hay un número de repuesto». Así
// que los purges van como ORDEN del dueño (utils/ritmo.js): una petición por
// grupo, sin tope y sin cola. Si aun así WhatsApp corta, lo que falte ya está
// vetado y lo sacan los repasos de la lista negra.
const esTopeError = (e) => /tope (por hora|del día|diario)|TOPE_/i.test(String(e || ''));
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

function etiquetasDe(hits) {
  const items = Array.isArray(hits) ? hits : [hits];
  return items.map((h) => {
    // EL TEXTO DE LA MENCION ES EL DE LA CUENTA QUE SE MENCIONA. WhatsApp solo
    // pinta un @ como mencion si lo que va detras es el usuario del JID de
    // `mentions`. Aqui se escribia el telefono y se mencionaba al participante,
    // que en un grupo LID es su @lid: el aviso de *!p* salia con un
    // «@34600…» en texto plano, sin tocar a nadie. Ahora van los dos a juego.
    if (h && typeof h === 'object' && (h.digitos || h.hit)) {
      const mention = h.hit?.p?.id || `${h.digitos}@s.whatsapp.net`;
      return { label: String(mention).split('@')[0].split(':')[0], mention };
    }
    const label = String(h);
    return { label, mention: `${label}@s.whatsapp.net` };
  });
}

// Aviso de !p: motivo fijo de número virtual.
function avisoDeVeto(hits) {
  const tags = etiquetasDe(hits);
  const menciones = tags.map((t) => `@${t.label}`).join(' ');
  const cuerpo = tags.length === 1
    ? `${menciones} fuera del grupo.\n\n` +
      '_Se comprobó que es un *número virtual* (VoIP), no una línea real. ' +
      'Queda en la lista negra: si vuelve a entrar, se le echa solo._'
    : `${menciones} fuera del grupo.\n\n` +
      '_Se comprobó que son *números virtuales* (VoIP), no líneas reales. ' +
      'Quedan en la lista negra: si vuelven a entrar, se les echa solo._';
  return {
    text: `*CUENTA PURGADA*\n\n${cuerpo}`,
    mentions: tags.map((t) => t.mention),
  };
}

// Aviso de !purge. Las frases viven en data/avisos.js (PURGE_UNO y
// PURGE_VARIOS) y salen en baraja: la de antes era una sola, siempre la misma,
// y el dueño la leyó así: «esta frase de !purge es una mierda».
function avisoDePurge(hits, clave = 'purge') {
  const tags = etiquetasDe(hits);
  const menciones = tags.map((t) => `@${t.label}`).join(' ');
  const pool = tags.length === 1 ? PURGE_UNO : PURGE_VARIOS;
  const texto = `${menciones} ${pickBaraja(pool, `${clave}|${tags.length === 1 ? 'uno' : 'varios'}`)}`;
  return {
    text: texto,
    mentions: tags.map((t) => t.mention),
  };
}

// Extrae VARIOS números de un bloque de texto sin fusionarlos y sin romper
// uno formateado en trozos.
//
// El caso que lo rompió: un "+504 9123-4510" (un número) se partía por
// espacios y el último trozo con 7+ dígitos ("91234510") se tomaba por otra
// cuenta.
// onWhatsApp decía que no existía, llenaba el tope con basura y los números
// de verdad del pegado se quedaban sin tocar.
//
// Orden: enlaces wa.me, luego libphonenumber (entiende +, espacios, guiones
// y paréntesis), luego el heurístico de dígitos para los pelados sin +.
function extractNumbers(raw) {
  if (!raw) return [];
  const s = String(raw);
  const hallados = [];
  const visto = new Set();

  const meter = (d) => {
    if (!d || d.length < 7 || d.length > 15) return;
    if (visto.has(d)) return;
    visto.add(d);
    hallados.push(d);
  };

  for (const m of s.matchAll(/(?:wa\.me\/|api\.whatsapp\.com\/send\?phone=)(\+?\d[\d\s\-]*)/gi)) {
    meter(String(m[1]).replace(/\D/g, ''));
  }

  // LOS @USUARIOS SE TAPAN AQUI, Y SOLO DESPUES DE LEER LOS ENLACES.
  //
  // Un usuario de WhatsApp puede llevar digitos, y este parser arranca los
  // digitos de lo que sea: "@juan1234567" salia como el telefono +1234567 y el
  // comando purgaba esa cuenta —que no tiene nada que ver— de todos los grupos
  // y la dejaba vetada, ademas de no tocar a quien se queria echar.
  //
  // Va despues del paso de enlaces porque wa.me/<numero> tambien mezcla letras
  // y digitos y ese SI es un telefono.
  const sinU = sinUsuarios(s);

  try {
    for (const f of findPhoneNumbersInText(sinU)) {
      const e164 = f?.number?.number;
      if (e164) meter(String(e164).replace(/\D/g, ''));
    }
  } catch (_) { /* texto sucio: sigue el heurístico */ }

  for (const linea of sinU.split(/\r?\n/)) {
    const limpia = linea
      .replace(/(?:https?:\/\/)?(?:wa\.me\/|api\.whatsapp\.com\/send\?phone=)\S+/gi, ' ')
      .trim();
    if (!limpia) continue;
    for (const seg of partirSegmentos(limpia)) {
      const d = extractNumber(seg);
      if (d) {
        meter(d);
        continue;
      }
      // Más de 15 dígitos: varios números pelados en el mismo renglón
      // ("34600… 34600…"). Solo entonces se parte por espacios, y solo
      // si el token ENTERO es un número, no un fragmento de uno formateado.
      const digits = seg.replace(/\D/g, '');
      if (digits.length > 15) {
        for (const tok of seg.split(/[\s]+/)) {
          const t = extractNumber(tok);
          if (t) meter(t);
        }
      }
    }
  }

  return sinFragmentos(hallados);
}

// Una cuenta por trozo. Comas / punto y coma separan. Un "+" que arranca
// otro internacional también, para no fusionar dos formateados del mismo renglón.
function partirSegmentos(linea) {
  const out = [];
  for (const trozo of linea.split(/[,;]+/)) {
    const t = trozo.trim();
    if (!t) continue;
    out.push(...t.split(/(?=\+\d)/).map((x) => x.trim()).filter(Boolean));
  }
  return out;
}

// Un candidato que es la cola de otro del mismo listado es el resto de un
// número con formato ("9123-4510" de "+504 9123-4510"), no una cuenta aparte.
function sinFragmentos(nums) {
  return nums.filter((d) => !nums.some((otro) => otro !== d && otro.endsWith(d)));
}

// Todas las formas conocidas de una misma persona dentro de un grupo. Hace
// falta porque en los grupos LID el participante llega como @lid y el número
// que se escribe es un @s.whatsapp.net: comparar solo una de las dos no
// encuentra a nadie.
function formasEnGrupo(meta, formas) {
  for (const p of (meta?.participants || [])) {
    if (!p) continue;
    const suyas = [p.id, p.lid, p.phoneNumber].filter(Boolean).map(bareJid);
    if (suyas.some((f) => formas.has(f))) return { p, suyas };
  }
  return null;
}

function telefonoDeParticipante(p) {
  const phone = p?.phoneNumber || (p?.id && String(p.id).endsWith('@s.whatsapp.net') ? p.id : null);
  if (!phone) return null;
  const d = bareJid(phone).split('@')[0].replace(/\D/g, '');
  return (d.length >= 7 && d.length <= 15) ? d : null;
}

// ¿A esta cuenta no se la toca?
//
// Depende de QUIÉN esté purgando, y por eso se pasa el predicado en vez de
// preguntarlo aquí dentro:
//
//   · el owner principal (*!p* y su propio *!purge*) solo se protege a sí
//     mismo. Si un co-owner se va de madre, tiene que poder sacarlo;
//   · un CO-OWNER usando *!purge* no puede tocar a nadie del tier owner. Abrir
//     el comando al tier sin esto sería repartir un arma con la que purgarse
//     entre ellos, y eso no es dar acceso, es montar una guerra civil.
//
// Sin predicado se protege solo al owner principal, que es como estaba.
//
// Y EL GUARDIÁN, NUNCA, lo pida quien lo pida (27 dic): es quien le devuelve el
// admin al bot. *!purgeall* ya lo respetaba; *!p* y *!purge* lo echaban de todos
// los grupos y lo dejaban vetado con solo escribir su número.
function esIntocable(objetivo, groupMeta, protegido) {
  if (esGuardian(objetivo, groupMeta)) return true;
  if (protegido) return protegido(objetivo, groupMeta);
  return isMainOwner(objetivo, false, groupMeta);
}

// Y SE VUELVE A MIRAR CON LA FICHA DE CADA GRUPO. La comprobación de antes solo
// tiene la del grupo donde se escribió la orden, o ninguna si fue por privado:
// a quien ahí no se reconociera —su @lid, sin el teléfono— se le barría de todos
// los demás y se quedaba en la lista negra aunque en otro grupo se vea quién es.
function apartarIntocables(sock, grupos, cuentas, protegido) {
  const buenas = [];
  const apartadas = [];
  for (const c of cuentas) {
    const deCasa = Object.values(grupos || {}).some((meta) => {
      const hit = formasEnGrupo(meta, c.formas);
      return hit && hit.suyas.some((f) => isBotJid(sock, f) || esIntocable(f, meta, protegido));
    });
    (deCasa ? apartadas : buenas).push(c);
  }
  return { buenas, apartadas };
}

// JID que ya trajo WhatsApp (mención o cita). NO se pasa por onWhatsApp:
// en un grupo LID el mentionedJid es @lid, y tratar esos dígitos como teléfono
// barre una cuenta que no es o no encuentra a nadie.
function cuentaDesdeJid(sock, jid, groupMeta, protegido = null) {
  if (!jid) return { error: 'sin jid' };
  if (isBotJid(sock, jid)) return { error: 'A esa cuenta no.' };

  const formas = new Set([bareJid(jid), canonicalJid(jid), lidDe(canonicalJid(jid))].filter(Boolean));
  let digitos = null;

  const hit = groupMeta ? formasEnGrupo(groupMeta, formas) : null;
  if (hit) {
    hit.suyas.forEach((f) => formas.add(f));
    digitos = telefonoDeParticipante(hit.p);
  }
  if (!digitos) {
    const bare = bareJid(jid);
    if (bare.endsWith('@s.whatsapp.net')) {
      digitos = bare.split('@')[0].replace(/\D/g, '');
    }
  }
  if (digitos) formas.add(`${digitos}@s.whatsapp.net`);
  if (!digitos) digitos = bareJid(jid).split('@')[0].replace(/\D/g, '') || '???';

  if ([...formas].some((f) => esIntocable(f, groupMeta, protegido))) return { skip: true, digitos };
  return { digitos, objetivo: jid, formas };
}

// Con su @lid si el bot se lo sabe (27 dic): la ficha de un grupo puede no traer los
// teléfonos, y *!p <número>* decía «no estaba en ningún grupo» de uno que estaba.
function formasDeCuenta(objetivo, digitos) {
  return new Set([
    bareJid(objetivo),
    canonicalJid(objetivo),
    digitos ? `${digitos}@s.whatsapp.net` : null,
    lidDe(canonicalJid(objetivo)),
  ].filter(Boolean));
}

// Barre una o varias cuentas de todos los grupos.
// cuentas: [{ digitos, objetivo, formas: Set }]
// hacerAviso(hitsEnGrupo) → payload de sendMessage o null
async function barrerGrupos(sock, grupos, cuentas, hacerAviso) {
  const fuera = [];
  const sinPermiso = [];
  const fallos = [];
  const pendientes = [];
  let visto = 0;

  for (const [gJid, meta] of Object.entries(grupos || {})) {
    const hits = [];
    const vistoP = new Set();
    for (const c of cuentas) {
      const hit = formasEnGrupo(meta, c.formas);
      if (!hit) continue;
      const pid = bareJid(hit.p.id);
      if (vistoP.has(pid)) continue;
      vistoP.add(pid);
      hits.push({ ...c, hit });
    }
    if (!hits.length) continue;
    visto += hits.length;
    const nombre = meta?.subject || gJid;

    if (!isBotAdmin(sock, meta)) {
      sinPermiso.push(nombre);
      continue;
    }

    // Aviso ANTES del ban: tienen que verlo. Un momento de margen para que el
    // mensaje entre en el grupo antes de que WhatsApp los saque.
    if (hacerAviso) {
      const payload = hacerAviso(hits);
      if (payload) {
        await sock.sendMessage(gJid, payload).catch(() => {});
        await espera(AVISO_ANTES_MS);
      }
    }

    const ids = hits.map((h) => h.hit.p.id);
    let echados = 0, fallidos = 0, porque = null;
    const r = await aplicarParticipantes(sock, gJid, ids, 'remove', meta, { orden: true });
    echados += r.ok.length;
    if (r.error) {
      if (esTopeError(r.error)) pendientes.push(`${nombre}: ${ids.length}`);
      else { fallidos += ids.length; porque = r.error; }
    } else {
      fallidos += r.fallidos.length;
      if (r.fallidos.length) porque = r.fallidos[0]?.status || 'sin respuesta';
    }
    if (echados) fuera.push(ids.length > 1 ? `${nombre}: ${echados}` : nombre);
    if (fallidos) {
      fallos.push(`${nombre}: ${fallidos}${porque ? ' (WhatsApp no deja)' : ''}`);
      logger.warn(`purga: no pude expulsar a ${fallidos} de ${gJid}: ${porque}`);
    }
    await espera(PAUSA_MS);
  }

  return { fuera, sinPermiso, fallos, visto, pendientes };
}

// Los que se quedan sin comprobar por el tope, en UNA linea (dueño, 18 oct):
// eran una por numero, la misma frase veintiseis veces.
// El tope que de verdad saltó: con un número en rodaje es más bajo que el de
// RITMOS (ver utils/ritmo.js), y decir 150 cuando eran 50 confunde.
let topeVisto = null;
function lineaDelTope(n) {
  return `${n} número${n === 1 ? '' : 's'} sin comprobar: tope de ${topeVisto || RITMOS.onWhatsApp.porDia} comprobaciones de hoy alcanzado. `
    + `Mánda${n === 1 ? 'lo' : 'los'} otra vez mañana.`;
}

async function resolverCuenta(sock, digitos, groupMeta, protegido = null) {
  try {
    const res = await withTimeout(sock.onWhatsApp(`${digitos}@s.whatsapp.net`), 8000);
    const hit = Array.isArray(res) ? res.find((r) => r?.exists) : null;
    if (!hit?.jid) return { error: `+${digitos} no tiene cuenta de WhatsApp (o no es visible).` };
    const objetivo = hit.jid;
    if (isBotJid(sock, objetivo)) return { error: 'A esa cuenta no.' };
    if (esIntocable(objetivo, groupMeta, protegido)) return { skip: true };
    return { digitos, objetivo, formas: formasDeCuenta(objetivo, digitos) };
  } catch (e) {
    // Consultar numeros en serie es lo que WhatsApp mas vigila, asi que hay un
    // tope al dia (utils/ritmo.js). Se dice tal cual: reintentar no sirve.
    if (e?.code === 'TOPE_DIARIO') {
      if (e.limite) topeVisto = e.limite;
      return { tope: true, error: `+${digitos}: tope de comprobaciones de hoy alcanzado. Sigue mañana.` };
    }
    return { error: `No pude comprobar +${digitos}. Inténtalo de nuevo.` };
  }
}

async function cmdPurgaNumero(sock, msg, args, groupMeta) {
  const sender = getSender(msg);

  // Silencio si no es el owner: una respuesta distinta delataría que existe.
  if (!isMainOwner(sender, msg.key.fromMe, groupMeta) && !dueñoEnPrivado(msg)) return;
  const decir = respuestaOculta(sock, msg, groupMeta);

  const ctx = msg.message?.extendedTextMessage?.contextInfo;
  const mencionado = ctx?.mentionedJid?.[0] || ctx?.participant || null;
  let objetivo = null;
  let digitos = null;
  let formas = null;

  if (mencionado) {
    const res = cuentaDesdeJid(sock, mencionado, groupMeta);
    if (res.skip) return decir('A esa cuenta no.');
    if (res.error) return decir(res.error);
    objetivo = res.objetivo;
    digitos = res.digitos;
    formas = res.formas;
  } else {
    // sinUsuarios ANTES de sacar digitos: "!p @juan1234567" se leia como el
    // telefono +1234567 y purgaba a un tercero.
    digitos = extractNumber(sinUsuarios((args || []).join(' ')));
    if (!digitos) {
      const u = extraerUsuarios((args || []).join(' '))[0];
      if (u) {
        return decir(`*!p* va por número, no por @usuario. Para @${u} usa *!purge*, que sí sabe buscarlo.`);
      }
      return decir('Uso: *!p <número>* — o menciona/responde a la cuenta.\n\n' +
        '_Lo saca de todos los grupos del bot y lo deja en la lista negra como número virtual._');
    }
    const res = await resolverCuenta(sock, digitos, groupMeta);
    if (res.skip) return decir('A esa cuenta no.');
    if (res.error) return decir(res.error);
    objetivo = res.objetivo;
    digitos = res.digitos;
    formas = res.formas;
  }

  await decir(`Purgando +${digitos} de todos los grupos…`);

  let grupos;
  try {
    grupos = await withTimeout(sock.groupFetchAllParticipating(), 15000);
  } catch (e) {
    return decir('No pude listar los grupos. Inténtalo de nuevo.');
  }

  for (const meta of Object.values(grupos || {})) {
    const hit = formasEnGrupo(meta, formas);
    if (hit) hit.suyas.forEach((f) => formas.add(f));
  }
  if (apartarIntocables(sock, grupos, [{ formas }]).apartadas.length) return decir('A esa cuenta no.');

  const { fuera, sinPermiso, fallos, visto, pendientes: aSalir } = await barrerGrupos(
    sock,
    grupos,
    [{ digitos, objetivo, formas }],
    (hits) => avisoDeVeto(hits),
  );

  const anotadas = await _banAccount([...formas], 'numero virtual (!p)', bareJid(sender));

  const linea = (t, l) => (l.length ? `\n\n*${t}* (${l.length})\n${l.map((x) => `· ${x}`).join('\n')}` : '');
  // Con su @, como todos los avisos de expulsion: el que lo pidio ve a quien
  // se ha llevado por delante, no un numero suelto.
  const quien = `${digitos}@s.whatsapp.net`;
  return decir({
    mentions: [quien],
    text:
      `*PURGA DE @${digitos}*\n\n` +
      (visto ? `Estaba en *${visto}* grupo(s).` : 'No estaba en ningún grupo del bot.') +
      linea('Fuera', fuera) +
      linea('No pude: el bot no es admin', sinPermiso) +
      linea('Falló', fallos) +
      linea('Sale en los próximos repasos', aSalir.map((x) => x.replace(/: \d+$/, ''))) +
      `\n\n_En lista negra como número virtual (${anotadas} forma(s) anotadas). Si vuelve a entrar, se le echa solo._`,
  });
}

async function cmdPurge(sock, msg, args, groupMeta) {
  const sender = getSender(msg);

  // *!purge* es de TODO EL TIER OWNER, por decisión del dueño. *!p* sigue
  // siendo solo del owner principal.
  //
  // Silencio si no lo es: una respuesta distinta delataría que el comando
  // existe, y este no se anuncia en ningún sitio.
  if (!isOwner(sender, msg.key.fromMe, groupMeta) && !dueñoEnPrivado(msg)) return;
  const decir = respuestaOculta(sock, msg, groupMeta);

  // Y quien no es el owner principal NO puede tocar al tier owner. El que lo es
  // sí: si hay que sacar a un co-owner, alguien tiene que poder hacerlo.
  const esElPrincipal = isMainOwner(sender, msg.key.fromMe, groupMeta) || dueñoEnPrivado(msg);
  const protegido = esElPrincipal
    ? (o, meta) => isMainOwner(o, false, meta)
    : (o, meta) => isOwner(o, false, meta);

  // El dispatcher parte por espacios y se come los saltos de línea del listado.
  // Se lee el cuerpo completo (y el citado) para no fusionar ni perder números
  // que venían en renglones distintos.
  //
  // args NUNCA se une con \n: "+54 9 385 313-8518" se volvería cuatro renglones
  // y el último trozo (7+ dígitos) se tomaría por una cuenta aparte. Con espacio
  // el formato se reconstruye y libphonenumber lo lee entero.
  const resto = String(extractText(msg) || '').replace(/^[!¡]\s*purge\b/i, '');
  const ctx = msg.message?.extendedTextMessage?.contextInfo;

  const jidsDirectos = [];
  for (const m of (ctx?.mentionedJid || [])) if (m) jidsDirectos.push(m);
  if (ctx?.participant) jidsDirectos.push(ctx.participant);

  // Lo que destapo esto: una purga de 33 numeros metio 19 cuentas fantasma y
  // solo llego a tocar 11 de las buenas. args es el mismo texto partido por
  // espacios, asi que cada trozo de un telefono formateado ("3217-6205") colaba
  // por numero suelto — y como iban los primeros, se comian el tope de 30 antes
  // de que llegara ni uno de los buenos.
  const deCuerpo = extractNumbers(resto);
  const deCita = extractNumbers(extractQuotedText(msg) || '');
  const deArgs = extractNumbers((args || []).join(' '));
  // El cuerpo original conserva los renglones. args es el fallback (mensaje
  // sin texto parseable, o tests que solo pasan args). Si el cuerpo ya trajo
  // números, no se mezclan los args: serían la misma lista partida por espacios.
  const digitosLista = sinFragmentos([
    ...(deCuerpo.length ? deCuerpo : deArgs),
    ...deCita,
  ]);

  // LOS @USUARIOS DEL LISTADO. extractNumbers ya los ha tapado para no sacarles
  // los digitos; aqui se recogen aparte para buscar a quien son.
  const usuarios = [...new Set([
    ...extraerUsuarios(resto),
    ...extraerUsuarios(extractQuotedText(msg) || ''),
    ...extraerUsuarios((args || []).join(' ')),
  ])];

  const cuentas = [];
  const errores = [];
  const saltados = [];
  const sinResolver = [];
  // A UN CO-DUEÑO, EL QUE NO SE TOCA LE SALE COMO UN FALLO CUALQUIERA (27 dic). Con
  // «Omitidos», o con el uso del comando si solo iba ese, tenía cómo saber qué número es
  // del dueño, también el de una línea suya que en el grupo es un miembro más. Al dueño
  // sí se le dice cuáles no ha tocado.
  // Y A UN CO-DUEÑO, LO QUE ÉL HA ESCRITO O MENCIONADO, con cualquiera: en un grupo que va
  // por @lid, el teléfono de quien señale no lo ve nadie (cuentaQueLee, en utils/oculto.js).
  const deLaLista = [];
  const comoSale = (c) => (!esElPrincipal && c.pedida)
    || (c.usuario ? `@${c.usuario} → +${c.digitos}` : `+${c.digitos}`);
  const apartar = (c) => {
    if (esElPrincipal) saltados.push(comoSale(c));
    else errores.push(`No pude comprobar ${comoSale(c)}. Inténtalo de nuevo.`);
    return comoSale(c);
  };
  let sinComprobar = 0;
  const vistoNum = new Set();
  const vistoJid = new Set();

  // Los grupos se piden UNA vez. Hacian falta al final para barrer; desde que
  // hay @usuarios hacen falta antes, porque el usuario solo se resuelve
  // mirando quien lo lleva puesto. Se cachea para no pedirlos dos veces.
  let gruposCache = null;
  const traerGrupos = async () => {
    if (!gruposCache) gruposCache = await withTimeout(sock.groupFetchAllParticipating(), 15000);
    return gruposCache;
  };

  const meterCuenta = (c) => {
    if (!c?.objetivo) return;
    const bj = bareJid(c.objetivo);
    if (vistoJid.has(bj)) return;
    vistoJid.add(bj);
    if (c.digitos) vistoNum.add(c.digitos);
    cuentas.push(c);
  };

  for (const j of jidsDirectos) {
    if (cuentas.length >= MAX_PURGE) break;
    const res = cuentaDesdeJid(sock, j, groupMeta, protegido);
    res.pedida = (/@lid$/.test(bareJid(j)) ? '@' : '+') + bareJid(j).split('@')[0];
    if (res.skip) {
      deLaLista.push(apartar(res));
      continue;
    }
    if (res.error) {
      errores.push(res.error);
      continue;
    }
    meterCuenta(res);
  }

  // UN @USUARIO NO SE VETA: SE USA PARA ENCONTRAR LA CUENTA Y SE TIRA.
  //
  // Se cambia cuando uno quiere y al borrarlo WhatsApp lo suelta a los catorce
  // dias para el siguiente. Lo que entra en la lista negra es lo que sale de
  // cuentaDesdeJid —LID y telefono—, que es lo unico que no se mueve.
  //
  // Manda la metadata SOBRE lo que el bot aprendio de los mensajes: si alguien
  // solto el usuario y otro lo cogio, la metadata trae al de ahora.
  for (const u of usuarios) {
    if (cuentas.length >= MAX_PURGE) break;
    let participante = null;
    try {
      participante = buscarEnGrupos(await traerGrupos(), u);
    } catch (_) { /* sin grupos: queda el mapa aprendido */ }
    const objetivoJid = participante?.id || jidDeUsuario(u);
    if (!objetivoJid) { sinResolver.push(u); continue; }

    const res = cuentaDesdeJid(sock, objetivoJid, groupMeta, protegido);
    res.usuario = u;
    res.pedida = `@${u}`;
    if (res.skip) { deLaLista.push(apartar(res)); continue; }
    if (res.error) { errores.push(`@${u}: ${res.error}`); continue; }

    // El participante que trajo la metadata YA tiene el LID y el telefono.
    // Sin esto, cuentaDesdeJid solo ve el grupo donde se escribio el comando
    // —que puede no ser donde esta el objetivo— y el listado enseñaba los
    // digitos del LID en vez del telefono: el dueño confirmaba a ciegas.
    if (participante) {
      for (const f of [participante.id, participante.lid, participante.phoneNumber].filter(Boolean)) {
        res.formas.add(bareJid(f));
      }
      const tel = telefonoDeParticipante(participante);
      if (tel) {
        res.digitos = tel;
        res.formas.add(`${tel}@s.whatsapp.net`);
      }
    }
    meterCuenta(res);
  }

  const unicos = [];
  for (const d of digitosLista) {
    if (!d || vistoNum.has(d)) continue;
    vistoNum.add(d);
    unicos.push(d);
    if (cuentas.length + unicos.length >= MAX_PURGE) break;
  }

  if (!cuentas.length && !unicos.length && !deLaLista.length) {
    // Un @usuario que no se encuentra se DICE. Callarlo dejaria al dueño
    // creyendo que lo purgo, que es peor que no purgar nada.
    if (sinResolver.length) {
      return decir(`No encuentro a ${sinResolver.map((u) => `@${u}`).join(', ')} en ningún grupo del bot.\n\n` +
        '_Un @usuario solo se puede purgar si el bot lo ve en algún grupo. Si no, pásame el número._');
    }
    return decir('Uso: *!purge* seguido de un listado de números o @usuarios (uno por línea, separados, enlaces wa.me o menciones).\n\n' +
      '_Los saca de todos los grupos del bot y los deja en la lista negra._');
  }

  // Listado ANTES de tocar nada: el owner ve a quién va a sacar.
  // El @usuario se enseña CON el numero al que ha salido. Es la unica
  // oportunidad que tiene el dueño de ver que el usuario apunta a quien cree,
  // y este comando no tiene vuelta atras comoda.
  const ya = [...cuentas.map(comoSale), ...deLaLista];
  const pendientes = unicos.map((d) => `+${d}`);
  const listado = [...ya, ...pendientes].map((x, i) => `${i + 1}. ${x}`).join('\n');
  const total = ya.length + pendientes.length;
  const tope = (cuentas.length + unicos.length) >= MAX_PURGE
    ? `\n_Tope de ${MAX_PURGE}. El resto no se toca._`
    : '';
  const noHallados = sinResolver.length
    ? `\n\n_Sin encontrar: ${sinResolver.map((u) => `@${u}`).join(', ')}. No están en ningún grupo del bot._`
    : '';
  await decir(`*PURGE — listado*\n\n` +
    `Voy a purgar *${total}* cuenta(s):\n${listado}${tope}${noHallados}\n\n` +
    `_Comprobando cuentas…_`);

  for (const d of unicos) {
    const res = await resolverCuenta(sock, d, groupMeta, protegido);
    if (res.skip) {
      apartar({ digitos: d });
      continue;
    }
    if (res.tope) { sinComprobar++; continue; }
    if (res.error) {
      errores.push(res.error);
      continue;
    }
    meterCuenta(res);
    await espera(PAUSA_ONWA_MS);
  }

  // Lo mismo si no queda ninguna aquí que si se caen todas al mirar los grupos.
  const nadaQuePurgar = () => {
    const extra = [];
    if (sinComprobar) extra.push(lineaDelTope(sinComprobar));
    if (errores.length) extra.push(errores.join('\n'));
    // "Omitidos" a secas, sin el motivo: con él se señalaba cuál de esos números
    // es de los que no se tocan.
    if (saltados.length) extra.push(`Omitidos: ${saltados.join(', ')}`);
    return decir(`Nada que purgar.\n\n${extra.join('\n\n') || 'Ninguna cuenta válida.'}`);
  };
  if (!cuentas.length) return nadaQuePurgar();

  let grupos;
  try {
    grupos = await traerGrupos();
  } catch (e) {
    return decir('No pude listar los grupos. Inténtalo de nuevo.');
  }

  // Ampliar formas con lo que haya en los grupos (LID ↔ teléfono).
  for (const meta of Object.values(grupos || {})) {
    for (const c of cuentas) {
      const hit = formasEnGrupo(meta, c.formas);
      if (!hit) continue;
      hit.suyas.forEach((f) => c.formas.add(f));
      const tel = telefonoDeParticipante(hit.p);
      if (tel) c.digitos = tel;
    }
  }
  const { buenas, apartadas } = apartarIntocables(sock, grupos, cuentas, protegido);
  apartadas.forEach(apartar);
  if (!buenas.length) return nadaQuePurgar();

  // SIN ALERTA NI DESPEDIDA (dueño, 18 nov: «haz que con !purge no haya
  // alerta ni despedida para esa peña»). Se les echa sin el aviso en el grupo,
  // y el resumen no los menciona: no les llega nada. *!p* sigue con su aviso.
  const { fuera, sinPermiso, fallos, visto, pendientes: aSalir } = await barrerGrupos(
    sock,
    grupos,
    buenas,
    null,
  );

  // Lista negra al final y siempre, aunque no estuvieran en ningún grupo.
  let anotadas = 0;
  for (const c of buenas) {
    anotadas += await _banAccount([...c.formas], 'purge (!purge)', bareJid(sender));
  }

  const linea = (t, l) => (l.length ? `\n\n*${t}* (${l.length})\n${l.map((x) => `· ${x}`).join('\n')}` : '');
  const numsTxt = buenas.map(comoSale).join(', ');
  return decir(
      `*PURGE*\n\n` +
      `Cuentas: ${numsTxt}\n` +
      (visto ? `Vistos en *${visto}* presencia(s) de grupo.` : 'No estaban en ningún grupo del bot.') +
      linea('Fuera', fuera) +
      linea('No pude: el bot no es admin', sinPermiso) +
      linea('Falló', fallos) +
      linea('Salen en los próximos repasos', aSalir) +
      (aSalir.length ? '\n_El número tiene un tope de expulsiones por hora. Ya están vetados: el bot los va sacando solo, unos pocos cada pocos minutos._' : '') +
      (errores.length ? `\n\n*No válidos*\n${errores.map((e) => `· ${e}`).join('\n')}` : '') +
      (sinComprobar ? `\n\n${lineaDelTope(sinComprobar)}` : '') +
      (saltados.length ? `\n\n*Omitidos*\n${saltados.map((d) => `· ${d}`).join('\n')}` : '') +
      `\n\n_En lista negra (${anotadas} forma(s) anotadas). Si vuelven a entrar, se les echa solo._`);
}

// ─── !purgeall — VACIAR EL GRUPO ────────────────────────────────────────────
//
// Saca y veta a TODO el mundo en el grupo donde se escribe. Es el comando más
// destructivo del bot, por encima de *!purge*: aquel toca los números que le
// escriban, este toca a todos los que hay.
//
// NO SE PUEDE DESHACER de forma cómoda. La lista negra es global y permanente,
// así que después de esto cada persona hay que sacarla a mano con *!unban*, una
// por una, y volver a invitarla. Es un botón de quemar el grupo, y está escrito
// como tal.
//
// LAS GUARDAS, Y POR QUÉ CADA UNA:
//
//   · SOLO EL OWNER PRINCIPAL. Ni el tier owner entero. Un co-owner que se
//     enfada no puede vaciar el grupo.
//   · SILENCIO A QUIEN NO LO ES. Igual que *!p* y *!purge*: contestar "no
//     tienes permiso" es confirmar que el comando existe.
//   · CONFIRMACIÓN CON CÓDIGO. No basta con repetirlo: la segunda vez hay que
//     escribir cuatro dígitos que salen en el primer mensaje. Así ni un
//     *!purgeall* mandado dos veces sin querer, ni uno copiado de más arriba en
//     el chat, llegan a ejecutarse. Caduca en un minuto.
//   · NUNCA AL BOT, NI AL TIER OWNER, NI AL GUARDIÁN. El guardián es el que
//     repone el admin del bot: barrerlo aquí sería desarmar la única defensa
//     que tiene el bot mientras se vacía el grupo.
//   · POR TANDAS Y CON PAUSA. Expulsar a cien personas de golpe es la ráfaga
//     que WhatsApp corta con rate-overlimit, y cortada a mitad deja el trabajo
//     a medias sin decirlo.
//
// El veto es global (la lista negra lo es), pero la expulsión es SOLO de este
// grupo: nadie ha pedido barrer los demás, y este comando ya hace bastante.

// Confirmaciones a la espera, por grupo. En memoria a propósito: si el bot se
// reinicia entre el aviso y la confirmación, la confirmación se pierde. Es la
// dirección segura del fallo.
const purgeallPendiente = new Map();
const PURGEALL_VIGENCIA = 60 * 1000;

async function cmdPurgeAll(sock, msg, args, groupMeta) {
  const jid = msg.key.remoteJid;
  const sender = getSender(msg);

  // Silencio, no negativa. Este comando no puede saber nadie que existe.
  if (!isMainOwner(sender, msg.key.fromMe, groupMeta)) return;
  const decir = respuestaOculta(sock, msg, groupMeta);
  if (!jid.endsWith('@g.us')) return decir('Eso se escribe en el grupo que quieras vaciar: *!purgeall*.');

  const meta = groupMeta;
  if (!meta?.participants?.length) {
    return decir(`No he podido leer la lista de miembros de ${nombreDe(meta)}. Repítelo.`);
  }
  if (!isBotAdmin(sock, meta)) {
    return decir(`En ${nombreDe(meta)} no soy admin. Así no puedo sacar a nadie.`);
  }

  // A QUIÉN NO SE TOCA: el bot, el tier dueño y el guardián (`esGuardian` cruza
  // el 9 de móvil argentino; comparando cadenas se colaba, y barrer al guardián
  // es quedarse sin la defensa del admin en mitad de un vaciado).
  const digitos = (x) => String(x || '').split('@')[0].split(':')[0].replace(/\D/g, '');
  const intocable = (p) => [p.id, p.lid, p.phoneNumber].filter(Boolean)
    .some((f) => isBotJid(sock, f) || isOwner(f, false, meta) || esGuardian(f, meta));

  const objetivos = meta.participants.filter((p) => p?.id && !intocable(p));

  if (!objetivos.length) {
    return decir(`En ${nombreDe(meta)} no queda nadie a quien sacar.`);
  }

  // ─── Segundo paso: el código ───
  const codigo = String(args?.[0] || '').replace(/\D/g, '');
  const pendiente = purgeallPendiente.get(jid);
  const vigente = pendiente && Date.now() - pendiente.ts < PURGEALL_VIGENCIA;

  if (!codigo || !vigente || codigo !== pendiente.codigo) {
    const nuevo = String(Math.floor(1000 + Math.random() * 9000));
    purgeallPendiente.set(jid, { codigo: nuevo, ts: Date.now(), quien: bareJid(sender) });
    const caducado = codigo && pendiente && !vigente ? '\n_El código anterior había caducado._' : '';
    const fallado = codigo && vigente && codigo !== pendiente.codigo ? '\n_Ese código no es._' : '';
    return decir(`*VACIAR EL GRUPO*\n\n` +
      `Voy a sacar y vetar a *${objetivos.length}* persona(s) de ${nombreDe(meta)}. Se salvan ` +
      `el bot${config.guardian ? ', el guardián' : ''} y los admins premium.\n\n` +
      `El veto es *global y permanente*: para revertirlo hay que desbanear a ` +
      `cada uno a mano.\n\n` +
      `Si es lo que quieres, escribe en ese grupo:\n*!purgeall ${nuevo}*\n\n` +
      `_Caduca en un minuto._${caducado}${fallado}`);
  }

  purgeallPendiente.delete(jid);

  await decir(`*VACIANDO EL GRUPO*\n\n${objetivos.length} persona(s) de ${nombreDe(meta)}. Esto tarda un poco.`);

  // El veto ANTES de expulsar. Si la ráfaga de expulsiones la corta WhatsApp a
  // mitad, quien ya está vetado no puede volver a entrar con el enlace; al
  // revés, se quedaría fuera y sin vetar, que es el peor de los dos estados.
  let vetados = 0;
  for (const p of objetivos) {
    const formas = [p.id, p.lid, p.phoneNumber].filter(Boolean);
    vetados += await _banAccount(formas, 'purgeall', bareJid(sender));
  }

  // Todos a la vez, como orden del dueño (ver ORDEN arriba).
  let fuera = 0;
  let quedan = 0;
  const fallidos = [];
  {
    const r = await aplicarParticipantes(sock, jid, objetivos.map((p) => p.id), 'remove', meta, { orden: true });
    if (r.error && esTopeError(r.error)) quedan = objetivos.length;
    fuera += r.ok.length;
    if (!quedan) for (const f of r.fallidos) fallidos.push(f.jid);
  }

  logger.warn(`purgeall en ${jid}: ${fuera}/${objetivos.length} fuera, ${vetados} formas vetadas`);

  return decir({
    text:
      `*GRUPO VACIADO*\n\n` +
      `Fuera: *${fuera}* de ${objetivos.length}\n` +
      `Vetadas: *${vetados}* forma(s) de cuenta\n` +
      (quedan ? `Salen en los próximos repasos: *${quedan}*. El número tiene un tope de expulsiones por hora; ya están vetados y el bot los va sacando solo.\n` : '') +
      (fallidos.length ? `\nNo pude sacar a ${fallidos.length}: ${fallidos.slice(0, 10).map((j) => `@${digitos(j)}`).join(', ')}${fallidos.length > 10 ? '…' : ''}\n_Suele ser quien creó el grupo: a ese no lo puede echar nadie._\n` : '') +
      `\n_El veto es global. Para readmitir a alguien: *!unban* su número._`,
    mentions: fallidos.slice(0, 10),
  });
}

module.exports = { cmdPurgaNumero, cmdPurge, cmdPurgeAll, extractNumbers, avisoDePurge, avisoDeVeto, _conBanlist, _purgeallPendiente: purgeallPendiente, _barrerGrupos: barrerGrupos };
