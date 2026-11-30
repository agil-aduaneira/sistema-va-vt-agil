// Regressão diferencial: o cálculo novo, SEM vigências e SEM apuração gravada, tem de
// reproduzir exatamente a implementação validada (commit 8efdbce, congelada em
// referencia-validada.js) em todas as combinações de entrada válidas.
// As ÚNICAS diferenças permitidas estão declaradas no último teste.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { carregarCalculo, carregarReferencia, CONFIG, rotasExemplo } from './helpers.mjs';

const meses = [
  { mes: '2026-09', diasNoMes: 30, naoUteis: 9 },
  { mes: '2026-10', diasNoMes: 31, naoUteis: 10 },
  { mes: '2026-11', diasNoMes: 30, naoUteis: 11 },
  { mes: '2026-12', diasNoMes: 31, naoUteis: 9 },
];
const rotaIds = [null, 'r_curta', 'r_longa'];
const flags = [{}, { recebeVA: false }, { recebeVT: false }, { recebeVA: false, recebeVT: false }, { recebeVA: true, recebeVT: true }];
const legados = [0, 1, 2, 5];
const homes = [0, 3, 19];
const planos = [0, 174.15];
const feriasCenarios = [
  [],
  [{ gozadaInicio: '2026-11-01', gozadaFim: '2026-11-30' }],      // mês inteiro
  [{ gozadaInicio: '2026-10-20', gozadaFim: '2026-11-15' }],      // parcial (regra padrão zera, como validado)
  [{ gozadaInicio: '2026-12-20', gozadaFim: '2027-01-10' }],
];
const especificos = [{}, { faltasJustificadas: 2, faltasInjustificadas: 1, quantidadeAtestados: 3 }];

function* combinacoes() {
  for (const m of meses) for (const rotaId of rotaIds) for (const f of flags) for (const legado of legados)
    for (const home of homes) for (const plano of planos) for (const ferias of feriasCenarios) for (const esp of especificos) {
      yield { m, rotaId, f, legado, home, plano, ferias, esp };
    }
}

describe('regressão contra a implementação validada (8efdbce)', () => {
  test('mesmos dias úteis, V.R., V.T., Flash e plano em todas as combinações válidas', () => {
    let n = 0;
    const periodos = {}; // compartilhado por referência com os dois contextos (criados uma vez só)
    const novo = carregarCalculo({ ferias: periodos });
    const ref = carregarReferencia({ ferias: periodos });
    for (const { m, rotaId, f, legado, home, plano, ferias, esp } of combinacoes()) {
      periodos.c1 = ferias;
      const lanc = { mesReferencia: m.mes, colaboradorId: 'c1', diasNoMes: m.diasNoMes, diasNaoUteis: m.naoUteis, diasHomeOffice: home, faltasAtestado: legado, coParticipacao: 12.5, ...esp };
      const colab = { nome: 'X', valorPlanoSaude: plano, rotaId, ...f };
      const a = ref.calcularLinhaColaborador(lanc, colab, CONFIG, rotasExemplo());
      const b = novo.calcularLinhaColaborador(lanc, colab, CONFIG, rotasExemplo());
      const quando = JSON.stringify({ mes: m.mes, rotaId, f, legado, home, plano, ferias, esp });
      for (const k of ['diasUteis', 'valorVA', 'valorVT', 'totalFlash', 'totalPlano']) assert.equal(b[k], a[k], `${k} diverge em ${quando}`);
      assert.equal(b.deFerias, a.deFerias, `deFerias diverge em ${quando}`);
      n++;
    }
    assert.ok(n > 5000, `combinações exercitadas: ${n}`);
  });

  test('bônus idêntico ao validado para qualquer combinação de frequência', () => {
    const novo = carregarCalculo();
    const ref = carregarReferencia();
    const valores = [undefined, null, '', 0, 1, 2, 3, 4, -1, 1.5];
    for (const mes of ['2026-10', '2026-11', '2027-01']) for (const j of valores) for (const i of valores) for (const a of valores) {
      const l = { mesReferencia: mes, faltasJustificadas: j, faltasInjustificadas: i, quantidadeAtestados: a };
      assert.equal(novo.calcularBonusAssiduidade(l), ref.calcularBonusAssiduidade(l), JSON.stringify(l));
    }
  });

  test('DIFERENÇAS DECLARADAS (únicas): campo ausente não vira NaN; rota com valor inválido não vira NaN', () => {
    const novo = carregarCalculo();
    const ref = carregarReferencia();
    // campo ausente: o validado produzia NaN (que a tela mostrava como "R$ 0,00")
    const semHome = { mesReferencia: '2026-11', colaboradorId: 'c1', diasNoMes: 30, diasNaoUteis: 11, faltasAtestado: 0, coParticipacao: 0 };
    assert.ok(Number.isNaN(ref.calcularLinhaColaborador(semHome, { nome: 'X', valorPlanoSaude: 0 }, CONFIG, rotasExemplo()).valorVT));
    assert.equal(novo.calcularLinhaColaborador(semHome, { nome: 'X', valorPlanoSaude: 0 }, CONFIG, rotasExemplo()).valorVT, 205.2);
    // rota com valor "22,70" (texto): o validado dava NaN; o novo entende o valor
    const rotas = new Map([['r_t', { nome: 'T', valorAdicional: '22,70' }]]);
    const lanc = { mesReferencia: '2026-11', colaboradorId: 'c1', diasNoMes: 30, diasNaoUteis: 11, diasHomeOffice: 0, faltasAtestado: 0, coParticipacao: 0 };
    assert.ok(Number.isNaN(ref.calcularLinhaColaborador(lanc, { nome: 'X', valorPlanoSaude: 0, rotaId: 'r_t' }, CONFIG, rotas).valorVT));
    assert.equal(novo.calcularLinhaColaborador(lanc, { nome: 'X', valorPlanoSaude: 0, rotaId: 'r_t' }, CONFIG, rotas).valorVT, 636.5);
  });
});
