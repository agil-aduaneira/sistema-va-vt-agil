// Sobe o emulador oficial do Firestore (firebase-tools) com as regras de segurança informadas e
// roda emulador.test.mjs contra ele. Nada toca produção: projeto "demo-setor-pessoal" (emulador).
//
//   REGRAS_FIRESTORE_ARQUIVO=C:\caminho\firestore.rules  node executar.mjs
//
// Sem a variável, usa ../../firestore.rules se existir; senão roda com as regras padrão de teste
// (e o teste avisa que as regras reais NÃO foram aplicadas).
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = dirname(fileURLToPath(import.meta.url));
const padrao = resolve(aqui, '..', '..', 'firestore.rules');
const regras = process.env.REGRAS_FIRESTORE_ARQUIVO ? resolve(process.env.REGRAS_FIRESTORE_ARQUIVO) : (existsSync(padrao) ? padrao : null);
if (process.env.REGRAS_FIRESTORE_ARQUIVO && !existsSync(regras)) { console.error(`Arquivo de regras não encontrado: ${regras}`); process.exit(2); }

const tmp = join(aqui, '.tmp');
mkdirSync(tmp, { recursive: true });
const config = join(tmp, 'firebase.json');
writeFileSync(config, JSON.stringify({
  ...(regras ? { firestore: { rules: regras } } : {}),
  emulators: { firestore: { host: '127.0.0.1', port: Number(process.env.PORTA_FIRESTORE || 8085) }, ui: { enabled: false } },
}, null, 2));

console.log(regras ? `Regras aplicadas: ${regras}` : 'ATENÇÃO: nenhuma regra informada; usando as regras padrão de teste do emulador.');
const r = spawnSync('firebase', ['emulators:exec', '--only', 'firestore', '--project', 'demo-setor-pessoal', '--config', `"${config}"`, '"node --test emulador.test.mjs"'], {
  cwd: aqui, stdio: 'inherit', shell: true, env: { ...process.env, REGRAS_FIRESTORE_ARQUIVO: regras || '' },
});
process.exit(r.status ?? 1);
