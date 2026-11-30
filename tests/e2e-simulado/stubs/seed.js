// Dados 100% SINTÉTICOS (nenhuma pessoa ou valor real). Reproduzem os cenários
// do chamado: 19 dias úteis (nov/2026: 30 dias, 11 não úteis), V.R. R$ 38,00/dia,
// V.T. R$ 10,80/dia, rotas intermunicipais de +9,60 e +22,70 por dia.
const base = { diasNoMes: 30, diasNaoUteis: 11, diasHomeOffice: 0, coParticipacao: 0 };
const nov = (id, extra = {}) => [`2026-11_${id}`, { mesReferencia: '2026-11', colaboradorId: id, ...base, ...extra }];
const colab = (nome, extra = {}) => ({ nome, areaAtuacao: null, setor: null, salarioBase: 3000, valorPlanoSaude: 0, recebeVA: true, recebeVT: true, rotaId: null, statusColaborador: 'ATIVO', ativo: true, dataDemissao: null, ...extra });

export const SEED = {
  config: { geral: { valorDiarioVA: 38, valorDiarioVT: 10.8, diasAlertaFerias: 360, asoPeriodicidadePadrao: 12, direitoFeriasPadrao: 30, diasUteisAlertaAniversario: 2 } },
  rotas: {
    r_curta: { nome: 'Intermunicipal - Rota Curta', valorAdicional: 9.6 },
    r_longa: { nome: 'Intermunicipal - Rota Longa', valorAdicional: 22.7 },
  },
  colaboradores: {
    c_a: colab('TESTE A - sem rota'),
    c_b: colab('TESTE B - rota curta (+9,60)', { rotaId: 'r_curta' }),
    c_c: colab('TESTE C - rota longa (+22,70)', { rotaId: 'r_longa' }),
    c_d: colab('TESTE D - ferias no mes'),
    c_e: colab('TESTE E - cadastro nao recebe', { recebeVA: false, recebeVT: false }),
    c_f: colab('TESTE F - rota excluida', { rotaId: 'r_excluida' }),
    c_g: colab('TESTE G - legado Faltas/Atest.'),
    c_h: colab('TESTE H - legado e injustificada'),
  },
  lancamentos: Object.fromEntries([
    nov('c_a', { faltasAtestado: 0 }),
    nov('c_b', { faltasAtestado: 0, faltasJustificadas: 0, faltasInjustificadas: 0, quantidadeAtestados: 0 }),
    nov('c_c', { faltasAtestado: 0, faltasJustificadas: 0, faltasInjustificadas: 0, quantidadeAtestados: 0 }),
    nov('c_d', { faltasAtestado: 0 }),
    nov('c_e', { faltasAtestado: 0 }),
    nov('c_f', { faltasAtestado: 0 }),
    nov('c_g', { faltasAtestado: 2 }),
    nov('c_h', { faltasAtestado: 1, faltasInjustificadas: 1 }),
    // competência anterior (regra antiga preservada)
    ['2026-10_c_a', { mesReferencia: '2026-10', colaboradorId: 'c_a', diasNoMes: 31, diasNaoUteis: 10, diasHomeOffice: 0, faltasAtestado: 2, coParticipacao: 0 }],
  ]),
  ferias: {
    f_d: { colaboradorId: 'c_d', limite: '2027-05-01', gozadaInicio: '2026-11-23', gozadaFim: '2026-12-22', direito: 30, diasGozados: 0 },
  },
};
