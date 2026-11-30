// REFERÊNCIA CONGELADA -- implementação validada pelo Setor Pessoal (commit 8efdbce, origin/master em 30/11/2026).
// Cópia literal das funções de cálculo e do bônus, SEM alterações. Serve só para testes de regressão
// (tests/calculo/regressao-validada.test.mjs). Não edite: se a regra mudar de propósito, a mudança deve
// aparecer como diferença declarada nesse teste.
// Depende de `estaDeFeriasNoMes(colaboradorId, mesReferencia)` fornecida pelo teste.

function calcMonthlyEntry({ diasNoMes, diasNaoUteis, diasHomeOffice, faltasAtestado, coParticipacao, valorPlanoSaude, valorDiarioVA, valorDiarioVT }) {
  const diasUteis = diasNoMes - diasNaoUteis - faltasAtestado;
  const round2 = v => Math.round((v + Number.EPSILON) * 100) / 100;
  const valorVA = round2(diasUteis * valorDiarioVA);
  const valorVT = round2((diasUteis - diasHomeOffice) * valorDiarioVT);
  const totalFlash = round2(valorVA + valorVT);
  const totalPlano = round2(valorPlanoSaude + coParticipacao);
  return { diasUteis, valorVA, valorVT, totalFlash, totalPlano };
}

// Aplica as regras por colaborador (recebe V.A./V.T., rota intermunicipal) sobre o cálculo puro.
function calcularLinhaColaborador(entry, colaborador, config, rotasMap) {
  const round2 = v => Math.round((v + Number.EPSILON) * 100) / 100;
  const rota = colaborador.rotaId ? rotasMap.get(colaborador.rotaId) : null;
  const valorDiarioVTEfetivo = config.valorDiarioVT + (rota ? Number(rota.valorAdicional) : 0);

  const calc = calcMonthlyEntry({
    diasNoMes: entry.diasNoMes, diasNaoUteis: entry.diasNaoUteis, diasHomeOffice: entry.diasHomeOffice,
    faltasAtestado: entry.faltasAtestado, coParticipacao: entry.coParticipacao,
    valorPlanoSaude: colaborador.valorPlanoSaude,
    valorDiarioVA: config.valorDiarioVA, valorDiarioVT: valorDiarioVTEfetivo,
  });

  const deFerias = estaDeFeriasNoMes(entry.colaboradorId, entry.mesReferencia);
  if (deFerias) {
    calc.valorVA = 0;
    calc.valorVT = 0;
  } else {
    if (colaborador.recebeVA === false) calc.valorVA = 0;
    if (colaborador.recebeVT === false) calc.valorVT = 0;
  }
  calc.totalFlash = round2(calc.valorVA + calc.valorVT);
  calc.deFerias = deFerias;
  return calc;
}

const camposAssiduidade = [
  ['faltasJustificadas', 'Faltas justificadas (dias)'],
  ['faltasInjustificadas', 'Faltas injustificadas (dias)'],
  ['quantidadeAtestados', 'Atestados (qtd.)'],
];

// Campo vazio ou ausente conta como zero; valor inválido (negativo/fracionário) vira null.
function valorAssiduidade(valor) {
  if (valor === undefined || valor === null || valor === '') return 0;
  return Number.isSafeInteger(valor) && valor >= 0 ? valor : null;
}

function calcularBonusAssiduidade(lancamento) {
  if (lancamento.mesReferencia < '2026-11') return null;
  const valores = camposAssiduidade.map(([campo]) => valorAssiduidade(lancamento[campo]));
  if (valores.some(valor => valor === null)) return null;
  const [justificadas, injustificadas, atestados] = valores;
  if (injustificadas > 0 || justificadas > 2 || atestados >= 3) return 0;
  return justificadas === 2 ? 150 : 300;
}

