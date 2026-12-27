// !vault — la caja donde se guarda el aura para que no la puedan robar.
//
// Tres formas de usarla, todas con nombre propio porque nadie escribe un
// subcomando cuando lo que piensa es un verbo:
//
//   !vault             ver lo que tienes dentro
//   !lock <cantidad>   meterlo (con comisión al bote y enfriamiento)
//   !unlock <cantidad> sacarlo (con comisión al bote)
//
// !safe y !stash valen igual.
//
// LAS COMISIONES VAN AL BOTE, no se destruyen. Si se evaporasen, cada uso de la caja
// encogería la economía del grupo un poco, y a los meses eso se nota en el
// ranking sin que nadie sepa por qué. Yendo al bote, el aura sigue en el grupo
// y encima engorda el premio de !asalto: lo que uno paga por esconderse acaba
// siendo el botín de otro.
const { verCaja, esperaCaja, meterEnCaja, sacarDeCaja, getAura, flushAura } = require('../utils/auraStore');
const { aportarAlBote } = require('../utils/roboStore');
const { CAJA, comisionCaja } = require('../utils/economia');
const { getSender } = require('../utils/wa');
const { pickFresh, fmt, aviso, parseCantidad, resolverCantidad } = require('../utils/helpers');
const { SOLO_GRUPOS } = require('../data/avisos');
const { auraApagada, avisarApagada } = require('../utils/auraSwitch');
const RX = require('../data/vaultPhrases');
const logger = require('../utils/logger');


// La tercera copia del mismo reloj, y la unica que ponia espacios ("1 h 30
// min") mientras robo escribia "1h 30min". Ahora sale de utils/formatoJuego.js.
const { bloqueCooldown, tiempoRestante } = require('../utils/formatoJuego');
const duracion = tiempoRestante;

const frase = (pool, jid, clave, datos = {}) =>
  pickFresh(pool, `${jid}|vault|${clave}`)
    .replace(/%N/g, datos.N || '')
    .replace(/%C/g, datos.C === undefined ? '' : fmt(datos.C))
    .replace(/%Z/g, datos.Z === undefined ? '' : fmt(datos.Z))
    .replace(/%S/g, datos.S === undefined ? '' : fmt(datos.S));

const pct = (tasa) => Math.round(tasa * 100);

// Las comisiones al bote. Si falla, el aura ya se ha movido y la persona ya
// tiene lo suyo: se anota y se sigue. Perder la aportacion es un error menor;
// deshacer el movimiento entero por esto seria mucho peor.
//
// La caja vive en aura.json y el bote en robo.json, que se guarda antes: se
// vuelca el aura primero para que un corte no deje la comision en el bote y la
// caja sin descontar.
async function alBote(jid, comision) {
  if (!(comision > 0) || !(CAJA.alBote > 0)) return;
  await flushAura().catch(() => {});
  await aportarAlBote(jid, Math.round(comision * CAJA.alBote))
    .catch((e) => logger.warn(`vault: la comision no llego al bote: ${e.message}`));
}

// Los verbos. Se comparan aqui dentro y no solo en el dispatcher a proposito:
// ver el comentario del freno, mas abajo.
const METER = ['lock', 'stash', 'meter', 'guardar', 'esconder'];
const SACAR = ['unlock', 'sacar', 'abrir', 'recuperar'];

async function cmdVault(sock, msg, args, groupMeta) {
  const jid = msg.key.remoteJid;
  if (!require('../utils/oculto').enGrupoOSuyo(sock, msg)) {   // por privado, solo el dueño principal
    return sock.sendMessage(jid, { text: aviso(SOLO_GRUPOS, jid, 'grupos') }, { quoted: msg });
  }

  const sender = getSender(msg);
  const nm = `@${sender.split('@')[0]}`;
  const sub = String(args[0] || '').toLowerCase();

  // EL FRENO VA AQUI DENTRO, NO SOLO EN EL DISPATCHER, y este agujero era mio.
  //
  // El dispatcher congela por NOMBRE DE COMANDO: *!lock* y *!unlock* estan en
  // CMDS_AURA, *!vault* esta en SOLO_CONSULTA porque a secas solo mira. Pero
  // cmdVault acepta el verbo como subcomando, asi que con la economia apagada
  // *!vault lock 100* y *!safe unlock* movian saldo por la puerta de al lado.
  // Mirar la primera palabra no basta cuando la segunda tambien manda.
  //
  // Es exactamente el mismo caso que la tienda —*!tienda* enseña y
  // *!tienda socio* compra— y alli ya se resolvio poniendo el freno dentro.
  // Lo apliqué a la tienda y no a mi propio comando.
  if ((METER.includes(sub) || SACAR.includes(sub)) && auraApagada(jid)) {
    return avisarApagada(sock, jid, msg);
  }

  // ── METER ─────────────────────────────────────────────────────────────────
  if (METER.includes(sub)) {
    const saldo = await getAura(jid, sender);
    // Entiende "todo", "mitad", "50%" y la cifra a secas, igual que las
    // apuestas: obligar a escribir el número exacto era la mitad de los errores
    // de !dar antes de que existiera este ayudante.
    //
    // Sin cantidad, por defecto se guarda la mitad: es lo que hace alguien que
    // quiere protegerse sin quedarse sin nada con lo que jugar.
    const { stake: pedido } = resolverCantidad(parseCantidad(args.slice(1)), {
      max: saldo, suelo: CAJA.minimoGuardar, porDefecto: Math.round(saldo / 2),
    });
    const r = await meterEnCaja(jid, sender, pedido, { sinEspera: require('../utils/wa').sinEsperaAura(msg, groupMeta) });

    if (!r.ok) {
      if (r.motivo === 'enfriamiento') {
        return sock.sendMessage(jid, {
          // «TODAVÍA NO» no decia QUE estaba esperando, que es la mitad del
          // trabajo de la cabecera. Es la caja, y se dice.
          text: bloqueCooldown({ que: 'banco', frase: frase(RX.ENFRIAMIENTO, jid, 'frio'), queda: r.espera }),
        }, { quoted: msg });
      }
      if (r.motivo === 'lleno') {
        return sock.sendMessage(jid, {
          text: `*EL BANCO ESTÁ LLENO*\n${frase(RX.LLENO, jid, 'lleno')}\n` +
            `_Dentro hay *${fmt(r.dentro)}* y no cabe más de *${fmt(CAJA.capacidad)}*._`,
        }, { quoted: msg });
      }
      return sock.sendMessage(jid, {
        text: `*ESO NO SE GUARDA*\n${frase(RX.POCO, jid, 'poco')}\n` +
          `_El mínimo son *${fmt(CAJA.minimoGuardar)}* y tú tienes *${fmt(saldo)}*._`,
      }, { quoted: msg });
    }

    // Guardar ya no es gratis (dueño, 21 oct): la comision sale de lo que se
    // mete y va al bote, igual que la de sacar.
    await alBote(jid, r.comision);
    return sock.sendMessage(jid, {
      text: `*BAJO LLAVE*\n\n` +
        `${nm} guarda *${fmt(r.guardado)}* y entran *${fmt(r.entra)}*.\n` +
        `_La cerradura se queda *${fmt(r.comision)}* (${pct(CAJA.comisionGuardar)} %), que van al bote._\n` +
        `_Dentro *${fmt(r.dentro)}* · a la vista *${fmt(r.saldo)}*` +
        (r.hueco > 0 ? ` · cabe *${fmt(r.hueco)}* más_` : ` · el banco está lleno_`) + `\n\n` +
        frase(RX.GUARDADO, jid, 'ok', { N: nm, C: r.entra, Z: r.dentro, S: r.saldo }),
      mentions: [sender],
    }, { quoted: msg });
  }

  // ── SACAR ─────────────────────────────────────────────────────────────────
  if (SACAR.includes(sub)) {
    const dentro = await verCaja(jid, sender);
    if (dentro <= 0) {
      return sock.sendMessage(jid, {
        text: `*EL BANCO ESTÁ VACÍO*\n${frase(RX.VACIO, jid, 'vacio')}`,
      }, { quoted: msg });
    }
    // Sin cantidad se saca TODO: quien abre la caja a por su dinero no suele ir
    // a por la mitad.
    const { stake: pedido } = resolverCantidad(parseCantidad(args.slice(1)), {
      max: dentro, suelo: 1, porDefecto: dentro,
    });
    const r = await sacarDeCaja(jid, sender, pedido);

    if (!r.ok) {
      return sock.sendMessage(jid, {
        text: `*EL BANCO ESTÁ VACÍO*\n${frase(RX.VACIO, jid, 'vacio')}`,
      }, { quoted: msg });
    }

    await alBote(jid, r.comision);

    return sock.sendMessage(jid, {
      text: `*FUERA DEL BANCO*\n\n` +
        `${nm} saca *${fmt(r.sacado)}* y le llegan *${fmt(r.neto)}*.\n` +
        `_La cerradura se queda *${fmt(r.comision)}* (${pct(CAJA.comision)} %), que van al bote._\n` +
        `_Queda dentro *${fmt(r.dentro)}* · a la vista *${fmt(r.saldo)}*_\n\n` +
        frase(RX.SACADO, jid, 'ok', { N: nm, C: r.neto, Z: r.dentro, S: r.saldo }),
      mentions: [sender],
    }, { quoted: msg });
  }

  // ── VER LA CAJA ───────────────────────────────────────────────────────────
  const dentro = await verCaja(jid, sender);
  if (dentro <= 0) {
    return sock.sendMessage(jid, {
      text: `*TU BANCO*\n${frase(RX.VACIO, jid, 'vacio')}\n\n` +
        `_Se guarda con *!lock <cantidad>*, y la cerradura se queda un ${pct(CAJA.comisionGuardar)} %. Cabe hasta *${fmt(CAJA.capacidad)}*._`,
      mentions: [sender],
    }, { quoted: msg });
  }

  const saldo = await getAura(jid, sender);
  const espera = await esperaCaja(jid, sender);
  const coste = comisionCaja(dentro, CAJA.comision);

  return sock.sendMessage(jid, {
    text: `*TU BANCO*\n\n` +
      `Dentro: *${fmt(dentro)}* de *${fmt(CAJA.capacidad)}*\n` +
      `A la vista: *${fmt(saldo)}* — esto te lo roba cualquiera. El banco, solo un golpe maestro o un *!robarbanco*.\n\n` +
      `_Sacarlo todo costaría *${fmt(coste)}*. Guardar cuesta un ${pct(CAJA.comisionGuardar)} % y sacar un ${pct(CAJA.comision)} %, y todo va al bote._\n` +
      (espera > 0
        ? `_No puedes volver a guardar hasta dentro de *${duracion(espera)}*._`
        : `_Puedes guardar más cuando quieras._`),
    mentions: [sender],
  }, { quoted: msg });
}

module.exports = { cmdVault };
