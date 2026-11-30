// Cenário EXATO do chamado "benefícios zerados com 19 dias úteis" (campos relevantes lidos na tela real em 30/11/2026, sem identificar a pessoa):
//   cadastro: V.R. "Recebe", V.T. "Recebe", Ativo, sem rota;
//   férias: início 05/10/2026, final 03/11/2026, retorno 04/11/2026;
//   lançamento de novembro: Mês 30 · Não úteis 11 · Home 0 · sem ausências nem atestados ·
//   Dias úteis 19 · Bônus R$ 300,00 · V.R./V.T./Flash R$ 0,00.
// Prova: a ÚNICA causa que reproduz esse quadro com cadastro "Recebe" é a regra de férias
// (qualquer dia de férias no mês zera V.R./V.T. do mês inteiro).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { carregarCalculo, carregarReferencia, CONFIG, rotasExemplo, lancamentoNov, colaborador, paraHost } from './helpers.mjs';

const FERIAS_PARCIAIS = { c_ferias: [{ gozadaInicio: '2026-10-05', gozadaFim: '2026-11-03' }] };
const colabFerias = () => colaborador({ nome: 'COLABORADOR TESTE', recebeVA: true, recebeVT: true, statusColaborador: 'ATIVO', ativo: true, rotaId: null });
const nov = () => lancamentoNov({ colaboradorId: 'c_ferias', faltasAtestado: 0 });
const out = () => ({ mesReferencia: '2026-10', colaboradorId: 'c_ferias', diasNoMes: 31, diasNaoUteis: 9, diasHomeOffice: 0, faltasAtestado: 0, coParticipacao: 0 });

describe('Férias parciais — reprodução do quadro exato com a regra validada', () => {
  test('implementação validada (8efdbce) e a nova (regra padrão) mostram o MESMO quadro: 19 dias, bônus 300, tudo zerado', () => {
    const ref = carregarReferencia({ ferias: FERIAS_PARCIAIS }).calcularLinhaColaborador(nov(), colabFerias(), CONFIG, rotasExemplo());
    const novo = carregarCalculo({ ferias: FERIAS_PARCIAIS });
    const calc = novo.calcularLinhaColaborador(nov(), colabFerias(), CONFIG, rotasExemplo());
    for (const c of [ref, calc]) {
      assert.deepEqual([c.diasUteis, c.valorVA, c.valorVT, c.totalFlash], [19, 0, 0, 0]);
    }
    assert.equal(novo.calcularBonusAssiduidade(nov()), 300);
    assert.equal(calc.deFerias, true);
  });

  test('o cadastro "Recebe" sozinho NÃO zera: sem as férias o mesmo colaborador recebe 722,00 / 205,20 / 927,20', () => {
    const calc = carregarCalculo().calcularLinhaColaborador(nov(), colabFerias(), CONFIG, rotasExemplo());
    assert.deepEqual([calc.valorVA, calc.valorVT, calc.totalFlash], [722, 205.2, 927.2]);
  });

  test('a tela passa a dizer a causa: férias tocam 3 dias de novembro (01 a 03/11)', () => {
    const calc = carregarCalculo({ ferias: FERIAS_PARCIAIS }).calcularLinhaColaborador(nov(), colabFerias(), CONFIG, rotasExemplo());
    assert.equal(calc.ferias.diasCobertos, 3);
    assert.equal(calc.ferias.cobreMes, false);
    assert.deepEqual(paraHost(calc.ferias.periodos), [{ inicio: '2026-10-05', fim: '2026-11-03' }]);
    assert.match(calc.avisos.find(a => a.codigo === 'ferias').texto, /3 dia\(s\)/);
  });
});

describe('Férias parciais — a regra de férias como parâmetro com vigência (padrão = regra validada)', () => {
  const configComRegra = (regra, inicio) => ({ ...CONFIG, vigencias: { [inicio]: { regraFerias: regra, registradoEm: '2026-11-30T12:00:00.000Z' } } });

  test('sem parâmetro registrado, nada muda: segue zerando (regra validada preservada)', () => {
    const calc = carregarCalculo({ ferias: FERIAS_PARCIAIS }).calcularLinhaColaborador(nov(), colabFerias(), CONFIG, rotasExemplo());
    assert.equal(calc.totalFlash, 0);
    assert.equal(calc.insumos.regraFerias, 'qualquer-sobreposicao');
  });

  test('regra "só se as férias cobrem o mês inteiro" a partir de 2026-11: novembro = 722,00 / 205,20 / 927,20', () => {
    const calc = carregarCalculo({ ferias: FERIAS_PARCIAIS }).calcularLinhaColaborador(nov(), colabFerias(), configComRegra('mes-inteiro', '2026-11'), rotasExemplo());
    assert.deepEqual([calc.diasUteis, calc.valorVA, calc.valorVT, calc.totalFlash], [19, 722, 205.2, 927.2]);
    assert.equal(calc.deFerias, false);
    assert.ok(Array.from(calc.avisos, a => a.codigo).includes('ferias-parciais'), 'avisa que há férias parciais no mês');
  });

  test('outubro continua pela regra antiga (vigência só começa em novembro): o histórico não muda', () => {
    const config = configComRegra('mes-inteiro', '2026-11');
    const calc = carregarCalculo({ ferias: FERIAS_PARCIAIS }).calcularLinhaColaborador(out(), colabFerias(), config, rotasExemplo());
    assert.deepEqual([calc.valorVA, calc.valorVT, calc.totalFlash], [0, 0, 0]);
    assert.equal(calc.insumos.regraFerias, 'qualquer-sobreposicao');
  });

  test('com a regra nova, férias que cobrem o mês inteiro continuam zerando', () => {
    const ferias = { c_ferias: [{ gozadaInicio: '2026-10-20', gozadaFim: '2026-12-05' }] };
    const calc = carregarCalculo({ ferias }).calcularLinhaColaborador(nov(), colabFerias(), configComRegra('mes-inteiro', '2026-11'), rotasExemplo());
    assert.equal(calc.totalFlash, 0);
    assert.equal(calc.ferias.cobreMes, true);
  });

  test('dois períodos seguidos que juntos cobrem o mês inteiro também zeram', () => {
    const ferias = { c_ferias: [{ gozadaInicio: '2026-10-25', gozadaFim: '2026-11-14' }, { gozadaInicio: '2026-11-15', gozadaFim: '2026-12-10' }] };
    const calc = carregarCalculo({ ferias }).calcularLinhaColaborador(nov(), colabFerias(), configComRegra('mes-inteiro', '2026-11'), rotasExemplo());
    assert.equal(calc.totalFlash, 0);
  });

  test('vale para qualquer colaborador com o mesmo quadro (sem exceção por nome) e não remove férias nem altera elegibilidade', () => {
    const ferias = { c_x: [{ gozadaInicio: '2026-10-05', gozadaFim: '2026-11-03' }], c_y: [{ gozadaInicio: '2026-10-05', gozadaFim: '2026-11-03' }] };
    const antes = JSON.stringify(ferias);
    const c = carregarCalculo({ ferias });
    for (const [id, nome] of [['c_x', 'FULANO'], ['c_y', 'CICLANO']]) {
      const r = c.calcularLinhaColaborador(lancamentoNov({ colaboradorId: id }), colaborador({ nome, recebeVA: true, recebeVT: true }), configComRegra('mes-inteiro', '2026-11'), rotasExemplo());
      assert.equal(r.totalFlash, 927.2, nome);
    }
    assert.equal(JSON.stringify(ferias), antes, 'os períodos de férias permanecem intactos');
  });

  test('a vigência da regra pode ser futura: novembro segue zerando, dezembro já usa a regra nova', () => {
    const config = configComRegra('mes-inteiro', '2026-12');
    const ferias = { c_ferias: [{ gozadaInicio: '2026-11-20', gozadaFim: '2026-12-02' }] };
    const c = carregarCalculo({ ferias });
    const novFerias = c.calcularLinhaColaborador(nov(), colabFerias(), config, rotasExemplo());
    const dez = c.calcularLinhaColaborador({ ...nov(), mesReferencia: '2026-12', diasNoMes: 31, diasNaoUteis: 9 }, colabFerias(), config, rotasExemplo());
    assert.equal(novFerias.totalFlash, 0);
    assert.equal(dez.totalFlash, 1073.6); // 22 dias × (38,00 + 10,80)
  });
});
