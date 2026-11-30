// Verificações estáticas da proteção do histórico no index.html: nada reescreve o passado
// por descuido (competência fixa no código, regravação do documento inteiro, updateDoc que
// substitui o mapa de vigências etc.).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { lerIndexHtml } from './helpers.mjs';

const html = lerIndexHtml();
const script = [...html.matchAll(/<script type="module">([\s\S]*?)<\/script>/g)][0][1];
// código sem comentários de linha (suficiente para estas buscas)
const codigo = script.split(/\r?\n/).map(l => l.replace(/\/\/.*$/, '')).join('\n');

describe('competência atual vem do relógio, não de um mês fixo', () => {
  test('o único literal de competência no código é o início do bônus de assiduidade', () => {
    const literais = [...codigo.matchAll(/['"`](20\d\d-(0[1-9]|1[0-2]))['"`]/g)].map(m => m[0]);
    assert.deepEqual(literais, ["'2026-11'"], `literais de competência encontrados: ${literais.join(', ')}`);
    assert.match(codigo, /const MES_INICIO_ASSIDUIDADE = '2026-11';/);
  });

  test('competenciaAtual() usa a data do sistema', () => {
    assert.match(codigo, /const competenciaAtual = \(\) => competenciaDe\(new Date\(\)\);/);
  });
});

describe('gravações que poderiam reescrever o passado', () => {
  test('o documento de parâmetros e as rotas nunca são regravados por inteiro (sempre merge)', () => {
    for (const m of codigo.matchAll(/setDoc\(doc\(db, '(config|rotas)'[^)]*\)\)?, [^;]*\);/g)) {
      const chamada = m[0];
      if (/setDoc\(doc\(db, 'rotas', id\), \{ nome, valorAdicional \}\)/.test(chamada)) continue; // rota NOVA: ainda não há passado
      assert.match(chamada, /\{ merge: true \}/, `setDoc sem merge: ${chamada}`);
    }
  });

  test('nenhum updateDoc grava o mapa `vigencias` (updateDoc substituiria o mapa inteiro e apagaria vigências)', () => {
    for (const linha of codigo.split('\n')) if (/updateDoc\(/.test(linha)) assert.ok(!/vigencias/.test(linha), linha.trim());
  });

  test('alterações de cadastro/rota/parâmetro passam pelas funções de vigência', () => {
    assert.match(codigo, /montarPatchVigencia\(inicio, alterados, agoraISO\(\)\)/);
    assert.match(codigo, /registrarVigenciaColaboradores\(\[id\], \{ recebeVA: !recebeVA \}, competenciaAtual\(\)\)/);
    assert.match(codigo, /registrarVigenciaColaboradores\(\[id\], \{ recebeVT: !recebeVT \}, competenciaAtual\(\)\)/);
    // o valor-base de benefícios do colaborador não é reescrito na edição
    assert.match(codigo, /for \(const k of CAMPOS_BENEFICIO\) delete payload\[k\];/);
  });

  test('campos de lançamento gravados só dentro de gravarCampoLancamento (que respeita a competência gravada)', () => {
    assert.match(codigo, /async function gravarCampoLancamento\(l, campo, valor\)/);
    assert.match(codigo, /Competência com apuração gravada: use "Revisar competência"/);
  });

  test('rota que está/esteve em uso não pode ser excluída', () => {
    assert.match(codigo, /const emUso = colaboradoresQueUsamRota\(id\);\s*if \(emUso > 0\) \{/);
  });
});

describe('fonte única dos valores (tela, Histórico, Dashboard e .xlsx)', () => {
  test('todos usam linhaApurada()/resumirPorMes(), nenhum chama calcularLinhaColaborador direto', () => {
    const marca = script.indexOf('// CALCULO-FIM');
    assert.ok(marca > 0);
    const fora = script.slice(marca).split(/\r?\n/).map(l => l.replace(/\/\/.*$/, '')).join('\n');
    const chamadas = [...fora.matchAll(/calcularLinhaColaborador\(/g)].length;
    // permitido apenas no recálculo EXPLÍCITO da revisão; a edição de um campo usa os insumos preservados
    assert.equal(chamadas, 1, 'só apuracaoRecalculada() pode recalcular direto');
    assert.match(fora, /function apuracaoRecalculada[\s\S]*?calcularLinhaColaborador\(/);
    assert.match(fora, /function apuracaoRevisada\(l, c, anterior\) \{\s*return apuracaoRevisadaPreservando\(l, c, anterior, agoraISO\(\)\);/);
    assert.match(script.slice(0, marca), /function apuracaoRevisadaPreservando[\s\S]*?calcularComInsumosPreservados\(l, anterior\)/);
    assert.match(fora, /const ap = linhaApurada\(l, c, config, rotasMap\);/);
    assert.match(fora, /return resumirPorMes\(docs, colaboradoresMap, config, rotasMap\);/);
  });

  test('Histórico/Dashboard recebem o `id` dos lançamentos (necessário para gravar) e são recalculados por listener', () => {
    assert.match(codigo, /todosLancamentosDocs = snap\.docs\.map\(d => \(\{ id: d\.id, \.\.\.d\.data\(\) \}\)\);/);
  });
});

describe('segurança de HTML preservada nas telas novas', () => {
  test('nomes vindos do cadastro entram escapados (htmlSeguro) ou por textContent', () => {
    assert.match(codigo, /<td>\$\{htmlSeguro\(cx\.nome\)\}\$\{selo\}\$\{avisosHtml\}<\/td>/);
    assert.match(codigo, /<td>\$\{htmlSeguro\(r\.nome\)\}<\/td>/);
    assert.match(codigo, /\$\{htmlSeguro\(r\.nome\)\} \(\+\$\{formatBRL/);
    assert.doesNotMatch(codigo, /<td>\$\{c\.nome\}\$\{avisosHtml\}<\/td>/);
  });
});
