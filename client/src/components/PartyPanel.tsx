import React, { useState } from 'react';
import {
  Shield,
  Heart,
  Sword,
  Backpack,
  Sparkles,
  AlertTriangle,
  UserCheck,
  Star,
  Coins,
  BookOpen,
  GitBranch,
  X,
  CheckCircle2,
  Circle,
  Wand2,
  FileText,
  ArrowUpCircle,
  Dices,
  Send,
  ChevronDown,
  ChevronUp,
  ChevronsDown,
  ChevronsUp,
  ArrowLeftRight,
  Pin,
  Tent,
  Award,
} from 'lucide-react';
import { CharacterSheet, VaultEntity } from '../types';
import { WikiText } from './WikiText';
import { getNextLevelXp, XP_THRESHOLDS } from '../data/dnd5eProgression';
import { LevelUpModal } from './LevelUpModal';
import { LootTradeModal } from './LootTradeModal';
import { ConditionBadge } from './ConditionBadge';
import { RestAssistantModal } from './RestAssistantModal';

const MY_CHAR_STORAGE_KEY = 'dnd_hud_my_character_id';

const QUICK_CONDITION_OPTIONS = [
  'Concentración',
  'Derribado',
  'Envenenado',
  'Aturdido',
  'Agarrado',
  'Apresado',
  'Asustado',
  'Hechizado',
  'Incapacitado',
  'Invisible',
  'Paralizado',
  'Cegado',
  'Ensordecido',
];

interface PartyPanelProps {
  characters: CharacterSheet[];
  entities: Record<string, VaultEntity>;
  conditionsMap: Record<string, string>;
  onSelectEntity: (entityName: string) => void;
  onSendPrompt?: (prompt: string, newSession?: boolean) => Promise<void> | void;
  isDmUnlocked?: boolean;
  dmPin?: string;
  allowPlayerLevelUp?: boolean;
  onToggleAllowLevelUp?: () => void;
  onSubmitLevelUp?: (character: CharacterSheet, prompt: string) => Promise<void> | void;
  myCharId?: string;
  onMyCharIdChange?: (charId: string) => void;
}

type DetailTab = 'inventory' | 'spells' | 'roadmap';

interface QuickStatRoll {
  charId: string;
  charName: string;
  stat: string;
  die: number;
  mod: number;
  total: number;
}

function rollCryptoD20(): number {
  const sides = 20;
  const maxValid = Math.floor(0x100000000 / sides) * sides;
  const array = new Uint32Array(1);
  let val = 0;
  do {
    window.crypto.getRandomValues(array);
    val = array[0];
  } while (val >= maxValid);
  return (val % sides) + 1;
}

const CharacterPortrait: React.FC<{
  char: CharacterSheet;
  sizeClass?: string;
}> = ({ char, sizeClass = 'w-12 h-12' }) => {
  const [failed, setFailed] = useState(false);

  if (char.portraitUrl && !failed) {
    return (
      <div
        className={`${sizeClass} rounded-full overflow-hidden border-2 border-[#c89b3c] shadow-[0_3px_10px_rgba(0,0,0,0.45)] bg-[#281b12] shrink-0`}
      >
        <img
          src={char.portraitUrl}
          alt={char.name.replace(/_/g, ' ')}
          onError={() => setFailed(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={`${sizeClass} rounded-full border-2 border-[#c89b3c] shadow-[0_3px_10px_rgba(0,0,0,0.45)] bg-gradient-to-b from-[#3d281a] to-[#1f130c] flex items-center justify-center shrink-0`}
    >
      <UserCheck className="w-5 h-5 text-[#e0b861]" />
    </div>
  );
};

export const PartyPanel: React.FC<PartyPanelProps> = ({
  characters,
  entities,
  conditionsMap,
  onSelectEntity,
  onSendPrompt,
  isDmUnlocked = false,
  dmPin = '',
  allowPlayerLevelUp = false,
  onToggleAllowLevelUp,
  onSubmitLevelUp,
  myCharId: externalMyCharId,
  onMyCharIdChange,
}) => {
  const canTriggerLevelUp = Boolean(
    isDmUnlocked ? onSendPrompt || onSubmitLevelUp : allowPlayerLevelUp && onSubmitLevelUp
  );
  const [detailCharId, setDetailCharId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<DetailTab>('inventory');
  const [levelUpCharId, setLevelUpCharId] = useState<string | null>(null);
  const [quickRolls, setQuickRolls] = useState<Record<string, QuickStatRoll>>({});
  const [expandedTraits, setExpandedTraits] = useState<Record<string, boolean>>({});
  const [expandedCards, setExpandedCards] = useState<Record<string, boolean>>({});
  const [isTradeOpen, setIsTradeOpen] = useState(false);
  const [isRestOpen, setIsRestOpen] = useState(false);
  const [bravoFlashId, setBravoFlashId] = useState<string | null>(null);
  const [internalMyCharId, setInternalMyCharId] = useState<string>(() => {
    try {
      return localStorage.getItem(MY_CHAR_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });

  const myCharId = externalMyCharId !== undefined ? externalMyCharId : internalMyCharId;

  const toggleMyChar = (e: React.MouseEvent, charId: string) => {
    e.stopPropagation();
    const next = myCharId === charId ? '' : charId;
    setInternalMyCharId(next);
    onMyCharIdChange?.(next);
    try {
      if (next) localStorage.setItem(MY_CHAR_STORAGE_KEY, next);
      else localStorage.removeItem(MY_CHAR_STORAGE_KEY);
    } catch {
      // Ignorar
    }
  };

  const handleQuickBravo = async (e: React.MouseEvent, targetChar: CharacterSheet) => {
    e.stopPropagation();
    const others = characters.filter((c) => c.id !== targetChar.id);
    const fromId = myCharId && myCharId !== targetChar.id ? myCharId : others[0]?.id;
    try {
      const res = await fetch('/api/mechanics/bravo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fromCharacterId: fromId,
          toCharacterId: targetChar.id,
        }),
      });
      if (res.ok) {
        setBravoFlashId(targetChar.id);
        setTimeout(() => setBravoFlashId(null), 2200);
      }
    } catch {
      // Ignorar
    }
  };

  const sortedCharacters = [...characters].sort((a, b) => {
    if (a.id === myCharId) return -1;
    if (b.id === myCharId) return 1;
    return 0;
  });

  const postMechanic = async (endpoint: string, body: Record<string, unknown>) => {
    if (!isDmUnlocked) return;
    await fetch(`/api/mechanics/${endpoint}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-dm-pin': dmPin,
      },
      body: JSON.stringify(body),
    }).catch(() => {});
  };

  const detailChar = characters.find((c) => c.id === detailCharId) || null;
  const levelUpChar = characters.find((c) => c.id === levelUpCharId) || null;

  const isCardExpanded = (charId: string): boolean => {
    if (expandedCards[charId] !== undefined) {
      return expandedCards[charId];
    }
    // Por defecto: expandido si hay 1 o 2 personajes; compacto si hay 3 o más
    return characters.length <= 2;
  };

  const allCardsExpanded =
    characters.length > 0 && characters.every((c) => isCardExpanded(c.id));

  const toggleAllCards = () => {
    const nextState = !allCardsExpanded;
    const nextMap: Record<string, boolean> = {};
    for (const c of characters) {
      nextMap[c.id] = nextState;
    }
    setExpandedCards(nextMap);
  };

  const toggleSingleCard = (e: React.MouseEvent, charId: string) => {
    e.stopPropagation();
    const current = isCardExpanded(charId);
    setExpandedCards((prev) => ({
      ...prev,
      [charId]: !current,
    }));
  };

  const getHpStatus = (current: number, max: number) => {
    const ratio = max > 0 ? Math.max(0, Math.min(1, current / max)) : 0;
    const pct = Math.round(ratio * 100);

    if (pct > 50) {
      return {
        pct,
        barColor: 'bg-emerald-500 shadow-[0_0_10px_rgba(16,185,129,0.5)]',
        textColor: 'text-emerald-400',
        borderAccent: 'border-emerald-500/40',
        label: 'Saludable',
      };
    }
    if (pct >= 25) {
      return {
        pct,
        barColor: 'bg-amber-500 shadow-[0_0_10px_rgba(245,158,11,0.5)]',
        textColor: 'text-amber-300',
        borderAccent: 'border-amber-500/40',
        label: 'Herido',
      };
    }
    return {
      pct,
      barColor: 'bg-rose-600 shadow-[0_0_12px_rgba(225,29,72,0.7)]',
      textColor: 'text-rose-400',
      borderAccent: 'border-rose-500/50',
      label: current <= 0 ? 'Caído (0 HP)' : 'Crítico',
    };
  };

  const formatMod = (mod: number) => (mod >= 0 ? `+${mod}` : `${mod}`);

  const openDetailModal = (charId: string, initialTab: DetailTab = 'inventory') => {
    setDetailCharId(charId);
    setActiveTab(initialTab);
  };

  const handleQuickStatRoll = (
    e: React.MouseEvent,
    char: CharacterSheet,
    stat: string,
    mod: number
  ) => {
    e.stopPropagation();
    const die = rollCryptoD20();
    const total = die + mod;
    setQuickRolls((prev) => ({
      ...prev,
      [char.id]: {
        charId: char.id,
        charName: char.name.replace(/_/g, ' '),
        stat,
        die,
        mod,
        total,
      },
    }));
    fetch('/api/rolls/record-stat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        characterId: char.id,
        characterName: char.name.replace(/_/g, ' '),
        chosenDie: die,
        total,
        method: 'digital',
        skillOrAbility: `Atributo ${stat}`,
      }),
    }).catch(() => {});
  };

  return (
    <>
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between px-1 gap-2">
          <div className="flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-[#e0b861]" />
            <h2 className="font-display text-sm uppercase tracking-wider text-[#f3d99d] font-bold">
              Grupo de Aventureros ({characters.length})
            </h2>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap justify-end">
            {isDmUnlocked && characters.length > 0 && (
              <button
                type="button"
                onClick={() => setIsRestOpen(true)}
                title="Asistente de Descanso Corto y Largo (0 tokens)"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg brass-btn-dark text-xs font-semibold transition-colors"
              >
                <Tent className="w-3.5 h-3.5 text-[#e0b861]" />
                <span>Descansos</span>
              </button>
            )}
            {characters.length >= 2 && (
              <button
                type="button"
                onClick={() => setIsTradeOpen(true)}
                title="Comerciar monedas o ítems entre personajes"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg brass-btn-dark text-xs font-semibold transition-colors"
              >
                <ArrowLeftRight className="w-3.5 h-3.5 text-[#e0b861]" />
                <span>Comerciar</span>
              </button>
            )}
            {isDmUnlocked && onToggleAllowLevelUp && (
              <button
                type="button"
                onClick={onToggleAllowLevelUp}
                title={
                  allowPlayerLevelUp
                    ? 'Subida de nivel habilitada para jugadores (clic para bloquear)'
                    : 'Permitir que los jugadores suban de nivel desde sus fichas'
                }
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
                  allowPlayerLevelUp ? 'brass-btn' : 'brass-btn-dark'
                }`}
              >
                <ArrowUpCircle className="w-3.5 h-3.5" />
                <span>{allowPlayerLevelUp ? 'Subida PJ: ON' : 'Subida PJ: OFF'}</span>
              </button>
            )}
            {characters.length > 0 && (
              <button
                type="button"
                onClick={toggleAllCards}
                title={
                  allCardsExpanded
                    ? 'Compactar todas las tarjetas para ver más personajes sin hacer scroll'
                    : 'Expandir atributos y rasgos de todos los personajes'
                }
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg brass-btn-dark text-xs font-semibold transition-colors"
              >
                {allCardsExpanded ? (
                  <>
                    <ChevronsUp className="w-3.5 h-3.5 text-[#e0b861]" />
                    <span>Vista Compacta</span>
                  </>
                ) : (
                  <>
                    <ChevronsDown className="w-3.5 h-3.5 text-[#e0b861]" />
                    <span>Expandir Todo</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {characters.length === 0 ? (
          <div className="rounded-xl parchment-panel p-6 text-center text-sm text-[#3a2617]">
            No se encontraron fichas de personajes en{' '}
            <code className="text-[#7a1e1e] font-bold">Personajes/</code>.
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {sortedCharacters.map((char) => {
              const hp = getHpStatus(char.hpCurrent, char.hpMax);
              const statKeys = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'] as const;
              const showDeathSaves =
                char.hpCurrent <= 0 ||
                char.deathSaves.successes > 0 ||
                char.deathSaves.failures > 0;
              const nextXp = getNextLevelXp(char.level);
              const prevXp = XP_THRESHOLDS[char.level] ?? 0;
              const canLevelUpByXp = nextXp !== null && char.xp >= nextXp;
              const xpPct =
                nextXp !== null && nextXp > prevXp
                  ? Math.max(
                      0,
                      Math.min(100, Math.round(((char.xp - prevXp) / (nextXp - prevXp)) * 100))
                    )
                  : 100;

              const activeRoll = quickRolls[char.id];
              const isTraitsExpanded = Boolean(expandedTraits[char.id]);
              const extraEntries = Object.entries(char.extraFields || {});
              const visibleTraits = isTraitsExpanded ? extraEntries : extraEntries.slice(0, 3);
              const cardExpanded = isCardExpanded(char.id);

              return (
                <article
                  key={char.id}
                  onClick={() => openDetailModal(char.id, 'inventory')}
                  className={`cursor-pointer rounded-xl parchment-panel p-3.5 hover:ring-2 hover:ring-[#e0b861]/70 transition-all group ${
                    myCharId === char.id
                      ? 'ring-2 ring-[#e0b861] shadow-[0_0_22px_rgba(224,184,97,0.35)]'
                      : ''
                  }`}
                >
                  {/* Cabecera del PJ con Retrato */}
                  <div className="flex items-start justify-between gap-2 mb-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <CharacterPortrait char={char} sizeClass="w-12 h-12" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <h3 className="font-display text-base font-extrabold text-[#3d1611] group-hover:text-[#7a1e1e] transition-colors truncate">
                            {char.name.replace(/_/g, ' ')}
                          </h3>
                          <button
                            type="button"
                            onClick={(e) => toggleMyChar(e, char.id)}
                            title={
                              myCharId === char.id
                                ? 'Quitar de Mi Personaje'
                                : 'Fijar como Mi Personaje'
                            }
                            className={`p-0.5 rounded transition-colors shrink-0 ${
                              myCharId === char.id
                                ? 'text-[#7a1e1e]'
                                : 'text-[#8c6223]/60 hover:text-[#7a1e1e]'
                            }`}
                          >
                            <Pin
                              className={`w-3.5 h-3.5 ${
                                myCharId === char.id ? 'fill-[#7a1e1e]' : ''
                              }`}
                            />
                          </button>
                          {/* Indicador de Inspiración Heroica (clickeable para DM) */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (isDmUnlocked) {
                                postMechanic('inspiration', { characterId: char.id });
                              }
                            }}
                            title={
                              isDmUnlocked
                                ? 'Clic para alternar Inspiración Heroica'
                                : char.heroicInspiration
                                ? 'Inspiración Heroica disponible'
                                : 'Sin Inspiración Heroica'
                            }
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-xs font-bold border shrink-0 ${
                              char.heroicInspiration
                                ? 'bg-[#e0b861] text-[#2b1e14] border-[#7a4b10] shadow-sm'
                                : 'bg-[#d8c194]/60 text-[#6d4f33] border-[#a88248]'
                            } ${isDmUnlocked ? 'cursor-pointer hover:scale-110 transition-transform' : 'cursor-default'}`}
                          >
                            <Star
                              className={`w-3 h-3 ${
                                char.heroicInspiration ? 'fill-[#7a1e1e] text-[#7a1e1e]' : ''
                              }`}
                            />
                          </button>
                          {/* Botón de Reconocimiento entre Jugadores («Bravo») */}
                          {characters.length >= 2 && myCharId !== char.id && (
                            <button
                              type="button"
                              onClick={(e) => handleQuickBravo(e, char)}
                              title={`Dar un «Bravo» de rol a ${char.name.replace(
                                /_/g,
                                ' '
                              )} (otorga Inspiración Heroica ⭐)`}
                              className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-extrabold border shrink-0 transition-all ${
                                bravoFlashId === char.id
                                  ? 'bg-[#7a1e1e] text-[#fff1cf] border-[#e0b861] scale-105'
                                  : 'bg-[#e0b861]/30 hover:bg-[#e0b861] text-[#3d1611] border-[#8c6223]'
                              }`}
                            >
                              <Award className="w-2.5 h-2.5 text-[#7a1e1e]" />
                              <span>{bravoFlashId === char.id ? '¡Bravo! ⭐' : 'Bravo'}</span>
                            </button>
                          )}
                        </div>
                        <p className="text-xs text-[#4a3525] font-semibold mt-0.5 truncate">
                          {char.race} •{' '}
                          <span className="text-[#7a1e1e] font-bold">{char.classAndLevel}</span>
                        </p>
                      </div>
                    </div>

                    {/* Escudo de CA + Botón Acordeón Individual */}
                    <div className="flex items-center gap-1.5 shrink-0">
                      <div
                        className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#241811] border border-[#c89b3c] shadow-inner"
                        title="Clase de Armadura (CA)"
                      >
                        <Shield className="w-4 h-4 text-[#e0b861]" />
                        <div className="text-right">
                          <div className="text-[9px] uppercase tracking-wider text-[#d4b886] leading-none font-semibold">
                            CA
                          </div>
                          <div className="font-mono text-base font-extrabold text-[#fff1cf] leading-tight">
                            {char.ac}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => toggleSingleCard(e, char.id)}
                        title={
                          cardExpanded
                            ? 'Compactar tarjeta (ocultar atributos y rasgos)'
                            : 'Desplegar atributos, PX, monedas y rasgos'
                        }
                        className="p-2 rounded-lg brass-btn-dark transition-colors"
                      >
                        {cardExpanded ? (
                          <ChevronUp className="w-4 h-4" />
                        ) : (
                          <ChevronDown className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Barra de HP protagonista en caja de cuero oscuro */}
                  <div className="mb-3 bg-[#22160f] p-3 rounded-xl border border-[#8c6223]/65 shadow-inner">
                    <div className="flex items-center justify-between mb-2">
                      <span className="flex items-center gap-1.5 text-xs font-bold text-[#f3e5c8]">
                        <Heart className={`w-4 h-4 ${hp.textColor} fill-current`} />
                        <span>HP</span>
                        <span
                          className={`text-xs px-2 py-0.5 rounded-md bg-[#140d09] border font-semibold ${hp.borderAccent} ${hp.textColor}`}
                        >
                          {hp.label}
                        </span>
                      </span>
                      <span className="font-mono flex items-baseline gap-1.5">
                        <span className={`text-lg font-extrabold ${hp.textColor}`}>
                          {char.hpCurrent}
                        </span>
                        <span className="text-xs text-[#a98d62]">/</span>
                        <span className="text-base font-bold text-[#f8e7c4]">{char.hpMax}</span>
                        {char.hpTemp > 0 && (
                          <span
                            className="ml-1 px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-200 border border-sky-500/40 text-xs font-bold"
                            title="Puntos de Golpe Temporales"
                          >
                            +{char.hpTemp} Temp
                          </span>
                        )}
                      </span>
                    </div>
                    <div className="w-full h-3 bg-[#120c08] border border-[#6e4d20]/45 rounded-full overflow-hidden p-0.5">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${hp.barColor}`}
                        style={{ width: `${hp.pct}%` }}
                      />
                    </div>

                    {/* Controles instantáneos de HP (solo DM, 0 tokens) */}
                    {isDmUnlocked && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="mt-2 flex items-center justify-between gap-1.5"
                      >
                        <div className="flex items-center gap-1">
                          {[-5, -1, 1, 5].map((delta) => (
                            <button
                              key={delta}
                              type="button"
                              onClick={() =>
                                postMechanic('hp', { characterId: char.id, delta })
                              }
                              title={`Ajustar HP en ${delta > 0 ? `+${delta}` : delta}`}
                              className={`px-2 py-0.5 rounded text-[11px] font-mono font-bold border transition-colors ${
                                delta < 0
                                  ? 'bg-[#4f1919] hover:bg-[#6e2323] text-[#fecaca] border-[#b43c3c]/60'
                                  : 'bg-[#173d27] hover:bg-[#1f5435] text-[#a7f3c4] border-[#3d945f]/60'
                              }`}
                            >
                              {delta > 0 ? `+${delta}` : delta}
                            </button>
                          ))}
                        </div>

                        <select
                          value=""
                          onChange={(e) => {
                            const cond = e.target.value;
                            if (cond) {
                              postMechanic('condition', {
                                characterId: char.id,
                                condition: cond,
                                active: true,
                              });
                            }
                          }}
                          title="Aplicar estado rápido al personaje"
                          className="rounded bg-[#140d09] border border-[#8c6223]/60 px-1.5 py-0.5 text-[10px] font-semibold text-[#f3d99d] focus:outline-none"
                        >
                          <option value="">+ Estado</option>
                          {QUICK_CONDITION_OPTIONS.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {/* Estados activos con Tooltips 5e */}
                    {char.conditions.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {char.conditions.map((cond, cIdx) => (
                          <ConditionBadge
                            key={cIdx}
                            condition={cond}
                            conditionsMap={conditionsMap}
                            variant="dark"
                            onRemove={
                              isDmUnlocked
                                ? () =>
                                    postMechanic('condition', {
                                      characterId: char.id,
                                      condition: cond,
                                      active: false,
                                    })
                                : undefined
                            }
                          />
                        ))}
                      </div>
                    )}

                    {/* Salvaciones contra Muerte: SOLO visibles cuando HP <= 0 o hay marcas activas */}
                    {showDeathSaves && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="mt-2.5 p-2 rounded-lg bg-rose-950/40 border border-rose-500/40 flex items-center justify-between text-xs"
                      >
                        <span className="text-rose-200 font-bold flex items-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 text-rose-400 animate-pulse" />
                          <span>Salv. Muerte:</span>
                        </span>
                        <div className="flex items-center gap-3.5">
                          <div className="flex items-center gap-1.5" title="Éxitos">
                            <span className="text-[11px] text-emerald-300 font-semibold">Éx:</span>
                            {[0, 1, 2].map((i) => {
                              const nextCount =
                                i + 1 === char.deathSaves.successes ? i : i + 1;
                              return (
                                <button
                                  key={`s-${i}`}
                                  type="button"
                                  disabled={!isDmUnlocked}
                                  onClick={() =>
                                    postMechanic('death-saves', {
                                      characterId: char.id,
                                      successes: nextCount,
                                    })
                                  }
                                  className={`w-3 h-3 rounded-full border transition-transform ${
                                    isDmUnlocked ? 'hover:scale-125 cursor-pointer' : 'cursor-default'
                                  } ${
                                    i < char.deathSaves.successes
                                      ? 'bg-emerald-500 border-emerald-200 shadow-[0_0_8px_rgba(16,185,129,0.8)]'
                                      : 'bg-slate-900 border-slate-600'
                                  }`}
                                />
                              );
                            })}
                          </div>
                          <div className="flex items-center gap-1.5" title="Fallos">
                            <span className="text-[11px] text-rose-300 font-semibold">Fa:</span>
                            {[0, 1, 2].map((i) => {
                              const nextCount =
                                i + 1 === char.deathSaves.failures ? i : i + 1;
                              return (
                                <button
                                  key={`f-${i}`}
                                  type="button"
                                  disabled={!isDmUnlocked}
                                  onClick={() =>
                                    postMechanic('death-saves', {
                                      characterId: char.id,
                                      failures: nextCount,
                                    })
                                  }
                                  className={`w-3 h-3 rounded-full border transition-transform ${
                                    isDmUnlocked ? 'hover:scale-125 cursor-pointer' : 'cursor-default'
                                  } ${
                                    i < char.deathSaves.failures
                                      ? 'bg-rose-500 border-rose-200 shadow-[0_0_8px_rgba(244,63,94,0.8)]'
                                      : 'bg-slate-900 border-slate-600'
                                  }`}
                                />
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Botón de Subida de Nivel siempre visible si alcanzó los PX y está permitido */}
                    {canLevelUpByXp && canTriggerLevelUp && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setLevelUpCharId(char.id);
                        }}
                        className="mt-2 w-full py-1.5 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 shadow-md shadow-amber-500/20 transition-all animate-pulse"
                      >
                        <ArrowUpCircle className="w-4 h-4" />
                        <span>¡Subir a Nivel {char.level + 1}!</span>
                      </button>
                    )}

                    {/* Barra compacta de Experiencia (PX) — visible cuando la tarjeta está desplegada */}
                    {cardExpanded && (
                      <div className="mt-2.5 pt-2 border-t border-slate-800/80">
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span className="text-slate-300 font-medium">Experiencia (PX):</span>
                          <span className="font-mono text-amber-300 font-bold">
                            {char.xp}
                            {nextXp !== null ? ` / ${nextXp} PX` : ' PX (Máx)'}
                          </span>
                        </div>
                        <div className="w-full h-1.5 bg-slate-900 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${
                              canLevelUpByXp
                                ? 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.8)]'
                                : 'bg-sky-500/80'
                            }`}
                            style={{ width: `${xpPct}%` }}
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* SECCIÓN PLEGABLE (ACORDEÓN): Atributos, Monedas, Ataques y Rasgos */}
                  {!cardExpanded ? (
                    <div className="flex items-center justify-between gap-2 pt-1 text-xs text-[#4a3525]">
                      <div className="flex items-center gap-2 font-mono text-[#6b3b09] font-bold">
                        <span className="inline-flex items-center gap-1">
                          <Coins className="w-3.5 h-3.5 text-[#9c6318]" />
                          <span>{char.currencies.po} PO</span>
                        </span>
                        <span className="text-[#8c6223]">•</span>
                        <span className="text-[#4a3525]">
                          {char.xp}/{nextXp ?? 'Máx'} PX
                        </span>
                      </div>

                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={(e) => toggleSingleCard(e, char.id)}
                          className="inline-flex items-center gap-1 text-xs font-bold text-[#4a3525] hover:text-[#7a1e1e]"
                        >
                          <span>Atributos y rasgos</span>
                          <ChevronDown className="w-3.5 h-3.5" />
                        </button>
                        <span className="text-xs text-[#7a1e1e] font-bold group-hover:underline">
                          Ficha →
                        </span>
                      </div>
                    </div>
                  ) : (
                    <>
                      {/* Grid de 6 Atributos en Escudos Metálicos Clickeables (Tiran 1d20 + mod) */}
                      <div className="grid grid-cols-6 gap-1.5 mb-2.5">
                    {statKeys.map((stat) => {
                      const info = char.attributes[stat];
                      const isPositive = info.modifier > 0;
                      const isNegative = info.modifier < 0;
                      return (
                        <button
                          key={stat}
                          type="button"
                          onClick={(e) => handleQuickStatRoll(e, char, stat, info.modifier)}
                          title={`Clic para tirar prueba de ${stat}: 1d20 ${formatMod(
                            info.modifier
                          )}`}
                          className="shield-stat flex flex-col items-center justify-center pt-1.5 pb-2.5 px-1 border border-[#c89b3c]/60 hover:brightness-125 transition-all group/stat"
                        >
                          <span className="text-[10px] font-bold tracking-wider text-[#d4b886] group-hover/stat:text-[#fff1cf]">
                            {stat}
                          </span>
                          <span
                            className={`font-mono text-sm font-extrabold leading-tight ${
                              isPositive
                                ? 'text-[#f0cb75]'
                                : isNegative
                                ? 'text-rose-400'
                                : 'text-[#f5e7ca]'
                            }`}
                          >
                            {formatMod(info.modifier)}
                          </span>
                          <span className="font-mono text-[10px] text-[#b79d77]">
                            {info.score}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Resultado de Tirada Rápida de Atributo (Caja de alto contraste en madera oscura y bronce) */}
                  {activeRoll && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="mb-3 p-2.5 rounded-xl bg-[#22160f] border-2 border-[#c89b3c] shadow-md flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-1.5">
                        <Dices className="w-4 h-4 text-[#f0cb75] shrink-0" />
                        <span className="text-[#fff1cf]">
                          <strong className="text-[#f0cb75]">{activeRoll.stat}:</strong>{' '}
                          <span className="font-mono text-[#e8cfa0]">
                            1d20 ({activeRoll.die}) {formatMod(activeRoll.mod)} =
                          </span>{' '}
                          <strong
                            className={`font-mono text-sm px-1.5 py-0.5 rounded ${
                              activeRoll.die === 20
                                ? 'bg-[#e0b861] text-[#1d1208]'
                                : activeRoll.die === 1
                                ? 'bg-rose-700 text-white'
                                : 'text-[#f0cb75]'
                            }`}
                          >
                            {activeRoll.total}
                          </strong>
                        </span>
                      </div>
                      <div className="flex items-center gap-1">
                        {onSendPrompt && (
                          <button
                            type="button"
                            onClick={() => {
                              onSendPrompt(
                                `🎲 **Tirada de ${activeRoll.stat} (${activeRoll.charName}):** 1d20 (${activeRoll.die}) ${formatMod(activeRoll.mod)} = **${activeRoll.total}**.`,
                                false
                              );
                            }}
                            title="Enviar resultado al DM"
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded brass-btn font-extrabold text-[11px]"
                          >
                            <Send className="w-3 h-3" />
                            <span>Al DM</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setQuickRolls((prev) => {
                              const next = { ...prev };
                              delete next[char.id];
                              return next;
                            })
                          }
                          className="p-0.5 text-[#c8a870] hover:text-white"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Monedas y acceso rápido a Ficha */}
                  <div className="flex flex-wrap items-center justify-between gap-2 py-2 px-2.5 mb-2.5 rounded-lg bg-[#e2cca0]/75 border border-[#b89154] text-xs">
                    <div className="flex items-center gap-1.5 text-[#6b3b09] font-mono font-bold">
                      <Coins className="w-3.5 h-3.5 text-[#9c6318]" />
                      <span>{char.currencies.po} PO</span>
                      {char.currencies.pp > 0 && (
                        <span className="text-[#4a3525]">• {char.currencies.pp} PP</span>
                      )}
                      {char.currencies.pe > 0 && (
                        <span className="text-[#1e4e79]">• {char.currencies.pe} PE</span>
                      )}
                      {char.currencies.pc > 0 && (
                        <span className="text-[#7a4b10]">• {char.currencies.pc} PC</span>
                      )}
                      {char.currencies.ppt > 0 && (
                        <span className="text-[#2b4d6f]">• {char.currencies.ppt} PPT</span>
                      )}
                    </div>
                    <span className="text-xs text-[#7a1e1e] font-bold group-hover:underline">
                      Abrir Ficha →
                    </span>
                  </div>

                  {/* Ataques y Rasgos sin `[x]` roto ni truncado frustrante */}
                  <div className="space-y-2 text-xs text-[#2b1e14] border-t border-[#b89154]/60 pt-2.5">
                    {char.attacks.length > 0 && (
                      <div className="flex items-start gap-2">
                        <Sword className="w-3.5 h-3.5 text-[#8b1e1e] shrink-0 mt-0.5" />
                        <div className="leading-relaxed">
                          <span className="text-[#5c1916] font-bold">Ataques: </span>
                          <WikiText
                            text={char.attacks.slice(0, 2).join(' • ')}
                            entities={entities}
                            onSelectEntity={onSelectEntity}
                          />
                        </div>
                      </div>
                    )}

                    {extraEntries.length > 0 && (
                      <div
                        onClick={(e) => {
                          e.stopPropagation();
                          setExpandedTraits((prev) => ({
                            ...prev,
                            [char.id]: !prev[char.id],
                          }));
                        }}
                        title="Haz clic para desplegar o contraer los rasgos completos"
                        className="pt-2 mt-1.5 border-t border-[#b89154]/50 space-y-1.5 cursor-pointer"
                      >
                        {visibleTraits.map(([rawKey, fieldVal]) => {
                          const cleanKey = rawKey.replace(/^`?\[[ xX]\]`?\s*/, '').trim();
                          return (
                            <div
                              key={rawKey}
                              title={`${cleanKey}: ${fieldVal}`}
                              className="flex items-start gap-1.5 text-xs leading-relaxed"
                            >
                              <Sparkles className="w-3.5 h-3.5 text-[#9c6318] shrink-0 mt-0.5" />
                              <div className={isTraitsExpanded ? '' : 'line-clamp-1'}>
                                <span className="text-[#5c2308] font-bold">
                                  {cleanKey}:{' '}
                                </span>
                                <span className="text-[#352417]">
                                  <WikiText
                                    text={fieldVal}
                                    entities={entities}
                                    onSelectEntity={onSelectEntity}
                                  />
                                </span>
                              </div>
                            </div>
                          );
                        })}

                        <div className="flex items-center justify-end gap-1 text-[11px] text-[#7a1e1e] hover:text-[#5c1916] font-bold pt-0.5">
                          {isTraitsExpanded ? (
                            <>
                              <span>Contraer rasgos</span>
                              <ChevronUp className="w-3.5 h-3.5" />
                            </>
                          ) : (
                            <>
                              <span>
                                Ver rasgos completos ({extraEntries.length})
                              </span>
                              <ChevronDown className="w-3.5 h-3.5" />
                            </>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                    </>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Modal de Detalle de Personaje (Inventario/Sintonización, Conjuros, Hoja de Ruta 1-20) */}
      {detailChar && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setDetailCharId(null)}
        >
          <div
            className="w-full max-w-3xl max-h-[88vh] rounded-2xl parchment-panel shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header del Modal */}
            <div className="p-4 sm:p-5 crimson-banner border-x-0 border-t-0 flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <CharacterPortrait char={detailChar} sizeClass="w-12 h-12" />
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-display text-xl font-bold text-[#fff1cf]">
                      {detailChar.name.replace(/_/g, ' ')}
                    </h2>
                    {detailChar.heroicInspiration && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold bg-[#e0b861] text-[#2b1e14] border border-[#7a4b10]">
                        <Star className="w-3 h-3 fill-[#7a1e1e] text-[#7a1e1e]" />
                        Inspiración Heroica
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#e8cfa0] mt-0.5">
                    {detailChar.race} • {detailChar.classAndLevel} • CA {detailChar.ac} • HP{' '}
                    {detailChar.hpCurrent}/{detailChar.hpMax}
                    {detailChar.hpTemp > 0 ? ` (+${detailChar.hpTemp} Temp)` : ''} • Dados de Golpe:{' '}
                    {detailChar.hitDice}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {detailChar.level < 20 && canTriggerLevelUp && (
                  <button
                    type="button"
                    onClick={() => {
                      const cId = detailChar.id;
                      setDetailCharId(null);
                      setLevelUpCharId(cId);
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg brass-btn text-xs font-bold transition-colors"
                    title="Abrir Asistente de Subida de Nivel (por PX o por Hito)"
                  >
                    <ArrowUpCircle className="w-3.5 h-3.5" />
                    <span>Subir a Nivel {detailChar.level + 1}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const fName = detailChar.fileName;
                    setDetailCharId(null);
                    onSelectEntity(fName);
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg brass-btn-dark text-xs"
                >
                  <FileText className="w-3.5 h-3.5 text-[#e0b861]" />
                  <span className="hidden sm:inline">Ver Nota .md</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDetailCharId(null)}
                  className="p-1.5 rounded-lg brass-btn-dark"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Pestañas */}
            <div className="px-4 sm:px-5 pt-2 bg-[#231710] border-b border-[#8c6223]/60 flex gap-2 overflow-x-auto">
              <button
                type="button"
                onClick={() => setActiveTab('inventory')}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
                  activeTab === 'inventory'
                    ? 'border-[#e0b861] text-[#f5d580]'
                    : 'border-transparent text-[#c8b08a] hover:text-[#f8e7c4]'
                }`}
              >
                <Backpack className="w-3.5 h-3.5" />
                <span>Inventario y Sintonización</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('spells')}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
                  activeTab === 'spells'
                    ? 'border-[#e0b861] text-[#f5d580]'
                    : 'border-transparent text-[#c8b08a] hover:text-[#f8e7c4]'
                }`}
              >
                <Wand2 className="w-3.5 h-3.5" />
                <span>Conjuros</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('roadmap')}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
                  activeTab === 'roadmap'
                    ? 'border-[#e0b861] text-[#f5d580]'
                    : 'border-transparent text-[#c8b08a] hover:text-[#f8e7c4]'
                }`}
              >
                <GitBranch className="w-3.5 h-3.5" />
                <span>Hoja de Ruta (1–20)</span>
              </button>
            </div>

            {/* Contenido de Pestañas */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* TAB 1: INVENTARIO Y SINTONIZACIÓN */}
              {activeTab === 'inventory' && (
                <div className="space-y-5">
                  {/* Riqueza / Monedas */}
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#5c412b] mb-2 flex items-center gap-1.5">
                      <Coins className="w-3.5 h-3.5 text-[#9c6318]" />
                      <span>Bolsa de Monedas</span>
                    </h3>
                    <div className="grid grid-cols-5 gap-2">
                      {(
                        [
                          ['PC', detailChar.currencies.pc, 'text-[#7a4b10]'],
                          ['PP', detailChar.currencies.pp, 'text-[#4a3525]'],
                          ['PE', detailChar.currencies.pe, 'text-[#1e4e79]'],
                          ['PO', detailChar.currencies.po, 'text-[#8c5a14]'],
                          ['PPT', detailChar.currencies.ppt, 'text-[#2b4d6f]'],
                        ] as const
                      ).map(([label, amount, color]) => (
                        <div
                          key={label}
                          className="rounded-lg parchment-card p-2.5 text-center"
                        >
                          <div className="text-xs font-bold text-[#5c412b]">{label}</div>
                          <div className={`font-mono text-base font-extrabold ${color}`}>
                            {amount}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Sintonización (Máx. 3) */}
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#5c412b] mb-2 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-[#6b2d7a]" />
                      <span>Sintonización con Objetos Mágicos (Máx. 3)</span>
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {(detailChar.attunement.length > 0
                        ? detailChar.attunement
                        : [
                            { active: false, item: 'Vacío' },
                            { active: false, item: 'Vacío' },
                            { active: false, item: 'Vacío' },
                          ]
                      ).map((slot, idx) => (
                        <div
                          key={idx}
                          className={`rounded-lg border p-2.5 text-xs flex items-center gap-2 ${
                            slot.active
                              ? 'bg-[#6b2d7a]/15 border-[#6b2d7a]/45 text-[#481754] font-semibold'
                              : 'parchment-card text-[#6d4f33]'
                          }`}
                        >
                          {slot.active ? (
                            <CheckCircle2 className="w-4 h-4 text-[#6b2d7a] shrink-0" />
                          ) : (
                            <Circle className="w-4 h-4 text-[#8c6223] shrink-0" />
                          )}
                          <span className="truncate">
                            <WikiText
                              text={slot.item}
                              entities={entities}
                              onSelectEntity={(n) => {
                                setDetailCharId(null);
                                onSelectEntity(n);
                              }}
                            />
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Lista de Inventario */}
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#5c412b] mb-2 flex items-center gap-1.5">
                      <Backpack className="w-3.5 h-3.5 text-[#9c6318]" />
                      <span>Inventario ({detailChar.inventory.length})</span>
                    </h3>
                    {detailChar.inventory.length === 0 ? (
                      <p className="text-xs text-[#6d4f33]">Sin objetos registrados.</p>
                    ) : (
                      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {detailChar.inventory.map((item, idx) => (
                          <li
                            key={idx}
                            className="rounded-lg parchment-card px-3 py-2 text-xs text-[#2b1e14]"
                          >
                            <WikiText
                              text={item}
                              entities={entities}
                              onSelectEntity={(n) => {
                                setDetailCharId(null);
                                onSelectEntity(n);
                              }}
                            />
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 2: CONJUROS */}
              {activeTab === 'spells' && (
                <div className="space-y-5">
                  {!detailChar.spellcasting ? (
                    <div className="rounded-xl parchment-card p-8 text-center text-sm text-[#4a3525]">
                      <BookOpen className="w-8 h-8 text-[#8c6223] mx-auto mb-2" />
                      Este personaje no tiene capacidades mágicas o aún no ha desbloqueado conjuros.
                    </div>
                  ) : (
                    <>
                      {/* Estadísticas de Lanzamiento */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        <div className="rounded-lg parchment-card p-3">
                          <div className="text-xs uppercase font-bold text-[#5c412b]">Aptitud</div>
                          <div className="text-sm font-extrabold text-[#1e4e79]">
                            {detailChar.spellcasting.ability}
                          </div>
                        </div>
                        <div className="rounded-lg parchment-card p-3">
                          <div className="text-xs uppercase font-bold text-[#5c412b]">Modificador</div>
                          <div className="font-mono text-sm font-extrabold text-[#2b1e14]">
                            {detailChar.spellcasting.modifier}
                          </div>
                        </div>
                        <div className="rounded-lg parchment-card p-3">
                          <div className="text-xs uppercase font-bold text-[#5c412b]">CD Salvación</div>
                          <div className="font-mono text-sm font-extrabold text-[#7a1e1e]">
                            {detailChar.spellcasting.saveDc}
                          </div>
                        </div>
                        <div className="rounded-lg parchment-card p-3">
                          <div className="text-xs uppercase font-bold text-[#5c412b]">Bonif. Ataque</div>
                          <div className="font-mono text-sm font-extrabold text-[#8b1e1e]">
                            {detailChar.spellcasting.attackBonus}
                          </div>
                        </div>
                      </div>

                      {/* Espacios de Conjuro */}
                      {detailChar.spellcasting.slots.some((s) => s.total > 0) && (
                        <div>
                          <h3 className="text-xs font-bold uppercase tracking-wider text-[#5c412b] mb-2">
                            Espacios de Conjuro
                          </h3>
                          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                            {detailChar.spellcasting.slots
                              .filter((s) => s.total > 0)
                              .map((slot) => {
                                const available = Math.max(0, slot.total - slot.expended);
                                return (
                                  <div
                                    key={slot.level}
                                    className="rounded-lg bg-[#22160f] border border-[#c89b3c] p-2.5 text-center"
                                  >
                                    <div className="text-xs font-bold text-[#f0cb75] uppercase">
                                      Nivel {slot.level}
                                    </div>
                                    <div className="font-mono text-sm font-bold text-[#fff1cf] my-1">
                                      {available} / {slot.total}
                                    </div>
                                    <div className="flex justify-center gap-1">
                                      {Array.from({ length: slot.total }).map((_, i) => {
                                        const isAvailable = i < available;
                                        const nextExpended = isAvailable
                                          ? Math.min(slot.total, slot.expended + 1)
                                          : Math.max(0, slot.expended - 1);
                                        return (
                                          <button
                                            key={i}
                                            type="button"
                                            disabled={!isDmUnlocked}
                                            onClick={() =>
                                              postMechanic('spell-slot', {
                                                characterId: detailChar.id,
                                                level: slot.level,
                                                expended: nextExpended,
                                              })
                                            }
                                            title={
                                              isDmUnlocked
                                                ? isAvailable
                                                  ? 'Clic para gastar espacio de conjuro'
                                                  : 'Clic para recuperar espacio de conjuro'
                                                : undefined
                                            }
                                            className={`w-3 h-3 rounded-full transition-transform ${
                                              isDmUnlocked ? 'hover:scale-125 cursor-pointer' : 'cursor-default'
                                            } ${
                                              isAvailable
                                                ? 'bg-[#e0b861] shadow-[0_0_6px_rgba(224,184,97,0.7)]'
                                                : 'bg-[#120c08] border border-[#8c6223]'
                                            }`}
                                          />
                                        );
                                      })}
                                    </div>
                                  </div>
                                );
                              })}
                          </div>
                        </div>
                      )}

                      {/* Trucos y Conjuros Preparados */}
                      <div>
                        <h3 className="text-xs font-bold uppercase tracking-wider text-[#5c412b] mb-2">
                          Trucos y Conjuros Preparados
                        </h3>
                        {detailChar.spellcasting.preparedSpells.length === 0 ? (
                          <p className="text-xs text-[#6d4f33]">
                            No hay conjuros preparados listados en la tabla.
                          </p>
                        ) : (
                          <div className="overflow-x-auto rounded-lg border border-[#b89154]">
                            <table className="w-full text-left text-xs border-collapse">
                              <thead className="bg-[#d7bc88] text-[#2b1e14]">
                                <tr>
                                  <th className="py-2 px-3">Niv.</th>
                                  <th className="py-2 px-3">Nombre</th>
                                  <th className="py-2 px-3">Tiempo</th>
                                  <th className="py-2 px-3">Alcance</th>
                                  <th className="py-2 px-3">Notas</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-[#b89154]/60">
                                {detailChar.spellcasting.preparedSpells.map((sp, i) => (
                                  <tr key={i} className="bg-[#f5e9cc]">
                                    <td className="py-2 px-3 font-mono font-bold text-[#1e4e79]">
                                      {sp.level === 0 ? 'Truco' : sp.level}
                                    </td>
                                    <td className="py-2 px-3 font-bold text-[#2b1e14]">
                                      {sp.name}
                                    </td>
                                    <td className="py-2 px-3 text-[#4a3525]">
                                      {sp.castingTime}
                                    </td>
                                    <td className="py-2 px-3 text-[#4a3525]">{sp.range}</td>
                                    <td className="py-2 px-3 text-[#352417]">{sp.notes}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* TAB 3: HOJA DE RUTA DE NIVELES (1-20) */}
              {activeTab === 'roadmap' && (
                <div className="space-y-3">
                  {detailChar.roadmap.length === 0 ? (
                    <div className="rounded-xl parchment-card p-8 text-center text-sm text-[#4a3525]">
                      Esta ficha no incluye una sección de{' '}
                      <code className="text-[#7a1e1e] font-bold">
                        Hoja de Ruta de Clase y Subclase
                      </code>
                      .
                    </div>
                  ) : (
                    detailChar.roadmap.map((tier) => (
                      <div
                        key={tier.levelLabel}
                        className="rounded-xl parchment-card p-3.5 space-y-2"
                      >
                        <div className="text-xs font-extrabold uppercase tracking-wider text-[#7a1e1e]">
                          {tier.levelLabel}
                        </div>
                        <div className="space-y-1.5">
                          {tier.items.map((item, idx) => (
                            <div
                              key={idx}
                              className={`flex items-start gap-2.5 p-2.5 rounded-lg border text-xs ${
                                item.unlocked
                                  ? 'bg-[#1d6b45]/15 border-[#1d6b45]/45 text-[#114a2e]'
                                  : 'bg-[#e7d4aa]/75 border-[#b89154]/60 text-[#4a3525]'
                              }`}
                            >
                              {item.unlocked ? (
                                <CheckCircle2 className="w-4 h-4 text-[#1d6b45] shrink-0 mt-0.5" />
                              ) : (
                                <Circle className="w-4 h-4 text-[#8c6223] shrink-0 mt-0.5" />
                              )}
                              <div>
                                <span
                                  className={`font-bold ${
                                    item.unlocked ? 'text-[#114a2e]' : 'text-[#2b1e14]'
                                  }`}
                                >
                                  {item.label}
                                </span>
                                {item.description && (
                                  <span className="ml-1.5 opacity-95">{item.description}</span>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal Asistente Híbrido de Subida de Nivel D&D 5e */}
      {levelUpChar && (
        <LevelUpModal
          character={levelUpChar}
          onClose={() => setLevelUpCharId(null)}
          onConfirmLevelUp={(prompt) => {
            if (onSubmitLevelUp) {
              onSubmitLevelUp(levelUpChar, prompt);
            } else if (onSendPrompt) {
              onSendPrompt(prompt, false);
            }
          }}
        />
      )}

      {isTradeOpen && (
        <LootTradeModal
          characters={characters}
          onClose={() => setIsTradeOpen(false)}
          onTradeComplete={() => {}}
        />
      )}

      {isRestOpen && (
        <RestAssistantModal
          characters={characters}
          dmPin={dmPin}
          onClose={() => setIsRestOpen(false)}
        />
      )}
    </>
  );
};

interface CharactersViewProps extends PartyPanelProps {
  onSuggestAction?: (playerName: string, text: string) => Promise<void> | void;
}

/**
 * Vista dedicada de Personajes (Master-Detail a pantalla ancha):
 * Muestra la lista de todos los personajes y una vista grande completa del personaje seleccionado.
 */
export const CharactersView: React.FC<CharactersViewProps> = ({
  characters,
  entities,
  conditionsMap,
  onSelectEntity,
  onSendPrompt,
  onSuggestAction,
  isDmUnlocked = false,
  allowPlayerLevelUp = false,
  onToggleAllowLevelUp,
  onSubmitLevelUp,
}) => {
  const canTriggerLevelUp = Boolean(
    isDmUnlocked ? onSendPrompt || onSubmitLevelUp : allowPlayerLevelUp && onSubmitLevelUp
  );
  const [selectedCharId, setSelectedCharId] = useState<string | null>(
    characters[0]?.id ?? null
  );
  const [levelUpCharId, setLevelUpCharId] = useState<string | null>(null);
  const [quickRoll, setQuickRoll] = useState<QuickStatRoll | null>(null);

  const selectedChar =
    characters.find((c) => c.id === selectedCharId) || characters[0] || null;
  const levelUpChar = characters.find((c) => c.id === levelUpCharId) || null;

  const getHpStatus = (current: number, max: number) => {
    const ratio = max > 0 ? Math.max(0, Math.min(1, current / max)) : 0;
    const pct = Math.round(ratio * 100);
    if (pct > 50) {
      return {
        pct,
        barColor: 'bg-emerald-500 shadow-[0_0_10px_rgba(16,185,129,0.5)]',
        textColor: 'text-emerald-400',
        borderAccent: 'border-emerald-500/40',
        label: 'Saludable',
      };
    }
    if (pct >= 25) {
      return {
        pct,
        barColor: 'bg-amber-500 shadow-[0_0_10px_rgba(245,158,11,0.5)]',
        textColor: 'text-amber-300',
        borderAccent: 'border-amber-500/40',
        label: 'Herido',
      };
    }
    return {
      pct,
      barColor: 'bg-rose-600 shadow-[0_0_12px_rgba(225,29,72,0.7)]',
      textColor: 'text-rose-400',
      borderAccent: 'border-rose-500/50',
      label: current <= 0 ? 'Caído (0 HP)' : 'Crítico',
    };
  };

  const formatMod = (mod: number) => (mod >= 0 ? `+${mod}` : `${mod}`);

  if (characters.length === 0 || !selectedChar) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-10 text-center text-sm text-slate-300">
        No se encontraron fichas de personajes en{' '}
        <code className="text-amber-300">Personajes/</code> de la campaña activa.
      </div>
    );
  }

  const selHp = getHpStatus(selectedChar.hpCurrent, selectedChar.hpMax);
  const selNextXp = getNextLevelXp(selectedChar.level);
  const selPrevXp = XP_THRESHOLDS[selectedChar.level] ?? 0;
  const selXpSpan = selNextXp ? Math.max(1, selNextXp - selPrevXp) : 1;
  const selXpProgress = selNextXp
    ? Math.min(100, Math.max(0, Math.round(((selectedChar.xp - selPrevXp) / selXpSpan) * 100)))
    : 100;
  const selCanLevelUp =
    selectedChar.level < 20 && selNextXp !== null && selectedChar.xp >= selNextXp;
  const statKeys = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'] as const;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Columna Izquierda: Lista de todos los personajes del grupo (3 cols) */}
      <div className="lg:col-span-3 space-y-3">
        <div className="flex items-center justify-between px-1 gap-2">
          <div className="flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-[#e0b861]" />
            <h2 className="font-display text-xs uppercase tracking-wider font-bold text-[#f3d99d]">
              Grupo de Aventureros ({characters.length})
            </h2>
          </div>
          {isDmUnlocked && onToggleAllowLevelUp ? (
            <button
              type="button"
              onClick={onToggleAllowLevelUp}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold ${
                allowPlayerLevelUp ? 'brass-btn' : 'brass-btn-dark'
              }`}
            >
              <ArrowUpCircle className="w-3 h-3" />
              <span>{allowPlayerLevelUp ? 'Subida PJ: ON' : 'Subida PJ: OFF'}</span>
            </button>
          ) : (
            <span className="text-[11px] font-mono text-[#c8b08a]">Selecciona uno</span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3">
          {characters.map((char) => {
            const hp = getHpStatus(char.hpCurrent, char.hpMax);
            const isSelected = char.id === selectedChar.id;
            return (
              <button
                key={char.id}
                type="button"
                onClick={() => {
                  setSelectedCharId(char.id);
                  setQuickRoll(null);
                }}
                className={`text-left rounded-xl p-3.5 transition-all ${
                  isSelected
                    ? 'parchment-panel ring-2 ring-[#f0cb75] shadow-[0_0_20px_rgba(224,184,97,0.35)]'
                    : 'leather-panel hover:border-[#c89b3c]/70'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <CharacterPortrait char={char} sizeClass="w-11 h-11" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`font-display text-sm font-bold truncate ${
                            isSelected ? 'text-[#3d1611]' : 'text-[#f8e7c4]'
                          }`}
                        >
                          {char.name.replace(/_/g, ' ')}
                        </span>
                        {char.heroicInspiration && (
                          <Star className="w-3.5 h-3.5 text-[#e0b861] fill-[#e0b861] shrink-0" />
                        )}
                      </div>
                      <p
                        className={`text-xs truncate ${
                          isSelected ? 'text-[#4a3525]' : 'text-[#c8b08a]'
                        }`}
                      >
                        {char.race} •{' '}
                        <span
                          className={
                            isSelected ? 'text-[#7a1e1e] font-bold' : 'text-[#f0cb75]'
                          }
                        >
                          {char.classAndLevel}
                        </span>
                      </p>
                    </div>
                  </div>
                  <div className="px-2 py-1 rounded-lg bg-[#1c130d] border border-[#c89b3c]/60 text-center shrink-0">
                    <div className="text-[9px] uppercase text-[#c8a870] leading-none">CA</div>
                    <div className="font-mono text-sm font-extrabold text-[#fff1cf]">
                      {char.ac}
                    </div>
                  </div>
                </div>

                {/* Barra de HP */}
                <div className="mt-2.5 rounded-lg bg-[#22160f] border border-[#8c6223]/65 p-2">
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className={`font-semibold ${hp.textColor}`}>{hp.label}</span>
                    <span className="font-mono font-bold text-[#fff1cf]">
                      {char.hpCurrent}/{char.hpMax} HP
                    </span>
                  </div>
                  <div className="w-full h-2 bg-[#120c08] rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${hp.barColor}`}
                      style={{ width: `${hp.pct}%` }}
                    />
                  </div>
                </div>

                {char.conditions.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {char.conditions.map((cond, i) => (
                      <span
                        key={i}
                        className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#8b1e1e] border border-[#5c1916] text-[#fff1cf]"
                      >
                        {cond}
                      </span>
                    ))}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Columna Derecha: Vista Grande Detallada del Personaje Seleccionado (9 cols) */}
      <div className="lg:col-span-9 space-y-5">
        {/* Cabecera Principal del Personaje en Pergamino */}
        <div className="rounded-2xl parchment-panel p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-4">
              <CharacterPortrait char={selectedChar} sizeClass="w-20 h-20" />
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="font-display text-2xl font-extrabold text-[#3d1611]">
                    {selectedChar.name.replace(/_/g, ' ')}
                  </h1>
                  {selectedChar.heroicInspiration && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#e0b861] text-[#2b1e14] border border-[#7a4b10]">
                      <Star className="w-3.5 h-3.5 fill-[#7a1e1e] text-[#7a1e1e]" />
                      Inspiración Heroica
                    </span>
                  )}
                </div>
                <p className="text-sm text-[#4a3525] mt-1 font-medium">
                  {selectedChar.race} •{' '}
                  <span className="text-[#7a1e1e] font-bold">
                    {selectedChar.classAndLevel}
                  </span>
                  {selectedChar.subclass ? ` (${selectedChar.subclass})` : ''}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {characters.length >= 2 && (
                <button
                  type="button"
                  onClick={async () => {
                    const others = characters.filter((c) => c.id !== selectedChar.id);
                    await fetch('/api/mechanics/bravo', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        fromCharacterId: others[0]?.id,
                        toCharacterId: selectedChar.id,
                      }),
                    }).catch(() => {});
                  }}
                  title={`Dar un «Bravo» de rol a ${selectedChar.name.replace(
                    /_/g,
                    ' '
                  )} (otorga Inspiración Heroica ⭐)`}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl brass-btn text-xs font-extrabold transition-all"
                >
                  <Award className="w-4 h-4" />
                  <span>👏 Dar «Bravo» (+Inspiración)</span>
                </button>
              )}
              {selectedChar.level < 20 && canTriggerLevelUp && (
                <button
                  type="button"
                  onClick={() => setLevelUpCharId(selectedChar.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-extrabold transition-all ${
                    selCanLevelUp
                      ? 'brass-btn animate-pulse'
                      : 'brass-btn-dark'
                  }`}
                >
                  <ArrowUpCircle className="w-4 h-4" />
                  <span>Subir a Nivel {selectedChar.level + 1}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onSelectEntity(selectedChar.fileName)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl brass-btn-dark text-xs font-semibold"
              >
                <FileText className="w-4 h-4 text-[#e0b861]" />
                <span>Abrir Nota .md</span>
              </button>
            </div>
          </div>

          {/* Vitales de Combate y Estadísticas Rápidas */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5">
            <div className="col-span-2 rounded-xl bg-[#22160f] border border-[#8c6223]/70 p-3">
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="flex items-center gap-1.5 font-bold text-[#f3e5c8]">
                  <Heart className={`w-4 h-4 ${selHp.textColor}`} />
                  <span>Puntos de Golpe</span>
                </span>
                <span className="font-mono text-base font-extrabold text-[#fff1cf]">
                  {selectedChar.hpCurrent} / {selectedChar.hpMax}
                  {selectedChar.hpTemp > 0 ? (
                    <span className="text-sky-300 text-xs ml-1">(+{selectedChar.hpTemp})</span>
                  ) : null}
                </span>
              </div>
              <div className="w-full h-2.5 bg-[#120c08] rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${selHp.barColor}`}
                  style={{ width: `${selHp.pct}%` }}
                />
              </div>
            </div>

            <div className="rounded-xl bg-[#22160f] border border-[#c89b3c] p-3 text-center">
              <div className="text-[10px] uppercase tracking-wider text-[#d4b886] font-bold">
                Clase Armadura
              </div>
              <div className="font-mono text-xl font-extrabold text-[#f0cb75] mt-0.5">
                {selectedChar.ac}
              </div>
            </div>

            <div className="rounded-xl parchment-card p-3 text-center">
              <div className="text-[10px] uppercase tracking-wider text-[#5c412b] font-bold">
                Dados de Golpe
              </div>
              <div className="font-mono text-sm font-bold text-[#2b1e14] mt-1">
                {selectedChar.hitDice || '—'}
              </div>
            </div>

            <div className="rounded-xl parchment-card p-3 text-center">
              <div className="text-[10px] uppercase tracking-wider text-[#5c412b] font-bold">
                Velocidad / Inic.
              </div>
              <div className="font-mono text-xs font-bold text-[#2b1e14] mt-1">
                {selectedChar.speed || '30 ft'} • {selectedChar.initiative || '+0'}
              </div>
            </div>

            <div className="rounded-xl parchment-card p-3 text-center">
              <div className="text-[10px] uppercase tracking-wider text-[#5c412b] font-bold">
                Experiencia (PX)
              </div>
              <div className="font-mono text-xs font-bold text-[#7a1e1e] mt-0.5">
                {selectedChar.xp}
                {selNextXp !== null ? ` / ${selNextXp}` : ' (Máx)'}
              </div>
              <div className="w-full h-1.5 bg-[#cbb07b] rounded-full overflow-hidden mt-1.5">
                <div
                  className="h-full rounded-full bg-[#1e4e79]"
                  style={{ width: `${selXpProgress}%` }}
                />
              </div>
            </div>
          </div>

          {/* Puntuaciones de Característica Interactivas en Escudos Metálicos */}
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
            {statKeys.map((stat) => {
              const attr = selectedChar.attributes[stat];
              return (
                <button
                  key={stat}
                  type="button"
                  onClick={() => {
                    const die = rollCryptoD20();
                    const total = die + attr.modifier;
                    setQuickRoll({
                      charId: selectedChar.id,
                      charName: selectedChar.name.replace(/_/g, ' '),
                      stat,
                      die,
                      mod: attr.modifier,
                      total,
                    });
                    fetch('/api/rolls/record-stat', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        characterId: selectedChar.id,
                        characterName: selectedChar.name.replace(/_/g, ' '),
                        chosenDie: die,
                        total,
                        method: 'digital',
                        skillOrAbility: `Atributo ${stat}`,
                      }),
                    }).catch(() => {});
                  }}
                  title={`Clic para tirar 1d20 ${formatMod(attr.modifier)} (${stat})`}
                  className="shield-stat border border-[#c89b3c]/60 hover:brightness-125 pt-2 pb-3 px-2 text-center transition-all group"
                >
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#d4b886] group-hover:text-[#fff1cf]">
                    {stat}
                  </div>
                  <div className="font-mono text-lg font-extrabold text-[#f0cb75] leading-tight">
                    {formatMod(attr.modifier)}
                  </div>
                  <div className="font-mono text-xs text-[#b79d77]">{attr.score}</div>
                </button>
              );
            })}
          </div>

          {/* Resultado de Tirada Rápida de Característica (Caja de alto contraste en madera oscura y bronce) */}
          {quickRoll && quickRoll.charId === selectedChar.id && (
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#22160f] border-2 border-[#c89b3c] shadow-lg text-xs">
              <div className="flex items-center gap-2.5">
                <Dices className="w-4 h-4 text-[#f0cb75] shrink-0" />
                <span className="text-[#fff1cf]">
                  Tirada de <strong className="text-[#f0cb75]">{quickRoll.stat}</strong> (
                  {quickRoll.charName}):{' '}
                  <span className="font-mono text-[#e8cfa0]">
                    1d20 ({quickRoll.die}) {formatMod(quickRoll.mod)}
                  </span>{' '}
                  ={' '}
                  <strong
                    className={`font-mono text-base px-2 py-0.5 rounded ${
                      quickRoll.die === 20
                        ? 'bg-[#e0b861] text-[#1d1208] shadow-[0_0_10px_rgba(224,184,97,0.75)]'
                        : quickRoll.die === 1
                        ? 'bg-rose-700 text-white'
                        : 'text-[#f0cb75]'
                    }`}
                  >
                    {quickRoll.total}
                    {quickRoll.die === 20
                      ? ' 🌟 CRÍTICO'
                      : quickRoll.die === 1
                      ? ' 💀 PIFIA'
                      : ''}
                  </strong>
                </span>
              </div>
              <div className="flex items-center gap-2">
                {onSendPrompt ? (
                  <button
                    type="button"
                    onClick={() =>
                      onSendPrompt(
                        `🎲 **${quickRoll.charName}** realizó una prueba de **${quickRoll.stat}**: 1d20 (${quickRoll.die}) ${formatMod(quickRoll.mod)} = **${quickRoll.total}**.`,
                        false
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg brass-btn font-extrabold"
                  >
                    <Send className="w-3 h-3" />
                    <span>Enviar al DM</span>
                  </button>
                ) : onSuggestAction ? (
                  <button
                    type="button"
                    onClick={() =>
                      onSuggestAction(
                        quickRoll.charName,
                        `Realizó una prueba de ${quickRoll.stat}: 1d20 (${quickRoll.die}) ${formatMod(quickRoll.mod)} = ${quickRoll.total}`
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg brass-btn font-extrabold"
                  >
                    <Send className="w-3 h-3" />
                    <span>Sugerir tirada al DM</span>
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => setQuickRoll(null)}
                  className="p-1 rounded-lg text-[#c8a870] hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Grid Inferior de 3 Columnas: Combate/Habilidades, Inventario/Monedas, Conjuros/Hoja de Ruta */}
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 items-start">
          {/* Sub-columna 1: Combate, Salvaciones y Habilidades */}
          <div className="rounded-2xl parchment-panel p-4 space-y-4">
            <h3 className="font-display text-xs uppercase tracking-wider font-extrabold text-[#5c1916] flex items-center gap-2 border-b border-[#b89154]/60 pb-2">
              <Sword className="w-4 h-4 text-[#8b1e1e]" />
              <span>Combate, Habilidades y Estados</span>
            </h3>

            {selectedChar.conditions.length > 0 && (
              <div>
                <div className="text-[11px] font-bold uppercase text-[#7a1e1e] mb-1.5">
                  Estados Activos
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {selectedChar.conditions.map((cond, idx) => (
                    <ConditionBadge
                      key={idx}
                      condition={cond}
                      conditionsMap={conditionsMap}
                      variant="parchment"
                    />
                  ))}
                </div>
              </div>
            )}

            <div>
              <div className="text-[11px] font-bold uppercase text-[#5c412b] mb-1.5">
                Ataques y Armas
              </div>
              {selectedChar.attacks.length === 0 ? (
                <p className="text-xs text-[#6d4f33]">Sin ataques registrados.</p>
              ) : (
                <ul className="space-y-1.5">
                  {selectedChar.attacks.map((atk, idx) => (
                    <li
                      key={idx}
                      className="rounded-lg parchment-card px-3 py-2 text-xs text-[#2b1e14]"
                    >
                      <WikiText
                        text={atk}
                        entities={entities}
                        onSelectEntity={onSelectEntity}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {selectedChar.savingThrows.length > 0 && (
              <div>
                <div className="text-[11px] font-bold uppercase text-[#5c412b] mb-1.5">
                  Tiradas de Salvación
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {selectedChar.savingThrows.map((st, idx) => (
                    <span
                      key={idx}
                      className="px-2 py-1 rounded-lg parchment-card text-xs font-medium text-[#2b1e14]"
                    >
                      {st}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {selectedChar.skills.length > 0 && (
              <div>
                <div className="text-[11px] font-bold uppercase text-[#5c412b] mb-1.5">
                  Habilidades
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {selectedChar.skills.map((sk, idx) => (
                    <span
                      key={idx}
                      className="px-2 py-1 rounded-lg parchment-card text-xs font-medium text-[#2b1e14]"
                    >
                      {sk}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {selectedChar.backgroundNotes && (
              <div>
                <div className="text-[11px] font-bold uppercase text-[#5c412b] mb-1.5">
                  Trasfondo y Notas
                </div>
                <p className="text-xs text-[#352417] leading-relaxed whitespace-pre-line">
                  <WikiText
                    text={selectedChar.backgroundNotes}
                    entities={entities}
                    onSelectEntity={onSelectEntity}
                  />
                </p>
              </div>
            )}
          </div>

          {/* Sub-columna 2: Inventario, Monedas y Sintonización */}
          <div className="rounded-2xl parchment-panel p-4 space-y-4">
            <h3 className="font-display text-xs uppercase tracking-wider font-extrabold text-[#5c1916] flex items-center gap-2 border-b border-[#b89154]/60 pb-2">
              <Backpack className="w-4 h-4 text-[#9c6318]" />
              <span>Inventario, Monedas y Sintonización</span>
            </h3>

            {/* Monedas */}
            <div className="grid grid-cols-5 gap-1.5">
              {(
                [
                  ['PC', selectedChar.currencies.pc, 'text-[#7a4b10]'],
                  ['PP', selectedChar.currencies.pp, 'text-[#4a3525]'],
                  ['PE', selectedChar.currencies.pe, 'text-[#1e4e79]'],
                  ['PO', selectedChar.currencies.po, 'text-[#8c5a14]'],
                  ['PPT', selectedChar.currencies.ppt, 'text-[#2b4d6f]'],
                ] as const
              ).map(([label, amount, color]) => (
                <div
                  key={label}
                  className="rounded-lg parchment-card p-2 text-center"
                >
                  <div className="text-[10px] font-bold text-[#5c412b]">{label}</div>
                  <div className={`font-mono text-sm font-extrabold ${color}`}>{amount}</div>
                </div>
              ))}
            </div>

            {/* Sintonización */}
            <div>
              <div className="text-[11px] font-bold uppercase text-[#5c412b] mb-1.5">
                Sintonización (Máx. 3)
              </div>
              <div className="space-y-1.5">
                {(selectedChar.attunement.length > 0
                  ? selectedChar.attunement
                  : [
                      { active: false, item: 'Vacío' },
                      { active: false, item: 'Vacío' },
                      { active: false, item: 'Vacío' },
                    ]
                ).map((slot, idx) => (
                  <div
                    key={idx}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs flex items-center gap-2 ${
                      slot.active
                        ? 'bg-[#6b2d7a]/15 border-[#6b2d7a]/45 text-[#481754] font-semibold'
                        : 'parchment-card text-[#6d4f33]'
                    }`}
                  >
                    {slot.active ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#6b2d7a] shrink-0" />
                    ) : (
                      <Circle className="w-3.5 h-3.5 text-[#8c6223] shrink-0" />
                    )}
                    <span className="truncate">
                      <WikiText
                        text={slot.item}
                        entities={entities}
                        onSelectEntity={onSelectEntity}
                      />
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Lista de Objetos */}
            <div>
              <div className="text-[11px] font-bold uppercase text-[#5c412b] mb-1.5">
                Objetos en Mochila ({selectedChar.inventory.length})
              </div>
              {selectedChar.inventory.length === 0 ? (
                <p className="text-xs text-[#6d4f33]">Sin objetos registrados.</p>
              ) : (
                <ul className="space-y-1.5 max-h-[380px] overflow-y-auto pr-1">
                  {selectedChar.inventory.map((item, idx) => (
                    <li
                      key={idx}
                      className="rounded-lg parchment-card px-3 py-2 text-xs text-[#2b1e14]"
                    >
                      <WikiText
                        text={item}
                        entities={entities}
                        onSelectEntity={onSelectEntity}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* Sub-columna 3: Conjuros y Hoja de Ruta 1-20 */}
          <div className="rounded-2xl parchment-panel p-4 space-y-4">
            <h3 className="font-display text-xs uppercase tracking-wider font-extrabold text-[#133554] flex items-center gap-2 border-b border-[#b89154]/60 pb-2">
              <Wand2 className="w-4 h-4 text-[#1e4e79]" />
              <span>Conjuros y Hoja de Ruta (1–20)</span>
            </h3>

            {selectedChar.spellcasting && (
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-2">
                  <div className="rounded-lg parchment-card p-2 text-center">
                    <div className="text-[10px] uppercase text-[#5c412b] font-bold">Aptitud</div>
                    <div className="text-xs font-extrabold text-[#1e4e79]">
                      {selectedChar.spellcasting.ability} ({selectedChar.spellcasting.modifier})
                    </div>
                  </div>
                  <div className="rounded-lg parchment-card p-2 text-center">
                    <div className="text-[10px] uppercase text-[#5c412b] font-bold">CD Salv.</div>
                    <div className="font-mono text-xs font-extrabold text-[#7a1e1e]">
                      {selectedChar.spellcasting.saveDc}
                    </div>
                  </div>
                  <div className="rounded-lg parchment-card p-2 text-center">
                    <div className="text-[10px] uppercase text-[#5c412b] font-bold">Ataque</div>
                    <div className="font-mono text-xs font-extrabold text-[#8b1e1e]">
                      {selectedChar.spellcasting.attackBonus}
                    </div>
                  </div>
                </div>

                {selectedChar.spellcasting.slots.some((s) => s.total > 0) && (
                  <div className="grid grid-cols-3 gap-1.5">
                    {selectedChar.spellcasting.slots
                      .filter((s) => s.total > 0)
                      .map((slot) => {
                        const available = Math.max(0, slot.total - slot.expended);
                        return (
                          <div
                            key={slot.level}
                            className="rounded-lg bg-[#1e4e79]/10 border border-[#1e4e79]/40 p-2 text-center"
                          >
                            <div className="text-[10px] font-bold text-[#1e4e79] uppercase">
                              Niv. {slot.level}
                            </div>
                            <div className="font-mono text-xs font-extrabold text-[#2b1e14]">
                              {available}/{slot.total}
                            </div>
                          </div>
                        );
                      })}
                  </div>
                )}

                {selectedChar.spellcasting.preparedSpells.length > 0 && (
                  <div className="overflow-x-auto rounded-lg border border-[#b89154] max-h-56 overflow-y-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="bg-[#d7bc88] text-[#2b1e14] sticky top-0">
                        <tr>
                          <th className="py-1.5 px-2">Niv.</th>
                          <th className="py-1.5 px-2">Conjuro</th>
                          <th className="py-1.5 px-2">Alcance</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#b89154]/50">
                        {selectedChar.spellcasting.preparedSpells.map((sp, i) => (
                          <tr key={i} className="bg-[#f5e9cc]" title={sp.notes}>
                            <td className="py-1.5 px-2 font-mono font-bold text-[#1e4e79]">
                              {sp.level === 0 ? 'Truco' : sp.level}
                            </td>
                            <td className="py-1.5 px-2 font-bold text-[#2b1e14]">
                              {sp.name}
                            </td>
                            <td className="py-1.5 px-2 text-[#4a3525]">{sp.range}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* Hoja de Ruta 1-20 */}
            <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
              <div className="text-[11px] font-bold uppercase text-[#5c412b]">
                Hoja de Ruta de Clase (1–20)
              </div>
              {selectedChar.roadmap.length === 0 ? (
                <p className="text-xs text-[#6d4f33]">Sin hoja de ruta registrada.</p>
              ) : (
                selectedChar.roadmap.map((tier) => (
                  <div
                    key={tier.levelLabel}
                    className="rounded-xl parchment-card p-2.5 space-y-1.5"
                  >
                    <div className="text-[11px] font-extrabold uppercase text-[#7a1e1e]">
                      {tier.levelLabel}
                    </div>
                    <div className="space-y-1">
                      {tier.items.map((item, idx) => (
                        <div
                          key={idx}
                          className={`flex items-start gap-2 p-2 rounded-lg border text-xs ${
                            item.unlocked
                              ? 'bg-[#1d6b45]/15 border-[#1d6b45]/45 text-[#114a2e]'
                              : 'bg-[#e7d4aa]/70 border-[#b89154]/60 text-[#4a3525]'
                          }`}
                        >
                          {item.unlocked ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#1d6b45] shrink-0 mt-0.5" />
                          ) : (
                            <Circle className="w-3.5 h-3.5 text-[#8c6223] shrink-0 mt-0.5" />
                          )}
                          <div>
                            <span className="font-bold">{item.label}</span>
                            {item.description && (
                              <span className="ml-1 opacity-90">{item.description}</span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {levelUpChar && (
        <LevelUpModal
          character={levelUpChar}
          onClose={() => setLevelUpCharId(null)}
          onConfirmLevelUp={(prompt) => {
            if (onSubmitLevelUp) {
              onSubmitLevelUp(levelUpChar, prompt);
            } else if (onSendPrompt) {
              onSendPrompt(prompt, false);
            }
          }}
        />
      )}
    </div>
  );
};
