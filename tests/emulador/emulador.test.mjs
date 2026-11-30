// Validação no emulador OFICIAL do Firestore (não é o Firebase simulado):
//  - regras de segurança reais (arquivo informado em REGRAS_FIRESTORE_ARQUIVO);
//  - as mesmas operações de gravação do app (setDoc com merge, writeBatch, updateDoc);
//  - persistência: tudo é relido do emulador por um cliente novo;
//  - as funções PURAS do index.html (cálculo, vigência, apuração, .xlsx) rodam sobre os documentos lidos.
// Execute com `node executar.mjs` (sobe o emulador com firebase-tools e roda este arquivo).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { collection, doc, getDocs, getDoc, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { SEED } from '../e2e-simulado/stubs/seed.js';
import { extrairBlocoCalculo } from '../calculo/helpers.mjs';

const REGRAS = process.env.REGRAS_FIRESTORE_ARQUIVO;
const regrasTexto = REGRAS ? readFileSync(REGRAS, 'utf8') : null;
const regrasExigemClaim = !!regrasTexto && /setorPessoal/.test(regrasTexto);
const AGORA = '2026-11-30T15:00:00.000Z';
const HOJE = new Date('2026-11-30T12:00:00');

// ── bloco puro do index.html, com as férias lidas do emulador ───────────
const feriasPorColaborador = {};
const NOMES = ['MES_INICIO_ASSIDUIDADE', 'competenciaDe', 'somarMeses', 'validarInicioVigencia', 'montarPatchVigencia', 'configNoMes', 'colaboradorNoMes',
  'rotaNoMes', 'calcularLinhaColaborador', 'linhaApurada', 'lancamentoParaExibicao', 'bonusDaLinha', 'diasAusenciaDaLinha', 'planejarGravacaoApuracao',
  'montarApuracao', 'calcularComInsumosPreservados', 'apuracaoRevisadaPreservando', 'montarRegistroRevisao', 'resumirPorMes', 'montarPlanilhaMes', 'colaboradorParaExibicao', 'apuracaoValida', 'competenciasExpostasPorFerias'];
const P = vm.runInNewContext(`${extrairBlocoCalculo()}\n;({ ${NOMES.join(', ')} })`, { feriasDoColaborador: id => feriasPorColaborador[id] || [] });
const host = v => JSON.parse(JSON.stringify(v));

let testEnv, app, anonimo;
const lerTudo = async db => {
  const ler = async nome => (await getDocs(collection(db, nome))).docs.map(d => ({ id: d.id, ...d.data() }));
  const colaboradores = new Map((await ler('colaboradores')).map(c => [c.id, c]));
  const rotas = new Map((await ler('rotas')).map(r => [r.id, r]));
  const config = (await getDoc(doc(db, 'config', 'geral'))).data();
  const lancamentos = await ler('lancamentos');
  for (const k of Object.keys(feriasPorColaborador)) delete feriasPorColaborador[k];
  for (const f of await ler('ferias')) (feriasPorColaborador[f.colaboradorId] ||= []).push(f);
  return { colaboradores, rotas, config, lancamentos };
};
const itens = (d, mes) => d.lancamentos.filter(l => l.mesReferencia === mes).sort((a, b) => a.id.localeCompare(b.id)).map(l => {
  const r = P.linhaApurada(l, d.colaboradores.get(l.colaboradorId), d.config, d.rotas);
  return { l, c: P.colaboradorParaExibicao(l, d.colaboradores.get(l.colaboradorId)), calc: r.calc, congelada: r.congelada, origem: r.origem };
});
const planilha = (d, mes) => host(P.montarPlanilhaMes(mes, itens(d, mes)));
const sinteseMes = (d, mes) => itens(d, mes).map(i => [i.l.id, i.calc.diasUteis, i.calc.valorVA, i.calc.valorVT, i.calc.totalFlash, i.calc.totalPlano]);

// Semeia pelo usuário AUTORIZADO (as regras reais permitem): mesmo caminho de escrita do app.
const semear = async db => { for (const [colecao, docs] of Object.entries(SEED)) for (const [id, dados] of Object.entries(docs)) await setDoc(doc(db, colecao, id), dados); };

before(async () => {
  testEnv = await initializeTestEnvironment({ projectId: 'demo-setor-pessoal', ...(regrasTexto ? { firestore: { rules: regrasTexto } } : {}) });
  app = testEnv.authenticatedContext('usuario-teste', { setorPessoal: true }).firestore();
  anonimo = testEnv.unauthenticatedContext().firestore();
  await semear(app);
});
after(async () => { await testEnv.cleanup(); });

describe('regras de segurança', () => {
  test('informa qual regra foi aplicada (arquivo real ou nenhuma)', () => {
    console.log(REGRAS ? `   regras: ${REGRAS} (exige claim setorPessoal: ${regrasExigemClaim})` : '   SEM arquivo de regras: o emulador roda com as regras padrão de teste — informe REGRAS_FIRESTORE_ARQUIVO');
    assert.ok(true);
  });

  test('usuário autorizado lê e grava os campos usados pelo app (vigencias, apuracao, revisoes, faltasAtestadoRevisao)', async () => {
    await assertSucceeds(getDocs(collection(app, 'lancamentos')));
    await assertSucceeds(setDoc(doc(app, 'config', 'geral'), { teste: 1 }, { merge: true }));
    await assertSucceeds(setDoc(doc(app, 'lancamentos', '2026-11_c_a'), { faltasAtestadoRevisao: { decisao: 'manter', em: AGORA, valorOriginal: 0, classificacao: {} }, revisoes: {}, diasAusenciaDesconto: null }, { merge: true }));
  });

  test('sem login não lê nem grava', { skip: !regrasExigemClaim && 'regras de teste padrão não exigem login' }, async () => {
    await assertFails(getDocs(collection(anonimo, 'lancamentos')));
    await assertFails(setDoc(doc(anonimo, 'config', 'geral'), { x: 1 }, { merge: true }));
  });

  test('coleção que não faz parte do app é bloqueada (por isso nada foi gravado em coleção nova)', { skip: !regrasExigemClaim && 'sem regras restritivas' }, async () => {
    await assertFails(setDoc(doc(app, 'vigencias', 'x'), { a: 1 }));
    await assertFails(getDocs(collection(app, 'apuracoes')));
  });
});

describe('persistência — vigência com merge real', () => {
  test('quadro dos dois cenários antes de qualquer gravação (regra de férias intacta)', async () => {
    await testEnv.clearFirestore(); // as gravações de teste de regras não podem contaminar os cenários
    await semear(app);
    const d = await lerTudo(app);
    const i = sinteseMes(d, '2026-11').find(x => x[0] === '2026-11_c_i');
    assert.deepEqual(i.slice(1, 5), [19, 0, 0, 0], 'férias 05/10–03/11: regra existente zera o mês (diagnóstico, não erro)');
    const j = sinteseMes(d, '2026-11').find(x => x[0] === '2026-11_c_j');
    assert.deepEqual(j.slice(1, 5), [19, 722, 205.2, 927.2], 'rota órfã: V.T. sem adicional (com aviso na tela)');
  });

  test('V.R. 38→40 a partir de 2026-11, V.T. e adicional a partir de 2026-12: merge preserva tudo; repetir não duplica', async () => {
    const patch = (inicio, v) => host(P.montarPatchVigencia(inicio, v, AGORA));
    await setDoc(doc(app, 'config', 'geral'), patch('2026-11', { valorDiarioVA: 40 }), { merge: true });
    await setDoc(doc(app, 'config', 'geral'), patch('2026-12', { valorDiarioVT: 12 }), { merge: true });
    await setDoc(doc(app, 'config', 'geral'), patch('2026-12', { valorDiarioVT: 12 }), { merge: true }); // repetida
    await setDoc(doc(app, 'rotas', 'r_longa'), patch('2026-12', { valorAdicional: 25 }), { merge: true });
    const cfg = (await getDoc(doc(app, 'config', 'geral'))).data();
    assert.deepEqual([cfg.valorDiarioVA, cfg.valorDiarioVT], [38, 10.8], 'valor-base intocado');
    assert.deepEqual(Object.keys(cfg.vigencias).sort(), ['2026-11', '2026-12']);
    assert.equal(cfg.vigencias['2026-11'].valorDiarioVA, 40);
    assert.equal(cfg.vigencias['2026-12'].valorDiarioVT, 12);
    assert.equal(cfg.diasAlertaFerias, 360, 'campos que não são de cálculo preservados');
    const r = (await getDoc(doc(app, 'rotas', 'r_longa'))).data();
    assert.deepEqual([r.valorAdicional, r.vigencias['2026-12'].valorAdicional, r.nome], [22.7, 25, 'Intermunicipal - Rota Longa']);
  });

  test('vínculo corrigido por vigência: base órfã preservada, novembro com a rota, outubro inalterado', async () => {
    await setDoc(doc(app, 'colaboradores', 'c_j'), host(P.montarPatchVigencia('2026-11', { rotaId: 'r_longa' }, AGORA)), { merge: true });
    await setDoc(doc(app, 'colaboradores', 'c_c'), host(P.montarPatchVigencia('2026-12', { recebeVT: false }, AGORA)), { merge: true });
    const d = await lerTudo(app);
    assert.equal(d.colaboradores.get('c_j').rotaId, 'r_orfa');
    const out = sinteseMes(d, '2026-10').find(x => x[0] === '2026-10_c_j');
    const nov = sinteseMes(d, '2026-11').find(x => x[0] === '2026-11_c_j');
    assert.equal(out[3], 205.2, 'outubro: ainda sem adicional');
    assert.equal(nov[3], 636.5, 'novembro: 19 × (10,80 + 22,70)');
    assert.equal(nov[4], 19 * 40 + 636.5, 'Flash de novembro com V.R. 40,00 vigente a partir de 11/2026');
  });
});

describe('persistência — apuração gravada, inicialização repetida e proteção', () => {
  let d0;
  test('inicialização do histórico: grava as linhas anteriores à atual como "reconstruida"; a segunda execução não grava nada', async () => {
    d0 = await lerTudo(app);
    const plano = P.planejarGravacaoApuracao({ lancamentos: d0.lancamentos, colaboradores: d0.colaboradores, config: d0.config, rotasMap: d0.rotas, origem: 'reconstruida', agoraISO: AGORA, ate: '2026-10' });
    assert.equal(plano.operacoes.length, 4);
    const batch = writeBatch(app);
    plano.operacoes.forEach(op => batch.set(doc(app, 'lancamentos', op.id), { apuracao: host(op.apuracao) }, { merge: true }));
    await batch.commit();
    const d1 = await lerTudo(app);
    const plano2 = P.planejarGravacaoApuracao({ lancamentos: d1.lancamentos, colaboradores: d1.colaboradores, config: d1.config, rotasMap: d1.rotas, origem: 'reconstruida', agoraISO: AGORA, ate: '2026-10' });
    assert.equal(plano2.operacoes.length, 0);
    assert.equal(plano2.jaGravados, 4);
    const total = (await getDocs(collection(app, 'lancamentos'))).size;
    assert.equal(total, d0.lancamentos.length, 'nenhum documento novo (sem duplicação)');
    const original = d0.lancamentos.find(l => l.id === '2026-10_c_i');
    const gravado = d1.lancamentos.find(l => l.id === '2026-10_c_i');
    const { apuracao, ...semApuracao } = gravado;
    assert.deepEqual(semApuracao, original, 'a gravação só ACRESCENTA apuracao; os dados originais ficam como estavam');
    assert.equal(apuracao.origem, 'reconstruida');
  });

  test('fechar novembro: grava como "fechamento" (inclusive bônus, frequência e coparticipação)', async () => {
    const d = await lerTudo(app);
    const plano = P.planejarGravacaoApuracao({ lancamentos: d.lancamentos, colaboradores: d.colaboradores, config: d.config, rotasMap: d.rotas, origem: 'fechamento', agoraISO: AGORA, mes: '2026-11' });
    assert.equal(plano.operacoes.length, 10);
    const batch = writeBatch(app);
    plano.operacoes.forEach(op => batch.set(doc(app, 'lancamentos', op.id), { apuracao: host(op.apuracao) }, { merge: true }));
    await batch.commit();
    const lido = (await getDoc(doc(app, 'lancamentos', '2026-11_c_c'))).data().apuracao;
    assert.equal(lido.versao, 2);
    assert.equal(lido.bonus, 300);
    assert.deepEqual([lido.faltasJustificadas, lido.faltasInjustificadas, lido.quantidadeAtestados, lido.coParticipacao], [0, 0, 0, 0]);
  });

  test('depois de gravada, mexer em parâmetros, rota, cadastro, férias e nos campos do lançamento NÃO muda tela nem .xlsx', async () => {
    const antes = await lerTudo(app);
    const fotoAntes = { out: planilha(antes, '2026-10'), nov: planilha(antes, '2026-11'), resumo: host([...P.resumirPorMes(antes.lancamentos, antes.colaboradores, antes.config, antes.rotas)]) };
    // alterações "por fora" do fluxo de revisão, com o mesmo SDK
    await updateDoc(doc(app, 'config', 'geral'), { valorDiarioVA: 99, valorDiarioVT: 99 });
    await updateDoc(doc(app, 'rotas', 'r_longa'), { valorAdicional: 77 });
    await updateDoc(doc(app, 'colaboradores', 'c_a'), { nome: 'RENOMEADO', recebeVA: false, recebeVT: false, salarioBase: 1 });
    await setDoc(doc(app, 'ferias', 'f_i'), { colaboradorId: 'c_i', gozadaInicio: '2026-01-01', gozadaFim: '2026-01-10', limite: '2027-01-01' });
    for (const id of ['2026-10_c_a', '2026-10_c_c', '2026-11_c_a', '2026-11_c_c', '2026-11_c_g']) {
      await updateDoc(doc(app, 'lancamentos', id), { diasNoMes: 31, diasNaoUteis: 0, diasHomeOffice: 9, coParticipacao: 999, faltasJustificadas: 9, faltasInjustificadas: 9, quantidadeAtestados: 9, faltasAtestado: 7, diasAusenciaDesconto: 5 });
    }
    const depois = await lerTudo(app);
    assert.deepEqual(planilha(depois, '2026-10'), fotoAntes.out);
    assert.deepEqual(planilha(depois, '2026-11'), fotoAntes.nov);
    assert.deepEqual(host([...P.resumirPorMes(depois.lancamentos, depois.colaboradores, depois.config, depois.rotas)]), fotoAntes.resumo);
  });

  test('bônus e total de bônus do .xlsx gravado vêm da apuração (não do lançamento sabotado)', async () => {
    const d = await lerTudo(app);
    const p = planilha(d, '2026-11');
    const iBonus = p.header.indexOf('BÔNUS APURADO');
    const bonus = p.rows.slice(0, -1).map(r => r[iBonus]);
    assert.ok(bonus.every(b => b === 300 || b === 0), JSON.stringify(bonus));
    const linhaC = p.rows.find(r => String(r[0]).startsWith('TESTE C'));
    assert.equal(linhaC[iBonus], 300, 'o documento atual tem injustificadas = 9 (daria 0 ao vivo), mas vale a apuração gravada');
    assert.equal(p.rows.at(-1)[iBonus], bonus.reduce((a, b) => a + b, 0));
  });

  test('cliente novo (sessão reaberta) lê exatamente o mesmo: persistência e consistência tela x Histórico', async () => {
    const outro = testEnv.authenticatedContext('outro-usuario', { setorPessoal: true }).firestore();
    const d1 = await lerTudo(app);
    const d2 = await lerTudo(outro);
    assert.deepEqual(planilha(d2, '2026-11'), planilha(d1, '2026-11'));
    const mesTela = Math.round(itens(d2, '2026-11').reduce((s, i) => s + i.calc.totalFlash, 0) * 100) / 100;
    assert.equal(P.resumirPorMes(d2.lancamentos, d2.colaboradores, d2.config, d2.rotas).get('2026-11').totalFlash, mesTela);
    const x = planilha(d2, '2026-11');
    assert.equal(x.rows.at(-1)[x.header.indexOf('FLASH')], mesTela);
  });
});

describe('persistência — revisão explícita e rastreável', () => {
  test('revisão grava apuração nova + registro; a segunda revisão ACRESCENTA outro registro sem apagar o primeiro', async () => {
    const d = await lerTudo(app);
    const l = d.lancamentos.find(x => x.id === '2026-11_c_a');
    const c = d.colaboradores.get('c_a');
    const revisar = async (motivo, campo, valor) => {
      const atual = (await getDoc(doc(app, 'lancamentos', l.id))).data();
      const exibido = P.lancamentoParaExibicao({ id: l.id, ...atual });
      const novoL = { ...exibido, [campo]: valor };
      // mesma função do app: insumos PRESERVADOS e identidade do registro mantida (c_a foi alterado "por fora" mais acima)
      const nova = P.apuracaoRevisadaPreservando(novoL, c, atual.apuracao, AGORA);
      const reg = P.montarRegistroRevisao({ motivo, campo, de: exibido[campo], para: valor, antes: atual.apuracao, depois: nova, agoraISO: AGORA });
      await setDoc(doc(app, 'lancamentos', l.id), host({ [campo]: valor, apuracao: nova, revisoes: { ['r_' + Math.random().toString(36).slice(2, 8)]: reg } }), { merge: true });
    };
    await revisar('conferência com a folha', 'diasNaoUteis', 12);
    await revisar('ajuste dos dias de ausência', 'diasAusenciaDesconto', 1);
    const lido = (await getDoc(doc(app, 'lancamentos', l.id))).data();
    const regs = Object.values(lido.revisoes);
    assert.equal(regs.length, 2);
    assert.deepEqual(regs.map(r => r.motivo).sort(), ['ajuste dos dias de ausência', 'conferência com a folha']);
    assert.equal(lido.apuracao.origem, 'revisada');
    assert.deepEqual([lido.apuracao.diasNaoUteis, lido.apuracao.diasAusenciaDesconto, lido.apuracao.diasUteis], [12, 1, 30 - 12 - 1]);
    // c_a foi renomeado e passou a "não recebe" por fora; a revisão de dias NÃO reprecifica com isso
    assert.deepEqual([lido.apuracao.valorVA, lido.apuracao.valorVT], [17 * 40, 17 * 10.8].map(v => Math.round(v * 100) / 100), 'V.R. de R$ 40,00 (vigência de 11/2026 gravada no fechamento), V.T. e elegibilidade preservados');
    assert.equal(lido.apuracao.nome, 'TESTE A - sem rota', 'identidade do registro (nome da época) preservada, apesar do cadastro renomeado depois');
    assert.ok(regs.every(r => r.mudancas.length > 0 && r.em === AGORA));
  });

  test('revisão do "Faltas/Atest." antigo (decisão explícita) persiste e preserva o valor original', async () => {
    await setDoc(doc(app, 'lancamentos', '2026-11_c_g'), { faltasAtestadoRevisao: { decisao: 'remover', em: AGORA, valorOriginal: 2, classificacao: { quantidadeAtestados: 2 } } }, { merge: true });
    const g = (await getDoc(doc(app, 'lancamentos', '2026-11_c_g'))).data();
    assert.equal(g.faltasAtestado, 7, 'o valor do campo antigo não é apagado nem reescrito pela revisão');
    assert.equal(g.faltasAtestadoRevisao.decisao, 'remover');
  });
});

describe('proteção de férias retroativas', () => {
  test('com os dados do emulador: férias que tocam mês anterior sem apuração são barradas; com apuração, não', async () => {
    const d = await lerTudo(app);
    const lancsI = d.lancamentos.filter(l => l.colaboradorId === 'c_i').map(l => (l.mesReferencia === '2026-10' ? { ...l, apuracao: undefined } : l)); // simula outubro sem gravação
    const exposta = P.competenciasExpostasPorFerias({ gozadaInicio: '2026-10-05', gozadaFim: '2026-11-03' }, null, lancsI, HOJE);
    assert.deepEqual(host(exposta), ['2026-10']);
    const protegida = P.competenciasExpostasPorFerias({ gozadaInicio: '2026-10-05', gozadaFim: '2026-11-03' }, null, d.lancamentos.filter(l => l.colaboradorId === 'c_i'), HOJE);
    assert.deepEqual(host(protegida), [], 'outubro gravado: protegido');
  });
});
