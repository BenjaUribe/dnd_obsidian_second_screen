"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.adjustCharacterHpInFile = adjustCharacterHpInFile;
exports.toggleHeroicInspirationInFile = toggleHeroicInspirationInFile;
exports.setDeathSavesInFile = setDeathSavesInFile;
exports.toggleConditionInFile = toggleConditionInFile;
exports.setSpellSlotExpendedInFile = setSpellSlotExpendedInFile;
exports.applyShortRestToCharacterFile = applyShortRestToCharacterFile;
exports.applyLongRestToCharacterFile = applyLongRestToCharacterFile;
exports.appendSessionLiveLogEntry = appendSessionLiveLogEntry;
exports.resolveSkillOrAbilityModifier = resolveSkillOrAbilityModifier;
const fs_1 = __importDefault(require("fs"));
function setFrontmatterScalar(raw, key, value) {
    const fmMatch = raw.match(/^(---\r?\n)([\s\S]*?)(\r?\n---)/);
    if (!fmMatch)
        return raw;
    const body = fmMatch[2];
    const lineRegex = new RegExp(`^(${key}:\\s*)(.*)$`, 'm');
    let nextBody = body;
    if (lineRegex.test(body)) {
        nextBody = body.replace(lineRegex, `$1${value}`);
    }
    else {
        nextBody = `${body.trimEnd()}\n${key}: ${value}`;
    }
    return raw.replace(fmMatch[0], `${fmMatch[1]}${nextBody}${fmMatch[3]}`);
}
function setFrontmatterConditions(raw, conditions) {
    const fmMatch = raw.match(/^(---\r?\n)([\s\S]*?)(\r?\n---)/);
    if (!fmMatch)
        return raw;
    const formatted = conditions.length > 0
        ? `[${conditions.map((c) => `"${c.replace(/"/g, '\\"')}"`).join(', ')}]`
        : '[]';
    const body = fmMatch[2];
    const lineRegex = /^(estados:\s*)(.*)$/m;
    const nextBody = lineRegex.test(body)
        ? body.replace(lineRegex, `$1${formatted}`)
        : `${body.trimEnd()}\nestados: ${formatted}`;
    return raw.replace(fmMatch[0], `${fmMatch[1]}${nextBody}${fmMatch[3]}`);
}
function updateHpLine(raw, hpCurrent, hpMax, hpTemp) {
    let updated = setFrontmatterScalar(raw, 'hp_actual', hpCurrent);
    const hpRegex = /^(-\s+\*\*HP:\*\*)\s*\d+\s*\/\s*\d+.*$/m;
    if (hpRegex.test(updated)) {
        updated = updated.replace(hpRegex, `$1 ${hpCurrent}/${hpMax} *(Temp: ${hpTemp})*`);
    }
    return updated;
}
function updateConditionsLine(raw, conditions) {
    let updated = setFrontmatterConditions(raw, conditions);
    const label = conditions.length > 0 ? conditions.join(', ') : 'Ninguno';
    const condRegex = /^(-\s+\*\*Estados Activos:\*\*).*$/m;
    if (condRegex.test(updated)) {
        updated = updated.replace(condRegex, `$1 ${label}`);
    }
    return updated;
}
function updateDeathSavesLine(raw, successes, failures) {
    const mkMarks = (n) => [0, 1, 2].map((i) => (i < n ? '[x]' : '[ ]')).join(' ');
    const line = `- **Salvaciones contra Muerte:** Éxitos \`${mkMarks(successes)}\` | Fallos \`${mkMarks(failures)}\``;
    const dsRegex = /^-\s+\*\*Salvaciones contra Muerte:\*\*.*$/m;
    if (dsRegex.test(raw)) {
        return raw.replace(dsRegex, line);
    }
    return raw;
}
function adjustCharacterHpInFile(char, delta) {
    const raw = fs_1.default.readFileSync(char.filePath, 'utf-8');
    const hpBefore = char.hpCurrent;
    const hpAfter = Math.max(0, Math.min(char.hpMax, hpBefore + delta));
    const damageTaken = delta < 0 ? Math.max(0, hpBefore - hpAfter) : 0;
    let updated = updateHpLine(raw, hpAfter, char.hpMax, char.hpTemp);
    let nextConditions = [...char.conditions];
    if (hpAfter <= 0) {
        if (!nextConditions.some((c) => c.toLowerCase() === 'inconsciente')) {
            nextConditions.push('Inconsciente');
        }
    }
    else if (hpBefore <= 0 && hpAfter > 0) {
        nextConditions = nextConditions.filter((c) => c.toLowerCase() !== 'inconsciente');
        updated = updateDeathSavesLine(updated, 0, 0);
    }
    updated = updateConditionsLine(updated, nextConditions);
    fs_1.default.writeFileSync(char.filePath, updated, 'utf-8');
    const isConcentrating = char.conditions.some((c) => /concentraci[oó]n/i.test(c));
    const needsConcentrationCheck = isConcentrating && damageTaken > 0 && hpAfter > 0;
    const concentrationDc = Math.max(10, Math.floor(damageTaken / 2));
    return {
        hpBefore,
        hpAfter,
        damageTaken,
        needsConcentrationCheck,
        concentrationDc,
    };
}
function toggleHeroicInspirationInFile(char, active) {
    const next = typeof active === 'boolean' ? active : !char.heroicInspiration;
    const raw = fs_1.default.readFileSync(char.filePath, 'utf-8');
    const mark = next ? '[x]' : '[ ]';
    const inspRegex = /^(-\s+\*\*Inspiraci[oó]n Heroica:\*\*).*$/m;
    const updated = inspRegex.test(raw)
        ? raw.replace(inspRegex, `$1 ${mark}`)
        : raw;
    fs_1.default.writeFileSync(char.filePath, updated, 'utf-8');
    return next;
}
function setDeathSavesInFile(char, successes, failures) {
    const s = Math.max(0, Math.min(3, successes));
    const f = Math.max(0, Math.min(3, failures));
    const raw = fs_1.default.readFileSync(char.filePath, 'utf-8');
    const updated = updateDeathSavesLine(raw, s, f);
    fs_1.default.writeFileSync(char.filePath, updated, 'utf-8');
}
function toggleConditionInFile(char, condition, active) {
    const clean = condition.trim();
    if (!clean)
        return char.conditions;
    const exists = char.conditions.some((c) => c.toLowerCase() === clean.toLowerCase());
    const shouldAdd = typeof active === 'boolean' ? active : !exists;
    const nextConditions = shouldAdd
        ? exists
            ? [...char.conditions]
            : [...char.conditions, clean]
        : char.conditions.filter((c) => c.toLowerCase() !== clean.toLowerCase());
    const raw = fs_1.default.readFileSync(char.filePath, 'utf-8');
    const updated = updateConditionsLine(raw, nextConditions);
    fs_1.default.writeFileSync(char.filePath, updated, 'utf-8');
    return nextConditions;
}
function setSpellSlotExpendedInFile(char, level, expended) {
    const raw = fs_1.default.readFileSync(char.filePath, 'utf-8');
    const lines = raw.split(/\r?\n/);
    const rowRegex = new RegExp(`^\\|\\s*\\*{0,2}Nivel\\s+${level}\\*{0,2}\\s*\\|\\s*(\\d+)\\s*\\|\\s*(\\d+)\\s*\\|`, 'i');
    for (let i = 0; i < lines.length; i++) {
        const m = lines[i].match(rowRegex);
        if (m) {
            const total = parseInt(m[1], 10);
            const clamped = Math.max(0, Math.min(total, expended));
            lines[i] = lines[i].replace(rowRegex, `| **Nivel ${level}** | ${total} | ${clamped} |`);
            fs_1.default.writeFileSync(char.filePath, lines.join('\n'), 'utf-8');
            return;
        }
    }
}
function applyShortRestToCharacterFile(char, hitDiceSpent, hpHealed) {
    const raw = fs_1.default.readFileSync(char.filePath, 'utf-8');
    const hpAfter = Math.max(0, Math.min(char.hpMax, char.hpCurrent + Math.max(0, hpHealed)));
    let updated = updateHpLine(raw, hpAfter, char.hpMax, char.hpTemp);
    if (hpAfter > 0 && char.hpCurrent <= 0) {
        const nextConds = char.conditions.filter((c) => c.toLowerCase() !== 'inconsciente');
        updated = updateConditionsLine(updated, nextConds);
        updated = updateDeathSavesLine(updated, 0, 0);
    }
    // Actualizar Dados de Golpe: ej. `1/1 (1d8)` -> `0/1 (1d8)`
    const hdMatch = char.hitDice.match(/(\d+)\s*\/\s*(\d+)(.*)/);
    if (hdMatch && hitDiceSpent > 0) {
        const currHd = parseInt(hdMatch[1], 10);
        const maxHd = parseInt(hdMatch[2], 10);
        const suffix = hdMatch[3] || '';
        const nextHd = Math.max(0, currHd - hitDiceSpent);
        const hdRegex = /^(-\s+\*\*Dados de Golpe:\*\*).*$/m;
        if (hdRegex.test(updated)) {
            updated = updated.replace(hdRegex, `$1 ${nextHd}/${maxHd}${suffix}`);
        }
    }
    fs_1.default.writeFileSync(char.filePath, updated, 'utf-8');
}
function applyLongRestToCharacterFile(char) {
    let updated = fs_1.default.readFileSync(char.filePath, 'utf-8');
    // 1. Restaurar HP al máximo
    updated = updateHpLine(updated, char.hpMax, char.hpMax, 0);
    // 2. Limpiar salvaciones de muerte e Inconsciente
    updated = updateDeathSavesLine(updated, 0, 0);
    if (char.hpMax > 0) {
        const nextConds = char.conditions.filter((c) => c.toLowerCase() !== 'inconsciente');
        updated = updateConditionsLine(updated, nextConds);
    }
    // 3. Recuperar al menos la mitad del total de Dados de Golpe
    const hdMatch = char.hitDice.match(/(\d+)\s*\/\s*(\d+)(.*)/);
    if (hdMatch) {
        const currHd = parseInt(hdMatch[1], 10);
        const maxHd = parseInt(hdMatch[2], 10);
        const suffix = hdMatch[3] || '';
        const recovered = Math.max(1, Math.floor(maxHd / 2));
        const nextHd = Math.min(maxHd, currHd + recovered);
        const hdRegex = /^(-\s+\*\*Dados de Golpe:\*\*).*$/m;
        if (hdRegex.test(updated)) {
            updated = updated.replace(hdRegex, `$1 ${nextHd}/${maxHd}${suffix}`);
        }
    }
    // 4. Restaurar todos los espacios de conjuro (gastados -> 0)
    const lines = updated.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
        lines[i] = lines[i].replace(/^(\|\s*\*{0,2}Nivel\s+\d+\*{0,2}\s*\|\s*\d+\s*\|\s*)\d+(\s*\|)/i, '$10$2');
    }
    updated = lines.join('\n');
    fs_1.default.writeFileSync(char.filePath, updated, 'utf-8');
}
/**
 * Añade una entrada al bloque `## 📜 Registro en Vivo` de la sesión activa en Obsidian
 */
function appendSessionLiveLogEntry(session, tagLabel, text) {
    if (!session || !session.filePath || !fs_1.default.existsSync(session.filePath)) {
        return false;
    }
    const cleanText = text.trim();
    if (!cleanText)
        return false;
    const raw = fs_1.default.readFileSync(session.filePath, 'utf-8');
    const lines = raw.split(/\r?\n/);
    const feedIdx = lines.findIndex((l) => /^##\s+(?:📜\s+)?Registro en Vivo\b/i.test(l.trim()));
    const bulletLine = `- **[${tagLabel}]**: ${cleanText}`;
    if (feedIdx !== -1) {
        let sectionEnd = feedIdx + 1;
        while (sectionEnd < lines.length) {
            const t = lines[sectionEnd].trim();
            if (/^##\s+/.test(t) || t === '---')
                break;
            sectionEnd++;
        }
        let lastBulletIdx = feedIdx;
        for (let i = feedIdx + 1; i < sectionEnd; i++) {
            if (/^\s*[-*]\s+/.test(lines[i])) {
                lastBulletIdx = i;
            }
        }
        lines.splice(lastBulletIdx + 1, 0, bulletLine);
        fs_1.default.writeFileSync(session.filePath, lines.join('\n'), 'utf-8');
        return true;
    }
    const appended = `${raw.trimEnd()}\n\n## 📜 Registro en Vivo\n${bulletLine}\n`;
    fs_1.default.writeFileSync(session.filePath, appended, 'utf-8');
    return true;
}
function normalizeToken(s) {
    return s
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim();
}
/**
 * Calcula el modificador de una habilidad, salvación, ataque o característica a partir de la ficha del PJ
 */
function resolveSkillOrAbilityModifier(char, skillOrAbility) {
    const norm = normalizeToken(skillOrAbility);
    if (!norm)
        return 0;
    // 1. Si es salvación explícita ("Salvación de Destreza", "Salv. CON", etc.)
    if (norm.includes('salvacion') || norm.includes('salv.')) {
        for (const st of char.savingThrows) {
            const stNorm = normalizeToken(st);
            const numMatch = st.match(/([+-]\s*\d+)/);
            if (!numMatch)
                continue;
            const val = parseInt(numMatch[1].replace(/\s+/g, ''), 10);
            if ((norm.includes('fuerza') && (stNorm.includes('fuerza') || stNorm.includes('str') || stNorm.includes('fue'))) ||
                (norm.includes('destreza') && (stNorm.includes('destreza') || stNorm.includes('dex') || stNorm.includes('des'))) ||
                (norm.includes('constitucion') && (stNorm.includes('constitucion') || stNorm.includes('con'))) ||
                (norm.includes('inteligencia') && (stNorm.includes('inteligencia') || stNorm.includes('int'))) ||
                (norm.includes('sabiduria') && (stNorm.includes('sabiduria') || stNorm.includes('wis') || stNorm.includes('sab'))) ||
                (norm.includes('carisma') && (stNorm.includes('carisma') || stNorm.includes('cha') || stNorm.includes('car')))) {
                return val;
            }
        }
    }
    // 2. Buscar coincidencia en la lista de habilidades de la ficha (ej. "Percepción +5", "Sigilo +4")
    for (const sk of char.skills) {
        const skClean = sk.replace(/\u2212/g, '-');
        const skNorm = normalizeToken(skClean);
        const labelPart = skNorm.split(/[:+-]/)[0].trim();
        if (labelPart &&
            (norm.includes(labelPart) || labelPart.includes(norm))) {
            const numMatch = skClean.match(/([+-]\s*\d+)/);
            if (numMatch) {
                return parseInt(numMatch[1].replace(/\s+/g, ''), 10);
            }
        }
    }
    // 3. Buscar coincidencia en ataques (ej. "Ataque con Bastón", "Rayo de escarcha")
    if (norm.includes('ataque') || norm.includes('impactar')) {
        for (const atk of char.attacks) {
            const atkNorm = normalizeToken(atk);
            const numMatch = atk.match(/([+-]\s*\d+)\s*(?:a\s+impactar|para\s+impactar|ataque)?/i);
            if (numMatch) {
                const atkName = atkNorm.split(':')[0].trim();
                if (atkName && norm.includes(atkName)) {
                    return parseInt(numMatch[1].replace(/\s+/g, ''), 10);
                }
            }
        }
        if (char.spellcasting?.attackBonus) {
            const spMatch = char.spellcasting.attackBonus.match(/([+-]?\d+)/);
            if (spMatch && (norm.includes('conjuro') || norm.includes('hechizo'))) {
                return parseInt(spMatch[1], 10);
            }
        }
    }
    // 4. Mapeo estándar D&D 5e de habilidades y características a los 6 atributos base
    if (norm.includes('fuerza') ||
        norm === 'str' ||
        norm === 'fue' ||
        norm.includes('atletismo')) {
        return char.attributes.STR.modifier;
    }
    if (norm.includes('destreza') ||
        norm === 'dex' ||
        norm === 'des' ||
        norm.includes('acrobacias') ||
        norm.includes('sigilo') ||
        norm.includes('juego de manos') ||
        norm.includes('iniciativa')) {
        return char.attributes.DEX.modifier;
    }
    if (norm.includes('constitucion') ||
        norm === 'con' ||
        norm.includes('concentracion')) {
        return char.attributes.CON.modifier;
    }
    if (norm.includes('inteligencia') ||
        norm === 'int' ||
        norm.includes('arcanos') ||
        norm.includes('historia') ||
        norm.includes('investigacion') ||
        norm.includes('naturaleza') ||
        norm.includes('religion')) {
        return char.attributes.INT.modifier;
    }
    if (norm.includes('sabiduria') ||
        norm === 'wis' ||
        norm === 'sab' ||
        norm.includes('percepcion') ||
        norm.includes('perspicacia') ||
        norm.includes('medicina') ||
        norm.includes('supervivencia') ||
        norm.includes('trato con animales')) {
        return char.attributes.WIS.modifier;
    }
    if (norm.includes('carisma') ||
        norm === 'cha' ||
        norm === 'car' ||
        norm.includes('engano') ||
        norm.includes('intimidacion') ||
        norm.includes('interpretacion') ||
        norm.includes('persuasion')) {
        return char.attributes.CHA.modifier;
    }
    return 0;
}
