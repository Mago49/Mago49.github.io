// === 🔮 FUTURO — lógica pura (Sub-entrega 48) ===
// Cenários agendados de GRUPOS/ROTINAS: o usuário monta hoje a nova
// organização (quem muda de grupo, grupos novos, grupos que acabam) e ela
// só é aplicada quando ele tocar em "Aplicar", a partir da data escolhida.
//
// Este arquivo NUNCA grava nada e não importa store, tela nem banco:
// recebe rotinas e plataformas e devolve prévias e "operações" (o que
// gravar). Quem grava é ui-futuro.js, passo a passo, pelo routine-store.js
// (saveRoutine / deleteRoutine — as mesmas gravações da tela de Rotinas).
//
// Documento (users/{uid}/futureSetups/{fid}) — ver future-setup-store.js:
//   { name, effectiveFrom 'AAAA-MM-DD', status, items[], applied{}, ... }
//   item 'edit': { id, kind:'edit', routineId, platformIds[] }
//        troca só os MEMBROS de um grupo que já existe (o resto da rotina é
//        lido na hora de aplicar — nada é sobrescrito).
//   item 'new':  { id, kind:'new', cloneFromRoutineId, name, platformIds[] }
//        grupo novo, copiando ação, agenda e mínimos de uma rotina modelo.
//   item 'end':  { id, kind:'end', routineId }
//        encerra o grupo (rotina 🏆 vira grupo encerrado; histórico fica).
//   applied: { [itemId]: { at, routineId, note } } — o que já foi aplicado.
//
// Aplicar é IDEMPOTENTE: 'edit' que já está igual e 'end' de rotina que
// não existe mais viram "nada a fazer"; 'new' com o mesmo nome e as mesmas
// plataformas é reconhecido como já criado (evita grupo duplicado se a
// gravação deu certo mas o registro do passo falhou).
// ORDEM de aplicação: orderItemsForApply — 1º mudar membros, 2º criar
// grupos novos, 3º encerrar (um grupo novo pode copiar um grupo que o
// mesmo cenário encerra).

import {
  addDaysKey, applyMemberChanges, getMemberPeriods, diffMembers, validateRoutine,
  routineCompetes, ROUTINE_ACTIONS
} from './routine-logic.js';

export const FUTURE_NAME_MAX = 40;
export const FUTURE_ITEMS_MAX = 40;
export const FUTURE_PLATFORMS_MAX = 300;

export const FUTURE_KINDS = Object.freeze([
  { id: 'edit', label: 'Mudar membros de um grupo', emoji: '🔀' },
  { id: 'new', label: 'Grupo novo (copiando um existente)', emoji: '🆕' },
  { id: 'end', label: 'Encerrar um grupo', emoji: '🏁' }
]);

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** 'AAAA-MM-DD' de verdade (rejeita 2027-02-31). */
export function isDayKey(k) {
  if (typeof k !== 'string' || !DAY_RE.test(k)) return false;
  const [y, m, d] = k.split('-').map(Number);
  const dt = new Date(y, m - 1, d, 12);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

export function newItemId() {
  return `fi${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

function isSafeKey(id) {
  return typeof id === 'string' && id.length > 0 && id.length <= 100 && !id.includes('/') && id !== '.' && id !== '..';
}

function cleanIds(list) {
  return [...new Set((Array.isArray(list) ? list : []).map(x => String(x)).filter(isSafeKey))];
}

function kindOf(id) {
  return FUTURE_KINDS.find(k => k.id === id) || null;
}

// ---------- validação e limpeza ----------

export function validateFutureSetup(s) {
  if (!s || typeof s !== 'object') return { ok: false, error: 'Cenário inválido.' };
  const name = typeof s.name === 'string' ? s.name.trim() : '';
  if (!name) return { ok: false, error: 'Dê um nome ao cenário.' };
  if (name.length > FUTURE_NAME_MAX) return { ok: false, error: `Nome muito longo (máx. ${FUTURE_NAME_MAX}).` };
  if (!isDayKey(s.effectiveFrom)) return { ok: false, error: 'Escolha a data em que o cenário passa a valer.' };
  if (!Array.isArray(s.items) || s.items.length === 0) return { ok: false, error: 'Adicione pelo menos uma mudança.' };
  if (s.items.length > FUTURE_ITEMS_MAX) return { ok: false, error: `Mudanças demais (máx. ${FUTURE_ITEMS_MAX}).` };

  const ids = new Set();
  const touched = new Set();
  const newNames = new Set();
  for (let i = 0; i < s.items.length; i++) {
    const it = s.items[i];
    const where = `Mudança ${i + 1}`;
    if (!it || typeof it !== 'object') return { ok: false, error: `${where}: inválida.` };
    if (!isSafeKey(it.id) || it.id.length > 40) return { ok: false, error: `${where}: identificador inválido.` };
    if (ids.has(it.id)) return { ok: false, error: `${where}: identificador repetido.` };
    ids.add(it.id);
    if (!kindOf(it.kind)) return { ok: false, error: `${where}: tipo inválido.` };

    if (it.kind === 'edit' || it.kind === 'end') {
      if (!isSafeKey(it.routineId)) return { ok: false, error: `${where}: escolha o grupo.` };
      if (touched.has(it.routineId)) return { ok: false, error: `${where}: esse grupo já tem outra mudança neste cenário.` };
      touched.add(it.routineId);
    }
    if (it.kind === 'edit' || it.kind === 'new') {
      const pids = cleanIds(it.platformIds);
      if (pids.length === 0) return { ok: false, error: `${where}: escolha pelo menos uma plataforma.` };
      if (pids.length > FUTURE_PLATFORMS_MAX) return { ok: false, error: `${where}: plataformas demais.` };
    }
    if (it.kind === 'new') {
      if (!isSafeKey(it.cloneFromRoutineId)) return { ok: false, error: `${where}: escolha o grupo modelo.` };
      const n = typeof it.name === 'string' ? it.name.trim() : '';
      if (!n) return { ok: false, error: `${where}: dê um nome ao grupo novo.` };
      if (n.length > FUTURE_NAME_MAX) return { ok: false, error: `${where}: nome muito longo (máx. ${FUTURE_NAME_MAX}).` };
      if (newNames.has(n.toLowerCase())) return { ok: false, error: `${where}: já existe outro grupo novo com esse nome neste cenário.` };
      newNames.add(n.toLowerCase());
    }
  }
  if (s.applied !== undefined && s.applied !== null) {
    if (typeof s.applied !== 'object' || Array.isArray(s.applied)) return { ok: false, error: 'Registro de aplicação inválido.' };
    for (const key of Object.keys(s.applied)) {
      if (!ids.has(key)) return { ok: false, error: 'Registro de aplicação aponta para uma mudança que não existe.' };
    }
  }
  return { ok: true };
}

function cleanItem(it) {
  const base = { id: String(it.id), kind: it.kind };
  if (it.kind === 'edit') return { ...base, routineId: String(it.routineId), platformIds: cleanIds(it.platformIds) };
  if (it.kind === 'end') return { ...base, routineId: String(it.routineId) };
  return {
    ...base,
    cloneFromRoutineId: String(it.cloneFromRoutineId),
    name: String(it.name || '').trim(),
    platformIds: cleanIds(it.platformIds)
  };
}

function cleanApplied(applied, items) {
  const out = {};
  const ids = new Set(items.map(i => i.id));
  Object.entries(applied || {}).forEach(([key, v]) => {
    if (!ids.has(key) || !v || typeof v !== 'object') return;
    out[key] = {
      at: typeof v.at === 'string' ? v.at : '',
      routineId: typeof v.routineId === 'string' ? v.routineId : null,
      note: typeof v.note === 'string' ? v.note.slice(0, 120) : ''
    };
  });
  return out;
}

/** 'pending' (nada aplicado), 'partial' ou 'applied' (tudo). */
export function deriveStatus(items, applied) {
  const list = Array.isArray(items) ? items : [];
  const done = list.filter(i => applied && applied[i.id]).length;
  if (done === 0) return 'pending';
  return done >= list.length ? 'applied' : 'partial';
}

/** Forma gravada (sem createdAt/updatedAt — o store acrescenta). */
export function cleanFutureSetup(s) {
  const items = (s.items || []).map(cleanItem);
  const applied = cleanApplied(s.applied, items);
  return {
    name: String(s.name || '').trim(),
    effectiveFrom: String(s.effectiveFrom),
    status: deriveStatus(items, applied),
    items,
    applied
  };
}

/** Já passou da data e ainda falta aplicar algo. */
export function isSetupDue(setup, todayKey) {
  return !!setup && setup.status !== 'applied' && isDayKey(setup.effectiveFrom) && setup.effectiveFrom <= todayKey;
}

// ---------- prévia (o que vai acontecer) ----------

export function actionLabel(id) {
  const a = ROUTINE_ACTIONS.find(x => x.id === id);
  return a ? `${a.emoji} ${a.label}` : String(id || '');
}

function sameSet(a, b) {
  const x = new Set(a || []);
  const y = new Set(b || []);
  if (x.size !== y.size) return false;
  for (const v of x) if (!y.has(v)) return false;
  return true;
}

const LINES_MAX = 14;

function nameLines(prefix, ids, pname) {
  const lines = ids.slice(0, LINES_MAX).map(id => `${prefix} ${pname(id)}`);
  if (ids.length > LINES_MAX) lines.push(`${prefix} …e mais ${ids.length - LINES_MAX}`);
  return lines;
}

/**
 * @returns {{ items: Array<{id, kind, done, blocked, title, lines[], warnings[]}>, warnings: string[] }}
 */
export function previewSetup(setup, routines, platforms) {
  const platById = new Map((platforms || []).map(p => [p.id, p]));
  const routById = new Map((routines || []).map(r => [r.id, r]));
  const pname = id => (platById.has(id) ? platById.get(id).name : '(excluída)');
  const appliedMap = setup.applied || {};
  const items = [];
  const movedIn = new Set(); // plataformas que entram em grupo de aposta

  // Participação final nos grupos de aposta (pra avisar plataforma em 2).
  const betFinal = new Map();
  (routines || []).forEach(r => { if (r.action === 'bet') betFinal.set(r.id, new Set(r.platformIds || [])); });

  (setup.items || []).forEach((item, idx) => {
    const done = !!appliedMap[item.id];
    const out = { id: item.id, kind: item.kind, done, blocked: '', title: '', lines: [], warnings: [] };

    if (item.kind === 'edit') {
      const r = routById.get(item.routineId);
      if (!r) {
        out.title = 'Grupo que não existe mais';
        out.blocked = done ? '' : 'Esse grupo não existe mais — remova esta mudança.';
      } else {
        out.title = `Membros de “${r.name}”`;
        const next = (item.platformIds || []).filter(id => platById.has(id));
        const dropped = (item.platformIds || []).length - next.length;
        if (dropped > 0) out.warnings.push(`${dropped} plataforma(s) excluída(s) será(ão) ignorada(s).`);
        if (!next.length) {
          out.blocked = done ? '' : 'Nenhuma plataforma válida sobrou neste grupo.';
        } else {
          const { added, removed } = diffMembers(r.platformIds, next);
          if (!added.length && !removed.length) out.lines.push('Sem diferença — o grupo já está assim.');
          out.lines.push(...nameLines('➕', added, pname), ...nameLines('➖', removed, pname));
          if (r.action === 'bet') {
            betFinal.set(r.id, new Set(next));
            added.forEach(id => movedIn.add(id));
          }
        }
      }
    } else if (item.kind === 'new') {
      const model = routById.get(item.cloneFromRoutineId);
      const next = (item.platformIds || []).filter(id => platById.has(id));
      out.title = `Grupo novo “${item.name}”`;
      if (!model) {
        out.blocked = done ? '' : 'O grupo modelo não existe mais — escolha outro.';
      } else {
        out.lines.push(`Modelo: “${model.name}” (${actionLabel(model.action)}; agenda e mínimos copiados).`);
        const dropped = (item.platformIds || []).length - next.length;
        if (dropped > 0) out.warnings.push(`${dropped} plataforma(s) excluída(s) será(ão) ignorada(s).`);
        if (!next.length) out.blocked = done ? '' : 'Nenhuma plataforma válida sobrou neste grupo.';
        else out.lines.push(...nameLines('➕', next, pname));
        if (!done && (routines || []).some(r => r.name === item.name)) {
          out.warnings.push('Já existe uma rotina com esse nome.');
        }
        if (model.action === 'bet' && next.length) {
          betFinal.set(`new:${idx}`, new Set(next));
          next.forEach(id => movedIn.add(id));
        }
      }
    } else if (item.kind === 'end') {
      const r = routById.get(item.routineId);
      if (!r) {
        out.title = 'Grupo que não existe mais';
        out.blocked = done ? '' : 'Esse grupo já não existe — remova esta mudança.';
      } else {
        out.title = `Encerrar “${r.name}”`;
        out.lines.push(`${(r.platformIds || []).length} plataforma(s) saem deste grupo.`);
        out.lines.push(routineCompetes(r)
          ? 'Vira grupo encerrado 🏆 (o histórico da competição fica).'
          : 'A rotina é excluída (o histórico dos dias fica).');
        betFinal.delete(r.id);
      }
    }
    items.push(out);
  });

  const warnings = [];
  // Plataforma em 2+ grupos de aposta no resultado final.
  const count = new Map();
  betFinal.forEach(set => set.forEach(id => count.set(id, (count.get(id) || 0) + 1)));
  const dup = [...count.entries()].filter(([, n]) => n > 1).map(([id]) => pname(id));
  if (dup.length) {
    warnings.push(`Ficam em mais de um grupo de aposta: ${dup.slice(0, 8).join(', ')}${dup.length > 8 ? '…' : ''}. O Planejador trabalha com um grupo por plataforma.`);
  }
  if (movedIn.size) {
    warnings.push(`Os planos de aposta salvos de ${movedIn.size} plataforma(s) que mudam de grupo continuam ligados ao grupo antigo até você refazer o plano no Planejador.`);
  }
  return { items, warnings };
}

// ---------- operações de aplicar ----------

const APPLY_RANK = { edit: 0, new: 1, end: 2 };

/**
 * Ordem segura de aplicação, qualquer que seja a ordem da lista:
 * 1º mudar membros, 2º criar grupos novos (que podem copiar um grupo que
 * só será encerrado no passo seguinte), 3º encerrar. Estável dentro de
 * cada tipo.
 */
export function orderItemsForApply(items) {
  return (items || [])
    .map((item, idx) => ({ item, idx }))
    .sort((a, b) => (APPLY_RANK[a.item.kind] - APPLY_RANK[b.item.kind]) || (a.idx - b.idx))
    .map(x => x.item);
}

/**
 * Transforma UMA mudança numa operação de gravação.
 * @returns {{ok:true, type:'save', routine}
 *         | {ok:true, type:'delete', routineId}
 *         | {ok:true, type:'noop', note}
 *         | {ok:false, error}}
 */
export function buildApplyOp(setup, item, routines, platforms) {
  const platIds = new Set((platforms || []).map(p => p.id));
  const byId = new Map((routines || []).map(r => [r.id, r]));
  const effective = setup.effectiveFrom;
  const dayBefore = addDaysKey(effective, -1);

  if (item.kind === 'edit') {
    const r = byId.get(item.routineId);
    if (!r) return { ok: false, error: 'O grupo não existe mais.' };
    const next = cleanIds(item.platformIds).filter(id => platIds.has(id));
    if (!next.length) return { ok: false, error: 'Nenhuma plataforma válida sobrou neste grupo.' };
    const { added, removed } = diffMembers(r.platformIds, next);
    if (!added.length && !removed.length) return { ok: true, type: 'noop', note: 'já estava assim' };
    const joins = {};
    added.forEach(id => { joins[id] = effective; });
    const leaves = {};
    removed.forEach(id => { leaves[id] = 'keep'; });
    const per = {};
    Object.entries(r.perPlatformMin || {}).forEach(([pid, v]) => { if (next.includes(pid)) per[pid] = v; });
    const candidate = {
      ...r,
      platformIds: next,
      perPlatformMin: per,
      memberPeriods: applyMemberChanges(getMemberPeriods(r), joins, leaves, dayBefore)
    };
    const check = validateRoutine(candidate);
    if (!check.ok) return { ok: false, error: check.error };
    return { ok: true, type: 'save', routine: candidate };
  }

  if (item.kind === 'new') {
    const next = cleanIds(item.platformIds).filter(id => platIds.has(id));
    if (!next.length) return { ok: false, error: 'Nenhuma plataforma válida sobrou neste grupo.' };
    const name = String(item.name || '').trim();
    // Já criado numa tentativa anterior (o modelo pode até já ter sido encerrado).
    const twin = (routines || []).find(r => r.name === name && sameSet(r.platformIds, next));
    if (twin) return { ok: true, type: 'noop', note: 'já existe', routineId: twin.id };
    const model = byId.get(item.cloneFromRoutineId);
    if (!model) return { ok: false, error: 'O grupo modelo não existe mais.' };
    const per = {};
    Object.entries(model.perPlatformMin || {}).forEach(([pid, v]) => { if (next.includes(pid)) per[pid] = v; });
    const candidate = {
      name,
      emoji: model.emoji || '',
      color: model.color,
      notes: model.notes || '',
      action: model.action,
      minMode: model.minMode,
      minValue: model.minValue,
      perPlatformMin: per,
      platformIds: next,
      depositKind: model.depositKind === undefined ? null : model.depositKind,
      schedule: JSON.parse(JSON.stringify(model.schedule || {})),
      competition: next.length >= 2,
      memberPeriods: next.map(platformId => ({ platformId, from: effective, to: null }))
    };
    const check = validateRoutine(candidate);
    if (!check.ok) return { ok: false, error: check.error };
    return { ok: true, type: 'save', routine: candidate };
  }

  if (item.kind === 'end') {
    const r = byId.get(item.routineId);
    if (!r) return { ok: true, type: 'noop', note: 'o grupo já não existe' };
    return { ok: true, type: 'delete', routineId: r.id };
  }

  return { ok: false, error: 'Tipo de mudança desconhecido.' };
}
