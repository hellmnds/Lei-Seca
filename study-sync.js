/* The previous app owns study/state and its parts. This app only reads them. */
function connectStudyCloud({ read, apply, recover, committed, setStatus }) {
  let auth, db, session, timer;
  const login = document.querySelector('#login');
  const sync = document.querySelector('#sync');
  const logout = document.querySelector('#logout');

  function schedule() {
    clearTimeout(timer);
    if (session?.ready) timer = setTimeout(upload, 1200);
  }

  async function readParts(ref, head) {
    const { rev, parts } = head;
    if (!/^[\da-f-]+$/i.test(String(rev)) || !Number.isInteger(parts) || parts < 1 || parts > 100) {
      throw new Error('Revisão inválida');
    }
    const docs = await Promise.all(Array.from({ length: parts }, (_, i) =>
      ref.collection('parts').doc(rev + '_' + i).get({ source: 'server' })));
    if (docs.some(doc => typeof doc.data()?.text !== 'string')) throw new Error('Revisão incompleta');
    return JSON.parse(docs.map(doc => doc.data().text).join(''));
  }

  async function upload() {
    const active = session;
    if (!active?.ready || active.busy) return;
    const raw = JSON.stringify(read());
    if (raw === active.baseline) return;
    const parts = raw.match(/[\s\S]{1,100000}/gu);
    if (parts.length > 100) {
      setStatus('Backup grande demais para sincronizar. Exporte uma cópia.');
      return;
    }
    active.busy = true;
    const next = crypto.randomUUID();
    try {
      await db.runTransaction(async transaction => {
        const head = await transaction.get(active.ref);
        if ((head.data()?.rev ?? null) !== active.rev) throw new Error('revisao-alterada');
        parts.forEach((text, i) => transaction.set(active.ref.collection('parts').doc(next + '_' + i), { text }));
        transaction.set(active.ref, { rev: next, parts: parts.length });
      });
      active.rev = next;
      active.baseline = raw;
      if (session === active) {
        committed(raw);
        setStatus('Sincronizado com Firebase');
        if (JSON.stringify(read()) !== raw) schedule();
      }
    } catch (error) {
      if (session === active) setStatus(error.message === 'revisao-alterada'
        ? 'Outra sessão salvou mudanças. Exporte um backup antes de recarregar.'
        : 'Alterações locais pendentes. Use Sincronizar para tentar novamente.');
    } finally {
      active.busy = false;
    }
  }

  try {
    firebase.initializeApp({
      apiKey: 'AIzaSyDzUTpF3AsE4argi2ri7JPWSUskTxeQ28E',
      authDomain: 'lei-seca-cfdd4.firebaseapp.com',
      projectId: 'lei-seca-cfdd4',
      appId: '1:677307388746:web:584a5917d6484380ce27b3',
    });
    auth = firebase.auth();
    db = firebase.firestore();
  } catch {
    setStatus('Firebase indisponível. Seus cadernos continuam disponíveis neste navegador.');
    return schedule;
  }
  login.onclick = async () => {
    login.disabled = true;
    try {
      await auth.signInWithPopup(new firebase.auth.GoogleAuthProvider());
    } catch (error) {
      setStatus('Falha no login Google (' + (error.code || 'conexão indisponível') + ').');
    } finally {
      login.disabled = false;
    }
  };
  auth.onAuthStateChanged(async user => {
    clearTimeout(timer);
    const active = session = { ready: false };
    login.hidden = Boolean(user);
    logout.hidden = !user;
    sync.hidden = true;
    apply(user?.uid, null, false);
    const recoveryKey = KEY + (user ? '.' + user.uid : '') + '.legacy';
    recover(loadLocal(recoveryKey));
    if (!user) return setStatus('Salvamento local');
    setStatus('Carregando dados da conta…');
    const study = db.collection('users').doc(user.uid).collection('study');
    active.ref = study.doc('stateCadernos');
    try {
      const legacyRef = study.doc('state');
      const [head, legacyHead] = await Promise.all([
        active.ref.get({ source: 'server' }), legacyRef.get({ source: 'server' }),
      ]);
      const [remote, legacy] = await Promise.all([
        head.exists ? readParts(active.ref, head.data()) : null,
        legacyHead.exists ? readParts(legacyRef, legacyHead.data()) : null,
      ]);
      if (session !== active) return;
      active.rev = head.data()?.rev ?? null;
      active.baseline = apply(user.uid, remote, true);
      recover(legacy);
      try {
        localStorage.setItem(recoveryKey, JSON.stringify(legacy));
        saveLocal();
      } catch {}
      active.ready = true;
      sync.hidden = false;
      setStatus(JSON.stringify(read()) === active.baseline
        ? 'Conectado ao Firebase' : 'Alterações locais pendentes');
    } catch (error) {
      if (session === active) setStatus('Falha ao carregar dados da conta (' + (error.code || error.message) + ').');
    }
  });
  sync.onclick = upload;
  logout.onclick = async () => {
    if (session?.ready) {
      await upload();
      if (session.busy || JSON.stringify(read()) !== session.baseline) return;
    }
    await auth.signOut();
  };
  window.addEventListener('online', upload);
  return schedule;
}
