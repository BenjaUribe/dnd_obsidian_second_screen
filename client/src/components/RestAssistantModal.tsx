import React, { useState } from 'react';
import { Dices, Heart, Moon, Tent, X } from 'lucide-react';
import { CharacterSheet } from '../types';

interface RestAssistantModalProps {
  characters: CharacterSheet[];
  dmPin: string;
  onClose: () => void;
}

interface ShortRestDraft {
  hitDiceSpent: number;
  hpHealed: number;
  lastRoll?: string;
}

function rollCryptoDie(sides: number): number {
  const maxValid = Math.floor(0x100000000 / sides) * sides;
  const arr = new Uint32Array(1);
  while (true) {
    window.crypto.getRandomValues(arr);
    if (arr[0] < maxValid) return (arr[0] % sides) + 1;
  }
}

function parseHitDiceInfo(hitDiceStr: string): {
  current: number;
  max: number;
  dieSides: number;
} {
  const m = hitDiceStr.match(/(\d+)\s*\/\s*(\d+).*?1d(\d+)/i);
  if (m) {
    return {
      current: parseInt(m[1], 10),
      max: parseInt(m[2], 10),
      dieSides: parseInt(m[3], 10),
    };
  }
  const d = hitDiceStr.match(/1d(\d+)/i);
  return {
    current: 1,
    max: 1,
    dieSides: d ? parseInt(d[1], 10) : 8,
  };
}

export const RestAssistantModal: React.FC<RestAssistantModalProps> = ({
  characters,
  dmPin,
  onClose,
}) => {
  const [tab, setTab] = useState<'short' | 'long'>('short');
  const [drafts, setDrafts] = useState<Record<string, ShortRestDraft>>(() => {
    const init: Record<string, ShortRestDraft> = {};
    for (const c of characters) {
      init[c.id] = { hitDiceSpent: 0, hpHealed: 0 };
    }
    return init;
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleRollHitDie = (char: CharacterSheet) => {
    const info = parseHitDiceInfo(char.hitDice);
    const draft = drafts[char.id] || { hitDiceSpent: 0, hpHealed: 0 };
    if (draft.hitDiceSpent >= info.current) return;

    const dieRoll = rollCryptoDie(info.dieSides);
    const conMod = char.attributes.CON.modifier;
    const gain = Math.max(1, dieRoll + conMod);

    setDrafts((prev) => ({
      ...prev,
      [char.id]: {
        hitDiceSpent: draft.hitDiceSpent + 1,
        hpHealed: draft.hpHealed + gain,
        lastRoll: `1d${info.dieSides} (${dieRoll}) ${
          conMod >= 0 ? `+ ${conMod}` : `- ${Math.abs(conMod)}`
        } = +${gain} HP`,
      },
    }));
  };

  const handleApplyShortRest = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const entries = characters.map((c) => ({
        characterId: c.id,
        hitDiceSpent: drafts[c.id]?.hitDiceSpent || 0,
        hpHealed: drafts[c.id]?.hpHealed || 0,
      }));
      const res = await fetch('/api/mechanics/short-rest', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-dm-pin': dmPin,
        },
        body: JSON.stringify({ entries }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || `Error HTTP ${res.status}`);
        return;
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error aplicando descanso corto.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleApplyLongRest = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/mechanics/long-rest', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-dm-pin': dmPin,
        },
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || `Error HTTP ${res.status}`);
        return;
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error aplicando descanso largo.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl parchment-panel shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 crimson-banner border-x-0 border-t-0 flex items-center justify-between">
          <div className="flex items-center gap-2">
            {tab === 'short' ? (
              <Tent className="w-4 h-4 text-[#f0cb75]" />
            ) : (
              <Moon className="w-4 h-4 text-[#f0cb75]" />
            )}
            <h3 className="font-display text-sm font-bold uppercase tracking-wider text-[#fff1cf]">
              Asistente Interactivo de Descansos (0 Tokens)
            </h3>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded-lg brass-btn-dark">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Selector de tipo de descanso */}
        <div className="px-5 py-2.5 bg-[#231710] border-b border-[#8c6223]/60 flex gap-2">
          <button
            type="button"
            onClick={() => setTab('short')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold ${
              tab === 'short' ? 'brass-btn' : 'brass-btn-dark'
            }`}
          >
            <Tent className="w-3.5 h-3.5" />
            <span>Descanso Corto (1h)</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('long')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold ${
              tab === 'long' ? 'brass-btn' : 'brass-btn-dark'
            }`}
          >
            <Moon className="w-3.5 h-3.5" />
            <span>Descanso Largo (8h)</span>
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          {tab === 'short' ? (
            <>
              <p className="text-[#4a3525] leading-relaxed">
                Cada aventurero puede gastar sus <strong>Dados de Golpe</strong> disponibles
                sumando su modificador de Constitución para recuperar HP al instante en sus fichas `.md`.
              </p>

              <div className="space-y-3">
                {characters.map((char) => {
                  const info = parseHitDiceInfo(char.hitDice);
                  const draft = drafts[char.id] || { hitDiceSpent: 0, hpHealed: 0 };
                  const remainingHd = Math.max(0, info.current - draft.hitDiceSpent);
                  const previewHp = Math.min(char.hpMax, char.hpCurrent + draft.hpHealed);

                  return (
                    <div
                      key={char.id}
                      className="rounded-xl parchment-card p-3.5 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-[200px]">
                        <div className="font-display text-sm font-extrabold text-[#3d1611]">
                          {char.name.replace(/_/g, ' ')}
                        </div>
                        <div className="flex items-center gap-3 text-[11px] font-mono text-[#4a3525]">
                          <span className="inline-flex items-center gap-1 font-bold">
                            <Heart className="w-3 h-3 text-[#8b1e1e]" />
                            {char.hpCurrent}/{char.hpMax} →{' '}
                            <strong className="text-[#1d6b45]">{previewHp}/{char.hpMax} HP</strong>
                          </span>
                          <span>
                            Dados: <strong>{remainingHd}/{info.max}</strong> (1d{info.dieSides})
                          </span>
                        </div>
                        {draft.lastRoll && (
                          <div className="text-[11px] font-mono text-[#1d6b45] font-bold">
                            Última tirada: {draft.lastRoll}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={remainingHd <= 0 || previewHp >= char.hpMax}
                          onClick={() => handleRollHitDie(char)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg brass-btn font-bold text-xs disabled:opacity-40"
                        >
                          <Dices className="w-3.5 h-3.5" />
                          <span>Tirar 1d{info.dieSides}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {error && (
                <p className="text-xs font-semibold text-[#8b1e1e] bg-rose-200/60 border border-[#8b1e1e]/40 rounded-lg px-3 py-2">
                  {error}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-[#b89154]/50">
                <button type="button" onClick={onClose} className="px-3.5 py-2 rounded-xl brass-btn-dark font-semibold">
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleApplyShortRest}
                  className="px-4 py-2 rounded-xl brass-btn font-extrabold disabled:opacity-40"
                >
                  {submitting ? 'Aplicando...' : 'Aplicar Descanso Corto'}
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="rounded-xl parchment-card p-4 space-y-2">
                <h4 className="font-display text-sm font-extrabold text-[#3d1611]">
                  Descanso Largo (8 horas)
                </h4>
                <ul className="list-disc pl-5 space-y-1 text-[#4a3525]">
                  <li>Restaura los <strong>Puntos de Golpe (HP)</strong> al máximo para todo el grupo.</li>
                  <li>Limpia salvaciones contra muerte y el estado <em>Inconsciente</em>.</li>
                  <li>Recupera la mitad del total de <strong>Dados de Golpe</strong> (mínimo 1).</li>
                  <li>Restaura todos los <strong>Espacios de Conjuro</strong> gastados a 0.</li>
                </ul>
              </div>

              {error && (
                <p className="text-xs font-semibold text-[#8b1e1e] bg-rose-200/60 border border-[#8b1e1e]/40 rounded-lg px-3 py-2">
                  {error}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-[#b89154]/50">
                <button type="button" onClick={onClose} className="px-3.5 py-2 rounded-xl brass-btn-dark font-semibold">
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleApplyLongRest}
                  className="px-4 py-2 rounded-xl brass-btn font-extrabold flex items-center gap-1.5 disabled:opacity-40"
                >
                  <Moon className="w-3.5 h-3.5" />
                  <span>{submitting ? 'Restaurando...' : 'Aplicar Descanso Largo al Grupo'}</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
