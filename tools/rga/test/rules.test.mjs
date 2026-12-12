import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, writeBatch, serverTimestamp, increment, collection, query, where, getDocs, updateDoc, orderBy, limit } from 'firebase/firestore';
import fs from 'fs';

const env = await initializeTestEnvironment({
  projectId: 'demo-rga',
  firestore: { rules: fs.readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 8080 },
});
const db = (uid) => env.authenticatedContext(uid).firestore();
let pass = 0, fail = 0;
async function t(name, p, expect) {
  try { await (expect ? assertSucceeds(p) : assertFails(p)); pass++; console.log('ok  ', name); }
  catch (e) { fail++; console.log('FAIL', name, e.message?.slice(0, 200)); }
}
const prof = (name, start, end) => ({ name, start, end, current: false, office: 'New York', role: 'Tech', met: 0, overlaps: 0, years: 0, score: 0, lastLink: '', created: serverTimestamp() });

// setup: alice 2005-2012, bob 2010-2015 (overlap 3), carol 2016-2020 (overlap with alice 0)
for (const [u, p] of [['alice', prof('Alice', 2005, 2012)], ['bob', prof('Bob', 2010, 2015)], ['carol', prof('Carol', 2016, 2020)], ['zed', prof('Zed', 2011, 2011)]]) {
  await t(`create ${u}`, setDoc(doc(db(u), 'players', u), p), true);
  await t(`secret ${u}`, setDoc(doc(db(u), 'secrets', u), { token: u + '-token-0123456789' }), true);
}
await t('cannot create someone else', setDoc(doc(db('alice'), 'players', 'mallory'), prof('M', 2000, 2001)), false);
await t('cannot start with points', setDoc(doc(db('mal'), 'players', 'mal'), { ...prof('M', 2000, 2001), met: 5 }), false);
await t('cannot read other secret', getDoc(doc(db('alice'), 'secrets', 'bob')), false);
await t('can read own secret', getDoc(doc(db('bob'), 'secrets', 'bob')), true);

function linkBatch(d, by, other, tok, ov, before = {}) {
  const [a, b] = [by, other].sort(); const id = a + '_' + b;
  const bt = writeBatch(d);
  bt.set(doc(d, 'links', id), { a, b, by, tok, ov, at: serverTimestamp() });
  for (const u of [a, b]) {
    const s = before[u] || { met: 0, overlaps: 0, years: 0 };
    const met = s.met + 1, overlaps = s.overlaps + (ov > 0 ? 1 : 0), years = s.years + ov;
    bt.update(doc(d, 'players', u), { met, overlaps, years, score: overlaps * 10000 + years, lastLink: id });
  }
  return bt.commit();
}
await t('wrong token rejected', linkBatch(db('alice'), 'alice', 'bob', 'nope-nope-nope-nope', 3), false);
await t('inflated overlap rejected', linkBatch(db('alice'), 'alice', 'bob', 'bob-token-0123456789', 9), false);
await t('third party cannot link two others', linkBatch(db('carol'), 'alice', 'bob', 'bob-token-0123456789', 3), false);
await t('valid link alice->bob', linkBatch(db('alice'), 'alice', 'bob', 'bob-token-0123456789', 3), true);
await t('duplicate link rejected', linkBatch(db('bob'), 'bob', 'alice', 'alice-token-0123456789', 3, { alice: { met: 1, overlaps: 1, years: 3 }, bob: { met: 1, overlaps: 1, years: 3 } }), false);
await t('valid zero-overlap link carol->alice', linkBatch(db('carol'), 'carol', 'alice', 'alice-token-0123456789', 0, { alice: { met: 1, overlaps: 1, years: 3 } }), true);
await t('valid 1-year link zed->bob', linkBatch(db('zed'), 'zed', 'bob', 'bob-token-0123456789', 1, { bob: { met: 1, overlaps: 1, years: 3 } }), true);
await t('link without counter bump rejected', setDoc(doc(db('zed'), 'links', 'alice_zed'), { a: 'alice', b: 'zed', by: 'zed', tok: 'alice-token-0123456789', ov: 1, at: serverTimestamp() }), false);
await t('counter bump without link rejected', updateDoc(doc(db('zed'), 'players', 'zed'), { met: 9, overlaps: 9, years: 9, score: 90009, lastLink: 'x_y' }), false);
await t('owner cannot edit own counters', updateDoc(doc(db('alice'), 'players', 'alice'), { met: 50 }), false);
await t('owner can rename', updateDoc(doc(db('alice'), 'players', 'alice'), { name: 'Alice B' }), true);
await t('owner cannot change years after linking', updateDoc(doc(db('alice'), 'players', 'alice'), { start: 1990 }), false);

const a = (await getDoc(doc(db('alice'), 'players', 'alice'))).data();
const b = (await getDoc(doc(db('alice'), 'players', 'bob'))).data();
console.log('alice', a.met, a.overlaps, a.years, a.score, '| bob', b.met, b.overlaps, b.years, b.score);
await t('own links query a==me', getDocs(query(collection(db('alice'), 'links'), where('a', '==', 'alice'))), true);
await t('own links query b==me', getDocs(query(collection(db('bob'), 'links'), where('b', '==', 'bob'))), true);
await t('unfiltered links query denied', getDocs(collection(db('carol'), 'links')), false);
await t('get missing link ok', getDoc(doc(db('carol'), 'links', 'bob_carol')), true);
await t('get others link denied', getDoc(doc(db('carol'), 'links', 'alice_bob')), false);
await t('leaderboard query', getDocs(query(collection(db('carol'), 'players'), orderBy('score', 'desc'), limit(20))), true);
await t('signed out read denied', getDocs(collection(env.unauthenticatedContext().firestore(), 'players')), false);
console.log(`\n${pass} passed, ${fail} failed`);
await env.cleanup();
process.exit(fail ? 1 : 0);
