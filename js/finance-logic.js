// === LÓGICA FINANCEIRA SEMANAL (View Financeiro — Etapa 7) ===
// Função pura (sem document.). Semana = segunda a domingo, fixa e igual
// pra todas as plataformas — independente do lastResetDate de cada uma
// (que só vale pro ciclo de nível/VIP, ver cycle-logic.js).
//
// === ETAPA 7 — O QUE MUDOU EM RELAÇÃO AO SISTEMA 1 ===
//
// 1) BÔNUS DEIXA DE SER "SÓ DE DOMINGO" (Bloco F, Item 16).
//    No Sistema 1, o Saldo só recebia bônus no fechamento de domingo
//    (financeWeeks[].bonus). Agora, o bônus VIP diário/semanal/mensal +
//    Obrigado + Misterioso — tudo que já é uma FÓRMULA que o sistema já
//    conhece — passa a somar no Saldo E no Rollover TODO DIA, ao vivo,
//    sem precisar de nenhum clique (ver computeAutoAccruedBonusForWeek,
//    bonus-ledger-logic.js). O usuário também pode lançar manualmente
//    ("Inserir bônus hoje") um bônus AVULSO — o sistema desconta o que a
//    fórmula já contava sozinha pra nunca somar 2x (ver
//    computeBonusDiffToday, bonus-ledger-logic.js), e grava só a
//    diferença num novo log permanente: `otherBonusLog`.
//
//    No domingo, o campo de Bônus continua existindo e continua manual —
//    é o valor REAL total da semana, pro relatório. Só que agora, no
//    momento do fechamento, ele SUBSTITUI o que a fórmula vinha somando
//    ao vivo (nunca soma os dois) — ver closeWeek().
//
// 2) ROLLOVER (Bloco P) — novo contador ao vivo, nunca armazenado por
//    semana (mesmo espírito do Saldo): mostra quanto ainda falta apostar
//    pra "quitar" o que entrou como depósito/bônus.
//      Rollover = Inicial(fase) + Depósito(fase, 1:1)
//               + Bônus 1 (fórmula, sempre 1:1)
//               + Bônus 2 (avulso via otherBonusLog, escala do botão R)
//               − Apostado(fase), piso R$ 0,00.
//
// 3) FASES SÓ PODEM COMEÇAR NA SEGUNDA-FEIRA (correção do Item 24 —
//    bug de fronteira de fase já observado em produção: R.B./Bônus
//    duplicando ou sumindo quando uma fase nova começava NO MEIO de uma
//    semana, porque uma semana fechada é uma unidade indivisível
//    (financeWeeks[]) mas era atribuída inteira a UMA fase só pela data
//    de weekEnd — se a fase mudasse no meio da semana, os dias de ANTES
//    da virada ficavam invisíveis por alguns dias e depois eram
//    contados inteiros na fase ERRADA no fechamento de domingo).
//    Travando toda fase nova pra começar exatamente numa segunda-feira
//    00:00 (mesmo instante em que toda semana também começa), NENHUMA
//    semana fechada nunca mais atravessa duas fases — o bug desaparece
//    por construção, sem precisar de nenhuma lógica especial de "semana
//    de fronteira" dentro de computeLiveBalance/computePhaseHistory.
//    startNewPhase() recusa qualquer data que não seja segunda-feira
//    (ver comentário na função) — a UI (ui-finance-panel.js) também
//    valida antes de chamar, mas a trava aqui é a de verdade.
//
// 4) SALDO INICIAL e ROLLOVER INICIAL são OBRIGATÓRIOS ao abrir fase nova
//    (nunca 0 "por omissão" vindo da UI — a validação de obrigatoriedade
//    em si é feita na UI, que não deixa confirmar sem os dois valores;
//    aqui os dois só têm um piso defensivo em 0 caso cheguem inválidos).
//
// 5) CICLO ENCERRADO (`cycleEnded`) NÃO bloqueia nada neste arquivo — nem
//    Saldo, nem Rollover, nem lançamento de bônus/depósito. Essa trava
//    vale só pra: progressão de nível no Calendário, contagem de "Dias
//    Depósito" e entrada no Histórico Mensal — nenhuma dessas 3 coisas
//    é calculada aqui. (Misterioso é exceção parcial: `cycleEnded` já
//    impede a PRÓPRIA fórmula de considerar datas de emissão, ver
//    bonus-ledger-logic.js — isso não é uma trava nova, é herdada do
//    comportamento que a aba VIP já tinha pro Misterioso.)
//
// FASES (Sistema 1, sem alteração de espírito): quando o histórico antigo
// é incompleto, "Iniciar nova fase" fecha a fase atual (resultado sempre
// visível em "Fases do Saldo") e pede Saldo Inicial + Rollover Inicial.
// Cada fase é recalculada AO VIVO a partir dos dados brutos + os dois
// campos Iniciais daquela fase — nunca um retrato congelado que possa
// estar errado (ver computePhaseHistory).
//
// BACKFILL ("Adicionar semana antiga", addHistoricalWeek): SEM NENHUMA
// MUDANÇA nesta etapa — continua inserindo só os 6 campos brutos de
// sempre, sem Rollover Inicial nem bonusRollover. Ele não abre fase
// nenhuma, só insere uma semana fechada dentro da fase já aberta.
//
// === (Sub-entrega G) ===
// a) AVULSO EFETIVO: todo lugar que somava otherBonusLog[].rawValue /
//    rolloverValue agora usa o avulso EFETIVO de bonus-ledger-logic.js
//    (sumEffectiveOtherBonus / getEffectiveOtherBonusEntries) — fim da
//    dupla contagem quando o VIP diário é liberado depois de um lançamento
//    de "Inserir bônus hoje". Lançamentos antigos continuam somando igual.
// b) DIFERENÇA DO FECHAMENTO: closeWeek grava `bonusAdjustment` = bônus
//    real − (fórmula + avulso efetivo). setClosedWeekRealBonus e
//    updateClosedWeek mantêm esse campo em dia quando o bônus muda (só em
//    semanas que já têm o campo, ou fechadas automaticamente — nessas ele
//    nasce 0). A semântica de edição NÃO mudou: Saldo/Rollover continuam
//    se comportando exatamente como antes; o campo é só informativo (usado
//    pelos Gráficos para contar a diferença como Avulso).
// c) CENTAVOS: somas e valores gravados passam a ser arredondados em
//    centavos (ex.: R.B. da semana com 11 casas decimais). Arredondar uma
//    soma de valores em centavos nunca muda o valor real — só remove o
//    resíduo de ponto flutuante.

// === (Sub-entrega 13) 💎 BÔNUS ALTO ===
// O bônus alto entra no ESPERADO do dia (bonus-ledger-logic.js), então o
// Saldo, o fechamento e os totais já o somam 1:1 sem nada novo aqui. Só o
// ROLLOVER precisa de cuidado, porque o bônus alto tem horário e escala
// próprios:
//   - simulateRollover: o lote do início do dia passa a ser esperado −
//     bônus alto; cada bônus alto entra como evento no horário dele, com o
//     rolloverValue (escala escolhida);
//   - closeWeek / computePhaseHistory: bonusRollover troca a parte 1:1 do
//     bônus alto pelo rolloverValue (+ rollover − valor).
// computeLiveBalanceRaw: Saldo SEM o piso em zero — usado só pela
// conferência de saldo pra avisar quando falta lançamento na fase.
//
// === (Sub-entrega 14) ESCALA DO ROLLOVER (R, inclusive "sem rollover") ===
// O Rollover da fórmula deixa de ser sempre 1:1: cada tipo de cada dia usa
// a escala do botão R (bonus-ledger-logic.js — getExpectedRolloverForDate /
// computeAutoAccruedRolloverForWeek). Saldo não muda (sempre 1:1).
// Fechamento de domingo e "Bônus real da semana passada": a diferença
// POSITIVA (real − contado) entra no Rollover × diffScale (R, padrão 1;
// 0 = sem rollover); diferença negativa sai 1:1, como sempre.
//
// === (Sub-entrega 15) VIP DIÁRIO "COM APOSTA" NO HORÁRIO DA COLETA ===
// simulateRollover: o lote do início do dia sai SEM o VIP diário das
// plataformas 'com'; ele entra como evento próprio no horário da coleta
// (1 s antes da aposta marcada SIM, ou 23:59:59.999) — bonus-ledger-logic.js
// getTimedVipDailyRollover. Assim as apostas feitas antes da coleta não o
// consomem. Somas (Saldo, fechamento, fases) não mudam: horário só importa
// no piso em zero da simulação.
//
// === (Sub-entrega 17) ⬇️ ABATIMENTO DE ROLLOVER ===
// platform.rolloverAdjustments = [{ id, date, value, source, createdAt }]:
// a plataforma deu baixa em rollover sem aposta. simulateRollover subtrai
// `value` no horário (piso em zero, como aposta). Saldo e bônus não mudam.
// O rollover só SOBE por bônus (escala do R) — abatimento é sempre > 0.
//
// === (Sub-entrega 37) ⬆️ AUMENTO DE ROLLOVER ===
// platform.rolloverIncreases = [{ id, date, value, source, checkId?, createdAt }]:
// a plataforma SUBIU o rollover sem mostrar o motivo (bônus com rollover
// multiplicado, ajuste dela…), confirmado na conferência. simulateRollover
// soma `value` no horário (como um depósito). Saldo e bônus não mudam.
// Lista PRÓPRIA (não dentro dos abatimentos): versão antiga do app nunca
// leria um aumento como abatimento.
//
// === (Sub-entrega 40) ⏱ HORÁRIO DOS BÔNUS NA SEMANA FECHADA ===
// Antes: ao fechar, todo o rollover de bônus da semana (bonusRollover)
// entrava de uma vez na SEGUNDA 00:00. Com o piso em zero, isso fazia as
// apostas da semana "comerem" bônus que chegaram DEPOIS delas — o Rollover
// caía na virada de domingo pra segunda sem nada ser lançado.
// Agora closeWeek grava financeWeeks[].bonusEvents = [{ t (ms), p, v }]: os
// MESMOS eventos de bônus que a semana aberta usava (fórmula do dia, VIP
// "com aposta" no horário da coleta, avulso e bônus alto no horário deles).
// simulateRollover usa esses eventos e o RESTO (bonusRollover − soma dos
// eventos = diferença do bônus real do domingo, confirmações e edições
// posteriores) entra no FIM da semana (domingo 23:59:59.999).
// Semanas fechadas ANTES desta sub-entrega (sem bonusEvents) continuam
// exatamente como eram (lote na segunda) — nada do passado é recalculado.
//
// === (Sub-entrega 41) 🙈 AJUSTE IGNORADO NAS ESTATÍSTICAS ===
// rolloverAdjustments[] / rolloverIncreases[] podem ter statsIgnored:true
// (🧹 Revisar ajustes, no Bônus da semana). O lançamento CONTINUA valendo
// em simulateRollover (o Rollover não muda); só as SOMAS de estatística
// (sumRolloverAdjustments, sumRolloverIncreases, rolloverIncreasesByDay —
// painéis, gráficos, calendário, grupos) pulam ele.
//
// === (Sub-entrega 16) ➗ DIVIDIR NO FECHAMENTO ===
// closeWeek / setClosedWeekRealBonus aceitam opts.diffParts = [{ value,
// scale }]: a diferença positiva entra no Rollover parte a parte, cada uma
// na sua escala (positiveDiffRollover). Saldo continua 1:1.

//
// (Sub-entrega 20) sumRolloverAdjustments: ⬇️ Abatimento (soma dos
// rolloverAdjustments por período); computeOverallTotalsPeriod devolve
// totals.abatimento na janela do modo (ao vivo / fechadas / total).
import {
  computeAutoAccruedBonusForWeek, getAccumulatedBonusThisWeek, getExpectedBonusForDate,
  sumEffectiveOtherBonus, getEffectiveOtherBonusEntries,
  getHighBonusEntries, highBonusRollover,
  getExpectedRolloverForDate, computeAutoAccruedRolloverForWeek, normalizeRolloverScale,
  getTimedVipDailyRollover
} from './bonus-ledger-logic.js';

// (Sub-entrega G) arredonda em centavos.
export function roundMoney(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}
const r2 = roundMoney;

// Função auxiliar para formatar a data como YYYY-MM-DD mantendo o fuso horário local
export function toLocalDateString(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// Igual toLocalDateString, mas incluindo hora:minuto — formato aceito
// pelo input type="datetime-local" ("AAAA-MM-DDTHH:mm"). Local (não
// toISOString), pelo mesmo motivo de sempre: evita pular de dia em fusos
// atrás de UTC como o Brasil.
export function toLocalDateTimeString(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${d}T${hh}:${mm}`;
}

// Segunda-feira 00:00:00 da semana que contém `date`.
export function getWeekStart(date = new Date()) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  const day = d.getDay(); // 0 = domingo, 1 = segunda ... 6 = sábado
  const diffToMonday = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diffToMonday);
  return d;
}

// Domingo 23:59:59.999 da mesma semana.
export function getWeekEnd(weekStart) {
  const d = new Date(weekStart);
  d.setDate(d.getDate() + 6);
  d.setHours(23, 59, 59, 999);
  return d;
}

// (Sub-entrega G) resultado arredondado em centavos.
function sumInRange(events, weekStart, weekEnd, key) {
  return r2((events || [])
    .filter(e => {
      const d = new Date(e.date);
      return d >= weekStart && d <= weekEnd;
    })
    .reduce((sum, e) => sum + (Number(e[key]) || 0), 0));
}

// (Sub-entrega G) arredonda todos os campos numéricos de um objeto de totais.
function roundTotals(totals) {
  Object.keys(totals).forEach(k => {
    if (typeof totals[k] === 'number') totals[k] = r2(totals[k]);
  });
  return totals;
}

// Totais AO VIVO da semana em aberto — recalculados toda vez que a tela é
// aberta, a partir de depositLog (histórico permanente, nunca zerado por
// Fim/Reinício) + withdrawals + betEntries. Sem mudança nesta etapa: R.B.
// e os brutos de aposta continuam exatamente como no Sistema 1 — a
// diferença de bônus mora só em computeLiveBalance/computePhaseHistory/
// closeWeek, nunca aqui.
export function computeCurrentWeekLive(platform, refDate = new Date()) {
  const weekStart = getWeekStart(refDate);
  const weekEnd = getWeekEnd(weekStart);

  const deposit = sumInRange(platform.depositLog, weekStart, weekEnd, 'value');
  const withdrawal = sumInRange(platform.withdrawals, weekStart, weekEnd, 'value');
  const wagered = sumInRange(platform.betEntries, weekStart, weekEnd, 'wagered');
  const betCount = sumInRange(platform.betEntries, weekStart, weekEnd, 'betCount');
  const resultBetting = sumInRange(platform.betEntries, weekStart, weekEnd, 'resultBetting');

  return {
    weekStart,
    weekEnd,
    deposit,
    withdrawal,
    difference: r2(withdrawal - deposit),
    wagered,
    betCount,
    resultBetting
  };
}

export function isCurrentWeekClosed(platform, refDate = new Date()) {
  const weekStartStr = toLocalDateString(getWeekStart(refDate));
  return (platform.financeWeeks || []).some(w => w.weekStart === weekStartStr);
}

// O bloco "Fechar semana" (Bônus + tudo mais já ao vivo) só aparece aos
// domingos: é o dia em que normalmente dá pra saber o valor total real
// do bônus da semana na plataforma.
export function canCloseCurrentWeek(refDate = new Date()) {
  return refDate.getDay() === 0;
}

// SUB-ENTREGA 3 — "fase vigente NUMA DATA". Fase vigente em refDate = a
// fronteira mais recente com date <= refDate. Com refDate = agora, é a
// fase atual de sempre (fases futuras já são recusadas por startNewPhase).
// Com refDate = domingo de uma semana ATRASADA, ignora uma fase aberta na
// segunda seguinte — é isso que permite fechar uma semana passada sem
// contaminar o resultado com a fase (e o Saldo Inicial) da semana nova.
function getPhaseAsOf(platform, refDate = new Date()) {
  let found = null;
  (platform.balancePhases || []).forEach(ph => {
    const d = new Date(ph.date);
    if (d <= refDate && (!found || d > new Date(found.date))) found = ph;
  });
  return found;
}

// Data-fronteira da fase vigente em refDate, ou null se nenhuma fase
// existia ainda (aí conta desde o início).
function getCurrentPhaseStartDate(platform, refDate = new Date()) {
  const phase = getPhaseAsOf(platform, refDate);
  return phase ? phase.date : null;
}

// Saldo Inicial da fase vigente em refDate — 0 se nenhuma.
function getCurrentPhaseInitialBalance(platform, refDate = new Date()) {
  const phase = getPhaseAsOf(platform, refDate);
  return phase ? (Number(phase.initialBalance) || 0) : 0;
}

// Rollover Inicial da fase vigente em refDate — 0 pra fases antigas
// (criadas antes desta funcionalidade existir) ou se nenhuma.
function getCurrentPhaseInitialRollover(platform, refDate = new Date()) {
  const phase = getPhaseAsOf(platform, refDate);
  return phase ? (Number(phase.initialRollover) || 0) : 0;
}

// Fecha a fase atual e começa uma nova. `date` PRECISA cair numa
// segunda-feira (ver nota no topo do arquivo, item 3) — qualquer outro
// dia é recusado aqui, na função pura, mesmo que a UI já valide antes de
// chamar (defesa em profundidade: nunca confiar só na validação de tela).
// `initialBalance`/`initialRollover` são obrigatórios do lado da UI; aqui
// só recebem um piso defensivo em 0 se vierem inválidos.
//
// Retorna { ok: false, reason: 'not-monday' } em caso de recusa, ou
// { ok: true, entry } em caso de sucesso — mesmo formato já usado por
// addHistoricalWeek(), pra manter o padrão de retorno do arquivo.
export function startNewPhase(platform, date = new Date(), initialBalance = 0, initialRollover = 0, refDate = new Date()) {
  const chosenDate = new Date(date);
  if (chosenDate.getDay() !== 1) {
    return { ok: false, reason: 'not-monday' };
  }

  // SUB-ENTREGA 2 (item 6): fases PASSADAS podem ser inseridas (migração
  // de planilha antiga), então NÃO exige mais "data > última fase". Recusa
  // só data FUTURA e data REPETIDA. A fase entra na ORDEM CRONOLÓGICA —
  // computePhaseHistory/getCurrentPhaseStartDate assumem fronteiras em
  // ordem crescente (a última do array é sempre a fase atual).
  const chosenKey = toLocalDateString(chosenDate);
  if (chosenKey > toLocalDateString(refDate)) {
    return { ok: false, reason: 'future' };
  }

  if (!platform.balancePhases) platform.balancePhases = [];
  // (47c) Fase ATIVA na mesma data continua recusada. Fase ARQUIVADA (removida)
  // na mesma data é SUBSTITUÍDA no mesmo lugar da lista: a nova passa a ser
  // aquela mesma fase (ex.: a Fase 2), e os valores antigos viram observação.
  const dupIdx = platform.balancePhases.findIndex(ph => toLocalDateString(new Date(ph.date)) === chosenKey);
  if (dupIdx !== -1 && platform.balancePhases[dupIdx].removed !== true) {
    return { ok: false, reason: 'duplicate' };
  }

  const safeInitialBalance = r2(Math.max(0, Number(initialBalance) || 0));
  const safeInitialRollover = r2(Math.max(0, Number(initialRollover) || 0));
  const entry = {
    date: chosenDate.toISOString(),
    createdAt: new Date().toISOString(),
    initialBalance: safeInitialBalance,
    initialRollover: safeInitialRollover
  };
  if (dupIdx !== -1) {
    const old = platform.balancePhases[dupIdx];
    entry.previous = [
      ...(Array.isArray(old.previous) ? old.previous : []),
      {
        initialBalance: r2(Number(old.initialBalance) || 0),
        initialRollover: r2(Number(old.initialRollover) || 0),
        removedAt: typeof old.removedAt === 'string' ? old.removedAt : '',
        replacedAt: entry.createdAt
      }
    ].slice(-5);
    platform.balancePhases[dupIdx] = entry; // mesma posição: a lista não encolhe nem a numeração anda
    return { ok: true, entry, replaced: true };
  }
  platform.balancePhases.push(entry);
  platform.balancePhases.sort((a, b) => new Date(a.date) - new Date(b.date));
  return { ok: true, entry };
}

// (47b) A TELA NÃO USA MAIS esta função: apagar a fronteira muda o Saldo e o
// Rollover ao vivo (as semanas passam a contar de novo e o Saldo Inicial some).
// "Remover" na tela virou ARQUIVAR — ver archivePhaseByNumber abaixo.
// Remove a fase de número `phaseNumber` (>= 2; a Fase 1 não tem fronteira
// pra remover). Fase N corresponde à fronteira balancePhases[N - 2] — a
// fase removida se junta de volta com a anterior e o Saldo/Rollover
// Inicial dela é descartado. NENHUM lançamento (depósito, saque, aposta,
// semana fechada) é apagado: só a fronteira. A fase seguinte mantém os
// próprios valores iniciais. Retorna a fronteira removida, ou null.
export function removePhaseByNumber(platform, phaseNumber) {
  const phases = platform.balancePhases || [];
  const idx = Number(phaseNumber) - 2;
  if (!Number.isInteger(idx) || idx < 0 || idx >= phases.length) return null;
  return phases.splice(idx, 1)[0];
}

// Remove a última fronteira de fase criada — a fase mais recente se
// junta de volta com a anterior. Sem mudança nesta etapa: o Rollover
// Inicial dessa fase removida some junto, mesmo espírito do Saldo
// Inicial.
export function removeLastPhase(platform) {
  if (!platform.balancePhases || platform.balancePhases.length === 0) return null;
  return platform.balancePhases.pop();
}

// (47b) ARQUIVAR (o "Remover" da tela). A fronteira e os valores iniciais
// continuam EXATAMENTE como estão — por isso o Saldo e o Rollover ao vivo
// nunca mudam. A fase só recebe a marca `removed` (+ `removedAt`) e a tela a
// mostra como removida, com a observação dos valores iniciais guardados.
// A lista NÃO encolhe (sem allowShrink) e a numeração das fases não anda.
// Retorna a fronteira marcada, ou null (Fase 1 / número inexistente).
export function archivePhaseByNumber(platform, phaseNumber, refDate = new Date()) {
  const phases = platform.balancePhases || [];
  const idx = Number(phaseNumber) - 2;
  if (!Number.isInteger(idx) || idx < 0 || idx >= phases.length) return null;
  const ph = phases[idx];
  if (ph.removed === true) return ph; // já arquivada — nada muda
  ph.removed = true;
  ph.removedAt = new Date(refDate).toISOString();
  return ph;
}

// (47b) Desfaz só a marca (o cálculo nunca mudou, então nada recalcula).
export function restorePhaseByNumber(platform, phaseNumber) {
  const phases = platform.balancePhases || [];
  const idx = Number(phaseNumber) - 2;
  if (!Number.isInteger(idx) || idx < 0 || idx >= phases.length) return null;
  const ph = phases[idx];
  delete ph.removed;
  delete ph.removedAt;
  return ph;
}

// SALDO (Balance) AO VIVO de uma plataforma — sempre da FASE ATUAL:
//   Saldo = Saldo Inicial (da fase atual, 0 se não houver)
//         + (Depósitos da fase atual) − (Saques da fase atual)
//         + (R.B. da fase atual)
//         + (Bônus 1 — fórmula, semanas fechadas via financeWeeks[].bonus
//            + semana aberta via computeAutoAccruedBonusForWeek, AO VIVO)
//         + (Bônus 2 — avulso EFETIVO via otherBonusLog, semana aberta,
//            1:1 no Saldo — a escala do botão R só afeta o Rollover)
//
// `ctx` (opcional): { obrigadoValuePerAppearance, misteriosoTemplate } —
// repassado pra bonus-ledger-logic.js pra o acúmulo automático também
// considerar Obrigado/Misterioso, além de VIP diário/semanal/mensal (que
// já funciona mesmo sem ctx, já que não depende de nenhum dado externo).
//
// PISO EM ZERO: saldo nunca é negativo na prática — trava em R$ 0,00.
export function computeLiveBalance(platform, refDate = new Date(), ctx = {}) {
  return r2(Math.max(0, computeLiveBalanceRaw(platform, refDate, ctx)));
}

// (Sub-entrega 13) Mesma conta, SEM o piso em zero. Negativo = falta
// lançamento na fase (ou o Saldo Inicial dela está errado) — a plataforma
// real nunca fica negativa.
export function computeLiveBalanceRaw(platform, refDate = new Date(), ctx = {}) {
  const phaseStart = getCurrentPhaseStartDate(platform, refDate);
  const phaseStartDate = phaseStart ? new Date(phaseStart) : null;
  // SUB-ENTREGA 3: teto = domingo 23:59:59.999 da semana de refDate. Nada
  // lançado DEPOIS dela entra no cálculo — nunca retroage. Com refDate =
  // agora não muda nada (não existe lançamento depois do domingo atual).
  const capEnd = getWeekEnd(getWeekStart(refDate));
  const isInCurrentPhase = (dateStr) => (!phaseStartDate || new Date(dateStr) > phaseStartDate) && new Date(dateStr) <= capEnd;
  const initialBalance = getCurrentPhaseInitialBalance(platform, refDate);

  const depositTotal = (platform.depositLog || [])
    .filter(d => isInCurrentPhase(d.date))
    .reduce((s, d) => s + (Number(d.value) || 0), 0);

  const withdrawalTotal = (platform.withdrawals || [])
    .filter(w => isInCurrentPhase(w.date))
    .reduce((s, w) => s + (Number(w.value) || 0), 0);

  const weeksInPhase = (platform.financeWeeks || []).filter(w => isInCurrentPhase(w.weekEnd));
  const bonusTotal = weeksInPhase.reduce((s, w) => s + (Number(w.bonus) || 0), 0);
  const closedResultBetting = weeksInPhase.reduce((s, w) => s + (Number(w.resultBetting) || 0), 0);

  const weekStart = getWeekStart(refDate);
  const weekEnd = getWeekEnd(weekStart);

  // GUARDA — mesma classe de bug do Item 24 (fronteira de fase), só que
  // por outro caminho: sem isso, no MESMO dia em que uma semana é
  // fechada, o cálculo "ao vivo" abaixo somaria de novo o que
  // `financeWeeks[].bonus`/`resultBetting` (fechada) já contam — a
  // semana só deixa de contribuir "ao vivo" quando já tem uma entrada
  // congelada pra ela em `financeWeeks` (isCurrentWeekClosed).
  const weekAlreadyClosed = isCurrentWeekClosed(platform, refDate);

  const currentWeekBets = (platform.betEntries || []).filter(b => isInCurrentPhase(b.date));
  const currentWeekResultBetting = weekAlreadyClosed ? 0 : sumInRange(currentWeekBets, weekStart, weekEnd, 'resultBetting');

  // Bônus 1 (fórmula) — ao vivo, só enquanto a semana ainda está aberta.
  // Como toda fase agora só começa numa segunda-feira (ver nota do topo,
  // item 3), a semana em aberto pertence INTEIRA à fase atual por
  // construção — não precisa de filtro isInCurrentPhase aqui.
  const autoAccruedThisWeek = weekAlreadyClosed ? 0 : computeAutoAccruedBonusForWeek(platform, refDate, ctx);

  // Bônus 2 (avulso EFETIVO, "Inserir bônus hoje") — ao vivo, só enquanto
  // a semana ainda está aberta, sempre 1:1 no Saldo (a escala do botão R
  // nunca afeta o Saldo).
  const currentWeekOtherBonusRaw = weekAlreadyClosed
    ? 0
    : sumEffectiveOtherBonus(platform, e => {
      const d = new Date(e.date);
      return isInCurrentPhase(e.date) && d >= weekStart && d <= weekEnd;
    }, ctx).raw;

  const balance = initialBalance + depositTotal - withdrawalTotal
    + closedResultBetting + currentWeekResultBetting
    + bonusTotal + autoAccruedThisWeek + currentWeekOtherBonusRaw;

  return r2(balance);
}

// ============================================================
// SUB-ENTREGA 4 — ROLLOVER SEQUENCIAL (piso em zero a CADA evento)
// ============================================================
// ANTES: Rollover = inicial + depósitos + bônus - apostado, com piso em zero
// só no FIM. Quem apostava mais que o Rollover disponível deixava um
// "excedente" que continuava subtraindo de depósitos futuros (ex: depósito
// 10, aposta 20, depósito 30 => mostrava 20 em vez de 30).
// AGORA: simulação em ordem cronológica, R = max(0, R + evento):
//   + depósito (depositLog, por horário)
//   + bônus (fórmula do dia / avulso com a escala R, por horário)
//   - aposta (por horário)
// Aposta que passa do que existe zera o Rollover e o excesso é PERDIDO
// (não abate depósito/bônus que chegarem depois).
//
// Semanas FECHADAS:
//  - bônus (bonusRollover congelado, já com a diferença do bônus real):
//    entra no INÍCIO da semana (apostas feitas na semana abatem o bônus
//    recebido nela — mesmo modelo do fechamento de domingo);
//  - apostas: se os registros brutos da semana batem com o total congelado
//    (semana normal, nunca editada nem backfill), entram cada uma no seu
//    horário; senão (semana editada ou backfill) entram em bloco no FIM da
//    semana, depois dos depósitos dela (piso aplicado no fim da semana).
// Semana ABERTA: tudo por horário; bônus de fórmula entra no início de
// cada dia; avulso EFETIVO (Sub-entrega G) no horário de cada lançamento.
// Com dados que nunca passam do Rollover disponível, o resultado é
// IDÊNTICO ao da fórmula antiga.
// (Sub-entrega 40) Eventos de BÔNUS da semana aberta de refDate (até o fim
// do dia de refDate), cada um no seu horário — p 0 (fórmula do dia, VIP
// "com aposta") ou p 1 (avulso efetivo, bônus alto). Usado ao vivo por
// simulateRollover e gravado no fechamento (financeWeeks[].bonusEvents).
export const BONUS_EVENTS_MAX = 400;
export function openWeekBonusEvents(platform, refDate = new Date(), ctx = {}, entryFilter = null) {
  const weekStart = getWeekStart(refDate);
  const weekEnd = getWeekEnd(weekStart);
  const inOpenWeek = entryFilter || ((e) => {
    if (!e || !e.date) return false;
    const d = new Date(e.date);
    return d >= weekStart && d <= weekEnd;
  });
  const out = [];
  // (Sub-entrega G) avulso EFETIVO, cada lançamento no seu horário.
  getEffectiveOtherBonusEntries(platform, inOpenWeek, ctx).forEach(item => {
    const v = Number(item.rollover) || 0;
    if (v) out.push({ t: new Date(item.entry.date).getTime(), p: 1, v });
  });
  const today = new Date(refDate);
  today.setHours(0, 0, 0, 0);
  const lastDay = today < weekEnd ? today : weekEnd;
  const cursor = new Date(weekStart);
  while (cursor <= lastDay) {
    // (13) lote do dia SEM o bônus alto — ele entra no horário dele.
    // (14) cada tipo da fórmula na escala do R (0 = sem rollover).
    const v = getExpectedRolloverForDate(platform, cursor, ctx, { splitTimed: true }) || 0;
    if (v > 0.0000001) out.push({ t: cursor.getTime(), p: 0, v });
    // (15) VIP diário "com aposta": no horário da coleta.
    const timed = getTimedVipDailyRollover(platform, cursor, ctx);
    if (timed) out.push({ t: timed.t, p: 0, v: timed.v });
    cursor.setDate(cursor.getDate() + 1);
  }
  const dayEnd = new Date(lastDay);
  dayEnd.setHours(23, 59, 59, 999);
  getHighBonusEntries(platform).forEach(e => {
    if (!inOpenWeek(e)) return;
    const d = new Date(e.date);
    if (d > dayEnd) return;
    const v = highBonusRollover(e);
    if (v) out.push({ t: d.getTime(), p: 1, v });
  });
  return out;
}

function simulateRollover(platform, { initialRollover = 0, windowStart = null, windowEnd = null, refDate = new Date(), includeOpenWeek = true, ctx = {}, cutoff = null } = {}) {
  const inWindow = (dateStr) => {
    const d = new Date(dateStr);
    return (!windowStart || d > windowStart) && (!windowEnd || d <= windowEnd);
  };

  // p = prioridade no MESMO instante: 0 bônus/início, 1 depósito, 2 aposta,
  // 3 abatimento (Sub-entrega 17).
  const events = [];

  (platform.depositLog || []).forEach(e => {
    if (!e || !inWindow(e.date)) return;
    const v = Number(e.value) || 0;
    if (v) events.push({ t: new Date(e.date).getTime(), p: 1, v });
  });

  // (Sub-entrega 17) Abatimentos de rollover (baixa da plataforma, sem
  // aposta): subtraem no horário deles, DEPOIS de qualquer aposta do mesmo
  // instante (p 3). Valem em semana aberta e fechada, como os depósitos.
  (platform.rolloverAdjustments || []).forEach(e => {
    if (!e || !e.date || !inWindow(e.date)) return;
    const v = Number(e.value) || 0;
    if (v > 0) events.push({ t: new Date(e.date).getTime(), p: 3, v: -v });
  });

  // (Sub-entrega 37) ⬆️ Aumentos de rollover: somam no horário deles, como
  // um depósito (p 1 — antes da aposta do mesmo instante).
  (platform.rolloverIncreases || []).forEach(e => {
    if (!e || !e.date || !inWindow(e.date)) return;
    const v = Number(e.value) || 0;
    if (v > 0) events.push({ t: new Date(e.date).getTime(), p: 1, v });
  });

  // apostas brutas agrupadas pela segunda-feira da semana delas
  const betsByWeek = new Map();
  (platform.betEntries || []).forEach(e => {
    if (!e || !e.date || isNaN(new Date(e.date).getTime())) return;
    const key = toLocalDateString(getWeekStart(new Date(e.date)));
    if (!betsByWeek.has(key)) betsByWeek.set(key, []);
    betsByWeek.get(key).push(e);
  });

  (platform.financeWeeks || []).filter(w => inWindow(w.weekEnd)).forEach(w => {
    const [y, m, d] = String(w.weekStart).split('-').map(Number);
    const start = new Date(y, m - 1, d, 0, 0, 0, 0);
    const end = getWeekEnd(start);

    const bonusLump = Number(w.bonusRollover) || 0;
    if (Array.isArray(w.bonusEvents)) {
      // (40) bônus no horário em que entraram; o resto (diferença do bônus
      // real, confirmações/edições depois) no fim da semana.
      let sum = 0;
      w.bonusEvents.forEach(ev => {
        const t = Number(ev && ev.t);
        const v = Number(ev && ev.v) || 0;
        if (!Number.isFinite(t) || !v) return;
        sum += v;
        events.push({ t, p: ev.p === 1 ? 1 : 0, v });
      });
      const rest = r2(bonusLump - sum);
      if (Math.abs(rest) >= 0.005) events.push({ t: end.getTime(), p: 0, v: rest });
    } else if (bonusLump) {
      // Semana fechada antes da Sub-entrega 40: lote na segunda (como sempre foi).
      events.push({ t: start.getTime(), p: 0, v: bonusLump });
    }

    const frozen = Number(w.wagered) || 0;
    const raw = betsByWeek.get(w.weekStart) || [];
    const rawSum = raw.reduce((sum, e) => sum + (Number(e.wagered) || 0), 0);
    const consistent = !w.backfilled && Math.abs(rawSum - frozen) < 0.005;

    if (consistent) {
      raw.forEach(e => {
        const v = Number(e.wagered) || 0;
        if (v) events.push({ t: new Date(e.date).getTime(), p: 2, v: -v });
      });
    } else if (frozen) {
      events.push({ t: end.getTime(), p: 2, v: -frozen });
    }
  });

  if (includeOpenWeek && !isCurrentWeekClosed(platform, refDate)) {
    const weekStart = getWeekStart(refDate);
    const weekEnd = getWeekEnd(weekStart);
    const inOpenWeek = (e) => {
      if (!e || !inWindow(e.date)) return false;
      const d = new Date(e.date);
      return d >= weekStart && d <= weekEnd;
    };

    (platform.betEntries || []).filter(inOpenWeek).forEach(e => {
      const v = Number(e.wagered) || 0;
      if (v) events.push({ t: new Date(e.date).getTime(), p: 2, v: -v });
    });
    // Bônus da semana aberta, cada um no seu horário (40: mesma função que
    // o fechamento usa pra gravar bonusEvents).
    openWeekBonusEvents(platform, refDate, ctx, inOpenWeek).forEach(e => events.push(e));
  }

  events.sort((a, b) => (a.t - b.t) || (a.p - b.p));
  // (17) cutoff: só o que já aconteceu até esse instante (ex.: o VIP diário
  // "com aposta" que entra às 23:59 ainda não conta "agora").
  const timeline = Number.isFinite(cutoff) ? events.filter(e => e.t <= cutoff) : events;
  let rollover = Math.max(0, Number(initialRollover) || 0);
  timeline.forEach(e => { rollover = Math.max(0, rollover + e.v); });
  return r2(rollover);
}

// ROLLOVER (novo, Bloco P) AO VIVO — nunca armazenado por semana, sempre
// recalculado a partir dos dados brutos + Rollover Inicial da fase atual:
//   Rollover = Rollover Inicial (da fase atual)
//            + Depósitos da fase atual (1:1)
//            + Bônus 1 (fórmula, 1:1 — semanas fechadas via
//              financeWeeks[].bonusRollover + semana aberta AO VIVO)
//            + Bônus 2 (avulso EFETIVO, semana aberta, JÁ escalado —
//              rolloverValue de otherBonusLog, semanas fechadas via
//              financeWeeks[].bonusRollover)
//            − Apostado da fase atual (fechadas + semana aberta)
// PISO EM ZERO, mesmo espírito do Saldo.
function computeRolloverRaw(platform, refDate = new Date(), ctx = {}) {
  const phaseStart = getCurrentPhaseStartDate(platform, refDate);
  // SUB-ENTREGA 3: teto = domingo 23:59:59.999 da semana de refDate. Nada
  // lançado DEPOIS dela entra no cálculo — nunca retroage.
  return simulateRollover(platform, {
    initialRollover: getCurrentPhaseInitialRollover(platform, refDate),
    windowStart: phaseStart ? new Date(phaseStart) : null,
    windowEnd: getWeekEnd(getWeekStart(refDate)),
    refDate,
    includeOpenWeek: true,
    ctx
  });
}

// Rollover ao vivo com PISO em zero — assinatura e resultado idênticos aos
// de sempre. A versão sem piso (computeRolloverRaw) só existe pro
// fechamento de semana somar a diferença do bônus antes de aplicar o piso.
export function computeRolloverLive(platform, refDate = new Date(), ctx = {}) {
  return Math.max(0, computeRolloverRaw(platform, refDate, ctx));
}

// (Sub-entrega 17) Rollover NO INSTANTE `at` — só eventos até ele. É o que
// a plataforma mostra agora (sem o VIP diário "com aposta" que ainda vai
// entrar no fim do dia). Usado pra comparar com o rollover real.
export function computeRolloverAt(platform, at = new Date(), ctx = {}) {
  const phaseStart = getCurrentPhaseStartDate(platform, at);
  return Math.max(0, simulateRollover(platform, {
    initialRollover: getCurrentPhaseInitialRollover(platform, at),
    windowStart: phaseStart ? new Date(phaseStart) : null,
    windowEnd: getWeekEnd(getWeekStart(at)),
    refDate: at,
    includeOpenWeek: true,
    ctx,
    cutoff: new Date(at).getTime()
  }));
}

// Monta a lista de TODAS as fases de uma plataforma (inclusive a atual),
// da mais antiga pra mais nova, recalculando cada uma AO VIVO a partir
// dos dados brutos + Saldo Inicial/Rollover Inicial daquela fase — nunca
// um valor congelado. Se a plataforma nunca teve nenhuma fase criada,
// retorna uma única "Fase 1" cobrindo a vida inteira dela, com os dois
// Iniciais em R$ 0,00 (comportamento padrão de antes dessa
// funcionalidade existir).
export function computePhaseHistory(platform, refDate = new Date(), ctx = {}) {
  const phases = platform.balancePhases || [];
  const boundaries = [null, ...phases.map(ph => ph.date)];
  const weekStart = getWeekStart(refDate);
  const weekEnd = getWeekEnd(weekStart);
  const results = [];

  for (let i = 0; i < boundaries.length; i++) {
    const start = boundaries[i];
    const end = boundaries[i + 1] || null;
    const isCurrent = end === null;
    const startDate = start ? new Date(start) : null;
    const endDate = end ? new Date(end) : null;

    // Saldo Inicial/Rollover Inicial desta fase: gravados na fronteira
    // que ABRIU ela, ou seja, phases[i - 1]. A "Fase 1" (i === 0) nunca
    // tem fronteira anterior, então começa sempre em R$ 0,00 nos dois.
    const initialBalance = i === 0 ? 0 : (Number(phases[i - 1].initialBalance) || 0);
    const initialRollover = i === 0 ? 0 : (Number(phases[i - 1].initialRollover) || 0);

    const inRange = (dateStr) => {
      const d = new Date(dateStr);
      if (startDate && !(d > startDate)) return false;
      if (endDate && !(d <= endDate)) return false;
      return true;
    };

    const deposit = (platform.depositLog || []).filter(d => inRange(d.date)).reduce((s, d) => s + (Number(d.value) || 0), 0);
    const withdrawal = (platform.withdrawals || []).filter(w => inRange(w.date)).reduce((s, w) => s + (Number(w.value) || 0), 0);

    const weeksInPhase = (platform.financeWeeks || []).filter(w => inRange(w.weekEnd));
    let bonus = weeksInPhase.reduce((s, w) => s + (Number(w.bonus) || 0), 0);
    let bonusRollover = weeksInPhase.reduce((s, w) => s + (Number(w.bonusRollover) || 0), 0);
    let resultBetting = weeksInPhase.reduce((s, w) => s + (Number(w.resultBetting) || 0), 0);
    let wagered = weeksInPhase.reduce((s, w) => s + (Number(w.wagered) || 0), 0);
    let betCount = weeksInPhase.reduce((s, w) => s + (Number(w.betCount) || 0), 0);

    // Só a fase ATUAL pode ter uma semana ainda aberta dentro dela — fases
    // passadas, por definição, já ficaram inteiramente pra trás. Como
    // toda fase só começa numa segunda-feira, a semana em aberto nunca
    // fica "cortada" entre duas fases (Item 24 resolvido por construção).
    // GUARDA extra (mesma de computeLiveBalance): se a semana atual JÁ
    // fechou hoje mesmo, ela já está dentro de `weeksInPhase` acima —
    // sem este `if`, seria somada 2x.
    if (isCurrent && !isCurrentWeekClosed(platform, refDate)) {
      const currentWeekBets = (platform.betEntries || []).filter(b => inRange(b.date));
      resultBetting += sumInRange(currentWeekBets, weekStart, weekEnd, 'resultBetting');
      wagered += sumInRange(currentWeekBets, weekStart, weekEnd, 'wagered');
      betCount += sumInRange(currentWeekBets, weekStart, weekEnd, 'betCount');

      // (Sub-entrega G) avulso EFETIVO da semana aberta.
      const otherEff = sumEffectiveOtherBonus(platform, e => {
        const d = new Date(e.date);
        return inRange(e.date) && d >= weekStart && d <= weekEnd;
      }, ctx);
      bonus += otherEff.raw;
      bonusRollover += otherEff.rollover;

      // Bônus 1 (fórmula), ao vivo — mesma fonte usada em
      // computeLiveBalance/computeRolloverLive, 1:1 nos dois.
      const autoAccruedThisWeek = computeAutoAccruedBonusForWeek(platform, refDate, ctx);
      bonus += autoAccruedThisWeek;
      // (13/14) Rollover da fórmula (escala do R) + bônus alto (escala dele).
      bonusRollover += computeAutoAccruedRolloverForWeek(platform, refDate, ctx);
    }

    results.push({
      phaseNumber: i + 1,
      startDate: start,
      endDate: end,
      isCurrent,
      initialBalance: r2(initialBalance),
      initialRollover: r2(initialRollover),
      // (47b) fase arquivada: continua valendo no cálculo, só aparece como removida.
      removed: i > 0 && phases[i - 1].removed === true,
      removedAt: i > 0 && phases[i - 1].removed === true ? String(phases[i - 1].removedAt || '') : '',
      // (47c) valores antigos de fase removida que esta substituiu (observação).
      previous: i > 0 && Array.isArray(phases[i - 1].previous) ? phases[i - 1].previous : [],
      deposit: r2(deposit),
      withdrawal: r2(withdrawal),
      difference: r2(withdrawal - deposit),
      wagered: r2(wagered),
      betCount: r2(betCount),
      bonus: r2(bonus),
      bonusRollover: r2(bonusRollover),
      resultBetting: r2(resultBetting),
      rbPlusBonus: r2(resultBetting + bonus),
      balance: r2(Math.max(0, initialBalance + deposit - withdrawal + resultBetting + bonus)),
      rollover: simulateRollover(platform, {
        initialRollover,
        windowStart: startDate,
        windowEnd: endDate || getWeekEnd(getWeekStart(refDate)),
        refDate,
        includeOpenWeek: isCurrent,
        ctx
      })
    });
  }

  return results;
}

// CONGELA a semana atual: pega os valores ao vivo (deposit, withdrawal,
// wagered, betCount, resultBetting), soma o Bônus REAL informado na hora
// do fechamento (valor total da semana, pro relatório), e grava fixo em
// platform.financeWeeks.
//
// === POR QUE NÃO É SÓ "computeLiveBalance() + bonusNum" (como no
//     Sistema 1) ===
// No Sistema 1, o Saldo nunca somava nada de bônus antes do fechamento —
// por isso bastava somar o bônus digitado em cima do Saldo ao vivo na
// hora de fechar. Agora, `computeLiveBalance()` JÁ vem somando o bônus
// da semana em aberto (fórmula + avulso) o tempo todo — se eu simplesmente
// somasse `bonusNum` por cima do Saldo ao vivo aqui, a semana seria
// contada DUAS vezes (uma pela fórmula/log ao vivo, outra pelo número
// final de domingo). A correção: pega o Saldo ao vivo de AGORA, TIRA o
// que essa semana especificamente já vinha contribuindo (autoAccrued +
// otherBonusRaw), e só DEPOIS soma o valor real digitado — uma
// substituição, não uma soma.
// (Sub-entrega 16) Rollover da diferença do bônus real: negativa sai 1:1;
// positiva × escala do R, ou ➗ dividida em partes [{ value, scale }] — a
// soma das partes é ajustada à diferença (proporção), nunca passa dela.
function positiveDiffRollover(diff, scale, parts) {
  if (!(diff > 0)) return diff;
  if (Array.isArray(parts) && parts.length) {
    const sum = parts.reduce((acc, pt) => acc + (Number(pt && pt.value) || 0), 0);
    if (sum > 0) {
      const k = diff / sum;
      return r2(parts.reduce((acc, pt) => acc + (Number(pt.value) || 0) * k * normalizeRolloverScale(pt.scale), 0));
    }
  }
  return r2(diff * scale);
}

export function closeWeek(platform, bonus, refDate = new Date(), ctx = {}, opts = {}) {
  const live = computeCurrentWeekLive(platform, refDate);
  const bonusNum = r2(Number(bonus) || 0);

  // Retrato do Rollover no exato momento do fechamento — precisa ser
  // calculado ANTES de empurrar `entry` pra financeWeeks (senão
  // computeRolloverLive já veria a semana como fechada e excluiria a
  // própria contribuição dela, dando um retrato incompleto). Diferente
  // do Bônus, o Rollover não tem "valor real de domingo" que o
  // substitua — o que já foi somado ao vivo (fórmula + avulso, cada um
  // com sua escala) já É o valor final; este campo é só um RETRATO pra
  // exibição no card do histórico, mesmo espírito do `balance` abaixo.

  // O que a fórmula (Bônus 1) já vinha somando sozinha pro Saldo/Rollover
  // ao vivo durante esta semana.
  const autoAccruedThisWeek = computeAutoAccruedBonusForWeek(platform, refDate, ctx);

  // O que foi lançado manualmente via "Inserir bônus hoje" (Bônus 2)
  // durante esta semana — avulso EFETIVO (Sub-entrega G): raw pro Saldo,
  // rollover pro Rollover.
  const otherEff = sumEffectiveOtherBonus(platform, e => {
    const d = new Date(e.date);
    return d >= live.weekStart && d <= live.weekEnd;
  }, ctx);
  const otherBonusRawThisWeek = otherEff.raw;
  const otherBonusRolloverThisWeek = otherEff.rollover;

  // Saldo ao vivo de AGORA (já inclui a contribuição desta semana) menos
  // essa mesma contribuição, mais o valor REAL digitado agora.
  const liveBalanceNow = computeLiveBalance(platform, refDate, ctx);
  const balanceAtClose = r2(Math.max(0, liveBalanceNow - autoAccruedThisWeek - otherBonusRawThisWeek + bonusNum));

  // bonusRollover: Bônus 1 (fórmula, sempre 1:1) + Bônus 2 (avulso, já
  // escalado pelo botão R de cada lançamento) — CONGELADO aqui pra
  // sempre, porque depois do fechamento não há mais como reconstituir
  // qual parte do valor final de domingo tinha escala diferente de 1:1.
  //
  // REGRA DO ROLLOVER NO FECHAMENTO: o bônus REAL digitado pode ser maior
  // (ou menor) que o que o sistema já tinha contabilizado (fórmula +
  // avulso). A DIFERENÇA entra no Rollover 1:1 (mesma diferença que
  // ajusta o Saldo, acima). Apostas já feitas na semana já estão
  // descontadas (o Rollover subtrai todo o apostado da fase), e o que
  // sobrar segue pra semana seguinte porque o Rollover é acumulado por
  // fase (initialRollover + depósitos + bonusRollover - apostado).
  const bonusDiff = r2(bonusNum - autoAccruedThisWeek - otherBonusRawThisWeek);
  // (13/14) Rollover que a semana já somou: fórmula na escala do R de cada
  // item + bônus alto na escala dele + avulso. A diferença positiva do
  // bônus real entra × diffScale (R do fechamento; 0 = sem rollover); a
  // negativa sai 1:1.
  const diffScale = normalizeRolloverScale(opts.diffScale);
  const diffRollover = positiveDiffRollover(bonusDiff, diffScale, opts.diffParts);
  const bonusRollover = r2(computeAutoAccruedRolloverForWeek(platform, refDate, ctx) + otherBonusRolloverThisWeek + diffRollover);
  // (40) horário de cada bônus da semana (o resto entra no fim da semana).
  // Muitos eventos (caso extremo) = sem horários: volta ao lote antigo.
  const evs = openWeekBonusEvents(platform, refDate, ctx)
    .map(e => ({ t: Math.round(e.t), p: e.p === 1 ? 1 : 0, v: r2(e.v) }))
    .filter(e => Number.isFinite(e.t) && e.v !== 0)
    .sort((a, b) => (a.t - b.t) || (a.p - b.p));
  const bonusEvents = evs.length <= BONUS_EVENTS_MAX ? evs : null;

  const entry = {
    weekStart: toLocalDateString(live.weekStart),
    weekEnd: toLocalDateString(live.weekEnd),
    deposit: live.deposit,
    withdrawal: live.withdrawal,
    difference: live.difference,
    wagered: live.wagered,
    betCount: live.betCount,
    bonus: bonusNum,
    bonusRollover,
    ...(bonusEvents ? { bonusEvents } : {}),
    // (Sub-entrega G) diferença informada no fechamento: bônus real −
    // (fórmula + avulso efetivo). Só informativo (Gráficos contam como
    // Avulso); Saldo/Rollover já incorporam essa diferença acima.
    bonusAdjustment: bonusDiff,
    // (14/16) escala (ou partes) usada na diferença — só informativo.
    bonusDiffScale: Array.isArray(opts.diffParts) && opts.diffParts.length > 1 ? null : diffScale,
    ...(Array.isArray(opts.diffParts) && opts.diffParts.length > 1 && bonusDiff > 0
      ? { bonusDiffParts: opts.diffParts.map(pt => ({ value: r2(pt.value), scale: normalizeRolloverScale(pt.scale) })) }
      : {}),
    resultBetting: live.resultBetting,
    rbPlusBonus: r2(live.resultBetting + bonusNum),
    balance: balanceAtClose,
    rolloverAtClose: 0, // recalculado logo após gravar a semana (abaixo)
    closedAt: new Date().toISOString()
  };

  if (!platform.financeWeeks) platform.financeWeeks = [];
  platform.financeWeeks.push(entry);
  // Retrato do Rollover = Rollover ao vivo com a semana JÁ fechada (inclui
  // a diferença do bônus e o piso sequencial). Antes de gravar, a semana
  // ainda contava como aberta e o retrato sairia incompleto.
  entry.rolloverAtClose = computeRolloverLive(platform, refDate, ctx);
  return entry;
}

// (Sub-entrega G) Mantém `bonusAdjustment` em dia quando o bônus de uma
// semana fechada muda. Só em semanas que já têm o campo, ou que foram
// fechadas automaticamente (nelas a diferença nasce 0 por construção).
// Semanas fechadas à mão antes desta sub-entrega ficam sem o campo (não
// dá pra reconstituir o contabilizado daquele domingo).
function bumpBonusAdjustment(entry, diff) {
  if (!diff) return;
  if (entry.backfilled) return;
  if (entry.bonusAdjustment !== undefined && entry.bonusAdjustment !== null) {
    entry.bonusAdjustment = r2((Number(entry.bonusAdjustment) || 0) + diff);
  } else if (entry.autoClosed === true) {
    entry.bonusAdjustment = r2(diff);
  }
}

// EDITA uma semana JÁ FECHADA. Os 6 campos brutos (deposit, withdrawal,
// wagered, betCount, bonus, resultBetting) podem ser corrigidos à mão —
// SEM MUDANÇA nesta etapa. `bonusRollover`, assim como `balance`, NÃO é
// aceito aqui de propósito: é um retrato fixo do momento do fechamento,
// calculado a partir de dados (otherBonusLog + fórmula do dia) que já
// deixaram de existir separadamente depois que a semana fechou — não tem
// como reconstituir a escala certa de cada lançamento a partir só do
// número final. Pra corrigir uma semana com bonusRollover errado, o
// caminho é excluir e fechar de novo (ver deleteClosedWeek).
// (Sub-entrega G) valores arredondados em centavos; bonusAdjustment
// acompanha a mudança do bônus. Semântica de edição inalterada.
export function updateClosedWeek(platform, weekStart, updatedFields) {
  const entry = (platform.financeWeeks || []).find(w => w.weekStart === weekStart);
  if (!entry) return null;

  const deposit = r2(Number(updatedFields.deposit) || 0);
  const withdrawal = r2(Number(updatedFields.withdrawal) || 0);
  const wagered = r2(Number(updatedFields.wagered) || 0);
  const betCount = Math.round(Number(updatedFields.betCount) || 0);
  const bonus = r2(Number(updatedFields.bonus) || 0);
  const resultBetting = r2(Number(updatedFields.resultBetting) || 0);

  // Editar o BÔNUS de uma semana fechada automaticamente resolve o
  // "Bônus real pendente" (o usuário já informou o valor).
  const oldBonusValue = r2(Number(entry.bonus) || 0);
  // Semana fechada pela regra nova (tem bonusRollover) e que NÃO é
  // backfill: corrigir o bônus move o Rollover pela mesma diferença,
  // igual ao fechamento. Backfill nunca soma bônus no Rollover (decisão
  // do usuário: só depósitos). rolloverAtClose é retrato fixo, não muda.
  if (!entry.backfilled && entry.bonusRollover !== undefined && bonus !== oldBonusValue) {
    entry.bonusRollover = r2((Number(entry.bonusRollover) || 0) + (bonus - oldBonusValue));
  }
  if (bonus !== oldBonusValue) bumpBonusAdjustment(entry, r2(bonus - oldBonusValue));
  if (entry.bonusPending === true && bonus !== oldBonusValue) {
    entry.bonusPending = false;
    entry.bonusConfirmedAt = new Date().toISOString();
  }

  entry.deposit = deposit;
  entry.withdrawal = withdrawal;
  entry.difference = r2(withdrawal - deposit);
  entry.wagered = wagered;
  entry.betCount = betCount;
  entry.bonus = bonus;
  entry.resultBetting = resultBetting;
  entry.rbPlusBonus = r2(resultBetting + bonus);
  // Saldo só é editável em semana de BACKFILL (valor digitado pelo
  // usuário, sem como recalcular). Em semana fechada normal continua fixo
  // (retrato calculado no fechamento — ver nota acima da função).
  if (entry.backfilled && updatedFields.balance !== undefined) {
    entry.balance = r2(Math.max(0, Number(updatedFields.balance) || 0));
  }
  entry.editedAt = new Date().toISOString();

  return entry;
}

// Remove uma semana FECHADA do histórico. SEM MUDANÇA nesta etapa —
// bonusRollover não precisa de nenhuma limpeza extra ao excluir: ele
// nunca foi sintetizado em outro log (diferente de deposit/withdrawal
// backfilled, que criam eventos espelho em depositLog/withdrawals), é só
// um campo próprio dentro do próprio financeWeeks[].
export function deleteClosedWeek(platform, weekStart) {
  const list = platform.financeWeeks || [];
  const index = list.findIndex(w => w.weekStart === weekStart);
  if (index === -1) return false;

  const entry = list[index];

  if (entry.backfilled) {
    // CORRIGIDO: mesmo instante gravado em addHistoricalWeek (segunda 12:00
    // LOCAL). new Date('AAAA-MM-DD') seria UTC e cairia no domingo.
    const eventDate = new Date(`${weekStart}T12:00:00`);
    const eventDateStr = eventDate.toISOString();

    if (platform.depositLog) {
      const di = platform.depositLog.findIndex(d => d.date === eventDateStr && Number(d.value) === entry.deposit);
      if (di !== -1) platform.depositLog.splice(di, 1);
    }
    if (platform.withdrawals) {
      const wi = platform.withdrawals.findIndex(w => w.date === eventDateStr && Number(w.value) === entry.withdrawal);
      if (wi !== -1) platform.withdrawals.splice(wi, 1);
    }
  }

  list.splice(index, 1);
  return true;
}

// Insere uma semana ANTIGA já fechada direto no histórico — SEM MUDANÇA
// nesta etapa (backfill continua exatamente como no Sistema 1, sem
// Rollover Inicial nem bonusRollover: ele não abre fase, só insere uma
// semana fechada dentro da fase já aberta). (Sub-entrega G) valores
// arredondados em centavos.
export function addHistoricalWeek(platform, dateInWeek, fields, refDate = new Date()) {
  const weekStart = getWeekStart(new Date(dateInWeek));
  const weekEnd = getWeekEnd(weekStart);
  const weekStartStr = toLocalDateString(weekStart);

  const currentWeekStartStr = toLocalDateString(getWeekStart(refDate));
  if (weekStartStr === currentWeekStartStr) {
    return { ok: false, reason: 'current-week' };
  }

  const alreadyExists = (platform.financeWeeks || []).some(w => w.weekStart === weekStartStr);
  if (alreadyExists) {
    return { ok: false, reason: 'duplicate' };
  }

  const deposit = r2(Number(fields.deposit) || 0);
  const withdrawal = r2(Number(fields.withdrawal) || 0);
  const wagered = r2(Number(fields.wagered) || 0);
  const betCount = Math.round(Number(fields.betCount) || 0);
  const bonus = r2(Number(fields.bonus) || 0);
  const resultBetting = r2(Number(fields.resultBetting) || 0);
  // Saldo final da semana, digitado pelo usuário (vem da planilha dele).
  // É só um RETRATO (exibição no card + gráfico de Saldo Global): o Saldo
  // ao vivo NUNCA lê este campo — é sempre calculado pelos movimentos +
  // Saldo Inicial da fase. Ausente/inválido = 0 (comportamento anterior).
  const balance = r2(Math.max(0, Number(fields.balance) || 0));

  const entry = {
    weekStart: weekStartStr,
    weekEnd: toLocalDateString(weekEnd),
    deposit,
    withdrawal,
    difference: r2(withdrawal - deposit),
    wagered,
    betCount,
    bonus,
    resultBetting,
    rbPlusBonus: r2(resultBetting + bonus),
    balance,
    closedAt: new Date().toISOString(),
    backfilled: true
  };

  if (!platform.financeWeeks) platform.financeWeeks = [];
  platform.financeWeeks.push(entry);

  const eventDate = new Date(weekStart);
  eventDate.setHours(12, 0, 0, 0);

  if (deposit > 0) {
    if (!platform.depositLog) platform.depositLog = [];
    platform.depositLog.push({ date: eventDate.toISOString(), value: deposit });
  }
  if (withdrawal > 0) {
    if (!platform.withdrawals) platform.withdrawals = [];
    platform.withdrawals.push({ date: eventDate.toISOString(), value: withdrawal });
  }

  return { ok: true, entry };
}

// Soma TODAS as semanas fechadas de UMA plataforma — usado no card "Total
// da plataforma". Os 7 campos de fluxo (+ agora Rollover) só consideram
// semanas já congeladas (financeWeeks) — a semana em aberto não entra
// aqui de propósito. Saldo/Rollover são diferentes: são sempre o valor
// ATUAL ao vivo da FASE ATUAL, nunca uma soma das semanas nem das fases
// anteriores.
export function computePlatformTotals(platform, ctx = {}, refDate = new Date()) {
  const totals = (platform.financeWeeks || []).reduce((acc, w) => {
    acc.deposit += Number(w.deposit) || 0;
    acc.withdrawal += Number(w.withdrawal) || 0;
    acc.difference += Number(w.difference) || 0;
    acc.wagered += Number(w.wagered) || 0;
    acc.betCount += Number(w.betCount) || 0;
    acc.bonus += Number(w.bonus) || 0;
    acc.resultBetting += Number(w.resultBetting) || 0;
    acc.rbPlusBonus += Number(w.rbPlusBonus) || 0;
    return acc;
  }, { deposit: 0, withdrawal: 0, difference: 0, wagered: 0, betCount: 0, bonus: 0, resultBetting: 0, rbPlusBonus: 0 });

  totals.balance = computeLiveBalance(platform, refDate, ctx);
  totals.rollover = computeRolloverLive(platform, refDate, ctx);
  return roundTotals(totals);
}

// Soma as semanas fechadas de TODAS as plataformas — usado no "Painel
// Geral". from/to são strings 'AAAA-MM-DD' (ou null pra não filtrar),
// comparadas contra o weekStart de cada semana fechada. Saldo/Rollover
// são somados por plataforma (cada uma contribui com o valor da SUA fase
// atual) e NUNCA são afetados pelo filtro de datas.
//
// `resolveCtx(platform)`: função opcional que devolve o ctx certo PRA
// CADA plataforma (o `misteriosoTemplate` é por plataforma, nunca um
// valor único pra todas — ver findTemplateForPlatform em
// ui-vip-panel.js). Sem essa função, ctx vira {} pra todas (Obrigado/
// Misterioso não contribuem, VIP diário/semanal/mensal continuam
// funcionando normalmente).
// Item 20b — phaseFilter opcional (número da fase, ou null = "Todas as
// fases", comportamento de sempre). Quando ativo: pra CADA plataforma,
// soma só as semanas fechadas DENTRO da fase escolhida (interseção com
// from/to é aplicada em cima disso — função única combinada, não dois
// filtros mutuamente exclusivos), e Saldo/Rollover viram o RETRATO
// daquela fase (mesmo valor do card "Fases do Saldo"), não o ao-vivo da
// fase atual. Plataforma que nunca teve essa fase é excluída
// silenciosamente da soma (comportamento esperado, não erro).
export function computeOverallTotals(platforms, from = null, to = null, resolveCtx = () => ({}), refDate = new Date(), phaseFilter = null) {
  const totals = { deposit: 0, withdrawal: 0, difference: 0, wagered: 0, betCount: 0, bonus: 0, resultBetting: 0, rbPlusBonus: 0, balance: 0, rollover: 0 };

  const addWeek = (w) => {
    totals.deposit += Number(w.deposit) || 0;
    totals.withdrawal += Number(w.withdrawal) || 0;
    totals.difference += Number(w.difference) || 0;
    totals.wagered += Number(w.wagered) || 0;
    totals.betCount += Number(w.betCount) || 0;
    totals.bonus += Number(w.bonus) || 0;
    totals.resultBetting += Number(w.resultBetting) || 0;
    totals.rbPlusBonus += Number(w.rbPlusBonus) || 0;
  };

  (platforms || []).forEach(platform => {
    const ctx = resolveCtx(platform);

    if (phaseFilter !== null) {
      const phases = computePhaseHistory(platform, refDate, ctx);
      const phase = phases.find(ph => ph.phaseNumber === phaseFilter);
      if (!phase) return; // exclusão silenciosa — plataforma sem essa fase

      const phaseStart = phase.startDate ? new Date(phase.startDate) : null;
      const phaseEnd = phase.endDate ? new Date(phase.endDate) : null;

      (platform.financeWeeks || []).forEach(w => {
        const weekEndDate = new Date(w.weekEnd);
        if (phaseStart && !(weekEndDate > phaseStart)) return;
        if (phaseEnd && !(weekEndDate <= phaseEnd)) return;
        if (from && w.weekStart < from) return;
        if (to && w.weekStart > to) return;
        addWeek(w);
      });

      totals.balance += phase.balance;
      totals.rollover += phase.rollover;
      return;
    }

    (platform.financeWeeks || []).forEach(w => {
      if (from && w.weekStart < from) return;
      if (to && w.weekStart > to) return;
      addWeek(w);
    });

    totals.balance += computeLiveBalance(platform, refDate, ctx);
    totals.rollover += computeRolloverLive(platform, refDate, ctx);
  });

  return roundTotals(totals);
}

// Soma só o Rollover de todas as plataformas — sem filtro de data, igual
// ao Saldo (P2.4). Mesmo `resolveCtx` opcional do computeOverallTotals.
export function computeOverallRollover(platforms, refDate = new Date(), resolveCtx = () => ({})) {
  return r2((platforms || []).reduce((sum, p) => sum + computeRolloverLive(p, refDate, resolveCtx(p)), 0));
}

// Painel Geral AO VIVO (padrão): computeOverallTotals (semanas fechadas,
// já com from/to/phaseFilter) + a semana ABERTA de cada plataforma
// (depósito, saque, apostado, R.B. e bônus de fórmula + avulso).
// Com phaseFilter: a semana aberta só entra pra plataformas em que a fase
// escolhida É a fase atual (por construção a semana aberta pertence
// inteira à fase atual — fases só começam na segunda-feira).
// Saldo/Rollover já são ao vivo em computeOverallTotals — não mexer.
export function computeOverallTotalsLive(platforms, from = null, to = null, resolveCtx = () => ({}), refDate = new Date(), phaseFilter = null) {
  const totals = computeOverallTotals(platforms, from, to, resolveCtx, refDate, phaseFilter);

  const weekStartStr = toLocalDateString(getWeekStart(refDate));
  if ((from && weekStartStr < from) || (to && weekStartStr > to)) return totals;

  (platforms || []).forEach(platform => {
    if (isCurrentWeekClosed(platform, refDate)) return; // já contada via financeWeeks
    const ctx = resolveCtx(platform);

    if (phaseFilter !== null) {
      const phase = computePhaseHistory(platform, refDate, ctx).find(ph => ph.phaseNumber === phaseFilter);
      if (!phase || !phase.isCurrent) return;
    }

    const live = computeCurrentWeekLive(platform, refDate);
    const bonusThisWeek = computeAutoAccruedBonusForWeek(platform, refDate, ctx)
      + getAccumulatedBonusThisWeek(platform, refDate, ctx);

    totals.deposit += live.deposit;
    totals.withdrawal += live.withdrawal;
    totals.difference += live.difference;
    totals.wagered += live.wagered;
    totals.betCount += live.betCount;
    totals.resultBetting += live.resultBetting;
    totals.bonus += bonusThisWeek;
    totals.rbPlusBonus += live.resultBetting + bonusThisWeek;
  });

  return roundTotals(totals);
}

// Painel Geral, modo "Ao Vivo": SÓ a semana atual em andamento, somada
// de todas as plataformas — nunca soma semanas fechadas (diferente de
// computeOverallTotalsLive, que soma as duas coisas — esse é o modo
// "Total Geral"). Saldo/Rollover seguem a mesma regra de sempre: valor
// atual da fase (ou da fase filtrada via phaseFilter), nunca afetados
// pelo filtro de datas nem pelo modo escolhido.
export function computeOverallCurrentWeekOnly(platforms, from = null, to = null, resolveCtx = () => ({}), refDate = new Date(), phaseFilter = null) {
  const totals = { deposit: 0, withdrawal: 0, difference: 0, wagered: 0, betCount: 0, bonus: 0, resultBetting: 0, rbPlusBonus: 0, balance: 0, rollover: 0 };

  const weekStartStr = toLocalDateString(getWeekStart(refDate));
  const weekInRange = (!from || weekStartStr >= from) && (!to || weekStartStr <= to);

  (platforms || []).forEach(platform => {
    const ctx = resolveCtx(platform);

    // Saldo/Rollover: sempre somados, independente do filtro de data ou
    // de a semana atual entrar ou não na soma dos fluxos abaixo.
    if (phaseFilter !== null) {
      const phase = computePhaseHistory(platform, refDate, ctx).find(ph => ph.phaseNumber === phaseFilter);
      if (phase) {
        totals.balance += phase.balance;
        totals.rollover += phase.rollover;
      }
      // sem essa fase — exclusão silenciosa, mesmo padrão já usado em computeOverallTotals
    } else {
      totals.balance += computeLiveBalance(platform, refDate, ctx);
      totals.rollover += computeRolloverLive(platform, refDate, ctx);
    }

    if (!weekInRange) return; // semana atual fora do filtro de datas — não soma os fluxos
    if (isCurrentWeekClosed(platform, refDate)) return; // já fechada — não é mais "semana atual"

    if (phaseFilter !== null) {
      const phase = computePhaseHistory(platform, refDate, ctx).find(ph => ph.phaseNumber === phaseFilter);
      if (!phase || !phase.isCurrent) return; // a semana atual só pertence à fase ATUAL
    }

    const live = computeCurrentWeekLive(platform, refDate);
    const bonusThisWeek = computeAutoAccruedBonusForWeek(platform, refDate, ctx)
      + getAccumulatedBonusThisWeek(platform, refDate, ctx);

    totals.deposit += live.deposit;
    totals.withdrawal += live.withdrawal;
    totals.difference += live.difference;
    totals.wagered += live.wagered;
    totals.betCount += live.betCount;
    totals.resultBetting += live.resultBetting;
    totals.bonus += bonusThisWeek;
    totals.rbPlusBonus += live.resultBetting + bonusThisWeek;
  });

  return roundTotals(totals);
}

// ============================================================
// SUB-ENTREGA 2 (item 16) — PAINEL GERAL POR QUALQUER PERÍODO
// ============================================================
// As 3 funções computeOverall* acima NÃO foram alteradas (analytics-logic
// usa computeOverallTotals). O Painel Geral passa a usar só esta.
//
// Regras por semana FECHADA (financeWeeks):
//   - período cobre a semana INTEIRA  -> valores congelados (exatos, com o
//     bônus real digitado no fechamento);
//   - período CORTA a semana (normal) -> soma dia a dia pelos registros
//     brutos; bônus = fórmula + avulso => entra em `estimatedWeeks`;
//   - período CORTA a semana (backfill, sem detalhe por dia) -> fica de
//     fora, listada em `excludedBackfill`.
// Dias de semanas SEM fechamento (a atual, e semanas passadas esquecidas)
// são somados dia a dia (modos 'total' e 'live').
//
// Modos: 'live' = só dias da semana atual; 'closed' = só semanas fechadas;
// 'total' = fechadas + dias ainda não fechados até hoje.
// Saldo/Rollover: sempre o valor ao vivo da fase (ou da fase filtrada),
// nunca afetados por período nem por modo.

function addDaysKey(dayKey, n) {
  const [y, m, d] = dayKey.split('-').map(Number);
  return toLocalDateString(new Date(y, m - 1, d + n));
}

// null = sem limite (inferior em maxLo, superior em minHi)
function maxLo(...keys) {
  const f = keys.filter(k => k !== null && k !== undefined);
  return f.length ? f.reduce((a, b) => (a > b ? a : b)) : null;
}
function minHi(...keys) {
  const f = keys.filter(k => k !== null && k !== undefined);
  return f.length ? f.reduce((a, b) => (a < b ? a : b)) : null;
}

function earliestDayKey(platform) {
  const keys = [];
  ['depositLog', 'withdrawals', 'betEntries', 'otherBonusLog'].forEach(field => {
    (platform[field] || []).forEach(e => {
      if (e && e.date && !isNaN(new Date(e.date).getTime())) keys.push(toLocalDateString(new Date(e.date)));
    });
  });
  (platform.financeWeeks || []).forEach(w => { if (w.weekStart) keys.push(w.weekStart); });
  return keys.length ? keys.reduce((a, b) => (a < b ? a : b)) : null;
}

// Soma dia a dia, de loKey a hiKey (ambos 'AAAA-MM-DD', inclusivos).
function sumPlatformDays(platform, loKey, hiKey, ctx) {
  const res = { deposit: 0, withdrawal: 0, wagered: 0, betCount: 0, resultBetting: 0, bonus: 0 };
  if (!loKey || !hiKey || loKey > hiKey) return res;

  const inRange = (e) => {
    if (!e || !e.date) return false;
    const t = new Date(e.date);
    if (isNaN(t.getTime())) return false;
    const k = toLocalDateString(t);
    return k >= loKey && k <= hiKey;
  };

  (platform.depositLog || []).filter(inRange).forEach(e => { res.deposit += Number(e.value) || 0; });
  (platform.withdrawals || []).filter(inRange).forEach(e => { res.withdrawal += Number(e.value) || 0; });
  (platform.betEntries || []).filter(inRange).forEach(e => {
    res.wagered += Number(e.wagered) || 0;
    res.betCount += Number(e.betCount) || 0;
    res.resultBetting += Number(e.resultBetting) || 0;
  });
  // Bônus avulso EFETIVO (Sub-entrega G) + fórmula de cada dia.
  res.bonus += sumEffectiveOtherBonus(platform, inRange, ctx).raw;

  let key = loKey;
  let guard = 0;
  while (key <= hiKey && guard < 800) {
    const [y, m, d] = key.split('-').map(Number);
    res.bonus += getExpectedBonusForDate(platform, new Date(y, m - 1, d), ctx) || 0;
    key = addDaysKey(key, 1);
    guard++;
  }
  return roundTotals(res);
}

// (Sub-entrega 20) ⬇️ ABATIMENTO — soma dos abatimentos de rollover
// (rolloverAdjustments: lançado à mão, conferência de saldo, sessão ou
// lote) com data entre loKey e hiKey (inclusivos, dia LOCAL). null = sem
// limite. keyFilter opcional (ex.: só dias de semanas fechadas). Só
// leitura — nada é gravado.
export function sumRolloverAdjustments(platform, loKey = null, hiKey = null, keyFilter = null) {
  return sumDatedList(platform && platform.rolloverAdjustments, loKey, hiKey, keyFilter);
}

// (Sub-entrega 38) ⬆️ AUMENTO — soma dos aumentos de rollover
// (rolloverIncreases: conferência "acima do sistema" ou lote) com data
// entre loKey e hiKey. Mesmas regras do ⬇️ Abatimento. Só leitura.
export function sumRolloverIncreases(platform, loKey = null, hiKey = null, keyFilter = null) {
  return sumDatedList(platform && platform.rolloverIncreases, loKey, hiKey, keyFilter);
}

// (38) Por dia LOCAL: { 'AAAA-MM-DD': valor } — séries dos gráficos.
export function rolloverIncreasesByDay(platform, loKey = null, hiKey = null) {
  const out = {};
  (platform && platform.rolloverIncreases || []).forEach(e => {
    if (!e || !e.date) return;
    const d = new Date(e.date);
    if (isNaN(d.getTime())) return;
    const k = toLocalDateString(d);
    if (loKey && k < loKey) return;
    if (hiKey && k > hiKey) return;
    if (e.statsIgnored === true) return; // (41)
    out[k] = roundMoney((out[k] || 0) + (Number(e.value) || 0));
  });
  return out;
}

function sumDatedList(list, loKey, hiKey, keyFilter) {
  let total = 0;
  (Array.isArray(list) ? list : []).forEach(e => {
    if (!e || !e.date) return;
    const d = new Date(e.date);
    if (isNaN(d.getTime())) return;
    const k = toLocalDateString(d);
    if (loKey && k < loKey) return;
    if (hiKey && k > hiKey) return;
    if (keyFilter && !keyFilter(k)) return;
    if (e.statsIgnored === true) return; // (41) 🙈 fora das estatísticas
    total += Number(e.value) || 0;
  });
  return roundMoney(total);
}

export function computeOverallTotalsPeriod(platforms, from = null, to = null, resolveCtx = () => ({}), refDate = new Date(), phaseFilter = null, mode = 'total') {
  const totals = { deposit: 0, withdrawal: 0, difference: 0, wagered: 0, betCount: 0, bonus: 0, resultBetting: 0, rbPlusBonus: 0, balance: 0, rollover: 0, abatimento: 0, aumento: 0 };
  const estimatedWeeks = [];
  const excludedBackfill = [];
  let unclosedPastWeeks = 0;

  const todayKey = toLocalDateString(refDate);
  const currentWeekStartKey = toLocalDateString(getWeekStart(refDate));

  const addDays = (s) => {
    totals.deposit += s.deposit;
    totals.withdrawal += s.withdrawal;
    totals.wagered += s.wagered;
    totals.betCount += s.betCount;
    totals.resultBetting += s.resultBetting;
    totals.bonus += s.bonus;
  };

  (platforms || []).forEach(platform => {
    const ctx = resolveCtx(platform);

    let phase = null;
    let phaseLo = null;
    let phaseHi = null;
    if (phaseFilter !== null) {
      phase = computePhaseHistory(platform, refDate, ctx).find(ph => ph.phaseNumber === phaseFilter);
      if (!phase) return; // exclusão silenciosa — plataforma sem essa fase
      phaseLo = phase.startDate ? toLocalDateString(new Date(phase.startDate)) : null;
      phaseHi = phase.endDate ? addDaysKey(toLocalDateString(new Date(phase.endDate)), -1) : null;
      totals.balance += phase.balance;
      totals.rollover += phase.rollover;
    } else {
      totals.balance += computeLiveBalance(platform, refDate, ctx);
      totals.rollover += computeRolloverLive(platform, refDate, ctx);
    }

    // (Sub-entrega 20) ⬇️ Abatimento do período (mesma janela do modo):
    // ao vivo = semana atual; fechado = só dias de semanas fechadas;
    // total = tudo até hoje. Filtro de fase limita às datas da fase.
    {
      let lo = from || null;
      let hi = to && to < todayKey ? to : todayKey;
      if (mode === 'live' && (!lo || lo < currentWeekStartKey)) lo = currentWeekStartKey;
      if (phaseLo && (!lo || lo < phaseLo)) lo = phaseLo;
      if (phaseHi && hi > phaseHi) hi = phaseHi;
      const inClosed = mode === 'closed'
        ? (k => (platform.financeWeeks || []).some(w => w && w.weekStart <= k && k <= w.weekEnd))
        : null;
      totals.abatimento += sumRolloverAdjustments(platform, lo, hi, inClosed);
      totals.aumento += sumRolloverIncreases(platform, lo, hi, inClosed); // (38) mesma janela
    }

    // --- Semanas fechadas ---
    if (mode !== 'live') {
      (platform.financeWeeks || []).forEach(w => {
        if (phase) {
          const weekEndDate = new Date(w.weekEnd);
          const ps = phase.startDate ? new Date(phase.startDate) : null;
          const pe = phase.endDate ? new Date(phase.endDate) : null;
          if (ps && !(weekEndDate > ps)) return;
          if (pe && !(weekEndDate <= pe)) return;
        }

        const intersects = (!to || to >= w.weekStart) && (!from || from <= w.weekEnd);
        if (!intersects) return;

        const covered = (!from || from <= w.weekStart) && (!to || to >= w.weekEnd);
        if (covered) {
          totals.deposit += Number(w.deposit) || 0;
          totals.withdrawal += Number(w.withdrawal) || 0;
          totals.wagered += Number(w.wagered) || 0;
          totals.betCount += Number(w.betCount) || 0;
          totals.bonus += Number(w.bonus) || 0;
          totals.resultBetting += Number(w.resultBetting) || 0;
          return;
        }

        if (w.backfilled) {
          excludedBackfill.push({ platformName: platform.name, weekStart: w.weekStart });
          return;
        }

        const lo = maxLo(from, w.weekStart, phaseLo);
        const hi = minHi(to, w.weekEnd, phaseHi, todayKey);
        estimatedWeeks.push({ platformName: platform.name, weekStart: w.weekStart });
        if (lo !== null && hi !== null && lo <= hi) {
          addDays(sumPlatformDays(platform, lo, hi, ctx));
        }
      });
    }

    // --- Dias de semanas ainda NÃO fechadas ---
    if (mode !== 'closed') {
      const closedKeys = new Set((platform.financeWeeks || []).map(w => w.weekStart));
      const lowerBound = mode === 'live'
        ? currentWeekStartKey
        : minHi(earliestDayKey(platform), currentWeekStartKey);
      const lo = maxLo(from, lowerBound, phaseLo);
      const hi = minHi(to, todayKey, phaseHi);

      if (lo !== null && hi !== null && lo <= hi) {
        let cursor = toLocalDateString(getWeekStart(new Date(`${lo}T12:00:00`)));
        while (cursor <= hi) {
          if (!closedKeys.has(cursor)) {
            const segLo = maxLo(lo, cursor);
            const segHi = minHi(hi, addDaysKey(cursor, 6));
            if (segLo <= segHi) {
              const s = sumPlatformDays(platform, segLo, segHi, ctx);
              addDays(s);
              const hasData = s.deposit || s.withdrawal || s.wagered || s.betCount || s.resultBetting || s.bonus;
              if (hasData && cursor < currentWeekStartKey) unclosedPastWeeks++;
            }
          }
          cursor = addDaysKey(cursor, 7);
        }
      }
    }
  });

  totals.difference = totals.withdrawal - totals.deposit;
  totals.rbPlusBonus = totals.resultBetting + totals.bonus;
  roundTotals(totals);

  return { totals, estimatedWeeks, excludedBackfill, unclosedPastWeeks };
}

// ============================================================
// SUB-ENTREGA 3 — FECHAMENTO AUTOMÁTICO DE SEMANAS ATRASADAS (item 5)
// ============================================================
// O domingo NÃO muda: fechar manualmente (com o bônus real) continua
// igual. Isto é só uma segunda chance, rodada na PRÓXIMA abertura do
// Financeiro (o app não roda em segundo plano — não existe gravar às
// 23:55 de domingo).
//
// Regras:
//  - Só semanas COMPLETAS e passadas (weekStart < segunda da semana atual).
//  - Só a partir de AUTO_CLOSE_FIRST_WEEK (trava: nunca fecha semanas
//    retroativas "desde sempre").
//  - Por plataforma, só DEPOIS da última semana fechada dela e a partir da
//    semana da primeira atividade registrada (plataforma sem nenhum
//    registro nunca entra). Fecha todas as que faltarem, 1, 2 ou mais, na
//    ordem cronológica (cada fechamento é a base do seguinte).
//  - Fecha mesmo sem lançamentos (tudo zerado).
//  - Cada semana é calculada COMO ESTAVA no domingo dela (refDate = domingo
//    23:59:59.999): fase vigente naquela data + teto de data. Nada de
//    segunda em diante retroage — o bônus de segunda (semanal, mensal,
//    Obrigado, Misterioso) pertence SEMPRE à semana nova.
//  - Bônus gravado = o que o sistema já contabilizou (fórmula + avulso
//    efetivo). A semana fica com autoClosed:true e, se esse bônus for > 0,
//    bonusPending:true (painel "Bônus real" até o usuário confirmar).
//    bonusAdjustment nasce 0 (bônus = contabilizado).
//  - Não grava no Firestore: devolve as plataformas alteradas pra view
//    salvar com savePlatform (mesmo caminho de sempre).
export const AUTO_CLOSE_FIRST_WEEK = '2026-09-21';

export function autoCloseOverdueWeeks(platforms, resolveCtx = () => ({}), refDate = new Date(), firstWeek = AUTO_CLOSE_FIRST_WEEK) {
  const currentWeekStartKey = toLocalDateString(getWeekStart(refDate));
  const touched = [];
  const summary = [];
  let weeksClosed = 0;

  (platforms || []).forEach(platform => {
    const earliest = earliestDayKey(platform);
    if (!earliest) return; // nunca teve nenhum registro — nada a fechar

    const closedKeys = (platform.financeWeeks || []).map(w => w.weekStart);
    const lastClosed = closedKeys.length ? closedKeys.reduce((a, b) => (a > b ? a : b)) : null;
    const firstActivityWeek = toLocalDateString(getWeekStart(new Date(`${earliest}T12:00:00`)));

    const startKey = maxLo(firstWeek, firstActivityWeek, lastClosed ? addDaysKey(lastClosed, 7) : null);
    const ctx = resolveCtx(platform);
    const closedHere = [];

    let cursor = startKey;
    let guard = 0;
    while (cursor < currentWeekStartKey && guard < 60) {
      const alreadyClosed = (platform.financeWeeks || []).some(w => w.weekStart === cursor);
      if (!alreadyClosed) {
        const [y, m, d] = cursor.split('-').map(Number);
        const weekEnd = getWeekEnd(new Date(y, m - 1, d));

        const bonus = r2(computeAutoAccruedBonusForWeek(platform, weekEnd, ctx)
          + getAccumulatedBonusThisWeek(platform, weekEnd, ctx));

        const entry = closeWeek(platform, bonus, weekEnd, ctx);
        entry.autoClosed = true;
        entry.bonusPending = Math.round((Number(entry.bonus) || 0) * 100) > 0;
        closedHere.push(cursor);
      }
      cursor = addDaysKey(cursor, 7);
      guard++;
    }

    if (closedHere.length > 0) {
      touched.push(platform);
      summary.push({ platformName: platform.name, weeks: closedHere });
      weeksClosed += closedHere.length;
    }
  });

  return { touched, summary, weeksClosed };
}

// Confirma o bônus REAL de uma semana fechada automaticamente. realBonus
// null/undefined = manter o valor contabilizado. Valor informado: substitui
// o bônus e ajusta o retrato do Saldo pela diferença; a diferença também
// entra no Rollover congelado (1:1), mesma regra do fechamento de domingo.
// (Sub-entrega G) bonusAdjustment acompanha a diferença.
// Retorna a semana, ou null se não existe / não está pendente / valor inválido.
export function setClosedWeekRealBonus(platform, weekStart, realBonus = null, opts = {}) {
  const entry = (platform.financeWeeks || []).find(w => w.weekStart === weekStart);
  if (!entry || entry.bonusPending !== true) return null;

  if (realBonus !== null && realBonus !== undefined) {
    const value = r2(Number(realBonus));
    if (!Number.isFinite(Number(realBonus)) || value < 0) return null;
    const oldBonus = r2(Number(entry.bonus) || 0);
    const diff = r2(value - oldBonus);
    entry.bonus = value;
    entry.rbPlusBonus = r2((Number(entry.resultBetting) || 0) + value);
    entry.balance = r2(Math.max(0, (Number(entry.balance) || 0) + diff));
    // Mesma regra do fechamento: a diferença do bônus também entra no
    // Rollover e no retrato dele. (14) Positiva × diffScale (R; 0 = sem
    // rollover), negativa 1:1.
    const diffScale = normalizeRolloverScale(opts.diffScale);
    const diffRollover = positiveDiffRollover(diff, diffScale, opts.diffParts);
    if (entry.bonusRollover !== undefined) entry.bonusRollover = r2((Number(entry.bonusRollover) || 0) + diffRollover);
    if (Array.isArray(opts.diffParts) && opts.diffParts.length > 1 && diff > 0) {
      entry.bonusDiffScale = null;
      entry.bonusDiffParts = opts.diffParts.map(pt => ({ value: r2(pt.value), scale: normalizeRolloverScale(pt.scale) }));
    } else {
      entry.bonusDiffScale = diffScale;
    }
    bumpBonusAdjustment(entry, diff);
    if (entry.rolloverAtClose !== undefined && entry.rolloverAtClose !== null) {
      // Retrato "como estava no fim daquela semana" (fase vigente e teto de
      // data daquela semana — ver computeRolloverLive). ctx vazio: com a
      // semana já fechada, nada de fórmula ao vivo entra no cálculo.
      entry.rolloverAtClose = computeRolloverLive(platform, new Date(`${entry.weekEnd}T23:59:59`), {});
    }
  }

  entry.bonusPending = false;
  entry.bonusConfirmedAt = new Date().toISOString();
  return entry;
}
