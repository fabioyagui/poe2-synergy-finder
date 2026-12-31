// Favoritos da Currency Exchange em inglês. O leitor só usa pares com Divine Orb.
// Divine fica à esquerda nas cotações comuns e à direita na de Orb of Extraction.
const byName = new Intl.Collator('en', { sensitivity: 'base', ignorePunctuation: true });
const extractionLast = row => Number(row.name === 'Orb of Extraction');

export function exchangeChecklist(rows) {
  const ordered = [...rows].sort((a, b) => extractionLast(a) - extractionLast(b) || byName.compare(a.name, b.name));
  const pending = ordered.filter(row => !row.done);
  return { ordered, next: pending[0], remaining: pending.length };
}
