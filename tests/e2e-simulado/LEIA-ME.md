# Harness de navegador (Firebase simulado)

Serve o `index.html` **real** com um `<importmap>` que troca o Firebase por stubs locais
(`stubs/`). O Firestore simulado vive em memória + `localStorage` (sobrevive a recarregar a
página, então dá para testar "salvar e reabrir a competência") e **rejeita valores `undefined`**
como o Firestore de verdade. Os dados (`stubs/seed.js`) são 100% sintéticos.

```
node tests/e2e-simulado/servidor.mjs 5199
http://localhost:5199/          # usa os dados atuais do localStorage
http://localhost:5199/?reset    # volta ao seed
```

No console da página: `__fakefs.dados()` mostra o banco; `__dialogos` lista os `alert`/`confirm`
(viram log para não travar a automação).

Limites: não valida regras de segurança do Firestore, não usa Auth real e não substitui o emulador
oficial nem um teste com dados de produção. Numa aba sem foco de janela o navegador não dispara
`blur`; ao automatizar, dispare o evento explicitamente.

Cenários do seed (novembro/2026, 19 dias úteis, V.R. R$ 38,00/dia, V.T. R$ 10,80/dia):

| Colaborador | Situação | V.R. | V.T. | Flash |
|---|---|---|---|---|
| A | sem rota | 722,00 | 205,20 | 927,20 |
| B | rota +9,60 | 722,00 | 387,60 | 1.109,60 |
| C | rota +22,70 | 722,00 | 636,50 | 1.358,50 |
| D | férias no mês | 0 | 0 | 0 (explica o motivo) |
| E | cadastro "não recebe" | 0 | 0 | 0 (explica o motivo) |
| F | rota excluída | 722,00 | 205,20 | 927,20 (aviso + Vincular) |
| G | "Faltas/Atest." antigo = 2 | 722,00 | 205,20 | 927,20 (vai para revisão) |
| H | antigo = 1 e 1 injustificada | 684,00 | 194,40 | 878,40 (um só desconto) |
