// Auth REAL contra o Auth emulator. Entra com o usuário de teste (criado com o claim setorPessoal)
// assim que o app pede o estado de autenticação.
import { getAuth as _getAuth, connectAuthEmulator, signInWithEmailAndPassword, onAuthStateChanged as _on, signOut } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';

export function getAuth(app) {
  const auth = _getAuth(app);
  if (!auth.__emu) { connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true }); auth.__emu = true; }
  return auth;
}
export function onAuthStateChanged(auth, cb) {
  // entra ANTES de registrar o ouvinte real: o app redireciona para o login quando recebe `null`
  let cancelar = () => {};
  signInWithEmailAndPassword(auth, 'teste@local.invalid', 'senha-de-teste-local')
    .then(() => { cancelar = _on(auth, cb); })
    .catch(e => console.error('login no emulador falhou', e));
  return () => cancelar();
}
export { signOut };
