// === ORDENAR O TOTAL APOSTADO — lógica pura (Sub-entrega 50) ===
// Menu "⇅ Ordenar" da aba Total Apostado. Não importa nada e não grava nada:
// recebe as linhas já com os números prontos e devolve a ordem.
//
// Linha esperada (quem monta é ui-total-apostado.js):
//   { name, total, group 'com'|'sem'|null, active bool,
//     missing número|null (quanto falta pro próximo nível; null = sem tabela
//     carregada), maxed bool (já no nível máximo),
//     saldo número|null, rollover número|null (null = não calculado) }
//
// Regra geral: ordenar NUNCA esconde ninguém. Quem não entra no critério
// (nível máximo no "upgrade", letra no "1 – 9", outro grupo no "Com Aposta"…)
// vai pro fim, em ordem alfabética. Só com o interruptor "Esconder quem não
// entra" ligado (hide) essas linhas somem da lista.

export const WAGER_SORT_OPTIONS = Object.freeze([
  { value: 'apostado-desc', label: 'Mais apostado' },
  { value: 'apostado-asc', label: 'Menos apostado' },
  { value: 'upgrade-asc', label: '− Para upgrade' },
  { value: 'upgrade-desc', label: '+ Para upgrade' },
  { value: 'saldo-desc', label: 'Maior Saldo' },
  { value: 'saldo-asc', label: 'Menor Saldo' },
  { value: 'rollover-desc', label: 'Maior Rollover' },
  { value: 'rollover-asc', label: 'Menor Rollover' },
  { value: 'az', label: 'A – Z' },
  { value: '1-9', label: '1 – 9' },
  { value: 'com', label: 'Com Aposta' },
  { value: 'sem', label: 'Sem Aposta' },
  { value: 'ativas', label: 'Ativas' },
  { value: 'inativas', label: 'Inativas' }
]);

const isNum = v => typeof v === 'number' && Number.isFinite(v);

function byName(a, b) {
  return String(a.name).localeCompare(String(b.name), 'pt-BR', { numeric: true, sensitivity: 'base' });
}

// Modo → { fits: entra no critério?, value?: número, dir?: 1 crescente / -1 decrescente }
const MODES = {
  'apostado-desc': { fits: r => r.total > 0, value: r => r.total, dir: -1 },
  'apostado-asc': { fits: r => r.total > 0, value: r => r.total, dir: 1 },
  'upgrade-asc': { fits: r => !r.maxed && isNum(r.missing), value: r => r.missing, dir: 1 },
  'upgrade-desc': { fits: r => !r.maxed && isNum(r.missing), value: r => r.missing, dir: -1 },
  'saldo-desc': { fits: r => isNum(r.saldo) && r.saldo > 0, value: r => r.saldo, dir: -1 },
  'saldo-asc': { fits: r => isNum(r.saldo) && r.saldo > 0, value: r => r.saldo, dir: 1 },
  'rollover-desc': { fits: r => isNum(r.rollover) && r.rollover > 0, value: r => r.rollover, dir: -1 },
  'rollover-asc': { fits: r => isNum(r.rollover) && r.rollover > 0, value: r => r.rollover, dir: 1 },
  az: { fits: r => /^\p{L}/u.test(String(r.name)) },
  '1-9': { fits: r => /^\d/.test(String(r.name)) },
  com: { fits: r => r.group === 'com' },
  sem: { fits: r => r.group === 'sem' },
  ativas: { fits: r => r.active === true },
  inativas: { fits: r => r.active !== true }
};

/** O que precisa estar pronto pra este modo: 'tables' | 'context' | null. */
export function wagerSortNeeds(mode) {
  if (mode === 'upgrade-asc' || mode === 'upgrade-desc') return 'tables';
  if (/^(saldo|rollover)-/.test(mode || '')) return 'context';
  return null;
}

/**
 * @param {Array} rows
 * @param {string|null} mode  value de WAGER_SORT_OPTIONS, ou null (Padrão: por nome)
 * @param {boolean} hide      esconder quem não entra no critério
 * @returns {{ rows: Array, hidden: number }}  lista NOVA (não muda a recebida)
 */
export function sortWagerRows(rows, mode, hide = false) {
  const list = [...(rows || [])];
  const m = Object.prototype.hasOwnProperty.call(MODES, mode || '') ? MODES[mode] : null;
  if (!m) return { rows: list.sort(byName), hidden: 0 };

  const fit = list.filter(r => m.fits(r));
  const rest = list.filter(r => !m.fits(r));
  fit.sort((a, b) => (m.value ? m.dir * (m.value(a) - m.value(b)) : 0) || byName(a, b));
  rest.sort(byName);
  return hide ? { rows: fit, hidden: rest.length } : { rows: [...fit, ...rest], hidden: 0 };
}
