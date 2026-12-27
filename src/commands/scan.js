const { isOwner, isMainOwner, isGroupAdmin, getSender, bareJid, fetchPfpUrl, esFotoRestringida } = require('../utils/wa');
const { businessEvidence } = require('../utils/businessCheck');
const { getMemberFacts } = require('../utils/nickStore');
const { withTimeout } = require('../utils/helpers');
const { PERFIL_NORMAL_VALE_MS } = require('../utils/antilink');
const { SOLO_ADMINS, SOLO_GRUPOS } = require('../data/avisos');
const { aviso } = require('../utils/helpers');

const PFP_CONCURRENCY = 8;
const PFP_TIMEOUT_MS  = 3500;

// Estado de la foto de perfil: 'si' | 'no' | 'privacidad' | 'error'.
//
// Antes esto devolvía un booleano y cualquier fallo —privacidad, timeout, red—
// se contaba como "no tiene foto". Con eso !scan y !antifoto daban cifras
// distintas sobre el MISMO grupo en el mismo minuto. Se clasifica igual que en
// !antifoto: el código real viaja en err.data, porque Baileys lanza los errores
// IQ como Boom y ahí err.output.statusCode es siempre 500.
async function pfpEstado(sock, jid) {
  try {
    const url = await fetchPfpUrl(sock, jid, 'image', 1, { fondo: true });
    return (typeof url === 'string' && url) ? 'si' : 'no';
  } catch (err) {
    if (err?.restringida || esFotoRestringida(err)) return 'privacidad';
    return 'error';
  }
}

async function cmdScan(sock, msg, groupMeta) {
  const jid = msg.key.remoteJid;
  if (!jid.endsWith('@g.us')) {
    return sock.sendMessage(jid, { text: aviso(SOLO_GRUPOS, jid, 'grupos') }, { quoted: msg });
  }

  const sender = getSender(msg);
  const canUse = isOwner(sender, msg.key.fromMe, groupMeta)
    || isGroupAdmin(sender, msg.key.fromMe, groupMeta);
  if (!canUse) {
    return sock.sendMessage(jid, { text: aviso(SOLO_ADMINS, jid, 'admins') }, { quoted: msg });
  }

  const participants = groupMeta?.participants || [];
  if (participants.length === 0) {
    return sock.sendMessage(jid, { text: 'No se pudo obtener la lista de miembros.' }, { quoted: msg });
  }

  // Split into phone-JIDs (scannable) and LID-only (number hidden by WA privacy).
  const phoneJids = [];
  const lidOnly   = [];
  const phoneToId = new Map(); // phoneJid -> participant.id, para mencionar por id
                               // (el mention por id sí renderiza el nombre en grupos LID)
  let sinMirar = 0;            // líneas del dueño: ni se miran ni se nota

  for (const p of participants) {
    // El owner principal nunca se escanea ni se marca como sospechoso: se
    // excluye antes de clasificarlo, así no aparece en Business, "sin foto",
    // LID ni en las menciones del reporte. Tampoco se anuncia que falte
    // nadie en el total: ese "(sin contar al owner)" delataba el rango.
    //
    // Y SE LE CUENTA (27 dic). «Escaneando 40 miembros» y debajo «Total: 38»:
    // no decía quién faltaba, pero sí que el bot se guarda a dos. Van en el
    // total como dos cuentas más con número y foto, que es como si nada.
    //
    // Basta UNA comprobación: isMainOwner ya resuelve al participante en la
    // metadata y prueba todas sus formas (id, lid, teléfono) de una pasada.
    // Llamarlo tres veces por miembro solo repetía el mismo trabajo.
    if (isMainOwner(p.id, false, groupMeta)) { sinMirar++; continue; }
    const id    = bareJid(p.id);
    const phone = p.phoneNumber ? bareJid(p.phoneNumber) : null;
    const resolved = (phone && phone.endsWith('@s.whatsapp.net'))
      ? phone
      : id.endsWith('@s.whatsapp.net') ? id : null;

    if (resolved) {
      phoneJids.push(resolved);
      phoneToId.set(resolved, id);
    } else {
      lidOnly.push(id);
    }
  }

  sock.sendMessage(jid, {
    text: `Escaneando ${participants.length} miembros…`,
  }, { quoted: msg }).catch(() => {});

  // ── Business account check (con EVIDENCIA: qué campo lo marca) ─────────────
  // bizMap solo contiene los detectados como Business, mapeados a los campos
  // reales que lo delatan (categoría, email, web, dirección, horario...). Así el
  // reporte muestra el PORQUÉ de cada marca y se puede ver si es un falso positivo.
  const bizMap = new Map(); // jid -> fields[]
  // Los que no se pudieron comprobar (la consulta no contestó o se gastó el
  // tope de consultas, ver utils/ritmo.js). Antes desaparecían del informe y
  // quien lo leía los daba por revisados.
  const bizSinSaber = new Set();
  const pfpMap = new Map();
  const BIZ_CONC = 6;

  // *!scan* Y *!antiempresa scan* TIENEN QUE VER LO MISMO.
  //
  // Aqui solo se consultaba el perfil, y solo de los que tienen telefono. El
  // otro acepta ademas el hecho YA COMPROBADO —su perfil de empresa, mirado
  // este mes— y mira tambien a los que llegan solo como @lid.
  //
  // Resultado: mismo grupo, mismo minuto, dos listas distintas. Y como el purge
  // expulsa la lista del otro, el admin que corria *!scan* veia un numero y la
  // purga hacia otra cosa. Ya paso con *!antifoto* y quedo documentado; aqui
  // seguia abierto.
  //
  // La prueba observada va primero porque es gratis: esta en disco y no gasta
  // una consulta de red.
  const pasadaBiz = async () => {
    // Lo apuntado este mes: el nombre verificado de sus mensajes o su perfil
    // (ver businessCheck.js).
    const porFacts = async (id, phone) => {
      const f = await getMemberFacts([id, phone].filter(Boolean)).catch(() => null);
      return f?.empresa ? f.empresa.campos : null;
    };
    // Y LO YA COMPROBADO COMO NORMAL ESTA SEMANA NO SE VUELVE A PREGUNTAR (1
    // nov). Cada *!scan* consultaba el grupo entero, una por una: en uno de
    // trescientos son trescientas consultas de perfil, y repetirlo es
    // exactamente lo que hace un raspador.
    const yaNormal = async (id, phone) => {
      const f = await getMemberFacts([id, phone].filter(Boolean)).catch(() => null);
      return Boolean(!f?.empresa && f?.normal && Date.now() - f.normal < PERFIL_NORMAL_VALE_MS);
    };
    for (let i = 0; i < phoneJids.length; i += BIZ_CONC) {
      const chunk = phoneJids.slice(i, i + BIZ_CONC);
      const results = await Promise.all(chunk.map(async j => {
        const observado = await porFacts(phoneToId.get(j), j);
        if (observado) return [j, { estado: 'biz', fields: observado }];
        if (await yaNormal(phoneToId.get(j), j)) return [j, { estado: 'personal', fields: [] }];
        const ev = await businessEvidence(sock, j, { fondo: true }).catch(() => ({ estado: 'desconocido', fields: [] }));
        return [j, ev];
      }));
      for (const [j, ev] of results) {
        if (ev.estado === 'biz') bizMap.set(j, ev.fields);
        else if (ev.estado === 'desconocido') bizSinSaber.add(j);
      }
    }
    // Los que solo tienen @lid: la consulta de perfil no los acepta, pero el
    // hecho observado si. Sin esto quedaban fuera del recuento sin decirlo.
    const resLid = await Promise.all(lidOnly.map(async id => [id, await porFacts(id, null)]));
    for (const [id, campos] of resLid) if (campos) bizMap.set(id, campos);
  };

  const pasadaFoto = async () => {
    for (let i = 0; i < phoneJids.length; i += PFP_CONCURRENCY) {
      const chunk = phoneJids.slice(i, i + PFP_CONCURRENCY);
      const results = await Promise.all(
        chunk.map(j => withTimeout(pfpEstado(sock, j), PFP_TIMEOUT_MS, 'error').then(v => [j, v]))
      );
      for (const [j, v] of results) pfpMap.set(j, v);
    }
  };

  // Las dos pasadas son independientes y pegan a APIs distintas: en serie el
  // comando tardaba la suma de ambas sin ningún motivo.
  await Promise.all([pasadaBiz(), pasadaFoto()]);

  const bizCount   = bizMap.size;
  const noPfp      = phoneJids.filter(j => pfpMap.get(j) === 'no').length;
  const privacidad = phoneJids.filter(j => pfpMap.get(j) === 'privacidad').length;
  const timedOut   = phoneJids.filter(j => pfpMap.get(j) === 'error').length;

  // ── Compose report ────────────────────────────────────────────────────────
  let text = `*ESCANEO DE GRUPO*\n\n`;

  // Las cifras suman: el total es el del grupo y las líneas del dueño están en
  // los que enseñan el número (ver arriba).
  const visibles = phoneJids.length + sinMirar;
  const escaneados = visibles + lidOnly.length;
  text += `Total miembros: *${escaneados}*`;
  text += `\n`;
  text += `Número visible: *${visibles}*\n`;
  if (lidOnly.length > 0)
    text += `Número oculto: *${lidOnly.length}*\n`;
  text += `\n`;

  // Business accounts — individually listed with mention
  if (bizCount > 0) {
    const bizLines = [...bizMap.entries()]
      .map(([j, fields]) => `• @${(phoneToId.get(j) || j).split('@')[0]} — ${fields.join(', ')}`);
    text += `*Cuentas Business (${bizCount}):*\n${bizLines.join('\n')}\n\n`;
  }

  // "Sin foto" va como cifra, no como lista: expulsar por esto es cosa de
  // *!antifoto*, que además usa exactamente la misma clasificación, así que los
  // dos comandos ya no pueden contradecirse.
  if (bizSinSaber.size > 0) {
    text += `Sin comprobar si son Business: *${bizSinSaber.size}* _(no contestó o se llegó al tope de consultas; vuelve a mirar más tarde)_\n\n`;
  }
  text += `Sin foto: *${noPfp}* de ${visibles}\n`;
  if (privacidad > 0) text += `Foto oculta por privacidad: *${privacidad}* _(no se puede saber)_\n`;
  if (timedOut > 0) text += `Sin respuesta: *${timedOut}*\n`;

  // LID detail
  if (lidOnly.length > 0) {
    text += `\n*Número oculto* — ${lidOnly.length} miembro${lidOnly.length > 1 ? 's' : ''} con privacidad de número activa. No se ${lidOnly.length > 1 ? 'les' : 'le'} puede escanear.\n`;
  }

  // Verdict
  if (bizCount === 0 && lidOnly.length === 0 && bizSinSaber.size === 0 && timedOut === 0) {
    text += `\nSin señales destacadas.`;
  } else {
    text += `\n_Revisión manual recomendada para los marcados._`;
  }

  const mentions = [...bizMap.keys()].map(j => phoneToId.get(j) || j);
  await sock.sendMessage(jid, { text, mentions }, { quoted: msg });
}

module.exports = { cmdScan };
