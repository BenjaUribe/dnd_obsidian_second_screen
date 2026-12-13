import fs from 'fs';
import http from 'http';
import path from 'path';
import express, { NextFunction, Request, Response } from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { WebSocketServer, WebSocket } from 'ws';
import { VaultWatcher } from './watcher';
import { AgyRunner, DmStreamEvent } from './agyRunner';
import { resolveCampaignsDir } from './parser';
import { CharacterCurrencies } from './types';
import {
  addItemToCharacterFile,
  parseSessionCoins,
  removeItemFromCharacterFile,
  removeItemFromSessionLoot,
  updateCharacterCurrenciesInFile,
  updateSessionCoinsLine,
} from './lootService';
import {
  adjustCharacterHpInFile,
  appendSessionLiveLogEntry,
  applyLongRestToCharacterFile,
  applyShortRestToCharacterFile,
  resolveSkillOrAbilityModifier,
  setDeathSavesInFile,
  setSpellSlotExpendedInFile,
  toggleConditionInFile,
  toggleHeroicInspirationInFile,
} from './mechanicsService';
import {
  addEpicMomentToStats,
  applyClocksFromDmText,
  buildOrLoadRecapForCampaign,
  CampaignEpicStats,
  CampaignRecapData,
  ClockCategory,
  computeDmContextStats,
  DmContextStats,
  EpicMomentKind,
  extractRecapFromDmText,
  loadClocksForCampaign,
  loadEpicStatsForCampaign,
  ProgressClock,
  recordD20RollInStats,
  saveClocksForCampaign,
  saveEpicStatsForCampaign,
  saveRecapForCampaign,
  TacticalMapState,
  TacticalTerrainType,
  TacticalToken,
  TacticalTokenKind,
  createDefaultTacticalMap,
  loadTacticalMapForCampaign,
  saveTacticalMapForCampaign,
  syncTacticalMapWithCombat,
} from './campaignExtrasService';

// Cargar variables de entorno desde la raíz del monorepo o directorio actual
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config();

const PORT = Number(process.env.PORT || 3001);
const VAULT_PATH = process.env.VAULT_PATH || 'C:/Users/baua2/Documents/DnD';
const DM_PIN = (process.env.DM_PIN || '1234').trim();

interface StoredDmMessage {
  id: string;
  role: 'player' | 'dm' | 'error' | 'system';
  content: string;
  timestamp: string;
}

interface StoredDmSuggestion {
  id: string;
  playerName: string;
  text: string;
  timestamp: string;
}

interface PartyPollOption {
  id: string;
  label: string;
  votes: string[];
}

interface PartyPoll {
  id: string;
  question: string;
  options: PartyPollOption[];
  createdAt: string;
  closed: boolean;
}

export type RollAdvantageMode = 'normal' | 'advantage' | 'disadvantage';

export interface DmRollResolution {
  method: 'digital' | 'manual-d20' | 'manual-total';
  die1: number;
  die2?: number;
  chosenDie: number;
  modifier: number;
  extraBonus: number;
  total: number;
  isCrit: boolean;
  isFumble: boolean;
  success: boolean | null;
  timestamp: string;
  editedByDm?: boolean;
}

export interface DmRollRequest {
  id: string;
  characterId: string;
  characterName: string;
  skillOrAbility: string;
  modifier: number;
  dc: number | null;
  mode: RollAdvantageMode;
  reason?: string;
  source: 'agy' | 'dm';
  status: 'pending' | 'resolved' | 'cancelled';
  createdAt: string;
  resolution?: DmRollResolution;
}

export interface SpotlightRuntimeCounter {
  actions: number;
  rolls: number;
  bravosReceived: number;
  bravosGiven: number;
  lastActiveAt: string | null;
}

export interface SpotlightCharacterStat {
  characterId: string;
  characterName: string;
  logMentions: number;
  actions: number;
  rolls: number;
  bravosReceived: number;
  totalScore: number;
  sharePct: number;
  needsFocus: boolean;
  lastActiveAt: string | null;
}

const MAX_DM_HISTORY = 200;
const MAX_DM_SUGGESTIONS = 50;
const MAX_ROLL_REQUESTS = 40;
let dmHistory: StoredDmMessage[] = [];
let dmSuggestions: StoredDmSuggestion[] = [];
let allowPlayerLevelUp = false;
let activePoll: PartyPoll | null = null;
let rollRequests: DmRollRequest[] = [];
let spotlightCounters: Record<string, SpotlightRuntimeCounter> = {};
let progressClocks: ProgressClock[] = [];
let epicStats: CampaignEpicStats = { playerStats: {}, hallOfFame: [] };
let campaignRecap: CampaignRecapData | null = null;
let tacticalMap: TacticalMapState = createDefaultTacticalMap();
let activeThreadTurns = 0;
let activeThreadChars = 0;

function getChatHistoryFilePath(campaign: string): string {
  const { dirPath: campaignsDir } = resolveCampaignsDir(VAULT_PATH);
  const baseDir = campaign
    ? path.join(campaignsDir, campaign)
    : VAULT_PATH;
  return path.join(baseDir, '.dm_chat_history.json');
}

function loadDmHistoryForCampaign(campaign: string): StoredDmMessage[] {
  try {
    const fp = getChatHistoryFilePath(campaign);
    if (!fs.existsSync(fp)) return [];
    const raw = fs.readFileSync(fp, 'utf-8');
    const parsed = JSON.parse(raw) as { messages?: StoredDmMessage[] };
    if (Array.isArray(parsed.messages)) {
      return parsed.messages.slice(-MAX_DM_HISTORY);
    }
  } catch (err) {
    console.warn(`[ChatHistory] No se pudo leer historial de ${campaign}:`, err);
  }
  return [];
}

function saveDmHistoryForCampaign(campaign: string, messages: StoredDmMessage[]): void {
  try {
    const fp = getChatHistoryFilePath(campaign);
    const dir = path.dirname(fp);
    if (!fs.existsSync(dir)) return;
    fs.writeFileSync(
      fp,
      JSON.stringify({ messages: messages.slice(-MAX_DM_HISTORY) }, null, 2),
      'utf-8'
    );
  } catch (err) {
    console.warn(`[ChatHistory] No se pudo guardar historial de ${campaign}:`, err);
  }
}

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function pushDmHistory(msg: StoredDmMessage): void {
  dmHistory.push(msg);
  if (dmHistory.length > MAX_DM_HISTORY) {
    dmHistory = dmHistory.slice(-MAX_DM_HISTORY);
  }
  saveDmHistoryForCampaign(vaultWatcher.getActiveCampaign(), dmHistory);
}

function normalizeLookup(raw: string): string {
  return raw
    .replace(/^\[\[|\]\]$/g, '')
    .replace(/_/g, ' ')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function ensureSpotlightCounter(charId: string): SpotlightRuntimeCounter {
  if (!spotlightCounters[charId]) {
    spotlightCounters[charId] = {
      actions: 0,
      rolls: 0,
      bravosReceived: 0,
      bravosGiven: 0,
      lastActiveAt: null,
    };
  }
  return spotlightCounters[charId];
}

function findCharacterByHint(hint: string) {
  const state = vaultWatcher.getState();
  const norm = normalizeLookup(hint);
  if (!norm) return undefined;
  return (
    state.characters.find(
      (c) =>
        normalizeLookup(c.id) === norm ||
        normalizeLookup(c.name) === norm ||
        normalizeLookup(c.fileName) === norm
    ) ||
    state.characters.find((c) => {
      const full = normalizeLookup(c.name);
      const first = full.split(/\s+/)[0];
      return full.includes(norm) || norm.includes(full) || (first.length >= 2 && norm === first);
    })
  );
}

function recordCharacterActionFromText(playerOrText: string): boolean {
  const state = vaultWatcher.getState();
  const normText = normalizeLookup(playerOrText);
  if (!normText) return false;
  let matched = false;
  for (const char of state.characters) {
    const full = normalizeLookup(char.name);
    const first = full.split(/\s+/)[0];
    if (
      normText.includes(full) ||
      (first.length >= 2 && new RegExp(`\\b${first}\\b`, 'i').test(normText))
    ) {
      const counter = ensureSpotlightCounter(char.id);
      counter.actions += 1;
      counter.lastActiveAt = nowTimeLabel();
      matched = true;
    }
  }
  return matched;
}

function getSpotlightSummary(): SpotlightCharacterStat[] {
  const state = vaultWatcher.getState();
  const chars = state.characters;
  if (chars.length === 0) return [];

  const feedEntries = state.activeSession?.liveFeed || [];

  const rawStats = chars.map((char) => {
    const fullNorm = normalizeLookup(char.name);
    const firstNorm = fullNorm.split(/\s+/)[0];
    let logMentions = 0;

    for (const entry of feedEntries) {
      const entryNorm = normalizeLookup(entry.rawLine || entry.text || '');
      if (
        entryNorm.includes(fullNorm) ||
        (firstNorm.length >= 2 && new RegExp(`\\b${firstNorm}\\b`, 'i').test(entryNorm))
      ) {
        logMentions += 1;
      }
    }

    const runtime = ensureSpotlightCounter(char.id);
    // También contar mensajes de jugador en dmHistory que mencionen al PJ
    let chatActions = 0;
    for (const msg of dmHistory) {
      if (msg.role !== 'player') continue;
      const mNorm = normalizeLookup(msg.content);
      if (
        mNorm.includes(fullNorm) ||
        (firstNorm.length >= 2 && new RegExp(`\\b${firstNorm}\\b`, 'i').test(mNorm))
      ) {
        chatActions += 1;
      }
    }

    const effectiveActions = Math.max(runtime.actions, chatActions);
    const totalScore =
      logMentions +
      effectiveActions * 2 +
      runtime.rolls * 2 +
      runtime.bravosReceived +
      runtime.bravosGiven;

    return {
      characterId: char.id,
      characterName: char.name.replace(/_/g, ' '),
      logMentions,
      actions: effectiveActions,
      rolls: runtime.rolls,
      bravosReceived: runtime.bravosReceived,
      totalScore,
      lastActiveAt: runtime.lastActiveAt,
    };
  });

  const sumScores = rawStats.reduce((acc, s) => acc + s.totalScore, 0);
  const equalShare = Math.round(100 / chars.length);

  return rawStats.map((s) => {
    const sharePct =
      sumScores > 0 ? Math.round((s.totalScore / sumScores) * 100) : equalShare;
    // Un PJ necesita foco si el grupo ya tiene actividad y su participación está bastante por debajo de la media equitativa
    const needsFocus =
      sumScores >= 3 && chars.length > 1 && sharePct <= Math.max(20, equalShare - 12);
    return {
      ...s,
      sharePct,
      needsFocus,
    };
  });
}

function parseDcValue(rawDc: string): number | null {
  const m = rawDc.match(/(\d+)/);
  if (!m) return null;
  const val = parseInt(m[1], 10);
  return Number.isFinite(val) && val > 0 ? val : null;
}

function parseAdvantageMode(rawText: string): RollAdvantageMode {
  const norm = normalizeLookup(rawText);
  if (norm.includes('desventaja')) return 'disadvantage';
  if (norm.includes('ventaja')) return 'advantage';
  return 'normal';
}

function pushRollRequest(reqItem: DmRollRequest): boolean {
  // Evitar duplicados pendientes idénticos para el mismo personaje y habilidad
  const duplicate = rollRequests.some(
    (r) =>
      r.status === 'pending' &&
      r.characterId === reqItem.characterId &&
      normalizeLookup(r.skillOrAbility) === normalizeLookup(reqItem.skillOrAbility)
  );
  if (duplicate) return false;

  rollRequests.push(reqItem);
  if (rollRequests.length > MAX_ROLL_REQUESTS) {
    rollRequests = rollRequests.slice(-MAX_ROLL_REQUESTS);
  }
  return true;
}

function isNonD20RollText(skillOrAbility: string, contextSlice = ''): boolean {
  const normSkill = normalizeLookup(skillOrAbility);
  const normCtx = normalizeLookup(contextSlice);

  // Si menciona explícitamente 1d20, prueba, salvación o ataque para impactar, sí es d20
  const explicitlyD20 =
    /\b1?d20\b/i.test(normSkill) ||
    /\b(prueba|salvacion|impactar|iniciativa)\b/i.test(normSkill);

  // Detectar si pide daño, curación o un dado distinto de d20 (1d4, 1d6, 1d8, 2d6, 1d10, 1d12)
  const mentionsDamageOrHeal =
    /\b(dano|daño|curacion|curación|sanacion|sanación|golpe de dano)\b/i.test(normSkill);
  const mentionsOtherDie = /\b\d*d(?:4|6|8|10|12)\b/i.test(normSkill);
  const ctxOnlyOtherDie =
    /\b\d*d(?:4|6|8|10|12)\b/i.test(normCtx) && !/\b1?d20\b/i.test(normCtx);

  if (mentionsDamageOrHeal || mentionsOtherDie) {
    return !explicitlyD20;
  }
  if (ctxOnlyOtherDie && normSkill.includes('ataque')) {
    return false;
  }
  return ctxOnlyOtherDie && !explicitlyD20;
}

/**
 * Detecta etiquetas `[[TIRADA: Habilidad | CD 15 | Personaje]]` o bloques clásicos `🎲 **Tirada requerida ([[PJ]]):**`
 */
function extractRollRequestsFromDmText(fullText: string): DmRollRequest[] {
  if (!fullText || !fullText.trim()) return [];
  const created: DmRollRequest[] = [];

  // 1. Etiqueta estructurada [[TIRADA: Habilidad | CD 15 | Personaje | Ventaja?]]
  const tagRegex = /\[\[TIRADA:\s*([^|\]]+)\|\s*([^|\]]+)\|\s*([^|\]]+)(?:\|\s*([^\]]+))?\]\]/gi;
  let match: RegExpExecArray | null;
  while ((match = tagRegex.exec(fullText)) !== null) {
    const skillRaw = match[1].trim();
    const dcRaw = match[2].trim();
    const charRaw = match[3].trim();
    const modeRaw = (match[4] || '').trim();

    const surrounding = fullText.slice(
      Math.max(0, match.index - 180),
      Math.min(fullText.length, match.index + 120)
    );
    if (isNonD20RollText(skillRaw, surrounding)) continue;

    const char = findCharacterByHint(charRaw);
    if (!char) continue;

    const sheetMod = resolveSkillOrAbilityModifier(char, skillRaw);
    // Si el texto inmediato de agy incluye explícitamente "1d20 + 5" o "1d20 - 1", usarlo como verificación
    const explicitD20Match = surrounding.match(/1d20\s*([+\-\u2212]\s*\d+)/i);
    const modifier = explicitD20Match
      ? parseInt(explicitD20Match[1].replace('\u2212', '-').replace(/\s+/g, ''), 10)
      : sheetMod;

    const reqItem: DmRollRequest = {
      id: `roll-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      characterId: char.id,
      characterName: char.name.replace(/_/g, ' '),
      skillOrAbility: skillRaw,
      modifier,
      dc: parseDcValue(dcRaw),
      mode: parseAdvantageMode(modeRaw || surrounding),
      source: 'agy',
      status: 'pending',
      createdAt: nowTimeLabel(),
    };
    if (pushRollRequest(reqItem)) {
      created.push(reqItem);
    }
  }

  if (created.length > 0) return created;

  // 2. Fallback: formato blockquote de Dungeon_Master.md:
  // 🎲 **Tirada requerida ([[Nombre_PJ]]):** Lanza **1d20 + 5** (*Percepción*)
  // 🎲 **Salvación de Destreza ([[Nombre_PJ]]):** Lanza **1d20 + 4**
  // 🎲 **Ataque ([[Nombre_PJ]]):** Lanza **1d20 + 4**
  const fallbackRegex =
    /🎲\s*\*\*(Tirada requerida|Salvaci[oó]n de [^*(\n]+|Ataque)\s*\(\[\[?([^)\]]+)\]\]?\):\*\*[^\n]*1d20\s*([+\-\u2212]\s*\d+)?[^\n]*?(?:\(\*([^*)\n]+)\*\))?/gi;
  while ((match = fallbackRegex.exec(fullText)) !== null) {
    const kindRaw = match[1].trim();
    const charRaw = match[2].trim();
    const explicitModRaw = (match[3] || '').trim();
    const parenSkillRaw = (match[4] || '').trim();

    const skillOrAbility = parenSkillRaw || kindRaw;
    if (isNonD20RollText(skillOrAbility)) continue;

    const char = findCharacterByHint(charRaw);
    if (!char) continue;

    const explicitMod = explicitModRaw
      ? parseInt(explicitModRaw.replace('\u2212', '-').replace(/\s+/g, ''), 10)
      : NaN;
    const modifier = Number.isFinite(explicitMod)
      ? explicitMod
      : resolveSkillOrAbilityModifier(char, skillOrAbility);

    // Buscar si en la misma línea hay "CD 15" o "DC 15"
    const lineSlice = fullText.slice(
      Math.max(0, match.index - 20),
      Math.min(fullText.length, match.index + 220)
    );
    const dcMatch = lineSlice.match(/\b(?:CD|DC|CA)\s*(\d+)/i);

    const reqItem: DmRollRequest = {
      id: `roll-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      characterId: char.id,
      characterName: char.name.replace(/_/g, ' '),
      skillOrAbility,
      modifier,
      dc: dcMatch ? parseInt(dcMatch[1], 10) : null,
      mode: parseAdvantageMode(lineSlice),
      source: 'agy',
      status: 'pending',
      createdAt: nowTimeLabel(),
    };
    if (pushRollRequest(reqItem)) {
      created.push(reqItem);
    }
  }

  return created;
}

function extractRequestPin(req: Request): string {
  const headerPin = req.headers['x-dm-pin'];
  if (typeof headerPin === 'string') return headerPin.trim();
  if (Array.isArray(headerPin) && headerPin[0]) return headerPin[0].trim();
  if (req.body && typeof req.body.pin === 'string') return req.body.pin.trim();
  return '';
}

function isAuthorizedDm(req: Request): boolean {
  return extractRequestPin(req) === DM_PIN;
}

function requireDmPin(req: Request, res: Response, next: NextFunction): void {
  if (!isAuthorizedDm(req)) {
    res.status(401).json({
      error: 'PIN de DM requerido o incorrecto. Desbloquea el modo DM en la barra superior.',
    });
    return;
  }
  next();
}

const app = express();
app.use(cors());
app.use(express.json());

const vaultWatcher = new VaultWatcher(VAULT_PATH);
vaultWatcher.start();

const agyRunner = new AgyRunner(VAULT_PATH, vaultWatcher.getActiveCampaign());
dmHistory = loadDmHistoryForCampaign(vaultWatcher.getActiveCampaign());

function getDmContextStats(): DmContextStats {
  return computeDmContextStats(
    activeThreadTurns,
    activeThreadChars,
    Boolean(agyRunner.getStatus().activeConversationId)
  );
}

function reloadCampaignExtras(campaign: string): void {
  const st = vaultWatcher.getState();
  progressClocks = loadClocksForCampaign(VAULT_PATH, campaign);
  epicStats = loadEpicStatsForCampaign(VAULT_PATH, campaign, st.characters);
  campaignRecap = buildOrLoadRecapForCampaign(
    VAULT_PATH,
    campaign,
    st.sessions,
    st.activeSession
  );
  tacticalMap = loadTacticalMapForCampaign(VAULT_PATH, campaign);
}

reloadCampaignExtras(vaultWatcher.getActiveCampaign());

// Conjunto de clientes SSE activos
const sseClients = new Set<Response>();

/**
 * Endpoint de estado y diagnóstico rápido
 */
app.get('/api/health', (_req: Request, res: Response) => {
  const state = vaultWatcher.getState();
  res.json({
    status: 'ok',
    vaultPath: VAULT_PATH,
    activeCampaign: state.activeCampaign,
    campaigns: state.campaigns,
    lastUpdated: state.lastUpdated,
    stats: {
      characters: state.characters.length,
      sessions: state.sessions.length,
      activeSession: state.activeSession?.title ?? null,
      quests: state.quests.length,
      entitiesIndexed: state.entityList.length,
      sseClients: sseClients.size,
    },
  });
});

/**
 * Carga inicial del estado completo de la bóveda (soporta ?campaign=...)
 */
app.get('/api/vault', (req: Request, res: Response) => {
  const requestedCampaign =
    typeof req.query.campaign === 'string' && req.query.campaign.trim()
      ? req.query.campaign.trim()
      : undefined;

  const prevCampaign = vaultWatcher.getActiveCampaign();
  if (requestedCampaign && requestedCampaign !== prevCampaign && !isAuthorizedDm(req)) {
    res.status(401).json({
      error: 'Solo el DM (con PIN) puede cambiar la campaña activa para la mesa.',
    });
    return;
  }

  const state = requestedCampaign
    ? vaultWatcher.setActiveCampaign(requestedCampaign)
    : vaultWatcher.getState();

  agyRunner.setActiveCampaign(state.activeCampaign);

  if (requestedCampaign && state.activeCampaign !== prevCampaign) {
    dmHistory = loadDmHistoryForCampaign(state.activeCampaign);
    dmSuggestions = [];
    activePoll = null;
    rollRequests = [];
    spotlightCounters = {};
    activeThreadTurns = 0;
    activeThreadChars = 0;
    reloadCampaignExtras(state.activeCampaign);
    broadcastDmControl({ type: 'dm-reset' });
    for (const msg of dmHistory) {
      broadcastDmControl({ type: 'dm-system', message: msg });
    }
    broadcastDmControl({ type: 'dm-suggestion-clear' });
    broadcastDmControl({ type: 'dm-poll-update', poll: null });
    broadcastDmControl({ type: 'dm-roll-requests-update', rollRequests: [] });
    broadcastDmControl({ type: 'dm-spotlight-update', spotlight: getSpotlightSummary() });
    broadcastDmControl({ type: 'dm-clocks-update', clocks: progressClocks });
    broadcastDmControl({ type: 'dm-epic-stats-update', epicStats });
    broadcastDmControl({ type: 'dm-recap-update', recap: campaignRecap });
    broadcastDmControl({ type: 'dm-tactical-map-update', tacticalMap });
    broadcastDmControl({ type: 'dm-context-stats', contextStats: getDmContextStats() });
    broadcastVaultState(state, 'campaign-switch', `Campañas/${state.activeCampaign}`);
  }

  res.json(state);
});

/**
 * Sirve retratos de personajes desde `Campañas/[campaña]/Personajes/`
 */
app.get('/api/portraits', (req: Request, res: Response) => {
  const campaign =
    typeof req.query.campaign === 'string' && req.query.campaign.trim()
      ? req.query.campaign.trim()
      : vaultWatcher.getActiveCampaign();
  const relFile =
    typeof req.query.file === 'string' ? req.query.file.trim() : '';

  if (!relFile || relFile.includes('..')) {
    res.status(400).json({ error: 'Parámetro de archivo inválido.' });
    return;
  }

  const ext = path.extname(relFile).toLowerCase();
  if (!['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(ext)) {
    res.status(400).json({ error: 'Formato de imagen no soportado.' });
    return;
  }

  const { dirPath: campaignsDir } = resolveCampaignsDir(VAULT_PATH);
  const charsDir = campaign
    ? path.resolve(campaignsDir, campaign, 'Personajes')
    : path.resolve(VAULT_PATH, 'Personajes');
  const fullPath = path.resolve(charsDir, relFile);

  if (!fullPath.startsWith(charsDir) || !fs.existsSync(fullPath)) {
    res.status(404).json({ error: 'Retrato no encontrado.' });
    return;
  }

  res.sendFile(fullPath);
});

/**
 * Fuerza una recarga manual del estado de la bóveda
 */
app.post('/api/refresh', (req: Request, res: Response) => {
  const requestedCampaign =
    (typeof req.body?.campaign === 'string' && req.body.campaign.trim()) ||
    (typeof req.query.campaign === 'string' && req.query.campaign.trim()) ||
    undefined;
  const state = vaultWatcher.refresh('manual-refresh', requestedCampaign);
  agyRunner.setActiveCampaign(state.activeCampaign);
  res.json(state);
});

/**
 * Stream Server-Sent Events (SSE) para sincronización en tiempo real (soporta ?campaign=...)
 */
app.get('/api/events', (req: Request, res: Response) => {
  const requestedCampaign =
    typeof req.query.campaign === 'string' && req.query.campaign.trim()
      ? req.query.campaign.trim()
      : undefined;

  const state = requestedCampaign
    ? vaultWatcher.setActiveCampaign(requestedCampaign)
    : vaultWatcher.getState();
  agyRunner.setActiveCampaign(state.activeCampaign);

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });

  // Enviar evento inicial de conexión con el estado actual
  const initialPayload = JSON.stringify({
    type: 'initial',
    timestamp: new Date().toISOString(),
    state,
  });
  res.write(`event: vault-update\ndata: ${initialPayload}\n\n`);

  sseClients.add(res);

  // Heartbeat cada 25 segundos para mantener viva la conexión
  const keepAlive = setInterval(() => {
    res.write(`: heartbeat ${Date.now()}\n\n`);
  }, 25000);

  req.on('close', () => {
    clearInterval(keepAlive);
    sseClients.delete(res);
  });
});

const server = http.createServer(app);

// Soporte dual: también exponemos WebSockets en ws://localhost:3001/ws
const wss = new WebSocketServer({ server, path: '/ws' });

function broadcastVaultState(
  state: ReturnType<typeof vaultWatcher.getState>,
  event: string,
  filePath: string
): void {
  const message = JSON.stringify({
    type: 'update',
    event,
    filePath,
    timestamp: new Date().toISOString(),
    state,
  });

  for (const client of sseClients) {
    client.write(`event: vault-update\ndata: ${message}\n\n`);
  }

  for (const wsClient of wss.clients) {
    if (wsClient.readyState === WebSocket.OPEN) {
      wsClient.send(message);
    }
  }
}

type DmBroadcastPayload =
  | DmStreamEvent
  | { type: 'dm-user-message'; message: StoredDmMessage }
  | { type: 'dm-system'; message: StoredDmMessage }
  | { type: 'dm-reset' }
  | { type: 'dm-suggestion-add'; suggestion: StoredDmSuggestion }
  | { type: 'dm-suggestion-remove'; id: string }
  | { type: 'dm-suggestion-clear' }
  | { type: 'dm-levelup-permission'; allowed: boolean }
  | { type: 'dm-poll-update'; poll: PartyPoll | null }
  | { type: 'dm-roll-requests-update'; rollRequests: DmRollRequest[] }
  | { type: 'dm-spotlight-update'; spotlight: SpotlightCharacterStat[] }
  | { type: 'dm-clocks-update'; clocks: ProgressClock[] }
  | { type: 'dm-epic-stats-update'; epicStats: CampaignEpicStats }
  | { type: 'dm-recap-update'; recap: CampaignRecapData | null }
  | { type: 'dm-tactical-map-update'; tacticalMap: TacticalMapState }
  | { type: 'dm-context-stats'; contextStats: DmContextStats }
  | {
      type: 'dm-concentration-alert';
      characterId: string;
      characterName: string;
      damageTaken: number;
      dc: number;
      conModifier: number;
    };

function broadcastDmControl(evt: DmBroadcastPayload): void {
  const sseData = JSON.stringify(evt);
  for (const client of sseClients) {
    client.write(`event: dm-event\ndata: ${sseData}\n\n`);
  }

  const wsData = JSON.stringify({ type: 'dm-event', payload: evt });
  for (const wsClient of wss.clients) {
    if (wsClient.readyState === WebSocket.OPEN) {
      wsClient.send(wsData);
    }
  }
}

function broadcastDmEvent(evt: DmStreamEvent): void {
  if (evt.type === 'dm-start') {
    pushDmHistory({
      id: `dm-${Date.now()}`,
      role: 'dm',
      content: '',
      timestamp: nowTimeLabel(),
    });
  } else if (evt.type === 'dm-chunk') {
    const last = dmHistory[dmHistory.length - 1];
    if (last && last.role === 'dm') {
      last.content += evt.text;
    } else {
      pushDmHistory({
        id: `dm-${Date.now()}`,
        role: 'dm',
        content: evt.text,
        timestamp: nowTimeLabel(),
      });
    }
  } else if (evt.type === 'dm-done') {
    const activeCamp = vaultWatcher.getActiveCampaign();
    saveDmHistoryForCampaign(activeCamp, dmHistory);
    const lastDm = [...dmHistory].reverse().find((m) => m.role === 'dm');
    const fullText = evt.fullText || lastDm?.content || '';

    activeThreadTurns += 1;
    activeThreadChars += fullText.length;
    broadcastDmControl({ type: 'dm-context-stats', contextStats: getDmContextStats() });

    const detected = extractRollRequestsFromDmText(fullText);
    if (detected.length > 0) {
      broadcastDmControl({ type: 'dm-roll-requests-update', rollRequests });
    }

    const clockResult = applyClocksFromDmText(progressClocks, fullText);
    if (clockResult.updated) {
      progressClocks = clockResult.clocks;
      saveClocksForCampaign(VAULT_PATH, activeCamp, progressClocks);
      broadcastDmControl({ type: 'dm-clocks-update', clocks: progressClocks });
    }

    const state = vaultWatcher.getState();
    const extractedRecap = extractRecapFromDmText(
      fullText,
      activeCamp,
      state.activeSession?.title || ''
    );
    if (extractedRecap) {
      campaignRecap = saveRecapForCampaign(VAULT_PATH, activeCamp, extractedRecap);
      broadcastDmControl({ type: 'dm-recap-update', recap: campaignRecap });
    }
  } else if (evt.type === 'dm-error') {
    pushDmHistory({
      id: `err-${Date.now()}`,
      role: 'error',
      content: evt.message || 'Error al comunicarse con el DM.',
      timestamp: nowTimeLabel(),
    });
  }

  broadcastDmControl(evt);
}

/**
 * Valida el PIN de DM para desbloquear acciones protegidas en el HUD
 */
app.post('/api/dm/auth', (req: Request, res: Response) => {
  if (isAuthorizedDm(req)) {
    res.json({ ok: true });
    return;
  }
  res.status(401).json({ error: 'PIN de DM incorrecto.' });
});

/**
 * Estado actual del runner del Dungeon Master (agy), historial compartido y sugerencias de jugadores
 */
app.get('/api/dm/status', (_req: Request, res: Response) => {
  const st = vaultWatcher.getState();
  if (!campaignRecap) {
    campaignRecap = buildOrLoadRecapForCampaign(
      VAULT_PATH,
      st.activeCampaign,
      st.sessions,
      st.activeSession
    );
  }
  res.json({
    ...agyRunner.getStatus(),
    messages: dmHistory,
    suggestions: dmSuggestions,
    allowPlayerLevelUp,
    activePoll,
    rollRequests,
    spotlight: getSpotlightSummary(),
    clocks: progressClocks,
    epicStats,
    recap: campaignRecap,
    tacticalMap,
    contextStats: getDmContextStats(),
  });
});

/**
 * Crea una petición de tirada manual desde el HUD (solo DM)
 */
app.post('/api/rolls/request', requireDmPin, (req: Request, res: Response) => {
  const { characterId, skillOrAbility, dc, mode, reason } = req.body as {
    characterId?: string;
    skillOrAbility?: string;
    dc?: number | string | null;
    mode?: RollAdvantageMode;
    reason?: string;
  };

  const cleanSkill = (skillOrAbility || '').trim();
  if (!cleanSkill || !characterId?.trim()) {
    res.status(400).json({ error: 'characterId y skillOrAbility son obligatorios.' });
    return;
  }

  const state = vaultWatcher.getState();
  const targets =
    characterId === 'ALL'
      ? state.characters
      : state.characters.filter(
          (c) => c.id === characterId || c.fileName === characterId
        );

  if (targets.length === 0) {
    res.status(404).json({ error: 'Personaje no encontrado.' });
    return;
  }

  const parsedDc =
    typeof dc === 'number' && Number.isFinite(dc) && dc > 0
      ? Math.trunc(dc)
      : typeof dc === 'string' && dc.trim()
      ? parseDcValue(dc)
      : null;

  const validMode: RollAdvantageMode =
    mode === 'advantage' || mode === 'disadvantage' ? mode : 'normal';

  const created: DmRollRequest[] = [];
  for (const char of targets) {
    const reqItem: DmRollRequest = {
      id: `roll-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      characterId: char.id,
      characterName: char.name.replace(/_/g, ' '),
      skillOrAbility: cleanSkill,
      modifier: resolveSkillOrAbilityModifier(char, cleanSkill),
      dc: parsedDc,
      mode: validMode,
      reason: reason?.trim() ? reason.trim().slice(0, 140) : undefined,
      source: 'dm',
      status: 'pending',
      createdAt: nowTimeLabel(),
    };
    rollRequests.push(reqItem);
    if (rollRequests.length > MAX_ROLL_REQUESTS) {
      rollRequests = rollRequests.slice(-MAX_ROLL_REQUESTS);
    }
    created.push(reqItem);
  }

  broadcastDmControl({ type: 'dm-roll-requests-update', rollRequests });
  res.status(201).json({ ok: true, created, rollRequests });
});

/**
 * Resuelve una petición de tirada (por parte del jugador o del DM) en modo Digital (HUD) o Manual (dado físico)
 */
app.post('/api/rolls/:id/resolve', (req: Request, res: Response) => {
  const reqId = String(req.params.id || '');
  const target = rollRequests.find((r) => r.id === reqId);
  if (!target) {
    res.status(404).json({ error: 'Petición de tirada no encontrada.' });
    return;
  }

  const {
    method,
    die1,
    die2,
    extraBonus,
    manualTotal,
    mode,
    autoSendToDm,
  } = req.body as {
    method?: 'digital' | 'manual-d20' | 'manual-total';
    die1?: number;
    die2?: number;
    extraBonus?: number;
    manualTotal?: number;
    mode?: RollAdvantageMode;
    autoSendToDm?: boolean;
  };

  const effectiveMode: RollAdvantageMode =
    mode === 'advantage' || mode === 'disadvantage' || mode === 'normal'
      ? mode
      : target.mode;

  const d1 = Math.trunc(Number(die1));
  if (!Number.isFinite(d1) || d1 < 1 || d1 > 20) {
    res.status(400).json({ error: 'El valor del d20 debe estar entre 1 y 20.' });
    return;
  }

  let d2: number | undefined;
  if (effectiveMode !== 'normal') {
    const parsedD2 = Math.trunc(Number(die2));
    if (!Number.isFinite(parsedD2) || parsedD2 < 1 || parsedD2 > 20) {
      res.status(400).json({
        error: 'Con Ventaja o Desventaja debes indicar ambos dados d20 (entre 1 y 20).',
      });
      return;
    }
    d2 = parsedD2;
  }

  const chosenDie =
    effectiveMode === 'advantage' && d2 !== undefined
      ? Math.max(d1, d2)
      : effectiveMode === 'disadvantage' && d2 !== undefined
      ? Math.min(d1, d2)
      : d1;

  const bonus = Number.isFinite(Number(extraBonus))
    ? Math.trunc(Number(extraBonus))
    : 0;

  const effectiveMethod: 'digital' | 'manual-d20' | 'manual-total' =
    method === 'manual-d20' || method === 'manual-total' ? method : 'digital';

  const computedTotal =
    effectiveMethod === 'manual-total' && Number.isFinite(Number(manualTotal))
      ? Math.trunc(Number(manualTotal))
      : chosenDie + target.modifier + bonus;

  const isCrit = chosenDie === 20;
  const isFumble = chosenDie === 1;
  const success =
    target.dc !== null
      ? isCrit
        ? true
        : isFumble
        ? false
        : computedTotal >= target.dc
      : null;

  target.mode = effectiveMode;
  target.status = 'resolved';
  target.resolution = {
    method: effectiveMethod,
    die1: d1,
    die2: d2,
    chosenDie,
    modifier: target.modifier,
    extraBonus: bonus,
    total: computedTotal,
    isCrit,
    isFumble,
    success,
    timestamp: nowTimeLabel(),
  };

  // Actualizar contador de protagonismo
  const counter = ensureSpotlightCounter(target.characterId);
  counter.rolls += 1;
  counter.lastActiveAt = nowTimeLabel();

  // Formatear etiqueta legible
  const methodLabel =
    effectiveMethod === 'digital'
      ? 'Digital HUD'
      : effectiveMethod === 'manual-total'
      ? 'Manual (Total directo)'
      : 'Manual (Dado físico)';
  const modeLabel =
    effectiveMode === 'advantage'
      ? ', Ventaja'
      : effectiveMode === 'disadvantage'
      ? ', Desventaja'
      : '';
  const diceDetail =
    d2 !== undefined ? `2d20 (${d1}, ${d2} → ${chosenDie})` : `1d20 (${chosenDie})`;
  const modSign =
    target.modifier >= 0 ? `+ ${target.modifier}` : `- ${Math.abs(target.modifier)}`;
  const bonusSign =
    bonus > 0 ? ` + ${bonus}` : bonus < 0 ? ` - ${Math.abs(bonus)}` : '';
  const critTag = isCrit
    ? ' 🌟 ¡CRÍTICO 20 NATURAL!'
    : isFumble
    ? ' 💀 ¡PIFIA 1 NATURAL!'
    : '';
  const dcOutcome =
    target.dc !== null
      ? ` vs CD ${target.dc} → ${success ? '✅ ÉXITO' : '❌ FALLO'}`
      : '';

  const logSummary = `🎲 **[[${target.characterName}]]** — Prueba de **${target.skillOrAbility}** *(${methodLabel}${modeLabel})*: ${diceDetail} ${modSign}${bonusSign} = **${computedTotal}**${critTag}${dcOutcome}.`;

  const state = vaultWatcher.getState();
  recordD20RollInStats(epicStats, {
    characterId: target.characterId,
    characterName: target.characterName,
    chosenDie,
    total: computedTotal,
    method: effectiveMethod,
    skillOrAbility: target.skillOrAbility,
    sessionTitle: state.activeSession?.title,
  });
  saveEpicStatsForCampaign(VAULT_PATH, state.activeCampaign, epicStats);

  const logged = appendSessionLiveLogEntry(state.activeSession, 'Narrativa', logSummary);
  if (logged && state.activeSession) {
    const nextState = vaultWatcher.refresh('roll-resolved');
    broadcastVaultState(nextState, 'change', state.activeSession.filePath);
  }

  const sysMsg: StoredDmMessage = {
    id: `sys-${Date.now()}`,
    role: 'system',
    content: `🎲 ${target.characterName} tiró ${target.skillOrAbility} (${methodLabel}${modeLabel}): ${diceDetail} ${modSign}${bonusSign} = ${computedTotal}${critTag}${dcOutcome}`,
    timestamp: nowTimeLabel(),
  };
  pushDmHistory(sysMsg);
  broadcastDmControl({ type: 'dm-system', message: sysMsg });
  broadcastDmControl({ type: 'dm-roll-requests-update', rollRequests });
  broadcastDmControl({ type: 'dm-spotlight-update', spotlight: getSpotlightSummary() });
  broadcastDmControl({ type: 'dm-epic-stats-update', epicStats });

  // Si ya no quedan tiradas pendientes y agy está libre, enviar el resultado automáticamente a agy
  const hasOtherPending = rollRequests.some((r) => r.status === 'pending');
  const shouldAutoSend = autoSendToDm !== false && !hasOtherPending && !agyRunner.getStatus().isProcessing;

  if (shouldAutoSend) {
    const dmPrompt = `Resultado de la tirada solicitada para ${target.characterName} (${target.skillOrAbility}, ${methodLabel}${modeLabel}): ${diceDetail} ${modSign}${bonusSign} = ${computedTotal}${critTag}${dcOutcome}. Narra la consecuencia y actualiza la bitácora si corresponde.`;
    const activeCampaign = vaultWatcher.getActiveCampaign();
    agyRunner
      .runPrompt(dmPrompt, { newSession: false, activeCampaign }, (evt) => {
        broadcastDmEvent(evt);
      })
      .catch((err) => {
        broadcastDmEvent({
          type: 'dm-error',
          message: err instanceof Error ? err.message : 'Error al enviar tirada a agy.',
        });
      });
  }

  res.json({
    ok: true,
    rollRequest: target,
    rollRequests,
    autoSentToDm: shouldAutoSend,
  });
});

/**
 * Permite al DM editar el resultado de una tirada o anularla (cancel) si hubo un error
 */
app.post('/api/rolls/:id/edit', requireDmPin, (req: Request, res: Response) => {
  const reqId = String(req.params.id || '');
  const target = rollRequests.find((r) => r.id === reqId);
  if (!target) {
    res.status(404).json({ error: 'Petición de tirada no encontrada.' });
    return;
  }

  const { action, newTotal, newDie } = req.body as {
    action?: 'edit' | 'cancel' | 'delete';
    newTotal?: number;
    newDie?: number;
  };

  const state = vaultWatcher.getState();

  if (action === 'delete') {
    rollRequests = rollRequests.filter((r) => r.id !== reqId);
    broadcastDmControl({ type: 'dm-roll-requests-update', rollRequests });
    res.json({ ok: true, rollRequests });
    return;
  }

  if (action === 'cancel') {
    target.status = 'cancelled';
    appendSessionLiveLogEntry(
      state.activeSession,
      'Narrativa',
      `⚠️ **Tirada anulada por el DM:** Solicitud de **${target.skillOrAbility}** para [[${target.characterName}]].`
    );
    if (state.activeSession) {
      const nextState = vaultWatcher.refresh('roll-cancelled');
      broadcastVaultState(nextState, 'change', state.activeSession.filePath);
    }
    const sysMsg: StoredDmMessage = {
      id: `sys-${Date.now()}`,
      role: 'system',
      content: `⚠️ El DM anuló la tirada de ${target.skillOrAbility} de ${target.characterName}.`,
      timestamp: nowTimeLabel(),
    };
    pushDmHistory(sysMsg);
    broadcastDmControl({ type: 'dm-system', message: sysMsg });
    broadcastDmControl({ type: 'dm-roll-requests-update', rollRequests });
    res.json({ ok: true, rollRequest: target, rollRequests });
    return;
  }

  const editedTotal = Number.isFinite(Number(newTotal))
    ? Math.trunc(Number(newTotal))
    : target.resolution?.total ?? target.modifier + 10;
  const editedDie =
    Number.isFinite(Number(newDie)) && Number(newDie) >= 1 && Number(newDie) <= 20
      ? Math.trunc(Number(newDie))
      : target.resolution?.chosenDie ?? Math.max(1, Math.min(20, editedTotal - target.modifier));

  const isCrit = editedDie === 20;
  const isFumble = editedDie === 1;
  const success =
    target.dc !== null
      ? isCrit
        ? true
        : isFumble
        ? false
        : editedTotal >= target.dc
      : null;

  target.status = 'resolved';
  target.resolution = {
    method: target.resolution?.method || 'manual-total',
    die1: editedDie,
    die2: target.resolution?.die2,
    chosenDie: editedDie,
    modifier: target.modifier,
    extraBonus: editedTotal - editedDie - target.modifier,
    total: editedTotal,
    isCrit,
    isFumble,
    success,
    timestamp: nowTimeLabel(),
    editedByDm: true,
  };

  appendSessionLiveLogEntry(
    state.activeSession,
    'Narrativa',
    `✏️ **Tirada corregida por el DM:** [[${target.characterName}]] — **${target.skillOrAbility}** ajustada a **${editedTotal}** (d20=${editedDie}).`
  );
  if (state.activeSession) {
    const nextState = vaultWatcher.refresh('roll-edited');
    broadcastVaultState(nextState, 'change', state.activeSession.filePath);
  }

  const sysMsg: StoredDmMessage = {
    id: `sys-${Date.now()}`,
    role: 'system',
    content: `✏️ El DM ajustó la tirada de ${target.skillOrAbility} de ${target.characterName} a ${editedTotal} (d20=${editedDie}).`,
    timestamp: nowTimeLabel(),
  };
  pushDmHistory(sysMsg);
  broadcastDmControl({ type: 'dm-system', message: sysMsg });
  broadcastDmControl({ type: 'dm-roll-requests-update', rollRequests });

  res.json({ ok: true, rollRequest: target, rollRequests });
});

/**
 * Reconocimientos entre Jugadores («Bravo») — Otorga Inspiración Heroica al compañero reconocido
 */
app.post('/api/mechanics/bravo', (req: Request, res: Response) => {
  const { fromCharacterId, fromName, toCharacterId, reason } = req.body as {
    fromCharacterId?: string;
    fromName?: string;
    toCharacterId?: string;
    reason?: string;
  };

  if (!toCharacterId?.trim()) {
    res.status(400).json({ error: 'Debes indicar el personaje que recibe el Bravo.' });
    return;
  }

  const state = vaultWatcher.getState();
  const toChar = state.characters.find(
    (c) => c.id === toCharacterId || c.fileName === toCharacterId
  );
  if (!toChar) {
    res.status(404).json({ error: 'Personaje destinatario no encontrado.' });
    return;
  }

  if (fromCharacterId && (fromCharacterId === toChar.id || fromCharacterId === toChar.fileName)) {
    res.status(400).json({ error: 'No puedes darte un Bravo a ti mismo; reconoce a un compañero.' });
    return;
  }

  const fromChar = fromCharacterId
    ? state.characters.find(
        (c) => c.id === fromCharacterId || c.fileName === fromCharacterId
      )
    : undefined;

  const giverLabel = fromChar
    ? fromChar.name.replace(/_/g, ' ')
    : (fromName || '').trim() || 'Un compañero de grupo';
  const receiverLabel = toChar.name.replace(/_/g, ' ');
  const cleanReason = (reason || '').trim().slice(0, 120);

  if (giverLabel.toLowerCase() === receiverLabel.toLowerCase()) {
    res.status(400).json({ error: 'No puedes darte un Bravo a ti mismo; reconoce a un compañero.' });
    return;
  }

  // Otorgar Inspiración Heroica [x] en la ficha .md
  toggleHeroicInspirationInFile(toChar, true);

  // Registrar en el medidor de protagonismo
  const toCounter = ensureSpotlightCounter(toChar.id);
  toCounter.bravosReceived += 1;
  toCounter.lastActiveAt = nowTimeLabel();

  if (fromChar) {
    const fromCounter = ensureSpotlightCounter(fromChar.id);
    fromCounter.bravosGiven += 1;
    fromCounter.actions += 1;
    fromCounter.lastActiveAt = nowTimeLabel();
  }

  // Registrar en la bitácora de la sesión activa
  appendSessionLiveLogEntry(
    state.activeSession,
    'Narrativa',
    `👏 **¡Bravo de Rol!** **${giverLabel}** reconoció la interpretación de [[${receiverLabel}]]${
      cleanReason ? ` *("${cleanReason}")*` : ''
    } → **Inspiración Heroica** otorgada.`
  );

  const nextState = vaultWatcher.refresh('player-bravo');
  broadcastVaultState(nextState, 'change', toChar.filePath);

  const sysMsg: StoredDmMessage = {
    id: `sys-${Date.now()}`,
    role: 'system',
    content: `👏 ¡Bravo! ${giverLabel} reconoció a ${receiverLabel}${
      cleanReason ? ` («${cleanReason}»)` : ''
    } → ⭐ Inspiración Heroica otorgada.`,
    timestamp: nowTimeLabel(),
  };
  pushDmHistory(sysMsg);
  broadcastDmControl({ type: 'dm-system', message: sysMsg });
  broadcastDmControl({ type: 'dm-spotlight-update', spotlight: getSpotlightSummary() });

  addEpicMomentToStats(epicStats, {
    characterName: receiverLabel,
    title: `👏 ¡Bravo de Rol de ${giverLabel}!`,
    detail: cleanReason
      ? `Reconocido por "${cleanReason}" → Obtuvo Inspiración Heroica.`
      : `${giverLabel} destacó su interpretación → Obtuvo Inspiración Heroica.`,
    kind: 'bravo',
    sessionTitle: state.activeSession?.title,
  });
  saveEpicStatsForCampaign(VAULT_PATH, state.activeCampaign, epicStats);
  broadcastDmControl({ type: 'dm-epic-stats-update', epicStats });

  res.json({
    ok: true,
    state: nextState,
    spotlight: getSpotlightSummary(),
    epicStats,
  });
});

/**
 * Ajusta o reinicia el Medidor de Equilibrio de Protagonismo (solo DM)
 */
app.post('/api/dm/spotlight/bump', requireDmPin, (req: Request, res: Response) => {
  const { characterId } = req.body as { characterId?: string };
  const state = vaultWatcher.getState();
  const char = state.characters.find((c) => c.id === characterId || c.fileName === characterId);
  if (!char) {
    res.status(404).json({ error: 'Personaje no encontrado.' });
    return;
  }
  const counter = ensureSpotlightCounter(char.id);
  counter.actions += 1;
  counter.lastActiveAt = nowTimeLabel();
  const spotlight = getSpotlightSummary();
  broadcastDmControl({ type: 'dm-spotlight-update', spotlight });
  res.json({ ok: true, spotlight });
});

app.post('/api/dm/spotlight/reset', requireDmPin, (_req: Request, res: Response) => {
  spotlightCounters = {};
  const spotlight = getSpotlightSummary();
  broadcastDmControl({ type: 'dm-spotlight-update', spotlight });
  res.json({ ok: true, spotlight });
});

/**
 * Relojes de Progreso (Clocks) — Crear, avanzar/retroceder o eliminar relojes (solo DM)
 */
app.post('/api/clocks', requireDmPin, (req: Request, res: Response) => {
  const { title, segments, current, category } = req.body as {
    title?: string;
    segments?: number;
    current?: number;
    category?: ClockCategory;
  };

  const cleanTitle = (title || '').trim().slice(0, 120);
  if (!cleanTitle) {
    res.status(400).json({ error: 'El título del reloj es obligatorio.' });
    return;
  }

  const segs = Math.max(2, Math.min(16, Math.trunc(Number(segments) || 6)));
  const curr = Math.max(0, Math.min(segs, Math.trunc(Number(current) || 0)));
  const cat: ClockCategory =
    category === 'quest' || category === 'countdown' ? category : 'threat';

  const newClock: ProgressClock = {
    id: `clock-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: cleanTitle,
    current: curr,
    segments: segs,
    category: cat,
    completed: curr >= segs,
    updatedAt: nowTimeLabel(),
  };

  progressClocks.push(newClock);
  saveClocksForCampaign(VAULT_PATH, vaultWatcher.getActiveCampaign(), progressClocks);
  broadcastDmControl({ type: 'dm-clocks-update', clocks: progressClocks });
  res.status(201).json({ ok: true, clock: newClock, clocks: progressClocks });
});

app.post('/api/clocks/:id/update', requireDmPin, (req: Request, res: Response) => {
  const clockId = String(req.params.id || '');
  const target = progressClocks.find((c) => c.id === clockId);
  if (!target) {
    res.status(404).json({ error: 'Reloj no encontrado.' });
    return;
  }

  const { action, delta, current, title, segments, category } = req.body as {
    action?: 'update' | 'delete';
    delta?: number;
    current?: number;
    title?: string;
    segments?: number;
    category?: ClockCategory;
  };

  if (action === 'delete') {
    progressClocks = progressClocks.filter((c) => c.id !== clockId);
    saveClocksForCampaign(VAULT_PATH, vaultWatcher.getActiveCampaign(), progressClocks);
    broadcastDmControl({ type: 'dm-clocks-update', clocks: progressClocks });
    res.json({ ok: true, clocks: progressClocks });
    return;
  }

  if (typeof title === 'string' && title.trim()) {
    target.title = title.trim().slice(0, 120);
  }
  if (typeof segments === 'number' && Number.isFinite(segments)) {
    target.segments = Math.max(2, Math.min(16, Math.trunc(segments)));
  }
  if (category === 'threat' || category === 'quest' || category === 'countdown') {
    target.category = category;
  }
  if (typeof delta === 'number' && Number.isFinite(delta)) {
    target.current = Math.max(
      0,
      Math.min(target.segments, target.current + Math.trunc(delta))
    );
  } else if (typeof current === 'number' && Number.isFinite(current)) {
    target.current = Math.max(0, Math.min(target.segments, Math.trunc(current)));
  }

  target.completed = target.current >= target.segments;
  target.updatedAt = nowTimeLabel();

  saveClocksForCampaign(VAULT_PATH, vaultWatcher.getActiveCampaign(), progressClocks);
  broadcastDmControl({ type: 'dm-clocks-update', clocks: progressClocks });
  res.json({ ok: true, clock: target, clocks: progressClocks });
});

/**
 * Registra una tirada libre de d20 en las Estadísticas de Tiradas y Momentos Épicos
 */
app.post('/api/rolls/record-stat', (req: Request, res: Response) => {
  const { characterId, characterName, chosenDie, total, method, skillOrAbility } =
    req.body as {
      characterId?: string;
      characterName?: string;
      chosenDie?: number;
      total?: number;
      method?: 'digital' | 'manual-d20' | 'manual-total';
      skillOrAbility?: string;
    };

  const die = Math.trunc(Number(chosenDie));
  if (!Number.isFinite(die) || die < 1 || die > 20) {
    res.status(400).json({ error: 'chosenDie debe ser un valor entre 1 y 20.' });
    return;
  }

  const state = vaultWatcher.getState();
  const char =
    (characterId &&
      state.characters.find(
        (c) => c.id === characterId || c.fileName === characterId
      )) ||
    (characterName && findCharacterByHint(characterName)) ||
    state.characters[0];

  const effId = char?.id || characterId || 'party';
  const effName =
    char?.name.replace(/_/g, ' ') || (characterName || 'Aventurero').trim();

  recordD20RollInStats(epicStats, {
    characterId: effId,
    characterName: effName,
    chosenDie: die,
    total: Number.isFinite(Number(total)) ? Math.trunc(Number(total)) : die,
    method: method === 'manual-d20' || method === 'manual-total' ? method : 'digital',
    skillOrAbility: (skillOrAbility || 'Tirada de d20').trim(),
    sessionTitle: state.activeSession?.title,
  });
  saveEpicStatsForCampaign(VAULT_PATH, state.activeCampaign, epicStats);
  broadcastDmControl({ type: 'dm-epic-stats-update', epicStats });

  res.json({ ok: true, epicStats });
});

/**
 * Añade un Momento Épico manual al Salón de la Fama de la campaña
 */
app.post('/api/epic-moments', (req: Request, res: Response) => {
  const { characterName, title, detail, kind } = req.body as {
    characterName?: string;
    title?: string;
    detail?: string;
    kind?: EpicMomentKind;
  };

  if (!title?.trim()) {
    res.status(400).json({ error: 'El título del momento épico es obligatorio.' });
    return;
  }

  const state = vaultWatcher.getState();
  const validKind: EpicMomentKind =
    kind === 'nat20' || kind === 'nat1' || kind === 'bravo' ? kind : 'clutch';

  const moment = addEpicMomentToStats(epicStats, {
    characterName: (characterName || 'Grupo de Aventureros').trim().slice(0, 60),
    title: title.trim().slice(0, 120),
    detail: (detail || '').trim().slice(0, 280),
    kind: validKind,
    sessionTitle: state.activeSession?.title,
  });

  saveEpicStatsForCampaign(VAULT_PATH, state.activeCampaign, epicStats);
  broadcastDmControl({ type: 'dm-epic-stats-update', epicStats });
  res.status(201).json({ ok: true, moment, epicStats });
});

app.delete('/api/epic-moments/:id', requireDmPin, (req: Request, res: Response) => {
  const id = String(req.params.id || '');
  epicStats.hallOfFame = epicStats.hallOfFame.filter((m) => m.id !== id);
  saveEpicStatsForCampaign(
    VAULT_PATH,
    vaultWatcher.getActiveCampaign(),
    epicStats
  );
  broadcastDmControl({ type: 'dm-epic-stats-update', epicStats });
  res.json({ ok: true, epicStats });
});

/**
 * Guarda o actualiza el Resumen «Previamente en…» y escribe `Resumen_Ultima_Sesion.md` en la carpeta de la campaña
 */
app.post('/api/dm/recap/save', requireDmPin, (req: Request, res: Response) => {
  const { lines, title, sessionTitle } = req.body as {
    lines?: string[];
    title?: string;
    sessionTitle?: string;
  };

  const st = vaultWatcher.getState();
  const cleanLines = Array.isArray(lines)
    ? lines.map((l) => String(l).trim()).filter(Boolean).slice(0, 8)
    : [];

  const baseRecap =
    cleanLines.length > 0
      ? {
          title:
            (title || '').trim() ||
            `Previamente en ${st.activeCampaign.replace(/_/g, ' ') || 'la Campaña'}…`,
          sessionTitle:
            (sessionTitle || '').trim() ||
            st.activeSession?.title ||
            'Sesión Reciente',
          lines: cleanLines,
          summaryMarkdown: cleanLines.map((l) => `- ${l}`).join('\n'),
          updatedAt: nowTimeLabel(),
        }
      : buildOrLoadRecapForCampaign(
          VAULT_PATH,
          st.activeCampaign,
          st.sessions,
          st.activeSession
        );

  if (!baseRecap) {
    res.status(400).json({
      error: 'No se encontró contenido de resumen en las sesiones ni líneas enviadas.',
    });
    return;
  }

  campaignRecap = saveRecapForCampaign(VAULT_PATH, st.activeCampaign, baseRecap);
  broadcastDmControl({ type: 'dm-recap-update', recap: campaignRecap });
  res.json({ ok: true, recap: campaignRecap });
});

/**
 * Mapa Táctico Simple (Opcional) — Configuración general y sincronización con Combate (solo DM)
 */
app.post('/api/tactical-map/config', requireDmPin, (req: Request, res: Response) => {
  const {
    enabled,
    cols,
    rows,
    allowPlayerMove,
    backgroundImageUrl,
    action,
  } = req.body as {
    enabled?: boolean;
    cols?: number;
    rows?: number;
    allowPlayerMove?: boolean;
    backgroundImageUrl?: string;
    action?: 'sync-combat' | 'reset';
  };

  const st = vaultWatcher.getState();

  if (action === 'reset') {
    tacticalMap = {
      ...createDefaultTacticalMap(),
      enabled: tacticalMap.enabled,
      cols: tacticalMap.cols,
      rows: tacticalMap.rows,
    };
  } else if (action === 'sync-combat') {
    tacticalMap = syncTacticalMapWithCombat(
      tacticalMap,
      st.characters,
      st.activeSession
    );
  } else {
    if (typeof enabled === 'boolean') tacticalMap.enabled = enabled;
    if (typeof allowPlayerMove === 'boolean') {
      tacticalMap.allowPlayerMove = allowPlayerMove;
    }
    if (typeof cols === 'number' && Number.isFinite(cols)) {
      tacticalMap.cols = Math.max(8, Math.min(24, Math.trunc(cols)));
    }
    if (typeof rows === 'number' && Number.isFinite(rows)) {
      tacticalMap.rows = Math.max(6, Math.min(20, Math.trunc(rows)));
    }
    if (typeof backgroundImageUrl === 'string') {
      tacticalMap.backgroundImageUrl = backgroundImageUrl.trim() || undefined;
    }
    tacticalMap.updatedAt = nowTimeLabel();
  }

  saveTacticalMapForCampaign(VAULT_PATH, st.activeCampaign, tacticalMap);
  broadcastDmControl({ type: 'dm-tactical-map-update', tacticalMap });
  res.json({ ok: true, tacticalMap });
});

/**
 * Añade, edita o elimina una ficha (token) en el Mapa Táctico (solo DM)
 */
app.post('/api/tactical-map/token', requireDmPin, (req: Request, res: Response) => {
  const { action, id, name, kind, size, x, y, hpLabel } = req.body as {
    action?: 'add' | 'delete';
    id?: string;
    name?: string;
    kind?: TacticalTokenKind;
    size?: 1 | 2 | 3;
    x?: number;
    y?: number;
    hpLabel?: string;
  };

  if (action === 'delete' && id) {
    tacticalMap.tokens = tacticalMap.tokens.filter((t) => t.id !== id);
  } else {
    const cleanName = (name || '').trim().slice(0, 40);
    if (!cleanName) {
      res.status(400).json({ error: 'El nombre de la ficha es obligatorio.' });
      return;
    }
    const validKind: TacticalTokenKind =
      kind === 'pc' || kind === 'ally' || kind === 'object' ? kind : 'enemy';
    const validSize: 1 | 2 | 3 = size === 2 || size === 3 ? size : 1;
    const tx = Math.max(
      0,
      Math.min(
        tacticalMap.cols - validSize,
        Number.isFinite(Number(x)) ? Math.trunc(Number(x)) : 0
      )
    );
    const ty = Math.max(
      0,
      Math.min(
        tacticalMap.rows - validSize,
        Number.isFinite(Number(y)) ? Math.trunc(Number(y)) : 0
      )
    );

    const newTok: TacticalToken = {
      id: `tok-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      kind: validKind,
      x: tx,
      y: ty,
      size: validSize,
      hpLabel: hpLabel?.trim() || undefined,
    };
    tacticalMap.tokens.push(newTok);
  }

  tacticalMap.updatedAt = nowTimeLabel();
  saveTacticalMapForCampaign(
    VAULT_PATH,
    vaultWatcher.getActiveCampaign(),
    tacticalMap
  );
  broadcastDmControl({ type: 'dm-tactical-map-update', tacticalMap });
  res.json({ ok: true, tacticalMap });
});

/**
 * Mueve una ficha en el Mapa Táctico (DM siempre; Jugadores si allowPlayerMove está activo y es ficha PJ)
 */
app.post('/api/tactical-map/move', (req: Request, res: Response) => {
  const { tokenId, x, y } = req.body as {
    tokenId?: string;
    x?: number;
    y?: number;
  };

  const token = tacticalMap.tokens.find((t) => t.id === tokenId);
  if (!token) {
    res.status(404).json({ error: 'Ficha no encontrada en el mapa.' });
    return;
  }

  const dmAuth = isAuthorizedDm(req);
  if (!dmAuth && (!tacticalMap.allowPlayerMove || token.kind !== 'pc')) {
    res.status(403).json({
      error: 'Solo el DM puede mover esta ficha o el movimiento de jugadores está bloqueado.',
    });
    return;
  }

  const nextX = Math.max(
    0,
    Math.min(tacticalMap.cols - token.size, Math.trunc(Number(x) || 0))
  );
  const nextY = Math.max(
    0,
    Math.min(tacticalMap.rows - token.size, Math.trunc(Number(y) || 0))
  );

  token.x = nextX;
  token.y = nextY;
  tacticalMap.updatedAt = nowTimeLabel();

  saveTacticalMapForCampaign(
    VAULT_PATH,
    vaultWatcher.getActiveCampaign(),
    tacticalMap
  );
  broadcastDmControl({ type: 'dm-tactical-map-update', tacticalMap });
  res.json({ ok: true, tacticalMap });
});

/**
 * Pinta o borra terreno táctico en una casilla (solo DM)
 */
app.post('/api/tactical-map/terrain', requireDmPin, (req: Request, res: Response) => {
  const { x, y, type } = req.body as {
    x?: number;
    y?: number;
    type?: TacticalTerrainType | 'clear';
  };

  const cx = Math.trunc(Number(x));
  const cy = Math.trunc(Number(y));
  if (
    !Number.isFinite(cx) ||
    !Number.isFinite(cy) ||
    cx < 0 ||
    cy < 0 ||
    cx >= tacticalMap.cols ||
    cy >= tacticalMap.rows
  ) {
    res.status(400).json({ error: 'Coordenada fuera del mapa.' });
    return;
  }

  const key = `${cx},${cy}`;
  if (!type || type === 'clear') {
    delete tacticalMap.terrain[key];
  } else {
    tacticalMap.terrain[key] = type;
  }
  tacticalMap.updatedAt = nowTimeLabel();

  saveTacticalMapForCampaign(
    VAULT_PATH,
    vaultWatcher.getActiveCampaign(),
    tacticalMap
  );
  broadcastDmControl({ type: 'dm-tactical-map-update', tacticalMap });
  res.json({ ok: true, tacticalMap });
});

/**
 * Reclama un objeto del botín de la sesión y lo añade al inventario de un personaje
 */
app.post('/api/loot/claim-item', (req: Request, res: Response) => {
  const { itemText, characterId, sessionId } = req.body as {
    itemText?: string;
    characterId?: string;
    sessionId?: string;
  };

  if (!itemText?.trim() || !characterId?.trim()) {
    res.status(400).json({ error: 'itemText y characterId son obligatorios.' });
    return;
  }

  const state = vaultWatcher.getState();
  const char = state.characters.find((c) => c.id === characterId || c.fileName === characterId);
  const session =
    (sessionId && state.sessions.find((s) => s.id === sessionId)) || state.activeSession;

  if (!char || !session) {
    res.status(404).json({ error: 'Personaje o sesión no encontrados.' });
    return;
  }

  const removed = removeItemFromSessionLoot(session, itemText);
  if (!removed) {
    res.status(404).json({ error: 'El objeto ya fue repartido o no está en el botín.' });
    return;
  }

  addItemToCharacterFile(char, itemText);
  const nextState = vaultWatcher.refresh('loot-claim');
  broadcastVaultState(nextState, 'change', char.filePath);

  const sysMsg: StoredDmMessage = {
    id: `sys-${Date.now()}`,
    role: 'system',
    content: `🎒 ${char.name.replace(/_/g, ' ')} reclamó del botín: ${itemText.trim()}`,
    timestamp: nowTimeLabel(),
  };
  pushDmHistory(sysMsg);
  broadcastDmControl({ type: 'dm-system', message: sysMsg });

  res.json({ ok: true, state: nextState });
});

/**
 * Reparte las monedas del botín de la sesión (a un PJ o equitativamente entre todo el grupo)
 */
app.post('/api/loot/distribute-coins', (req: Request, res: Response) => {
  const { mode, characterId, sessionId } = req.body as {
    mode?: 'equal' | 'single';
    characterId?: string;
    sessionId?: string;
  };

  const state = vaultWatcher.getState();
  const session =
    (sessionId && state.sessions.find((s) => s.id === sessionId)) || state.activeSession;

  if (!session) {
    res.status(404).json({ error: 'Sesión no encontrada.' });
    return;
  }

  const pool = parseSessionCoins(session.discoveries.coins || '');
  const totalAny = pool.pc + pool.pp + pool.pe + pool.po + pool.ppt;
  if (totalAny === 0) {
    res.status(400).json({ error: 'No hay monedas disponibles para repartir en esta sesión.' });
    return;
  }

  if (mode === 'single') {
    const char = state.characters.find((c) => c.id === characterId || c.fileName === characterId);
    if (!char) {
      res.status(404).json({ error: 'Personaje destino no encontrado.' });
      return;
    }
    updateCharacterCurrenciesInFile(char, pool);
    updateSessionCoinsLine(session, { pc: 0, pp: 0, pe: 0, po: 0, ppt: 0 });
    const nextState = vaultWatcher.refresh('loot-coins');
    broadcastVaultState(nextState, 'change', char.filePath);

    const sysMsg: StoredDmMessage = {
      id: `sys-${Date.now()}`,
      role: 'system',
      content: `🪙 ${char.name.replace(/_/g, ' ')} recogió las monedas del botín.`,
      timestamp: nowTimeLabel(),
    };
    pushDmHistory(sysMsg);
    broadcastDmControl({ type: 'dm-system', message: sysMsg });

    res.json({ ok: true, state: nextState });
    return;
  }

  if (state.characters.length === 0) {
    res.status(400).json({ error: 'No hay personajes en la campaña para repartir.' });
    return;
  }

  const count = state.characters.length;
  const share: CharacterCurrencies = {
    pc: Math.floor(pool.pc / count),
    pp: Math.floor(pool.pp / count),
    pe: Math.floor(pool.pe / count),
    po: Math.floor(pool.po / count),
    ppt: Math.floor(pool.ppt / count),
  };
  const remainder: CharacterCurrencies = {
    pc: pool.pc % count,
    pp: pool.pp % count,
    pe: pool.pe % count,
    po: pool.po % count,
    ppt: pool.ppt % count,
  };

  for (const char of state.characters) {
    updateCharacterCurrenciesInFile(char, share);
  }
  updateSessionCoinsLine(session, remainder);

  const nextState = vaultWatcher.refresh('loot-coins-equal');
  broadcastVaultState(nextState, 'change', session.filePath);

  const sysMsg: StoredDmMessage = {
    id: `sys-${Date.now()}`,
    role: 'system',
    content: `🪙 Botín de monedas repartido equitativamente entre ${count} aventureros.`,
    timestamp: nowTimeLabel(),
  };
  pushDmHistory(sysMsg);
  broadcastDmControl({ type: 'dm-system', message: sysMsg });

  res.json({ ok: true, state: nextState });
});

/**
 * Comercio / transferencia directa de monedas e ítems entre personajes
 */
app.post('/api/trade', (req: Request, res: Response) => {
  const { fromCharacterId, toCharacterId, itemText, coins } = req.body as {
    fromCharacterId?: string;
    toCharacterId?: string;
    itemText?: string;
    coins?: Partial<CharacterCurrencies>;
  };

  if (!fromCharacterId || !toCharacterId || fromCharacterId === toCharacterId) {
    res.status(400).json({ error: 'Debes elegir dos personajes distintos para comerciar.' });
    return;
  }

  const state = vaultWatcher.getState();
  const fromChar = state.characters.find(
    (c) => c.id === fromCharacterId || c.fileName === fromCharacterId
  );
  const toChar = state.characters.find(
    (c) => c.id === toCharacterId || c.fileName === toCharacterId
  );

  if (!fromChar || !toChar) {
    res.status(404).json({ error: 'Uno de los personajes no existe.' });
    return;
  }

  const coinKeys: (keyof CharacterCurrencies)[] = ['pc', 'pp', 'pe', 'po', 'ppt'];
  const cleanCoins: CharacterCurrencies = { pc: 0, pp: 0, pe: 0, po: 0, ppt: 0 };
  let hasCoins = false;

  if (coins) {
    for (const k of coinKeys) {
      const val = Math.max(0, Math.floor(Number(coins[k] || 0)));
      if (val > fromChar.currencies[k]) {
        res.status(400).json({
          error: `${fromChar.name.replace(/_/g, ' ')} no tiene suficiente ${k.toUpperCase()}.`,
        });
        return;
      }
      if (val > 0) {
        cleanCoins[k] = val;
        hasCoins = true;
      }
    }
  }

  const hasItem = Boolean(itemText && itemText.trim());
  if (!hasItem && !hasCoins) {
    res.status(400).json({ error: 'Selecciona al menos un objeto o monedas para transferir.' });
    return;
  }

  if (hasItem && itemText) {
    const removed = removeItemFromCharacterFile(fromChar, itemText);
    if (!removed) {
      res.status(404).json({ error: 'El objeto seleccionado no se encontró en el inventario origen.' });
      return;
    }
    addItemToCharacterFile(toChar, itemText);
  }

  if (hasCoins) {
    updateCharacterCurrenciesInFile(fromChar, {
      pc: -cleanCoins.pc,
      pp: -cleanCoins.pp,
      pe: -cleanCoins.pe,
      po: -cleanCoins.po,
      ppt: -cleanCoins.ppt,
    });
    updateCharacterCurrenciesInFile(toChar, cleanCoins);
  }

  const nextState = vaultWatcher.refresh('player-trade');
  broadcastVaultState(nextState, 'change', toChar.filePath);

  const summaryParts: string[] = [];
  if (hasItem && itemText) summaryParts.push(itemText.trim());
  if (hasCoins) {
    const cList = coinKeys
      .filter((k) => cleanCoins[k] > 0)
      .map((k) => `${cleanCoins[k]} ${k.toUpperCase()}`);
    summaryParts.push(cList.join(', '));
  }

  const sysMsg: StoredDmMessage = {
    id: `sys-${Date.now()}`,
    role: 'system',
    content: `🤝 Comercio: ${fromChar.name.replace(/_/g, ' ')} entregó ${summaryParts.join(
      ' y '
    )} a ${toChar.name.replace(/_/g, ' ')}.`,
    timestamp: nowTimeLabel(),
  };
  pushDmHistory(sysMsg);
  broadcastDmControl({ type: 'dm-system', message: sysMsg });

  res.json({ ok: true, state: nextState });
});

/**
 * Crea una nueva votación rápida de grupo (Party Poll) — solo DM
 */
app.post('/api/polls', requireDmPin, (req: Request, res: Response) => {
  const { question, options } = req.body as {
    question?: string;
    options?: string[];
  };

  if (!question?.trim() || !Array.isArray(options) || options.filter((o) => o.trim()).length < 2) {
    res.status(400).json({ error: 'La votación requiere una pregunta y al menos 2 opciones.' });
    return;
  }

  activePoll = {
    id: `poll-${Date.now()}`,
    question: question.trim().slice(0, 200),
    options: options
      .map((o) => o.trim())
      .filter(Boolean)
      .slice(0, 6)
      .map((label, idx) => ({
        id: `opt-${idx + 1}`,
        label: label.slice(0, 100),
        votes: [],
      })),
    createdAt: nowTimeLabel(),
    closed: false,
  };

  broadcastDmControl({ type: 'dm-poll-update', poll: activePoll });
  res.status(201).json({ ok: true, poll: activePoll });
});

/**
 * Registra o cambia el voto de un jugador en la votación activa
 */
app.post('/api/polls/vote', (req: Request, res: Response) => {
  if (!activePoll || activePoll.closed) {
    res.status(400).json({ error: 'No hay ninguna votación abierta en este momento.' });
    return;
  }

  const { voterName, optionId } = req.body as {
    voterName?: string;
    optionId?: string;
  };

  const cleanVoter = (voterName || 'Jugador').trim().slice(0, 60) || 'Jugador';
  const targetOption = activePoll.options.find((o) => o.id === optionId);
  if (!targetOption) {
    res.status(404).json({ error: 'Opción de votación no encontrada.' });
    return;
  }

  for (const opt of activePoll.options) {
    opt.votes = opt.votes.filter((v) => v.toLowerCase() !== cleanVoter.toLowerCase());
  }
  targetOption.votes.push(cleanVoter);

  broadcastDmControl({ type: 'dm-poll-update', poll: activePoll });
  res.json({ ok: true, poll: activePoll });
});

/**
 * Cierra o limpia la votación activa — solo DM
 */
app.post('/api/polls/close', requireDmPin, (req: Request, res: Response) => {
  const { clear } = req.body as { clear?: boolean };
  if (clear || !activePoll) {
    activePoll = null;
  } else {
    activePoll = { ...activePoll, closed: true };
  }
  broadcastDmControl({ type: 'dm-poll-update', poll: activePoll });
  res.json({ ok: true, poll: activePoll });
});

/**
 * Acciones mecánicas instantáneas en fichas `.md` (0 tokens de IA, solo DM)
 */
app.post('/api/mechanics/hp', requireDmPin, (req: Request, res: Response) => {
  const { characterId, delta } = req.body as { characterId?: string; delta?: number };
  const state = vaultWatcher.getState();
  const char = state.characters.find((c) => c.id === characterId || c.fileName === characterId);
  if (!char || typeof delta !== 'number' || !Number.isFinite(delta)) {
    res.status(400).json({ error: 'characterId y delta numérico son obligatorios.' });
    return;
  }

  const result = adjustCharacterHpInFile(char, Math.trunc(delta));
  const nextState = vaultWatcher.refresh('mechanics-hp');
  broadcastVaultState(nextState, 'change', char.filePath);

  if (result.needsConcentrationCheck) {
    broadcastDmControl({
      type: 'dm-concentration-alert',
      characterId: char.id,
      characterName: char.name.replace(/_/g, ' '),
      damageTaken: result.damageTaken,
      dc: result.concentrationDc,
      conModifier: char.attributes.CON.modifier,
    });
  }

  res.json({ ok: true, ...result, state: nextState });
});

app.post('/api/mechanics/inspiration', requireDmPin, (req: Request, res: Response) => {
  const { characterId, active } = req.body as { characterId?: string; active?: boolean };
  const state = vaultWatcher.getState();
  const char = state.characters.find((c) => c.id === characterId || c.fileName === characterId);
  if (!char) {
    res.status(404).json({ error: 'Personaje no encontrado.' });
    return;
  }
  const nextVal = toggleHeroicInspirationInFile(char, active);
  const nextState = vaultWatcher.refresh('mechanics-inspiration');
  broadcastVaultState(nextState, 'change', char.filePath);
  res.json({ ok: true, heroicInspiration: nextVal, state: nextState });
});

app.post('/api/mechanics/death-saves', requireDmPin, (req: Request, res: Response) => {
  const { characterId, successes, failures } = req.body as {
    characterId?: string;
    successes?: number;
    failures?: number;
  };
  const state = vaultWatcher.getState();
  const char = state.characters.find((c) => c.id === characterId || c.fileName === characterId);
  if (!char) {
    res.status(404).json({ error: 'Personaje no encontrado.' });
    return;
  }
  setDeathSavesInFile(
    char,
    typeof successes === 'number' ? successes : char.deathSaves.successes,
    typeof failures === 'number' ? failures : char.deathSaves.failures
  );
  const nextState = vaultWatcher.refresh('mechanics-death-saves');
  broadcastVaultState(nextState, 'change', char.filePath);
  res.json({ ok: true, state: nextState });
});

app.post('/api/mechanics/condition', requireDmPin, (req: Request, res: Response) => {
  const { characterId, condition, active } = req.body as {
    characterId?: string;
    condition?: string;
    active?: boolean;
  };
  const state = vaultWatcher.getState();
  const char = state.characters.find((c) => c.id === characterId || c.fileName === characterId);
  if (!char || !condition?.trim()) {
    res.status(400).json({ error: 'characterId y condition son obligatorios.' });
    return;
  }
  const conditions = toggleConditionInFile(char, condition, active);
  const nextState = vaultWatcher.refresh('mechanics-condition');
  broadcastVaultState(nextState, 'change', char.filePath);
  res.json({ ok: true, conditions, state: nextState });
});

app.post('/api/mechanics/spell-slot', requireDmPin, (req: Request, res: Response) => {
  const { characterId, level, expended } = req.body as {
    characterId?: string;
    level?: number;
    expended?: number;
  };
  const state = vaultWatcher.getState();
  const char = state.characters.find((c) => c.id === characterId || c.fileName === characterId);
  if (!char || typeof level !== 'number' || typeof expended !== 'number') {
    res.status(400).json({ error: 'characterId, level y expended son obligatorios.' });
    return;
  }
  setSpellSlotExpendedInFile(char, level, expended);
  const nextState = vaultWatcher.refresh('mechanics-spell-slot');
  broadcastVaultState(nextState, 'change', char.filePath);
  res.json({ ok: true, state: nextState });
});

app.post('/api/mechanics/short-rest', requireDmPin, (req: Request, res: Response) => {
  const { entries } = req.body as {
    entries?: { characterId: string; hitDiceSpent: number; hpHealed: number }[];
  };
  if (!Array.isArray(entries) || entries.length === 0) {
    res.status(400).json({ error: 'Se requiere al menos un personaje para el Descanso Corto.' });
    return;
  }
  const state = vaultWatcher.getState();
  const summaryParts: string[] = [];

  for (const entry of entries) {
    const char = state.characters.find(
      (c) => c.id === entry.characterId || c.fileName === entry.characterId
    );
    if (!char) continue;
    applyShortRestToCharacterFile(
      char,
      Math.max(0, Math.trunc(entry.hitDiceSpent || 0)),
      Math.max(0, Math.trunc(entry.hpHealed || 0))
    );
    summaryParts.push(
      `${char.name.replace(/_/g, ' ')} (+${Math.max(0, Math.trunc(entry.hpHealed || 0))} HP)`
    );
  }

  const nextState = vaultWatcher.refresh('mechanics-short-rest');
  broadcastVaultState(nextState, 'change', 'short-rest');

  const sysMsg: StoredDmMessage = {
    id: `sys-${Date.now()}`,
    role: 'system',
    content: `⛺ Descanso Corto aplicado: ${summaryParts.join(', ')}.`,
    timestamp: nowTimeLabel(),
  };
  pushDmHistory(sysMsg);
  broadcastDmControl({ type: 'dm-system', message: sysMsg });

  res.json({ ok: true, state: nextState });
});

app.post('/api/mechanics/long-rest', requireDmPin, (_req: Request, res: Response) => {
  const state = vaultWatcher.getState();
  for (const char of state.characters) {
    applyLongRestToCharacterFile(char);
  }
  const nextState = vaultWatcher.refresh('mechanics-long-rest');
  broadcastVaultState(nextState, 'change', 'long-rest');

  const sysMsg: StoredDmMessage = {
    id: `sys-${Date.now()}`,
    role: 'system',
    content: `🌙 Descanso Largo completado: HP, espacios de conjuro y mitad de Dados de Golpe restaurados para todo el grupo.`,
    timestamp: nowTimeLabel(),
  };
  pushDmHistory(sysMsg);
  broadcastDmControl({ type: 'dm-system', message: sysMsg });

  res.json({ ok: true, state: nextState });
});

/**
 * Permite al DM habilitar o deshabilitar la subida de nivel para los jugadores
 */
app.post('/api/dm/level-up-permission', requireDmPin, (req: Request, res: Response) => {
  const { allowed } = req.body as { allowed?: boolean };
  allowPlayerLevelUp = typeof allowed === 'boolean' ? allowed : !allowPlayerLevelUp;
  broadcastDmControl({ type: 'dm-levelup-permission', allowed: allowPlayerLevelUp });
  res.json({ ok: true, allowPlayerLevelUp });
});

/**
 * Permite a un jugador ejecutar la subida de nivel cuando el DM la ha habilitado
 */
app.post('/api/dm/player-level-up', (req: Request, res: Response) => {
  if (!allowPlayerLevelUp && !isAuthorizedDm(req)) {
    res.status(403).json({
      error: 'El DM aún no ha habilitado la subida de nivel para los jugadores.',
    });
    return;
  }

  const { prompt, characterName, targetLevel, campaign } = req.body as {
    prompt?: string;
    characterName?: string;
    targetLevel?: number;
    campaign?: string;
  };

  if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
    res.status(400).json({ error: 'Los datos de subida de nivel son obligatorios.' });
    return;
  }

  if (agyRunner.getStatus().isProcessing) {
    res.status(409).json({
      error: 'El Dungeon Master está procesando otra acción. Intenta en unos segundos.',
    });
    return;
  }

  const activeCampaign =
    (typeof campaign === 'string' && campaign.trim()) ||
    vaultWatcher.getActiveCampaign();

  const label =
    typeof characterName === 'string' && characterName.trim()
      ? `⬆️ Subida de Nivel (${characterName.trim()}${
          typeof targetLevel === 'number' ? ` → Nivel ${targetLevel}` : ''
        })`
      : '⬆️ Subida de Nivel de Jugador';

  const userMsg: StoredDmMessage = {
    id: `player-${Date.now()}`,
    role: 'player',
    content: label,
    timestamp: nowTimeLabel(),
  };
  pushDmHistory(userMsg);
  broadcastDmControl({ type: 'dm-user-message', message: userMsg });

  if (recordCharacterActionFromText(userMsg.content)) {
    broadcastDmControl({ type: 'dm-spotlight-update', spotlight: getSpotlightSummary() });
  }

  agyRunner
    .runPrompt(prompt.trim(), { newSession: false, activeCampaign }, (evt) => {
      broadcastDmEvent(evt);
    })
    .catch((err) => {
      broadcastDmEvent({
        type: 'dm-error',
        message: err instanceof Error ? err.message : 'Error al procesar subida de nivel.',
      });
    });

  res.status(202).json({ ok: true, status: 'started' });
});

/**
 * Permite a cualquier jugador (sin PIN de DM) enviar una sugerencia de acción a la cola del DM
 */
app.post('/api/dm/suggestions', (req: Request, res: Response) => {
  const { playerName, text } = req.body as {
    playerName?: string;
    text?: string;
  };

  if (!text || typeof text !== 'string' || !text.trim()) {
    res.status(400).json({ error: 'El texto de la sugerencia es obligatorio.' });
    return;
  }

  const cleanPlayer =
    typeof playerName === 'string' && playerName.trim()
      ? playerName.trim().slice(0, 60)
      : 'Jugador';
  const cleanText = text.trim().slice(0, 600);

  const suggestion: StoredDmSuggestion = {
    id: `sug-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    playerName: cleanPlayer,
    text: cleanText,
    timestamp: nowTimeLabel(),
  };

  dmSuggestions.push(suggestion);
  if (dmSuggestions.length > MAX_DM_SUGGESTIONS) {
    dmSuggestions = dmSuggestions.slice(-MAX_DM_SUGGESTIONS);
  }

  if (recordCharacterActionFromText(`${cleanPlayer} ${cleanText}`)) {
    broadcastDmControl({ type: 'dm-spotlight-update', spotlight: getSpotlightSummary() });
  }

  broadcastDmControl({ type: 'dm-suggestion-add', suggestion });
  res.status(201).json({ ok: true, suggestion });
});

/**
 * Descarta una sugerencia de acción específica (solo DM)
 */
app.delete('/api/dm/suggestions/:id', requireDmPin, (req: Request, res: Response) => {
  const id = String(req.params.id || '');
  dmSuggestions = dmSuggestions.filter((s) => s.id !== id);
  broadcastDmControl({ type: 'dm-suggestion-remove', id });
  res.json({ ok: true });
});

/**
 * Limpia todas las sugerencias pendientes (solo DM)
 */
app.delete('/api/dm/suggestions', requireDmPin, (_req: Request, res: Response) => {
  dmSuggestions = [];
  broadcastDmControl({ type: 'dm-suggestion-clear' });
  res.json({ ok: true });
});

/**
 * Reinicia el hilo de conversación y limpia el historial compartido
 */
app.post('/api/dm/reset', requireDmPin, (_req: Request, res: Response) => {
  agyRunner.resetSession();
  dmHistory = [];
  activeThreadTurns = 0;
  activeThreadChars = 0;
  saveDmHistoryForCampaign(vaultWatcher.getActiveCampaign(), dmHistory);
  broadcastDmControl({ type: 'dm-reset' });
  broadcastDmControl({ type: 'dm-context-stats', contextStats: getDmContextStats() });
  res.json({ ok: true, ...agyRunner.getStatus(), contextStats: getDmContextStats() });
});

/**
 * Refresca el hilo interno de agy conservando el historial visible para los jugadores
 */
app.post('/api/dm/refresh-context', requireDmPin, (_req: Request, res: Response) => {
  agyRunner.resetSession();
  activeThreadTurns = 0;
  activeThreadChars = 0;
  const sysMsg: StoredDmMessage = {
    id: `sys-${Date.now()}`,
    role: 'system',
    content:
      '⚡ Hilo de IA refrescado para mayor velocidad. El próximo mensaje retomará la escena desde Obsidian.',
    timestamp: nowTimeLabel(),
  };
  pushDmHistory(sysMsg);
  broadcastDmControl({ type: 'dm-system', message: sysMsg });
  broadcastDmControl({ type: 'dm-context-stats', contextStats: getDmContextStats() });
  res.json({ ok: true, ...agyRunner.getStatus(), contextStats: getDmContextStats() });
});

/**
 * Aborta la ejecución actual del DM si está colgada
 */
app.post('/api/dm/abort', requireDmPin, (_req: Request, res: Response) => {
  const aborted = agyRunner.abort();
  res.json({ ok: aborted, ...agyRunner.getStatus() });
});

/**
 * Envía un prompt al Dungeon Master (agy) y transmite la respuesta por SSE y WebSocket
 */
app.post('/api/dm/prompt', requireDmPin, (req: Request, res: Response) => {
  const { prompt, displayPrompt, newSession, conversationId, campaign, suggestionId } = req.body as {
    prompt?: string;
    displayPrompt?: string;
    newSession?: boolean;
    conversationId?: string;
    campaign?: string;
    suggestionId?: string;
  };

  if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
    res.status(400).json({ error: 'El campo "prompt" es obligatorio.' });
    return;
  }

  if (agyRunner.getStatus().isProcessing) {
    res.status(409).json({
      error: 'El Dungeon Master ya está procesando una acción. Espera a que termine.',
    });
    return;
  }

  if (typeof suggestionId === 'string' && suggestionId.trim()) {
    const sid = suggestionId.trim();
    dmSuggestions = dmSuggestions.filter((s) => s.id !== sid);
    broadcastDmControl({ type: 'dm-suggestion-remove', id: sid });
  }

  const activeCampaign =
    (typeof campaign === 'string' && campaign.trim()) ||
    vaultWatcher.getActiveCampaign();

  const userMsg: StoredDmMessage = {
    id: `player-${Date.now()}`,
    role: 'player',
    content:
      typeof displayPrompt === 'string' && displayPrompt.trim()
        ? displayPrompt.trim()
        : prompt.trim(),
    timestamp: nowTimeLabel(),
  };
  pushDmHistory(userMsg);
  broadcastDmControl({ type: 'dm-user-message', message: userMsg });

  if (recordCharacterActionFromText(userMsg.content)) {
    broadcastDmControl({ type: 'dm-spotlight-update', spotlight: getSpotlightSummary() });
  }

  if (newSession) {
    activeThreadTurns = 0;
    activeThreadChars = 0;
  }
  activeThreadChars += prompt.length;

  // Ejecutar en segundo plano y emitir eventos en streaming
  agyRunner
    .runPrompt(prompt, { newSession, conversationId, activeCampaign }, (evt) => {
      broadcastDmEvent(evt);
    })
    .catch((err) => {
      broadcastDmEvent({
        type: 'dm-error',
        message: err instanceof Error ? err.message : 'Error al ejecutar agy.',
      });
    });

  res.status(202).json({ ok: true, status: 'started' });
});

wss.on('connection', (ws: WebSocket, req: http.IncomingMessage) => {
  let requestedCampaign: string | undefined;
  try {
    const parsedUrl = new URL(req.url || '', `http://localhost:${PORT}`);
    const campParam = parsedUrl.searchParams.get('campaign');
    if (campParam && campParam.trim()) {
      requestedCampaign = campParam.trim();
    }
  } catch {
    // Ignorar error de URL malformada
  }

  const state = requestedCampaign
    ? vaultWatcher.setActiveCampaign(requestedCampaign)
    : vaultWatcher.getState();
  agyRunner.setActiveCampaign(state.activeCampaign);

  ws.send(
    JSON.stringify({
      type: 'initial',
      timestamp: new Date().toISOString(),
      state,
    })
  );

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(String(raw)) as { type?: string; campaign?: string };
      if (
        (msg.type === 'set-campaign' || msg.type === 'select-campaign') &&
        typeof msg.campaign === 'string' &&
        msg.campaign.trim()
      ) {
        const nextState = vaultWatcher.setActiveCampaign(msg.campaign.trim());
        agyRunner.setActiveCampaign(nextState.activeCampaign);
        broadcastVaultState(
          nextState,
          'campaign-switch',
          `Campañas/${nextState.activeCampaign}`
        );
      }
    } catch {
      // Ignorar mensajes no JSON
    }
  });
});

// Emitir actualizaciones tanto por SSE como por WebSocket cuando Chokidar detecte cambios
vaultWatcher.onUpdate((state, event, filePath) => {
  agyRunner.setActiveCampaign(state.activeCampaign);
  broadcastVaultState(state, event, filePath);
});

// Servir frontend compilado (`client/dist`) en puerto único para partidas LAN/Tailscale
const clientDistDir = path.resolve(__dirname, '../../client/dist');
if (fs.existsSync(clientDistDir)) {
  app.use(express.static(clientDistDir));
  app.get('*', (req: Request, res: Response, next: NextFunction) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/ws')) {
      next();
      return;
    }
    res.sendFile(path.join(clientDistDir, 'index.html'));
  });
}

server.listen(PORT, () => {
  const state = vaultWatcher.getState();
  console.log('====================================================');
  console.log(`🐉 D&D 5e Live Vault HUD - Backend activo`);
  console.log(`📡 HTTP API:   http://localhost:${PORT}/api/vault`);
  console.log(`⚡ SSE Stream: http://localhost:${PORT}/api/events`);
  console.log(`🔌 WebSocket:  ws://localhost:${PORT}/ws`);
  if (fs.existsSync(clientDistDir)) {
    console.log(`🌐 Web HUD:    http://localhost:${PORT}/ (client/dist)`);
  }
  console.log(`🔐 DM PIN:     configurado (${DM_PIN.length} caracteres)`);
  console.log(`📂 Bóveda:     ${VAULT_PATH}`);
  console.log(
    `🏕️ Campaña:    ${state.activeCampaign || '(ninguna)'} (${state.campaigns.length} disponibles)`
  );
  console.log(
    `📊 Indexados:  ${state.characters.length} PJs | ${state.sessions.length} Sesiones | ${state.quests.length} Misiones | ${state.entityList.length} Entidades`
  );
  console.log('====================================================');
});

