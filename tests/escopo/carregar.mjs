// Carrega o código REAL do index.html para os testes, por fatias de texto: nenhum marcador foi
// acrescentado ao app e nenhuma dependência é necessária (apenas `node --test`).
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = dirname(fileURLToPath(import.meta.url));
export const html = readFileSync(join(aqui, '..', '..', 'index.html'), 'utf8').replace(/\r\n/g, '\n');
export const referencia = readFileSync(join(aqui, 'referencia-validada.js'), 'utf8').replace(/\r\n/g, '\n');

const fatia = (inicio, fim) => {
  const a = html.indexOf(inicio), b = html.indexOf(fim, a);
  if (a < 0 || b < 0) throw new Error(`trecho não encontrado: ${inicio} .. ${fim}`);
  return html.slice(a, b);
};

// cálculo mensal (calcMonthlyEntry + calcularLinhaColaborador) e bônus de assiduidade, como estão no app
export const codigoCalculo = fatia('function calcMonthlyEntry', 'function formatBRL');
export const codigoBonus = fatia('const camposAssiduidade', 'function exibirBonusAssiduidade');
export const codigoFerias = fatia('function estaDeFeriasNoMes', 'function estaDeFeriasHoje');

// `ferias`: { [colaboradorId]: [{ gozadaInicio, gozadaFim }] } -- a regra de férias é a do app (estaDeFeriasNoMes).
export function carregarDoApp({ ferias = {} } = {}) {
  const sandbox = { todasFeriasMap: new Map(Object.entries(ferias)) };
  return vm.runInNewContext(`${codigoFerias}\n${codigoCalculo}\n${codigoBonus}\n;({ calcMonthlyEntry, calcularLinhaColaborador, calcularBonusAssiduidade })`, sandbox, { filename: 'index.html' });
}

// Implementação validada congelada (commit 8efdbce), para comparação.
export function carregarReferencia({ ferias = {} } = {}) {
  const sandbox = { estaDeFeriasNoMes: (id, mes) => {
    const [ano, m] = mes.split('-').map(Number);
    const ini = new Date(ano, m - 1, 1), fim = new Date(ano, m, 0);
    return (ferias[id] || []).some(p => p.gozadaInicio && p.gozadaFim && new Date(p.gozadaInicio + 'T00:00:00') <= fim && new Date(p.gozadaFim + 'T00:00:00') >= ini);
  } };
  return vm.runInNewContext(`${referencia}\n;({ calcMonthlyEntry, calcularLinhaColaborador, calcularBonusAssiduidade })`, sandbox, { filename: 'referencia-validada.js' });
}

// Parâmetros de exemplo: V.R. R$ 38,00/dia (722,00 / 19 dias) e V.T. R$ 10,80/dia (205,20 / 19 dias).
export const CONFIG = { valorDiarioVA: 38, valorDiarioVT: 10.8 };
export const rotas = (adicionalA = 9.6, adicionalB = 22.7) => new Map([
  ['rota_a', { nome: 'Intermunicipal - A', valorAdicional: adicionalA }],
  ['rota_b', { nome: 'Intermunicipal - B', valorAdicional: adicionalB }],
]);
// Novembro/2026: 30 dias, 11 não úteis, Home 0 -> 19 dias úteis.
export const lancamento = (extra = {}) => ({
  mesReferencia: '2026-11', colaboradorId: 'c1', diasNoMes: 30, diasNaoUteis: 11, diasHomeOffice: 0,
  faltasAtestado: 0, coParticipacao: 0, faltasJustificadas: 0, faltasInjustificadas: 0, quantidadeAtestados: 0, ...extra,
});
export const colaborador = (extra = {}) => ({ nome: 'COLABORADOR', valorPlanoSaude: 0, ...extra });
