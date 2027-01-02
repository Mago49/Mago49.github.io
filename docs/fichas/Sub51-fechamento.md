# Sub 51 — Planejador arrumado + 🚫 Não depositar agora no Misterioso

Data: 02/01/2027. Por pull request.

## Arquivos
- `js/ui-planejador.js` — topo da conta (📊 Rollover geral, 💼 Caixa do período recolhido com o total) e, abaixo, o plano com a Meta logo após as abas; "Por plataforma" em 4 grupos; 🏧 mostra a próxima data; Rollover previsto negativo aparece como R$ 0,00. Já alterado na Sub 46 (dez).
- `js/ui-misterioso.js` — card 🚫 Não depositar agora no topo, recolhido, com 🔁 e 📥.
- `js/plan-logic.js` — fora da lista inicial: PLAN_OVER_WARN_PCT (8), planOverPct, isPlanOver (puro). Já alterado em 01/01.
- `css/graficos.css` — `.plan-ov-group*`, `.plan-ov-main/end/over/zero`. Já alterado na Sub 50.
- `docs/MANIFESTO.md` — imports. Novos: só esta ficha.

## Regra do aviso (decisão do Pedro)
⚠️ só quando o plano passa de 8% do que ainda vai apostar. Passa = o pior entre "algum dia até a data escolhida" e "fim do plano". O aviso laranja "Rollover mudou" não mudou (R$ 1,00 e 3% desde o último salvamento).

## Banco mudou?
Não. Nenhum campo, gravação ou regra nova. O cálculo dos planos não mudou.

## Testes
node --check; 7 telas e 11 abas; planos simulados passando 90%, 4% e sobrando; ciclos encerrados com e sem previsão; 390 px, sem erro.
