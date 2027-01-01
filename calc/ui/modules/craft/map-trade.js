// Apenas o objeto que linkOf(league, query) compacta localmente. Os preços
// dos itens prontos são pedidos em anúncios, sem confirmação de venda.
const tablets = {
  breach: 'Breach Tablet',
  delirium: 'Delirium Tablet',
  ritual: 'Ritual Tablet',
  abyss: 'Abyss Tablet',
};

// IDs do índice local ui/data/index/trade.json. O Trade escreve os textos
// de Breach e Ritual no singular mesmo quando a linha admite valor maior.
const suffixes = {
  breach: [[3762913035, 2], [2778285247, 50], [472809816, 50]], // raros, Hiveblood, Wombgifts
  delirium: [[3836551197, 25]], // tamanho da pilha de Simulacrum Splinters
  ritual: [[120737942, 2]], // novas rodadas de Favours
  abyss: [[243380454, 3]], // raros adicionais
};

// Sufixos da T15 que contribuem para ao menos uma das duas metas. Os
// filtros são de presença, pois o número do mod é o risco, não o bônus.
const stoneSuffixes = [
  // Pack Size: Evasive, Temporal Chains, Flask Charges, Max Resists, Shocked Ground.
  2570249991, 1629357380, 2549889921, 3376488707, 3477720557,
  // Monster Effectiveness: Enfeeble, Stun Threshold, Ignited Ground.
  2029171424, 4101943684, 133340941,
];

const minimum = (id, min) => ({ id, value: { min } });
const anyOf = filters => ({ type: 'count', value: { min: 1 }, filters });

/** Compra da base Normal (ou Magic com um sufixo útil), ou comparação da peça Rare pronta. */
export function mapTradeQuery(id, finished, opts = {}) {
  const stone = id === 't15';
  if (!stone && !Object.hasOwn(tablets, id)) throw new RangeError('Unknown map preset: ' + id);
  const magic = !finished && opts.magic === true;
  const type = { rarity: { option: finished ? 'rare' : magic ? 'magic' : 'normal' } };
  const all = [];
  // Um prefixo e um sufixo antes de usar a Regal Orb.
  if (magic) all.push(minimum('pseudo.pseudo_number_of_affix_mods', 2));
  const query = {
    status: { option: 'securable' },
    stats: [{ type: 'and', filters: all }],
    filters: {
      type_filters: { filters: type },
      misc_filters: { filters: { corrupted: { option: 'false' } } },
    },
  };
  if (stone) {
    type.category = { option: 'map.waystone' };
    const fields = { map_tier: { min: 15, max: 15 } };
    query.filters.map_filters = { filters: fields };
    if (finished) {
      fields.map_packsize = { min: 20 };
      fields.map_magic_monsters = { min: 20 }; // ID usado para Monster Effectiveness.
      all.push({ id: 'pseudo.pseudo_number_of_affix_mods', value: { min: 6, max: 6 } });
    } else if (magic) {
      query.stats.push(anyOf(stoneSuffixes.map(stat => ({ id: 'explicit.stat_' + stat }))));
    }
  } else {
    query.type = tablets[id];
    all.push(minimum('pseudo.pseudo_number_of_uses_remaining', 10));
    if (finished || magic) {
      const mods = suffixes[id].map(([stat, min]) => minimum('explicit.stat_' + stat, min));
      // A Magic só pode ter um sufixo. Na Breach Rare, os dois precisam
      // caber: raros é obrigatório e só uma das duas quantidades é exigida.
      if (id !== 'breach') all.push(...mods);
      else if (magic) query.stats.push(anyOf(mods));
      else {
        all.push(mods[0]);
        query.stats.push(anyOf(mods.slice(1)));
      }
    }
  }
  return query;
}
