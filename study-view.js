const legacySubjects = {
  f0: 'Normas da Corregedoria', f1: 'Direito Penal', f2: 'Processo Penal',
  f3: 'Processo Civil', f4: 'Constitucional', f5: 'Estatuto dos Servidores',
  fpcd38: 'Pessoa com deficiência', leg222: 'Legislação específica',
  normas26archive: 'Normas da Corregedoria', cf24archive: 'Constitucional',
  archive215f1: 'Direito Penal', archiveCpp46: 'Processo Penal',
};
const symbols = {
  'Processo Civil': '§', 'Processo Penal': '¶', 'Direito Penal': '⚖',
  Constitucional: '◆', Administrativo: '⌂', 'Estatuto dos Servidores': '▤',
  'Normas da Corregedoria': '☷', 'Legislação específica': '※',
  'Pessoa com deficiência': '♿', Informática: '⌨', Português: 'Aa',
  Matemática: '∑', 'Raciocínio Lógico': '⊢', Redação: '✎', Atualidades: '◎',
};
let recovered = null;
let marksByBook = new Map();
let savedTimes = {};
let accountKey;
let baseline = '';
let activeTimer;
let lastTimerSave = 0;
let queueSync = () => {};

function cloudData() {
  return { notes: state, times: savedTimes };
}

function restoreAccount(uid, remote, connected) {
  pauseTimer();
  accountKey = uid ? KEY + '.' + uid : undefined;
  const saved = loadLocal(accountKey || KEY);
  const data = connected
    ? (saved?.base === JSON.stringify(remote || { notes: {}, times: {} }) ? saved.data : remote)
    : uid ? saved?.data : { notes: saved, times: loadLocal(KEY + '.times') };
  if (connected && saved?.data && saved.data !== data && saved.base !== JSON.stringify(saved.data)) {
    try {
      localStorage.setItem(accountKey + '.pending-backup', JSON.stringify(saved.data));
    } catch {}
  }
  state = data?.notes || {};
  savedTimes = data?.times || {};
  baseline = connected ? JSON.stringify(remote || { notes: {}, times: {} }) : (uid ? saved?.base : '') || '';
  if (tab === 'recovered') tab = 'summary';
  render();
  return baseline;
}

function loadLocal(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}

function saveLocal() {
  if (accountKey) {
    localStorage.setItem(accountKey, JSON.stringify({ base: baseline, data: cloudData() }));
  } else {
    localStorage.setItem(KEY, JSON.stringify(state));
    localStorage.setItem(KEY + '.times', JSON.stringify(savedTimes));
  }
}

function legacyLaw(index) {
  const split = recovered?.cppSplit46?.indexes;
  const part = split?.indexOf(Number(index)) ?? -1;
  return legacyCatalog[part < 0 ? index : 51 + part];
}

function legacySubject(index) {
  const l = legacyLaw(index);
  if (!l) return null;
  if (Number(index) === 39 && l.folder === 'f5') return 'Administrativo';
  return legacySubjects[l.folder];
}

function receiveRecovery(data) {
  recovered = data;
  marksByBook = new Map();
  for (const mark of recovered?.marks || []) {
    const mapped = legacyLaw(mark.law)?.rows[mark.row];
    if (typeof mapped?.[1] !== 'number') continue;
    const [id, row] = mapped;
    if (!marksByBook.has(id)) marksByBook.set(id, new Map());
    const rows = marksByBook.get(id);
    if (!rows.has(row)) rows.set(row, []);
    rows.get(row).push(mark);
  }
  render();
}

function formatTime(ms) {
  const seconds = Math.floor(ms / 1000);
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(value => String(value).padStart(2, '0')).join(':');
}

function subjectTime(name) {
  const old = Object.entries(recovered?.readTime5 || {}).reduce((total, [index, entry]) =>
    total + (legacySubject(index) === name ? Number(entry.total) || 0 : 0), 0);
  const live = activeTimer?.subject === name ? performance.now() - activeTimer.start : 0;
  return old + (savedTimes[name] || 0) + live;
}

function pauseTimer() {
  if (!activeTimer) return;
  const { subject: name, start } = activeTimer;
  savedTimes[name] = (savedTimes[name] || 0) + performance.now() - start;
  activeTimer = null;
  save();
}

function timerPanel(name) {
  return `<div class="study-controls"><strong id="elapsed">${formatTime(subjectTime(name))}</strong>
    <button id="timer">${activeTimer?.subject === name ? 'Pausar cronômetro' : 'Iniciar cronômetro'}</button></div>`;
}

function bindTimer(name) {
  document.querySelector('#timer').onclick = () => {
    const wasRunning = activeTimer?.subject === name;
    pauseTimer();
    if (!wasRunning) {
      activeTimer = { subject: name, start: performance.now() };
      lastTimerSave = performance.now();
    }
    render();
  };
}

setInterval(() => {
  const elapsed = document.querySelector('#elapsed');
  if (elapsed && subject) elapsed.textContent = formatTime(subjectTime(subject));
  if (activeTimer && performance.now() - lastTimerSave > 15000) {
    const name = activeTimer.subject;
    pauseTimer();
    activeTimer = { subject: name, start: performance.now() };
    lastTimerSave = performance.now();
  }
}, 300);
window.addEventListener('pagehide', () => { pauseTimer(); });

function recoveredNotes(name) {
  return (recovered?.notebook41 || []).filter(note => !note.deleted && legacySubjects[note.subject] === name);
}

function recoveryCard(name) {
  const notes = recoveredNotes(name);
  const marks = (recovered?.marks || []).filter(mark => legacySubject(mark.law) === name);
  if (!notes.length && !marks.length) return '';
  const noteLinks = notes.map((note, i) => `<button class="tile" data-recovery="${i}">
    <span class="swatch">✎</span><strong>${esc(note.title || 'Caderno recuperado')}</strong>
    <span class="muted">Anotações e tabelas recuperadas</span></button>`).join('');
  const markList = marks.map(mark => {
    const law = legacyLaw(mark.law);
    const row = law?.rows[mark.row];
    const mapped = typeof row?.[1] === 'number' ? books.find(book => book.id === row[0]) : null;
    const original = mapped?.rows[row[1]];
    const label = original?.label ?? row?.[0] ?? 'Trecho';
    const text = original?.text ?? row?.[1] ?? '';
    return `<li><small>${esc(law?.name)} · ${esc(label)} · ${esc(mark.type)}</small>
      <div><mark style="background:${markColor(mark)}">${esc(text.slice(mark.start, mark.end))}</mark></div>
      ${mark.note ? `<p>${esc(mark.note)}</p>` : ''}</li>`;
  }).join('');
  return `<div class="cards">${noteLinks}</div>${marks.length
    ? `<details class="paper recovered-marks"><summary>Destaques e comentários recuperados (${marks.length})</summary><ul>${markList}</ul></details>` : ''}`;
}

function markColor(mark) {
  return /^#[0-9a-f]{6}$/i.test(mark.color) ? mark.color : '#fff0b9';
}

function markedLawText(row, index) {
  const marks = marksByBook.get(book.id)?.get(index);
  if (!marks?.length) return esc(row.text);
  const length = row.text.length;
  const bounds = [...new Set([0, length, ...marks.flatMap(mark => [mark.start, mark.end])
    .filter(offset => Number.isInteger(offset) && offset >= 0 && offset <= length)])].sort((a, b) => a - b);
  const highlighted = bounds.slice(0, -1).map((start, i) => {
    const text = esc(row.text.slice(start, bounds[i + 1]));
    const mark = marks.findLast(mark => mark.start <= start && mark.end >= bounds[i + 1]);
    return mark ? `<mark style="background:${markColor(mark)}">${text}</mark>` : text;
  }).join('');
  return highlighted + marks.filter(mark => mark.note).map(mark =>
    `<p class="muted">${esc(mark.note)}</p>`).join('');
}
