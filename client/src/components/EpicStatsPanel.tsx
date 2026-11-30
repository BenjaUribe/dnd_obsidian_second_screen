import React, { useState } from 'react';
import {
  Trophy,
  Sparkles,
  Skull,
  Flame,
  Plus,
  Trash2,
  Dices,
  Award,
  ChevronDown,
  ChevronRight,
  X,
} from 'lucide-react';
import { CharacterSheet } from '../types';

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

interface EpicStatsPanelProps {
  epicStats: CampaignEpicStats;
  characters: CharacterSheet[];
  isDmUnlocked: boolean;
  dmPin: string;
  onStatsUpdated?: (next: CampaignEpicStats) => void;
}

export const EpicStatsPanel: React.FC<EpicStatsPanelProps> = ({
  epicStats,
  characters,
  isDmUnlocked,
  dmPin,
  onStatsUpdated,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [activeTab, setActiveTab] = useState<'stats' | 'hall'>('stats');
  const [isAddingMoment, setIsAddingMoment] = useState(false);
  const [charNameInput, setCharNameInput] = useState<string>(
    characters[0]?.name.replace(/_/g, ' ') || 'Grupo'
  );
  const [titleInput, setTitleInput] = useState('');
  const [detailInput, setDetailInput] = useState('');
  const [kindInput, setKindInput] = useState<EpicMomentKind>('clutch');

  const playerList: PlayerDiceStat[] = characters.map((c) => {
    const existing = epicStats.playerStats?.[c.id];
    return (
      existing || {
        characterId: c.id,
        characterName: c.name.replace(/_/g, ' '),
        totalD20Rolls: 0,
        nat20s: 0,
        nat1s: 0,
        digitalRolls: 0,
        manualRolls: 0,
        sumD20: 0,
        currentStreak: 0,
        bestCritStreak: 0,
        highestTotal: 0,
      }
    );
  });

  const totalNat20s = playerList.reduce((acc, p) => acc + p.nat20s, 0);
  const totalNat1s = playerList.reduce((acc, p) => acc + p.nat1s, 0);

  const handleCreateMoment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!titleInput.trim()) return;
    try {
      const res = await fetch('/api/epic-moments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          characterName: charNameInput,
          title: titleInput.trim(),
          detail: detailInput.trim(),
          kind: kindInput,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.epicStats) {
        onStatsUpdated?.(data.epicStats);
        setTitleInput('');
        setDetailInput('');
        setIsAddingMoment(false);
        setActiveTab('hall');
      }
    } catch {
      // Ignorar
    }
  };

  const handleDeleteMoment = async (id: string) => {
    if (!isDmUnlocked) return;
    try {
      const res = await fetch(`/api/epic-moments/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { 'x-dm-pin': dmPin },
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.epicStats) {
        onStatsUpdated?.(data.epicStats);
      }
    } catch {
      // Ignorar
    }
  };

  return (
    <section className="rounded-xl leather-panel overflow-hidden">
      <button
        type="button"
        onClick={() => setCollapsed((prev) => !prev)}
        className="w-full p-3.5 bg-black/35 border-b border-[#8c6223]/45 flex items-center justify-between text-left hover:bg-black/50 transition-colors"
      >
        <div className="flex items-center gap-2">
          <Trophy className="w-4 h-4 text-[#e0b861]" />
          <h2 className="font-display text-sm uppercase tracking-wider font-bold text-[#f3d99d]">
            Estadísticas y Salón de la Fama
          </h2>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="px-1.5 py-0.5 rounded bg-[#3b290c] border border-[#f0cb75]/60 font-mono text-[10px] font-bold text-[#f0cb75]">
            🌟 {totalNat20s}
          </span>
          <span className="px-1.5 py-0.5 rounded bg-rose-950/80 border border-rose-500/40 font-mono text-[10px] font-bold text-rose-200">
            💀 {totalNat1s}
          </span>
          {collapsed ? (
            <ChevronRight className="w-4 h-4 text-[#c8a870]" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[#c8a870]" />
          )}
        </div>
      </button>

      {!collapsed && (
        <div className="p-3.5 space-y-3">
          {/* Pestañas Internas */}
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setActiveTab('stats')}
              className={`py-1.5 px-2.5 rounded-lg text-xs font-display font-bold border transition-all flex items-center justify-center gap-1.5 ${
                activeTab === 'stats'
                  ? 'brass-btn'
                  : 'brass-btn-dark'
              }`}
            >
              <Dices className="w-3.5 h-3.5" />
              <span>Dados y Rachas</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('hall')}
              className={`py-1.5 px-2.5 rounded-lg text-xs font-display font-bold border transition-all flex items-center justify-center gap-1.5 ${
                activeTab === 'hall'
                  ? 'brass-btn'
                  : 'brass-btn-dark'
              }`}
            >
              <Trophy className="w-3.5 h-3.5" />
              <span>Salón de la Fama ({epicStats.hallOfFame?.length || 0})</span>
            </button>
          </div>

          {activeTab === 'stats' ? (
            <div className="space-y-2.5">
              {playerList.map((p) => {
                const avgD20 =
                  p.totalD20Rolls > 0
                    ? (p.sumD20 / p.totalD20Rolls).toFixed(1)
                    : '—';

                return (
                  <div
                    key={p.characterId}
                    className="rounded-xl parchment-panel p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-[#b89154]/60 pb-1.5">
                      <span className="font-display text-xs font-extrabold text-[#3d1611]">
                        {p.characterName}
                      </span>
                      <span className="text-[10px] font-mono text-[#5c412b]">
                        {p.totalD20Rolls} tiradas ({p.digitalRolls} HUD / {p.manualRolls} físicas)
                      </span>
                    </div>

                    <div className="grid grid-cols-4 gap-1.5 text-center">
                      <div className="rounded-lg bg-[#22160f] border border-[#e0b861] p-1.5">
                        <div className="text-[9px] uppercase font-bold text-[#f0cb75]">
                          🌟 20 Nat
                        </div>
                        <div className="font-mono text-sm font-extrabold text-[#fff1cf]">
                          {p.nat20s}
                        </div>
                      </div>

                      <div className="rounded-lg bg-[#3b1212] border border-rose-500/50 p-1.5">
                        <div className="text-[9px] uppercase font-bold text-rose-300">
                          💀 1 Nat
                        </div>
                        <div className="font-mono text-sm font-extrabold text-rose-100">
                          {p.nat1s}
                        </div>
                      </div>

                      <div className="rounded-lg parchment-card p-1.5">
                        <div className="text-[9px] uppercase font-bold text-[#5c412b]">
                          Media d20
                        </div>
                        <div className="font-mono text-sm font-extrabold text-[#2b1e14]">
                          {avgD20}
                        </div>
                      </div>

                      <div className="rounded-lg parchment-card p-1.5">
                        <div className="text-[9px] uppercase font-bold text-[#5c412b]">
                          Racha
                        </div>
                        <div
                          className={`font-mono text-sm font-extrabold ${
                            p.currentStreak > 0
                              ? 'text-[#1d6b45]'
                              : p.currentStreak < 0
                              ? 'text-[#7a1e1e]'
                              : 'text-[#2b1e14]'
                          }`}
                        >
                          {p.currentStreak > 0
                            ? `🔥+${p.currentStreak}`
                            : p.currentStreak < 0
                            ? `❄️${p.currentStreak}`
                            : '0'}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono text-[#c8a870]">
                  Hazañas, críticos y momentos memorables
                </span>
                <button
                  type="button"
                  onClick={() => setIsAddingMoment((prev) => !prev)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg brass-btn-dark text-[11px] font-bold"
                >
                  {isAddingMoment ? (
                    <>
                      <X className="w-3 h-3" />
                      <span>Cerrar</span>
                    </>
                  ) : (
                    <>
                      <Plus className="w-3 h-3 text-[#e0b861]" />
                      <span>Inmortalizar Momento</span>
                    </>
                  )}
                </button>
              </div>

              {isAddingMoment && (
                <form
                  onSubmit={handleCreateMoment}
                  className="rounded-xl parchment-panel p-3 space-y-2"
                >
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-bold text-[#3d1611] mb-0.5">
                        Protagonista
                      </label>
                      <select
                        value={charNameInput}
                        onChange={(e) => setCharNameInput(e.target.value)}
                        className="w-full px-2 py-1 rounded-lg bg-[#fff8e8] border border-[#8c6223] text-xs font-bold text-[#2b1e14]"
                      >
                        {characters.map((c) => {
                          const label = c.name.replace(/_/g, ' ');
                          return (
                            <option key={c.id} value={label}>
                              {label}
                            </option>
                          );
                        })}
                        <option value="Grupo de Aventureros">Todo el Grupo</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-[#3d1611] mb-0.5">
                        Tipo de Hazaña
                      </label>
                      <select
                        value={kindInput}
                        onChange={(e) =>
                          setKindInput(e.target.value as EpicMomentKind)
                        }
                        className="w-full px-2 py-1 rounded-lg bg-[#fff8e8] border border-[#8c6223] text-xs font-bold text-[#2b1e14]"
                      >
                        <option value="clutch">⚔️ Momento Épico / Clutch</option>
                        <option value="nat20">🌟 Crítico Legendario</option>
                        <option value="bravo">👏 Actuación de Rol</option>
                        <option value="nat1">💀 Pifia Memorable</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-[#3d1611] mb-0.5">
                      Título de la Hazaña
                    </label>
                    <input
                      type="text"
                      required
                      value={titleInput}
                      onChange={(e) => setTitleInput(e.target.value)}
                      placeholder="Ej. Resistió a 1 HP frente a Kaelen"
                      className="w-full px-2.5 py-1 rounded-lg bg-[#fff8e8] border border-[#8c6223] text-xs font-bold text-[#2b1e14]"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-[#3d1611] mb-0.5">
                      Descripción breve
                    </label>
                    <input
                      type="text"
                      value={detailInput}
                      onChange={(e) => setDetailInput(e.target.value)}
                      placeholder="Ej. Hizo estallar el carromato con Manos ardientes"
                      className="w-full px-2.5 py-1 rounded-lg bg-[#fff8e8] border border-[#8c6223] text-xs text-[#2b1e14]"
                    />
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      className="px-3 py-1 rounded-lg brass-btn text-xs font-extrabold"
                    >
                      Guardar en Salón de la Fama
                    </button>
                  </div>
                </form>
              )}

              {(!epicStats.hallOfFame || epicStats.hallOfFame.length === 0) ? (
                <p className="text-xs text-[#c8b08a] text-center py-3">
                  Los 20 y 1 naturales, los Bravos y las hazañas registradas aparecerán aquí.
                </p>
              ) : (
                <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
                  {epicStats.hallOfFame.map((m) => (
                    <div
                      key={m.id}
                      className={`rounded-xl p-2.5 border text-xs space-y-1 ${
                        m.kind === 'nat20'
                          ? 'bg-gradient-to-r from-[#3b290c] to-[#261a08] border-[#f0cb75] text-[#fff1cf]'
                          : m.kind === 'nat1'
                          ? 'bg-rose-950/60 border-rose-500/40 text-rose-100'
                          : 'parchment-panel text-[#2b1e14]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-1.5 font-display font-extrabold">
                          {m.kind === 'nat20' ? (
                            <Sparkles className="w-3.5 h-3.5 text-[#f0cb75] shrink-0" />
                          ) : m.kind === 'nat1' ? (
                            <Skull className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                          ) : m.kind === 'bravo' ? (
                            <Award className="w-3.5 h-3.5 text-[#7a1e1e] shrink-0" />
                          ) : (
                            <Flame className="w-3.5 h-3.5 text-[#7a1e1e] shrink-0" />
                          )}
                          <span>{m.title}</span>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <span className="text-[10px] font-mono opacity-75">
                            {m.timestamp}
                          </span>
                          {isDmUnlocked && (
                            <button
                              type="button"
                              onClick={() => handleDeleteMoment(m.id)}
                              title="Eliminar entrada"
                              className="p-0.5 rounded hover:text-rose-400"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>

                      {m.detail && (
                        <p className="text-[11px] opacity-90 leading-relaxed">
                          {m.detail}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
