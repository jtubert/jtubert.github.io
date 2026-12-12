// Overlap: an R/GA alumni party game. Backend: api/game.js (Vercel + Neon).
const EVENT_NAME = 'R/GA Alumni';
const FIRST_YEAR = 1977;
const THIS_YEAR = new Date().getFullYear();
const POLL_MS = 3000;

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const views = ['vLoading', 'vError', 'vJoin', 'vMe', 'vBoard'];
const show = (id) => views.forEach((v) => ($(v).hidden = v !== id));

function overlap(p, q) {
  const lo = Math.max(p.start, q.start), hi = Math.min(p.end, q.end);
  return { years: hi >= lo ? hi - lo + 1 : 0, lo, hi };
}
const span = (p) => p.current ? `${p.start} to now` : p.start === p.end ? `${p.start}` : `${p.start} to ${p.end}`;
const range = (lo, hi) => lo === hi ? `in ${lo}` : `${lo} to ${hi}`;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const first = (name) => name.split(' ')[0];

// ---------- API ----------
const CRED_KEY = 'overlap.cred';
let cred = JSON.parse(localStorage.getItem(CRED_KEY) || 'null'); // { id, key }

async function api(action, body) {
  const res = await fetch(`/api/game?a=${action}`, {
    method: body ? 'POST' : 'GET',
    headers: { ...(body && { 'Content-Type': 'application/json' }), ...(cred && { Authorization: `Bearer ${cred.id}.${cred.key}` }) },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(out.error || 'Something went wrong. Try again.'), { status: res.status });
  return out;
}

// ---------- boot ----------
const boardMode = location.hash === '#board';
let pending = parseCode(location.href);
if (pending) history.replaceState(null, '', location.pathname + location.search);
$('eventName').textContent = EVENT_NAME;

let me = null;
const seen = new Set(); // link keys already shown or loaded
const queued = []; // incoming cards waiting for the open one to close
let pollTimer = null, boardTimer = null;

boot().catch(fatal);

async function boot() {
  if (boardMode) return startBoardMode();
  if (!cred) return startJoin();
  try { await refresh(true); }
  catch (e) {
    if (e.status === 401) { localStorage.removeItem(CRED_KEY); cred = null; return startJoin(); }
    throw e;
  }
  startMain();
}

function fatal(e) {
  console.error(e);
  $('errText').textContent = navigator.onLine ? e.message : 'You’re offline. Check the Wi-Fi and reload.';
  show('vError');
}

// ---------- join ----------
function startJoin() {
  const yrs = [];
  for (let y = THIS_YEAR; y >= FIRST_YEAR; y--) yrs.push(`<option value="${y}">${y}</option>`);
  $('fStart').innerHTML = '<option value="">Year</option>' + yrs.join('');
  $('fEnd').innerHTML = '<option value="">Year</option>' + yrs.join('');
  $('fCurrent').onchange = () => { $('fEnd').disabled = $('fCurrent').checked; };
  $('joinForm').onsubmit = async (e) => {
    e.preventDefault();
    const name = $('fName').value.trim();
    const current = $('fCurrent').checked;
    const start = +$('fStart').value, end = current ? THIS_YEAR : +$('fEnd').value;
    const err = (m) => { $('joinErr').textContent = m; };
    if (!name) return err('Add your name so people know who they met.');
    if (!start) return err('Pick the year you started.');
    if (!end) return err('Pick the year you left, or tick “I still work there”.');
    if (end < start) return err('You left before you started? Check the years.');
    err('');
    $('joinBtn').disabled = true;
    try {
      const r = await api('join', { name, start, end, current, office: $('fOffice').value, role: $('fRole').value });
      cred = { id: r.id, key: r.key };
      localStorage.setItem(CRED_KEY, JSON.stringify(cred));
      await refresh(true);
      startMain();
    } catch (ex) { console.error(ex); err(ex.message); $('joinBtn').disabled = false; }
  };
  show('vJoin');
  $('fName').focus();
}

// ---------- main ----------
function startMain() {
  $('meQr').innerHTML = qrSvg(`${location.origin}${location.pathname}#c=${me.id}.${me.tok}`);
  $('tabs').hidden = false;
  show('vMe');
  document.querySelectorAll('.tab[data-tab]').forEach((t) => (t.onclick = () => selectTab(t.dataset.tab)));
  $('scanBtn').onclick = openScanner;
  $('scanClose').onclick = () => closeScanner();
  $('editLink').onclick = (e) => { e.preventDefault(); editProfile(); };

  if (pending) { const p = pending; pending = null; connect(p.id, p.tok); }
  window.addEventListener('hashchange', () => {
    const p = parseCode(location.href);
    if (p) { history.replaceState(null, '', location.pathname + location.search); connect(p.id, p.tok); }
  });
  poll();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
}

// Polls only while the page is visible, so locked phones cost nothing.
async function poll() {
  clearTimeout(pollTimer);
  if (document.hidden) return;
  try { await refresh(false); } catch (e) { console.warn(e); }
  pollTimer = setTimeout(poll, POLL_MS);
}

const linkKey = (l) => l.other.id;
async function refresh(initial) {
  const s = await api('state');
  me = s.me;
  for (const l of s.links) {
    if (seen.has(linkKey(l))) continue;
    seen.add(linkKey(l));
    // Someone else scanned me since the last poll: show who.
    if (!initial && l.by !== me.id) {
      buzz();
      const show = () => result(l.other, { ...overlap(me, l.other), years: l.ov }, { incoming: true });
      // Never replace a card someone is reading: queue it until they close it.
      if ($('sheet').hidden && $('scanner').hidden) show(); else queued.push(show);
    }
  }
  renderMe(s.links);
}

function renderMe(links) {
  $('meName').textContent = me.name;
  $('meName2').textContent = me.name;
  $('meYears').textContent = `At R/GA ${span(me)}${me.office ? ' · ' + me.office : ''}`;
  $('sOver').textContent = me.overlaps;
  $('sMet').textContent = me.met;
  $('sRank').textContent = me.met ? '#' + me.rank : '–';
  $('myEmpty').hidden = links.length > 0;
  $('myList').innerHTML = links.map((l) => `<li><div class="nm"><b>${esc(l.other.name)}</b><span>${esc(span(l.other))}${l.other.office ? ' · ' + esc(l.other.office) : ''}</span></div>
    <div class="sc">${l.ov > 0 ? `<b>${l.ov}</b><span>${l.ov === 1 ? 'year' : 'years'} shared</span>` : '<span>no overlap</span>'}</div></li>`).join('');
}

function selectTab(name) {
  document.querySelectorAll('.tab[data-tab]').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.tab === name)));
  if (name === 'board') { show('vBoard'); pollBoard(); }
  else { show('vMe'); clearTimeout(boardTimer); boardTimer = null; }
  scrollTo(0, 0);
}

async function editProfile() {
  const name = prompt('Your name', me.name);
  if (name === null) return;
  const office = prompt('Main office', me.office || '');
  if (office === null) return;
  try { await api('profile', { name: name.trim() || me.name, office, role: me.role }); await refresh(false); }
  catch (e) { toast(e.message); }
}

// ---------- connecting ----------
function parseCode(text) {
  const m = /#c=([A-Za-z0-9]{8,40})\.([A-Za-z0-9]{8,64})\b/.exec(text || '');
  return m ? { id: m[1], tok: m[2] } : null;
}

let connecting = false;
async function connect(id, tok) {
  if (connecting) return;
  if (id === me.id) return toast('That’s your own code. Scan someone else’s.');
  connecting = true;
  try {
    const r = await api('connect', { id, tok });
    seen.add(r.other.id);
    buzz();
    result(r.other, { ...overlap(me, r.other), years: r.ov }, { already: r.already });
    refresh(false).catch(() => {});
  } catch (e) { console.error(e); toast(e.message); }
  finally { connecting = false; }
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
    sub = p.end < me.start ? `${first(p.name)} left in ${p.end}; you started in ${me.start}.`
                           : `You left in ${me.end}; ${first(p.name)} started in ${p.start}.`;
  }
  const status = already ? 'You’d already connected. No new points.' :
    ov.years > 0 ? '+1 overlap for both of you' : '+1 person met. Only overlaps score.';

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
      <li><span>${esc(first(p.name))}</span><b>${esc(span(p))}</b></li>
      ${p.office ? `<li><span>Office</span><b>${esc(p.office)}${sameOffice ? ' <em class="pill red">same as you</em>' : ''}</b></li>` : ''}
      ${p.role ? `<li><span>Discipline</span><b>${esc(p.role)}${sameRole ? ' <em class="pill red">same as you</em>' : ''}</b></li>` : ''}
    </ul>
    <p class="sub" style="font-weight:700;color:var(--ink)">${esc(status)}</p>
    <div class="row"><button class="btn ghost" id="rDone">Done</button><button class="btn red" id="rNext">Scan next</button></div>`;
  $('sheet').hidden = false;
  $('rDone').onclick = closeSheet;
  $('rNext').onclick = () => { $('sheet').hidden = true; openScanner(); };
  $('sheet').onclick = (e) => { if (e.target === $('sheet')) closeSheet(); };
  $('rDone').focus();
}
function closeSheet() {
  $('sheet').hidden = true;
  const next = queued.shift();
  if (next) setTimeout(next, 250);
}

// ---------- scanner ----------
let stream = null, scanning = false, detector = null;
async function openScanner() {
  $('sheet').hidden = true;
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
  if (!detector && !window.jsQR) await loadScript('lib/jsqr.js');
  scanning = true;
  scanLoop();
}

function closeScanner(flush = true) {
  scanning = false;
  $('scanner').hidden = true;
  if (flush && $('sheet').hidden && queued.length) queued.shift()();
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
        text = (await detector.detect(v))[0]?.rawValue;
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
    closeScanner(false);
    connect(code.id, code.tok);
  }
}

function loadScript(src) {
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
}

// ---------- leaderboard ----------
async function pollBoard() {
  clearTimeout(boardTimer);
  if (!document.hidden) {
    try { renderBoard(await api('board')); } catch (e) { console.warn(e); }
  }
  boardTimer = setTimeout(pollBoard, boardMode ? 3000 : 4000);
}

function renderBoard(b) {
  $('boardEmpty').hidden = b.rows.length > 0;
  let rank = 0, prev = null;
  const myId = me?.id;
  $('boardList').innerHTML = b.rows.map((p, i) => {
    const key = `${p.overlaps}/${p.years}`;
    if (key !== prev) { rank = i + 1; prev = key; }
    return `<li class="${p.id === myId ? 'me' : ''} ${rank === 1 ? 'gold' : ''}">
      <span class="rank">${rank}</span>
      <div class="nm"><b>${esc(p.name)}${p.id === myId ? '<em class="pill red">you</em>' : ''}</b><span>${esc(span(p))}${p.office ? ' · ' + esc(p.office) : ''}</span></div>
      <div class="sc"><b>${p.overlaps}</b><span>${p.overlaps === 1 ? 'overlap' : 'overlaps'} · ${p.years} yrs · met ${p.met}</span></div></li>`;
  }).join('');
  $('bPlayers').textContent = b.players;
  $('bLinks').textContent = b.links;
  if (b.earliest) { $('bOld').textContent = b.earliest; $('bOldWrap').hidden = false; }
}

function startBoardMode() {
  document.body.classList.add('board');
  $('boardRule').hidden = true;
  $('boardJoin').hidden = false;
  $('joinQr').innerHTML = qrSvg(location.origin + location.pathname);
  show('vBoard');
  pollBoard();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) pollBoard(); });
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
