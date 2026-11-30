// Dados 100% SINTÉTICOS (nenhuma pessoa ou valor real). Reproduzem os cenários
// do chamado: novembro/2026 com 19 dias úteis (30 dias, 11 não úteis), V.R. R$ 38,00/dia,
// V.T. R$ 10,80/dia, rotas intermunicipais de +9,60 e +22,70 por dia. "Hoje" é 30/11/2026.
const base = { diasNoMes: 30, diasNaoUteis: 11, diasHomeOffice: 0, coParticipacao: 0 };
const nov = (id, extra = {}) => [`2026-11_${id}`, { mesReferencia: '2026-11', colaboradorId: id, ...base, ...extra }];
const out = (id, extra = {}) => [`2026-10_${id}`, { mesReferencia: '2026-10', colaboradorId: id, diasNoMes: 31, diasNaoUteis: 12, diasHomeOffice: 0, faltasAtestado: 0, coParticipacao: 0, ...extra }];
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
    c_c: colab('TESTE C - rota longa (+22,70)', { rotaId: 'r_longa', valorPlanoSaude: 174.15 }),
    c_d: colab('TESTE D - ferias o mes todo'),
    c_e: colab('TESTE E - cadastro nao recebe', { recebeVA: false, recebeVT: false }),
    c_f: colab('TESTE F - rota excluida', { rotaId: 'r_excluida' }),
    c_g: colab('TESTE G - legado Faltas/Atest.'),
    c_h: colab('TESTE H - legado e injustificada'),
    // Cenário "benefícios zerados com 19 dias úteis": cadastro "Recebe/Recebe", sem rota, férias de 05/10 a 03/11/2026 (toca 3 dias de novembro).
    c_i: colab('TESTE I - recebe, ferias 05/10 a 03/11'),
    // Cenário "V.T. sem o adicional da rota": rotaId aponta para uma rota que não existe mais (uma rota criada e depois excluída).
    c_j: colab('TESTE J - vinculo de rota orfao', { rotaId: 'r_orfa' }),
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
    nov('c_i', { faltasAtestado: 0, faltasJustificadas: 0, faltasInjustificadas: 0, quantidadeAtestados: 0 }),
    nov('c_j', { faltasAtestado: 0, faltasJustificadas: 0, faltasInjustificadas: 0, quantidadeAtestados: 0 }),
    // competência anterior (regra antiga e dados históricos preservados)
    out('c_a', { faltasAtestado: 2 }),
    out('c_c'),
    out('c_i'),
    out('c_j'),
  ]),
  ferias: {
    f_d: { colaboradorId: 'c_d', limite: '2027-05-01', gozadaInicio: '2026-11-01', gozadaFim: '2026-11-30', direito: 30, diasGozados: 0 },
    f_i: { colaboradorId: 'c_i', limite: '2027-11-20', gozadaInicio: '2026-10-05', gozadaFim: '2026-11-03', direito: 30, diasGozados: 0 },
  },
};
