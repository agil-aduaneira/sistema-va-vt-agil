// Roda o APP REAL (index.html) no navegador contra o emulador OFICIAL (Firestore + Auth) com as regras
// de segurança informadas. SDK real do Firebase; login real no Auth emulator com o claim `setorPessoal`.
// Nada toca produção (projeto demo-setor-pessoal). Dados de teste = tests/e2e-simulado/stubs/seed.js.
//
//   REGRAS_FIRESTORE_ARQUIVO=C:\caminho\firestore.rules  node app-emulador.mjs   -> http://localhost:5198/
//   http://localhost:5198/__reset   recria o seed (limpa o emulador)
import http from 'node:http';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';
import { SEED } from '../e2e-simulado/stubs/seed.js';
import { PRELUDE } from '../e2e-simulado/prelude.mjs';

const aqui = dirname(fileURLToPath(import.meta.url));
const raiz = resolve(aqui, '..', '..');
const PORTA_APP = Number(process.env.PORTA_APP || 5198);
const PORTA_FS = Number(process.env.PORTA_FIRESTORE || 8085);
const PORTA_AUTH = 9099;
const PROJETO = 'demo-setor-pessoal';
const arquivoRegras = process.env.REGRAS_FIRESTORE_ARQUIVO || process.argv[2];
const regras = arquivoRegras ? resolve(arquivoRegras) : null;
if (!regras || !existsSync(regras)) { console.error('Informe o arquivo de regras: REGRAS_FIRESTORE_ARQUIVO ou 1º argumento.'); process.exit(2); }

const tmp = join(aqui, '.tmp');
mkdirSync(tmp, { recursive: true });
const config = join(tmp, 'firebase-app.json');
writeFileSync(config, JSON.stringify({
  firestore: { rules: regras },
  emulators: { firestore: { host: '127.0.0.1', port: PORTA_FS }, auth: { host: '127.0.0.1', port: PORTA_AUTH }, ui: { enabled: false } },
}, null, 2));

const esperarPorta = (porta, ms = 90000) => new Promise((ok, falha) => {
  const ini = Date.now();
  const tentar = () => {
    const s = net.connect(porta, '127.0.0.1');
    s.on('connect', () => { s.destroy(); ok(); });
    s.on('error', () => { s.destroy(); Date.now() - ini > ms ? falha(new Error(`porta ${porta} não abriu`)) : setTimeout(tentar, 400); });
  };
  tentar();
});

console.log(`Regras aplicadas: ${regras}`);
const emu = spawn('firebase', ['emulators:start', '--only', 'firestore,auth', '--project', PROJETO, '--config', `"${config}"`], { cwd: aqui, shell: true, stdio: 'ignore' });
const encerrar = () => { try { spawn('taskkill', ['/pid', String(emu.pid), '/t', '/f'], { stdio: 'ignore' }); } catch {} process.exit(0); };
process.on('SIGINT', encerrar); process.on('SIGTERM', encerrar);

await esperarPorta(PORTA_FS);
await esperarPorta(PORTA_AUTH);

// usuário de teste com o claim exigido pelas regras
const base = `http://127.0.0.1:${PORTA_AUTH}/identitytoolkit.googleapis.com/v1`;
const cadastro = await fetch(`${base}/accounts:signUp?key=demo`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'teste@local.invalid', password: 'senha-de-teste-local', returnSecureToken: true }) }).then(r => r.json());
await fetch(`${base}/projects/${PROJETO}/accounts:update`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer owner' }, body: JSON.stringify({ localId: cadastro.localId, customAttributes: JSON.stringify({ setorPessoal: true }) }) });

const testEnv = await initializeTestEnvironment({ projectId: PROJETO, firestore: { rules: readFileSync(regras, 'utf8'), host: '127.0.0.1', port: PORTA_FS } });
const semeador = testEnv.authenticatedContext('semeador', { setorPessoal: true }).firestore();
const semear = async () => { await testEnv.clearFirestore(); for (const [c, docs] of Object.entries(SEED)) for (const [id, d] of Object.entries(docs)) await setDoc(doc(semeador, c, id), d); };
await semear();

const mapa = { imports: Object.fromEntries(['app', 'auth', 'firestore', 'storage'].map(m => [`https://www.gstatic.com/firebasejs/10.12.2/firebase-${m}.js`, `/__emu/firebase-${m}.js`])) };
const tipos = { '.js': 'text/javascript; charset=utf-8', '.html': 'text/html; charset=utf-8', '.png': 'image/png', '.css': 'text/css' };
http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/__reset') { await semear(); res.writeHead(200, { 'content-type': 'text/plain' }); return res.end('seed recriado'); }
  if (url.pathname === '/' || url.pathname === '/index.html') {
    const html = readFileSync(join(raiz, 'index.html'), 'utf8')
      .replace('<script type="module">', `${PRELUDE}<script>window.__PORTA_FIRESTORE=${PORTA_FS}</script><script type="importmap">${JSON.stringify(mapa)}</script><script type="module">`);
    res.writeHead(200, { 'content-type': tipos['.html'], 'cache-control': 'no-store' });
    return res.end(html);
  }
  const alvo = url.pathname.startsWith('/__emu/') ? join(aqui, 'stubs-app', url.pathname.slice('/__emu/'.length)) : join(raiz, url.pathname);
  if (!alvo.startsWith(raiz) || !existsSync(alvo)) { res.writeHead(404); return res.end('404'); }
  res.writeHead(200, { 'content-type': tipos[extname(alvo)] || 'application/octet-stream', 'cache-control': 'no-store' });
  res.end(readFileSync(alvo));
}).listen(PORTA_APP, () => console.log(`app + emulador oficial em http://localhost:${PORTA_APP}/  (Firestore :${PORTA_FS}, Auth :${PORTA_AUTH})`));
