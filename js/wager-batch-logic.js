// === TOTAL APOSTADO EM LOTE — lógica pura (Sub-entrega 49) ===
// Atualiza a REFERÊNCIA do total apostado de várias plataformas de uma vez,
// com UMA data e hora para todas. Cada referência é exatamente a mesma
// que o formulário individual cria (buildWagerAnchor / addWagerAnchor de
// wager-total-logic.js): só ACRESCENTA uma entrada em wagerAnchors.
//
// Este arquivo NÃO importa banco, tela nem store. Quem grava é o chamador,
// pela função `save` injetada em executeWagerBatch (ui-wager-batch.js usa
// savePlatformConfirmed, que espera o banco confirmar cada plataforma).
//
// Texto aceito (uma plataforma por linha):
//     A73  12.345,67        A73: R$ 12.345,67        A73;12345,67
//     A73 = 12345.67        (separadores: espaço, tab, : ; = | -)
//   - Linhas vazias e linhas começando com # ou // são ignoradas.
//   - Só o nome da plataforma (sem valor) = linha ignorada (serve pro modelo
//     "Preencher com todas as plataformas": quem ficar sem valor não muda).
//   - Nome casado sem diferenciar maiúsculas, acentos, espaços e símbolos.
//
// Situações da prévia:
//   ok    — vai criar a referência.
//   warn  — vai criar, mas confira: referência mais recente já existe (entra
//           só no histórico), diferença grande ou semana antiga dividida.
//   error — NÃO grava (nome não achado/ambíguo, valor inválido, repetida no
//           texto, já existe referência nesse minuto, limite de referências…).
//   skip  — só o nome, sem valor.

import {
  buildWagerAnchor, addWagerAnchor, computeWagerTotal, getSortedAnchors,
  resolveAnchorInstant
} from './wager-total-logic.js';

// "Diferença grande" = pelo menos 20% E pelo menos R$ 50 em relação ao total atual.
export const DIFF_WARN_RATIO = 0.2;
export const DIFF_WARN_ABS = 50;

const LINE_RE = /^(.*?)[\s:;=|\u2013\u2014-]*(?:R\$\s*)?(\d[\d.,]*)\s*$/;

export function normalizeName(s) {
  return String(s === undefined || s === null ? '' : s)
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

const money = v => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const moneyText = v => (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Modelo pra preencher: "NOME: valor" em ordem alfabética, já com o TOTAL ATUAL
 * de cada plataforma que tem referência (quem nunca teve referência fica só
 * com "NOME: " pra digitar). Linha deixada como veio = sem mudança: não vira
 * referência nova (ver planWagerBatch).
 */
export function buildWagerBatchTemplate(platforms, refDate = new Date()) {
  return [...(platforms || [])]
    .sort((a, b) => String(a.name).localeCompare(String(b.name), 'pt-BR', { numeric: true }))
    .map(p => {
      const hasRef = getSortedAnchors(p).length > 0;
      return `${p.name}: ${hasRef ? moneyText(computeWagerTotal(p, refDate).total) : ''}`;
    })
    .join('\n');
}

/**
 * Lê o texto e monta a prévia (NÃO grava, NÃO altera as plataformas).
 * @returns {{ok:false,error:string} | {ok:true, localDateTime, refDate, items[], toSave[], counts, untouched[]}}
 */
export function planWagerBatch(platforms, text, localDateTime, refDate = new Date()) {
  const instant = resolveAnchorInstant(localDateTime, refDate);
  if (!instant.ok) return { ok: false, error: instant.error };

  const list = platforms || [];
  const byNorm = new Map();
  list.forEach(p => {
    const k = normalizeName(p.name);
    if (!k) return;
    if (!byNorm.has(k)) byNorm.set(k, []);
    byNorm.get(k).push(p);
  });

  const items = [];
  const perPlatform = new Map(); // id -> quantas linhas
  String(text || '').split(/\r?\n/).forEach((raw, idx) => {
    const line = raw.trim();
    if (!line || line.startsWith('#') || line.startsWith('//')) return;
    const base = { lineNo: idx + 1, text: line, platformId: null, name: '', rawValue: '', status: 'error', messages: [], entry: null, current: null, next: null, diff: null };

    // Só o nome (sem valor): ignorada.
    const asName = byNorm.get(normalizeName(line));
    if (asName) {
      items.push({ ...base, status: 'skip', name: asName[0].name, messages: ['Sem valor — esta plataforma não muda.'] });
      return;
    }

    const m = LINE_RE.exec(line);
    if (!m) { items.push({ ...base, messages: ['Não entendi a linha (esperado: NOME valor).'] }); return; }
    const nameRaw = m[1].trim();
    if (!normalizeName(nameRaw)) { items.push({ ...base, rawValue: m[2], messages: ['Faltou o nome da plataforma.'] }); return; }

    const found = byNorm.get(normalizeName(nameRaw)) || [];
    if (found.length === 0) { items.push({ ...base, name: nameRaw, rawValue: m[2], messages: [`Plataforma “${nameRaw}” não encontrada.`] }); return; }
    if (found.length > 1) { items.push({ ...base, name: nameRaw, rawValue: m[2], messages: [`Mais de uma plataforma casa com “${nameRaw}” — não dá pra saber qual.`] }); return; }

    const platform = found[0];
    perPlatform.set(platform.id, (perPlatform.get(platform.id) || 0) + 1);
    items.push({ ...base, platformId: platform.id, name: platform.name, rawValue: m[2], status: 'pending' });
  });

  const platById = new Map(list.map(p => [p.id, p]));
  items.forEach(item => {
    if (item.status !== 'pending') return;
    if (perPlatform.get(item.platformId) > 1) {
      item.status = 'error';
      item.messages.push('Aparece mais de uma vez no texto — corrija pra ficar uma linha só.');
      return;
    }
    const platform = platById.get(item.platformId);
    const built = buildWagerAnchor(platform, { localDateTime, rawValue: item.rawValue }, refDate);
    if (!built.ok) { item.status = 'error'; item.messages.push(built.error); return; }

    const cur = computeWagerTotal(platform, refDate);
    const nxt = computeWagerTotal({ ...platform, wagerAnchors: [...getSortedAnchors(platform), built.entry] }, refDate);
    item.entry = built.entry;
    item.current = cur.total;
    item.next = nxt.total;
    item.diff = Math.round((nxt.total - cur.total) * 100) / 100;
    item.status = 'ok';

    // Valor igual ao total que o sistema já calcula (linha do modelo que você não
    // mexeu): não cria referência nova. Só vale pra quem JÁ tem referência.
    if (getSortedAnchors(platform).length > 0 && !built.supersededBy && Math.abs(item.diff) < 0.005) {
      item.status = 'skip';
      item.entry = null;
      item.messages.push('Igual ao total atual — sem mudança, não precisa de nova referência.');
      return;
    }

    if (built.supersededBy) {
      item.status = 'warn';
      item.messages.push('Já existe uma referência mais recente: esta entra só no histórico e NÃO muda o total atual.');
    }
    const absDiff = Math.abs(item.diff);
    if (absDiff >= DIFF_WARN_ABS && absDiff >= DIFF_WARN_RATIO * Math.max(cur.total, 1)) {
      item.status = 'warn';
      item.messages.push(`Diferença grande em relação ao total do sistema (${money(item.diff)}). Confira o valor digitado.`);
    }
    if (nxt.straddleWeeks && nxt.straddleWeeks.length) {
      item.status = 'warn';
      item.messages.push('A referência cai no meio de uma semana antiga, que fica fora do total. Use a data e hora de agora pra evitar.');
    }
  });

  const toSave = items.filter(i => i.status === 'ok' || i.status === 'warn');
  const touched = new Set(items.filter(i => i.platformId).map(i => i.platformId));
  const untouched = list.filter(p => !touched.has(p.id)).map(p => p.name);
  const counts = {
    ok: items.filter(i => i.status === 'ok').length,
    warn: items.filter(i => i.status === 'warn').length,
    error: items.filter(i => i.status === 'error').length,
    skip: items.filter(i => i.status === 'skip').length
  };
  return { ok: true, localDateTime, refDate, items, toSave, counts, untouched };
}

function restoreAnchors(platform, previous) {
  if (previous === undefined) delete platform.wagerAnchors;
  else platform.wagerAnchors = previous;
}

/**
 * Grava a prévia, UMA plataforma por vez, esperando a confirmação do banco.
 * Para na primeira falha (as demais NÃO são tentadas). Rodar de novo é seguro:
 * quem já foi gravada dá "já existe referência neste minuto" e é pulada.
 *
 * deps: {
 *   getPlatform(id) -> platform|null     (sempre a versão atual da memória)
 *   save(platform)  -> Promise<{ok:true} | {ok:false, error, uncertain?}>
 *   onProgress?(feitas, total, nome)
 *   now?() -> Date
 * }
 * Falha CERTA: a alteração em memória daquela plataforma é desfeita.
 * Falha INCERTA (sem resposta do banco no prazo): mantém em memória — a
 * gravação ainda pode chegar; conferir antes de repetir.
 */
export async function executeWagerBatch(plan, deps) {
  const out = { saved: [], skipped: [], failed: null, notTried: [] };
  const todo = (plan && plan.toSave) || [];
  for (let i = 0; i < todo.length; i++) {
    const item = todo[i];
    if (deps.onProgress) deps.onProgress(i, todo.length, item.name);

    const platform = deps.getPlatform(item.platformId);
    if (!platform) {
      out.failed = { name: item.name, error: 'Plataforma não encontrada (recarregue a página).', uncertain: false };
      out.notTried = todo.slice(i + 1).map(x => x.name);
      return out;
    }

    // Reconstrói a referência com o estado de AGORA (a prévia pode ter ficado velha).
    const nowDate = deps.now ? deps.now() : new Date();
    const built = buildWagerAnchor(platform, { localDateTime: plan.localDateTime, rawValue: item.rawValue }, nowDate);
    if (!built.ok) {
      out.skipped.push({ name: item.name, message: built.error });
      continue;
    }

    const previous = platform.wagerAnchors;
    addWagerAnchor(platform, built.entry);
    let r;
    try {
      r = await deps.save(platform);
    } catch (err) {
      r = { ok: false, error: `Erro inesperado ao gravar: ${err && err.message ? err.message : err}` };
    }
    if (r && r.ok) {
      out.saved.push(item.name);
      continue;
    }
    if (r && r.uncertain) {
      out.failed = { name: item.name, error: r.error, uncertain: true };
    } else {
      restoreAnchors(platform, previous);
      out.failed = { name: item.name, error: (r && r.error) || 'Falha ao gravar.', uncertain: false };
    }
    out.notTried = todo.slice(i + 1).map(x => x.name);
    return out;
  }
  if (deps.onProgress) deps.onProgress(todo.length, todo.length, '');
  return out;
}
