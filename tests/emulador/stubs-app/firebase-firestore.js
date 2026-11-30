// Firestore REAL contra o emulador. Expõe ganchos de inspeção/alteração "por fora" (só para teste).
import { getFirestore as _getFirestore, connectFirestoreEmulator, collection, getDocs, doc, updateDoc, deleteDoc } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
export * from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';

let instancia = null;
export function getFirestore(app) {
  if (instancia) return instancia;
  instancia = _getFirestore(app);
  connectFirestoreEmulator(instancia, '127.0.0.1', Number(window.__PORTA_FIRESTORE || 8085));
  window.__emu = {
    ler: async colecao => (await getDocs(collection(instancia, colecao))).docs.map(d => ({ id: d.id, ...d.data() })),
    atualizar: (colecao, id, dados) => updateDoc(doc(instancia, colecao, id), dados),
    apagar: (colecao, id) => deleteDoc(doc(instancia, colecao, id)),
  };
  return instancia;
}
