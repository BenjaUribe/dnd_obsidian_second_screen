import React, { useState } from 'react';
import { BarChart3, CheckCircle2, Plus, Send, X, Lock, Vote } from 'lucide-react';

export interface PartyPollOption {
  id: string;
  label: string;
  votes: string[];
}

export interface PartyPoll {
  id: string;
  question: string;
  options: PartyPollOption[];
  createdAt: string;
  closed: boolean;
}

interface PartyPollWidgetProps {
  poll: PartyPoll | null;
  characterNames: string[];
  isDmUnlocked: boolean;
  onCreatePoll: (question: string, options: string[]) => Promise<void>;
  onVote: (voterName: string, optionId: string) => Promise<void>;
  onClosePoll: (clear?: boolean) => Promise<void>;
  onSendWinnerToDm?: (summaryText: string) => void;
}

const VOTER_STORAGE_KEY = 'dnd_hud_player_name';

export const PartyPollWidget: React.FC<PartyPollWidgetProps> = ({
  poll,
  characterNames,
  isDmUnlocked,
  onCreatePoll,
  onVote,
  onClosePoll,
  onSendWinnerToDm,
}) => {
  const [isCreating, setIsCreating] = useState(false);
  const [question, setQuestion] = useState('');
  const [optionsText, setOptionsText] = useState('');
  const [voterName, setVoterName] = useState<string>(() => {
    try {
      return localStorage.getItem(VOTER_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [submitting, setSubmitting] = useState(false);

  const effectiveVoter =
    voterName && characterNames.includes(voterName)
      ? voterName
      : characterNames[0] || 'Jugador';

  const handleVoterChange = (name: string) => {
    setVoterName(name);
    try {
      localStorage.setItem(VOTER_STORAGE_KEY, name);
    } catch {
      // Ignorar
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const opts = optionsText
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!question.trim() || opts.length < 2 || submitting) return;
    setSubmitting(true);
    try {
      await onCreatePoll(question.trim(), opts);
      setQuestion('');
      setOptionsText('');
      setIsCreating(false);
    } finally {
      setSubmitting(false);
    }
  };

  if (!poll && !isDmUnlocked) {
    return null;
  }

  const totalVotes = poll
    ? poll.options.reduce((acc, o) => acc + o.votes.length, 0)
    : 0;

  const sortedOptions = poll
    ? [...poll.options].sort((a, b) => b.votes.length - a.votes.length)
    : [];
  const winner = sortedOptions[0];

  return (
    <section className="w-full px-4 lg:px-8 pt-3">
      {!poll && isDmUnlocked && !isCreating && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setIsCreating(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl brass-btn-dark text-xs font-semibold"
          >
            <Vote className="w-3.5 h-3.5 text-[#e0b861]" />
            <span>Lanzar Votación de Grupo</span>
          </button>
        </div>
      )}

      {isCreating && isDmUnlocked && (
        <form
          onSubmit={handleCreateSubmit}
          className="rounded-xl leather-panel p-4 space-y-3"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Vote className="w-4 h-4 text-[#e0b861]" />
              <h3 className="font-display text-xs font-bold uppercase tracking-wider text-[#f3d99d]">
                Nueva Votación Rápida de Grupo
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setIsCreating(false)}
              className="p-1 rounded-lg brass-btn-dark"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-[11px] font-bold uppercase text-[#c8b08a] mb-1">
                Pregunta o Decisión
              </label>
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ej: ¿Qué ruta tomamos hacia el Bosque de los Susurros?"
                className="w-full rounded-xl bg-[#140d09] border border-[#8c6223]/60 px-3 py-2 text-[#f3e5c8] placeholder-[#8c7352] focus:outline-none focus:border-[#e0b861]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase text-[#c8b08a] mb-1">
                Opciones (una por línea, mín. 2)
              </label>
              <textarea
                rows={3}
                value={optionsText}
                onChange={(e) => setOptionsText(e.target.value)}
                placeholder={'Sendero principal\nAtajo por el río\nDescansar en la posada primero'}
                className="w-full rounded-xl bg-[#140d09] border border-[#8c6223]/60 px-3 py-2 text-[#f3e5c8] placeholder-[#8c7352] focus:outline-none focus:border-[#e0b861]"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsCreating(false)}
              className="px-3 py-1.5 rounded-xl brass-btn-dark text-xs"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={!question.trim() || submitting}
              className="px-4 py-1.5 rounded-xl brass-btn text-xs font-bold flex items-center gap-1.5 disabled:opacity-40"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Publicar Votación</span>
            </button>
          </div>
        </form>
      )}

      {poll && (
        <div className="rounded-xl parchment-panel overflow-hidden">
          <div className="px-4 py-2.5 crimson-banner border-x-0 border-t-0 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#f0cb75]" />
              <span className="font-display text-xs sm:text-sm font-bold text-[#fff1cf]">
                {poll.question}
              </span>
              {poll.closed ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-black/40 border border-[#c89b3c]/50 text-[#e8cfa0]">
                  <Lock className="w-2.5 h-2.5" />
                  Cerrada
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-[#1d6b45] text-[#f4f0e4] border border-[#43b574]/50 animate-pulse">
                  En vivo ({totalVotes} voto{totalVotes === 1 ? '' : 's'})
                </span>
              )}
            </div>

            <div className="flex items-center flex-wrap gap-2">
              {!poll.closed && (
                <select
                  value={effectiveVoter}
                  onChange={(e) => handleVoterChange(e.target.value)}
                  title="Votar como personaje"
                  className="rounded-lg bg-[#1b120d] border border-[#c89b3c]/60 px-2 py-1 text-xs font-semibold text-[#f3d99d] focus:outline-none"
                >
                  {characterNames.map((n) => (
                    <option key={n} value={n}>
                      Vota: {n}
                    </option>
                  ))}
                  <option value="Jugador">Vota: Jugador</option>
                </select>
              )}

              {isDmUnlocked && (
                <>
                  {!poll.closed ? (
                    <button
                      type="button"
                      onClick={() => onClosePoll(false)}
                      className="px-2.5 py-1 rounded-lg brass-btn-dark text-xs font-semibold"
                    >
                      Cerrar votación
                    </button>
                  ) : (
                    onSendWinnerToDm &&
                    winner && (
                      <button
                        type="button"
                        onClick={() =>
                          onSendWinnerToDm(
                            `📊 Resultado de votación "${poll.question}": ganó **${winner.label}** (${winner.votes.length} votos). Procede con esta decisión del grupo.`
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg brass-btn text-xs font-bold"
                      >
                        <Send className="w-3 h-3" />
                        <span>Enviar ganadora al DM</span>
                      </button>
                    )
                  )}
                  <button
                    type="button"
                    onClick={() => onClosePoll(true)}
                    title="Ocultar votación"
                    className="p-1 rounded-lg brass-btn-dark"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {poll.options.map((opt) => {
              const pct =
                totalVotes > 0 ? Math.round((opt.votes.length / totalVotes) * 100) : 0;
              const votedByMe = opt.votes.some(
                (v) => v.toLowerCase() === effectiveVoter.toLowerCase()
              );
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={poll.closed}
                  onClick={() => onVote(effectiveVoter, opt.id)}
                  className={`relative overflow-hidden text-left rounded-xl p-2.5 transition-all border ${
                    votedByMe
                      ? 'parchment-card ring-2 ring-[#7a1e1e] border-[#7a1e1e]'
                      : 'parchment-card hover:border-[#7a1e1e]/70'
                  } disabled:cursor-default`}
                >
                  <div
                    className="absolute inset-y-0 left-0 bg-[#b37422]/20 transition-all duration-300"
                    style={{ width: `${pct}%` }}
                  />
                  <div className="relative flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-[#2b1e14] flex items-center gap-1.5">
                      {votedByMe && (
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#7a1e1e] shrink-0" />
                      )}
                      <span>{opt.label}</span>
                    </span>
                    <span className="font-mono font-extrabold text-[#5c1916] shrink-0">
                      {opt.votes.length} ({pct}%)
                    </span>
                  </div>
                  {opt.votes.length > 0 && (
                    <div className="relative mt-1 text-[10px] font-medium text-[#5c412b] truncate">
                      {opt.votes.join(', ')}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
