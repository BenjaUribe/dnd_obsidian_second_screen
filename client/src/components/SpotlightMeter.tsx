import React, { useState } from 'react';
import {
  Scale,
  Award,
  Target,
  Plus,
  RotateCcw,
  Sparkles,
  X,
  Star,
} from 'lucide-react';
import { CharacterSheet } from '../types';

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

interface SpotlightMeterProps {
  spotlight: SpotlightCharacterStat[];
  characters: CharacterSheet[];
  myCharId?: string;
  isDmUnlocked: boolean;
  dmPin: string;
  onSendPrompt?: (prompt: string, newSession?: boolean) => Promise<void> | void;
  onSpotlightUpdated?: (next: SpotlightCharacterStat[]) => void;
}

const BAR_COLORS = [
  'bg-gradient-to-r from-[#8b261d] to-[#b83b2b]',
  'bg-gradient-to-r from-[#1f4e78] to-[#2e6da4]',
  'bg-gradient-to-r from-[#2e6b3e] to-[#3f8f54]',
  'bg-gradient-to-r from-[#7a5216] to-[#b57c24]',
  'bg-gradient-to-r from-[#5b2c6f] to-[#7d3c98]',
];

const DOT_COLORS = [
  'bg-[#b83b2b]',
  'bg-[#2e6da4]',
  'bg-[#3f8f54]',
  'bg-[#b57c24]',
  'bg-[#7d3c98]',
];

export const SpotlightMeter: React.FC<SpotlightMeterProps> = ({
  spotlight,
  characters,
  myCharId = '',
  isDmUnlocked,
  dmPin,
  onSendPrompt,
  onSpotlightUpdated,
}) => {
  const [bravoTargetChar, setBravoTargetChar] = useState<CharacterSheet | null>(null);
  const [fromCharId, setFromCharId] = useState<string>('');
  const [reasonInput, setReasonInput] = useState<string>('');
  const [submittingBravo, setSubmittingBravo] = useState(false);
  const [bravoFeedback, setBravoFeedback] = useState<string | null>(null);

  if (characters.length === 0) return null;

  const stats: SpotlightCharacterStat[] =
    spotlight.length > 0
      ? spotlight
      : characters.map((c) => ({
          characterId: c.id,
          characterName: c.name.replace(/_/g, ' '),
          logMentions: 0,
          actions: 0,
          rolls: 0,
          bravosReceived: 0,
          totalScore: 0,
          sharePct: Math.round(100 / characters.length),
          needsFocus: false,
          lastActiveAt: null,
        }));

  const openBravoModal = (target: CharacterSheet) => {
    const others = characters.filter((c) => c.id !== target.id);
    const defaultFrom =
      myCharId && myCharId !== target.id
        ? myCharId
        : others[0]?.id || '';
    setFromCharId(defaultFrom);
    setReasonInput('');
    setBravoTargetChar(target);
  };

  const handleSubmitBravo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bravoTargetChar || submittingBravo) return;
    setSubmittingBravo(true);
    try {
      const res = await fetch('/api/mechanics/bravo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fromCharacterId: fromCharId || undefined,
          toCharacterId: bravoTargetChar.id,
          reason: reasonInput.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        if (Array.isArray(data.spotlight)) {
          onSpotlightUpdated?.(data.spotlight);
        }
        const targetName = bravoTargetChar.name.replace(/_/g, ' ');
        setBravoFeedback(`👏 ¡Bravo enviado a ${targetName}! Obtuvo Inspiración Heroica ⭐`);
        setBravoTargetChar(null);
        setTimeout(() => setBravoFeedback(null), 4000);
      }
    } finally {
      setSubmittingBravo(false);
    }
  };

  const handleBumpSpotlight = async (characterId: string) => {
    if (!isDmUnlocked) return;
    try {
      const res = await fetch('/api/dm/spotlight/bump', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-dm-pin': dmPin,
        },
        body: JSON.stringify({ characterId }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.spotlight)) {
        onSpotlightUpdated?.(data.spotlight);
      }
    } catch {
      // Ignorar
    }
  };

  const handleResetSpotlight = async () => {
    if (!isDmUnlocked) return;
    try {
      const res = await fetch('/api/dm/spotlight/reset', {
        method: 'POST',
        headers: { 'x-dm-pin': dmPin },
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.spotlight)) {
        onSpotlightUpdated?.(data.spotlight);
      }
    } catch {
      // Ignorar
    }
  };

  return (
    <section className="rounded-xl parchment-panel p-3.5 space-y-2.5">
      {/* Cabecera del Medidor */}
      <div className="flex items-center justify-between gap-2 border-b border-[#b89154]/60 pb-2">
        <div className="flex items-center gap-1.5">
          <Scale className="w-4 h-4 text-[#7a1e1e]" />
          <h3 className="font-display text-xs uppercase tracking-wider font-extrabold text-[#3d1611]">
            Equilibrio de Protagonismo y «Bravo»
          </h3>
        </div>
        {isDmUnlocked && (
          <button
            type="button"
            onClick={handleResetSpotlight}
            title="Reiniciar contadores de sesión"
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded parchment-card text-[10px] font-bold text-[#5c412b] hover:text-[#7a1e1e]"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reiniciar</span>
          </button>
        )}
      </div>

      {/* Barra Horizontal Segmentada de Protagonismo */}
      <div className="w-full h-3 rounded-full bg-[#22160f] border border-[#8c6223] overflow-hidden flex">
        {stats.map((st, idx) => (
          <div
            key={st.characterId}
            style={{ width: `${Math.max(8, st.sharePct)}%` }}
            title={`${st.characterName}: ${st.sharePct}% (${st.logMentions} en bitácora, ${st.actions} acciones, ${st.rolls} tiradas)`}
            className={`h-full transition-all duration-300 ${
              BAR_COLORS[idx % BAR_COLORS.length]
            } ${idx > 0 ? 'border-l border-[#f3e5c8]/40' : ''}`}
          />
        ))}
      </div>

      {/* Desglose por Personaje + Botones de Foco (DM) y «Bravo» (Jugadores) */}
      <div className="space-y-1.5">
        {stats.map((st, idx) => {
          const charObj = characters.find((c) => c.id === st.characterId);
          return (
            <div
              key={st.characterId}
              className={`rounded-lg parchment-card px-2.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs ${
                st.needsFocus ? 'ring-1 ring-[#7a1e1e] bg-[#fff5de]' : ''
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                      DOT_COLORS[idx % DOT_COLORS.length]
                    }`}
                  />
                  <span className="font-display font-extrabold text-[#3d1611] truncate">
                    {st.characterName}
                  </span>
                  <span className="font-mono text-[11px] font-bold text-[#7a1e1e]">
                    {st.sharePct}%
                  </span>
                  {st.needsFocus && (
                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[#7a1e1e] text-[#fff1cf] text-[10px] font-bold">
                      <Target className="w-2.5 h-2.5" />
                      <span>Poco foco</span>
                    </span>
                  )}
                </div>
                <div className="text-[10px] font-mono text-[#5c412b] mt-0.5">
                  Bitácora: {st.logMentions} • Acciones: {st.actions} • Dados: {st.rolls}
                  {st.bravosReceived > 0 ? ` • 👏 ${st.bravosReceived}` : ''}
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {charObj && characters.length >= 2 && (
                  <button
                    type="button"
                    onClick={() => openBravoModal(charObj)}
                    title={`Dar un «Bravo» de rol a ${st.characterName} (le otorga Inspiración Heroica ⭐)`}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#e0b861]/35 hover:bg-[#e0b861] text-[#3d1611] border border-[#8c6223] text-[11px] font-extrabold transition-colors"
                  >
                    <Award className="w-3 h-3 text-[#7a1e1e]" />
                    <span>Bravo</span>
                  </button>
                )}

                {isDmUnlocked && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleBumpSpotlight(st.characterId)}
                      title="Sumar +1 intervención manual"
                      className="p-1 rounded-lg bg-[#22160f] hover:bg-[#382418] text-[#f0cb75] border border-[#8c6223]"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                    {onSendPrompt && (
                      <button
                        type="button"
                        onClick={() =>
                          onSendPrompt(
                            `Dirige el foco narrativo de la escena hacia ${st.characterName} y pregúntale qué hace o qué percibe en este momento.`,
                            false
                          )
                        }
                        title={`Pedir a agy que dé foco en la escena a ${st.characterName}`}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#7a1e1e] hover:bg-[#5e1515] text-[#fff1cf] text-[10px] font-bold"
                      >
                        <Target className="w-3 h-3" />
                        <span>Foco</span>
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {bravoFeedback && (
        <div className="px-2.5 py-1.5 rounded-lg bg-[#22160f] border border-[#c89b3c] text-[11px] font-bold text-[#f0cb75] text-center">
          {bravoFeedback}
        </div>
      )}

      {/* Modal para Enviar un «Bravo» de Rol a un Compañero */}
      {bravoTargetChar && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setBravoTargetChar(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl parchment-panel p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#b89154] pb-2.5">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-[#7a1e1e] border border-[#e0b861] flex items-center justify-center">
                  <Award className="w-4 h-4 text-[#f0cb75]" />
                </div>
                <div>
                  <h3 className="font-display text-sm font-extrabold text-[#3d1611]">
                    Dar un «Bravo» a {bravoTargetChar.name.replace(/_/g, ' ')}
                  </h3>
                  <p className="text-[11px] text-[#5c412b]">
                    Otorga automáticamente <strong>Inspiración Heroica ⭐</strong> en su ficha
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setBravoTargetChar(null)}
                className="p-1 rounded-lg text-[#5c412b] hover:text-[#3d1611]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitBravo} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-[#3d1611] mb-1">
                  De parte de:
                </label>
                <select
                  value={fromCharId}
                  onChange={(e) => setFromCharId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#fff8e8] border border-[#8c6223] text-xs font-bold text-[#2b1e14]"
                >
                  {characters
                    .filter((c) => c.id !== bravoTargetChar.id)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name.replace(/_/g, ' ')}
                      </option>
                    ))}
                  <option value="">Un compañero de mesa</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#3d1611] mb-1">
                  Motivo de la actuación de rol (opcional):
                </label>
                <input
                  type="text"
                  value={reasonInput}
                  onChange={(e) => setReasonInput(e.target.value)}
                  placeholder="Ej. Gran discurso frente a Kaelen / Idea brillante"
                  className="w-full px-3 py-2 rounded-xl bg-[#fff8e8] border border-[#8c6223] text-xs text-[#2b1e14] placeholder-[#8c6d46]"
                />
              </div>

              <div className="rounded-xl parchment-card p-2.5 flex items-center gap-2 text-xs text-[#3d1611]">
                <Star className="w-4 h-4 text-[#7a1e1e] fill-[#7a1e1e] shrink-0" />
                <span>
                  Al confirmar, se marcará{' '}
                  <strong>Inspiración Heroica: [x]</strong> en la ficha de{' '}
                  <strong>{bravoTargetChar.name.replace(/_/g, ' ')}</strong> y quedará
                  anotado en la bitácora de la sesión.
                </span>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setBravoTargetChar(null)}
                  className="px-3 py-1.5 rounded-xl parchment-card text-xs font-bold text-[#3d1611]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submittingBravo}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl brass-btn text-xs font-display font-extrabold"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>
                    {submittingBravo ? 'Otorgando...' : '¡Dar Bravo e Inspiración!'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
