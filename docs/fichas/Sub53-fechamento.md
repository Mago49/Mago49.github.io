# Sub 53 — 🏆 Grupos: o dia da troca conta só no grupo novo

Data: 02/01/2027. Mudança de cálculo autorizada pelo Pedro.

## Arquivos
- `js/group-compare-logic.js` — effectivePeriods: saiu de um grupo no mesmo dia em que entrou em outro do mesmo tipo → esse dia fica só no novo. Vale também pras trocas já feitas.
- `js/ui-grupos.js` — texto da legenda do 🔁.
- Novos: só esta ficha. Imports não mudaram.

## O que NÃO muda
- Plataforma em dois grupos por mais dias continua contando nos dois.
- Grupos de tipos diferentes (aposta × depósito) não são troca.
- Quem só saiu, sem entrar em outro, mantém o último dia.
- Saldo, Rollover, Planejador e Financeiro não usam esta conta.

## Banco mudou?
Não. Os períodos gravados nas rotinas ficam como estão; a regra é aplicada só na conta.
