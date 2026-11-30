import React, { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BookOpen, Sparkles, AlertTriangle, Search, X } from 'lucide-react';
import spellsCatalog from '../data/spells5e.json';
import { STANDARD_CONDITIONS_ES } from './ConditionBadge';

interface CatalogSpell {
  id: string;
  name: string;
  level: number;
  school: string;
  classes: string[];
  castingTime: string;
  range: string;
  components: string;
  duration: string;
  concentration: boolean;
  ritual: boolean;
  summary: string;
}

export interface ContextualRuleEntry {
  key: string;
  title: string;
  kind: 'spell' | 'condition' | 'rule';
  subtitle: string;
  meta?: string;
  description: string;
}

const EXTRA_CORE_RULES: Record<string, { title: string; subtitle: string; description: string }> = {
  ventaja: {
    title: 'Ventaja',
    subtitle: 'Regla Básica 5e',
    description:
      'Lanzas 2d20 y tomas el resultado más alto. Múltiples fuentes de ventaja no se acumulan (nunca tiras más de 2d20). Se anula si tienes cualquier fuente de desventaja.',
  },
  desventaja: {
    title: 'Desventaja',
    subtitle: 'Regla Básica 5e',
    description:
      'Lanzas 2d20 y tomas el resultado más bajo. Si tienes tanto ventaja como desventaja, ambas se cancelan mutuamente y tiras 1d20 normal.',
  },
  'inspiracion heroica': {
    title: 'Inspiración Heroica',
    subtitle: 'Mecánica de Rol 5e',
    description:
      'Puedes gastar tu Inspiración Heroica para obtener Ventaja en una tirada de ataque, prueba de característica o tirada de salvación, o para repetir un dado recién lanzado.',
  },
  'inspiración heroica': {
    title: 'Inspiración Heroica',
    subtitle: 'Mecánica de Rol 5e',
    description:
      'Puedes gastar tu Inspiración Heroica para obtener Ventaja en una tirada de ataque, prueba de característica o tirada de salvación, o para repetir un dado recién lanzado.',
  },
  'ataque de oportunidad': {
    title: 'Ataque de Oportunidad',
    subtitle: 'Reacción en Combate 5e',
    description:
      'Cuando una criatura hostil que puedes ver sale de tu alcance cuerpo a cuerpo sin usar la acción de Destrabarse (Disengage), puedes usar tu Reacción para hacer un ataque cuerpo a cuerpo contra ella.',
  },
  'cobertura media': {
    title: 'Cobertura Media (+2)',
    subtitle: 'Combate Táctico 5e',
    description:
      'Un objetivo con cobertura media (obstáculo que cubre al menos la mitad de su cuerpo) recibe un bonificador de +2 a su CA y a sus tiradas de salvaciones de Destreza.',
  },
  'cobertura tres cuartos': {
    title: 'Cobertura Tres Cuartos (+5)',
    subtitle: 'Combate Táctico 5e',
    description:
      'Un objetivo cubierto en al menos tres cuartas partes por un obstáculo recibe un bonificador de +5 a su CA y a sus tiradas de salvaciones de Destreza.',
  },
  'salvacion contra muerte': {
    title: 'Salvación contra Muerte',
    subtitle: 'Combate a 0 HP (CD 10)',
    description:
      'Al inicio de tu turno con 0 HP, tiras 1d20 sin modificadores (CD 10). Con 3 éxitos te estabilizas; con 3 fallos mueres. Un 1 natural cuenta como 2 fallos; un 20 natural te devuelve 1 HP.',
  },
  'salvación contra muerte': {
    title: 'Salvación contra Muerte',
    subtitle: 'Combate a 0 HP (CD 10)',
    description:
      'Al inicio de tu turno con 0 HP, tiras 1d20 sin modificadores (CD 10). Con 3 éxitos te estabilizas; con 3 fallos mueres. Un 1 natural cuenta como 2 fallos; un 20 natural te devuelve 1 HP.',
  },
};

function normalizeTerm(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function buildContextualRulesDictionary(
  conditionsMap: Record<string, string> = {}
): {
  byNormalizedKey: Record<string, ContextualRuleEntry>;
  allEntries: ContextualRuleEntry[];
  regex: RegExp | null;
} {
  const byNormalizedKey: Record<string, ContextualRuleEntry> = {};
  const allEntries: ContextualRuleEntry[] = [];

  const register = (rawKey: string, entry: ContextualRuleEntry) => {
    const k = normalizeTerm(rawKey);
    if (!k || k.length < 4) return;
    if (!byNormalizedKey[k]) {
      byNormalizedKey[k] = entry;
      // Evitar duplicados exactos por título en el buscador
      if (!allEntries.some((e) => e.title.toLowerCase() === entry.title.toLowerCase())) {
        allEntries.push(entry);
      }
    }
    // También registrar la variante con tildes original en minúsculas
    const lowerOrig = rawKey.toLowerCase().trim();
    if (lowerOrig && !byNormalizedKey[lowerOrig]) {
      byNormalizedKey[lowerOrig] = entry;
    }
  };

  // 1. Condiciones estándar y del archivo de reglas
  const mergedConditions: Record<string, string> = {
    ...STANDARD_CONDITIONS_ES,
    ...conditionsMap,
  };

  for (const [condKey, desc] of Object.entries(mergedConditions)) {
    const cleanTitle =
      condKey.charAt(0).toUpperCase() + condKey.slice(1);
    const entry: ContextualRuleEntry = {
      key: condKey,
      title: cleanTitle,
      kind: 'condition',
      subtitle: 'Estado / Condición D&D 5e',
      description: desc,
    };
    register(condKey, entry);
  }

  // 2. Reglas tácticas frecuentes
  for (const [ruleKey, info] of Object.entries(EXTRA_CORE_RULES)) {
    register(ruleKey, {
      key: ruleKey,
      title: info.title,
      kind: 'rule',
      subtitle: info.subtitle,
      description: info.description,
    });
  }

  // 3. Catálogo de Conjuros D&D 5e (spells5e.json)
  const spells = spellsCatalog as CatalogSpell[];
  for (const sp of spells) {
    const levelLabel = sp.level === 0 ? 'Truco (Nivel 0)' : `Conjuro de Nivel ${sp.level}`;
    const entry: ContextualRuleEntry = {
      key: sp.id,
      title: sp.name,
      kind: 'spell',
      subtitle: `${levelLabel} • ${sp.school}${sp.concentration ? ' • Concentración' : ''}${
        sp.ritual ? ' • Ritual' : ''
      }`,
      meta: `⏱️ ${sp.castingTime} | 📏 ${sp.range} | 🧩 ${sp.components} | ⏳ ${sp.duration}`,
      description: sp.summary,
    };
    register(sp.name, entry);
  }

  // Construir expresión regular ordenada de término más largo a más corto
  const keys = Object.keys(byNormalizedKey).sort((a, b) => b.length - a.length);
  if (keys.length === 0) {
    return { byNormalizedKey, allEntries, regex: null };
  }

  const escaped = keys.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const regex = new RegExp(`\\b(${escaped.join('|')})\\b`, 'gi');

  return { byNormalizedKey, allEntries, regex };
}

const InlineRuleTerm: React.FC<{
  label: string;
  entry: ContextualRuleEntry;
}> = ({ label, entry }) => {
  const [pos, setPos] = useState<{
    left: number;
    top: number;
    placeBelow: boolean;
  } | null>(null);
  const ref = useRef<HTMLSpanElement | null>(null);

  const updatePos = () => {
    if (!ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const width = 310;
    const rawCenter = rect.left + rect.width / 2;
    const clampedLeft = Math.max(
      14 + width / 2,
      Math.min(window.innerWidth - 14 - width / 2, rawCenter)
    );
    const placeBelow = rect.top < 190;
    setPos({
      left: clampedLeft,
      top: placeBelow ? rect.bottom + 8 : rect.top - 8,
      placeBelow,
    });
  };

  const colorCls =
    entry.kind === 'spell'
      ? 'text-amber-300 decoration-amber-400/80 hover:bg-amber-500/20'
      : entry.kind === 'condition'
      ? 'text-rose-300 decoration-rose-400/80 hover:bg-rose-500/20'
      : 'text-sky-300 decoration-sky-400/80 hover:bg-sky-500/20';

  return (
    <>
      <span
        ref={ref}
        onMouseEnter={updatePos}
        onMouseLeave={() => setPos(null)}
        onClick={(e) => {
          e.stopPropagation();
          setPos((prev) => (prev ? null : prev));
          if (!pos) updatePos();
        }}
        className={` cursor-help underline decoration-dotted underline-offset-4 font-semibold rounded px-0.5 transition-colors ${colorCls}`}
      >
        {label}
      </span>

      {pos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            style={{
              position: 'fixed',
              left: `${pos.left}px`,
              top: `${pos.top}px`,
              transform: pos.placeBelow
                ? 'translate(-50%, 0)'
                : 'translate(-50%, -100%)',
            }}
            className="pointer-events-none z-[130] w-[310px] p-3.5 rounded-xl leather-panel border-2 border-[#c89b3c] shadow-[0_14px_35px_rgba(0,0,0,0.85)] text-left space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2 border-b border-[#8c6223]/50 pb-1.5">
              <div className="flex items-center gap-1.5">
                {entry.kind === 'spell' ? (
                  <Sparkles className="w-3.5 h-3.5 text-[#f0cb75] shrink-0" />
                ) : entry.kind === 'condition' ? (
                  <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                ) : (
                  <BookOpen className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                )}
                <span className="font-display text-xs font-extrabold uppercase text-[#f3d58d]">
                  {entry.title}
                </span>
              </div>
              <span className="text-[10px] font-mono text-[#c8a870]">
                {entry.kind === 'spell'
                  ? 'Conjuro 5e'
                  : entry.kind === 'condition'
                  ? 'Condición'
                  : 'Regla 5e'}
              </span>
            </div>

            <div className="text-[10px] font-bold text-[#e0b861]">
              {entry.subtitle}
            </div>

            {entry.meta && (
              <div className="text-[10px] font-mono text-[#d4b886] bg-[#120c08]/90 px-2 py-1 rounded border border-[#8c6223]/40">
                {entry.meta}
              </div>
            )}

            <p className="text-[11px] text-[#f3e5c8] leading-relaxed">
              {entry.description}
            </p>
          </div>,
          document.body
        )}
    </>
  );
};

/**
 * Envuelve un fragmento de texto reemplazando conjuros, estados y reglas por tooltips interactivos
 */
export function highlightContextualRulesInText(
  text: string,
  dict: ReturnType<typeof buildContextualRulesDictionary>
): React.ReactNode {
  if (!text || !dict.regex) return text;

  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  dict.regex.lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = dict.regex.exec(text)) !== null) {
    const matchedStr = match[0];
    const start = match.index;
    if (start > lastIndex) {
      parts.push(text.slice(lastIndex, start));
    }

    const entry =
      dict.byNormalizedKey[matchedStr.toLowerCase()] ||
      dict.byNormalizedKey[normalizeTerm(matchedStr)];

    if (entry) {
      parts.push(
        <InlineRuleTerm
          key={`${start}-${matchedStr}`}
          label={matchedStr}
          entry={entry}
        />
      );
    } else {
      parts.push(matchedStr);
    }

    lastIndex = start + matchedStr.length;
  }

  if (lastIndex === 0) return text;
  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

/**
 * Procesa recursivamente hijos de ReactMarkdown (texto, strong, em) para resaltar reglas y conjuros
 */
export function enhanceReactChildrenWithRules(
  children: React.ReactNode,
  dict: ReturnType<typeof buildContextualRulesDictionary>
): React.ReactNode {
  return React.Children.map(children, (child) => {
    if (typeof child === 'string') {
      return highlightContextualRulesInText(child, dict);
    }
    if (
      React.isValidElement(child) &&
      child.props &&
      typeof child.props.children !== 'undefined' &&
      child.type !== 'code' &&
      child.type !== 'pre'
    ) {
      return React.cloneElement(child, {
        ...child.props,
        children: enhanceReactChildrenWithRules(child.props.children, dict),
      });
    }
    return child;
  });
}

/**
 * Buscador rápido contextual de conjuros y condiciones integrado en la cabecera del Chat DM
 */
export const QuickRuleLookupBar: React.FC<{
  conditionsMap?: Record<string, string>;
}> = ({ conditionsMap = {} }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const dict = useMemo(
    () => buildContextualRulesDictionary(conditionsMap),
    [conditionsMap]
  );

  const matches = useMemo(() => {
    const q = normalizeTerm(query);
    if (!q) return dict.allEntries.slice(0, 6);
    return dict.allEntries
      .filter(
        (e) =>
          normalizeTerm(e.title).includes(q) ||
          normalizeTerm(e.description).includes(q)
      )
      .slice(0, 8);
  }, [query, dict.allEntries]);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        title="Consulta rápida de conjuros y condiciones sin salir del chat"
        className={`px-2 py-1.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 transition-colors ${
          isOpen
            ? 'bg-amber-500/20 text-amber-300 border-amber-500/50'
            : 'bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-amber-300 border-slate-800'
        }`}
      >
        <Search className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">Regla/Conjuro</span>
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-1.5 w-80 sm:w-96 z-50 rounded-xl leather-panel border-2 border-[#c89b3c] p-3 shadow-2xl space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-display text-xs font-bold uppercase text-[#f0cb75] flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5" />
              <span>Glosario Contextual 5e</span>
            </span>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="p-0.5 rounded text-slate-400 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar conjuro o estado (ej. Derribado, Manos ardientes)..."
            className="w-full bg-[#120c08] border border-[#8c6223] rounded-lg px-2.5 py-1.5 text-xs text-[#f3e5c8] placeholder-[#8c6d46] focus:outline-none focus:border-[#f0cb75]"
          />

          <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1">
            {matches.map((entry) => (
              <div
                key={`${entry.kind}-${entry.title}`}
                className="rounded-lg bg-[#140d09]/95 border border-[#8c6223]/50 p-2.5 space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-xs font-extrabold text-[#f3d58d]">
                    {entry.title}
                  </span>
                  <span className="text-[10px] font-mono text-[#e0b861]">
                    {entry.subtitle}
                  </span>
                </div>
                {entry.meta && (
                  <div className="text-[10px] font-mono text-[#c8a870]">
                    {entry.meta}
                  </div>
                )}
                <p className="text-[11px] text-[#e8d4b0] leading-relaxed">
                  {entry.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
