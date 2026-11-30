// Servidor local do harness: serve o index.html REAL com um <importmap> que troca
// o Firebase (gstatic) pelos stubs desta pasta. Nada vai para a rede do Firebase.
//   node tests/e2e-simulado/servidor.mjs [porta]     -> http://localhost:5199/
//   http://localhost:5199/?reset                     -> volta aos dados de seed
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, extname } from 'node:path';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const porta = Number(process.argv[2] || 5199);
const VERSAO = '10.12.2';
const mapa = {
  imports: Object.fromEntries(['app', 'auth', 'firestore', 'storage'].map(m => [
    `https://www.gstatic.com/firebasejs/${VERSAO}/firebase-${m}.js`, `/__stubs/firebase-${m}.js`,
  ])),
};
// confirm/alert viram log (diálogos nativos travariam a automação do navegador).
// A data "de hoje" é fixa e configurável (?hoje=AAAA-MM-DD, padrão 2026-11-30) para provar que a
// competência atual vem do relógio e não de um mês fixo no código: o app lê `new Date()`.
const prelude = `<script>
window.__dialogos=[];
window.confirm=m=>{window.__dialogos.push('confirm: '+m);return true};
window.alert=m=>{window.__dialogos.push('alert: '+m)};
window.prompt=m=>{window.__dialogos.push('prompt: '+m);return window.__respostaPrompt||'motivo de teste'};
(function(){
  const hoje=new URLSearchParams(location.search).get('hoje')||sessionStorage.getItem('hoje-fixo')||'2026-11-30';
  try{sessionStorage.setItem('hoje-fixo',hoje)}catch(e){}
  const Real=Date, fixo=new Real(hoje+'T12:00:00').getTime();
  class FakeDate extends Real{constructor(...a){if(a.length===0)super(fixo);else super(...a)}static now(){return fixo}}
  window.Date=FakeDate; window.__hoje=hoje;
})();
</script>`;
const tipos = { '.js': 'text/javascript; charset=utf-8', '.html': 'text/html; charset=utf-8', '.png': 'image/png', '.css': 'text/css' };

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/' || url.pathname === '/index.html') {
    const html = readFileSync(join(raiz, 'index.html'), 'utf8')
      .replace('<script type="module">', `${prelude}<script type="importmap">${JSON.stringify(mapa)}</script><script type="module">`);
    res.writeHead(200, { 'content-type': tipos['.html'], 'cache-control': 'no-store' });
    return res.end(html);
  }
  const alvo = url.pathname.startsWith('/__stubs/')
    ? join(raiz, 'tests', 'e2e-simulado', 'stubs', url.pathname.slice('/__stubs/'.length))
    : join(raiz, url.pathname);
  if (!alvo.startsWith(raiz) || !existsSync(alvo)) { res.writeHead(404); return res.end('404'); }
  res.writeHead(200, { 'content-type': tipos[extname(alvo)] || 'application/octet-stream', 'cache-control': 'no-store' });
  res.end(readFileSync(alvo));
}).listen(porta, () => console.log(`harness em http://localhost:${porta}/ (Firebase simulado)`));
