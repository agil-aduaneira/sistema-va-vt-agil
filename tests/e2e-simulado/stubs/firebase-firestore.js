// Firestore SIMULADO (em memória + localStorage) só para o harness de testes.
// Imita o contrato que o index.html usa: onSnapshot reativo, setDoc com merge,
// updateDoc, deleteDoc, writeBatch, query/where por igualdade e -- importante --
// REJEITA valores `undefined`, como o Firestore real ("Unsupported field value").
// Não valida regras de segurança nem substitui o emulador oficial.
import { SEED } from './seed.js';

const CHAVE = 'fakefs-v1';
let dados;
try { dados = JSON.parse(localStorage.getItem(CHAVE)); } catch { dados = null; }
if (!dados || new URLSearchParams(location.search).has('reset')) dados = structuredClone(SEED);
const ouvintes = new Set();

const persistir = () => { try { localStorage.setItem(CHAVE, JSON.stringify(dados)); } catch {} };
const colecao = nome => (dados[nome] ??= {});

function validar(obj, caminho = '') {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) throw new Error(`Function setDoc() called with invalid data. Unsupported field value: undefined (found in field ${caminho}${k})`);
    if (v && typeof v === 'object' && !Array.isArray(v)) validar(v, `${caminho}${k}.`);
  }
}

function notificar(nomeColecao) {
  persistir();
  for (const o of [...ouvintes]) if (o.colecao === nomeColecao) queueMicrotask(() => o.emitir());
}

export const getFirestore = () => ({ __db: true });
export const collection = (_db, nome) => ({ tipo: 'colecao', nome });
export const doc = (base, ...caminho) => {
  if (base && base.tipo === 'colecao') return { tipo: 'doc', colecao: base.nome, id: 'auto_' + Math.random().toString(36).slice(2, 10) };
  return { tipo: 'doc', colecao: caminho[0], id: caminho[1] };
};
export const where = (campo, op, valor) => ({ campo, op, valor });
export const query = (col, ...restricoes) => ({ tipo: 'consulta', nome: col.nome, restricoes });

const instantaneoColecao = (nome, restricoes = []) => {
  const docs = Object.entries(colecao(nome))
    .filter(([, d]) => restricoes.every(r => r.op === '==' && d[r.campo] === r.valor))
    .map(([id, d]) => ({ id, data: () => structuredClone(d), exists: () => true }));
  return { docs, size: docs.length, empty: docs.length === 0, forEach: fn => docs.forEach(fn) };
};
const instantaneoDoc = (ref) => {
  const d = colecao(ref.colecao)[ref.id];
  return { id: ref.id, exists: () => d !== undefined, data: () => (d === undefined ? undefined : structuredClone(d)) };
};

export function onSnapshot(alvo, cb) {
  const ehDoc = alvo.tipo === 'doc';
  const colecaoAlvo = ehDoc ? alvo.colecao : alvo.nome;
  const emitir = () => cb(ehDoc ? instantaneoDoc(alvo) : instantaneoColecao(colecaoAlvo, alvo.restricoes));
  const o = { colecao: colecaoAlvo, emitir };
  ouvintes.add(o);
  queueMicrotask(emitir);
  return () => ouvintes.delete(o);
}
export const getDocs = async (alvo) => instantaneoColecao(alvo.nome, alvo.restricoes);
export const getDoc = async (ref) => instantaneoDoc(ref);

// setDoc(..., { merge: true }) do Firestore mescla MAPAS em profundidade (preserva as chaves não citadas).
const ehMapa = v => v && typeof v === 'object' && !Array.isArray(v);
const mesclar = (a, b) => {
  const r = { ...a };
  for (const [k, v] of Object.entries(b)) r[k] = ehMapa(v) && ehMapa(a?.[k]) ? mesclar(a[k], v) : v;
  return r;
};

export async function setDoc(ref, data, opcoes = {}) {
  validar(data);
  const col = colecao(ref.colecao);
  col[ref.id] = opcoes.merge ? mesclar(col[ref.id] ?? {}, structuredClone(data)) : structuredClone(data);
  notificar(ref.colecao);
}
export async function updateDoc(ref, data) {
  validar(data);
  const col = colecao(ref.colecao);
  if (!(ref.id in col)) throw new Error(`No document to update: ${ref.colecao}/${ref.id}`);
  col[ref.id] = { ...col[ref.id], ...structuredClone(data) };
  notificar(ref.colecao);
}
export async function deleteDoc(ref) {
  delete colecao(ref.colecao)[ref.id];
  notificar(ref.colecao);
}
export function writeBatch() {
  const ops = [];
  const lote = {
    set: (ref, data, opcoes) => { ops.push(() => setDoc(ref, data, opcoes)); return lote; },
    update: (ref, data) => { ops.push(() => updateDoc(ref, data)); return lote; },
    delete: (ref) => { ops.push(() => deleteDoc(ref)); return lote; },
    commit: async () => { for (const op of ops) await op(); },
  };
  return lote;
}

// updateDoc NÃO mescla mapas aninhados (substitui o campo inteiro) -- exatamente como o Firestore real.
// Ganchos só para inspeção/automação no navegador de teste.
window.__fakefs = {
  dados: () => structuredClone(dados),
  reset: () => { localStorage.removeItem(CHAVE); location.reload(); },
  // Simula alterações "por fora" do app (ex.: editar/apagar um registro antigo) para provar a proteção.
  escrever: (nomeColecao, id, objeto) => { colecao(nomeColecao)[id] = structuredClone(objeto); notificar(nomeColecao); },
  apagar: (nomeColecao, id) => { delete colecao(nomeColecao)[id]; notificar(nomeColecao); },
};
