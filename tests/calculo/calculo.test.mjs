import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { carregarCalculo, CONFIG, rotasExemplo, lancamentoNov, colaborador, paraHost } from './helpers.mjs';

const calcular = (entry, colab, { rotas = rotasExemplo(), ferias, config = CONFIG } = {}) =>
  carregarCalculo({ ferias }).calcularLinhaColaborador(entry, colab, config, rotas);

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

  test('rota +9,60/dia: V.T. 387,60 · Flash 1.109,60 — resultado preservado', () => {
    const calc = calcular(lancamentoNov(), colaborador({ rotaId: 'r_curta' }));
    assert.equal(calc.valorVA, 722);
    assert.equal(calc.valorVT, 387.6); // 205,20 + 19 × 9,60
    assert.equal(calc.totalFlash, 1109.6);
    assert.equal(calc.adicionalRotaDia, 9.6);
  });

  test('rota +22,70/dia: V.T. 636,50 · Flash 1.358,50', () => {
    const calc = calcular(lancamentoNov(), colaborador({ rotaId: 'r_longa' }));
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
      const c = calc.calcularLinhaColaborador(lancamentoNov(), colaborador({ nome, rotaId: 'r_longa' }), CONFIG, rotasExemplo());
      assert.equal(c.valorVT, 636.5, nome);
    }
  });

  test('Home reduz os dias elegíveis ao V.T. (com adicional), mas não o V.R.', () => {
    const calc = calcular(lancamentoNov({ diasHomeOffice: 4 }), colaborador({ rotaId: 'r_longa' }));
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
    assert.equal(calcular(lancamentoNov(), colaborador({ rotaId: 'r_t' }), { rotas }).valorVT, 636.5);
  });

  test('rotaId com espaços nas pontas ainda encontra a rota', () => {
    assert.equal(calcular(lancamentoNov(), colaborador({ rotaId: '  r_longa ' })).valorVT, 636.5);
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

  test('férias que cobrem o mês inteiro zeram V.R. e V.T. (regra documentada) e explicam', () => {
    const ferias = { c_ferias: [{ gozadaInicio: '2026-10-20', gozadaFim: '2026-12-05' }] };
    const calc = calcular(lancamentoNov({ colaboradorId: 'c_ferias' }), colaborador(), { ferias });
    assert.deepEqual([calc.valorVA, calc.valorVT, calc.totalFlash], [0, 0, 0]);
    assert.equal(calc.diasUteis, 19);
    assert.deepEqual(codigos(calc), ['ferias']);
  });

  test('férias de OUTRO colaborador ou fora do mês não afetam', () => {
    const ferias = { c_outro: [{ gozadaInicio: '2026-11-01', gozadaFim: '2026-11-30' }], c_ferias: [{ gozadaInicio: '2026-09-01', gozadaFim: '2026-09-30' }] };
    assert.equal(calcular(lancamentoNov({ colaboradorId: 'c_ferias' }), colaborador(), { ferias }).totalFlash, 927.2);
  });

  test('parâmetro diário zerado e dias úteis ≤ 0 são sinalizados', () => {
    const semParametros = calcular(lancamentoNov(), colaborador(), { config: { valorDiarioVA: 0, valorDiarioVT: 0 } });
    assert.ok(codigos(semParametros).includes('param-va'));
    assert.ok(codigos(semParametros).includes('param-vt'));
    assert.ok(codigos(calcular(lancamentoNov({ diasNaoUteis: 30 }), colaborador())).includes('dias-uteis'));
  });

  test('lançamento sem campos numéricos nunca produz NaN e avisa', () => {
    const lanc = lancamentoNov();
    delete lanc.diasHomeOffice;
    delete lanc.coParticipacao;
    const calc = calcular(lanc, colaborador({ rotaId: 'r_longa' }));
    for (const k of ['diasUteis', 'valorVA', 'valorVT', 'totalFlash', 'totalPlano']) assert.ok(Number.isFinite(calc[k]), k);
    assert.equal(calc.valorVT, 636.5);
    assert.ok(codigos(calc).includes('campos-ausentes'));
  });
});

describe('ausências — regra VALIDADA preservada (só "Faltas/Atest." desconta; campos específicos só alimentam o bônus)', () => {
  test('faltas justificadas/injustificadas (dias) e atestados (qtd.) NÃO descontam V.R./V.T.', () => {
    const calc = calcular(lancamentoNov({ faltasJustificadas: 2, faltasInjustificadas: 3, quantidadeAtestados: 4 }), colaborador());
    assert.equal(calc.diasUteis, 19);
    assert.deepEqual([calc.valorVA, calc.valorVT, calc.totalFlash], [722, 205.2, 927.2]);
  });

  test('o valor gravado em "Faltas/Atest." continua descontando dias úteis (como validado)', () => {
    const calc = calcular(lancamentoNov({ faltasAtestado: 2 }), colaborador());
    assert.equal(calc.diasUteis, 17);
    assert.deepEqual([calc.valorVA, calc.valorVT], [646, 183.6]);
  });

  test('sem desconto duplicado: a mesma ausência nos dois campos desconta uma vez só', () => {
    const calc = calcular(lancamentoNov({ faltasAtestado: 1, faltasInjustificadas: 1 }), colaborador());
    assert.equal(calc.diasUteis, 18);
  });

  test('legado em competência de 2026-11 em diante fica pendente: total provisório e avisado', () => {
    const { legadoFaltasPendente } = carregarCalculo();
    const lanc = lancamentoNov({ faltasAtestado: 1 });
    const calc = calcular(lanc, colaborador());
    assert.equal(legadoFaltasPendente(lanc), true);
    assert.ok(codigos(calc).includes('legado-faltas'));
    assert.match(calc.avisos.find(a => a.codigo === 'legado-faltas').texto, /provisório/i);
    assert.equal(calc.diasUteis, 18, 'o desconto validado continua enquanto a revisão não é feita');
  });

  test('nada é convertido automaticamente: o legado não vira atestado nem dias de falta', () => {
    const lanc = lancamentoNov({ faltasAtestado: 2 });
    calcular(lanc, colaborador());
    assert.equal(lanc.quantidadeAtestados, 0);
    assert.equal(lanc.faltasJustificadas, 0);
    assert.equal(lanc.faltasInjustificadas, 0);
    assert.equal(lanc.faltasAtestado, 2, 'o dado original continua intacto');
  });

  test('revisão "remover desconto": persistida no lançamento, original preservado, deixa de ser pendente', () => {
    const { legadoFaltasPendente } = carregarCalculo();
    const lanc = lancamentoNov({ faltasAtestado: 1, faltasAtestadoRevisao: { em: '2026-11-30T12:00:00.000Z', decisao: 'remover', valorOriginal: 1 } });
    const calc = calcular(lanc, colaborador());
    assert.equal(legadoFaltasPendente(lanc), false);
    assert.equal(calc.diasUteis, 19);
    assert.equal(lanc.faltasAtestado, 1);
  });

  test('revisão "manter desconto": o desconto validado segue valendo e deixa de ser pendente', () => {
    const { legadoFaltasPendente } = carregarCalculo();
    const lanc = lancamentoNov({ faltasAtestado: 2, faltasAtestadoRevisao: { em: '2026-11-30T12:00:00.000Z', decisao: 'manter', valorOriginal: 2 } });
    assert.equal(legadoFaltasPendente(lanc), false);
    assert.equal(calcular(lanc, colaborador()).diasUteis, 17);
  });

  test('legado zerado/ausente não gera pendência', () => {
    const { legadoFaltasPendente } = carregarCalculo();
    assert.equal(legadoFaltasPendente(lancamentoNov()), false);
    assert.equal(legadoFaltasPendente(lancamentoNov({ faltasAtestado: 0 })), false);
  });

  describe('entrada explícita "Dias de ausência (desconto V.R./V.T.)"', () => {
    test('desconta V.R./V.T. exatamente como o antigo "Faltas/Atest." descontava (mesma regra, nome claro)', () => {
      const novoCampo = calcular(lancamentoNov({ diasAusenciaDesconto: 2 }), colaborador());
      const campoAntigo = calcular(lancamentoNov({ faltasAtestado: 2 }), colaborador());
      for (const k of ['diasUteis', 'valorVA', 'valorVT', 'totalFlash']) assert.equal(novoCampo[k], campoAntigo[k], k);
      assert.deepEqual([novoCampo.diasUteis, novoCampo.valorVA, novoCampo.valorVT], [17, 646, 183.6]);
    });

    test('não usa "Não úteis" e não depende dos campos do bônus', () => {
      const c = calcular(lancamentoNov({ diasAusenciaDesconto: 1, faltasJustificadas: 2, faltasInjustificadas: 3, quantidadeAtestados: 4 }), colaborador());
      assert.equal(c.diasUteis, 18);
    });

    test('sem desconto duplicado: se foi informado, o antigo é ignorado (nunca soma os dois)', () => {
      const { diasAusenciaDescontados } = carregarCalculo();
      assert.equal(diasAusenciaDescontados(lancamentoNov({ faltasAtestado: 2, diasAusenciaDesconto: 1 })), 1);
      assert.equal(diasAusenciaDescontados(lancamentoNov({ faltasAtestado: 2, diasAusenciaDesconto: 0 })), 0, '0 informado = decisão explícita de não descontar');
      assert.equal(diasAusenciaDescontados(lancamentoNov({ faltasAtestado: 2, diasAusenciaDesconto: null })), 2, 'campo limpo volta ao valor antigo');
      assert.equal(diasAusenciaDescontados(lancamentoNov({ faltasAtestado: 2, diasAusenciaDesconto: '' })), 2);
    });

    test('o antigo ignorado continua pendente de revisão, mas o total NÃO depende dele', () => {
      const C = carregarCalculo();
      const lanc = lancamentoNov({ faltasAtestado: 2, diasAusenciaDesconto: 1 });
      assert.equal(C.legadoFaltasPendente(lanc), true);
      assert.equal(C.totalDependeDeRevisao(lanc), false);
      assert.ok(codigos(calcular(lanc, colaborador())).includes('legado-ignorado'));
      assert.ok(!codigos(calcular(lanc, colaborador())).includes('legado-faltas'));
    });

    test('revisão "remover" zera o antigo; informar o campo novo depois vale por cima (sem somar)', () => {
      const rev = { decisao: 'remover', em: 'x' };
      assert.equal(calcular(lancamentoNov({ faltasAtestado: 2, faltasAtestadoRevisao: rev }), colaborador()).diasUteis, 19);
      assert.equal(calcular(lancamentoNov({ faltasAtestado: 2, faltasAtestadoRevisao: rev, diasAusenciaDesconto: 3 }), colaborador()).diasUteis, 16);
    });

    test('totais que dependem de revisão são identificados (antigo sem revisão e descontando)', () => {
      const C = carregarCalculo();
      assert.equal(C.totalDependeDeRevisao(lancamentoNov({ faltasAtestado: 1 })), true);
      assert.equal(C.totalDependeDeRevisao(lancamentoNov({ faltasAtestado: 1, faltasAtestadoRevisao: { decisao: 'manter', em: 'x' } })), false);
      assert.equal(C.totalDependeDeRevisao(lancamentoNov()), false);
      assert.equal(C.totalDependeDeRevisao({ ...lancamentoNov({ faltasAtestado: 1 }), mesReferencia: '2026-10' }), false, 'competência anterior a 2026-11 não tem revisão');
    });

    test('não converte dias em atestados nem muda o dado original', () => {
      const lanc = lancamentoNov({ faltasAtestado: 2, diasAusenciaDesconto: 1 });
      calcular(lanc, colaborador());
      assert.deepEqual([lanc.faltasAtestado, lanc.quantidadeAtestados, lanc.faltasJustificadas, lanc.faltasInjustificadas], [2, 0, 0, 0]);
    });
  });

  test('competências até 2026-10: regra e dado históricos intactos, sem pendência', () => {
    const lanc = { mesReferencia: '2026-10', colaboradorId: 'c', diasNoMes: 31, diasNaoUteis: 10, diasHomeOffice: 0, faltasAtestado: 2, coParticipacao: 0 };
    const calc = calcular(lanc, colaborador());
    assert.equal(calc.diasUteis, 19); // 31 − 10 − 2
    assert.equal(calc.valorVA, 722);
    assert.equal(calc.avisos.length, 0);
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
  test('o bônus não entra no Flash (V.R. + V.T.) e independe de Home e da rota', () => {
    const calc = calcular(lancamentoNov(), colaborador());
    assert.equal(calc.totalFlash, calc.valorVA + calc.valorVT);
    assert.equal(bonus({ diasHomeOffice: 5 }), 300);
  });
});

describe('exportação .xlsx', () => {
  const montar = (mes, itens) => carregarCalculo().montarPlanilhaMes(mes, itens);
  const item = (lanc, colab, config = CONFIG) => {
    const c = carregarCalculo();
    const { calc, congelada, origem } = c.linhaApurada(lanc, colab, config, rotasExemplo());
    return { l: lanc, c: colab, calc, congelada, origem };
  };

  test('novembro/2026: sem a coluna ambígua "FALTAS / ATESTADO"; com dias de ausência, frequência, bônus, observações e origem', () => {
    const { header, rows } = montar('2026-11', [item(lancamentoNov(), colaborador({ nome: 'A', rotaId: 'r_longa' }))]);
    assert.ok(!header.includes('FALTAS / ATESTADO'));
    for (const col of ['DIAS DE AUSÊNCIA (DESCONTO V.R./V.T.)', 'FALTAS JUSTIFICADAS (DIAS)', 'FALTAS INJUSTIFICADAS (DIAS)', 'ATESTADOS (QTD.)', 'BÔNUS APURADO', 'OBSERVAÇÕES', 'APURAÇÃO']) {
      assert.ok(header.includes(col), col);
    }
    const linha = Object.fromEntries(header.map((h, i) => [h, rows[0][i]]));
    assert.equal(linha['DIAS ÚTEIS'], 19);
    assert.equal(linha['V.R.'], 722);
    assert.equal(linha['V.T.'], 636.5);
    assert.equal(linha['FLASH'], 1358.5);
    assert.equal(linha['BÔNUS APURADO'], 300);
    assert.match(linha['APURAÇÃO'], /ainda não gravada/);
  });

  test('toda linha (inclusive TOTAL) tem o mesmo número de colunas do cabeçalho; totais batem', () => {
    const itens = [
      item(lancamentoNov(), colaborador({ nome: 'A' })),
      item(lancamentoNov({ faltasAtestado: 1, faltasInjustificadas: 1 }), colaborador({ nome: 'B', rotaId: 'r_curta' })),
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

  test('competência até 2026-10 mantém as colunas de sempre; a ambígua vira "DIAS DE AUSÊNCIA (DESCONTO V.R./V.T.)" com o mesmo valor', () => {
    const lanc = { mesReferencia: '2026-10', colaboradorId: 'c', diasNoMes: 31, diasNaoUteis: 10, diasHomeOffice: 0, faltasAtestado: 2, coParticipacao: 0 };
    const { header, rows } = montar('2026-10', [item(lanc, colaborador({ nome: 'A' }))]);
    assert.deepEqual(paraHost(header), ['COLABORADOR', 'SAL. BASE', 'MÊS', 'NÃO ÚTEIS', 'HOME', 'DIAS DE AUSÊNCIA (DESCONTO V.R./V.T.)', 'DIAS ÚTEIS', 'V.R.', 'V.T.', 'FLASH', 'P. SAÚDE', 'CO-PART.', 'TT PLANO', 'APURAÇÃO']);
    assert.equal(rows[0][5], 2);
    assert.equal(rows[0][6], 19);
  });
});
