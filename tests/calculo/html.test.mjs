// Verificações estáticas do index.html: a coluna sumiu da tela e do template,
// a tabela continua consistente e o script do app continua compilando.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { lerIndexHtml } from './helpers.mjs';

const html = lerIndexHtml();

function recortar(inicio, fim) {
  const a = html.indexOf(inicio);
  const b = html.indexOf(fim, a);
  assert.ok(a >= 0 && b > a, `trecho ${inicio} não encontrado`);
  return html.slice(a, b);
}

describe('tela de Lançamento mensal', () => {
  const tabela = recortar('<div class="tab-pane" id="tab-lancamento">', '<!-- ═══ COLABORADORES');
  const thead = tabela.slice(tabela.indexOf('<thead>'), tabela.indexOf('</thead>'));
  const ths = [...thead.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map(m => m[1].replace(/<[^>]+>/g, '').trim());

  test('a coluna "Faltas/Atest." não existe mais no cabeçalho', () => {
    assert.ok(!ths.some(t => /Faltas\s*\/\s*Atest/i.test(t)), ths.join(' | '));
  });

  test('os campos específicos continuam, com a unidade no rótulo', () => {
    for (const rotulo of ['Faltas justificadas (dias)', 'Faltas injustificadas (dias)', 'Atestados (qtd.)', 'Bônus apurado']) {
      assert.ok(ths.includes(rotulo), rotulo);
    }
  });

  test('há orientação curta separando dias de ausência de quantidade de atestados', () => {
    const dica = recortar('id="orientacao-ausencias"', '</div>');
    assert.match(dica, /dias/i);
    assert.match(dica, /quantidade de atestados/i);
  });

  test('número de colunas do cabeçalho = 18 e o rodapé soma o mesmo número', () => {
    assert.equal(ths.length, 18);
    const tfoot = tabela.slice(tabela.indexOf('<tfoot>'), tabela.indexOf('</tfoot>'));
    const spans = [...tfoot.matchAll(/<td([^>]*)>/g)].map(m => Number((m[1].match(/colspan="(\d+)"/) || [0, 1])[1]));
    assert.equal(spans.reduce((a, b) => a + b, 0), ths.length);
    // FLASH deve ficar na coluna 13 (índice 12): V.R., V.T. antes dele
    assert.equal(ths.indexOf('FLASH'), spans[0], 'o total do Flash fica sob a coluna FLASH');
  });
});

describe('script do app', () => {
  const script = [...html.matchAll(/<script type="module">([\s\S]*?)<\/script>/g)][0][1];

  test('o módulo compila como ES module (sem declarações duplicadas ou sintaxe quebrada)', () => {
    const semImports = script.replace(/^import[\s\S]*?from\s+"[^"]+";/gm, '');
    const pasta = mkdtempSync(join(tmpdir(), 'app-modulo-'));
    const arquivo = join(pasta, 'app.mjs');
    try {
      writeFileSync(arquivo, semImports);
      const r = spawnSync(process.execPath, ['--check', arquivo], { encoding: 'utf8' });
      assert.equal(r.status, 0, r.stderr);
    } finally {
      rmSync(pasta, { recursive: true, force: true });
    }
  });

  test('nenhum template de linha grava ou lê o campo legado faltasAtestado como entrada de tela', () => {
    assert.ok(!/data-field="faltasAtestado"/.test(script));
    assert.ok(!/faltasAtestado:\s*0/.test(script), 'lançamentos novos não gravam mais o campo legado');
    assert.ok(!/faltasAtestado:\s*l\.faltasAtestado/.test(script), 'o salvamento não regrava o legado');
  });

  test('Histórico/Dashboard são recalculados por listener (não só na abertura da página)', () => {
    assert.match(script, /function escutarTodosLancamentos\(\)/);
    assert.match(script, /escutarTodosLancamentos\(\);/);
    for (const origem of ['escutarColaboradores', 'escutarRotas', 'escutarConfig', 'escutarTodasFerias']) {
      // do início da função até a próxima declaração de função (o arquivo usa CRLF)
      const ini = script.indexOf(`function ${origem}()`);
      assert.ok(ini >= 0, origem);
      const corpo = script.slice(ini).split(/\r?\n(?:async )?function /)[0];
      assert.match(corpo, /agendarAtualizacaoResumos\(\)/, `${origem} deve disparar o recálculo dos totais`);
    }
  });

  test('novos lançamentos de 2026-11 em diante nascem com os 3 campos específicos em 0', () => {
    const trecho = recortar('function novoLancamentoBase', 'async function adicionarColaboradorAoMes');
    for (const campo of ['faltasJustificadas', 'faltasInjustificadas', 'quantidadeAtestados']) assert.match(trecho, new RegExp(campo));
  });
});
