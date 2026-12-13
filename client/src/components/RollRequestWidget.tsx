import React, { useState } from 'react';
import {
  Dices,
  Hand,
  Sparkles,
  CheckCircle2,
  XCircle,
  Edit3,
  Ban,
  X,
  Plus,
  Send,
  UserCheck,
  AlertTriangle,
} from 'lucide-react';
import { CharacterSheet } from '../types';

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

interface RollRequestWidgetProps {
  rollRequests: DmRollRequest[];
  characters: CharacterSheet[];
  myCharId: string;
  onSelectMyCharId: (charId: string) => void;
  isDmUnlocked: boolean;
  dmPin: string;
  onRequestsChanged?: (next: DmRollRequest[]) => void;
}

const COMMON_SKILLS_AND_SAVES = [
  'Percepción',
  'Sigilo',
  'Investigación',
  'Perspicacia',
  'Atletismo',
  'Acrobacias',
  'Arcanos',
  'Historia',
  'Naturaleza',
  'Religión',
  'Medicina',
  'Supervivencia',
  'Engaño',
  'Intimidación',
  'Persuasión',
  'Interpretación',
  'Juego de Manos',
  'Salvación de Fuerza',
  'Salvación de Destreza',
  'Salvación de Constitución',
  'Salvación de Inteligencia',
  'Salvación de Sabiduría',
  'Salvación de Carisma',
  'Iniciativa',
];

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

function formatMod(mod: number): string {
  return mod >= 0 ? `+${mod}` : `${mod}`;
}

const PendingRollCard: React.FC<{
  req: DmRollRequest;
  isDmUnlocked: boolean;
  dmPin: string;
  onRequestsChanged?: (next: DmRollRequest[]) => void;
}> = ({ req, isDmUnlocked, dmPin, onRequestsChanged }) => {
  const [inputTab, setInputTab] = useState<'digital' | 'manual'>('digital');
  const [manualSubMode, setManualSubMode] = useState<'d20-plus-mod' | 'direct-total'>(
    'd20-plus-mod'
  );
  const [mode, setMode] = useState<RollAdvantageMode>(req.mode || 'normal');
  const [extraBonus, setExtraBonus] = useState<string>('0');
  const [die1Input, setDie1Input] = useState<string>('');
  const [die2Input, setDie2Input] = useState<string>('');
  const [directTotalInput, setDirectTotalInput] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const parsedD1 = parseInt(die1Input, 10);
  const parsedD2 = parseInt(die2Input, 10);
  const parsedBonus = parseInt(extraBonus || '0', 10);
  const cleanBonus = Number.isFinite(parsedBonus) ? parsedBonus : 0;

  const validD1 = Number.isFinite(parsedD1) && parsedD1 >= 1 && parsedD1 <= 20;
  const validD2 =
    mode === 'normal' || (Number.isFinite(parsedD2) && parsedD2 >= 1 && parsedD2 <= 20);

  const chosenManualDie =
    !validD1
      ? null
      : mode === 'advantage' && validD2 && Number.isFinite(parsedD2)
      ? Math.max(parsedD1, parsedD2)
      : mode === 'disadvantage' && validD2 && Number.isFinite(parsedD2)
      ? Math.min(parsedD1, parsedD2)
      : parsedD1;

  const previewTotal =
    chosenManualDie !== null ? chosenManualDie + req.modifier + cleanBonus : null;

  const submitResolution = async (payload: {
    method: 'digital' | 'manual-d20' | 'manual-total';
    die1: number;
    die2?: number;
    extraBonus: number;
    manualTotal?: number;
    mode: RollAdvantageMode;
  }) => {
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/rolls/${encodeURIComponent(req.id)}/resolve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          autoSendToDm: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error || 'No se pudo registrar la tirada.');
        return;
      }
      if (Array.isArray(data.rollRequests) && onRequestsChanged) {
        onRequestsChanged(data.rollRequests);
      }
    } catch {
      setErrorMsg('Error de red al enviar la tirada.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDigitalRoll = () => {
    const d1 = rollCryptoD20();
    const d2 = mode !== 'normal' ? rollCryptoD20() : undefined;
    submitResolution({
      method: 'digital',
      die1: d1,
      die2: d2,
      extraBonus: cleanBonus,
      mode,
    });
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validD1) {
      setErrorMsg('Ingresa un valor de d20 válido entre 1 y 20.');
      return;
    }
    if (mode !== 'normal' && !validD2) {
      setErrorMsg('Con Ventaja/Desventaja debes ingresar ambos d20 (1 a 20).');
      return;
    }

    if (manualSubMode === 'direct-total') {
      const parsedTotal = parseInt(directTotalInput, 10);
      if (!Number.isFinite(parsedTotal)) {
        setErrorMsg('Ingresa el total final de la tirada.');
        return;
      }
      submitResolution({
        method: 'manual-total',
        die1: parsedD1,
        die2: mode !== 'normal' ? parsedD2 : undefined,
        extraBonus: cleanBonus,
        manualTotal: parsedTotal,
        mode,
      });
      return;
    }

    submitResolution({
      method: 'manual-d20',
      die1: parsedD1,
      die2: mode !== 'normal' ? parsedD2 : undefined,
      extraBonus: cleanBonus,
      mode,
    });
  };

  const handleCancelRequest = async () => {
    if (!isDmUnlocked) return;
    try {
      const res = await fetch(`/api/rolls/${encodeURIComponent(req.id)}/edit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-dm-pin': dmPin,
        },
        body: JSON.stringify({ action: 'cancel' }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.rollRequests) && onRequestsChanged) {
        onRequestsChanged(data.rollRequests);
      }
    } catch {
      // Ignorar
    }
  };

  return (
    <div className="rounded-xl parchment-panel p-4 border-2 border-[#c89b3c] shadow-[0_10px_28px_rgba(0,0,0,0.65)] space-y-3">
      {/* Cabecera de la Petición */}
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#b89154]/60 pb-2.5">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-b from-[#7a1e1e] to-[#4a1010] border border-[#e0b861] flex items-center justify-center shadow-sm shrink-0">
            <Dices className="w-5 h-5 text-[#f0cb75]" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="px-2 py-0.5 rounded-full bg-[#7a1e1e] text-[#fff1cf] font-display text-[11px] font-extrabold uppercase tracking-wider">
                {req.characterName}
              </span>
              <span className="font-display text-sm font-extrabold text-[#3d1611]">
                Prueba de {req.skillOrAbility}
              </span>
              <span className="px-2 py-0.5 rounded bg-[#22160f] text-[#f0cb75] font-mono text-xs font-bold border border-[#8c6223]">
                1d20 {formatMod(req.modifier)}
              </span>
              {req.dc !== null && (
                <span className="px-2 py-0.5 rounded bg-[#d8c194] text-[#3d1611] font-mono text-xs font-extrabold border border-[#8c6223]">
                  CD {req.dc}
                </span>
              )}
            </div>
            <p className="text-[11px] text-[#5c412b] mt-0.5">
              {req.reason ? `${req.reason} • ` : ''}
              El resultado se registrará en la bitácora y volverá al DM automáticamente.
            </p>
          </div>
        </div>

        {isDmUnlocked && (
          <button
            type="button"
            onClick={handleCancelRequest}
            title="Anular petición de tirada (solo DM)"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-950/80 hover:bg-rose-900 text-rose-200 border border-rose-500/40 text-[11px] font-bold"
          >
            <Ban className="w-3 h-3" />
            <span>Anular</span>
          </button>
        )}
      </div>

      {/* Selector de Ventaja / Normal / Desventaja + Bono extra */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          {(
            [
              { id: 'normal', label: 'Normal (1d20)' },
              { id: 'advantage', label: 'Ventaja (2d20 ↑)' },
              { id: 'disadvantage', label: 'Desventaja (2d20 ↓)' },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMode(m.id)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all ${
                mode === m.id
                  ? 'bg-[#7a1e1e] text-[#fff1cf] border-[#e0b861] shadow-sm'
                  : 'parchment-card text-[#3a2617] hover:border-[#7a1e1e]'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <label className="text-[11px] font-bold text-[#3d1611]">
            Bono extra (Bendición/Guía):
          </label>
          <input
            type="number"
            value={extraBonus}
            onChange={(e) => setExtraBonus(e.target.value)}
            className="w-16 px-2 py-1 rounded-lg bg-[#fff8e8] border border-[#8c6223] text-xs font-mono font-bold text-[#2b1e14] text-center"
          />
        </div>
      </div>

      {/* Pestañas de Camino: Digital vs Manual (Dados físicos) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
        <button
          type="button"
          onClick={() => {
            setInputTab('digital');
            setErrorMsg(null);
          }}
          className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-display font-extrabold border transition-all ${
            inputTab === 'digital'
              ? 'brass-btn'
              : 'parchment-card text-[#3a2617] hover:border-[#7a1e1e]'
          }`}
        >
          <Dices className="w-4 h-4" />
          <span>Tirar en el HUD (Digital)</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setInputTab('manual');
            setErrorMsg(null);
          }}
          className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-display font-extrabold border transition-all ${
            inputTab === 'manual'
              ? 'brass-btn'
              : 'parchment-card text-[#3a2617] hover:border-[#7a1e1e]'
          }`}
        >
          <Hand className="w-4 h-4" />
          <span>Ingresar mi tirada (Dados físicos)</span>
        </button>
      </div>

      {inputTab === 'digital' ? (
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <p className="text-xs text-[#4a3525]">
            Se lanzará{' '}
            <strong>
              {mode === 'normal'
                ? '1d20'
                : mode === 'advantage'
                ? '2d20 (tomando el mayor)'
                : '2d20 (tomando el menor)'}
            </strong>{' '}
            con generador criptográfico CSPRNG y se sumará{' '}
            <strong className="font-mono">{formatMod(req.modifier)}</strong>
            {cleanBonus !== 0 ? (
              <span className="font-mono"> ({formatMod(cleanBonus)} bono)</span>
            ) : null}
            .
          </p>
          <button
            type="button"
            disabled={submitting}
            onClick={handleDigitalRoll}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl brass-btn text-xs font-display font-extrabold shadow-md disabled:opacity-40"
          >
            <Dices className="w-4 h-4" />
            <span>
              {submitting
                ? 'Enviando tirada...'
                : `Lanzar ${mode === 'normal' ? '1d20' : '2d20'} ${formatMod(
                    req.modifier + cleanBonus
                  )}`}
            </span>
          </button>
        </div>
      ) : (
        <form onSubmit={handleManualSubmit} className="space-y-3 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setManualSubMode('d20-plus-mod')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                manualSubMode === 'd20-plus-mod'
                  ? 'bg-[#22160f] text-[#f0cb75] border-[#c89b3c]'
                  : 'parchment-card text-[#3a2617]'
              }`}
            >
              Dado d20 + Modificador de ficha ({formatMod(req.modifier)})
            </button>
            <button
              type="button"
              onClick={() => setManualSubMode('direct-total')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                manualSubMode === 'direct-total'
                  ? 'bg-[#22160f] text-[#f0cb75] border-[#c89b3c]'
                  : 'parchment-card text-[#3a2617]'
              }`}
            >
              Ingresar Total Directo (con bonos especiales)
            </button>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-[11px] font-bold text-[#3d1611] mb-1">
                {mode === 'normal' ? 'Resultado del d20 (1–20)' : 'Dado 1 (d20: 1–20)'}
              </label>
              <input
                type="number"
                min={1}
                max={20}
                required
                placeholder="1-20"
                value={die1Input}
                onChange={(e) => setDie1Input(e.target.value)}
                className="w-24 px-2.5 py-1.5 rounded-lg bg-[#fff8e8] border border-[#8c6223] font-mono text-sm font-extrabold text-[#2b1e14]"
              />
            </div>

            {mode !== 'normal' && (
              <div>
                <label className="block text-[11px] font-bold text-[#3d1611] mb-1">
                  Dado 2 (d20: 1–20)
                </label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  required
                  placeholder="1-20"
                  value={die2Input}
                  onChange={(e) => setDie2Input(e.target.value)}
                  className="w-24 px-2.5 py-1.5 rounded-lg bg-[#fff8e8] border border-[#8c6223] font-mono text-sm font-extrabold text-[#2b1e14]"
                />
              </div>
            )}

            {manualSubMode === 'direct-total' && (
              <div>
                <label className="block text-[11px] font-bold text-[#3d1611] mb-1">
                  Total Final (con bonos)
                </label>
                <input
                  type="number"
                  required
                  placeholder="Total"
                  value={directTotalInput}
                  onChange={(e) => setDirectTotalInput(e.target.value)}
                  className="w-24 px-2.5 py-1.5 rounded-lg bg-[#fff8e8] border border-[#7a1e1e] font-mono text-sm font-extrabold text-[#7a1e1e]"
                />
              </div>
            )}

            {/* Vista previa en vivo del dado elegido, crítico/pifia y total */}
            {chosenManualDie !== null && (
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#22160f] border border-[#c89b3c] text-xs">
                <span className="text-[#d4b886]">d20:</span>
                <span
                  className={`font-mono font-extrabold px-1.5 py-0.5 rounded ${
                    chosenManualDie === 20
                      ? 'bg-[#e0b861] text-[#1d1208] shadow-[0_0_10px_rgba(224,184,97,0.8)]'
                      : chosenManualDie === 1
                      ? 'bg-rose-700 text-white'
                      : 'text-[#fff1cf]'
                  }`}
                >
                  {chosenManualDie}
                  {chosenManualDie === 20
                    ? ' 🌟 CRÍTICO'
                    : chosenManualDie === 1
                    ? ' 💀 PIFIA'
                    : ''}
                </span>
                {manualSubMode === 'd20-plus-mod' && previewTotal !== null && (
                  <span className="font-mono text-[#f0cb75]">
                    {formatMod(req.modifier)}
                    {cleanBonus !== 0 ? ` ${formatMod(cleanBonus)}` : ''} ={' '}
                    <strong className="text-sm text-[#fff1cf]">{previewTotal}</strong>
                  </span>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl brass-btn text-xs font-display font-extrabold shadow-md disabled:opacity-40 ml-auto"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{submitting ? 'Enviando...' : 'Confirmar y Enviar al DM'}</span>
            </button>
          </div>
        </form>
      )}

      {errorMsg && (
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-rose-950/90 border border-rose-500/50 text-xs text-rose-200">
          <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}
    </div>
  );
};

export const RollRequestWidget: React.FC<RollRequestWidgetProps> = ({
  rollRequests,
  characters,
  myCharId,
  onSelectMyCharId,
  isDmUnlocked,
  dmPin,
  onRequestsChanged,
}) => {
  const [isCreatorOpen, setIsCreatorOpen] = useState(false);
  const [targetCharId, setTargetCharId] = useState<string>(
    characters[0]?.id || 'ALL'
  );
  const [skillInput, setSkillInput] = useState<string>('Percepción');
  const [dcInput, setDcInput] = useState<string>('');
  const [modeInput, setModeInput] = useState<RollAdvantageMode>('normal');
  const [reasonInput, setReasonInput] = useState<string>('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTotalInput, setEditTotalInput] = useState<string>('');
  const [editDieInput, setEditDieInput] = useState<string>('');

  // En Modo Jugador: mostrar solo las tarjetas pendientes dirigidas a su personaje fijado ("Mi Personaje")
  // Si no ha fijado ninguno todavía, mostrar las pendientes junto con un selector rápido de "¿Quién eres?"
  const pendingRequests = rollRequests.filter((r) => r.status === 'pending');
  const visiblePending = isDmUnlocked
    ? pendingRequests
    : myCharId
    ? pendingRequests.filter((r) => r.characterId === myCharId)
    : pendingRequests;

  const recentResolved = isDmUnlocked
    ? rollRequests
        .filter((r) => r.status !== 'pending')
        .slice(-4)
        .reverse()
    : myCharId
    ? rollRequests
        .filter((r) => r.status === 'resolved' && r.characterId === myCharId)
        .slice(-1)
    : [];

  if (
    visiblePending.length === 0 &&
    recentResolved.length === 0 &&
    !isDmUnlocked
  ) {
    return null;
  }

  const handleCreateRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isDmUnlocked || !skillInput.trim()) return;
    try {
      const res = await fetch('/api/rolls/request', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-dm-pin': dmPin,
        },
        body: JSON.stringify({
          characterId: targetCharId,
          skillOrAbility: skillInput.trim(),
          dc: dcInput.trim() ? parseInt(dcInput, 10) : null,
          mode: modeInput,
          reason: reasonInput.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.rollRequests)) {
        onRequestsChanged?.(data.rollRequests);
        setIsCreatorOpen(false);
        setReasonInput('');
      }
    } catch {
      // Ignorar
    }
  };

  const handleDmEditOrAction = async (
    reqId: string,
    action: 'edit' | 'cancel' | 'delete',
    newTotal?: number,
    newDie?: number
  ) => {
    if (!isDmUnlocked) return;
    try {
      const res = await fetch(`/api/rolls/${encodeURIComponent(reqId)}/edit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-dm-pin': dmPin,
        },
        body: JSON.stringify({ action, newTotal, newDie }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.rollRequests)) {
        onRequestsChanged?.(data.rollRequests);
        setEditingId(null);
      }
    } catch {
      // Ignorar
    }
  };

  return (
    <section className="w-full px-4 lg:px-8 pt-2.5 space-y-2.5">
      {/* Selector rápido de identidad si el jugador aún no fijó "Mi Personaje" y hay tiradas pendientes */}
      {!isDmUnlocked && pendingRequests.length > 0 && characters.length > 1 && (
        <div className="rounded-xl leather-panel px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="flex items-center gap-1.5 text-[#f3d99d] font-semibold">
            <UserCheck className="w-3.5 h-3.5 text-[#e0b861]" />
            <span>
              {myCharId
                ? 'Mostrando peticiones de tirada para tu personaje:'
                : 'Selecciona tu personaje para ver solo tus peticiones de tirada:'}
            </span>
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {characters.map((c) => {
              const active = myCharId === c.id;
              const hasPendingForChar = pendingRequests.some(
                (r) => r.characterId === c.id
              );
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onSelectMyCharId(active ? '' : c.id)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition-all ${
                    active ? 'brass-btn' : 'brass-btn-dark'
                  }`}
                >
                  <span>{c.name.replace(/_/g, ' ')}</span>
                  {hasPendingForChar && (
                    <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Barra de control del DM para solicitar tiradas manuales o gestionar historial */}
      {isDmUnlocked && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {!isCreatorOpen ? (
              <button
                type="button"
                onClick={() => setIsCreatorOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl brass-btn-dark text-xs font-bold"
              >
                <Plus className="w-3.5 h-3.5 text-[#e0b861]" />
                <span>Pedir Tirada a Jugador</span>
              </button>
            ) : null}
            {pendingRequests.length > 0 && (
              <span className="text-xs font-mono text-[#f0cb75]">
                🎲 {pendingRequests.length} tirada(s) esperando respuesta...
              </span>
            )}
          </div>
        </div>
      )}

      {/* Formulario del DM para lanzar una petición de tirada */}
      {isDmUnlocked && isCreatorOpen && (
        <form
          onSubmit={handleCreateRequest}
          className="rounded-xl leather-panel p-3.5 space-y-3"
        >
          <div className="flex items-center justify-between">
            <span className="font-display text-xs font-bold uppercase tracking-wider text-[#f0cb75] flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Solicitar Prueba o Salvación en Pantalla del Jugador</span>
            </span>
            <button
              type="button"
              onClick={() => setIsCreatorOpen(false)}
              className="p-1 rounded-lg text-[#c8a870] hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            <div>
              <label className="block text-[10px] font-mono uppercase text-[#c8a870] mb-1">
                Personaje
              </label>
              <select
                value={targetCharId}
                onChange={(e) => setTargetCharId(e.target.value)}
                className="w-full bg-[#120c08] border border-[#8c6223] rounded-lg px-2.5 py-1.5 text-xs text-[#f3e5c8]"
              >
                <option value="ALL">Todo el Grupo (Todos los PJs)</option>
                {characters.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-mono uppercase text-[#c8a870] mb-1">
                Habilidad / Salvación
              </label>
              <input
                type="text"
                list="dnd-skills-list"
                value={skillInput}
                onChange={(e) => setSkillInput(e.target.value)}
                placeholder="Ej. Percepción"
                className="w-full bg-[#120c08] border border-[#8c6223] rounded-lg px-2.5 py-1.5 text-xs text-[#f3e5c8]"
              />
              <datalist id="dnd-skills-list">
                {COMMON_SKILLS_AND_SAVES.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-[10px] font-mono uppercase text-[#c8a870] mb-1">
                CD (Opcional)
              </label>
              <input
                type="number"
                min={1}
                max={40}
                value={dcInput}
                onChange={(e) => setDcInput(e.target.value)}
                placeholder="Secreta"
                className="w-full bg-[#120c08] border border-[#8c6223] rounded-lg px-2.5 py-1.5 text-xs font-mono text-[#f3e5c8]"
              />
            </div>

            <div>
              <label className="block text-[10px] font-mono uppercase text-[#c8a870] mb-1">
                Modo
              </label>
              <select
                value={modeInput}
                onChange={(e) =>
                  setModeInput(e.target.value as RollAdvantageMode)
                }
                className="w-full bg-[#120c08] border border-[#8c6223] rounded-lg px-2.5 py-1.5 text-xs text-[#f3e5c8]"
              >
                <option value="normal">Normal (1d20)</option>
                <option value="advantage">Ventaja (2d20 ↑)</option>
                <option value="disadvantage">Desventaja (2d20 ↓)</option>
              </select>
            </div>

            <div className="flex items-end gap-2">
              <div className="flex-1">
                <label className="block text-[10px] font-mono uppercase text-[#c8a870] mb-1">
                  Motivo (Opcional)
                </label>
                <input
                  type="text"
                  value={reasonInput}
                  onChange={(e) => setReasonInput(e.target.value)}
                  placeholder="Ej. Escuchar tras la puerta"
                  className="w-full bg-[#120c08] border border-[#8c6223] rounded-lg px-2.5 py-1.5 text-xs text-[#f3e5c8]"
                />
              </div>
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg brass-btn text-xs font-extrabold shrink-0"
              >
                Enviar
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Tarjetas de Tiradas Pendientes */}
      {visiblePending.map((req) => (
        <PendingRollCard
          key={req.id}
          req={req}
          isDmUnlocked={isDmUnlocked}
          dmPin={dmPin}
          onRequestsChanged={onRequestsChanged}
        />
      ))}

      {/* Historial Reciente de Tiradas Resueltas (con opción de edición/anulación para el DM) */}
      {recentResolved.length > 0 && (
        <div className="space-y-1.5">
          {recentResolved.map((req) => {
            const res = req.resolution;
            if (!res) return null;
            const isEditing = editingId === req.id;

            return (
              <div
                key={req.id}
                className={`rounded-xl px-3.5 py-2.5 border flex flex-wrap items-center justify-between gap-2 text-xs ${
                  req.status === 'cancelled'
                    ? 'bg-rose-950/40 border-rose-500/40 text-rose-200'
                    : res.isCrit
                    ? 'bg-gradient-to-r from-[#3b290c] via-[#4a3210] to-[#2a1c08] border-[#f0cb75] text-[#fff1cf] shadow-[0_0_16px_rgba(240,203,117,0.3)]'
                    : res.isFumble
                    ? 'bg-rose-950/70 border-rose-500/60 text-rose-100'
                    : 'leather-panel text-[#f3e5c8]'
                }`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-display font-extrabold text-[#f0cb75]">
                    🎲 {req.characterName}
                  </span>
                  <span className="font-semibold">{req.skillOrAbility}:</span>
                  {req.status === 'cancelled' ? (
                    <span className="px-2 py-0.5 rounded bg-rose-900/80 text-rose-200 font-bold">
                      ANULADA POR EL DM
                    </span>
                  ) : (
                    <>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-mono uppercase border ${
                          res.method === 'digital'
                            ? 'bg-sky-950/80 text-sky-300 border-sky-500/40'
                            : 'bg-amber-950/80 text-amber-300 border-amber-500/40'
                        }`}
                      >
                        {res.method === 'digital' ? 'Digital HUD' : 'Manual (Dado físico)'}
                      </span>
                      <span
                        className={`font-mono font-bold px-1.5 py-0.5 rounded ${
                          res.isCrit
                            ? 'bg-[#e0b861] text-[#1d1208]'
                            : res.isFumble
                            ? 'bg-rose-600 text-white'
                            : 'bg-[#140d09] text-[#f0cb75]'
                        }`}
                      >
                        d20={res.chosenDie}
                        {res.die2 !== undefined ? ` (${res.die1}/${res.die2})` : ''}
                        {res.isCrit ? ' 🌟 CRÍTICO 20' : res.isFumble ? ' 💀 PIFIA 1' : ''}
                      </span>
                      <span className="font-mono">
                        {formatMod(res.modifier)}
                        {res.extraBonus !== 0 ? ` ${formatMod(res.extraBonus)}` : ''} ={' '}
                        <strong className="text-sm text-[#fff1cf]">{res.total}</strong>
                      </span>
                      {req.dc !== null && (
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-bold ${
                            res.success
                              ? 'bg-emerald-950/80 text-emerald-300 border border-emerald-500/40'
                              : 'bg-rose-950/80 text-rose-300 border border-rose-500/40'
                          }`}
                        >
                          {res.success ? (
                            <>
                              <CheckCircle2 className="w-3 h-3" />
                              <span>CD {req.dc} Éxito</span>
                            </>
                          ) : (
                            <>
                              <XCircle className="w-3 h-3" />
                              <span>CD {req.dc} Fallo</span>
                            </>
                          )}
                        </span>
                      )}
                      {res.editedByDm && (
                        <span className="text-[10px] font-mono text-amber-300">
                          (Editada por DM)
                        </span>
                      )}
                    </>
                  )}
                </div>

                {isDmUnlocked && (
                  <div className="flex items-center gap-1.5">
                    {isEditing ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={1}
                          max={20}
                          value={editDieInput}
                          onChange={(e) => setEditDieInput(e.target.value)}
                          placeholder="d20"
                          title="Valor natural del d20 (1-20)"
                          className="w-14 px-1.5 py-0.5 rounded bg-[#120c08] border border-[#8c6223] font-mono text-xs text-[#f3e5c8]"
                        />
                        <input
                          type="number"
                          value={editTotalInput}
                          onChange={(e) => setEditTotalInput(e.target.value)}
                          placeholder="Total"
                          title="Total corregido"
                          className="w-16 px-1.5 py-0.5 rounded bg-[#120c08] border border-[#e0b861] font-mono text-xs text-[#f0cb75]"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            handleDmEditOrAction(
                              req.id,
                              'edit',
                              parseInt(editTotalInput, 10),
                              parseInt(editDieInput, 10)
                            )
                          }
                          className="px-2 py-0.5 rounded brass-btn text-[11px] font-bold"
                        >
                          Guardar
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="px-1.5 py-0.5 rounded brass-btn-dark text-[11px]"
                        >
                          Cancelar
                        </button>
                      </div>
                    ) : (
                      <>
                        {req.status !== 'cancelled' && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(req.id);
                              setEditDieInput(String(res.chosenDie));
                              setEditTotalInput(String(res.total));
                            }}
                            title="Editar resultado de la tirada"
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded brass-btn-dark text-[11px]"
                          >
                            <Edit3 className="w-3 h-3 text-[#e0b861]" />
                            <span>Editar</span>
                          </button>
                        )}
                        {req.status !== 'cancelled' && (
                          <button
                            type="button"
                            onClick={() => handleDmEditOrAction(req.id, 'cancel')}
                            title="Anular tirada"
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-950/70 hover:bg-rose-900 text-rose-200 border border-rose-500/40 text-[11px]"
                          >
                            <Ban className="w-3 h-3" />
                            <span>Anular</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDmEditOrAction(req.id, 'delete')}
                          title="Quitar de la vista"
                          className="p-1 rounded brass-btn-dark"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
