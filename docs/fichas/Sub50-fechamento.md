# Sub 50 — Total Apostado: Apostado/Upgrade + ⇅ Ordenar

Data: 02/01/2027. Direto na raiz, por pull request.

## Lista de arquivos (esperada = entregue)
- `js/wager-sort-logic.js` — NOVO, puro: 14 opções, regra de quem vai pro fim e do "esconder".
- `js/ui-total-apostado.js` — botão 🎲 Apostado / ⬆️ Upgrade, menu ⇅ Ordenar, interruptor "Esconder quem não entra na opção" (desligado por padrão). Já alterado na Sub 49.
- `css/graficos.css` — `.wager-toolbar`, `.wager-hide-switch`, `.wager-sort-note`, `.wager-section`. Já alterado na Sub 49.
- `js/view-graficos.js` — fora da lista original: passa o contexto de bônus (Saldo/Rollover ao vivo dependem dele). Já alterado na Sub 48.
- `docs/MANIFESTO.md` — arquivo novo e imports.

## Regras
- "Com/Sem Aposta" = grupo da plataforma, igual ao Financeiro. "Mais/Menos apostado" = total apostado em R$.
- Ordenar não esconde: quem não entra vai pro fim, por nome.
- Saldo/Rollover sem contexto confirmado: mantém o Padrão e avisa.

## Banco mudou?
Não. Nenhuma gravação nova; firestore.rules sem mudança.

## Testes
node --check; 14 modos em teste de lógica; menu, busca, esconder e troca de tela a 390 px com banco simulado, sem erro.
