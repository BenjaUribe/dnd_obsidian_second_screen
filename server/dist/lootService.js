"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.updateCharacterCurrenciesInFile = updateCharacterCurrenciesInFile;
exports.addItemToCharacterFile = addItemToCharacterFile;
exports.removeItemFromCharacterFile = removeItemFromCharacterFile;
exports.removeItemFromSessionLoot = removeItemFromSessionLoot;
exports.parseSessionCoins = parseSessionCoins;
exports.updateSessionCoinsLine = updateSessionCoinsLine;
const fs_1 = __importDefault(require("fs"));
function formatCurrenciesLine(c) {
    return `- **Monedas:** **PC:** ${c.pc} | **PP:** ${c.pp} | **PE:** ${c.pe} | **PO:** ${c.po} | **PPT:** ${c.ppt}`;
}
/**
 * Actualiza la línea `- **Monedas:** ...` dentro de la ficha `Personajes/*.md`
 */
function updateCharacterCurrenciesInFile(char, delta) {
    const raw = fs_1.default.readFileSync(char.filePath, 'utf-8');
    const next = {
        pc: Math.max(0, char.currencies.pc + (delta.pc || 0)),
        pp: Math.max(0, char.currencies.pp + (delta.pp || 0)),
        pe: Math.max(0, char.currencies.pe + (delta.pe || 0)),
        po: Math.max(0, char.currencies.po + (delta.po || 0)),
        ppt: Math.max(0, char.currencies.ppt + (delta.ppt || 0)),
    };
    const newLine = formatCurrenciesLine(next);
    const currencyRegex = /^-\s+\*\*Monedas:\*\*.*$/m;
    let updated = raw;
    if (currencyRegex.test(raw)) {
        updated = raw.replace(currencyRegex, newLine);
    }
    else if (/^##\s+🎒\s+Equipo y Riqueza/m.test(raw)) {
        updated = raw.replace(/^(##\s+🎒\s+Equipo y Riqueza[^\r\n]*\r?\n)/m, `$1\n${newLine}\n`);
    }
    else {
        updated = `${raw.trimEnd()}\n\n${newLine}\n`;
    }
    fs_1.default.writeFileSync(char.filePath, updated, 'utf-8');
    return next;
}
/**
 * Añade un ítem a `### Inventario` dentro de `Personajes/*.md`
 */
function addItemToCharacterFile(char, itemText) {
    const cleanItem = itemText.trim();
    if (!cleanItem)
        return;
    const raw = fs_1.default.readFileSync(char.filePath, 'utf-8');
    const lines = raw.split(/\r?\n/);
    const invIdx = lines.findIndex((l) => /^###\s+Inventario\b/i.test(l.trim()));
    if (invIdx !== -1) {
        let insertIdx = invIdx + 1;
        while (insertIdx < lines.length) {
            const t = lines[insertIdx].trim();
            if (/^#{1,3}\s+/.test(t) || t === '---')
                break;
            insertIdx++;
        }
        // Insertar justo después del último ítem de la lista
        let lastBulletIdx = invIdx;
        for (let i = invIdx + 1; i < insertIdx; i++) {
            if (/^\s*[-*]\s+/.test(lines[i])) {
                lastBulletIdx = i;
            }
        }
        lines.splice(lastBulletIdx + 1, 0, `- ${cleanItem}`);
        fs_1.default.writeFileSync(char.filePath, lines.join('\n'), 'utf-8');
        return;
    }
    const appended = `${raw.trimEnd()}\n\n### Inventario\n- ${cleanItem}\n`;
    fs_1.default.writeFileSync(char.filePath, appended, 'utf-8');
}
/**
 * Elimina un ítem de `### Inventario` dentro de `Personajes/*.md`
 */
function removeItemFromCharacterFile(char, itemText) {
    const target = itemText.trim().toLowerCase();
    if (!target)
        return false;
    const raw = fs_1.default.readFileSync(char.filePath, 'utf-8');
    const lines = raw.split(/\r?\n/);
    const invIdx = lines.findIndex((l) => /^###\s+Inventario\b/i.test(l.trim()));
    if (invIdx === -1)
        return false;
    for (let i = invIdx + 1; i < lines.length; i++) {
        const t = lines[i].trim();
        if (/^#{1,3}\s+/.test(t) || t === '---')
            break;
        if (/^\s*[-*]\s+/.test(lines[i])) {
            const content = t.replace(/^[-*]\s+/, '').trim().toLowerCase();
            if (content === target) {
                lines.splice(i, 1);
                fs_1.default.writeFileSync(char.filePath, lines.join('\n'), 'utf-8');
                return true;
            }
        }
    }
    return false;
}
/**
 * Elimina un ítem de la línea `- **Objetos:** ...` en `Sesiones/Sesion XX.md`
 */
function removeItemFromSessionLoot(session, itemText) {
    const target = itemText.trim().toLowerCase();
    if (!target)
        return false;
    const raw = fs_1.default.readFileSync(session.filePath, 'utf-8');
    const objRegex = /^-\s+\*\*Objetos:\*\*\s*(.+)$/m;
    const match = raw.match(objRegex);
    if (!match)
        return false;
    const remaining = session.discoveries.items.filter((it) => it.trim().toLowerCase() !== target);
    if (remaining.length === session.discoveries.items.length) {
        return false;
    }
    const nextLine = remaining.length > 0
        ? `- **Objetos:** ${remaining.join(', ')}`
        : '- **Objetos:** *Ninguno (repartido)*';
    const updated = raw.replace(objRegex, nextLine);
    fs_1.default.writeFileSync(session.filePath, updated, 'utf-8');
    return true;
}
/**
 * Parsea monedas de un string tipo `50 PO *(nota)*, 8 PP *(de Vard)*`
 */
function parseSessionCoins(coinsRaw) {
    const clean = coinsRaw.replace(/\*\([^)]*\)\*/g, '').replace(/\([^)]*\)/g, '');
    const result = { pc: 0, pp: 0, pe: 0, po: 0, ppt: 0 };
    const matches = clean.matchAll(/(\d+)\s*(PC|PP|PE|PO|PPT)\b/gi);
    for (const m of matches) {
        const amount = parseInt(m[1], 10);
        const unit = m[2].toLowerCase();
        result[unit] += amount;
    }
    return result;
}
/**
 * Descuenta monedas de `- **Monedas:** ...` en `Sesiones/Sesion XX.md`
 */
function updateSessionCoinsLine(session, nextCoins) {
    const raw = fs_1.default.readFileSync(session.filePath, 'utf-8');
    const coinsRegex = /^-\s+\*\*Monedas:\*\*.*$/m;
    if (!coinsRegex.test(raw))
        return;
    const parts = [];
    if (nextCoins.po > 0)
        parts.push(`${nextCoins.po} PO`);
    if (nextCoins.ppt > 0)
        parts.push(`${nextCoins.ppt} PPT`);
    if (nextCoins.pe > 0)
        parts.push(`${nextCoins.pe} PE`);
    if (nextCoins.pp > 0)
        parts.push(`${nextCoins.pp} PP`);
    if (nextCoins.pc > 0)
        parts.push(`${nextCoins.pc} PC`);
    const nextLine = parts.length > 0
        ? `- **Monedas:** ${parts.join(', ')}`
        : '- **Monedas:** *Repartidas*';
    const updated = raw.replace(coinsRegex, nextLine);
    fs_1.default.writeFileSync(session.filePath, updated, 'utf-8');
}
