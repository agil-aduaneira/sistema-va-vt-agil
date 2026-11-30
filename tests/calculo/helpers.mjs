// Carrega o bloco PURO de cálculo do index.html (entre as marcas
// "// CALCULO-INICIO" e "// CALCULO-FIM") num contexto isolado, sem navegador,
// sem Firebase e sem dependências. Assim os testes exercitam exatamente o
// código que roda em produção, não uma cópia.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const caminhoIndex = join(raiz, 'index.html');

export function lerIndexHtml() {
  return readFileSync(caminhoIndex, 'utf8');
}

export function extrairBlocoCalculo(html = lerIndexHtml()) {
  const ini = html.indexOf('// CALCULO-INICIO');
  const fim = html.indexOf('// CALCULO-FIM');
  if (ini < 0 || fim < 0 || fim < ini) throw new Error('Marcas CALCULO-INICIO/FIM não encontradas no index.html');
  return html.slice(ini, fim);
}

const NOMES_EXPORTADOS = [
  'MES_INICIO_ASSIDUIDADE', 'numeroSeguro', 'parseValorMonetario', 'diasAusenciaDescontados',
  'legadoFaltasPendente', 'camposAssiduidade', 'valorAssiduidade', 'calcularBonusAssiduidade',
  'calcMonthlyEntry', 'resolverRotaColaborador', 'calcularLinhaColaborador', 'montarPlanilhaMes',
];

// `ferias`: Set de "colaboradorId|mesReferencia" que devem contar como férias no mês.
export function carregarCalculo({ ferias = new Set() } = {}) {
  const sandbox = {
    estaDeFeriasNoMes: (colaboradorId, mes) => ferias.has(`${colaboradorId}|${mes}`),
  };
  const codigo = `${extrairBlocoCalculo()}\n;({ ${NOMES_EXPORTADOS.join(', ')} })`;
  return vm.runInNewContext(codigo, sandbox, { filename: 'index.html#calculo' });
}

// Parâmetros reais do exemplo: V.R. R$ 38,00/dia (722,00 / 19) e V.T. R$ 10,80/dia (205,20 / 19).
export const CONFIG = { valorDiarioVA: 38, valorDiarioVT: 10.8 };

export function rotasExemplo() {
  return new Map([
    ['r_thailandia', { nome: 'Intermunicipal - Thailândia', valorAdicional: 9.6 }],
    ['r_vitoria', { nome: 'Intermunicipal - Vitória Régia', valorAdicional: 22.7 }],
  ]);
}

// Novembro/2026: 30 dias, 11 não úteis -> 19 dias úteis.
export function lancamentoNov(extra = {}) {
  return {
    mesReferencia: '2026-11', colaboradorId: 'c_teste', diasNoMes: 30, diasNaoUteis: 11, diasHomeOffice: 0,
    coParticipacao: 0, faltasJustificadas: 0, faltasInjustificadas: 0, quantidadeAtestados: 0, ...extra,
  };
}

export function colaborador(extra = {}) {
  return { nome: 'COLABORADOR TESTE', salarioBase: 3000, valorPlanoSaude: 0, ...extra };
}
