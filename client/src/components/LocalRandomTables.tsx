import React, { useState } from 'react';
import {
  Sparkles,
  User,
  Beer,
  CloudRain,
  Trees,
  Gem,
  AlertTriangle,
  Dices,
  Send,
  Copy,
  Check,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';

interface LocalRandomTablesProps {
  isDmUnlocked: boolean;
  onSendPrompt?: (prompt: string, newSession?: boolean) => Promise<void> | void;
  onSuggestAction?: (playerName: string, text: string) => Promise<void> | void;
}

type GeneratorCategory =
  | 'npc'
  | 'rumor'
  | 'weather'
  | 'encounter'
  | 'loot'
  | 'complication';

type TravelRegion = 'bosque' | 'camino' | 'ruinas' | 'montana' | 'pantano';

interface GeneratedTableResult {
  id: string;
  categoryLabel: string;
  title: string;
  detail: string;
  promptForDm: string;
  timestamp: string;
}

function cryptoPick<T>(arr: readonly T[]): T {
  const array = new Uint32Array(1);
  window.crypto.getRandomValues(array);
  return arr[array[0] % arr.length];
}

function cryptoRange(min: number, max: number): number {
  const span = max - min + 1;
  const array = new Uint32Array(1);
  window.crypto.getRandomValues(array);
  return min + (array[0] % span);
}

const NPC_FIRST_NAMES = [
  'Alden',
  'Bram',
  'Caelia',
  'Doran',
  'Elira',
  'Fenn',
  'Garrick',
  'Hilda',
  'Ivor',
  'Jora',
  'Kael',
  'Lyra',
  'Marek',
  'Nessa',
  'Orin',
  'Petra',
  'Quint',
  'Rhea',
  'Soren',
  'Talia',
  'Ulric',
  'Vesper',
  'Wren',
  'Yorick',
];

const NPC_SURNAMES = [
  'Manto-Gris',
  'Hierroforjado',
  'Vientooscuro',
  'Río-Hondo',
  'Ceniza',
  'Espina',
  'Roblealto',
  'Piedraluna',
  'Cuervo',
  'Farolero',
  'Hojaseca',
  'Montés',
];

const NPC_RACES = [
  'Humano',
  'Enano de las Colinas',
  'Elfo del Bosque',
  'Mediano Piesligeros',
  'Semielfo',
  'Tiefling',
  'Dracónido',
  'Gnomo de las Rocas',
];

const NPC_ROLES = [
  'herborista ambulante',
  'mercenario retirado',
  'escriba del gremio',
  'cazador de reliquias',
  'carpintero de carretas',
  'acólito errante',
  'contrabandista de especias',
  'guardabosques veterano',
  'cartógrafo obsesionado',
  'herrero de frontera',
];

const NPC_TRAITS = [
  'habla en susurros constantes y mira hacia las sombras',
  'lleva un medallón de bronce abollado que frota al mentir',
  'tiene una cicatriz de quemadura arcana en el antebrazo derecho',
  'huele fuertemente a clavo, mirra y tabaco húmedo',
  'anota compulsivamente cada nombre que escucha en una libreta de cuero',
  'cojea levemente pero mantiene la mano siempre cerca de su daga',
  'ríe con nerviosismo antes de dar malas noticias',
  'usa lentes de cristal ahumado y evita la luz directa del fuego',
];

const NPC_MOTIVES = [
  'busca saldar una deuda de sangre con una banda local',
  'oculta un mapa parcial hacia una cripta hundida',
  'teme que un antiguo cómplice lo encuentre antes del amanecer',
  'necesita escolta discreta para transportar un cofre sellado',
  'sospecha que alguien en la posada trabaja para una secta',
  'quiere vender información confidencial al mejor postor',
];

const TAVERN_RUMORS = [
  {
    rumor:
      'En las noches sin luna, se ven linternas azules subiendo hacia el viejo torreón sellado del Bosque de los Susurros.',
    truth: 'Verdadero — Contrabandistas y cultistas usan señales de fuego fatuo.',
  },
  {
    rumor:
      'El recaudador de impuestos desapareció en el Camino Real; dicen que su carruaje sigue hundido en el barro con la caja fuerte intacta.',
    truth: 'Parcialmente cierto — La caja sigue allí, pero está custodiada por carroñeros.',
  },
  {
    rumor:
      'Un alquimista ofrece 100 PO por hongos luminiscentes que solo crecen dentro de la cueva inundada al norte.',
    truth: 'Verdadero — Pero omitió que una colonia de trasgos habita la entrada.',
  },
  {
    rumor:
      'Los lobos del valle están siendo dirigidos por un druida renegado que lleva una máscara de astas de ciervo.',
    truth: 'Verdadero — Protege un túmulo antiguo profanado recientemente.',
  },
  {
    rumor:
      'La bodega de la posada conecta con un túnel secreto de la época de la guerra antigua.',
    truth: 'Falso — Solo es una vieja cisterna derrumbada con ratas gigantes.',
  },
  {
    rumor:
      'Dos emisarios con túnicas grises han estado comprando todas las llaves de hierro antiguo en las aldeas vecinas.',
    truth: 'Verdadero — Buscan abrir las cámaras subterráneas del valle.',
  },
];

const WEATHER_EVENTS = [
  {
    name: 'Tormenta Cerrada y Barro Pesado',
    effect:
      'Visibilidad reducida a 60 pies; desventaja en Percepción basada en oído/vista a distancia y terreno difícil fuera de los caminos.',
  },
  {
    name: 'Niebla Espesa de Madrugada',
    effect:
      'Área muy oscurecida más allá de 30 pies. Ideal para emboscadas o acercamientos con Sigilo (+2 circunstancial).',
  },
  {
    name: 'Viento Helado del Norte',
    effect:
      'Los proyectiles a larga distancia sufren desventaja y las antorchas descubiertas tienen 50% de apagarse en combate.',
  },
  {
    name: 'Cielo Despejado y Aire Seco',
    effect:
      'Visibilidad óptima a gran distancia. Las huellas recientes en tierra blanda son fáciles de rastrear (CD -2 en Supervivencia).',
  },
  {
    name: 'Llovizna Fría con Truenos Lejanos',
    effect:
      'El olor a ozono oculta rastros de olor; los animales de monta están inquietos (CD 12 Trato con Animales ante ruidos súbitos).',
  },
];

const ENCOUNTERS_BY_REGION: Record<
  TravelRegion,
  { title: string; detail: string }[]
> = {
  bosque: [
    {
      title: 'Emboscada de Exploradores Trasgos',
      detail:
        '3 trasgos ocultos entre las ramas altas vigilan un árbol caído que bloquea el sendero (Percepción pasiva 14 para detectar la cuerda trampa).',
    },
    {
      title: 'Círculo de Piedras Cubierto de Musgo',
      detail:
        'Un altar silvano con ofrendas frescas; una inscripción en silvano promete bendición a quien deje plata y maldición al ladrón.',
    },
    {
      title: 'Cazador Herido en una Trampa de Osos',
      detail:
        'Un leñador local tiene la pierna atrapada (CD 12 Fuerza o Herramientas para abrirla) y advierte que dos huargos merodean cerca.',
    },
  ],
  camino: [
    {
      title: 'Carromato Volcado de Mercaderes',
      detail:
        'Ruedas rotas y huellas de lucha reciente que se internan hacia la maleza; queda un barril sellado con el emblema de una balanza.',
    },
    {
      title: 'Patrulla de Mercenarios a Caballo',
      detail:
        '4 jinetes armados interrogan a los viajeros buscando a fugitivos; pueden ser persuadidos, engañados o sobornados (10 PO).',
    },
    {
      title: 'Peregrino con Reliquia Sellada',
      detail:
        'Un monje anciano pide compartir el fuego unos minutos a cambio de bendecir las armas o compartir noticias de la comarca.',
    },
  ],
  ruinas: [
    {
      title: 'Puerta de Piedra con Acertijo Rúnico',
      detail:
        'Un bajorrelieve con tres cuencos vacíos (agua, sangre, fuego/luz). Forzarla requiere Atletismo CD 16 o Investigación CD 13.',
    },
    {
      title: 'Autómata / Armadura Animada Latente',
      detail:
        'Permanece inmóvil junto a un sarcófago hasta que alguien toca el cofre sin pronunciar la palabra grabada en el dintel.',
    },
    {
      title: 'Suelo Quebradizo sobre Foso Antiguo',
      detail:
        'Las baldosas ceden bajo más de 100 libras (Salvación de Destreza CD 13 o caer 15 pies recibiendo 2d6 de daño contundente).',
    },
  ],
  montana: [
    {
      title: 'Desprendimiento de Rocas en Desfiladero',
      detail:
        'Vibraciones en la ladera anuncian caída de piedras (Salvación de Destreza CD 13) provocada por kóbolds o cabras montesas.',
    },
    {
      title: 'Refugio de Mineros Abandonado',
      detail:
        'Una cabaña semiderruida con carbón seco, herramientas oxidadas y un diario con pistas sobre una veta de plata.',
    },
  ],
  pantano: [
    {
      title: 'Luces Fatuas sobre Ciénaga Profunda',
      detail:
        'Esferas brillantes intentan atraer al grupo fuera del sendero firme hacia arenas movedizas (Perspicacia o Naturaleza CD 13).',
    },
    {
      title: 'Barcaza Hundida con Cofre de Hierro',
      detail:
        'Sumergida a 4 pies de agua turbia; un enjambre de sanguijuelas o una serpiente constrictora anida entre las tablas.',
    },
  ],
};

const LOOT_ITEMS = [
  'Poción de Curación (2d4 + 2 HP) en vial de cristal tallado',
  'Pergamino de Conjuro (Nivel 1: Escudo o Proyectil mágico)',
  'Daga de acero templado con pomo de ámbar (valor 25 PO)',
  'Anillo de bronce con sello heráldico desconocido (15 PO)',
  'Bolsa de terciopelo con 3 piedras de ónice (10 PO c/u)',
  'Frasco de fuego de alquimista y 2 antorchas de llama continua',
  'Llave maestra desgastada (+2 en un intento con herramientas de ladrón)',
  'Mapa en pergamino encerado que señala un escondite detrás de una cascada',
];

const COMPLICATIONS = [
  '¡Refuerzos inesperados! Dos guardias o exploradores enemigos escuchan el ruido y llegan en 1d4 rondas.',
  'Un incendio o derrumbe parcial divide la escena en dos zonas separadas por terreno difícil.',
  'El objeto o pista buscada está dentro de un compartimento con trampa de aguja venenosa (CD 13 Investigación / Salv. CON CD 12).',
  'Un PNJ neutral entra en pánico y amenaza con delatar la posición del grupo si no lo calman (Persuasión/Intimidación CD 12).',
  'Un arma o foco mundano cae en una grieta o charco profundo a 15 pies de distancia.',
  'Se escucha un cuerno de alarma a lo lejos: el reloj de amenaza local avanza +1 segmento.',
];

export const LocalRandomTables: React.FC<LocalRandomTablesProps> = ({
  isDmUnlocked,
  onSendPrompt,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [region, setRegion] = useState<TravelRegion>('bosque');
  const [results, setResults] = useState<GeneratedTableResult[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const pushResult = (
    categoryLabel: string,
    title: string,
    detail: string,
    promptForDm: string
  ) => {
    const item: GeneratedTableResult = {
      id: `gen-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      categoryLabel,
      title,
      detail,
      promptForDm,
      timestamp: new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      }),
    };
    setResults((prev) => [item, ...prev].slice(0, 6));
  };

  const generateNpc = () => {
    const name = `${cryptoPick(NPC_FIRST_NAMES)} ${cryptoPick(NPC_SURNAMES)}`;
    const race = cryptoPick(NPC_RACES);
    const role = cryptoPick(NPC_ROLES);
    const trait = cryptoPick(NPC_TRAITS);
    const motive = cryptoPick(NPC_MOTIVES);

    const title = `${name} (${race}, ${role})`;
    const detail = `Rasgo: ${trait}. Secreto/Motivación: ${motive}.`;
    const promptForDm = `Introduce o utiliza este PNJ generado en la escena: **${title}** — ${detail}`;
    pushResult('PNJ Aleatorio', title, detail, promptForDm);
  };

  const generateRumor = () => {
    const item = cryptoPick(TAVERN_RUMORS);
    const title = `«${item.rumor}»`;
    const detail = `Trasfondo para el DM: ${item.truth}`;
    const promptForDm = `Un PNJ comenta este rumor en la escena: "${item.rumor}" (${item.truth}). Nárralo en contexto.`;
    pushResult('Rumor de Taberna', title, detail, promptForDm);
  };

  const generateWeather = () => {
    const item = cryptoPick(WEATHER_EVENTS);
    const promptForDm = `Cambia o describe el clima actual de la escena: **${item.name}** — ${item.effect}`;
    pushResult('Clima / Ambiente', item.name, item.effect, promptForDm);
  };

  const generateEncounter = () => {
    const pool = ENCOUNTERS_BY_REGION[region] || ENCOUNTERS_BY_REGION.bosque;
    const item = cryptoPick(pool);
    const promptForDm = `Desata o presenta este encuentro aleatorio en la región (${region}): **${item.title}** — ${item.detail}`;
    pushResult(`Encuentro (${region})`, item.title, item.detail, promptForDm);
  };

  const generateLoot = () => {
    const po = cryptoRange(8, 45);
    const pp = cryptoRange(10, 60);
    const pc = cryptoRange(15, 90);
    const item = cryptoPick(LOOT_ITEMS);
    const title = `${po} PO, ${pp} PP, ${pc} PC + ${item}`;
    const detail = 'Tirada local de tabla de tesoro individual / alijo.';
    const promptForDm = `El grupo encuentra este botín: **${title}**. Regístralo en la sección de Botín y Recompensas de la sesión activa y nárralo.`;
    pushResult('Tabla de Botín', title, detail, promptForDm);
  };

  const generateComplication = () => {
    const comp = cryptoPick(COMPLICATIONS);
    const promptForDm = `Introduce esta complicación táctica o giro en la escena actual: ${comp}`;
    pushResult('Complicación', 'Giro en la Escena', comp, promptForDm);
  };

  const handleCopy = async (res: GeneratedTableResult) => {
    try {
      await navigator.clipboard.writeText(`${res.title} — ${res.detail}`);
      setCopiedId(res.id);
      setTimeout(() => setCopiedId(null), 1800);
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
          <Dices className="w-4 h-4 text-[#e0b861]" />
          <h2 className="font-display text-sm uppercase tracking-wider font-bold text-[#f3d99d]">
            Tablas Aleatorias Locales
          </h2>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="px-1.5 py-0.5 rounded bg-[#183825] border border-[#2f7a4d] font-mono text-[10px] text-[#a6efc0]">
            0 Tokens IA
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
          {/* Selector de Región para Encuentros */}
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-[11px] font-mono text-[#c8a870]">
              Región de viaje:
            </span>
            <select
              value={region}
              onChange={(e) => setRegion(e.target.value as TravelRegion)}
              className="bg-[#120c08] border border-[#8c6223] rounded-lg px-2 py-1 text-xs font-bold text-[#f3d58d]"
            >
              <option value="bosque">🌲 Bosque</option>
              <option value="camino">🛤️ Camino / Ruta</option>
              <option value="ruinas">🏛️ Ruinas / Mazmorra</option>
              <option value="montana">⛰️ Montaña</option>
              <option value="pantano">🐊 Pantano</option>
            </select>
          </div>

          {/* Botones Generadores en 1 Clic */}
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={generateNpc}
              className="px-2.5 py-2 rounded-xl brass-btn-dark text-xs font-bold flex items-center gap-1.5"
            >
              <User className="w-3.5 h-3.5 text-[#e0b861] shrink-0" />
              <span className="truncate">PNJ Aleatorio</span>
            </button>

            <button
              type="button"
              onClick={generateRumor}
              className="px-2.5 py-2 rounded-xl brass-btn-dark text-xs font-bold flex items-center gap-1.5"
            >
              <Beer className="w-3.5 h-3.5 text-[#e0b861] shrink-0" />
              <span className="truncate">Rumor Taberna</span>
            </button>

            <button
              type="button"
              onClick={generateWeather}
              className="px-2.5 py-2 rounded-xl brass-btn-dark text-xs font-bold flex items-center gap-1.5"
            >
              <CloudRain className="w-3.5 h-3.5 text-[#e0b861] shrink-0" />
              <span className="truncate">Clima</span>
            </button>

            <button
              type="button"
              onClick={generateEncounter}
              className="px-2.5 py-2 rounded-xl brass-btn-dark text-xs font-bold flex items-center gap-1.5"
            >
              <Trees className="w-3.5 h-3.5 text-[#e0b861] shrink-0" />
              <span className="truncate">Encuentro</span>
            </button>

            <button
              type="button"
              onClick={generateLoot}
              className="px-2.5 py-2 rounded-xl brass-btn-dark text-xs font-bold flex items-center gap-1.5"
            >
              <Gem className="w-3.5 h-3.5 text-[#e0b861] shrink-0" />
              <span className="truncate">Tabla Botín</span>
            </button>

            <button
              type="button"
              onClick={generateComplication}
              className="px-2.5 py-2 rounded-xl brass-btn-dark text-xs font-bold flex items-center gap-1.5"
            >
              <AlertTriangle className="w-3.5 h-3.5 text-[#e0b861] shrink-0" />
              <span className="truncate">Complicación</span>
            </button>
          </div>

          {/* Resultados Generados */}
          {results.length > 0 && (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {results.map((res) => (
                <div
                  key={res.id}
                  className="rounded-xl parchment-panel p-3 space-y-1.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-1.5 py-0.5 rounded bg-[#7a1e1e] text-[#fff1cf] text-[10px] font-bold uppercase">
                      {res.categoryLabel}
                    </span>
                    <span className="text-[10px] font-mono text-[#5c412b]">
                      {res.timestamp}
                    </span>
                  </div>

                  <div className="font-display font-extrabold text-[#3d1611]">
                    {res.title}
                  </div>
                  <p className="text-[11px] text-[#4a3525] leading-relaxed">
                    {res.detail}
                  </p>

                  <div className="flex items-center justify-end gap-1.5 pt-1 border-t border-[#b89154]/50">
                    <button
                      type="button"
                      onClick={() => handleCopy(res)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg parchment-card text-[11px] font-bold text-[#3d1611]"
                    >
                      {copiedId === res.id ? (
                        <>
                          <Check className="w-3 h-3 text-[#1d6b45]" />
                          <span>Copiado</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copiar</span>
                        </>
                      )}
                    </button>

                    {isDmUnlocked && onSendPrompt && (
                      <button
                        type="button"
                        onClick={() => onSendPrompt(res.promptForDm, false)}
                        title="Entregar este resultado ya tirado a agy para que lo narre en la escena"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg brass-btn text-[11px] font-extrabold"
                      >
                        <Send className="w-3 h-3" />
                        <span>Narrar con agy</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
