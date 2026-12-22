// === 🔮 FUTURO — camada de dados (Sub-entrega 48 · ST-18) ===
//   users/{uid}/futureSetups/{fid}
//     { name, effectiveFrom 'AAAA-MM-DD', status 'pending'|'partial'|'applied',
//       items[], applied{}, createdAt, updatedAt }
// Coleção PRÓPRIA: não toca em platforms, betPlans, planLog nem routineLog.
// Guarda só o RASCUNHO do cenário e o registro do que já foi aplicado; quem
// muda as rotinas de verdade é o routine-store.js (saveRoutine/deleteRoutine),
// chamado pela tela, um passo por vez.
//
// LEITURA estrita (lança em falha): a tela mostra o motivo e "Tentar de
// novo" — nunca grava em cima do que não conseguiu ler.
// GRAVAÇÃO espera o commit; a memória só muda depois (nada de otimista).
// Cenário que já teve algum passo aplicado NÃO é mais editável (o registro
// de aplicação aponta para as mudanças dele); só pode ser excluído.

import { db, collection, doc, getDocs, deleteDoc, writeBatch } from './firebase-init.js';
import { state } from './state.js';
import { validateFutureSetup, cleanFutureSetup, deriveStatus } from './future-setup-logic.js';

let cache = null; // { uid, setups: Map<id, doc>, invalid }

function col(uid) {
  return collection(db, 'users', uid, 'futureSetups');
}

function isSafeId(id) {
  return typeof id === 'string' && id.length > 0 && id.length <= 100 && !id.includes('/');
}

function newSetupId() {
  return `fs${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

function clone(s) {
  return JSON.parse(JSON.stringify(s));
}

/** Lê todos os cenários. LANÇA em falha (quem chama decide). */
export async function loadFutureSetups(uid) {
  if (!uid) throw new Error('Nenhum usuário logado.');
  const snap = await getDocs(col(uid));
  const setups = new Map();
  let invalid = 0;
  snap.docs.forEach(d => {
    const data = d.data() || {};
    const candidate = { ...data, id: d.id };
    if (validateFutureSetup(candidate).ok && typeof data.createdAt === 'string') {
      setups.set(d.id, { ...cleanFutureSetup(candidate), id: d.id, createdAt: data.createdAt, updatedAt: data.updatedAt || data.createdAt });
    } else {
      invalid++;
      console.error(`Cenário futuro "${d.id}" ignorado (dados inválidos).`);
    }
  });
  if (state.currentUid !== uid) throw new Error('A sessão mudou durante a leitura.');
  cache = { uid, setups, invalid };
  return cache;
}

export function isFutureSetupsLoaded(uid = state.currentUid) {
  return !!cache && cache.uid === uid;
}

export function getInvalidFutureSetupCount() {
  return cache ? cache.invalid : 0;
}

/** Cópias (a tela nunca mexe no cache direto), da data mais próxima pra mais distante. */
export function getFutureSetups() {
  if (!cache) return [];
  return [...cache.setups.values()]
    .map(clone)
    .sort((a, b) => String(a.effectiveFrom).localeCompare(String(b.effectiveFrom)) || String(a.name).localeCompare(String(b.name), 'pt-BR', { numeric: true }));
}

export function getFutureSetup(id) {
  const s = cache ? cache.setups.get(id) : null;
  return s ? clone(s) : null;
}

/**
 * Cria (sem setup.id) ou atualiza (com setup.id) um cenário AINDA NÃO aplicado.
 * @returns {Promise<{ok:true,id:string}|{ok:false,error:string}>}
 */
export async function saveFutureSetup(uid, setup) {
  if (!uid) return { ok: false, error: 'Nenhum usuário logado.' };
  if (!isFutureSetupsLoaded(uid)) return { ok: false, error: 'Os cenários ainda não foram carregados — recarregue a tela.' };
  const check = validateFutureSetup(setup);
  if (!check.ok) return check;

  const isUpdate = !!setup.id;
  if (isUpdate && !isSafeId(setup.id)) return { ok: false, error: 'Cenário inválido.' };
  const previous = isUpdate ? cache.setups.get(setup.id) : null;
  if (isUpdate && !previous) return { ok: false, error: 'Cenário não encontrado — recarregue a tela antes de editar.' };
  if (previous && Object.keys(previous.applied || {}).length > 0) {
    return { ok: false, error: 'Este cenário já foi aplicado (em parte ou todo) — não dá mais pra editar. Você pode excluí-lo.' };
  }

  const id = isUpdate ? setup.id : newSetupId();
  const nowIso = new Date().toISOString();
  // Cenário editável nunca tem passos aplicados: o registro começa vazio.
  const data = { ...cleanFutureSetup({ ...setup, applied: {} }), createdAt: previous ? previous.createdAt : nowIso, updatedAt: nowIso };

  try {
    const batch = writeBatch(db);
    batch.set(doc(col(uid), id), data);
    await batch.commit();
  } catch (err) {
    console.error('Erro ao salvar cenário futuro:', err);
    return { ok: false, error: 'Não foi possível salvar o cenário no banco de dados. Nada mudou. Verifique a internet e tente de novo.' };
  }
  if (!cache || cache.uid !== uid) return { ok: false, error: 'A sessão mudou durante a gravação — recarregue a página.' };
  cache.setups.set(id, { ...data, id });
  return { ok: true, id };
}

/**
 * Registra que UMA mudança foi aplicada (ou reconhecida como já feita).
 * Regrava o documento inteiro com o registro novo; não altera as mudanças.
 */
export async function markItemApplied(uid, setupId, itemId, info = {}) {
  if (!uid) return { ok: false, error: 'Nenhum usuário logado.' };
  if (!isFutureSetupsLoaded(uid)) return { ok: false, error: 'Os cenários ainda não foram carregados — recarregue a tela.' };
  if (!isSafeId(setupId)) return { ok: false, error: 'Cenário inválido.' };
  const previous = cache.setups.get(setupId);
  if (!previous) return { ok: false, error: 'Cenário não encontrado — recarregue a tela.' };
  if (!previous.items.some(i => i.id === itemId)) return { ok: false, error: 'Mudança não encontrada neste cenário.' };

  const nowIso = new Date().toISOString();
  const applied = {
    ...(previous.applied || {}),
    [itemId]: {
      at: nowIso,
      routineId: typeof info.routineId === 'string' ? info.routineId : null,
      note: typeof info.note === 'string' ? info.note.slice(0, 120) : ''
    }
  };
  const data = {
    name: previous.name,
    effectiveFrom: previous.effectiveFrom,
    status: deriveStatus(previous.items, applied),
    items: clone(previous.items),
    applied,
    createdAt: previous.createdAt,
    updatedAt: nowIso
  };
  if (!validateFutureSetup(data).ok) return { ok: false, error: 'Registro de aplicação inválido.' };

  try {
    const batch = writeBatch(db);
    batch.set(doc(col(uid), setupId), data);
    await batch.commit();
  } catch (err) {
    console.error('Erro ao registrar passo aplicado:', err);
    return { ok: false, error: 'Não foi possível registrar o passo no banco de dados.' };
  }
  if (!cache || cache.uid !== uid) return { ok: false, error: 'A sessão mudou durante a gravação — recarregue a página.' };
  cache.setups.set(setupId, { ...data, id: setupId });
  return { ok: true, status: data.status };
}

/** Exclui só o cenário (as rotinas que ele já mudou NÃO voltam atrás). */
export async function deleteFutureSetup(uid, id) {
  if (!uid) return { ok: false, error: 'Nenhum usuário logado.' };
  if (!isFutureSetupsLoaded(uid)) return { ok: false, error: 'Os cenários ainda não foram carregados — recarregue a tela.' };
  if (!isSafeId(id)) return { ok: false, error: 'Cenário inválido.' };
  try {
    await deleteDoc(doc(col(uid), id));
  } catch (err) {
    console.error('Erro ao excluir cenário futuro:', err);
    return { ok: false, error: 'Não foi possível excluir o cenário. Nada mudou. Verifique a internet e tente de novo.' };
  }
  if (!cache || cache.uid !== uid) return { ok: false, error: 'A sessão mudou durante a gravação — recarregue a página.' };
  cache.setups.delete(id);
  return { ok: true };
}
