import React, { useState } from 'react';
import { ArrowLeftRight, Coins, Package, Send, X } from 'lucide-react';
import { CharacterCurrencies, CharacterSheet } from '../types';

interface LootTradeModalProps {
  characters: CharacterSheet[];
  initialFromId?: string;
  onClose: () => void;
  onTradeComplete: () => void;
}

export const LootTradeModal: React.FC<LootTradeModalProps> = ({
  characters,
  initialFromId,
  onClose,
  onTradeComplete,
}) => {
  const [fromId, setFromId] = useState<string>(
    initialFromId || characters[0]?.id || ''
  );
  const [toId, setToId] = useState<string>(
    characters.find((c) => c.id !== (initialFromId || characters[0]?.id))?.id ||
      characters[1]?.id ||
      ''
  );
  const [selectedItem, setSelectedItem] = useState<string>('');
  const [coins, setCoins] = useState<CharacterCurrencies>({
    pc: 0,
    pp: 0,
    pe: 0,
    po: 0,
    ppt: 0,
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fromChar = characters.find((c) => c.id === fromId) || null;
  const toChar = characters.find((c) => c.id === toId) || null;

  const handleFromChange = (nextFromId: string) => {
    setFromId(nextFromId);
    setSelectedItem('');
    if (nextFromId === toId) {
      const other = characters.find((c) => c.id !== nextFromId);
      if (other) setToId(other.id);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fromChar || !toChar || fromChar.id === toChar.id || submitting) return;
    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch('/api/trade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fromCharacterId: fromChar.id,
          toCharacterId: toChar.id,
          itemText: selectedItem || undefined,
          coins,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || `Error HTTP ${res.status}`);
        return;
      }
      onTradeComplete();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo completar el intercambio.'
      );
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
        className="w-full max-w-lg rounded-2xl parchment-panel shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabecera */}
        <div className="px-5 py-3.5 crimson-banner border-x-0 border-t-0 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ArrowLeftRight className="w-4 h-4 text-[#f0cb75]" />
            <h3 className="font-display text-sm font-bold uppercase tracking-wider text-[#fff1cf]">
              Comercio y Transferencia entre PJs
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg brass-btn-dark"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          {characters.length < 2 ? (
            <p className="text-[#4a3525] text-center py-4">
              Se necesitan al menos 2 personajes en la campaña para comerciar.
            </p>
          ) : (
            <>
              {/* Selectores Origen -> Destino */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold uppercase text-[#5c412b] mb-1">
                    Entrega (Origen)
                  </label>
                  <select
                    value={fromId}
                    onChange={(e) => handleFromChange(e.target.value)}
                    className="w-full rounded-xl bg-[#f7ecd2] border border-[#b89154] px-3 py-2 font-semibold text-[#2b1e14] focus:outline-none focus:border-[#7a1e1e]"
                  >
                    {characters.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name.replace(/_/g, ' ')}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase text-[#5c412b] mb-1">
                    Recibe (Destino)
                  </label>
                  <select
                    value={toId}
                    onChange={(e) => setToId(e.target.value)}
                    className="w-full rounded-xl bg-[#f7ecd2] border border-[#b89154] px-3 py-2 font-semibold text-[#2b1e14] focus:outline-none focus:border-[#7a1e1e]"
                  >
                    {characters
                      .filter((c) => c.id !== fromId)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name.replace(/_/g, ' ')}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              {/* Objeto del inventario */}
              <div>
                <label className="flex items-center gap-1.5 text-[11px] font-bold uppercase text-[#5c412b] mb-1">
                  <Package className="w-3.5 h-3.5 text-[#9c6318]" />
                  <span>Objeto del Inventario (opcional)</span>
                </label>
                <select
                  value={selectedItem}
                  onChange={(e) => setSelectedItem(e.target.value)}
                  className="w-full rounded-xl bg-[#f7ecd2] border border-[#b89154] px-3 py-2 text-[#2b1e14] focus:outline-none focus:border-[#7a1e1e]"
                >
                  <option value="">— Ningún objeto —</option>
                  {(fromChar?.inventory || []).map((item, idx) => (
                    <option key={idx} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </div>

              {/* Monedas */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase text-[#5c412b]">
                    <Coins className="w-3.5 h-3.5 text-[#9c6318]" />
                    <span>Monedas a Transferir</span>
                  </span>
                  {fromChar && (
                    <span className="font-mono text-[11px] text-[#5c412b]">
                      Disponible: {fromChar.currencies.po} PO • {fromChar.currencies.pp} PP •{' '}
                      {fromChar.currencies.pc} PC
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-5 gap-2">
                  {(
                    [
                      ['po', 'PO'],
                      ['pp', 'PP'],
                      ['pe', 'PE'],
                      ['pc', 'PC'],
                      ['ppt', 'PPT'],
                    ] as const
                  ).map(([key, label]) => (
                    <div
                      key={key}
                      className="rounded-xl parchment-card p-2 text-center"
                    >
                      <div className="text-[10px] font-bold text-[#5c412b]">{label}</div>
                      <input
                        type="number"
                        min={0}
                        max={fromChar?.currencies[key] ?? 0}
                        value={coins[key]}
                        onChange={(e) =>
                          setCoins((prev) => ({
                            ...prev,
                            [key]: Math.max(0, parseInt(e.target.value || '0', 10) || 0),
                          }))
                        }
                        className="w-full mt-1 rounded bg-[#fff8e6] border border-[#b89154] px-1 py-1 text-center font-mono font-bold text-[#2b1e14] focus:outline-none focus:border-[#7a1e1e]"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {error && (
                <p className="text-xs font-semibold text-[#8b1e1e] bg-rose-200/60 border border-[#8b1e1e]/40 rounded-lg px-3 py-2">
                  {error}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#b89154]/50">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 rounded-xl brass-btn-dark text-xs font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-xl brass-btn text-xs font-extrabold flex items-center gap-1.5 disabled:opacity-40"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{submitting ? 'Transfiriendo...' : 'Confirmar Intercambio'}</span>
                </button>
              </div>
            </>
          )}
        </form>
      </div>
    </div>
  );
};
