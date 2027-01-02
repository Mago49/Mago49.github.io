# Regras do Code — Painel do Tigrinho
- Leia docs/MANIFESTO.md antes de qualquer tarefa.
- O sistema em funcionamento é a RAIZ do repositório (não existe mais
  teste/). Tudo que entra na main vai pro ar com dado real: só alterar a
  raiz com OK explícito do Pedro, em branch e por pull request.
- js/dev-flags.js fica sempre com SAFE_MODE = false na main.
- Testar com banco simulado antes de entregar; nunca com o banco real.
- Mudou regra do Firestore? Publicar no console ANTES de subir o código.
- P0 e P1 do MANIFESTO estão TRAVADOS: só leitura. Se a tarefa precisar
  mudar um deles, regra de negócio, cálculo financeiro, Firestore ou
  firestore.rules, PARE e explique o motivo antes de alterar.
- Trabalhe só nos arquivos do pacote da ficha. Arquivo marcado ⚠️ no
  MANIFESTO é compartilhado: diga quais telas ele afeta.
- Fases: 1) discussão + lista de arquivos esperados; 2) onde alterar e
  por quê; 3) alteração, só depois do OK. Feche contra a lista no fim.
- Gravar no banco só via writeBatch/deleteDoc de firebase-init.js.
  Dado do usuário só por textContent. Celular primeiro (botões ≥ 44px).
- node --check em todo JS alterado. Entregar sempre por pull request.
- Ao fechar o pacote: criar docs/fichas/Px-fechamento.md (arquivos
  alterados, novos, banco mudou?, pendências) e atualizar o MANIFESTO
  se mudou import ou arquivo.
- Português, direto ao ponto.
