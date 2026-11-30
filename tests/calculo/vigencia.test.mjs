// Vigência: alterar parâmetro/cadastro hoje não pode mudar competências anteriores.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { carregarCalculo, CONFIG, rotasExemplo, lancamentoNov, colaborador, paraHost } from './helpers.mjs';

const C = carregarCalculo();
const dez = (extra = {}) => lancamentoNov({ mesReferencia: '2026-12', diasNoMes: 31, diasNaoUteis: 12, ...extra }); // 19 dias úteis
const out = (extra = {}) => ({ mesReferencia: '2026-10', colaboradorId: 'c_teste', diasNoMes: 31, diasNaoUteis: 12, diasHomeOffice: 0, faltasAtestado: 0, coParticipacao: 0, ...extra }); // 19 dias úteis
const calc = (l, colab, config = CONFIG, rotas = rotasExemplo()) => C.calcularLinhaColaborador(l, colab, config, rotas);
const v = x => ({ ...x, registradoEm: '2026-11-30T12:00:00.000Z' });
// simula o merge de mapas do setDoc(..., { merge: true }) do Firestore
const mesclar = (a, b) => { const r = { ...a }; for (const [k, x] of Object.entries(b)) r[k] = x && typeof x === 'object' && !Array.isArray(x) && a && typeof a[k] === 'object' ? mesclar(a[k], x) : x; return r; };

describe('resolução por competência', () => {
  test('sem vigência vale o valor-base; com vigência vale a mais recente com início <= mês', () => {
    const rota = { nome: 'R', valorAdicional: 22.7, vigencias: { '2026-12': v({ valorAdicional: 25 }), '2027-03': v({ valorAdicional: 30 }) } };
    assert.equal(C.rotaNoMes(rota, '2026-11').valorAdicional, 22.7);
    assert.equal(C.rotaNoMes(rota, '2026-12').valorAdicional, 25);
    assert.equal(C.rotaNoMes(rota, '2027-02').valorAdicional, 25);
    assert.equal(C.rotaNoMes(rota, '2027-03').valorAdicional, 30);
  });

  test('cada chave tem a sua vigência (mudar V.R. não mexe no V.T.) e a ordem de gravação não importa', () => {
    const config = { valorDiarioVA: 38, valorDiarioVT: 10.8, vigencias: { '2027-02': v({ valorDiarioVT: 12 }), '2026-12': v({ valorDiarioVA: 40 }) } };
    assert.deepEqual([C.configNoMes(config, '2026-11').valorDiarioVA, C.configNoMes(config, '2026-11').valorDiarioVT], [38, 10.8]);
    assert.deepEqual([C.configNoMes(config, '2026-12').valorDiarioVA, C.configNoMes(config, '2026-12').valorDiarioVT], [40, 10.8]);
    assert.deepEqual([C.configNoMes(config, '2027-02').valorDiarioVA, C.configNoMes(config, '2027-02').valorDiarioVT], [40, 12]);
  });

  test('null é um valor de vigência legítimo ("sem rota" a partir de uma competência)', () => {
    const c = colaborador({ rotaId: 'r_longa', vigencias: { '2026-12': v({ rotaId: null }) } });
    assert.equal(C.colaboradorNoMes(c, '2026-11').rotaId, 'r_longa');
    assert.equal(C.colaboradorNoMes(c, '2026-12').rotaId, null);
  });

  test('o documento original não é alterado pela resolução', () => {
    const c = colaborador({ recebeVT: true, vigencias: { '2026-12': v({ recebeVT: false }) } });
    const antes = JSON.stringify(c);
    C.colaboradorNoMes(c, '2027-01');
    assert.equal(JSON.stringify(c), antes);
  });
});

describe('exemplo do chamado: adicional da rota de R$ 22,70 para R$ 25,00 com vigência em 12/2026', () => {
  const rotas = () => new Map([['r_longa', { nome: 'Intermunicipal - Rota Longa', valorAdicional: 22.7, vigencias: { '2026-12': v({ valorAdicional: 25 }) } }]]);
  const colab = colaborador({ rotaId: 'r_longa' });

  test('novembro continua com R$ 22,70; dezembro usa R$ 25,00', () => {
    const nov = calc(lancamentoNov(), colab, CONFIG, rotas());
    const dezembro = calc(dez(), colab, CONFIG, rotas());
    assert.equal(nov.valorVT, 636.5);                      // 19 × (10,80 + 22,70)
    assert.equal(dezembro.valorVT, 680.2);                 // 19 × (10,80 + 25,00)
    assert.equal(nov.adicionalRotaDia, 22.7);
    assert.equal(dezembro.adicionalRotaDia, 25);
  });

  test('outubro (anterior) também preserva o valor antigo', () => {
    assert.equal(calc(out(), colab, CONFIG, rotas()).valorVT, 19 * (10.8 + 22.7));
  });
});

describe('alteração com vigência na competência atual não modifica a anterior', () => {
  test('V.R. diário de 38 para 40 a partir de 2026-11: outubro intacto, novembro novo', () => {
    const config = { ...CONFIG, vigencias: { '2026-11': v({ valorDiarioVA: 40 }) } };
    assert.equal(calc(out(), colaborador(), config).valorVA, 722);
    assert.equal(calc(lancamentoNov(), colaborador(), config).valorVA, 760);
  });

  test('vigência FUTURA (2026-12) não modifica a competência atual', () => {
    const config = { ...CONFIG, vigencias: { '2026-12': v({ valorDiarioVA: 40, valorDiarioVT: 12 }) } };
    const nov = calc(lancamentoNov(), colaborador(), config);
    assert.deepEqual([nov.valorVA, nov.valorVT], [722, 205.2]);
    const dezembro = calc(dez(), colaborador(), config);
    assert.deepEqual([dezembro.valorVA, dezembro.valorVT], [760, 228]);
  });

  test('mudança de rota do colaborador a partir de 2026-11 não altera outubro', () => {
    const c = colaborador({ rotaId: null, vigencias: { '2026-11': v({ rotaId: 'r_longa' }) } });
    assert.equal(calc(out(), c).valorVT, 205.2);
    assert.equal(calc(lancamentoNov(), c).valorVT, 636.5);
  });

  test('mudança de elegibilidade (deixa de receber V.T. em 2026-12) não altera novembro nem antes', () => {
    const c = colaborador({ recebeVT: true, vigencias: { '2026-12': v({ recebeVT: false }) } });
    assert.equal(calc(out(), c).valorVT, 205.2);
    assert.equal(calc(lancamentoNov(), c).valorVT, 205.2);
    const dezembro = calc(dez(), c);
    assert.equal(dezembro.valorVT, 0);
    assert.equal(dezembro.valorVA, 722);
  });

  test('plano de saúde com vigência: o total do plano de meses anteriores não muda', () => {
    const c = colaborador({ valorPlanoSaude: 174.15, vigencias: { '2026-12': v({ valorPlanoSaude: 200 }) } });
    assert.equal(calc(lancamentoNov(), c).totalPlano, 174.15);
    assert.equal(calc(dez(), c).totalPlano, 200);
  });

  test('V.R. de hoje nunca vaza para o passado: vigências só afetam competências >= início', () => {
    const config = { ...CONFIG, vigencias: { '2026-11': v({ valorDiarioVA: 99 }) } };
    for (const mes of ['2025-01', '2026-06', '2026-10']) {
      assert.equal(calc({ ...lancamentoNov(), mesReferencia: mes, diasNoMes: 30, diasNaoUteis: 11 }, colaborador(), config).valorVA, 722, mes);
    }
  });
});

describe('início de vigência: competência atual por padrão, nunca anterior, sem mês fixo no código', () => {
  const dia = (iso) => new Date(`${iso}T12:00:00`);

  test('em 30/11/2026 a competência atual é 2026-11; aceita 2026-11 e futuras; recusa 2026-10', () => {
    const hoje = dia('2026-11-30');
    assert.equal(C.competenciaDe(hoje), '2026-11');
    assert.equal(C.validarInicioVigencia('2026-11', hoje).ok, true);
    assert.equal(C.validarInicioVigencia('2026-12', hoje).ok, true);
    const r = C.validarInicioVigencia('2026-10', hoje);
    assert.equal(r.ok, false);
    assert.match(r.erro, /Revisar competência/);
  });

  test('quando o relógio avança (05/03/2027) a competência atual acompanha: 2026-11 passa a ser recusada', () => {
    const hoje = dia('2027-03-05');
    assert.equal(C.competenciaDe(hoje), '2027-03');
    assert.equal(C.validarInicioVigencia('2026-11', hoje).ok, false);
    assert.equal(C.validarInicioVigencia('2027-03', hoje).ok, true);
  });

  test('opções oferecidas começam na competência atual e permitem programar meses futuros', () => {
    assert.deepEqual(paraHost(C.opcoesInicioVigencia(dia('2026-11-30'), 3)), ['2026-11', '2026-12', '2027-01', '2027-02']);
    assert.deepEqual(paraHost(C.opcoesInicioVigencia(dia('2027-12-31'), 1)), ['2027-12', '2028-01']);
  });

  test('competência que já tem apuração gravada (fechada) não aceita nova vigência e some das opções', () => {
    const hoje = dia('2026-11-30');
    const gravados = new Set(['2026-11']);
    const r = C.validarInicioVigencia('2026-11', hoje, gravados);
    assert.equal(r.ok, false);
    assert.match(r.erro, /já tem apuração gravada/);
    assert.equal(C.validarInicioVigencia('2026-12', hoje, gravados).ok, true);
    assert.deepEqual(paraHost(C.opcoesInicioVigencia(hoje, 2, gravados)), ['2026-12', '2027-01']);
  });

  test('formato inválido é recusado', () => {
    for (const ruim of ['', '2026-13', '2026-1', 'novembro', null, undefined]) assert.equal(C.validarInicioVigencia(ruim, dia('2026-11-30')).ok, false, String(ruim));
  });
});

describe('gravação: o patch só acrescenta a vigência (preserva as anteriores) e é repetível', () => {
  test('patch = { vigencias: { [início]: valores + registradoEm } } e o merge preserva as outras competências', () => {
    const existente = { valorAdicional: 22.7, vigencias: { '2026-12': v({ valorAdicional: 25 }) } };
    const patch = C.montarPatchVigencia('2027-03', { valorAdicional: 30 }, '2027-02-01T10:00:00.000Z');
    const depois = mesclar(existente, paraHost(patch));
    assert.equal(depois.valorAdicional, 22.7, 'o valor-base não é tocado');
    assert.equal(depois.vigencias['2026-12'].valorAdicional, 25);
    assert.equal(depois.vigencias['2027-03'].valorAdicional, 30);
    assert.equal(depois.vigencias['2027-03'].registradoEm, '2027-02-01T10:00:00.000Z');
  });

  test('repetir o mesmo patch não duplica nada (a chave é a competência)', () => {
    let doc = { valorAdicional: 22.7 };
    const patch = paraHost(C.montarPatchVigencia('2026-12', { valorAdicional: 25 }, '2026-11-30T10:00:00.000Z'));
    doc = mesclar(doc, patch);
    doc = mesclar(doc, patch);
    assert.deepEqual(Object.keys(doc.vigencias), ['2026-12']);
  });

  test('valor indefinido é recusado (o Firestore rejeitaria)', () => {
    assert.throws(() => C.montarPatchVigencia('2026-12', { valorAdicional: undefined }, 'x'));
  });

  test('listarVigencias devolve o histórico ordenado por competência', () => {
    const lista = paraHost(C.listarVigencias({ vigencias: { '2027-01': v({ valorAdicional: 30 }), '2026-12': v({ valorAdicional: 25 }) } }, ['valorAdicional']));
    assert.deepEqual(lista.map(x => [x.inicio, x.valor]), [['2026-12', 25], ['2027-01', 30]]);
  });
});
