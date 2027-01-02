# Sub 54 — 📅 Calendário (Analytics): filtro no detalhe do dia

Data: 02/01/2027. Só exibição.

## Arquivos
- `js/calendar-logic.js` — filterDayPlatforms, listDayRoutines, dayLeft e DAY_TYPES (puros). A conta de "pendente" saiu de dentro de buildDayPlatforms para rowAttention, sem mudar resultado.
- `js/ui-calendario-analytics.js` — chips por tipo, seletor de rotina, linha "Falta", "Em dia" recolhido quando há pendência, aviso de plataformas que ainda faltam quando o total do dia já bateu.
- `css/graficos.css` — estilos do filtro (botões de 44px).
- Novos: só esta ficha. Nenhum módulo novo importado.

## Como funciona
- Tipos: Tudo, 🎲 Apostas, 💰 Depósitos, 🃏 Misterioso, 🔔 Lembretes, 🚫 Proibidos. Só aparecem os que existem no dia.
- Escolher uma rotina acende o tipo dela. "Tudo" limpa a rotina.
- "Pendente" é contado só com o tipo escolhido.
- "🏁 Encerrar várias" mostra só as plataformas do filtro.
- A escolha vale enquanto o app está aberto (não é gravada).

## O que NÃO muda
- Calendário do mês, totais do dia, planos, rotinas e Financeiro.

## Banco mudou?
Não.

## Pendências
Nenhuma.
