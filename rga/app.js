// Overlap: an R/GA alumni party game. See tools/rga/README.md.
import { firebaseConfig, event } from './config.js';
import {
  initializeApp, getAuth, signInAnonymously, onAuthStateChanged, connectAuthEmulator,
  getFirestore, connectFirestoreEmulator, doc, getDoc, setDoc, collection, query, where,
  orderBy, limit, onSnapshot, serverTimestamp, updateDoc, runTransaction,
  getCountFromServer, getAggregateFromServer, sum,
} from './vendor/firebase.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const views = ['vLoading', 'vSetup', 'vError', 'vJoin', 'vMe', 'vBoard'];
const show = (id) => views.forEach((v) => ($(v).hidden = v !== id));

// Same arithmetic as overlap() in firestore.rules; the rules reject any other answer.
export function overlap(p, q) {
  const lo = Math.max(p.start, q.start), hi = Math.min(p.end, q.end);
  return hi >= lo ? { years: hi - lo + 1, lo, hi } : { years: 0, lo, hi };
}
const span = (p) => p.current ? `${p.start} to now` : p.start === p.end ? `${p.start}` : `${p.start} to ${p.end}`;
const range = (lo, hi) => lo === hi ? `in ${lo}` : `${lo} to ${hi}`;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

let auth, db, me = null, meUid = null, token = null;
const names = new Map(); // uid -> player, for the people list
let unsubBoard = null, rankTimer = null;

// ---------- boot ----------
const params = new URLSearchParams(location.search);
const emu = params.has('emu') && /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
const boardMode = location.hash === '#board';
let pending = parseCode(location.href);
if (pending || boardMode) history.replaceState(null, '', location.pathname + location.search + (boardMode ? '#board' : ''));
$('eventName').textContent = event.name;

boot().catch((e) => { console.error(e); $('errText').textContent = friendly(e); show('vError'); });

async function boot() {
  const cfg = emu ? { apiKey: 'demo', projectId: 'demo-rga', authDomain: 'localhost' } : firebaseConfig;
  if (!cfg) return show('vSetup');
  const app = initializeApp(cfg);
  auth = getAuth(app);
  db = getFirestore(app);
  if (emu) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
  }
  const user = await new Promise((res) => { const off = onAuthStateChanged(auth, (u) => { off(); res(u); }); });
  meUid = (user || (await signInAnonymously(auth)).user).uid;

  if (boardMode) return startBoardMode();

  const snap = await getDoc(doc(db, 'players', meUid));
  if (!snap.exists()) return startJoin();
  me = snap.data();
  await startMain();
}

// ---------- join ----------
function startJoin() {
  const yrs = [];
  for (let y = event.thisYear; y >= event.firstYear; y--) yrs.push(`<option value="${y}">${y}</option>`);
  $('fStart').innerHTML = '<option value="">Year</option>' + yrs.join('');
  $('fEnd').innerHTML = '<option value="">Year</option>' + yrs.join('');
  $('fCurrent').onchange = () => { $('fEnd').disabled = $('fCurrent').checked; };
  $('joinForm').onsubmit = async (e) => {
    e.preventDefault();
    const name = $('fName').value.trim().replace(/\s+/g, ' ');
    const current = $('fCurrent').checked;
    const start = +$('fStart').value, end = current ? event.thisYear : +$('fEnd').value;
    const err = (m) => { $('joinErr').textContent = m; };
    if (!name) return err('Add your name so people know who they met.');
    if (!start) return err('Pick the year you started.');
    if (!end) return err('Pick the year you left, or tick “I still work there”.');
    if (end < start) return err('You left before you started? Check the years.');
    err('');
    $('joinBtn').disabled = true;
    try {
      const secretRef = doc(db, 'secrets', meUid);
      const s = await getDoc(secretRef);
      if (!s.exists()) await setDoc(secretRef, { token: randomToken() });
      me = {
        name, start, end, current,
        office: $('fOffice').value.trim().slice(0, 40), role: $('fRole').value.trim().slice(0, 40),
        met: 0, overlaps: 0, years: 0, score: 0, lastLink: '', created: serverTimestamp(),
      };
      await setDoc(doc(db, 'players', meUid), me);
      await startMain();
    } catch (ex) { console.error(ex); err(friendly(ex)); $('joinBtn').disabled = false; }
  };
  show('vJoin');
  $('fName').focus();
}

function randomToken() {
  const b = new Uint8Array(18); crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(36).padStart(2, '0')).join('').slice(0, 24);
}

// ---------- main ----------
async function startMain() {
  token = (await getDoc(doc(db, 'secrets', meUid))).data().token;
  const myUrl = `${location.origin}${location.pathname}#c=${meUid}.${token}`;
  $('meQr').innerHTML = qrSvg(myUrl);
  renderMe();
  $('tabs').hidden = false;
  show('vMe');

  onSnapshot(doc(db, 'players', meUid), (s) => { if (s.exists()) { me = s.data(); renderMe(); scheduleRank(); } });
  watchMyLinks();

  document.querySelectorAll('.tab[data-tab]').forEach((t) => (t.onclick = () => selectTab(t.dataset.tab)));
  $('scanBtn').onclick = openScanner;
  $('scanClose').onclick = closeScanner;
  $('editLink').onclick = (e) => { e.preventDefault(); editProfile(); };

  if (pending) { const p = pending; pending = null; connect(p.uid, p.tok); }
  window.addEventListener('hashchange', () => {
    const p = parseCode(location.href);
    if (p) { history.replaceState(null, '', location.pathname + location.search); connect(p.uid, p.tok); }
  });
}

function renderMe() {
  $('meName').textContent = me.name;
  $('meName2').textContent = me.name;
  $('meYears').textContent = `At R/GA ${span(me)}${me.office ? ' · ' + me.office : ''}`;
  $('sOver').textContent = me.overlaps || 0;
  $('sMet').textContent = me.met || 0;
}

function scheduleRank() {
  clearTimeout(rankTimer);
  rankTimer = setTimeout(async () => {
    try {
      const c = await getCountFromServer(query(collection(db, 'players'), where('score', '>', me.score || 0)));
      $('sRank').textContent = '#' + (c.data().count + 1);
    } catch (e) { console.warn(e); }
  }, 400);
}

function selectTab(name) {
  document.querySelectorAll('.tab[data-tab]').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.tab === name)));
  if (name === 'board') { show('vBoard'); watchBoard(50); }
  else { show('vMe'); if (unsubBoard) { unsubBoard(); unsubBoard = null; } }
  scrollTo(0, 0);
}

async function editProfile() {
  const name = prompt('Your name', me.name);
  if (name === null) return;
  const office = prompt('Main office', me.office || '');
  if (office === null) return;
  try {
    await updateDoc(doc(db, 'players', meUid), { name: name.trim().slice(0, 40) || me.name, office: office.trim().slice(0, 40) });
  } catch (e) { toast(friendly(e)); }
}

// ---------- my connections ----------
function watchMyLinks() {
  const links = new Map();
  const loaded = { a: false, b: false };
  const render = async () => {
    const t = (l) => l.at?.toMillis?.() || Date.now();
    const rows = [...links.values()].sort((x, y) => t(y) - t(x));
    await Promise.all(rows.map((l) => person(l.a === meUid ? l.b : l.a)));
    $('myEmpty').hidden = rows.length > 0;
    $('myList').innerHTML = rows.map((l) => {
      const p = names.get(l.a === meUid ? l.b : l.a) || { name: '…' };
      return `<li><div class="nm"><b>${esc(p.name)}</b><span>${p.start ? esc(span(p)) : ''}${p.office ? ' · ' + esc(p.office) : ''}</span></div>
        <div class="sc">${l.ov > 0 ? `<b>${l.ov}</b><span>${l.ov === 1 ? 'year' : 'years'} shared</span>` : '<span>no overlap</span>'}</div></li>`;
    }).join('');
  };
  for (const side of ['a', 'b']) {
    onSnapshot(query(collection(db, 'links'), where(side, '==', meUid)), (s) => {
      const first = !loaded[side];
      loaded[side] = true;
      s.docChanges().forEach((ch) => {
        const l = ch.doc.data();
        links.set(ch.doc.id, l);
        // Someone else scanned me: show who. Not on the initial load.
        if (!first && ch.type === 'added' && l.by !== meUid) incoming(l.by, l.ov);
      });
      render();
    }, (e) => console.warn(e));
  }
}

async function person(uid, fresh = false) {
  if (!fresh && names.has(uid)) return names.get(uid);
  const s = await getDoc(doc(db, 'players', uid));
  const p = s.exists() ? s.data() : null;
  if (p) names.set(uid, p);
  return p;
}

async function incoming(uid, ov) {
  const p = await person(uid, true);
  if (!p) return;
  buzz();
  result(p, { ...overlap(me, p), years: ov }, { incoming: true });
}

// ---------- connecting ----------
function parseCode(text) {
  const m = /#c=([A-Za-z0-9]{10,40})\.([A-Za-z0-9]{16,64})\b/.exec(text || '');
  return m ? { uid: m[1], tok: m[2] } : null;
}

let connecting = false;
async function connect(other, tok) {
  if (connecting) return;
  if (other === meUid) return toast('That’s your own code. Scan someone else’s.');
  connecting = true;
  try {
    const [a, b] = [meUid, other].sort();
    const id = `${a}_${b}`;
    let theirs, already = false, ov;
    await runTransaction(db, async (tx) => {
      const linkRef = doc(db, 'links', id);
      const [ls, ms, ts] = await Promise.all([tx.get(linkRef), tx.get(doc(db, 'players', meUid)), tx.get(doc(db, 'players', other))]);
      if (!ts.exists()) throw Object.assign(new Error('nobody'), { code: 'not-found' });
      theirs = ts.data();
      if (ls.exists()) { already = true; ov = ls.data().ov; return; }
      ov = overlap(ms.data(), theirs).years;
      tx.set(linkRef, { a, b, by: meUid, tok, ov, at: serverTimestamp() });
      for (const [uid, s] of [[meUid, ms.data()], [other, theirs]]) {
        const overlaps = s.overlaps + (ov > 0 ? 1 : 0), years = s.years + ov;
        tx.update(doc(db, 'players', uid), { met: s.met + 1, overlaps, years, score: overlaps * 10000 + years, lastLink: id });
      }
    });
    names.set(other, theirs);
    buzz();
    result(theirs, { ...overlap(me, theirs), years: ov }, { already });
  } catch (e) {
    console.error(e);
    toast(e.code === 'not-found' ? 'That code isn’t from tonight’s game.' :
          e.code === 'permission-denied' ? 'That code didn’t work. Ask them to reopen the game and try again.' : friendly(e));
  } finally { connecting = false; }
}

// ---------- result sheet ----------
function result(p, ov, { already = false, incoming = false } = {}) {
  const sameOffice = me.office && p.office && me.office.toLowerCase() === p.office.toLowerCase();
  const sameRole = me.role && p.role && me.role.toLowerCase() === p.role.toLowerCase();
  let headline, sub;
  if (ov.years > 0) {
    headline = plural(ov.years, 'year');
    sub = `You were both at R/GA ${range(ov.lo, ov.hi)}.`;
  } else {
    headline = 'Different eras';
    sub = p.end < me.start ? `${p.name.split(' ')[0]} left in ${p.end}; you started in ${me.start}.`
                           : `You left in ${me.end}; ${p.name.split(' ')[0]} started in ${p.start}.`;
  }
  const status = already ? 'You’d already connected. No new points.' :
    ov.years > 0 ? '+1 overlap for both of you' : '+1 person met. Only overlaps score.';

  // Timeline of both tenures, with the shared span shaded.
  const lo = Math.min(me.start, p.start), hi = Math.max(me.end, p.end) + 1;
  const pct = (y) => ((y - lo) / (hi - lo)) * 100;
  const bar = (cls, s, e) => `<div class="bar ${cls}" style="left:${pct(s)}%;width:${Math.max(pct(e + 1) - pct(s), 1.5)}%"></div>`;
  const timeline = `<div class="timeline" aria-hidden="true">
    ${ov.years > 0 ? bar('ov', ov.lo, ov.hi) : ''}${bar('a', me.start, me.end)}${bar('b', p.start, p.end)}
    <span class="ax" style="left:0">${lo}</span><span class="ax" style="right:0">${hi - 1}</span></div>`;

  $('sheetBox').innerHTML = `
    <svg class="venn" viewBox="0 0 150 84" aria-hidden="true">
      <circle cx="${ov.years ? 55 : 42}" cy="42" r="38" fill="none" stroke="#fff" stroke-width="4"/>
      <circle cx="${ov.years ? 95 : 108}" cy="42" r="38" fill="none" stroke="#ff2b2b" stroke-width="4"/></svg>
    ${incoming ? '<p class="sub" style="margin:0">Just connected with you</p>' : ''}
    <h3 id="rName">${esc(p.name)}</h3>
    <p class="big">${esc(headline)}</p>
    <p class="sub">${esc(sub)}</p>
    ${timeline}
    <ul class="facts">
      <li><span>You</span><b>${esc(span(me))}</b></li>
      <li><span>${esc(p.name.split(' ')[0])}</span><b>${esc(span(p))}</b></li>
      ${p.office ? `<li><span>Office</span><b>${esc(p.office)}${sameOffice ? ' <em class="pill red">same as you</em>' : ''}</b></li>` : ''}
      ${p.role ? `<li><span>Discipline</span><b>${esc(p.role)}${sameRole ? ' <em class="pill red">same as you</em>' : ''}</b></li>` : ''}
    </ul>
    <p class="sub" style="font-weight:700;color:var(--ink)">${esc(status)}</p>
    <div class="row"><button class="btn ghost" id="rDone">Done</button><button class="btn red" id="rNext">Scan next</button></div>`;
  $('sheet').hidden = false;
  $('rDone').onclick = closeSheet;
  $('rNext').onclick = () => { closeSheet(); openScanner(); };
  $('sheet').onclick = (e) => { if (e.target === $('sheet')) closeSheet(); };
  $('rDone').focus();
}
function closeSheet() { $('sheet').hidden = true; }

// ---------- scanner ----------
let stream = null, scanning = false, detector = null;
async function openScanner() {
  closeSheet();
  $('scanner').hidden = false;
  $('scanMsg').textContent = 'Point at the code on their phone.';
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false });
  } catch (e) {
    $('scanMsg').textContent = e.name === 'NotAllowedError'
      ? 'Camera blocked. Allow camera access for this site in your browser settings, or scan their code with your phone’s camera app.'
      : 'No camera available. Scan their code with your phone’s camera app instead.';
    return;
  }
  const v = $('cam');
  v.srcObject = stream;
  await v.play().catch(() => {});
  if ('BarcodeDetector' in window) {
    try { if ((await BarcodeDetector.getSupportedFormats()).includes('qr_code')) detector = new BarcodeDetector({ formats: ['qr_code'] }); } catch {}
  }
  if (!detector && !window.jsQR) await loadScript('vendor/jsqr.js');
  scanning = true;
  scanLoop();
}

function closeScanner() {
  scanning = false;
  $('scanner').hidden = true;
  if (stream) stream.getTracks().forEach((t) => t.stop());
  stream = null;
}

const canvas = document.createElement('canvas');
const ctx = canvas.getContext('2d', { willReadFrequently: true });
async function scanLoop() {
  const v = $('cam');
  while (scanning) {
    await new Promise((r) => setTimeout(r, 120));
    if (!scanning || v.readyState < 2) continue;
    let text = null;
    try {
      if (detector) {
        const codes = await detector.detect(v);
        text = codes[0]?.rawValue;
      } else {
        const w = 480, h = Math.round((v.videoHeight / v.videoWidth) * w) || 360;
        canvas.width = w; canvas.height = h;
        ctx.drawImage(v, 0, 0, w, h);
        text = window.jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' })?.data;
      }
    } catch { continue; }
    if (!text) continue;
    const code = parseCode(text);
    if (!code) { $('scanMsg').textContent = 'That’s not an Overlap code. Scan the code on their game screen.'; continue; }
    closeScanner();
    connect(code.uid, code.tok);
  }
}

function loadScript(src) {
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
}

// ---------- leaderboard ----------
function watchBoard(n) {
  if (unsubBoard) unsubBoard();
  unsubBoard = onSnapshot(query(collection(db, 'players'), orderBy('score', 'desc'), limit(n)), (s) => {
    const rows = s.docs.map((d) => ({ uid: d.id, ...d.data() })).filter((p) => p.met > 0);
    $('boardEmpty').hidden = rows.length > 0;
    let rank = 0, prev = null;
    $('boardList').innerHTML = rows.map((p, i) => {
      if (p.score !== prev) { rank = i + 1; prev = p.score; }
      return `<li class="${p.uid === meUid ? 'me' : ''} ${rank === 1 ? 'gold' : ''}">
        <span class="rank">${rank}</span>
        <div class="nm"><b>${esc(p.name)}${p.uid === meUid ? '<em class="pill red">you</em>' : ''}</b><span>${esc(span(p))}${p.office ? ' · ' + esc(p.office) : ''}</span></div>
        <div class="sc"><b>${p.overlaps}</b><span>${p.overlaps === 1 ? 'overlap' : 'overlaps'} · ${p.years} yrs · met ${p.met}</span></div></li>`;
    }).join('');
    boardStats();
  }, (e) => console.warn(e));
}

let statsAt = 0;
async function boardStats() {
  if (Date.now() - statsAt < 10000) return;
  statsAt = Date.now();
  try {
    const players = collection(db, 'players');
    const [c, m, o] = await Promise.all([
      getCountFromServer(players),
      getAggregateFromServer(players, { met: sum('met') }),
      new Promise((res) => { const off = onSnapshot(query(players, orderBy('start'), limit(1)), (s) => { off(); res(s); }); }),
    ]);
    $('bPlayers').textContent = c.data().count;
    $('bLinks').textContent = Math.round((m.data().met || 0) / 2);
    if (!o.empty) { $('bOld').textContent = o.docs[0].data().start; $('bOldWrap').hidden = false; }
  } catch (e) { console.warn(e); }
}

function startBoardMode() {
  document.body.classList.add('board');
  $('boardRule').hidden = true;
  $('boardJoin').hidden = false;
  $('joinQr').innerHTML = qrSvg(location.origin + location.pathname);
  show('vBoard');
  watchBoard(30);
  setInterval(boardStats, 15000);
}

// ---------- bits ----------
function qrSvg(text) {
  const q = window.qrcode(0, 'M');
  q.addData(text);
  q.make();
  return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
}

function buzz() { try { navigator.vibrate?.([30, 40, 60]); } catch {} }

let toastT;
function toast(m) {
  const t = $('toast');
  t.textContent = m; t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), 3800);
}

function friendly(e) {
  if (!navigator.onLine) return 'You’re offline. Check the Wi-Fi and try again.';
  if (e?.code === 'auth/operation-not-allowed') return 'Anonymous sign-in is off in Firebase. Turn it on under Authentication > Sign-in method.';
  if (e?.code === 'auth/unauthorized-domain' || e?.code === 'auth/requests-from-referer-are-blocked') return 'This domain isn’t authorized in Firebase. Add it under Authentication > Settings > Authorized domains.';
  if (e?.code === 'permission-denied') return 'Not allowed. Check that the Firestore rules from tools/rga/firestore.rules are published.';
  return 'Something went wrong. Try again.';
}
