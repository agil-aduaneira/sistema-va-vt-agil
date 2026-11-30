// Cenário EXATO do chamado "benefícios zerados com 19 dias úteis" (campos relevantes lidos na tela
// real em 30/11/2026, sem identificar a pessoa):
//   cadastro: V.R. "Recebe", V.T. "Recebe", Ativo, sem rota;
//   férias: início 05/10/2026, final 03/11/2026, retorno 04/11/2026;
//   lançamento de novembro: Mês 30 · Não úteis 11 · Home 0 · sem ausências nem atestados ·
//   Dias úteis 19 · Bônus R$ 300,00 · V.R./V.T./Flash R$ 0,00.
// DIAGNÓSTICO, não erro: é a regra de férias EXISTENTE (qualquer dia de férias no mês zera V.R./V.T. do
// mês inteiro). Estes testes afirmam que a regra NÃO foi alterada e que a tela explica o motivo.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { carregarCalculo, carregarReferencia, lerIndexHtml, CONFIG, rotasExemplo, lancamentoNov, colaborador, paraHost } from './helpers.mjs';

const FERIAS_PARCIAIS = { c_ferias: [{ gozadaInicio: '2026-10-05', gozadaFim: '2026-11-03' }] };
const colabFerias = () => colaborador({ nome: 'COLABORADOR TESTE', recebeVA: true, recebeVT: true, statusColaborador: 'ATIVO', ativo: true, rotaId: null });
const nov = () => lancamentoNov({ colaboradorId: 'c_ferias', faltasAtestado: 0 });

describe('quadro exato do chamado — comportamento da regra de férias existente', () => {
  test('implementação validada (8efdbce) e a atual mostram o MESMO quadro: 19 dias, bônus 300, tudo zerado', () => {
    const ref = carregarReferencia({ ferias: FERIAS_PARCIAIS }).calcularLinhaColaborador(nov(), colabFerias(), CONFIG, rotasExemplo());
    const novo = carregarCalculo({ ferias: FERIAS_PARCIAIS });
    const calc = novo.calcularLinhaColaborador(nov(), colabFerias(), CONFIG, rotasExemplo());
    for (const c of [ref, calc]) assert.deepEqual([c.diasUteis, c.valorVA, c.valorVT, c.totalFlash], [19, 0, 0, 0]);
    assert.equal(novo.calcularBonusAssiduidade(nov()), 300);
    assert.equal(calc.deFerias, true);
  });

  test('o cadastro "Recebe" sozinho NÃO zera: sem as férias o mesmo colaborador recebe 722,00 / 205,20 / 927,20', () => {
    const calc = carregarCalculo().calcularLinhaColaborador(nov(), colabFerias(), CONFIG, rotasExemplo());
    assert.deepEqual([calc.valorVA, calc.valorVT, calc.totalFlash], [722, 205.2, 927.2]);
  });

  test('a tela explica a causa: férias tocam 3 dias de novembro, regra de férias', () => {
    const calc = carregarCalculo({ ferias: FERIAS_PARCIAIS }).calcularLinhaColaborador(nov(), colabFerias(), CONFIG, rotasExemplo());
    assert.equal(calc.ferias.diasCobertos, 3);
    assert.equal(calc.ferias.cobreMes, false);
    assert.deepEqual(paraHost(calc.ferias.periodos), [{ inicio: '2026-10-05', fim: '2026-11-03' }]);
    assert.match(calc.avisos.find(a => a.codigo === 'ferias').texto, /3 dia\(s\).*regra de férias/);
  });
});

describe('a regra de férias NÃO foi alterada', () => {
  const calcular = (ferias, lanc = nov(), config = CONFIG) => carregarCalculo({ ferias }).calcularLinhaColaborador(lanc, colabFerias(), config, rotasExemplo());

  test('qualquer dia de férias no mês zera o mês: 1 dia, parcial ou mês inteiro dão o mesmo zero', () => {
    for (const periodo of [
      { gozadaInicio: '2026-11-30', gozadaFim: '2026-12-20' },  // 1 dia
      { gozadaInicio: '2026-10-05', gozadaFim: '2026-11-03' },  // parcial
      { gozadaInicio: '2026-11-01', gozadaFim: '2026-11-30' },  // mês inteiro
    ]) {
      const c = calcular({ c_ferias: [periodo] });
      assert.deepEqual([c.valorVA, c.valorVT, c.totalFlash], [0, 0, 0], JSON.stringify(periodo));
    }
  });

  test('férias fora do mês ou de outro colaborador não zeram', () => {
    assert.equal(calcular({ c_ferias: [{ gozadaInicio: '2026-09-01', gozadaFim: '2026-10-31' }] }).totalFlash, 927.2);
    assert.equal(calcular({ c_outro: [{ gozadaInicio: '2026-11-01', gozadaFim: '2026-11-30' }] }).totalFlash, 927.2);
  });

  test('qualquer "parâmetro de regra de férias" gravado é IGNORADO: não existe regra alternativa', () => {
    const configComRegra = { ...CONFIG, regraFerias: 'mes-inteiro', vigencias: { '2026-11': { regraFerias: 'mes-inteiro', registradoEm: 'x' } } };
    const c = calcular(FERIAS_PARCIAIS, nov(), configComRegra);
    assert.deepEqual([c.valorVA, c.valorVT, c.totalFlash], [0, 0, 0]);
    assert.ok(!('regraFerias' in c.insumos));
  });

  test('o código não oferece alternativa de regra de férias (nem constante, nem tela, nem parâmetro)', () => {
    const html = lerIndexHtml();
    for (const proibido of ['mes-inteiro', 'REGRA_FERIAS', 'select-regra-ferias', 'qualquer-sobreposicao', 'ferias-parciais']) {
      assert.ok(!html.includes(proibido), `não deveria existir: ${proibido}`);
    }
    // só o teste acima injeta "regraFerias" para provar que é ignorado; o app não o lê
    assert.ok(!/config\.regraFerias|\.regraFerias/.test(html), 'o app não deve ler regraFerias');
  });

  test('sem exceção por nome e sem alterar férias nem elegibilidade', () => {
    const ferias = { c_x: [{ gozadaInicio: '2026-10-05', gozadaFim: '2026-11-03' }], c_y: [{ gozadaInicio: '2026-10-05', gozadaFim: '2026-11-03' }] };
    const antes = JSON.stringify(ferias);
    const c = carregarCalculo({ ferias });
    for (const [id, nome] of [['c_x', 'FULANO'], ['c_y', 'CICLANO']]) {
      const r = c.calcularLinhaColaborador(lancamentoNov({ colaboradorId: id }), colaborador({ nome, recebeVA: true, recebeVT: true }), CONFIG, rotasExemplo());
      assert.equal(r.totalFlash, 0, nome);
    }
    assert.equal(JSON.stringify(ferias), antes);
  });
});

describe('proteção do histórico contra alteração retroativa de férias (sem mudar a regra)', () => {
  const C = carregarCalculo();
  const hoje = new Date('2026-11-30T12:00:00');
  const lancs = [
    { mesReferencia: '2026-09', colaboradorId: 'c' },
    { mesReferencia: '2026-10', colaboradorId: 'c' },
    { mesReferencia: '2026-11', colaboradorId: 'c' },
  ];
  const gravado = { diasUteis: 19, valorVA: 0, valorVT: 0, totalFlash: 0, totalPlano: 0 };

  test('períodos tocam os meses corretos', () => {
    assert.deepEqual(paraHost(C.mesesTocadosPorFerias({ gozadaInicio: '2026-10-05', gozadaFim: '2026-11-03' })), ['2026-10', '2026-11']);
    assert.deepEqual(paraHost(C.mesesTocadosPorFerias({ gozadaInicio: '2026-12-20', gozadaFim: '2027-01-10' })), ['2026-12', '2027-01']);
    assert.deepEqual(paraHost(C.mesesTocadosPorFerias({ gozadaInicio: null, gozadaFim: null })), []);
  });

  test('apagar férias que tocam mês anterior SEM apuração gravada é barrado (lista o mês exposto)', () => {
    const expostas = C.competenciasExpostasPorFerias({ gozadaInicio: '2026-10-05', gozadaFim: '2026-11-03' }, null, lancs, hoje);
    assert.deepEqual(paraHost(expostas), ['2026-10']); // novembro é a competência atual: segue ao vivo
  });

  test('mês anterior COM apuração gravada está protegido e não bloqueia', () => {
    const comGravacao = lancs.map(l => (l.mesReferencia === '2026-10' ? { ...l, apuracao: gravado } : l));
    assert.deepEqual(paraHost(C.competenciasExpostasPorFerias({ gozadaInicio: '2026-10-05', gozadaFim: '2026-11-03' }, null, comGravacao, hoje)), []);
  });

  test('criar férias em mês anterior sem apuração também é barrado; datas que não mudam de mês não bloqueiam', () => {
    assert.deepEqual(paraHost(C.competenciasExpostasPorFerias(null, { gozadaInicio: '2026-09-10', gozadaFim: '2026-09-25' }, lancs, hoje)), ['2026-09']);
    // editar só dentro do mesmo conjunto de meses não muda resultado algum
    assert.deepEqual(paraHost(C.competenciasExpostasPorFerias({ gozadaInicio: '2026-10-05', gozadaFim: '2026-11-03' }, { gozadaInicio: '2026-10-07', gozadaFim: '2026-11-10' }, lancs, hoje)), []);
  });

  test('férias futuras ou da competência atual não bloqueiam; colaborador sem lançamento no mês não é exposto', () => {
    assert.deepEqual(paraHost(C.competenciasExpostasPorFerias(null, { gozadaInicio: '2026-11-10', gozadaFim: '2026-12-10' }, lancs, hoje)), []);
    assert.deepEqual(paraHost(C.competenciasExpostasPorFerias(null, { gozadaInicio: '2026-07-01', gozadaFim: '2026-07-30' }, lancs, hoje)), []);
  });

  test('a competência atual vem do relógio: em 05/03/2027 novembro/2026 passa a ser "anterior"', () => {
    const depois = new Date('2027-03-05T12:00:00');
    assert.deepEqual(paraHost(C.competenciasExpostasPorFerias(null, { gozadaInicio: '2026-11-10', gozadaFim: '2026-11-20' }, lancs, depois)), ['2026-11']);
  });
});
