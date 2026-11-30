import fs from 'fs';
import path from 'path';
import { resolveCampaignsDir } from './parser';
import { CharacterSheet, SessionLog } from './types';

export type ClockCategory = 'threat' | 'quest' | 'countdown';

export interface ProgressClock {
  id: string;
  title: string;
  current: number;
  segments: number;
  category: ClockCategory;
  completed: boolean;
  updatedAt: string;
}

export interface PlayerDiceStat {
  characterId: string;
  characterName: string;
  totalD20Rolls: number;
  nat20s: number;
  nat1s: number;
  digitalRolls: number;
  manualRolls: number;
  sumD20: number;
  currentStreak: number;
  bestCritStreak: number;
  highestTotal: number;
}

export type EpicMomentKind = 'nat20' | 'nat1' | 'bravo' | 'clutch';

export interface EpicMoment {
  id: string;
  characterName: string;
  title: string;
  detail: string;
  kind: EpicMomentKind;
  timestamp: string;
  sessionTitle?: string;
}

export interface CampaignEpicStats {
  playerStats: Record<string, PlayerDiceStat>;
  hallOfFame: EpicMoment[];
}

export interface CampaignRecapData {
  title: string;
  sessionTitle: string;
  lines: string[];
  summaryMarkdown: string;
  updatedAt: string;
  savedFilePath?: string;
}

export interface DmContextStats {
  activeThreadTurns: number;
  activeThreadChars: number;
  estimatedTokens: number;
  recommendedMaxTokens: number;
  usagePct: number;
  shouldRefresh: boolean;
}

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function getCampaignBaseDir(vaultPath: string, campaign: string): string {
  const { dirPath: campaignsDir } = resolveCampaignsDir(vaultPath);
  return campaign ? path.join(campaignsDir, campaign) : vaultPath;
}

/* ============================================================================
 * 1. RELOJES DE PROGRESO (CLOCKS)
 * ========================================================================== */

function getClocksFilePath(vaultPath: string, campaign: string): string {
  return path.join(getCampaignBaseDir(vaultPath, campaign), '.progress_clocks.json');
}

export function loadClocksForCampaign(
  vaultPath: string,
  campaign: string
): ProgressClock[] {
  try {
    const fp = getClocksFilePath(vaultPath, campaign);
    if (!fs.existsSync(fp)) return [];
    const raw = fs.readFileSync(fp, 'utf-8');
    const parsed = JSON.parse(raw) as { clocks?: ProgressClock[] };
    if (Array.isArray(parsed.clocks)) {
      return parsed.clocks;
    }
  } catch (err) {
    console.warn(`[Clocks] No se pudieron leer relojes de ${campaign}:`, err);
  }
  return [];
}

export function saveClocksForCampaign(
  vaultPath: string,
  campaign: string,
  clocks: ProgressClock[]
): void {
  try {
    const fp = getClocksFilePath(vaultPath, campaign);
    const dir = path.dirname(fp);
    if (!fs.existsSync(dir)) return;
    fs.writeFileSync(fp, JSON.stringify({ clocks }, null, 2), 'utf-8');
  } catch (err) {
    console.warn(`[Clocks] No se pudieron guardar relojes de ${campaign}:`, err);
  }
}

/**
 * Detecta etiquetas `[[RELOJ: Nombre | 2/6]]` o `[[RELOJ: Nombre | +1]]` en la respuesta de agy
 */
export function applyClocksFromDmText(
  clocks: ProgressClock[],
  fullText: string
): { updated: boolean; clocks: ProgressClock[] } {
  if (!fullText || !fullText.trim()) return { updated: false, clocks };
  const tagRegex = /\[\[(?:RELOJ|CLOCK):\s*([^|\]]+)\|\s*([^\]]+)\]\]/gi;
  let match: RegExpExecArray | null;
  let changed = false;
  const next = [...clocks];

  while ((match = tagRegex.exec(fullText)) !== null) {
    const titleRaw = match[1].trim();
    const valRaw = match[2].trim();
    if (!titleRaw) continue;

    const existing = next.find(
      (c) => c.title.toLowerCase() === titleRaw.toLowerCase()
    );

    const fracMatch = valRaw.match(/^(\d+)\s*\/\s*(\d+)$/);
    const deltaMatch = valRaw.match(/^([+-]\d+)$/);

    if (fracMatch) {
      const curr = Math.max(0, parseInt(fracMatch[1], 10));
      const segs = Math.max(2, Math.min(16, parseInt(fracMatch[2], 10)));
      const clamped = Math.min(segs, curr);
      if (existing) {
        existing.current = clamped;
        existing.segments = segs;
        existing.completed = clamped >= segs;
        existing.updatedAt = nowTimeLabel();
      } else {
        next.push({
          id: `clock-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          title: titleRaw,
          current: clamped,
          segments: segs,
          category: 'threat',
          completed: clamped >= segs,
          updatedAt: nowTimeLabel(),
        });
      }
      changed = true;
    } else if (deltaMatch && existing) {
      const delta = parseInt(deltaMatch[1], 10);
      existing.current = Math.max(
        0,
        Math.min(existing.segments, existing.current + delta)
      );
      existing.completed = existing.current >= existing.segments;
      existing.updatedAt = nowTimeLabel();
      changed = true;
    }
  }

  return { updated: changed, clocks: next };
}

/* ============================================================================
 * 2. ESTADÍSTICAS DE TIRADAS Y MOMENTOS ÉPICOS
 * ========================================================================== */

function getEpicStatsFilePath(vaultPath: string, campaign: string): string {
  return path.join(getCampaignBaseDir(vaultPath, campaign), '.epic_stats.json');
}

export function ensurePlayerDiceStat(
  stats: CampaignEpicStats,
  characterId: string,
  characterName: string
): PlayerDiceStat {
  if (!stats.playerStats[characterId]) {
    stats.playerStats[characterId] = {
      characterId,
      characterName,
      totalD20Rolls: 0,
      nat20s: 0,
      nat1s: 0,
      digitalRolls: 0,
      manualRolls: 0,
      sumD20: 0,
      currentStreak: 0,
      bestCritStreak: 0,
      highestTotal: 0,
    };
  } else {
    stats.playerStats[characterId].characterName = characterName;
  }
  return stats.playerStats[characterId];
}

export function loadEpicStatsForCampaign(
  vaultPath: string,
  campaign: string,
  characters: CharacterSheet[]
): CampaignEpicStats {
  const base: CampaignEpicStats = {
    playerStats: {},
    hallOfFame: [],
  };

  try {
    const fp = getEpicStatsFilePath(vaultPath, campaign);
    if (fs.existsSync(fp)) {
      const raw = fs.readFileSync(fp, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<CampaignEpicStats>;
      if (parsed.playerStats && typeof parsed.playerStats === 'object') {
        base.playerStats = parsed.playerStats;
      }
      if (Array.isArray(parsed.hallOfFame)) {
        base.hallOfFame = parsed.hallOfFame.slice(0, 60);
      }
    }
  } catch (err) {
    console.warn(`[EpicStats] No se pudieron leer estadísticas de ${campaign}:`, err);
  }

  for (const c of characters) {
    ensurePlayerDiceStat(base, c.id, c.name.replace(/_/g, ' '));
  }

  return base;
}

export function saveEpicStatsForCampaign(
  vaultPath: string,
  campaign: string,
  stats: CampaignEpicStats
): void {
  try {
    const fp = getEpicStatsFilePath(vaultPath, campaign);
    const dir = path.dirname(fp);
    if (!fs.existsSync(dir)) return;
    fs.writeFileSync(fp, JSON.stringify(stats, null, 2), 'utf-8');
  } catch (err) {
    console.warn(`[EpicStats] No se pudieron guardar estadísticas de ${campaign}:`, err);
  }
}

export function addEpicMomentToStats(
  stats: CampaignEpicStats,
  moment: Omit<EpicMoment, 'id' | 'timestamp'>
): EpicMoment {
  const created: EpicMoment = {
    id: `epic-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: nowTimeLabel(),
    ...moment,
  };
  stats.hallOfFame = [created, ...stats.hallOfFame].slice(0, 50);
  return created;
}

export function recordD20RollInStats(
  stats: CampaignEpicStats,
  params: {
    characterId: string;
    characterName: string;
    chosenDie: number;
    total: number;
    method: 'digital' | 'manual-d20' | 'manual-total';
    skillOrAbility: string;
    sessionTitle?: string;
  }
): void {
  const p = ensurePlayerDiceStat(stats, params.characterId, params.characterName);
  p.totalD20Rolls += 1;
  p.sumD20 += params.chosenDie;
  if (params.method === 'digital') {
    p.digitalRolls += 1;
  } else {
    p.manualRolls += 1;
  }
  if (params.total > p.highestTotal) {
    p.highestTotal = params.total;
  }

  // Racha de suerte: d20 >= 15 suma racha positiva, d20 <= 5 racha negativa
  if (params.chosenDie >= 15) {
    p.currentStreak = p.currentStreak >= 0 ? p.currentStreak + 1 : 1;
    if (p.currentStreak > p.bestCritStreak) {
      p.bestCritStreak = p.currentStreak;
    }
  } else if (params.chosenDie <= 5) {
    p.currentStreak = p.currentStreak <= 0 ? p.currentStreak - 1 : -1;
  } else {
    p.currentStreak = 0;
  }

  if (params.chosenDie === 20) {
    p.nat20s += 1;
    addEpicMomentToStats(stats, {
      characterName: params.characterName,
      title: `🌟 ¡20 Natural en ${params.skillOrAbility}!`,
      detail: `${params.characterName} obtuvo un 20 natural (${
        params.method === 'digital' ? 'Digital HUD' : 'Dado físico'
      }) con un total de ${params.total}.`,
      kind: 'nat20',
      sessionTitle: params.sessionTitle,
    });
  } else if (params.chosenDie === 1) {
    p.nat1s += 1;
    addEpicMomentToStats(stats, {
      characterName: params.characterName,
      title: `💀 Pifia (1 Natural) en ${params.skillOrAbility}`,
      detail: `${params.characterName} sacó un 1 natural (${
        params.method === 'digital' ? 'Digital HUD' : 'Dado físico'
      }) con un total de ${params.total}.`,
      kind: 'nat1',
      sessionTitle: params.sessionTitle,
    });
  }
}

/* ============================================================================
 * 3. RESUMEN «PREVIAMENTE EN…» AUTOMÁTICO
 * ========================================================================== */

function getRecapJsonFilePath(vaultPath: string, campaign: string): string {
  return path.join(getCampaignBaseDir(vaultPath, campaign), '.campaign_recap.json');
}

function getRecapMarkdownFilePath(vaultPath: string, campaign: string): string {
  return path.join(
    getCampaignBaseDir(vaultPath, campaign),
    'Resumen_Ultima_Sesion.md'
  );
}

function extractEpisodioAnteriorLines(rawContent: string): string[] {
  const lines = rawContent.split(/\r?\n/);
  const idx = lines.findIndex((l) =>
    /^##\s+(?:⏪\s+)?En el Episodio Anterior/i.test(l.trim())
  );
  if (idx === -1) return [];

  const extracted: string[] = [];
  for (let i = idx + 1; i < lines.length; i++) {
    const t = lines[i].trim();
    if (/^##\s+/.test(t) || t === '---') break;
    if (/^[-*]\s+/.test(t)) {
      extracted.push(t.replace(/^[-*]\s+/, '').trim());
    }
  }
  return extracted;
}

export function buildOrLoadRecapForCampaign(
  vaultPath: string,
  campaign: string,
  sessions: SessionLog[],
  activeSession: SessionLog | null
): CampaignRecapData | null {
  try {
    const fp = getRecapJsonFilePath(vaultPath, campaign);
    if (fs.existsSync(fp)) {
      const raw = fs.readFileSync(fp, 'utf-8');
      const parsed = JSON.parse(raw) as CampaignRecapData;
      if (parsed && Array.isArray(parsed.lines) && parsed.lines.length > 0) {
        return parsed;
      }
    }
  } catch {
    // Continuar con extracción desde Sesiones/
  }

  // Si no hay .campaign_recap.json aún, extraer automáticamente de la sesión activa o anterior
  if (activeSession) {
    const prevLines = extractEpisodioAnteriorLines(activeSession.rawContent || '');
    if (prevLines.length > 0) {
      return {
        title: `Previamente en ${campaign.replace(/_/g, ' ') || 'la Campaña'}…`,
        sessionTitle: activeSession.title,
        lines: prevLines.slice(0, 6),
        summaryMarkdown: prevLines.map((l) => `- ${l}`).join('\n'),
        updatedAt: activeSession.date || nowTimeLabel(),
      };
    }
  }

  const withSummary = [...sessions]
    .reverse()
    .find((s) => s.summary && s.summary.trim().length > 0);

  if (withSummary) {
    const bulletLines = withSummary.summary
      .split(/\r?\n/)
      .map((l) => l.replace(/^>\s*/, '').replace(/^[-*]\s+/, '').trim())
      .filter((l) => l && !/^\[!summary\]/i.test(l));

    return {
      title: `Previamente en ${campaign.replace(/_/g, ' ') || 'la Campaña'}…`,
      sessionTitle: withSummary.title,
      lines: bulletLines.slice(0, 6),
      summaryMarkdown: bulletLines.map((l) => `- ${l}`).join('\n'),
      updatedAt: withSummary.date || nowTimeLabel(),
    };
  }

  return null;
}

export function saveRecapForCampaign(
  vaultPath: string,
  campaign: string,
  recap: CampaignRecapData
): CampaignRecapData {
  const mdPath = getRecapMarkdownFilePath(vaultPath, campaign);
  const jsonPath = getRecapJsonFilePath(vaultPath, campaign);
  const dir = path.dirname(jsonPath);

  const enriched: CampaignRecapData = {
    ...recap,
    savedFilePath: mdPath,
    updatedAt: nowTimeLabel(),
  };

  try {
    if (fs.existsSync(dir)) {
      fs.writeFileSync(jsonPath, JSON.stringify(enriched, null, 2), 'utf-8');

      const mdContent = [
        '---',
        'tipo: resumen_sesion',
        `campana: "${campaign}"`,
        `sesion_origen: "${enriched.sessionTitle}"`,
        `actualizado: "${new Date().toISOString().slice(0, 10)}"`,
        '---',
        '',
        `# ⏪ ${enriched.title}`,
        '',
        `> **Origen:** ${enriched.sessionTitle} | **Actualizado:** ${enriched.updatedAt}`,
        '',
        '## Resumen de Apertura («Previamente en…»)',
        ...enriched.lines.map((l) => `- ${l}`),
        '',
        '## Crónica de Cierre',
        enriched.summaryMarkdown || enriched.lines.map((l) => `- ${l}`).join('\n'),
        '',
      ].join('\n');

      fs.writeFileSync(mdPath, mdContent, 'utf-8');
    }
  } catch (err) {
    console.warn(`[Recap] No se pudo guardar resumen de ${campaign}:`, err);
  }

  return enriched;
}

/**
 * Detecta bloques `[!summary]` o `[[RECAP: ...]]` generados por agy para guardar automáticamente el resumen
 */
export function extractRecapFromDmText(
  fullText: string,
  campaign: string,
  activeSessionTitle: string
): CampaignRecapData | null {
  if (!fullText || !fullText.trim()) return null;

  // 1. Etiqueta explícita [[RECAP: linea 1 | linea 2 ...]]
  const recapTag = fullText.match(/\[\[RECAP:\s*([\s\S]*?)\]\]/i);
  if (recapTag) {
    const rawBody = recapTag[1].trim();
    const lines = rawBody
      .split(/\r?\n|\|/)
      .map((l) => l.replace(/^[-*]\s+/, '').trim())
      .filter(Boolean)
      .slice(0, 6);
    if (lines.length > 0) {
      return {
        title: `Previamente en ${campaign.replace(/_/g, ' ') || 'la Campaña'}…`,
        sessionTitle: activeSessionTitle || 'Sesión Reciente',
        lines,
        summaryMarkdown: lines.map((l) => `- ${l}`).join('\n'),
        updatedAt: nowTimeLabel(),
      };
    }
  }

  // 2. Bloque callout de Obsidian `> [!summary]` al cerrar sesión
  const lines = fullText.split(/\r?\n/);
  const sumIdx = lines.findIndex((l) => /^>\s*\[!summary\]/i.test(l.trim()));
  if (sumIdx !== -1) {
    const blockLines: string[] = [];
    for (let i = sumIdx + 1; i < lines.length; i++) {
      const t = lines[i].trim();
      if (!t.startsWith('>')) break;
      const cleaned = t
        .replace(/^>\s*/, '')
        .replace(/^[-*]\s+/, '')
        .trim();
      if (cleaned) blockLines.push(cleaned);
    }
    if (blockLines.length > 0) {
      return {
        title: `Previamente en ${campaign.replace(/_/g, ' ') || 'la Campaña'}…`,
        sessionTitle: activeSessionTitle || 'Cierre de Sesión',
        lines: blockLines.slice(0, 6),
        summaryMarkdown: blockLines.map((l) => `- ${l}`).join('\n'),
        updatedAt: nowTimeLabel(),
      };
    }
  }

  return null;
}

/* ============================================================================
 * 4. INDICADOR DE CONTEXTO / TOKENS DE AGY
 * ========================================================================== */

export function computeDmContextStats(
  activeThreadTurns: number,
  activeThreadChars: number,
  hasActiveThread: boolean
): DmContextStats {
  const recommendedMaxTokens = 20000;
  if (!hasActiveThread && activeThreadTurns === 0 && activeThreadChars === 0) {
    return {
      activeThreadTurns: 0,
      activeThreadChars: 0,
      estimatedTokens: 0,
      recommendedMaxTokens,
      usagePct: 0,
      shouldRefresh: false,
    };
  }

  // Base de directivas + fichas + sesión en el hilo + acumulado por turno
  const baseOverhead = 2400;
  const textTokens = Math.ceil(activeThreadChars / 3.8);
  const turnToolOverhead = activeThreadTurns * 420;
  const estimatedTokens = baseOverhead + textTokens + turnToolOverhead;
  const usagePct = Math.min(
    100,
    Math.round((estimatedTokens / recommendedMaxTokens) * 100)
  );
  const shouldRefresh = estimatedTokens >= 14000 || activeThreadTurns >= 8;

  return {
    activeThreadTurns,
    activeThreadChars,
    estimatedTokens,
    recommendedMaxTokens,
    usagePct,
    shouldRefresh,
  };
}

/* ============================================================================
 * 5. MAPA TÁCTICO SIMPLE (OPCIONAL)
 * ========================================================================== */

export type TacticalTokenKind = 'pc' | 'enemy' | 'ally' | 'object';
export type TacticalTerrainType = 'wall' | 'difficult' | 'hazard' | 'door';

export interface TacticalToken {
  id: string;
  name: string;
  kind: TacticalTokenKind;
  x: number;
  y: number;
  size: 1 | 2 | 3;
  portraitUrl?: string;
  hpLabel?: string;
  characterId?: string;
}

export interface TacticalMapState {
  enabled: boolean;
  cols: number;
  rows: number;
  allowPlayerMove: boolean;
  backgroundImageUrl?: string;
  tokens: TacticalToken[];
  terrain: Record<string, TacticalTerrainType>;
  updatedAt: string;
}

export function createDefaultTacticalMap(): TacticalMapState {
  return {
    enabled: false,
    cols: 14,
    rows: 10,
    allowPlayerMove: true,
    tokens: [],
    terrain: {},
    updatedAt: nowTimeLabel(),
  };
}

function getTacticalMapFilePath(vaultPath: string, campaign: string): string {
  return path.join(getCampaignBaseDir(vaultPath, campaign), '.tactical_map.json');
}

export function loadTacticalMapForCampaign(
  vaultPath: string,
  campaign: string
): TacticalMapState {
  try {
    const fp = getTacticalMapFilePath(vaultPath, campaign);
    if (fs.existsSync(fp)) {
      const raw = fs.readFileSync(fp, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<TacticalMapState>;
      return {
        ...createDefaultTacticalMap(),
        ...parsed,
        tokens: Array.isArray(parsed.tokens) ? parsed.tokens : [],
        terrain:
          parsed.terrain && typeof parsed.terrain === 'object'
            ? parsed.terrain
            : {},
      };
    }
  } catch (err) {
    console.warn(`[TacticalMap] No se pudo leer mapa de ${campaign}:`, err);
  }
  return createDefaultTacticalMap();
}

export function saveTacticalMapForCampaign(
  vaultPath: string,
  campaign: string,
  mapState: TacticalMapState
): void {
  try {
    const fp = getTacticalMapFilePath(vaultPath, campaign);
    const dir = path.dirname(fp);
    if (!fs.existsSync(dir)) return;
    fs.writeFileSync(fp, JSON.stringify(mapState, null, 2), 'utf-8');
  } catch (err) {
    console.warn(`[TacticalMap] No se pudo guardar mapa de ${campaign}:`, err);
  }
}

export function syncTacticalMapWithCombat(
  currentMap: TacticalMapState,
  characters: CharacterSheet[],
  activeSession: SessionLog | null
): TacticalMapState {
  const nextTokens: TacticalToken[] = [...currentMap.tokens];

  // Añadir PJs que no estén ya en el tablero
  characters.forEach((char, idx) => {
    const cleanName = char.name.replace(/_/g, ' ');
    const exists = nextTokens.some(
      (t) =>
        t.characterId === char.id ||
        t.name.toLowerCase() === cleanName.toLowerCase()
    );
    if (!exists) {
      nextTokens.push({
        id: `tok-pc-${char.id}`,
        name: cleanName,
        kind: 'pc',
        x: Math.min(currentMap.cols - 1, 1 + (idx % 3)),
        y: Math.min(currentMap.rows - 1, Math.floor(currentMap.rows / 2) - 1 + idx),
        size: 1,
        portraitUrl: char.portraitUrl,
        hpLabel: `${char.hpCurrent}/${char.hpMax}`,
        characterId: char.id,
      });
    } else {
      // Actualizar retrato y HP del token existente
      for (const tok of nextTokens) {
        if (
          tok.characterId === char.id ||
          tok.name.toLowerCase() === cleanName.toLowerCase()
        ) {
          tok.portraitUrl = char.portraitUrl;
          tok.hpLabel = `${char.hpCurrent}/${char.hpMax}`;
        }
      }
    }
  });

  // Añadir enemigos del CombatTracker que no estén ya en el tablero
  const tracker = activeSession?.combatTracker || [];
  let enemyIdx = 0;
  for (const row of tracker) {
    const cleanCombatant = row.combatant
      .replace(/^\[\[|\]\]$/g, '')
      .split('|')[0]
      .trim();
    if (
      !cleanCombatant ||
      /sin combate activo|—/i.test(cleanCombatant)
    ) {
      continue;
    }

    const isPc = characters.some(
      (c) =>
        c.name.replace(/_/g, ' ').toLowerCase() === cleanCombatant.toLowerCase()
    );
    if (isPc) continue;

    const exists = nextTokens.some(
      (t) => t.name.toLowerCase() === cleanCombatant.toLowerCase()
    );
    if (!exists) {
      nextTokens.push({
        id: `tok-enemy-${Date.now()}-${enemyIdx}`,
        name: cleanCombatant,
        kind: 'enemy',
        x: Math.max(0, currentMap.cols - 3 - (enemyIdx % 2)),
        y: Math.min(currentMap.rows - 1, 2 + enemyIdx * 2),
        size: 1,
        hpLabel: row.hp && row.hp !== '—' ? row.hp : undefined,
      });
      enemyIdx += 1;
    }
  }

  return {
    ...currentMap,
    enabled: true,
    tokens: nextTokens,
    updatedAt: nowTimeLabel(),
  };
}
