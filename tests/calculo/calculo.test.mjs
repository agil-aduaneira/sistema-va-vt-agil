import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { carregarCalculo, CONFIG, rotasExemplo, lancamentoNov, colaborador } from './helpers.mjs';

const calcular = (entry, colab, { rotas = rotasExemplo(), ferias, config = CONFIG } = {}) =>
  carregarCalculo({ ferias }).calcularLinhaColaborador(entry, colab, config, rotas);

// Array.from: os arrays do bloco rodam em outro "realm" (vm) e não são deepStrictEqual a arrays do host.
const codigos = calc => Array.from(calc.avisos, a => a.codigo);

describe('V.R./V.T. — referência de 19 dias úteis', () => {
  test('colaborador sem rota: V.R. 722,00 · V.T. 205,20 · Flash 927,20', () => {
    const calc = calcular(lancamentoNov(), colaborador());
    assert.equal(calc.diasUteis, 19);
    assert.equal(calc.valorVA, 722);
    assert.equal(calc.valorVT, 205.2);
    assert.equal(calc.totalFlash, 927.2);
    assert.equal(calc.avisos.length, 0, 'sem aviso quando está tudo normal');
  });

  test('Thailândia (rota +9,60/dia): V.T. 387,60 · Flash 1.109,60 — resultado preservado', () => {
    const calc = calcular(lancamentoNov(), colaborador({ rotaId: 'r_thailandia' }));
    assert.equal(calc.valorVA, 722);
    assert.equal(calc.valorVT, 387.6); // 205,20 + 19 × 9,60
    assert.equal(calc.totalFlash, 1109.6);
    assert.equal(calc.adicionalRotaDia, 9.6);
  });

  test('Vitória Régia (rota +22,70/dia): V.T. 636,50 · Flash 1.358,50', () => {
    const calc = calcular(lancamentoNov(), colaborador({ rotaId: 'r_vitoria' }));
    assert.equal(calc.valorVA, 722);
    assert.equal(calc.valorVT, 636.5);
    assert.equal(calc.totalFlash, 1358.5);
    // adicional = 19 × 22,70 = 431,30, somado ao V.T. comum (não o substitui nem é dobrado)
    assert.equal(Math.round((calc.valorVT - 205.2) * 100) / 100, 431.3);
    assert.notEqual(calc.valorVT, 431.3);
    assert.notEqual(calc.valorVT, 205.2 + 2 * 431.3);
    assert.equal(calc.avisos.length, 0);
  });

  test('o adicional vale para qualquer colaborador com a rota, sem exceção por nome', () => {
    const calc = carregarCalculo();
    for (const nome of ['COLABORADOR A', 'COLABORADOR B', 'COLABORADOR C']) {
      const c = calc.calcularLinhaColaborador(lancamentoNov(), colaborador({ nome, rotaId: 'r_vitoria' }), CONFIG, rotasExemplo());
      assert.equal(c.valorVT, 636.5, nome);
    }
  });

  test('Home reduz os dias elegíveis ao V.T. (com adicional), mas não o V.R.', () => {
    const calc = calcular(lancamentoNov({ diasHomeOffice: 4 }), colaborador({ rotaId: 'r_vitoria' }));
    assert.equal(calc.diasUteis, 19);
    assert.equal(calc.valorVA, 722);
    assert.equal(calc.valorVT, 502.5); // (19 − 4) × (10,80 + 22,70)
  });
});

describe('rota intermunicipal — vínculo quebrado nunca é silencioso', () => {
  test('rotaId que não existe mais: V.T. sem adicional + aviso explícito', () => {
    const calc = calcular(lancamentoNov(), colaborador({ rotaId: 'r_excluida' }));
    assert.equal(calc.valorVT, 205.2);
    assert.equal(calc.rota.status, 'rota-inexistente');
    assert.ok(codigos(calc).includes('rota-inexistente'));
  });

  test('valor adicional inválido: aviso (não vira NaN nem R$ 0,00 escondido)', () => {
    const rotas = new Map([['r_x', { nome: 'Rota X', valorAdicional: 'abc' }]]);
    const calc = calcular(lancamentoNov(), colaborador({ rotaId: 'r_x' }), { rotas });
    assert.equal(calc.valorVT, 205.2);
    assert.ok(Number.isFinite(calc.valorVT));
    assert.equal(calc.rota.status, 'valor-invalido');
    assert.ok(codigos(calc).includes('rota-valor-invalido'));
  });

  test('valor adicional salvo como texto "22,70" é entendido', () => {
    const rotas = new Map([['r_t', { nome: 'Rota T', valorAdicional: '22,70' }]]);
    const calc = calcular(lancamentoNov(), colaborador({ rotaId: 'r_t' }), { rotas });
    assert.equal(calc.valorVT, 636.5);
  });

  test('rotaId com espaços nas pontas ainda encontra a rota', () => {
    const calc = calcular(lancamentoNov(), colaborador({ rotaId: '  r_vitoria ' }));
    assert.equal(calc.valorVT, 636.5);
  });

  test('rotaId vazio/nulo = V.T. normal, sem aviso', () => {
    for (const rotaId of [undefined, null, '', '   ']) {
      const calc = calcular(lancamentoNov(), colaborador({ rotaId }));
      assert.equal(calc.valorVT, 205.2);
      assert.equal(calc.rota.status, 'sem-rota');
      assert.equal(calc.avisos.length, 0);
    }
  });
});

describe('benefícios zerados — o motivo aparece', () => {
  test('cadastro elegível, sem férias: recebe os mesmos valores (nada zera por engano)', () => {
    const calc = calcular(lancamentoNov(), colaborador({ recebeVA: true, recebeVT: true }));
    assert.deepEqual([calc.valorVA, calc.valorVT, calc.totalFlash], [722, 205.2, 927.2]);
  });

  test('campos recebeVA/recebeVT ausentes no cadastro contam como "recebe"', () => {
    const calc = calcular(lancamentoNov(), colaborador());
    assert.deepEqual([calc.valorVA, calc.valorVT], [722, 205.2]);
  });

  test('cadastro "não recebe" zera e explica', () => {
    const calc = calcular(lancamentoNov(), colaborador({ recebeVA: false, recebeVT: false }));
    assert.deepEqual([calc.valorVA, calc.valorVT, calc.totalFlash], [0, 0, 0]);
    assert.equal(calc.diasUteis, 19);
    assert.deepEqual(codigos(calc).sort(), ['nao-recebe-va', 'nao-recebe-vt']);
  });

  test('férias no mês zeram V.R. e V.T. (regra documentada) e explicam', () => {
    const lanc = lancamentoNov({ colaboradorId: 'c_caio' });
    const calc = calcular(lanc, colaborador({ recebeVA: true, recebeVT: true }), { ferias: new Set(['c_caio|2026-11']) });
    assert.deepEqual([calc.valorVA, calc.valorVT, calc.totalFlash], [0, 0, 0]);
    assert.equal(calc.diasUteis, 19);
    assert.deepEqual(codigos(calc), ['ferias']);
  });

  test('férias de OUTRO colaborador ou de outro mês não afetam', () => {
    const lanc = lancamentoNov({ colaboradorId: 'c_caio' });
    const calc = calcular(lanc, colaborador(), { ferias: new Set(['c_outro|2026-11', 'c_caio|2026-10']) });
    assert.equal(calc.totalFlash, 927.2);
  });

  test('parâmetro diário zerado e dias úteis ≤ 0 são sinalizados', () => {
    const semParametros = calcular(lancamentoNov(), colaborador(), { config: { valorDiarioVA: 0, valorDiarioVT: 0 } });
    assert.ok(codigos(semParametros).includes('param-va'));
    assert.ok(codigos(semParametros).includes('param-vt'));
    const semDias = calcular(lancamentoNov({ diasNaoUteis: 30 }), colaborador());
    assert.ok(codigos(semDias).includes('dias-uteis'));
  });

  test('lançamento sem campos numéricos nunca produz NaN e avisa', () => {
    const lanc = lancamentoNov();
    delete lanc.diasHomeOffice;
    delete lanc.coParticipacao;
    const calc = calcular(lanc, colaborador({ rotaId: 'r_vitoria' }));
    for (const k of ['diasUteis', 'valorVA', 'valorVT', 'totalFlash', 'totalPlano']) assert.ok(Number.isFinite(calc[k]), k);
    assert.equal(calc.valorVT, 636.5);
    assert.ok(codigos(calc).includes('campos-ausentes'));
  });
});

describe('ausências — campos específicos, sem desconto duplicado', () => {
  test('faltas justificadas e injustificadas (dias) reduzem os dias úteis de V.R. e V.T.', () => {
    const calc = calcular(lancamentoNov({ faltasJustificadas: 1, faltasInjustificadas: 1 }), colaborador());
    assert.equal(calc.diasUteis, 17);
    assert.equal(calc.valorVA, 646);   // 17 × 38
    assert.equal(calc.valorVT, 183.6); // 17 × 10,80
  });

  test('Atestados (qtd.) é contagem de documentos: não desconta dias', () => {
    const calc = calcular(lancamentoNov({ quantidadeAtestados: 2 }), colaborador());
    assert.equal(calc.diasUteis, 19);
    assert.equal(calc.totalFlash, 927.2);
  });

  test('"Faltas/Atest." legado em competência nova NÃO desconta (um único desconto) e fica pendente de revisão', () => {
    const { legadoFaltasPendente } = carregarCalculo();
    const lanc = lancamentoNov({ faltasAtestado: 1, faltasInjustificadas: 1 }); // mesma ausência lançada nos dois campos
    const calc = calcular(lanc, colaborador());
    assert.equal(calc.diasUteis, 18, 'desconta 1 dia (campo específico), não 2');
    assert.equal(legadoFaltasPendente(lanc), true);
    assert.ok(codigos(calc).includes('legado-faltas'));
  });

  test('valor legado não é convertido em atestados nem em dias automaticamente', () => {
    const lanc = lancamentoNov({ faltasAtestado: 2 });
    const calc = calcular(lanc, colaborador());
    assert.equal(calc.diasUteis, 19);
    assert.equal(lanc.quantidadeAtestados, 0);
    assert.equal(lanc.faltasJustificadas, 0);
    assert.equal(lanc.faltasAtestado, 2, 'o dado original continua intacto');
  });

  test('depois de marcado como revisado, o legado deixa de ser listado', () => {
    const { legadoFaltasPendente } = carregarCalculo();
    const lanc = lancamentoNov({ faltasAtestado: 2, faltasAtestadoRevisadoEm: '2026-11-30T12:00:00.000Z' });
    assert.equal(legadoFaltasPendente(lanc), false);
  });

  test('legado zerado/ausente não gera pendência', () => {
    const { legadoFaltasPendente } = carregarCalculo();
    assert.equal(legadoFaltasPendente(lancamentoNov()), false);
    assert.equal(legadoFaltasPendente(lancamentoNov({ faltasAtestado: 0 })), false);
  });

  test('competências até 2026-10 seguem a regra antiga (histórico não é reprocessado)', () => {
    const lanc = { mesReferencia: '2026-10', colaboradorId: 'c', diasNoMes: 31, diasNaoUteis: 10, diasHomeOffice: 0, faltasAtestado: 2, coParticipacao: 0 };
    const calc = calcular(lanc, colaborador());
    assert.equal(calc.diasUteis, 19); // 31 − 10 − 2
    assert.equal(calc.valorVA, 722);
    assert.equal(calc.avisos.length, 0, 'legado de mês antigo é válido, não é pendência');
  });
});

describe('bônus de assiduidade — regras preservadas', () => {
  const bonus = extra => carregarCalculo().calcularBonusAssiduidade(lancamentoNov(extra));

  test('R$ 300 com frequência vazia, 1 justificada ou até 2 atestados', () => {
    assert.equal(bonus({}), 300);
    assert.equal(bonus({ faltasJustificadas: undefined, faltasInjustificadas: null, quantidadeAtestados: '' }), 300);
    assert.equal(bonus({ faltasJustificadas: 1 }), 300);
    assert.equal(bonus({ quantidadeAtestados: 2 }), 300);
  });
  test('R$ 150 com 2 justificadas', () => assert.equal(bonus({ faltasJustificadas: 2 }), 150));
  test('R$ 0 com injustificada, 3+ justificadas ou 3+ atestados', () => {
    assert.equal(bonus({ faltasInjustificadas: 1 }), 0);
    assert.equal(bonus({ faltasJustificadas: 3 }), 0);
    assert.equal(bonus({ quantidadeAtestados: 3 }), 0);
  });
  test('valor inválido = Pendente (null); mês anterior a 2026-11 não tem bônus', () => {
    assert.equal(bonus({ faltasJustificadas: -1 }), null);
    assert.equal(bonus({ quantidadeAtestados: 1.5 }), null);
    assert.equal(carregarCalculo().calcularBonusAssiduidade({ ...lancamentoNov(), mesReferencia: '2026-10' }), null);
  });
  test('o bônus não entra no Flash (V.R. + V.T.)', () => {
    const calc = calcular(lancamentoNov(), colaborador());
    assert.equal(calc.totalFlash, calc.valorVA + calc.valorVT);
  });
  test('o bônus independe dos dias de Home e da rota', () => {
    assert.equal(bonus({ diasHomeOffice: 5 }), 300);
  });
});

describe('exportação .xlsx', () => {
  const montar = (mes, itens) => carregarCalculo().montarPlanilhaMes(mes, itens);
  const item = (lanc, colab, config = CONFIG) => {
    const c = carregarCalculo();
    return { l: lanc, c: colab, calc: c.calcularLinhaColaborador(lanc, colab, config, rotasExemplo()) };
  };

  test('novembro/2026: sem a coluna "FALTAS / ATESTADO"; com dias, atestados, bônus e observações', () => {
    const { header, rows } = montar('2026-11', [item(lancamentoNov(), colaborador({ nome: 'A', rotaId: 'r_vitoria' }))]);
    assert.ok(!header.includes('FALTAS / ATESTADO'));
    for (const col of ['FALTAS JUSTIFICADAS (DIAS)', 'FALTAS INJUSTIFICADAS (DIAS)', 'ATESTADOS (QTD.)', 'BÔNUS APURADO', 'OBSERVAÇÕES']) {
      assert.ok(header.includes(col), col);
    }
    const linha = Object.fromEntries(header.map((h, i) => [h, rows[0][i]]));
    assert.equal(linha['DIAS ÚTEIS'], 19);
    assert.equal(linha['V.R.'], 722);
    assert.equal(linha['V.T.'], 636.5);
    assert.equal(linha['FLASH'], 1358.5);
    assert.equal(linha['BÔNUS APURADO'], 300);
  });

  test('toda linha (inclusive TOTAL) tem o mesmo número de colunas do cabeçalho; totais batem', () => {
    const itens = [
      item(lancamentoNov(), colaborador({ nome: 'A' })),
      item(lancamentoNov({ faltasInjustificadas: 1 }), colaborador({ nome: 'B', rotaId: 'r_thailandia' })),
    ];
    const { header, rows } = montar('2026-11', itens);
    assert.ok(rows.every(r => r.length === header.length));
    const total = Object.fromEntries(header.map((h, i) => [h, rows.at(-1)[i]]));
    assert.equal(total['COLABORADOR'], 'TOTAL');
    assert.equal(total['FLASH'], 927.2 + (18 * 38 + 18 * 20.4)); // 927,20 + 1.041,60
    assert.equal(total['BÔNUS APURADO'], 300);
  });

  test('observações explicam zeros e vínculos quebrados', () => {
    const { header, rows } = montar('2026-11', [item(lancamentoNov(), colaborador({ nome: 'A', recebeVA: false, rotaId: 'r_sumiu' }))]);
    const obs = rows[0][header.indexOf('OBSERVAÇÕES')];
    assert.match(obs, /não recebe V\.R\./);
    assert.match(obs, /Rota intermunicipal vinculada não existe/);
  });

  test('competência até 2026-10 mantém o layout antigo (com FALTAS / ATESTADO), sem observações', () => {
    const lanc = { mesReferencia: '2026-10', colaboradorId: 'c', diasNoMes: 31, diasNaoUteis: 10, diasHomeOffice: 0, faltasAtestado: 2, coParticipacao: 0 };
    const { header, rows } = montar('2026-10', [item(lanc, colaborador({ nome: 'A' }))]);
    assert.deepEqual([...header], ['COLABORADOR', 'SAL. BASE', 'MÊS', 'NÃO ÚTEIS', 'HOME', 'FALTAS / ATESTADO', 'DIAS ÚTEIS', 'V.R.', 'V.T.', 'FLASH', 'P. SAÚDE', 'CO-PART.', 'TT PLANO']);
    assert.equal(rows[0][5], 2);
    assert.equal(rows[0][6], 19);
  });
});
