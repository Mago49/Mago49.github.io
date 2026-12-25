// === UI DA ABA "🔮 FUTURO" — cenários agendados de grupos e rotinas (Sub-entrega 48 · UI-34) ===
// Montada SOB DEMANDA por view-graficos.js (sem Chart.js).
//
// O QUE FAZ
//   - Monta cenários: "em AAAA-MM-DD, as plataformas mudam de grupo assim".
//     Três tipos de mudança: 🔀 membros de um grupo · 🆕 grupo novo (copia
//     um existente) · 🏁 encerrar grupo. Tudo em future-setup-logic.js.
//   - NADA muda sozinho. Chegando a data aparece um aviso; o usuário abre
//     o cenário, confere a prévia e toca em "Aplicar agora".
//   - Aplicar = uma gravação por vez (saveRoutine / deleteRoutine, as mesmas
//     da tela de Rotinas) + registro do passo no cenário. Para no primeiro
//     erro; reaplicar pula o que já foi feito (runApply abaixo).
//
// NÃO TOCA em platforms, betPlans, planLog nem routineLog. Planos de aposta
// dos grupos que mudaram são refeitos no Planejador, como sempre.
// Texto do usuário entra só por textContent/value.

import { state } from './state.js';
import { toLocalDateString } from './finance-logic.js';
import { showAppAlert, showAppConfirm } from './utils.js';
import { addDaysKey, ROUTINE_HISTORY_DAYS } from './routine-logic.js';
import { loadRoutineData, isRoutinesLoaded, getRoutines, saveRoutine, deleteRoutine } from './routine-store.js';
import {
  loadFutureSetups, isFutureSetupsLoaded, getFutureSetups, getFutureSetup,
  saveFutureSetup, markItemApplied, deleteFutureSetup, getInvalidFutureSetupCount
} from './future-setup-store.js';
import {
  FUTURE_KINDS, FUTURE_NAME_MAX, validateFutureSetup, previewSetup, buildApplyOp,
  orderItemsForApply, isSetupDue, newItemId, actionLabel
} from './future-setup-logic.js';

let rootEl = null;
let mounted = false;
let busy = false; // gravando (salvar ou aplicar) — NÃO é zerado ao sair da aba
let loadStatus = 'idle'; // idle | loading | ok | error
let loadToken = 0;

let draft = null; // { id|null, name, effectiveFrom, items[] } — rascunho em edição
let draftSnap = '';
let draftUid = null;
let detailId = null; // cenário aberto na prévia
let lastResult = null; // { setupId, lines[] } — resumo da última aplicação, mostrado no detalhe

// ---------- helpers ----------

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

function button(label, cls, onClick) {
  const b = el('button', cls, label);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

function note(text, warn) {
  return el('p', warn ? 'graficos-note ft-warn' : 'graficos-note', text);
}

function todayKey() {
  return toLocalDateString(new Date());
}

function fmtDay(key) {
  const [y, m, d] = String(key).split('-');
  return `${d}/${m}/${y}`;
}

function q(sel) {
  return rootEl ? rootEl.querySelector(sel) : null;
}

function platformsSorted() {
  return [...(state.platforms || [])].sort((a, b) => String(a.name).localeCompare(String(b.name), 'pt-BR', { numeric: true }));
}

// ---------- motor de aplicar (sem tela — testável com gravações falsas) ----------

/**
 * Aplica o cenário passo a passo. Para no primeiro erro.
 * deps: { uid, getSetup(id), getRoutines(), getPlatforms(), saveRoutine, deleteRoutine,
 *         markItemApplied, reloadRoutines() }
 * @returns {Promise<{results: Array<{id,title,status,text}>, stopped: boolean, error?: string}>}
 *   status: 'ok' | 'noop' | 'error' | 'warn'
 */
export async function runApply(setupId, deps) {
  const results = [];
  const first = deps.getSetup(setupId);
  if (!first) return { results, stopped: true, error: 'Cenário não encontrado — recarregue a tela.' };

  // Relê as rotinas do banco ANTES de montar qualquer gravação.
  try {
    await deps.reloadRoutines();
  } catch (err) {
    console.error('Futuro: falha ao reler as rotinas:', err);
    return { results, stopped: true, error: 'Não consegui reler as rotinas agora. Nada foi aplicado. Verifique a internet e tente de novo.' };
  }

  const titles = new Map(previewSetup(first, deps.getRoutines(), deps.getPlatforms()).items.map(i => [i.id, i.title]));

  for (const item of orderItemsForApply(first.items)) {
    const current = deps.getSetup(setupId) || first;
    if (current.applied && current.applied[item.id]) continue; // já feito
    const title = titles.get(item.id) || 'Mudança';
    const op = buildApplyOp(current, item, deps.getRoutines(), deps.getPlatforms());
    if (!op.ok) {
      results.push({ id: item.id, title, status: 'error', text: op.error });
      return { results, stopped: true };
    }

    let info = { routineId: op.routineId || null, note: op.type === 'noop' ? op.note : '' };
    if (op.type === 'save') {
      const r = await deps.saveRoutine(deps.uid, op.routine);
      if (!r.ok) {
        results.push({ id: item.id, title, status: 'error', text: r.error });
        return { results, stopped: true };
      }
      info = { routineId: r.id, note: 'gravado' };
    } else if (op.type === 'delete') {
      const r = await deps.deleteRoutine(deps.uid, op.routineId);
      if (!r.ok) {
        results.push({ id: item.id, title, status: 'error', text: r.error });
        return { results, stopped: true };
      }
      info = { routineId: op.routineId, note: r.archived ? 'grupo encerrado guardado' : 'rotina excluída' };
    }

    const m = await deps.markItemApplied(deps.uid, setupId, item.id, info);
    if (!m.ok) {
      results.push({
        id: item.id, title, status: 'warn',
        text: 'A mudança foi aplicada, mas não consegui registrar o passo. Reabra o cenário e aplique de novo: o app reconhece o que já existe e não duplica nada.'
      });
      return { results, stopped: true };
    }
    results.push({ id: item.id, title, status: op.type === 'noop' ? 'noop' : 'ok', text: op.type === 'noop' ? `nada a fazer (${op.note})` : 'aplicado' });
  }
  return { results, stopped: false };
}

// ---------- montagem / ciclo de vida ----------

export function mountFuturo(root) {
  unmountFuturo();
  rootEl = root;
  mounted = true;
  detailId = null;
  if (draft && draftUid !== state.currentUid) { draft = null; draftSnap = ''; }
  renderSkeleton();
  loadData(false);
}

export function unmountFuturo() {
  loadToken++;
  mounted = false;
  rootEl = null;
}

export function refreshFuturo() {
  if (!mounted || loadStatus !== 'ok' || busy) return;
  renderAll();
}

function renderSkeleton() {
  rootEl.replaceChildren();
  const shell = el('section', 'card-shell graficos-section');
  shell.appendChild(el('h2', 'section-heading', '🔮 Futuro'));
  shell.appendChild(el('p', 'graficos-note', 'Monte agora, com calma, como os grupos e as rotinas vão ficar numa data futura. Nada muda sozinho: na data você confere a prévia e toca em Aplicar.'));
  shell.appendChild(el('div', 'ft-status'));
  shell.appendChild(el('div', 'ft-body'));
  rootEl.appendChild(shell);
}

function setStatus(text, withRetry) {
  const box = q('.ft-status');
  if (!box) return;
  box.replaceChildren();
  if (!text) return;
  box.appendChild(el('p', withRetry ? 'graficos-note ft-warn' : 'graficos-note', text));
  if (withRetry) box.appendChild(button('Tentar de novo', 'bet-manage-btn plan-btn-inline', () => loadData(true)));
}

async function loadData(force) {
  const token = ++loadToken;
  loadStatus = 'loading';
  setStatus('Carregando…', false);
  const uid = state.currentUid;
  try {
    if (!uid) throw new Error('Nenhum usuário logado.');
    const t = todayKey();
    const jobs = [];
    if (force || !isRoutinesLoaded(uid)) jobs.push(loadRoutineData(uid, addDaysKey(t, -ROUTINE_HISTORY_DAYS), t));
    if (force || !isFutureSetupsLoaded(uid)) jobs.push(loadFutureSetups(uid));
    await Promise.all(jobs);
    if (token !== loadToken || !mounted) return;
    loadStatus = 'ok';
    setStatus('', false);
    renderAll();
  } catch (err) {
    if (token !== loadToken || !mounted) return;
    console.error('Futuro: falha ao carregar:', err);
    loadStatus = 'error';
    setStatus('Não foi possível carregar o Futuro agora. Nada foi alterado. Verifique a internet.', true);
    const body = q('.ft-body');
    if (body) body.replaceChildren();
  }
}

function renderAll() {
  const body = q('.ft-body');
  if (!body) return;
  body.replaceChildren();
  if (draft) renderEditor(body);
  else if (detailId) renderDetail(body);
  else renderList(body);
}

// ---------- lista ----------

function statusBadge(s, t) {
  if (s.status === 'applied') return el('span', 'ft-badge ft-badge-done', '✅ Aplicado');
  if (s.status === 'partial') return el('span', 'ft-badge ft-badge-warn', '⚠️ Parcial');
  if (isSetupDue(s, t)) return el('span', 'ft-badge ft-badge-due', '🔔 Pronto pra aplicar');
  return el('span', 'ft-badge', '🗓 Agendado');
}

function renderList(body) {
  const t = todayKey();
  const setups = getFutureSetups();
  const invalid = getInvalidFutureSetupCount();
  if (invalid > 0) body.appendChild(note(`⚠️ ${invalid} cenário(s) com dados inválidos foram ignorados.`, true));

  setups.filter(s => isSetupDue(s, t)).forEach(s => {
    const b = el('div', 'ft-banner');
    b.appendChild(el('span', 'ft-banner-text', `🔔 “${s.name}” já pode ser aplicado (vale desde ${fmtDay(s.effectiveFrom)}).`));
    b.appendChild(button('Abrir', 'btn-confirm ft-btn', () => { detailId = s.id; renderAll(); }));
    body.appendChild(b);
  });

  body.appendChild(button('➕ Novo cenário', 'btn-confirm rt-cta', () => startDraft(null)));
  if (!setups.length) {
    body.appendChild(note('Nenhum cenário ainda. Exemplo: “Janeiro 2027” — mudar quem fica em cada grupo a partir de 01/01.', false));
    return;
  }
  setups.forEach(s => body.appendChild(renderSetupCard(s, t)));
}

function renderSetupCard(s, t) {
  const card = el('div', 'ft-card');
  const head = el('div', 'ft-card-head');
  head.appendChild(el('strong', 'ft-card-title', s.name));
  head.appendChild(statusBadge(s, t));
  card.appendChild(head);
  card.appendChild(el('p', 'plan-hint', `Vale a partir de ${fmtDay(s.effectiveFrom)} · ${s.items.length} mudança(s)`));
  const actions = el('div', 'ft-actions');
  actions.appendChild(button('Abrir', 'bet-manage-btn plan-btn-inline', () => { detailId = s.id; renderAll(); }));
  if (Object.keys(s.applied || {}).length === 0) actions.appendChild(button('Editar', 'bet-manage-btn plan-btn-inline', () => startDraft(s)));
  actions.appendChild(button('Excluir', 'btn-remove-modal', () => onDelete(s)));
  card.appendChild(actions);
  return card;
}

async function onDelete(s) {
  if (busy) return;
  const ok = await showAppConfirm(`Excluir o cenário “${s.name}”? As rotinas que ele já tiver mudado não voltam atrás.`);
  if (!ok) return;
  busy = true;
  let r;
  try { r = await deleteFutureSetup(state.currentUid, s.id); } finally { busy = false; }
  if (!r.ok) { await showAppAlert(r.error); return; }
  if (detailId === s.id) detailId = null;
  if (mounted) renderAll();
}

// ---------- editor ----------

function startDraft(s) {
  draftUid = state.currentUid;
  draft = s
    ? { id: s.id, name: s.name, effectiveFrom: s.effectiveFrom, items: JSON.parse(JSON.stringify(s.items)) }
    : { id: null, name: '', effectiveFrom: '', items: [] };
  draftSnap = JSON.stringify(draft);
  renderAll();
}

async function cancelDraft() {
  if (JSON.stringify(draft) !== draftSnap) {
    const ok = await showAppConfirm('Descartar as alterações deste cenário?');
    if (!ok) return;
  }
  draft = null;
  draftSnap = '';
  if (mounted) renderAll();
}

function field(label, control, hint) {
  const f = el('div', 'plan-field');
  f.appendChild(el('span', 'plan-label', label));
  f.appendChild(control);
  if (hint) f.appendChild(el('p', 'plan-hint', hint));
  return f;
}

function renderEditor(body) {
  body.appendChild(el('h3', 'ft-subtitle', draft.id ? 'Editar cenário' : 'Novo cenário'));

  const nameInput = el('input', 'plan-input');
  nameInput.type = 'text';
  nameInput.maxLength = FUTURE_NAME_MAX;
  nameInput.placeholder = 'Ex.: Janeiro 2027';
  nameInput.value = draft.name;
  nameInput.addEventListener('input', () => { draft.name = nameInput.value; });
  body.appendChild(field('Nome do cenário', nameInput));

  const dateInput = el('input', 'plan-input');
  dateInput.type = 'date';
  dateInput.min = todayKey();
  dateInput.value = draft.effectiveFrom;
  dateInput.addEventListener('change', () => { draft.effectiveFrom = dateInput.value; });
  body.appendChild(field('Vale a partir de', dateInput, 'Só dá pra aplicar a partir desta data. Quem entra num grupo conta a partir dela; quem sai conta até o dia anterior.'));

  const items = el('div', 'ft-items');
  draft.items.forEach((it, i) => items.appendChild(renderItemEditor(it, i)));
  body.appendChild(items);

  const add = el('div', 'plan-chips');
  FUTURE_KINDS.forEach(k => add.appendChild(button(`${k.emoji} ${k.label}`, 'plan-chip', () => {
    draft.items.push(k.id === 'new'
      ? { id: newItemId(), kind: 'new', cloneFromRoutineId: '', name: '', platformIds: [] }
      : k.id === 'edit'
        ? { id: newItemId(), kind: 'edit', routineId: '', platformIds: [] }
        : { id: newItemId(), kind: 'end', routineId: '' });
    renderAll();
  })));
  body.appendChild(el('span', 'plan-label', 'Adicionar mudança'));
  body.appendChild(add);

  const actions = el('div', 'ft-actions');
  const saveBtn = button('Salvar cenário', 'btn-confirm rt-cta', onSaveDraft);
  saveBtn.disabled = busy;
  actions.appendChild(saveBtn);
  actions.appendChild(button('Cancelar', 'bet-manage-btn plan-btn-inline', cancelDraft));
  body.appendChild(actions);
}

function opt(value, label) {
  const o = document.createElement('option');
  o.value = value;
  o.textContent = label;
  return o;
}

function routineSelect(value, onChange) {
  const sel = el('select', 'plan-input');
  sel.appendChild(opt('', 'Escolha o grupo…'));
  getRoutines().forEach(r => {
    sel.appendChild(opt(r.id, `${r.emoji ? `${r.emoji} ` : ''}${r.name} · ${actionLabel(r.action)} · ${(r.platformIds || []).length} plat.`));
  });
  sel.value = value || '';
  sel.addEventListener('change', () => onChange(sel.value));
  return sel;
}

function renderItemEditor(it, i) {
  const k = FUTURE_KINDS.find(x => x.id === it.kind);
  const box = el('div', 'ft-item');
  const head = el('div', 'ft-item-head');
  head.appendChild(el('strong', 'ft-item-title', `${k.emoji} ${i + 1}. ${k.label}`));
  head.appendChild(button('✖', 'btn-remove-modal ft-x', () => { draft.items.splice(i, 1); renderAll(); }));
  box.appendChild(head);

  if (it.kind === 'edit') {
    box.appendChild(field('Grupo', routineSelect(it.routineId, v => {
      it.routineId = v;
      const r = getRoutines().find(x => x.id === v);
      it.platformIds = r ? (r.platformIds || []).slice() : [];
      renderAll();
    })));
    const r = getRoutines().find(x => x.id === it.routineId);
    if (r) {
      box.appendChild(el('p', 'plan-hint', 'Marque quem fica no grupo nessa data. O resto da rotina (agenda, mínimos…) não muda.'));
      box.appendChild(renderPicker(it, new Set(r.platformIds || [])));
    }
  } else if (it.kind === 'new') {
    box.appendChild(field('Copiar de (grupo modelo)', routineSelect(it.cloneFromRoutineId, v => { it.cloneFromRoutineId = v; renderAll(); }), 'Ação, agenda e mínimos vêm do modelo; nome e plataformas são seus.'));
    const nameInput = el('input', 'plan-input');
    nameInput.type = 'text';
    nameInput.maxLength = FUTURE_NAME_MAX;
    nameInput.placeholder = 'Nome do grupo novo';
    nameInput.value = it.name || '';
    nameInput.addEventListener('input', () => { it.name = nameInput.value; });
    box.appendChild(field('Nome do grupo novo', nameInput));
    box.appendChild(renderPicker(it, null));
  } else {
    box.appendChild(field('Grupo a encerrar', routineSelect(it.routineId, v => { it.routineId = v; renderAll(); }),
      'Se o grupo participa da competição 🏆, ele vira grupo encerrado e o histórico fica. Senão, a rotina é excluída.'));
  }
  return box;
}

function renderPicker(it, currentMembers) {
  const wrap = el('div', 'ft-picker');
  const selected = new Set(it.platformIds || []);
  const search = el('input', 'plan-input');
  search.type = 'search';
  search.placeholder = 'Buscar plataforma…';
  search.setAttribute('aria-label', 'Buscar plataforma');
  const counter = el('span', 'plan-hint ft-counter');
  const list = el('div', 'ft-picker-list');
  const rows = [];

  const sync = () => {
    it.platformIds = [...selected];
    counter.textContent = `${selected.size} marcada(s)`;
  };

  platformsSorted().forEach(p => {
    const label = el('label', 'ft-pick');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = selected.has(p.id);
    cb.addEventListener('change', () => {
      if (cb.checked) selected.add(p.id); else selected.delete(p.id);
      sync();
    });
    label.appendChild(cb);
    label.appendChild(el('span', 'ft-pick-name', String(p.name)));
    if (currentMembers && currentMembers.has(p.id)) label.appendChild(el('span', 'plan-hint ft-pick-tag', 'hoje no grupo'));
    list.appendChild(label);
    rows.push({ label, cb, id: p.id, name: String(p.name).toLowerCase() });
  });

  search.addEventListener('input', () => {
    const t = search.value.trim().toLowerCase();
    rows.forEach(r => r.label.classList.toggle('app-hidden', !!t && !r.name.includes(t)));
  });

  const tools = el('div', 'ft-picker-tools');
  tools.appendChild(counter);
  tools.appendChild(button('Marcar visíveis', 'bet-manage-btn plan-btn-inline', () => {
    rows.forEach(r => { if (!r.label.classList.contains('app-hidden')) { r.cb.checked = true; selected.add(r.id); } });
    sync();
  }));
  tools.appendChild(button('Limpar', 'bet-manage-btn plan-btn-inline', () => {
    rows.forEach(r => { r.cb.checked = false; });
    selected.clear();
    sync();
  }));

  wrap.appendChild(search);
  wrap.appendChild(tools);
  wrap.appendChild(list);
  sync();
  return wrap;
}

async function onSaveDraft() {
  if (busy || !draft) return;
  const setup = { id: draft.id || undefined, name: draft.name, effectiveFrom: draft.effectiveFrom, items: draft.items, applied: {} };
  const check = validateFutureSetup(setup);
  if (!check.ok) { await showAppAlert(check.error); return; }
  if (setup.effectiveFrom < todayKey()) { await showAppAlert('A data precisa ser hoje ou uma data futura.'); return; }
  busy = true;
  let r;
  try { r = await saveFutureSetup(state.currentUid, setup); } finally { busy = false; }
  if (!r.ok) { await showAppAlert(r.error); return; }
  draft = null;
  draftSnap = '';
  detailId = r.id;
  if (mounted) renderAll();
}

// ---------- detalhe: prévia e aplicar ----------

function renderDetail(body) {
  const setup = getFutureSetup(detailId);
  if (!setup) { detailId = null; renderList(body); return; }
  const t = todayKey();
  const preview = previewSetup(setup, getRoutines(), state.platforms || []);
  const byId = new Map(preview.items.map(i => [i.id, i]));
  const anyApplied = Object.keys(setup.applied || {}).length > 0;

  body.appendChild(button('← Voltar', 'bet-manage-btn plan-btn-inline', () => { detailId = null; renderAll(); }));
  const head = el('div', 'ft-card-head');
  head.appendChild(el('h3', 'ft-subtitle', setup.name));
  head.appendChild(statusBadge(setup, t));
  body.appendChild(head);
  body.appendChild(el('p', 'plan-hint', `Vale a partir de ${fmtDay(setup.effectiveFrom)} · ${setup.items.length} mudança(s)`));

  if (lastResult && lastResult.setupId === setup.id) {
    const res = el('div', 'ft-result');
    res.appendChild(el('strong', undefined, 'Resultado da última aplicação'));
    lastResult.lines.forEach(l => res.appendChild(el('p', 'plan-hint ft-line', l)));
    body.appendChild(res);
  }
  preview.warnings.forEach(w => body.appendChild(note(`⚠️ ${w}`, true)));

  orderItemsForApply(setup.items).forEach(item => {
    const p = byId.get(item.id);
    const card = el('div', 'ft-item');
    const h = el('div', 'ft-item-head');
    h.appendChild(el('strong', 'ft-item-title', p.title));
    if (p.done) h.appendChild(el('span', 'ft-badge ft-badge-done', '✅ Aplicado'));
    else if (p.blocked) h.appendChild(el('span', 'ft-badge ft-badge-warn', '⛔ Bloqueado'));
    card.appendChild(h);
    if (p.blocked) card.appendChild(note(p.blocked, true));
    p.lines.forEach(l => card.appendChild(el('p', 'plan-hint ft-line', l)));
    p.warnings.forEach(w => card.appendChild(note(`⚠️ ${w}`, true)));
    body.appendChild(card);
  });

  if (setup.status === 'applied') {
    body.appendChild(note('✅ Tudo aplicado. Agora abra o Planejador e refaça o plano dos grupos que mudaram.', false));
  } else {
    const due = t >= setup.effectiveFrom;
    const blocked = preview.items.some(i => !i.done && i.blocked);
    const apply = button('Aplicar agora', 'btn-confirm rt-cta', () => onApply(setup.id));
    apply.disabled = busy || !due || blocked;
    body.appendChild(apply);
    if (!due) body.appendChild(note(`Liberado a partir de ${fmtDay(setup.effectiveFrom)}.`, false));
    else if (blocked) body.appendChild(note(anyApplied
      ? 'Há mudanças bloqueadas (⛔). Este cenário já foi aplicado em parte e não pode ser editado — exclua-o e monte um novo com o que falta.'
      : 'Há mudanças bloqueadas (⛔). Edite o cenário e remova ou corrija o que está bloqueado.', true));
    body.appendChild(note('Cada mudança é gravada uma por vez. Se algo falhar, o app para e você pode tentar de novo — o que já foi aplicado não se repete.', false));
  }

  const actions = el('div', 'ft-actions');
  if (!anyApplied) actions.appendChild(button('Editar', 'bet-manage-btn plan-btn-inline', () => startDraft(setup)));
  actions.appendChild(button('Excluir', 'btn-remove-modal', () => onDelete(setup)));
  body.appendChild(actions);
}

async function onApply(setupId) {
  if (busy) return;
  const setup = getFutureSetup(setupId);
  if (!setup) return;
  const pending = setup.items.filter(i => !(setup.applied || {})[i.id]).length;
  const ok = await showAppConfirm(`Aplicar “${setup.name}” agora? ${pending} mudança(s) serão gravadas nas rotinas, uma por vez. Se algo falhar, o app para e você pode tentar de novo.`);
  if (!ok) return;

  busy = true;
  if (mounted) renderAll();
  const uid = state.currentUid;
  let out;
  try {
    out = await runApply(setupId, {
      uid,
      getSetup: getFutureSetup,
      getRoutines,
      getPlatforms: () => state.platforms || [],
      saveRoutine,
      deleteRoutine,
      markItemApplied,
      reloadRoutines: () => { const t = todayKey(); return loadRoutineData(uid, addDaysKey(t, -ROUTINE_HISTORY_DAYS), t); }
    });
  } catch (err) {
    console.error('Futuro: erro inesperado ao aplicar:', err);
    out = { results: [], stopped: true, error: 'Erro inesperado ao aplicar. Confira o cenário e tente de novo — o que já foi aplicado não se repete.' };
  } finally {
    busy = false;
  }

  const icon = { ok: '✅', noop: '➖', warn: '⚠️', error: '⛔' };
  const lines = out.results.map(r => `${icon[r.status] || '•'} ${r.title}: ${r.text}`);
  if (out.error) lines.push(`⛔ ${out.error}`);
  lines.push(out.stopped
    ? 'O app parou aqui. Resolva o que está acima e toque em Aplicar de novo.'
    : 'Pronto! Agora abra o Planejador e refaça o plano dos grupos que mudaram.');
  lastResult = { setupId, lines };
  await showAppAlert(out.stopped
    ? 'O app parou antes de terminar. O resumo está na tela — resolva o que apareceu e toque em Aplicar de novo.'
    : 'Pronto! O resumo está na tela. Agora abra o Planejador e refaça o plano dos grupos que mudaram.');
  if (mounted) renderAll();
}
