#!/usr/bin/env node
'use strict';

// VACIAR UN CHAT EN EL TELÉFONO DEL BOT (29 nov). El dueño vacía los chats del
// número del bot de vez en cuando para que no ocupen, y *!k número* tiene que
// mandar solo lo que siga en ese chat: «si se ha borrado en su chat, fuera».
// El teléfono avisa a los dispositivos vinculados con una acción `clearChat`,
// y Baileys la descodifica y la tira (processSyncAction no la trata). Este
// parche la convierte en `messages.delete { jid, all: true, hasta }`, el
// evento que Baileys ya define para «se borró todo el chat», con hasta qué
// momento. Se aplica tras cada npm install (actualizar.sh corre todos los
// scripts/parche-baileys-*.js). Un argumento cambia el fichero (para la capa).

const fs = require('fs');
const path = require('path');

const f = process.argv[2] || path.join(__dirname, '../node_modules/@whiskeysockets/baileys/lib/Utils/chat-utils.js');
let s;
try { s = fs.readFileSync(f, 'utf8'); } catch (e) {
  console.log(`  · no pude leer baileys (${e.message})`);
  process.exit(0);
}
const MARCA = '/* daddy: clearChat */';
if (s.includes(MARCA)) process.exit(0);
const ancla = "    else if (action?.deleteChatAction || type === 'deleteChat') {";
if (!s.includes(ancla)) {
  console.log('  · baileys ya no trata deleteChat como antes; no parcheo el vaciado de chats');
  process.exit(0);
}
const nuevo = `    else if (action?.clearChatAction || type === 'clearChat') { ${MARCA}
        if (!isInitialSync) {
            const hasta = Number(toNumber(action?.clearChatAction?.messageRange?.lastMessageTimestamp || 0)) || 0;
            ev.emit('messages.delete', { jid: id, all: true, hasta });
        }
    }
`;
fs.writeFileSync(f, s.replace(ancla, nuevo + ancla));
console.log('  · baileys: vaciar un chat en el teléfono llega al bot');
