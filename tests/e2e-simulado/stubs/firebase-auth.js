// Auth simulado: entra direto como usuário de teste (sem senha, sem rede).
export const getAuth = () => ({ __auth: true });
export const onAuthStateChanged = (_auth, cb) => { queueMicrotask(() => cb({ email: 'teste@local.invalid' })); return () => {}; };
export const signOut = async () => {};
