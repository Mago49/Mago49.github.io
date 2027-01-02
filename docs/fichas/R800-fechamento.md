# R até 800x em todas as telas

Data: 02/01/2027. Limite definido pelo Pedro: 800x. O cálculo já aceitava (ROLLOVER_SCALE_MAX, 12/11/2026); as telas travavam em 100.

## Alterados
- `js/ui-finance-panel.js`, `js/ui-vip-collect.js`, `js/ui-balance-check.js`, `js/ui-bonus-manager.js`, `js/ui-rollover-adjust.js`, `js/ui-bonus-split.js` — limite lido de ROLLOVER_SCALE_MAX (um lugar só).
- `js/ui-bonus-split.js` — novo `makeScaleTypable`: tocar no número do R abre o campo pra digitar (onde só havia − / +).
- `js/bonus-ledger-logic.js` — só comentário.
- `css/modals.css` — `.bc-scale-typable`, `.bc-scale-input`.
- `docs/MANIFESTO.md` — imports.

## Novos
- nenhum (além desta ficha)

## Banco mudou?
Não. Mesmos campos (`scale`), mesmas gravações. firestore.rules sem mudança.
