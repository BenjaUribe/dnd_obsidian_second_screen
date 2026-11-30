import React, { useState } from 'react';
import { Dices, Sparkles, RotateCcw, Send, ChevronDown, ChevronRight } from 'lucide-react';

type DieType = 4 | 6 | 8 | 10 | 12 | 20 | 100;
type RollMode = 'normal' | 'advantage' | 'disadvantage';

interface RollResult {
  id: string;
  die: DieType;
  count: number;
  modifier: number;
  mode: RollMode;
  rolls: number[];
  keptRolls: number[];
  discardedRoll?: number;
  total: number;
  isCrit: boolean;
  isFumble: boolean;
  timestamp: string;
}

const DICE_OPTIONS: { die: DieType; gem: string }[] = [
  { die: 4, gem: 'from-sky-700 to-sky-950 border-sky-400/60 text-sky-100' },
  { die: 6, gem: 'from-rose-700 to-rose-950 border-rose-400/60 text-rose-100' },
  { die: 8, gem: 'from-amber-600 to-amber-950 border-amber-300/60 text-amber-100' },
  { die: 10, gem: 'from-stone-300 to-stone-500 border-stone-200/80 text-stone-950' },
  { die: 12, gem: 'from-orange-700 to-amber-950 border-orange-400/60 text-orange-100' },
  { die: 20, gem: 'from-purple-700 to-purple-950 border-purple-400/70 text-purple-100' },
  { die: 100, gem: 'from-emerald-700 to-emerald-950 border-emerald-400/60 text-emerald-100' },
];

/**
 * Generador criptográficamente seguro (CSPRNG) sin sesgo de módulo (rejection sampling).
 * Garantiza distribución uniforme exacta entre 1 y `sides`.
 */
function rollFairDie(sides: number): number {
  const maxValid = Math.floor(0xffffffff / sides) * sides;
  const array = new Uint32Array(1);
  while (true) {
    window.crypto.getRandomValues(array);
    if (array[0] < maxValid) {
      return (array[0] % sides) + 1;
    }
  }
}

interface DiceRollerProps {
  onSendToDm?: (text: string) => void;
}

export const DiceRoller: React.FC<DiceRollerProps> = ({ onSendToDm }) => {
  const [collapsed, setCollapsed] = useState<boolean>(false);
  const [selectedDie, setSelectedDie] = useState<DieType>(20);
  const [count, setCount] = useState<number>(1);
  const [modifier, setModifier] = useState<number>(0);
  const [mode, setMode] = useState<RollMode>('normal');
  const [history, setHistory] = useState<RollResult[]>([]);

  const handleRoll = (dieOverride?: DieType) => {
    const die = dieOverride ?? selectedDie;
    if (dieOverride) setSelectedDie(dieOverride);

    const effectiveMode: RollMode = die === 20 && count === 1 ? mode : 'normal';
    let rolls: number[] = [];
    let keptRolls: number[] = [];
    let discardedRoll: number | undefined;

    if (effectiveMode === 'advantage' || effectiveMode === 'disadvantage') {
      const r1 = rollFairDie(20);
      const r2 = rollFairDie(20);
      rolls = [r1, r2];
      const chosen =
        effectiveMode === 'advantage' ? Math.max(r1, r2) : Math.min(r1, r2);
      const dropped =
        effectiveMode === 'advantage' ? Math.min(r1, r2) : Math.max(r1, r2);
      keptRolls = [chosen];
      discardedRoll = dropped;
    } else {
      for (let i = 0; i < count; i++) {
        rolls.push(rollFairDie(die));
      }
      keptRolls = [...rolls];
    }

    const sum = keptRolls.reduce((acc, v) => acc + v, 0);
    const total = sum + modifier;
    const isCrit = die === 20 && keptRolls.length === 1 && keptRolls[0] === 20;
    const isFumble = die === 20 && keptRolls.length === 1 && keptRolls[0] === 1;

    const result: RollResult = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      die,
      count: effectiveMode === 'normal' ? count : 1,
      modifier,
      mode: effectiveMode,
      rolls,
      keptRolls,
      discardedRoll,
      total,
      isCrit,
      isFumble,
      timestamp: new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      }),
    };

    setHistory((prev) => [result, ...prev].slice(0, 8));

    if (die === 20 && keptRolls.length === 1) {
      fetch('/api/rolls/record-stat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chosenDie: keptRolls[0],
          total,
          method: 'digital',
          skillOrAbility: `Bandeja 1d20 (${effectiveMode})`,
        }),
      }).catch(() => {});
    }
  };

  const latest = history[0] || null;

  const formatRollSummary = (r: RollResult) => {
    const modeTag =
      r.mode === 'advantage'
        ? ' (Ventaja)'
        : r.mode === 'disadvantage'
        ? ' (Desventaja)'
        : '';
    const modStr =
      r.modifier > 0 ? ` + ${r.modifier}` : r.modifier < 0 ? ` - ${Math.abs(r.modifier)}` : '';
    const diceDetail =
      r.mode !== 'normal'
        ? `[${r.rolls.join(', ')} → ${r.keptRolls[0]}]`
        : `[${r.rolls.join(', ')}]`;
    return `Tirada de ${r.count}d${r.die}${modeTag}${modStr}: **${r.total}** ${diceDetail}`;
  };

  return (
    <section className="rounded-xl leather-panel overflow-hidden">
      {/* Cabecera tipo Acordeón */}
      <button
        type="button"
        onClick={() => setCollapsed((prev) => !prev)}
        className="w-full p-3.5 bg-black/35 border-b border-[#8c6223]/45 flex items-center justify-between text-left hover:bg-black/50 transition-colors"
      >
        <div className="flex items-center gap-2">
          <Dices className="w-4 h-4 text-[#e0b861]" />
          <h2 className="font-display text-sm uppercase tracking-wider font-bold text-[#f3d99d]">
            Bandeja de Dados
          </h2>
        </div>

        <div className="flex items-center gap-2">
          {collapsed && latest && (
            <span className="font-mono text-xs px-2 py-0.5 rounded bg-[#140d09] border border-[#c89b3c]/50 text-[#f0cb75]">
              {latest.count}d{latest.die}: <strong>{latest.total}</strong>
            </span>
          )}
          <span
            className="text-[10px] font-mono text-[#a6efc0] bg-[#183825] border border-[#2f7a4d] px-2 py-0.5 rounded"
            title="Web Crypto API (CSPRNG) sin sesgo de módulo"
          >
            CSPRNG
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
        {/* Selector rápido de dados estilo gemas */}
        <div className="grid grid-cols-7 gap-1">
          {DICE_OPTIONS.map(({ die: d, gem }) => {
            const active = selectedDie === d;
            return (
              <button
                key={d}
                type="button"
                onClick={() => setSelectedDie(d)}
                className={`py-2 rounded-lg font-mono text-xs font-extrabold transition-all border bg-gradient-to-b ${gem} ${
                  active
                    ? 'ring-2 ring-[#f3d58d] scale-105 shadow-[0_0_12px_rgba(224,184,97,0.55)]'
                    : 'opacity-80 hover:opacity-100'
                }`}
              >
                d{d}
              </button>
            );
          })}
        </div>

        {/* Controles de Cantidad, Modificador y Ventaja/Desventaja */}
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="flex items-center justify-between bg-[#120c08]/90 border border-[#8c6223]/45 rounded-lg px-2.5 py-1.5">
            <span className="text-[#c8b08a]">Dados:</span>
            <div className="flex items-center gap-1.5 font-mono">
              <button
                type="button"
                onClick={() => setCount((c) => Math.max(1, c - 1))}
                className="w-5 h-5 rounded brass-btn-dark font-bold"
              >
                -
              </button>
              <span className="w-4 text-center font-bold text-[#f8e7c4]">{count}</span>
              <button
                type="button"
                onClick={() => setCount((c) => Math.min(20, c + 1))}
                className="w-5 h-5 rounded brass-btn-dark font-bold"
              >
                +
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between bg-[#120c08]/90 border border-[#8c6223]/45 rounded-lg px-2.5 py-1.5">
            <span className="text-[#c8b08a]">Mod:</span>
            <div className="flex items-center gap-1.5 font-mono">
              <button
                type="button"
                onClick={() => setModifier((m) => m - 1)}
                className="w-5 h-5 rounded brass-btn-dark font-bold"
              >
                -
              </button>
              <span className="w-6 text-center font-bold text-[#f0cb75]">
                {modifier >= 0 ? `+${modifier}` : modifier}
              </span>
              <button
                type="button"
                onClick={() => setModifier((m) => m + 1)}
                className="w-5 h-5 rounded brass-btn-dark font-bold"
              >
                +
              </button>
            </div>
          </div>
        </div>

        {/* Selector Normal / Ventaja / Desventaja (activo para 1d20) */}
        <div className="grid grid-cols-3 gap-1.5 text-[11px]">
          {(
            [
              ['normal', 'Normal', 'bg-[#3a291d] text-[#f8e5b8] border-[#c89b3c]'],
              ['advantage', 'Ventaja', 'bg-[#1a3d28] text-[#a7f3c4] border-[#3d945f]'],
              ['disadvantage', 'Desventaja', 'bg-[#4f1919] text-[#fecaca] border-[#b43c3c]'],
            ] as const
          ).map(([mKey, label, activeCls]) => {
            const disabled = selectedDie !== 20 || count !== 1;
            const isActive = !disabled && mode === mKey;
            return (
              <button
                key={mKey}
                type="button"
                disabled={disabled}
                onClick={() => setMode(mKey)}
                title={
                  disabled
                    ? 'Ventaja/Desventaja aplica a tiradas de 1d20'
                    : `Tirar 1d20 con ${label}`
                }
                className={`py-1 rounded-lg font-semibold border transition-all disabled:opacity-35 ${
                  isActive
                    ? activeCls
                    : 'bg-[#140d09]/80 text-[#b79d77] border-[#6e4d20]/45 hover:text-[#f3dcab]'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        {/* Botón principal de Lanzar estilo bronce rúnico */}
        <button
          type="button"
          onClick={() => handleRoll()}
          className="w-full py-2.5 rounded-xl brass-btn font-display font-extrabold text-xs uppercase tracking-widest flex items-center justify-center gap-2 transition-all"
        >
          <Sparkles className="w-3.5 h-3.5 text-[#5c1916]" />
          <span>
            Lanzar {selectedDie === 20 && count === 1 ? '1' : count}d{selectedDie}
            {modifier !== 0 ? (modifier > 0 ? ` + ${modifier}` : ` - ${Math.abs(modifier)}`) : ''}
          </span>
        </button>

        {/* Último Resultado Destacado */}
        {latest && (
          <div
            className={`rounded-xl border p-3 transition-all ${
              latest.isCrit
                ? 'bg-[#3d2911] border-[#f0cb75] shadow-[0_0_16px_rgba(224,184,97,0.35)]'
                : latest.isFumble
                ? 'bg-[#451313] border-[#c44545]'
                : 'parchment-card'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <div
                  className={`text-[11px] font-mono ${
                    latest.isCrit || latest.isFumble ? 'text-[#e8cfa0]' : 'text-[#5c412b]'
                  }`}
                >
                  {latest.count}d{latest.die}
                  {latest.mode === 'advantage'
                    ? ' • Ventaja'
                    : latest.mode === 'disadvantage'
                    ? ' • Desventaja'
                    : ''}
                  {latest.modifier !== 0
                    ? latest.modifier > 0
                      ? ` + ${latest.modifier}`
                      : ` - ${Math.abs(latest.modifier)}`
                    : ''}
                </div>
                <div className="flex items-center gap-2 mt-0.5 text-xs font-mono">
                  {latest.mode !== 'normal' ? (
                    <>
                      <span className="text-emerald-700 font-bold">
                        {latest.keptRolls[0]}
                      </span>
                      <span className="opacity-60 line-through">
                        {latest.discardedRoll}
                      </span>
                    </>
                  ) : (
                    <span
                      className={
                        latest.isCrit || latest.isFumble ? 'text-[#f8e7c4]' : 'text-[#3a2617]'
                      }
                    >
                      [{latest.rolls.join(', ')}]
                    </span>
                  )}
                  {latest.isCrit && (
                    <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-[#e0b861] text-[#1d1208]">
                      ¡20 Natural!
                    </span>
                  )}
                  {latest.isFumble && (
                    <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-[#991b1b] text-white">
                      ¡1 Natural!
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span
                  className={`font-mono text-2xl font-extrabold ${
                    latest.isCrit
                      ? 'text-[#f5d580]'
                      : latest.isFumble
                      ? 'text-rose-300'
                      : 'text-[#2b1e14]'
                  }`}
                >
                  {latest.total}
                </span>
                {onSendToDm && (
                  <button
                    type="button"
                    onClick={() => onSendToDm(formatRollSummary(latest))}
                    title="Enviar resultado al chat del DM"
                    className="p-1.5 rounded-lg brass-btn-dark"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Mini Historial */}
        {history.length > 1 && (
          <div className="pt-1.5 border-t border-[#8c6223]/30 space-y-1">
            <div className="flex items-center justify-between text-[10px] text-[#b79d77] uppercase font-bold">
              <span>Últimas tiradas</span>
              <button
                type="button"
                onClick={() => setHistory([])}
                className="hover:text-[#f3dcab] inline-flex items-center gap-1"
              >
                <RotateCcw className="w-2.5 h-2.5" />
                <span>Limpiar</span>
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {history.slice(1, 6).map((item) => (
                <span
                  key={item.id}
                  title={formatRollSummary(item)}
                  className="text-[11px] font-mono px-2 py-0.5 rounded bg-[#140d09]/80 border border-[#8c6223]/40 text-[#e8cfa0]"
                >
                  {item.count}d{item.die}:{' '}
                  <strong className="text-[#f0cb75]">{item.total}</strong>
                </span>
              ))}
            </div>
          </div>
        )}
        </div>
      )}
    </section>
  );
};

