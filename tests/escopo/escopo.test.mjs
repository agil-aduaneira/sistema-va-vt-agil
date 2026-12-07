// Verificações do escopo deste PR (apenas 3 itens). Rodar: node --test tests/escopo/escopo.test.mjs
//  1. Remover SOMENTE a coluna "Faltas/Atest." do Lançamento mensal (sem coluna substituta);
//  2. Diagnóstico dos zeros do colaborador com férias que tocam o mês (nenhuma regra alterada);
//  3. V.T. intermunicipal: o cálculo existente já usa o adicional da rota vinculada; o defeito é o vínculo do cadastro.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { html, referencia, codigoCalculo, codigoBonus, carregarDoApp, carregarReferencia, CONFIG, rotas, lancamento, colaborador } from './carregar.mjs';

const normaliza = s => s.replace(/\r\n/g, '\n');
const abaLancamento = html.slice(html.indexOf('<div class="tab-pane" id="tab-lancamento">'), html.indexOf('<!-- ═══ COLABORADORES'));
const thead = abaLancamento.slice(abaLancamento.indexOf('<thead>'), abaLancamento.indexOf('</thead>'));
const colunas = [...thead.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map(m => m[1].replace(/<[^>]+>/g, '').trim());
const linhaTemplate = html.slice(html.indexOf('<tr data-row-id="${l.colaboradorId}">'), html.indexOf('</tr>', html.indexOf('<tr data-row-id="${l.colaboradorId}">')));

describe('item 1 — remove somente a coluna "Faltas/Atest."', () => {
  test('o cabeçalho tem exatamente as colunas anteriores, menos "Faltas/Atest."', () => {
    assert.deepEqual(colunas, ['', 'Colaborador', 'Mês', 'Não úteis', 'Home',
      'Faltas justificadas (dias)', 'Faltas injustificadas (dias)', 'Atestados (qtd.)', 'Bônus apurado',
      'Dias úteis', 'V.R.', 'V.T.', 'FLASH', 'P. Saúde', 'Co-part.', 'TT Plano', '']);
  });

  test('"Faltas/Atest." não aparece mais no cabeçalho da tela', () => {
    assert.ok(!colunas.some(c => /Faltas\s*\/\s*Atest/i.test(c)));
    assert.ok(!/Faltas\s*\/\s*Atest/i.test(abaLancamento), 'nem em outro texto da aba de lançamento');
  });

  test('não existe coluna substituta (nada de "Dias de ausência" nem coluna extra)', () => {
    assert.equal(colunas.length, 17);
    assert.ok(!/ausência/i.test(abaLancamento));
  });

  test('as demais colunas e campos continuam: Faltas justificadas, injustificadas, Atestados, Bônus, Não úteis, Home, Co-part.', () => {
    for (const campo of ['diasNoMes', 'diasNaoUteis', 'diasHomeOffice', 'coParticipacao']) assert.ok(linhaTemplate.includes(`data-field="${campo}"`), campo);
    assert.ok(linhaTemplate.includes('data-assiduidade="${campo}"'), 'três campos de frequência (via camposAssiduidade)');
    assert.ok(linhaTemplate.includes('data-bonus'), 'Bônus apurado');
    for (const rotulo of ['Faltas justificadas (dias)', 'Faltas injustificadas (dias)', 'Atestados (qtd.)']) assert.ok(codigoBonus.includes(rotulo), rotulo);
  });

  test('a linha não tem mais entrada para faltasAtestado e o número de células bate com o cabeçalho', () => {
    assert.ok(!linhaTemplate.includes('data-field="faltasAtestado"'));
    // 16 <td> literais; dois deles estão dentro do .map() dos campos de frequência, que gera 3 células: 16 − 2 + 3 = 17
    assert.equal([...linhaTemplate.matchAll(/<td/g)].length, 16);
  });

  test('rodapé e mensagem de tabela vazia acompanham as 17 colunas (FLASH continua sob o próprio total)', () => {
    const tfoot = abaLancamento.slice(abaLancamento.indexOf('<tfoot>'), abaLancamento.indexOf('</tfoot>'));
    const spans = [...tfoot.matchAll(/<td([^>]*)>/g)].map(m => Number((m[1].match(/colspan="(\d+)"/) || [0, 1])[1]));
    assert.equal(spans.reduce((a, b) => a + b, 0), 17);
    assert.equal(colunas.indexOf('FLASH'), spans[0], 'o total do Flash fica sob a coluna FLASH');
    assert.ok(html.includes('<td colspan="17" class="empty-msg">'));
  });

  test('os dados antigos NÃO são apagados nem convertidos: o campo continua sendo criado, regravado e usado no cálculo', () => {
    assert.ok((html.match(/faltasAtestado: 0,/g) || []).length >= 2, 'lançamentos novos continuam nascendo com faltasAtestado: 0');
    assert.ok(html.includes('faltasAtestado: l.faltasAtestado'), 'a gravação das outras células não zera nem apaga o valor antigo');
    assert.ok(codigoCalculo.includes('const diasUteis = diasNoMes - diasNaoUteis - faltasAtestado;'));
    assert.ok(!html.includes('quantidadeAtestados: l.faltasAtestado'), 'nenhuma conversão automática para atestados');
  });

  test('o arquivo é idêntico ao do commit 8efdbce, exceto pela coluna: reinserindo-a, o diff some', t => {
    let mestre;
    try { mestre = normaliza(execFileSync('git', ['show', '8efdbce:index.html'], { encoding: 'utf8', maxBuffer: 1e8, stdio: ['ignore', 'pipe', 'ignore'] })); }
    catch { t.skip('git ou o commit 8efdbce indisponível'); return; }
    let reconstruido = html;
    const trocar = (de, para) => { assert.equal(reconstruido.split(de).length, 2, `trecho único: ${de.slice(0, 50)}`); reconstruido = reconstruido.replace(de, () => para); };
    trocar('<th>Home</th><th>Faltas justificadas (dias)</th>', '<th>Home</th><th>Faltas/Atest.</th><th>Faltas justificadas (dias)</th>');
    trocar('<td colspan="12">Total do mês</td>', '<td colspan="13">Total do mês</td>');
    trocar('<td colspan="17" class="empty-msg">', '<td colspan="18" class="empty-msg">');
    trocar('data-field="diasHomeOffice" value="${l.diasHomeOffice}"></td>\n', 'data-field="diasHomeOffice" value="${l.diasHomeOffice}"></td>\n        <td><input type="number" min="0" class="num-input" data-field="faltasAtestado" value="${l.faltasAtestado}"></td>\n');
    assert.equal(reconstruido, mestre);
  });
});

describe('regras existentes preservadas (faltas, atestados, bônus e benefícios)', () => {
  test('o código de cálculo e de bônus é textualmente idêntico ao validado (8efdbce)', () => {
    assert.ok(referencia.includes(codigoCalculo.trim()), 'calcMonthlyEntry + calcularLinhaColaborador');
    assert.ok(referencia.includes(codigoBonus.trim()), 'bônus de assiduidade');
  });

  test('só o campo antigo desconta dias úteis (V.R./V.T.); justificadas, injustificadas e atestados nunca descontam', () => {
    const app = carregarDoApp();
    const antigo = app.calcularLinhaColaborador(lancamento({ faltasAtestado: 2 }), colaborador(), CONFIG, rotas());
    assert.deepEqual([antigo.diasUteis, antigo.valorVA, antigo.valorVT], [17, 646, 183.6]);
    const especificos = app.calcularLinhaColaborador(lancamento({ faltasJustificadas: 2, faltasInjustificadas: 3, quantidadeAtestados: 4 }), colaborador(), CONFIG, rotas());
    assert.deepEqual([especificos.diasUteis, especificos.valorVA, especificos.valorVT], [19, 722, 205.2]);
  });

  test('bônus de assiduidade: R$ 300 / 150 / 0 como validado', () => {
    const app = carregarDoApp();
    const b = extra => app.calcularBonusAssiduidade(lancamento(extra));
    assert.deepEqual([b({}), b({ faltasJustificadas: 1 }), b({ quantidadeAtestados: 2 })], [300, 300, 300]);
    assert.equal(b({ faltasJustificadas: 2 }), 150);
    assert.deepEqual([b({ faltasInjustificadas: 1 }), b({ faltasJustificadas: 3 }), b({ quantidadeAtestados: 3 })], [0, 0, 0]);
  });

  test('o cálculo do app coincide com o validado em muitas combinações (faltas antigas, Home, rota, V.R./V.T., férias)', () => {
    const ferias = { c1: [{ gozadaInicio: '2026-10-05', gozadaFim: '2026-11-03' }] };
    for (const f of [{}, ferias]) {
      const app = carregarDoApp({ ferias: f }), ref = carregarReferencia({ ferias: f });
      for (const faltasAtestado of [0, 1, 2, 5]) for (const diasHomeOffice of [0, 3]) for (const rotaId of [null, 'rota_a', 'rota_b', 'inexistente']) for (const recebe of [{}, { recebeVA: false }, { recebeVT: false }]) {
        const l = lancamento({ faltasAtestado, diasHomeOffice }), c = colaborador({ rotaId, ...recebe });
        const a = app.calcularLinhaColaborador(l, c, CONFIG, rotas()), r = ref.calcularLinhaColaborador(l, c, CONFIG, rotas());
        for (const k of ['diasUteis', 'valorVA', 'valorVT', 'totalFlash', 'totalPlano']) assert.equal(a[k], r[k], `${k} ${JSON.stringify({ faltasAtestado, diasHomeOffice, rotaId, recebe, ferias: !!f.c1 })}`);
      }
    }
  });
});

describe('item 2 — colaborador com 19 dias úteis e V.R./V.T./Flash zerados: DIAGNÓSTICO (nenhuma regra alterada)', () => {
  // Quadro reproduzido: Mês 30 · Não úteis 11 · Home 0 · sem ausências/atestados · cadastro "Recebe" em V.R. e V.T. ·
  // férias de 05/10/2026 a 03/11/2026 (tocam 01 a 03/11).
  const FERIAS = { c1: [{ gozadaInicio: '2026-10-05', gozadaFim: '2026-11-03' }] };
  const quadro = () => lancamento({ colaboradorId: 'c1' });
  const cadastro = () => colaborador({ recebeVA: true, recebeVT: true, rotaId: null });

  test('com as férias que tocam o mês: 19 dias úteis exibidos, bônus R$ 300 e V.R./V.T./Flash R$ 0,00 — o mesmo quadro observado', () => {
    const app = carregarDoApp({ ferias: FERIAS });
    const c = app.calcularLinhaColaborador(quadro(), cadastro(), CONFIG, rotas());
    assert.deepEqual([c.diasUteis, c.valorVA, c.valorVT, c.totalFlash], [19, 0, 0, 0]);
    assert.equal(app.calcularBonusAssiduidade(quadro()), 300);
  });

  test('o cadastro "Recebe" sozinho não zera: sem as férias o resultado seria 722,00 / 205,20 / 927,20', () => {
    const c = carregarDoApp().calcularLinhaColaborador(quadro(), cadastro(), CONFIG, rotas());
    assert.deepEqual([c.valorVA, c.valorVT, c.totalFlash], [722, 205.2, 927.2]);
  });

  test('a causa é a regra de férias existente: qualquer dia de férias no mês zera V.R./V.T. do mês (1 dia, parcial ou mês inteiro)', () => {
    for (const periodo of [{ gozadaInicio: '2026-11-30', gozadaFim: '2026-12-20' }, { gozadaInicio: '2026-10-05', gozadaFim: '2026-11-03' }, { gozadaInicio: '2026-11-01', gozadaFim: '2026-11-30' }]) {
      const c = carregarDoApp({ ferias: { c1: [periodo] } }).calcularLinhaColaborador(quadro(), cadastro(), CONFIG, rotas());
      assert.equal(c.totalFlash, 0, JSON.stringify(periodo));
    }
    assert.ok(carregarDoApp({ ferias: { c1: [{ gozadaInicio: '2026-10-05', gozadaFim: '2026-10-31' }] } }).calcularLinhaColaborador(quadro(), cadastro(), CONFIG, rotas()).totalFlash > 0, 'férias que terminam antes do mês não zeram');
  });

  test('a regra e a fórmula não foram tocadas e não há exceção por nome', () => {
    assert.ok(referencia.includes(codigoCalculo.trim()));
    assert.ok(!/caio|garcia/i.test(codigoCalculo + html.slice(html.indexOf('function estaDeFeriasNoMes'), html.indexOf('function estaDeFeriasHoje'))));
  });
});

describe('item 3 — V.T. intermunicipal: o cálculo existente já aplica o adicional da rota vinculada', () => {
  // referência de 19 dias elegíveis: V.T. comum 205,20; adicional diário A = 9,60 (modelo "Thailândia"), B = 22,70 (modelo "Vitória Régia")
  const calc = (rotaId, adicionais = [9.6, 22.7], config = CONFIG) => carregarDoApp().calcularLinhaColaborador(lancamento(), colaborador({ rotaId }), config, rotas(...adicionais));

  test('rota com adicional 9,60: V.T. 387,60 e Flash 1.109,60 (cálculo preservado)', () => {
    const c = calc('rota_a');
    assert.deepEqual([c.valorVA, c.valorVT, c.totalFlash], [722, 387.6, 1109.6]);
  });

  test('rota com adicional 22,70: adicional mensal 431,30, V.T. total 636,50 e Flash 1.358,50 — a partir dos parâmetros', () => {
    const c = calc('rota_b');
    assert.equal(Math.round((c.valorVT - 205.2) * 100) / 100, 431.3);
    assert.deepEqual([c.valorVA, c.valorVT, c.totalFlash], [722, 636.5, 1358.5]);
  });

  test('os valores vêm dos parâmetros, não de números fixos: mudar adicional ou V.T. diário muda o resultado', () => {
    assert.equal(calc('rota_b', [9.6, 25]).valorVT, 680.2); // 19 × (10,80 + 25,00)
    assert.equal(calc('rota_b', [9.6, 22.7], { valorDiarioVA: 38, valorDiarioVT: 12 }).valorVT, 659.3); // 19 × (12,00 + 22,70)
  });

  test('vínculo com rota inexistente (a causa observada): o cálculo existente cai no V.T. comum, 205,20', () => {
    const c = calc('id_de_rota_que_nao_existe_mais');
    assert.deepEqual([c.valorVA, c.valorVT, c.totalFlash], [722, 205.2, 927.2]);
  });

  test('corrigir o vínculo (escolher a rota e salvar no cadastro existente) basta: sem a rota 205,20, com a rota 636,50', () => {
    assert.equal(calc(null).valorVT, 205.2);
    assert.equal(calc('rota_b').valorVT, 636.5);
  });

  test('o cadastro existente permite selecionar e salvar a rota (nenhum mecanismo novo foi criado)', () => {
    assert.ok(html.includes('<select id="input-rota">'), 'seletor "Tipo de V.T." do cadastro');
    assert.ok(html.includes('document.getElementById(\'input-rota\').value = c.rotaId'), 'o formulário carrega o vínculo atual');
    assert.ok(/const rotaId = document\.getElementById\('input-rota'\)\.value \|\| null;/.test(html), 'o salvamento lê a rota escolhida');
    assert.ok(/payloadComum = \{[\s\S]*?rotaId[\s\S]*?\}/.test(html) && html.includes("updateDoc(doc(db, 'colaboradores', editandoColaboradorId), payloadComum)"), 'e grava no colaborador');
  });

  test('sem exceção por nome no cálculo da rota', () => {
    assert.ok(!/vit[oó]ria|thail/i.test(codigoCalculo));
  });
});

describe('limites do PR: nada além dos três itens', () => {
  test('as funcionalidades fora do escopo NÃO estão no app (preservadas em outra branch)', () => {
    for (const proibido of ['vigencias', 'apuracao', 'faltasAtestadoRevisao', 'diasAusenciaDesconto', 'painel-conferencia', 'Fechar competência', 'Revisar competência', 'regraFerias', 'mes-inteiro', 'htmlSeguro', 'resumirPorMes']) {
      assert.ok(!html.includes(proibido), `fora do escopo: ${proibido}`);
    }
  });
});
