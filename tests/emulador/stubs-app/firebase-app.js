// SDK REAL do Firebase (versão diferente da do app só para não colidir com o importmap).
// O app usa a configuração do projeto de produção; aqui o projeto é trocado pelo de demonstração do
// EMULADOR, garantindo que nada de produção seja lido ou gravado.
import { initializeApp as _initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
export * from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';

export function initializeApp(config, ...resto) {
  return _initializeApp({ ...config, projectId: 'demo-setor-pessoal', apiKey: 'chave-de-demonstracao', authDomain: 'localhost', storageBucket: 'demo-setor-pessoal.appspot.com' }, ...resto);
}
