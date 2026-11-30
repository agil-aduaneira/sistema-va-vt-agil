# Harness de navegador (Firebase simulado)

Serve o `index.html` **real** com um `<importmap>` que troca o Firebase por stubs locais
(`stubs/`). O Firestore simulado vive em memória + `localStorage` (sobrevive a recarregar a
página, então dá para testar "salvar e reabrir a competência"), **rejeita valores `undefined`**
e mescla mapas em `setDoc(..., { merge: true })` como o Firestore de verdade (`updateDoc`
substitui o campo inteiro, também como o real). Os dados (`stubs/seed.js`) são 100% sintéticos.

```
node tests/e2e-simulado/servidor.mjs 5199
http://localhost:5199/                          # usa os dados atuais do localStorage
http://localhost:5199/?reset                    # volta ao seed
http://localhost:5199/?hoje=2026-12-01          # fixa a "data de hoje" (padrão 2026-11-30)
```

A data de hoje é fixa (e configurável) para provar que a competência atual vem do relógio: o app lê
`new Date()` e o harness o substitui. No console da página: `__fakefs.dados()` mostra o banco;
`__fakefs.escrever/apagar(colecao, id, ...)` simulam alterações "por fora" (ex.: apagar férias
antigas) para provar a proteção; `__dialogos` lista os `alert`/`confirm`/`prompt` (viram log para não
travar a automação; `__respostaPrompt` define a resposta do motivo de revisão).

Limites: não valida regras de segurança do Firestore, não usa Auth real e não substitui o emulador
oficial nem um teste com dados de produção. Numa aba sem foco de janela o navegador não dispara
`blur`; ao automatizar, dispare o evento explicitamente.

## Cenários do seed (novembro/2026: 19 dias úteis, V.R. R$ 38,00/dia, V.T. R$ 10,80/dia)

| Colaborador | Situação | V.R. | V.T. | Flash |
|---|---|---|---|---|
| A | sem rota | 722,00 | 205,20 | 927,20 |
| B | rota +9,60 | 722,00 | 387,60 | 1.109,60 |
| C | rota +22,70 | 722,00 | 636,50 | 1.358,50 |
| D | férias o mês todo | 0 | 0 | 0 (explica o motivo) |
| E | cadastro "não recebe" | 0 | 0 | 0 (explica o motivo) |
| F | rota excluída | 722,00 | 205,20 | 927,20 (aviso + Vincular) |
| G | "Faltas/Atest." antigo = 2 | 646,00 | 183,60 | 829,60 (desconta como validado; total provisório até a revisão) |
| H | antigo = 1 e 1 injustificada | 684,00 | 194,40 | 878,40 (um só desconto) |
| I | **quadro "benefícios zerados com 19 dias úteis"**: "Recebe", férias 05/10 a 03/11 | 0 | 0 | 0 (diagnóstico: a regra de férias existente; a tela explica "férias tocam 3 dias") |
| J | **quadro "V.T. sem o adicional da rota"**: `rotaId` de rota que não existe | 722,00 | 205,20 | 927,20 (aviso + Vincular) |

Roteiro verificado no navegador (resultados no relatório da entrega): entrada "Dias de ausência (desconto
V.R./V.T.)", revisão do legado (G manter/remover, H), Vincular a rota do J (vigência 11/2026; outubro
intacto), V.R. 38→40 em 11/2026, V.T. e adicional com vigência futura em 12/2026, mudança de
elegibilidade, bloqueio de edição de férias que atingem competência anterior sem apuração, inicialização
do histórico duas vezes (sem duplicar), alterações "por fora" sem efeito em competência gravada
(inclusive bônus), recarregar e exportar, fechar competência, revisão com log e virada para
`?hoje=2026-12-01`. A regra de férias NÃO é alterada em nenhum cenário.

Este harness usa Firebase SIMULADO. A validação no emulador oficial está em `../emulador/`.
