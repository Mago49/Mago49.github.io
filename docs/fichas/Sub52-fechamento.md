# Sub 52 — 🏆 Grupos: 🔁 só pra quem contou em dois grupos nos mesmos dias

Data: 02/01/2027. Por pull request, publicação autorizada pelo Pedro.

## Arquivos
- `js/group-compare-logic.js` — `shared` passa a ser, por grupo, Map(plataforma → dias em comum com outro grupo no período mostrado). Antes: toda plataforma que já esteve em 2+ grupos, mesmo encerrados.
- `js/ui-grupos.js` — 🔁 com a quantidade de dias e legenda embaixo da lista.
- Novos: só esta ficha. Imports não mudaram (MANIFESTO igual).

## Banco mudou?
Não. Só exibição; totais, ranking e gráficos idênticos aos de antes (comparados no teste).

## Obs.
Trocar de grupo pela aba Rotinas deixa o dia da troca contando nos dois grupos (1 dia). Pelo 🔮 Futuro não há dia em comum.
