// Apuração gravada: competências anteriores preservam seus valores na tela, no
// Histórico, no Dashboard e no .xlsx, mesmo depois de parâmetros/cadastros mudarem.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { carregarCalculo, CONFIG, rotasExemplo, lancamentoNov, colaborador, paraHost } from './helpers.mjs';

const C = carregarCalculo();
const AGORA = '2026-11-30T12:00:00.000Z';

const mapaColabs = () => new Map([
  ['c_a', colaborador({ nome: 'A', salarioBase: 3000 })],
  ['c_b', colaborador({ nome: 'B', rotaId: 'r_longa', valorPlanoSaude: 174.15 })],
]);
const lancs = () => ([
  { id: '2026-10_c_a', mesReferencia: '2026-10', colaboradorId: 'c_a', diasNoMes: 31, diasNaoUteis: 12, diasHomeOffice: 0, faltasAtestado: 0, coParticipacao: 0 },
  { id: '2026-10_c_b', mesReferencia: '2026-10', colaboradorId: 'c_b', diasNoMes: 31, diasNaoUteis: 12, diasHomeOffice: 0, faltasAtestado: 0, coParticipacao: 0 },
  lancamentoNov({ id: '2026-11_c_a', colaboradorId: 'c_a' }),
  lancamentoNov({ id: '2026-11_c_b', colaboradorId: 'c_b' }),
]);

// "grava" no array em memória o que o plano mandaria gravar (como o setDoc/batch faria)
const aplicar = (ls, plano) => { for (const op of plano.operacoes) ls.find(l => l.id === op.id).apuracao = paraHost(op.apuracao); };
const planejar = (ls, extra = {}) => C.planejarGravacaoApuracao({ lancamentos: ls, colaboradores: mapaColabs(), config: CONFIG, rotasMap: rotasExemplo(), origem: 'fechamento', agoraISO: AGORA, ...extra });

describe('registro da apuração', () => {
  test('a apuração gravada não tem `undefined` (o Firestore rejeitaria) e guarda os insumos usados', () => {
    const l = lancamentoNov({ colaboradorId: 'c_b' });
    const calc = C.calcularLinhaColaborador(l, mapaColabs().get('c_b'), CONFIG, rotasExemplo());
    const ap = C.montarApuracao(l, mapaColabs().get('c_b'), calc, 'fechamento', AGORA);
    assert.ok(!JSON.stringify(ap, (k, x) => (x === undefined ? '__undef__' : x)).includes('__undef__'));
    assert.equal(C.apuracaoValida(ap), true);
    assert.deepEqual([ap.valorVT, ap.adicionalRotaDia, ap.rotaNome, ap.valorDiarioVT, ap.valorPlanoSaude], [636.5, 22.7, 'Intermunicipal - Rota Longa', 10.8, 174.15]);
    assert.equal(ap.bonus, 300);
    assert.equal(ap.origem, 'fechamento');
  });

  test('registro incompleto ou corrompido NÃO é tratado como apuração gravada', () => {
    for (const ruim of [null, {}, { diasUteis: 19 }, { diasUteis: 'x', valorVA: 1, valorVT: 1, totalFlash: 1, totalPlano: 1 }, { diasUteis: NaN, valorVA: 1, valorVT: 1, totalFlash: 1, totalPlano: 1 }]) {
      assert.equal(C.apuracaoValida(ruim), false);
    }
  });
});

describe('proteção: depois de gravada, a competência não muda com parâmetros, cadastro ou rotas de hoje', () => {
  const gravar = () => { const ls = lancs(); aplicar(ls, planejar(ls)); return ls; };

  test('mudar V.R./V.T., adicional da rota, vínculo e elegibilidade não altera nenhuma linha gravada', () => {
    const ls = gravar();
    const antes = ls.map(l => paraHost(C.linhaApurada(l, mapaColabs().get(l.colaboradorId), CONFIG, rotasExemplo()).calc));
    // tudo mudou "hoje"
    const config = { valorDiarioVA: 99, valorDiarioVT: 55 };
    const rotas = new Map([['r_longa', { nome: 'Renomeada', valorAdicional: 99 }]]);
    const colabs = new Map([['c_a', colaborador({ nome: 'A NOVO', recebeVA: false, recebeVT: false, salarioBase: 9999 })], ['c_b', colaborador({ nome: 'B', rotaId: null, recebeVT: false, valorPlanoSaude: 1 })]]);
    const depois = ls.map(l => paraHost(C.linhaApurada(l, colabs.get(l.colaboradorId), config, rotas).calc));
    assert.deepEqual(depois, antes);
  });

  test('uma linha NÃO gravada, com os mesmos dados novos, mudaria — prova de que o congelamento é o que protege', () => {
    const l = lancamentoNov({ colaboradorId: 'c_b' });
    const calcAntes = C.linhaApurada(l, mapaColabs().get('c_b'), CONFIG, rotasExemplo()).calc;
    const rotas = new Map([['r_longa', { nome: 'R', valorAdicional: 99 }]]);
    const calcDepois = C.linhaApurada(l, mapaColabs().get('c_b'), CONFIG, rotas).calc;
    assert.notEqual(calcDepois.valorVT, calcAntes.valorVT);
  });

  test('dados de exibição (nome, salário, plano) vêm da gravação, mesmo com o colaborador removido ou alterado', () => {
    const ls = gravar();
    const l = ls.find(x => x.id === '2026-11_c_b');
    assert.deepEqual(paraHost(C.colaboradorParaExibicao(l, undefined)), { nome: 'B', salarioBase: 3000, valorPlanoSaude: 174.15 });
    assert.equal(C.colaboradorParaExibicao(l, colaborador({ nome: 'OUTRO', salarioBase: 1 })).nome, 'B');
  });

  test('linha de colaborador removido continua entrando nos totais quando está gravada', () => {
    const ls = gravar();
    const semColab = C.resumirPorMes(ls, new Map(), CONFIG, rotasExemplo());
    const comColab = C.resumirPorMes(ls, mapaColabs(), CONFIG, rotasExemplo());
    assert.deepEqual(paraHost([...semColab]), paraHost([...comColab]));
  });

  test('após "recarregar" (ida e volta por JSON, como no Firestore) os valores gravados são os mesmos', () => {
    const ls = gravar();
    const recarregados = JSON.parse(JSON.stringify(ls));
    const a = C.resumirPorMes(ls, mapaColabs(), CONFIG, rotasExemplo());
    const b = C.resumirPorMes(recarregados, mapaColabs(), { valorDiarioVA: 1, valorDiarioVT: 1 }, new Map());
    assert.deepEqual(paraHost([...a]), paraHost([...b]));
  });
});

describe('inicialização/fechamento: repetível, sem duplicar e sem sobrescrever', () => {
  test('primeira execução grava todas as pendentes; a segunda não grava nada', () => {
    const ls = lancs();
    const p1 = planejar(ls, { origem: 'reconstruida', ate: '2026-10' });
    assert.equal(p1.operacoes.length, 2);
    assert.ok(p1.operacoes.every(o => o.mesReferencia === '2026-10'), 'respeita o limite de competência');
    aplicar(ls, p1);
    const p2 = planejar(ls, { origem: 'reconstruida', ate: '2026-10' });
    assert.equal(p2.operacoes.length, 0);
    assert.equal(p2.jaGravados, 2);
  });

  test('nunca sobrescreve uma apuração existente, nem quando a origem pedida é outra', () => {
    const ls = lancs();
    aplicar(ls, planejar(ls, { origem: 'reconstruida', ate: '2026-10' }));
    const antes = JSON.stringify(ls.filter(l => l.mesReferencia === '2026-10').map(l => l.apuracao));
    const p = planejar(ls, { origem: 'fechamento' }); // pega só novembro
    aplicar(ls, p);
    assert.equal(p.operacoes.length, 2);
    assert.equal(JSON.stringify(ls.filter(l => l.mesReferencia === '2026-10').map(l => l.apuracao)), antes);
    assert.equal(ls.find(l => l.id === '2026-10_c_a').apuracao.origem, 'reconstruida');
    assert.equal(ls.find(l => l.id === '2026-11_c_a').apuracao.origem, 'fechamento');
  });

  test('os dados originais do lançamento são preservados (a gravação só ACRESCENTA `apuracao`)', () => {
    const ls = lancs();
    const originais = JSON.stringify(ls);
    aplicar(ls, planejar(ls));
    const semApuracao = ls.map(({ apuracao, ...resto }) => resto);
    assert.equal(JSON.stringify(semApuracao), originais);
  });

  test('colaborador removido: não reconstrói em silêncio, lista como não reconstruível', () => {
    const ls = [{ id: '2026-10_c_x', mesReferencia: '2026-10', colaboradorId: 'c_x', diasNoMes: 31, diasNaoUteis: 12, diasHomeOffice: 0, faltasAtestado: 0, coParticipacao: 0 }];
    const p = planejar(ls);
    assert.equal(p.operacoes.length, 0);
    assert.equal(p.naoReconstruiveis.length, 1);
  });

  test('a reconstruída fica identificada como tal (não se passa por registro original)', () => {
    const ls = lancs();
    aplicar(ls, planejar(ls, { origem: 'reconstruida', ate: '2026-10' }));
    const r = C.resumirPorMes(ls, mapaColabs(), CONFIG, rotasExemplo());
    assert.deepEqual(paraHost(r.get('2026-10')), { colaboradores: 2, totalFlash: 2285.7, totalPlano: 174.15, gravadas: 0, reconstruidas: 2, naoGravadas: 0 });
    assert.equal(r.get('2026-10').reconstruidas, 2);
    assert.equal(r.get('2026-11').naoGravadas, 2);
  });
});

describe('totais consistentes entre tela, Histórico, Dashboard e .xlsx', () => {
  test('a soma das linhas, o resumo (Histórico/Dashboard) e o total do .xlsx são o mesmo número — gravadas ou não', () => {
    const ls = lancs();
    aplicar(ls, planejar(ls, { origem: 'reconstruida', ate: '2026-10' })); // outubro gravado, novembro ao vivo
    const colabs = mapaColabs();
    for (const mes of ['2026-10', '2026-11']) {
      const itens = ls.filter(l => l.mesReferencia === mes).map(l => {
        const r = C.linhaApurada(l, colabs.get(l.colaboradorId), CONFIG, rotasExemplo());
        return { l, c: C.colaboradorParaExibicao(l, colabs.get(l.colaboradorId)), calc: r.calc, congelada: r.congelada, origem: r.origem };
      });
      const tela = Math.round(itens.reduce((s, i) => s + i.calc.totalFlash, 0) * 100) / 100;
      const resumo = C.resumirPorMes(ls, colabs, CONFIG, rotasExemplo()).get(mes).totalFlash;
      const { header, rows } = C.montarPlanilhaMes(mes, itens);
      const xlsx = rows.at(-1)[header.indexOf('FLASH')];
      assert.equal(resumo, tela, `${mes}: resumo x tela`);
      assert.equal(xlsx, tela, `${mes}: xlsx x tela`);
    }
  });

  test('o .xlsx de uma competência gravada reflete a gravação e diz a origem; o de uma aberta diz que é calculada', () => {
    const ls = lancs();
    aplicar(ls, planejar(ls, { origem: 'reconstruida', ate: '2026-10' }));
    const colabs = mapaColabs();
    const itensDe = mes => ls.filter(l => l.mesReferencia === mes).map(l => {
      const r = C.linhaApurada(l, colabs.get(l.colaboradorId), CONFIG, rotasExemplo());
      return { l, c: C.colaboradorParaExibicao(l, colabs.get(l.colaboradorId)), calc: r.calc, congelada: r.congelada, origem: r.origem };
    });
    const out = C.montarPlanilhaMes('2026-10', itensDe('2026-10'));
    const nov = C.montarPlanilhaMes('2026-11', itensDe('2026-11'));
    assert.match(out.rows[0][out.header.indexOf('APURAÇÃO')], /reconstruída na implantação \(não é o registro original\)/);
    assert.match(nov.rows[0][nov.header.indexOf('APURAÇÃO')], /ainda não gravada/);
  });
});

describe('revisão explícita: o que mudou fica registrado', () => {
  test('diferença entre apurações lista só os campos que mudaram', () => {
    const antes = { diasUteis: 19, valorVA: 722, valorVT: 205.2, totalFlash: 927.2, totalPlano: 0, bonus: 300 };
    const depois = { ...antes, diasUteis: 18, valorVA: 684, valorVT: 194.4, totalFlash: 878.4 };
    assert.deepEqual(paraHost(C.diferencaApuracao(antes, depois)).map(d => d.campo), ['diasUteis', 'valorVA', 'valorVT', 'totalFlash']);
  });

  test('registro de revisão guarda motivo, campo, de/para e as mudanças', () => {
    const antes = { diasUteis: 19, valorVA: 722, valorVT: 205.2, totalFlash: 927.2, totalPlano: 0, bonus: 300 };
    const depois = { ...antes, diasUteis: 18, valorVA: 684, valorVT: 194.4, totalFlash: 878.4 };
    const reg = paraHost(C.montarRegistroRevisao({ motivo: 'falta lançada errada', campo: 'diasNaoUteis', de: 11, para: 12, antes, depois, agoraISO: AGORA }));
    assert.equal(reg.motivo, 'falta lançada errada');
    assert.deepEqual([reg.campo, reg.de, reg.para], ['diasNaoUteis', 11, 12]);
    assert.equal(reg.mudancas.length, 4);
    assert.equal(reg.em, AGORA);
  });
});
