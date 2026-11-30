# Setor Pessoal — Agil Aduaneira

Nasceu como substituto da planilha mensal de Vale Refeição, Vale Transporte e plano de saúde,
com cadastro único de colaborador e lançamento mensal recalculado automaticamente. Cresceu, a
pedido da Diretoria, para um mini-sistema de RH — nome atualizado de "V.A. + V.T." para "Setor
Pessoal" para refletir isso.

## O que o sistema cobre hoje

- **Dashboard** — tela inicial: colaboradores ativos, FLASH e plano de saúde do mês, ASOs
  pendentes, férias a vencer, aniversariantes do mês, gráfico de evolução dos últimos 12 meses.
- **Lançamento Mensal** — cálculo de V.R./V.T./plano de saúde por colaborador e mês, com seleção
  em lote, bônus de assiduidade (a partir de 11/2026), painel de **Conferência do mês** e
  exportação `.xlsx`. Regras em "Regras da apuração mensal", abaixo.
- **Colaboradores** — cadastro único (cargo, setor, salário, benefícios, ASO, nascimento,
  Situação), com atalhos direto para Férias/13º/Dossiê de cada pessoa. Só lista quem está com
  Situação **Ativo**.
- **Situação do colaborador** — `Ativo` / `Afastado` / `Desligado`, sempre calculada por uma
  única função (`obterStatusColaborador()`) a partir de `statusColaborador` e `dataDemissao` —
  nenhuma tela decide isso lendo o campo legado `ativo` direto, pra não haver inconsistência
  entre abas (ex.: alguém aparecer como Ativo numa tela e Desligado em outra). Afastado exige
  Data do afastamento e Tipo/Motivo (INSS, atestado médico, licença-maternidade/paternidade,
  acidente de trabalho, outro); Previsão de retorno é opcional e nunca reativa sozinha — o
  retorno de verdade é uma ação própria ("Registrar retorno"), que grava `dataRetornoEfetivo`
  sem apagar as datas do afastamento anterior.
- **Colaboradores Inativos** — colaboradores **Afastados** ou **Desligados**; saem da lista de
  Ativos automaticamente mas mantêm todo o histórico acessível. Afastado tem a ação "Registrar
  retorno" (volta pra Ativo); Desligado tem "Reativar" (limpa a demissão) e "Excluir".
- **Parâmetros** — configurações globais: rotas intermunicipais, cargos, periodicidade de ASO,
  dias de alerta de férias/aniversário, direito padrão de férias, e-mails de alerta.
- **Histórico** — lançamentos de meses anteriores.
- **Férias** — controle de períodos por colaborador (limite legal, gozo, retorno, dias
  gozados/restantes), com alerta automático de vencimento.
- **13º Salário** — lançamento por ano/colaborador (1ª e 2ª parcela).
- **Dossiê** — histórico livre por colaborador (mudança de cargo/salário, atraso, falta,
  atestado, declaração de consulta, declaração de acompanhamento, feedback, advertência,
  multa/erros), com upload de anexo quando aplicável. Mudar a Situação do colaborador pra
  Afastado ou registrar o retorno gera automaticamente um evento "Afastamento" no Dossiê (sem
  duplicar se a edição for salva de novo sem alterar o afastamento).
- **Relatórios** — Férias (por Colaborador/Setor/Período/Geral/Vencidas/A vencer), 13º
  (Colaborador/Geral/Período) e Dossiê (Colaborador/Tipo/Período), cada um com exportação em PDF.

## Regras da apuração mensal

O cálculo fica num bloco puro do `index.html` (entre `// CALCULO-INICIO` e `// CALCULO-FIM`) e é
testado por `tests/calculo/`, inclusive por regressão diferencial contra a implementação validada
(commit `8efdbce`, congelada em `tests/calculo/referencia-validada.js`).

- **Dias úteis** = Mês − Não úteis − **Dias de ausência (desconto V.R./V.T.)**. Essa é a única
  entrada que reduz V.R./V.T. por ausência (regra validada). Antes era o campo ambíguo
  "Faltas/Atest." (`faltasAtestado`); a entrada agora tem nome próprio (`diasAusenciaDesconto`),
  separada da quantidade de atestados e de "Não úteis".
- *Faltas justificadas (dias)*, *Faltas injustificadas (dias)* e *Atestados (qtd.)* **alimentam
  apenas o bônus** e nunca descontam V.R./V.T.: dias de ausência e quantidade de documentos são
  grandezas diferentes.
- **V.R.** = dias úteis × V.R. diário.
- **V.T.** = (dias úteis − Home) × (V.T. diário + adicional da rota intermunicipal do colaborador,
  se tiver). A rota é ligada ao cadastro por **id** (`rotaId`), nunca por nome.
- **Férias** (regra existente, **sem alteração**): qualquer dia de férias que toque o mês zera
  V.R. e V.T. do mês inteiro. "Não recebe" no cadastro também zera. A linha do lançamento diz o
  motivo. Não existe parâmetro nem regra alternativa de férias.
- **Flash** = V.R. + V.T. O **bônus de assiduidade** (R$ 300 / R$ 150 / R$ 0) é apurado à parte e
  não entra no Flash.

### "Faltas/Atest." antigo e "Dias de ausência"

O valor antigo continua no banco e continua descontando (regra validada) **enquanto "Dias de
ausência" não for informado**. Informado (inclusive 0), "Dias de ausência" vale e o antigo é
ignorado: nunca se soma os dois. Limpar o campo volta ao valor antigo. Nada é convertido
automaticamente em atestados nem em dias.

Em competências de 11/2026 em diante, lançamentos com o antigo diferente de zero e sem revisão
aparecem na **Conferência do mês** e, enquanto o desconto vem do antigo, deixam os **totais
marcados como provisórios**. O operador classifica nos campos corretos e **escolhe** manter ou
remover o desconto; a escolha é gravada em `faltasAtestadoRevisao` (decisão, valor original,
classificação, data, observação). Nada é marcado automaticamente e o valor original em
`faltasAtestado` permanece. Competências até 10/2026 não têm essa revisão e seus valores não mudam.

## Vigência: alterar hoje não muda o passado

Tudo o que entra no cálculo muda **a partir de uma competência** (AAAA-MM), nunca para trás:

| O que | Onde fica | Quem grava |
|---|---|---|
| V.R. diário, V.T. diário | `config/geral.vigencias` | Parâmetros (campo "valem a partir da competência") |
| Adicional da rota | `rotas/{id}.vigencias` | Parâmetros › Transporte Intermunicipal (ao editar o valor) |
| Recebe V.R., recebe V.T., rota, plano de saúde | `colaboradores/{id}.vigencias` | Formulário do colaborador, botões Recebe/Não recebe, aplicação em lote e "Vincular" da Conferência |

- O valor-base do documento (campos de sempre) **nunca é reescrito** depois da primeira vigência;
  ele vale para as competências anteriores à primeira vigência registrada. Cada vigência é um mapa
  `{ "2026-12": { valorAdicional: 25, registradoEm: "..." } }` e a gravação é um `setDoc(..., { merge: true })`
  (o merge de mapas preserva as demais vigências; repetir a gravação não duplica nada).
- Para uma competência, vale a última vigência com início ≤ ela; sem vigência, o valor-base.
- O início sugerido é a competência atual (vem do **relógio**, nunca de um mês fixo no código) e dá
  para programar uma futura. Início anterior à competência atual é recusado ("use Revisar
  competência"), assim como início numa competência já fechada.
- Exemplo: adicional da rota de R$ 22,70 para R$ 25,00 com vigência em 12/2026 → novembro continua
  com R$ 22,70 e dezembro usa R$ 25,00.
- Rota que está (ou já esteve) no cadastro de algum colaborador **não pode ser excluída**: isso
  apagaria o valor dela em competências em que foi usada.

## Apuração gravada (competências protegidas)

Um lançamento com `apuracao` gravada (versão 2) é a **fonte única** dos valores daquela competência:
tela, Histórico, Dashboard e `.xlsx` leem o registro (`linhaApurada`, `lancamentoParaExibicao`,
`bonusDaLinha`) e **nunca recalculam nem consultam o lançamento atual**. A gravação leva os valores
(dias úteis, V.R., V.T., Flash, plano), os insumos (V.R./V.T. diários, adicional, rota,
elegibilidade, plano, resultado da regra de férias com os períodos usados), os dados da linha
(dias, Home, coparticipação, dias de ausência, frequência, decisão sobre o antigo), o **bônus** e os
avisos. Alterar o documento do lançamento, o cadastro, as rotas, os parâmetros ou as férias depois
não muda nada do que é exibido.

- **Fechar competência** (botão no Lançamento mensal, na competência atual): grava `apuracao`
  (`origem: "fechamento"`) e trava os campos da linha.
- **Gravar apuração das competências anteriores** (aba Histórico): inicialização para o que já
  existia. Como não há registro do que foi pago na época, grava com `origem: "reconstruida"`
  (recalculada agora com os dados disponíveis). Aparece como **reconstruída** na tela, no Histórico
  e no `.xlsx` e **não é o registro original**: confira contra as planilhas pagas. É repetível: só
  grava o que ainda não tem `apuracao`, nunca sobrescreve e não altera os lançamentos originais.
  Linhas de colaborador removido não podem ser reconstruídas e ficam listadas como tal.
- **Revisar competência** (única porta para corrigir o passado): pede o motivo e libera os campos.
  Editar um campo parte dos **insumos preservados** da apuração (não reprecifica com o cadastro, os
  parâmetros ou as férias de hoje), regrava a apuração (`origem: "revisada"`, nome e salário da
  época mantidos) e acrescenta um registro em `lancamentos/{id}.revisoes` (motivo, campo, de/para e
  as mudanças de valor). "Recalcular esta competência" é uma ação separada, que refaz as linhas com
  os dados vigentes e registra as diferenças.
- **Férias retroativas**: criar, editar datas ou apagar férias que mudariam o resultado de uma
  competência **anterior à atual ainda sem apuração gravada** é barrado, com a lista das
  competências expostas; grave a apuração antes. Em competências gravadas, a alteração é permitida
  porque os períodos usados ficam preservados na apuração. A regra de férias não muda.
- Abrir tela, navegar ou exportar **não gravam nada**.
- Limite conhecido: competências **sem** apuração gravada continuam dependendo dos dados atuais de
  lançamento (a proteção contra parâmetros, cadastro, rota e férias vale por vigência e pelo bloqueio
  acima, mas não contra edição direta dos dias do lançamento).

## Conferência do mês

Painel no topo do Lançamento Mensal: Faltas/Atest. antigo a revisar, rotas intermunicipais com
vínculo quebrado (**Vincular** / **Usar V.T. normal**, com vigência a partir do mês exibido), dados
de lançamento inválidos e colaboradores com V.R./V.T. zerado e o motivo.

## Testes

```
node --test "tests/calculo/*.test.mjs"      # regras, regressão contra o validado, vigência, apuração, fonte única, exportação, estrutura
node tests/e2e-simulado/servidor.mjs        # harness no navegador com Firebase SIMULADO (ver LEIA-ME da pasta)
cd tests/emulador && npm install && REGRAS_FIRESTORE_ARQUIVO=<firestore.rules> node executar.mjs
                                             # emulador OFICIAL do Firestore (regras reais + persistência); ver tests/emulador/LEIA-ME.md
```

O Firebase simulado do harness **não equivale** ao emulador oficial; os testes de `tests/emulador`
usam o emulador e as regras reais. Nenhum teste toca produção.

## Stack

HTML/CSS/JavaScript estático + Firebase (Authentication + Firestore + Storage + Cloud Functions),
no mesmo padrão dos outros sistemas internos da Agil (`follow-up-agiladuaneira-importacao`,
`estudo-de-viabilidade`, etc.): sem build, sem backend próprio, hospedado de graça no GitHub
Pages.

- **Firebase Auth (Email/Senha)** — login, `login.html`
- **Firestore** — coleções `colaboradores` (inclui `statusColaborador`/`ativo`/`dataDemissao`,
  `dataAfastamento`/`previsaoRetorno`/`tipoAfastamento`/`observacaoAfastamento`/
  `dataRetornoEfetivo`, `recebeVA`/`recebeVT`/`rotaId` opcionais — `ativo` é só um campo de
  compatibilidade, gravado a partir da Situação, nunca lido como fonte de verdade), `rotas`
  (transporte intermunicipal), `cargos`, `config` (doc único `geral`), `lancamentos`
  (`{mesReferencia}_{colaboradorId}`), `ferias`, `decimoTerceiro` (`{ano}_{colaboradorId}`),
  `dossie` (inclui `anexoPath` nos registros novos e `anexoUrl` só em legados) e `emailsAlerta`
- **Firebase Storage** — anexos privados do Dossiê (atestado, declaração de consulta, declaração
  de acompanhamento, feedback), path `dossie/{colaboradorId}/{timestamp}_{nomeArquivo}`, PDF/JPEG/
  PNG até 10 MB (exige plano Blaze). Regras em `storage.rules`: leitura e escrita exigem usuário
  autenticado, sem link público permanente — "Ver arquivo" busca o conteúdo autenticado na hora
  via `getBytes()` e abre um Blob local (`getDownloadURL()` não é mais usado em uploads novos,
  só registros legados salvos antes dessa correção continuam com link direto)
- **Cloud Functions (v2)** — alerta diário por e-mail de aniversariantes (`functions/`)
- **SheetJS (xlsx)** via CDN — exportação da folha do mês em `.xlsx`, direto no navegador
- **`window.print()` + `@media print`** — geração dos relatórios em PDF, sem dependência nova

Projeto Firebase: `sistema-va-vt-agil` (console.firebase.google.com/project/sistema-va-vt-agil).

## Rodando localmente

Não precisa de servidor nem build — é só abrir os arquivos. Para testar com recarregamento
automático, qualquer servidor estático simples serve, ex.: `npx serve .`

## Publicação

GitHub Pages a partir da branch principal (raiz do repositório). As credenciais do Firebase no
código (`apiKey` etc.) são públicas por padrão no SDK client-side — a segurança real está nas
regras do Firestore (`request.auth != null` para toda leitura/escrita) e no provedor de login
habilitado no console do Firebase.

## Pendências para a V2

- Central de Movimentações (histórico estruturado de múltiplos afastamentos por colaborador —
  hoje só o afastamento mais recente fica nos campos do cadastro; o evento fica registrado no
  Dossiê, mas não como uma lista própria).
- Alerta automático quando a Previsão de retorno vencer.
- Card de Afastamentos no Dashboard.

## Dados sensíveis

Nomes, salários e valores de plano de saúde dos colaboradores ficam no Firestore (não no código),
protegidos pelas regras de segurança — só usuários autenticados no sistema conseguem ler ou
escrever.
