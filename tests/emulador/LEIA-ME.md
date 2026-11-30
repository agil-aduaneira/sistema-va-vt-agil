# Validação no emulador oficial do Firestore

Usa o emulador do `firebase-tools` (Firestore + Auth) e o **SDK real** do Firebase — não o Firebase
simulado de `tests/e2e-simulado`. Projeto `demo-setor-pessoal`: nada toca produção. Dados =
`../e2e-simulado/stubs/seed.js` (100% sintéticos). Requer Java e `firebase-tools`.

```
npm install
set REGRAS_FIRESTORE_ARQUIVO=C:\caminho\firestore.rules        (PowerShell: $env:REGRAS_FIRESTORE_ARQUIVO="...")
node executar.mjs                 # sobe o emulador, roda emulador.test.mjs e encerra
node app-emulador.mjs <regras>    # sobe emuladores + o APP REAL em http://localhost:5198/ (para verificação manual/no navegador)
```

As regras aplicáveis são as de `firestore.rules` do projeto (leitura/escrita só com o claim
`setorPessoal`). Esse arquivo não faz parte desta branch (é a alteração local de segurança do
checkout principal): informe o caminho na variável. Sem ela, o teste avisa que rodou com as regras
padrão de teste do emulador.

## O que `emulador.test.mjs` cobre (15 testes)

- regras reais: usuário autorizado lê/grava os campos usados (`vigencias`, `apuracao`, `revisoes`,
  `faltasAtestadoRevisao`); sem login e coleção fora do app são negados;
- vigência com `setDoc(..., { merge: true })` real: valor-base intocado, vigências preservadas,
  repetir não duplica; vínculo de rota por vigência sem alterar o mês anterior;
- apuração: inicialização do histórico duas vezes (sem duplicar, original preservado), fechamento,
  proteção após alterar parâmetros/rota/cadastro/férias/campos do lançamento "por fora", bônus e
  coparticipação vindos da apuração, cliente novo lendo o mesmo;
- revisão: registro rastreável, segunda revisão acrescenta sem apagar a primeira, insumos preservados;
- férias retroativas barradas só quando a competência anterior não tem apuração gravada.

`app-emulador.mjs` roda o `index.html` de verdade contra o emulador: login real no Auth emulator
com o claim `setorPessoal`, projeto trocado para o de demonstração, `?hoje=AAAA-MM-DD` para fixar a
data. `http://localhost:5198/__reset` recria o seed.
