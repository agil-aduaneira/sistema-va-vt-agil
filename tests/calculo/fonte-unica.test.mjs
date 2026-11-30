// Fonte única dos valores gravados: em competência com apuração gravada, TODOS os insumos
// (dias, frequência, coparticipação, dias de ausência, bônus) vêm da apuração preservada.
// Alterar o documento do lançamento "por fora" não muda tela, Histórico, Dashboard nem .xlsx.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { carregarCalculo, CONFIG, rotasExemplo, lancamentoNov, colaborador, paraHost } from './helpers.mjs';

const C = carregarCalculo();
const AGORA = '2026-11-30T12:00:00.000Z';
const colabs = () => new Map([
  ['c_a', colaborador({ nome: 'A', valorPlanoSaude: 100 })],
  ['c_b', colaborador({ nome: 'B', rotaId: 'r_longa' })],
]);
const lancs = () => [
  lancamentoNov({ id: '2026-11_c_a', colaboradorId: 'c_a', coParticipacao: 12.5, faltasJustificadas: 1, diasAusenciaDesconto: 2 }),
  lancamentoNov({ id: '2026-11_c_b', colaboradorId: 'c_b', faltasAtestado: 1 }),
];
const gravar = ls => {
  const plano = C.planejarGravacaoApuracao({ lancamentos: ls, colaboradores: colabs(), config: CONFIG, rotasMap: rotasExemplo(), origem: 'fechamento', agoraISO: AGORA });
  for (const op of plano.operacoes) ls.find(l => l.id === op.id).apuracao = paraHost(op.apuracao);
  return ls;
};
const itens = (ls, cs = colabs(), config = CONFIG, rotas = rotasExemplo()) => ls.map(l => {
  const r = C.linhaApurada(l, cs.get(l.colaboradorId), config, rotas);
  return { l, c: C.colaboradorParaExibicao(l, cs.get(l.colaboradorId)), calc: r.calc, congelada: r.congelada, origem: r.origem };
});
const planilha = ls => C.montarPlanilhaMes('2026-11', itens(ls));
const dicionario = (p, i) => Object.fromEntries(p.header.map((h, k) => [h, p.rows[i][k]]));

describe('a apuração gravada carrega todos os insumos exibidos', () => {
  test('dias, frequência, coparticipação, dias de ausência, decisão sobre o antigo e bônus estão gravados', () => {
    const ls = gravar(lancs());
    const a = ls[0].apuracao;
    assert.equal(a.versao, 2);
    assert.deepEqual([a.diasNoMes, a.diasNaoUteis, a.diasHomeOffice, a.coParticipacao], [30, 11, 0, 12.5]);
    assert.deepEqual([a.faltasJustificadas, a.faltasInjustificadas, a.quantidadeAtestados], [1, 0, 0]);
    assert.deepEqual([a.diasAusenciaDesconto, a.diasAusencia, a.bonus], [2, 2, 300]);
    assert.equal(ls[1].apuracao.faltasAtestado, 1);
    assert.equal(ls[1].apuracao.dependeDeRevisao, true, 'o total gravado diz que depende de revisão');
  });
});

describe('alterações FORA do fluxo de revisão não mudam a apresentação de uma apuração gravada', () => {
  // tudo o que um editor externo poderia mexer no documento do lançamento depois de gravado
  const sabotar = ls => {
    for (const l of ls) Object.assign(l, { diasNoMes: 31, diasNaoUteis: 0, diasHomeOffice: 9, coParticipacao: 999, faltasJustificadas: 9, faltasInjustificadas: 9, quantidadeAtestados: 9, faltasAtestado: 7, diasAusenciaDesconto: 5, faltasAtestadoRevisao: { decisao: 'remover', em: 'x' } });
    return ls;
  };

  test('tela (insumos exibidos), bônus, dias de ausência e dependência de revisão continuam os gravados', () => {
    const ls = gravar(lancs());
    const antes = ls.map(l => paraHost({ exib: C.lancamentoParaExibicao(l), bonus: C.bonusDaLinha(l), dias: C.diasAusenciaDaLinha(l), rev: C.linhaDependeDeRevisao(l) }));
    sabotar(ls);
    const depois = ls.map(l => paraHost({ exib: C.lancamentoParaExibicao(l), bonus: C.bonusDaLinha(l), dias: C.diasAusenciaDaLinha(l), rev: C.linhaDependeDeRevisao(l) }));
    for (const k of ['diasNoMes', 'diasNaoUteis', 'diasHomeOffice', 'coParticipacao', 'faltasJustificadas', 'faltasInjustificadas', 'quantidadeAtestados', 'faltasAtestado']) {
      assert.equal(depois[0].exib[k], antes[0].exib[k], k);
      assert.equal(depois[1].exib[k], antes[1].exib[k], k);
    }
    assert.deepEqual(depois.map(d => [d.bonus, d.dias, d.rev]), antes.map(d => [d.bonus, d.dias, d.rev]));
  });

  test('.xlsx: toda a planilha (inclusive coparticipação, frequência, bônus e totais) é idêntica antes e depois', () => {
    const ls = gravar(lancs());
    const antes = paraHost(planilha(ls));
    sabotar(ls);
    const depois = paraHost(planilha(ls));
    assert.deepEqual(depois, antes);
  });

  test('o bônus e o total de bônus do .xlsx vêm de apuracao.bonus, não do lançamento atual', () => {
    const ls = gravar(lancs());
    assert.equal(ls[0].apuracao.bonus, 300);
    sabotar(ls); // com a frequência sabotada o cálculo ao vivo daria 0 (injustificadas > 0)
    assert.equal(C.calcularBonusAssiduidade(C.lancamentoParaExibicao({ ...ls[0], apuracao: undefined })), 0, 'ao vivo, os dados sabotados dariam 0');
    const p = planilha(ls);
    assert.equal(dicionario(p, 0)['BÔNUS APURADO'], 300);
    assert.equal(p.rows.at(-1)[p.header.indexOf('BÔNUS APURADO')], 600);
    assert.equal(dicionario(p, 0)['CO-PART.'], 12.5);
    assert.deepEqual([dicionario(p, 0)['FALTAS JUSTIFICADAS (DIAS)'], dicionario(p, 0)['DIAS DE AUSÊNCIA (DESCONTO V.R./V.T.)']], [1, 2]);
  });

  test('parâmetros, rota, cadastro e colaborador removido também não mudam a linha gravada', () => {
    const ls = gravar(lancs());
    const antes = paraHost(planilha(ls));
    const config = { valorDiarioVA: 99, valorDiarioVT: 99 };
    const rotas = new Map([['r_longa', { nome: 'X', valorAdicional: 99 }]]);
    const cs = new Map([['c_a', colaborador({ nome: 'RENOMEADO', recebeVA: false, valorPlanoSaude: 1 })]]); // c_b removido
    const depois = paraHost(C.montarPlanilhaMes('2026-11', itens(ls, cs, config, rotas)));
    assert.deepEqual(depois, antes);
  });
});

describe('totais consistentes entre tela, Histórico, Dashboard e .xlsx, sem misturar gravado e atual', () => {
  test('mês misto (uma linha gravada e outra aberta): as quatro fontes dão o mesmo total', () => {
    const ls = lancs();
    const plano = C.planejarGravacaoApuracao({ lancamentos: ls, colaboradores: colabs(), config: CONFIG, rotasMap: rotasExemplo(), origem: 'fechamento', agoraISO: AGORA, mes: '2026-11' });
    ls.find(l => l.id === plano.operacoes[0].id).apuracao = paraHost(plano.operacoes[0].apuracao); // só a primeira
    // "hoje" mudou: a linha aberta passa a usar o novo parâmetro, a gravada não
    const config = { valorDiarioVA: 40, valorDiarioVT: 10.8 };
    const tela = Math.round(itens(ls, colabs(), config).reduce((s, i) => s + i.calc.totalFlash, 0) * 100) / 100;
    const resumo = C.resumirPorMes(ls, colabs(), config, rotasExemplo()).get('2026-11');
    const p = C.montarPlanilhaMes('2026-11', itens(ls, colabs(), config));
    assert.equal(resumo.totalFlash, tela);
    assert.equal(p.rows.at(-1)[p.header.indexOf('FLASH')], tela);
    assert.deepEqual([resumo.gravadas, resumo.naoGravadas], [1, 1]);
    // a gravada segue a 38,00; a aberta já usa 40,00
    assert.equal(dicionario(p, 0)['V.R.'], 17 * 38);
    assert.equal(dicionario(p, 1)['V.R.'], 18 * 40);
  });
});

describe('compatibilidade: apuração de versão antiga (sem os campos novos) cai no lançamento campo a campo', () => {
  test('sem frequência/bônus gravados, usa o lançamento e calcula o bônus', () => {
    const l = lancamentoNov({ id: 'x', colaboradorId: 'c_a', faltasJustificadas: 2 });
    l.apuracao = { versao: 1, diasUteis: 19, valorVA: 722, valorVT: 205.2, totalFlash: 927.2, totalPlano: 0 };
    assert.equal(C.bonusDaLinha(l), 150);
    assert.equal(C.lancamentoParaExibicao(l).faltasJustificadas, 2);
  });
});

describe('revisão de um campo parte dos insumos PRESERVADOS (não reprecifica a linha com dados de hoje)', () => {
  const revisarCampo = (l, campo, valor) => {
    const exibido = C.lancamentoParaExibicao(l);
    const novoL = { ...exibido, [campo]: valor };
    return C.montarApuracao(novoL, null, C.calcularComInsumosPreservados(novoL, l.apuracao), 'revisada', AGORA);
  };

  test('sem nada mais ter mudado, o resultado é IDÊNTICO ao do cálculo completo (equivalência)', () => {
    const ls = gravar(lancs());
    for (const [i, campo, valor] of [[0, 'diasNaoUteis', 12], [0, 'diasAusenciaDesconto', 1], [1, 'diasHomeOffice', 4], [1, 'diasAusenciaDesconto', 3], [0, 'coParticipacao', 20]]) {
      const l = ls[i];
      const exibido = C.lancamentoParaExibicao(l);
      const novoL = { ...exibido, [campo]: valor };
      const completo = C.calcularLinhaColaborador(novoL, colabs().get(l.colaboradorId), CONFIG, rotasExemplo());
      const pres = revisarCampo(l, campo, valor);
      for (const k of ['diasUteis', 'valorVA', 'valorVT', 'totalFlash', 'totalPlano']) assert.equal(pres[k], completo[k], `${l.id} ${campo}: ${k}`);
    }
  });

  test('cadastro, parâmetros, rota e férias de HOJE não entram: editar os dias mexe só no efeito dos dias', () => {
    const ls = gravar(lancs());
    const l = ls[1]; // B: rota longa; V.R. 38, V.T. 10,80 + 22,70
    // "hoje" tudo mudou -- e as férias passaram a cobrir o mês (zerariam tudo se fossem consultadas)
    const nova = revisarCampo(l, 'diasNaoUteis', 12);
    // 30 − 12 (não úteis revisados) − 1 (campo antigo, ainda descontando) = 17 dias; V.R. 38,00 e V.T. 10,80 + 22,70 preservados
    assert.deepEqual([nova.diasUteis, nova.valorVA, nova.valorVT], [17, 17 * 38, 17 * 33.5], 'valores diários, adicional e elegibilidade preservados');
    assert.equal(nova.origem, 'revisada');
    assert.equal(nova.rotaNome, 'Intermunicipal - Rota Longa');
  });

  test('preserva o resultado da regra de férias gravado (não consulta as férias de agora)', () => {
    const ferias = { c_a: [{ gozadaInicio: '2026-11-01', gozadaFim: '2026-11-30' }] };
    const Cf = carregarCalculo({ ferias });
    const l = lancamentoNov({ id: '2026-11_c_a', colaboradorId: 'c_a' });
    const plano = Cf.planejarGravacaoApuracao({ lancamentos: [l], colaboradores: colabs(), config: CONFIG, rotasMap: rotasExemplo(), origem: 'fechamento', agoraISO: AGORA });
    l.apuracao = paraHost(plano.operacoes[0].apuracao);
    assert.equal(l.apuracao.valorVA, 0);
    // as férias foram apagadas depois: uma revisão de dias NÃO passa a pagar V.R./V.T.
    const novoL = { ...Cf.lancamentoParaExibicao(l), diasNaoUteis: 12 };
    const nova = Cf.calcularComInsumosPreservados(novoL, l.apuracao);
    assert.deepEqual([nova.valorVA, nova.valorVT, nova.deFerias], [0, 0, true]);
  });

  test('funciona com colaborador removido e atualiza avisos que dependem dos dados (dias úteis, legado)', () => {
    const ls = gravar(lancs());
    const l = ls[1]; // B: legado 1 pendente
    assert.equal(C.linhaDependeDeRevisao(l), true);
    const comDecisao = { ...C.lancamentoParaExibicao(l), faltasAtestadoRevisao: { decisao: 'remover', em: AGORA } };
    const nova = C.montarApuracao(comDecisao, null, C.calcularComInsumosPreservados(comDecisao, l.apuracao), 'revisada', AGORA);
    assert.equal(nova.dependeDeRevisao, false);
    assert.equal(nova.diasUteis, 19, 'desconto removido');
    assert.ok(!nova.avisos.some(a => a.codigo.startsWith('legado')));
  });
});

describe('revisão explícita e rastreável: o registro de revisão', () => {
  test('o registro de revisão compara a apuração antiga com a nova e guarda o motivo', () => {
    const ls = gravar(lancs());
    const antes = ls[0].apuracao;
    const exibido = C.lancamentoParaExibicao(ls[0]);
    const novoL = { ...exibido, diasAusenciaDesconto: 1 };
    const calc = C.calcularComInsumosPreservados(novoL, antes);
    const depois = C.montarApuracao(novoL, colabs().get('c_a'), calc, 'revisada', AGORA);
    const reg = paraHost(C.montarRegistroRevisao({ motivo: 'ajuste confirmado', campo: 'diasAusenciaDesconto', de: exibido.diasAusenciaDesconto, para: 1, antes, depois, agoraISO: AGORA }));
    assert.equal(reg.motivo, 'ajuste confirmado');
    assert.deepEqual([reg.de, reg.para], [2, 1]);
    assert.deepEqual(reg.mudancas.map(m => m.campo).sort(), ['diasUteis', 'totalFlash', 'valorVA', 'valorVT']);
  });
});
