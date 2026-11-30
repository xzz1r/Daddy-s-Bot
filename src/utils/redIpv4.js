'use strict';

// ─── POR IPV4, Y CON TIEMPO PARA CONECTAR (29 nov) ──────────────────────────
//
// El bot se desvinculó y no había forma de volver a vincularlo: cada conexión
// con WhatsApp moría al momento con «408 WebSocket Error ()», y el guardián,
// en la misma máquina, a ratos perdía fotos con «fetch failed». El mensaje
// vacío es la firma de Node cuando prueba IPv6 e IPv4 a la vez (happy
// eyeballs) y fallan las dos: la VPS no tiene salida por IPv6 (`curl -6` da
// 000) y a IPv4 le da solo 250 ms para conectar, que en esta máquina no
// siempre llegan. Se sale siempre por IPv4 primero, y si se prueba más de una
// dirección, cada una tiene 2,5 s. RED_IPV6=1 en el .env lo deja como estaba.
const dns = require('dns');
const net = require('net');

function salirPorIpv4(env = process.env) {
  if (String(env.RED_IPV6 || '') === '1') return false;
  try { dns.setDefaultResultOrder('ipv4first'); } catch { /* Node viejo */ }
  try { net.setDefaultAutoSelectFamilyAttemptTimeout?.(2500); } catch { /* Node viejo */ }
  return true;
}

module.exports = { salirPorIpv4 };
