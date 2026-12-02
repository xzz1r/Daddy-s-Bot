#!/usr/bin/env node
'use strict';

// VACIAR UN CHAT EN EL TELÉFONO DEL BOT (29 nov). El dueño vacía los chats del
// número del bot de vez en cuando para que no ocupen, y *!k número* tiene que
// mandar solo lo que siga en ese chat: «si se ha borrado en su chat, fuera».
// El teléfono avisa a los dispositivos vinculados con una acción `clearChat`,
// y Baileys la descodifica y la tira (processSyncAction no la trata). Este
// parche la convierte en el evento `chats.vaciado { jid, hasta }`. Se aplica tras cada npm install (actualizar.sh corre todos los
// scripts/parche-baileys-*.js). Un argumento cambia el fichero (para la capa).

const fs = require('fs');
const path = require('path');

const f = process.argv[2] || path.join(__dirname, '../node_modules/@whiskeysockets/baileys/lib/Utils/chat-utils.js');
let s;
try { s = fs.readFileSync(f, 'utf8'); } catch (e) {
  console.log(`  · no pude leer baileys (${e.message})`);
  process.exit(0);
}
// V2 (2 dic): el aviso va como `chats.vaciado`, un evento que Baileys no
// junta. El de antes (`messages.delete { jid, all }`) lo tiraba su búfer de
// eventos cuando llegaba junto a otros («TODO: add support»), y eso es lo
// normal al sincronizar: el vaciado se perdía. Si encuentra el de antes, lo
// cambia.
const MARCA = '/* daddy: clearChat v2 */';
if (s.includes(MARCA)) process.exit(0);
const VIEJO = /    else if \(action\?\.clearChatAction \|\| type === 'clearChat'\) \{ \/\* daddy: clearChat \*\/\n[\s\S]*?\n    \}\n(?=    else if \(action\?\.deleteChatAction)/;
s = s.replace(VIEJO, '');
const ancla = "    else if (action?.deleteChatAction || type === 'deleteChat') {";
if (!s.includes(ancla)) {
  console.log('  · baileys ya no trata deleteChat como antes; no parcheo el vaciado de chats');
  process.exit(0);
}
const nuevo = `    else if (action?.clearChatAction || type === 'clearChat') { ${MARCA}
        if (!isInitialSync) {
            const hasta = Number(toNumber(action?.clearChatAction?.messageRange?.lastMessageTimestamp || 0)) || 0;
            ev.emit('chats.vaciado', { jid: id, hasta });
        }
    }
`;
fs.writeFileSync(f, s.replace(ancla, nuevo + ancla));
console.log('  · baileys: vaciar un chat en el teléfono llega al bot');
