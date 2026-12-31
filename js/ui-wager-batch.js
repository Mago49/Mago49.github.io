// === UI "📋 ATUALIZAR EM LOTE" — Total Apostado (Sub-entrega 49 · UI-35) ===
// Seção dentro da aba Total Apostado (UI-29), recolhida por padrão.
//
// Fluxo: colar "NOME valor" (ou "Preencher com todas as plataformas") +
// UMA data e hora → "Conferir" (prévia, NADA grava) → "Gravar N referências".
//
// BANCO DE DADOS: a única gravação é savePlatformConfirmed (platforms-store.js)
// chamada por executeWagerBatch (wager-batch-logic.js): UMA plataforma por
// vez, esperando o banco confirmar, parando na primeira falha. Cada gravação
// só ACRESCENTA uma referência em wagerAnchors (a mesma do formulário
// individual) — nada é apagado e nenhum outro campo muda.
// Enquanto o lote roda, isWagerBatchBusy() = true: a aba bloqueia as outras
// gravações (referência individual, excluir, promover) pra não competir.
//
// SEGURANÇA: nomes e textos entram só por textContent/value.

import { state } from './state.js';
import { formatCurrency, showAppAlert, showAppConfirm } from './utils.js';
import { savePlatformConfirmed } from './platforms-store.js';
import { toLocalDateTimeString } from './finance-logic.js';
import { planWagerBatch, buildWagerBatchTemplate, executeWagerBatch } from './wager-batch-logic.js';

const SAVE_TIMEOUT_MS = 25000;

let rootEl = null;
let mounted = false;
let running = false;   // lote gravando — NÃO é zerado ao sair da aba
let open = false;      // seção aberta (sessão)
let textValue = '';    // sobrevive à troca de aba (sessão)
let dtValue = '';
let onDoneCb = null;
let plan = null;       // prévia atual (null = precisa conferir de novo)
let lastResult = null; // resumo do último lote
let progressText = '';

export function isWagerBatchBusy() {
  return running;
}

function el(tag, className = '', text = null) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== null && text !== undefined) node.textContent = text;
  return node;
}

function nowLocalValue() {
  return toLocalDateTimeString(new Date()).slice(0, 16);
}

function fmtDT(local) {
  const [d, t] = String(local).split('T');
  const [y, m, day] = String(d).split('-');
  return `${day}/${m}/${y} ${t}`;
}

// ---------- ciclo de vida ----------

export function mountWagerBatch(root, opts = {}) {
  if (!root) return;
  rootEl = root;
  mounted = true;
  onDoneCb = typeof opts.onDone === 'function' ? opts.onDone : null;
  if (!dtValue) dtValue = nowLocalValue();
  renderAll();
}

export function unmountWagerBatch() {
  mounted = false;
  rootEl = null;
  onDoneCb = null;
}

// ---------- render ----------

function renderAll() {
  if (!mounted || !rootEl) return;
  rootEl.replaceChildren();

  const wrap = el('div', 'wb-wrap');
  const toggle = el('button', 'bet-manage-btn wb-toggle', open ? '📋 Atualizar em lote ▲' : '📋 Atualizar em lote ▼');
  toggle.type = 'button';
  toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
  toggle.addEventListener('click', () => { open = !open; renderAll(); });
  wrap.appendChild(toggle);

  if (open) {
    const panel = el('div', 'wb-panel');
    panel.appendChild(el('p', 'graficos-note wager-note',
      'Cole uma plataforma por linha (ex.: A73  12.345,67) e informe UMA data e hora para todas. Cada linha vira uma referência, igual à individual — nada é apagado e as plataformas fora da lista não mudam. Primeiro você confere a prévia; só depois grava.'));

    const dtRow = el('div', 'plan-field');
    dtRow.appendChild(el('span', 'plan-label', 'Data e hora da referência (valem para todas)'));
    const dt = el('input', 'plan-input');
    dt.type = 'datetime-local';
    dt.value = dtValue;
    dt.max = nowLocalValue();
    dt.disabled = running;
    dt.addEventListener('change', () => { dtValue = dt.value; plan = null; renderPreview(); });
    dtRow.appendChild(dt);
    panel.appendChild(dtRow);

    const ta = el('textarea', 'plan-input wb-text');
    ta.rows = 10;
    ta.placeholder = 'A73: 12.345,67\nEE44: 8.100,00\nFXX: 23.456,10';
    const fmtHint = el('p', 'plan-hint', 'Formato: NOME: valor. Também aceita NOME valor, NOME;valor, NOME = valor e “R$” antes do número. O modelo já vem com os totais atuais — mude só o que precisa; as linhas iguais ao total atual não gravam nada.');
    ta.value = textValue;
    ta.disabled = running;
    ta.setAttribute('aria-label', 'Plataformas e totais apostados');
    ta.addEventListener('input', () => { textValue = ta.value; plan = null; renderPreview(); });
    panel.appendChild(ta);
    panel.appendChild(fmtHint);

    const tools = el('div', 'wb-actions');
    const fill = el('button', 'bet-manage-btn plan-btn-inline', 'Preencher com todas as plataformas');
    fill.type = 'button';
    fill.disabled = running;
    fill.addEventListener('click', async () => {
      if (textValue.trim()) {
        const ok = await showAppConfirm('Isso troca o texto atual pela lista de todas as plataformas. Continuar?');
        if (!ok) return;
      }
      textValue = buildWagerBatchTemplate(state.platforms || [], new Date());
      plan = null;
      renderAll();
    });
    const clear = el('button', 'bet-manage-btn plan-btn-inline', 'Limpar');
    clear.type = 'button';
    clear.disabled = running;
    clear.addEventListener('click', () => { textValue = ''; plan = null; lastResult = null; renderAll(); });
    const check = el('button', 'btn-confirm wb-check', 'Conferir');
    check.type = 'button';
    check.disabled = running;
    check.addEventListener('click', onCheck);
    tools.appendChild(fill);
    tools.appendChild(clear);
    tools.appendChild(check);
    panel.appendChild(tools);

    panel.appendChild(el('div', 'wb-preview'));
    panel.appendChild(el('div', 'wb-result'));
    wrap.appendChild(panel);
  }
  rootEl.appendChild(wrap);
  if (open) { renderPreview(); renderResult(); }
}

function onCheck() {
  if (running) return;
  const result = planWagerBatch(state.platforms || [], textValue, dtValue, new Date());
  if (!result.ok) {
    plan = null;
    showAppAlert(result.error);
    renderPreview();
    return;
  }
  plan = result;
  lastResult = null;
  renderPreview();
  renderResult();
}

function renderPreview() {
  const box = rootEl && rootEl.querySelector('.wb-preview');
  if (!box) return;
  box.replaceChildren();
  if (!plan) {
    box.appendChild(el('p', 'graficos-note wager-note', 'Toque em “Conferir” pra ver o que vai acontecer antes de gravar.'));
    return;
  }

  const c = plan.counts;
  box.appendChild(el('p', 'wb-summary',
    `${c.ok + c.warn} a gravar (${c.warn} com aviso) · ${c.error} com erro (não gravam) · ${c.skip} sem mudança ou sem valor · ${plan.untouched.length} fora do texto (não mudam)`));
  if (plan.untouched.length) {
    box.appendChild(el('p', 'plan-hint', `Fora do texto: ${plan.untouched.slice(0, 12).join(', ')}${plan.untouched.length > 12 ? `… (+${plan.untouched.length - 12})` : ''}`));
  }

  const list = el('div', 'wb-list');
  const icon = { ok: '✅', warn: '⚠️', error: '❌', skip: '➖' };
  plan.items.filter(item => item.status !== 'skip').forEach(item => { // sem mudança/sem valor: só na contagem
    const row = el('div', `wb-row wb-${item.status}`);
    const head = el('div', 'wb-row-head');
    head.appendChild(el('strong', 'wb-name', `${icon[item.status] || ''} ${item.name || `linha ${item.lineNo}`}`));
    if (item.entry) {
      head.appendChild(el('span', 'wb-values',
        `${formatCurrency(item.current)} → ${formatCurrency(item.next)}`));
    }
    row.appendChild(head);
    if (!item.entry && item.status === 'error') row.appendChild(el('p', 'plan-hint wb-line', `Linha ${item.lineNo}: ${item.text}`));
    item.messages.forEach(m => row.appendChild(el('p', 'plan-hint wb-line', m)));
    list.appendChild(row);
  });
  box.appendChild(list);

  const n = plan.toSave.length;
  const save = el('button', 'btn-confirm rt-cta', n ? `Gravar ${n} referência(s)` : 'Nada a gravar');
  save.type = 'button';
  save.disabled = running || n === 0;
  save.addEventListener('click', onRun);
  box.appendChild(save);
  if (n) box.appendChild(el('p', 'graficos-note wager-note', 'Antes de um lote grande, vale fazer Perfil → Backup. Cada plataforma é gravada e confirmada uma a uma; se alguma falhar, o lote para.'));
}

function renderResult() {
  const box = rootEl && rootEl.querySelector('.wb-result');
  if (!box) return;
  box.replaceChildren();
  if (running) {
    box.appendChild(el('p', 'wb-progress', progressText || 'Gravando…'));
    return;
  }
  if (!lastResult) return;
  const r = lastResult;
  const res = el('div', 'wb-resultbox');
  res.appendChild(el('strong', undefined, `Resultado: ${r.saved.length} gravada(s)${r.skipped.length ? ` · ${r.skipped.length} pulada(s)` : ''}${r.failed ? ' · 1 falha' : ''}${r.notTried.length ? ` · ${r.notTried.length} não tentada(s)` : ''}`));
  if (r.failed) {
    res.appendChild(el('p', 'graficos-note graficos-note-warn wager-note',
      r.failed.uncertain
        ? `⚠️ ${r.failed.name}: sem confirmação do banco (${r.failed.error}) O lote parou. Ela PODE ter sido gravada: confira a plataforma antes de repetir. Se repetir, as já gravadas são puladas.`
        : `⛔ ${r.failed.name}: ${r.failed.error} O lote parou aqui e essa plataforma voltou ao que era. Resolva e toque em Conferir e Gravar de novo — as já gravadas são puladas.`));
  }
  r.skipped.forEach(s => res.appendChild(el('p', 'plan-hint wb-line', `➖ ${s.name}: ${s.message}`)));
  if (r.notTried.length) res.appendChild(el('p', 'plan-hint wb-line', `Não tentadas: ${r.notTried.slice(0, 15).join(', ')}${r.notTried.length > 15 ? '…' : ''}`));
  box.appendChild(res);
}

// ---------- gravar ----------

async function onRun() {
  if (running || !plan || !plan.ok || !plan.toSave.length) return;
  const uid = state.currentUid;
  if (!uid) { await showAppAlert('Nenhum usuário logado.'); return; }

  const n = plan.toSave.length;
  const warns = plan.counts.warn;
  const ok = await showAppConfirm(
    `Gravar ${n} referência(s) de total apostado em ${fmtDT(plan.localDateTime)}?${warns ? ` ${warns} delas têm aviso.` : ''} Cada plataforma é gravada e confirmada uma a uma; se alguma falhar, o lote para e as demais não são tentadas. Nada é apagado.`
  );
  if (!ok) return;

  running = true;
  progressText = 'Gravando…';
  lastResult = null;
  const runPlan = plan;
  renderAll();

  let res;
  try {
    res = await executeWagerBatch(runPlan, {
      getPlatform: id => (state.platforms || []).find(p => p.id === id) || null,
      save: platform => savePlatformConfirmed(uid, platform, { timeoutMs: SAVE_TIMEOUT_MS }),
      onProgress: (done, total, name) => {
        progressText = done >= total ? `Concluído: ${total} de ${total}.` : `Gravando ${done + 1} de ${total}… ${name}`;
        const box = rootEl && rootEl.querySelector('.wb-result');
        if (mounted && box) { box.replaceChildren(el('p', 'wb-progress', progressText)); }
      }
    });
  } catch (err) {
    console.error('Lote do Total Apostado: erro inesperado:', err);
    res = { saved: [], skipped: [], failed: { name: '—', error: 'Erro inesperado — confira as plataformas antes de repetir.', uncertain: true }, notTried: [] };
  } finally {
    running = false;
  }

  lastResult = res;
  plan = null;
  if (mounted) renderAll();
  if (onDoneCb) onDoneCb();
}
