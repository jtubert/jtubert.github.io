// The whole backend for Overlap: one Vercel function, one Neon Postgres database.
//   POST /api/game?a=join      create a player, returns their credentials
//   GET  /api/game?a=state     my profile, stats, rank and connections (auth)
//   POST /api/game?a=connect   connect with a scanned code (auth)
//   POST /api/game?a=profile   edit name, office, discipline (auth)
//   GET  /api/game?a=board     leaderboard and room totals (public, CDN-cached 3s)
//
// The phone is never trusted with a score: it only sends who it scanned. The
// server checks the scanned person's secret token, works out the overlap from
// both profiles and stores one row per pair, so a rescan scores nothing and
// both people's scores come from the same row.
import { neon } from '@neondatabase/serverless';
import { createHash, randomBytes } from 'node:crypto';

const FIRST_YEAR = 1977;
const THIS_YEAR = new Date().getFullYear();

let query; // (text, params) => rows
function db() {
  if (globalThis.__overlapQuery) return globalThis.__overlapQuery; // tests
  if (!query) {
    const url = process.env.DATABASE_URL;
    if (!url) throw httpError(503, 'DATABASE_URL is not set. Connect a Neon database to this Vercel project.');
    const sql = neon(url);
    query = (text, params = []) => sql.query(text, params);
  }
  return query;
}

let schemaReady;
function ensureSchema() {
  schemaReady ||= (async () => {
    const q = db();
    await q(`create table if not exists players (
      id text primary key,
      key_hash text not null,
      scan_token text not null,
      name text not null,
      start_year int not null,
      end_year int not null,
      current boolean not null default false,
      office text not null default '',
      role text not null default '',
      created_at timestamptz not null default now())`);
    await q(`create table if not exists links (
      a text not null references players(id) on delete cascade,
      b text not null references players(id) on delete cascade,
      by_id text not null,
      ov int not null,
      created_at timestamptz not null default now(),
      primary key (a, b),
      check (a < b))`);
    await q(`create index if not exists links_b on links (b)`);
  })().catch((e) => { schemaReady = null; throw e; });
  return schemaReady;
}

// Per-player totals. `ovl` because OVERLAPS is a reserved word in SQL. Small enough to compute on every request at party scale.
const STATS = `
  select p.id, p.name, p.start_year, p.end_year, p.current, p.office, p.role,
         count(l.a)::int as met,
         (count(l.a) filter (where l.ov > 0))::int as ovl,
         coalesce(sum(l.ov), 0)::int as years
  from players p left join links l on p.id = l.a or p.id = l.b
  group by p.id`;

const rand = (n) => randomBytes(n).toString('base64url').replace(/[-_]/g, '').slice(0, n);
const hash = (s) => createHash('sha256').update(s).digest('hex');
function httpError(status, message) { return Object.assign(new Error(message), { status }); }
const clean = (s, n = 40) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

function profile(r) {
  return { id: r.id, name: r.name, start: r.start_year, end: r.end_year, current: r.current, office: r.office, role: r.role,
    ...(r.met !== undefined && { met: r.met, overlaps: r.ovl, years: r.years }) };
}

async function auth(req) {
  const m = /^Bearer ([A-Za-z0-9]+)\.([A-Za-z0-9]+)$/.exec(req.headers.authorization || '');
  if (!m) throw httpError(401, 'Not signed in.');
  const rows = await db()(`select id from players where id = $1 and key_hash = $2`, [m[1], hash(m[2])]);
  if (!rows.length) throw httpError(401, 'Unknown player.');
  return m[1];
}

const actions = {
  async join(req) {
    const b = req.body || {};
    const name = clean(b.name), office = clean(b.office), role = clean(b.role);
    const current = !!b.current;
    const start = +b.start, end = current ? THIS_YEAR : +b.end;
    if (!name) throw httpError(400, 'Add your name.');
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < FIRST_YEAR || end > THIS_YEAR || end < start)
      throw httpError(400, 'Check your years.');
    const id = rand(16), key = rand(32), tok = rand(20);
    await db()(`insert into players (id, key_hash, scan_token, name, start_year, end_year, current, office, role)
                values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [id, hash(key), tok, name, start, end, current, office, role]);
    return { id, key, tok };
  },

  async state(req) {
    const me = await auth(req);
    const q = db();
    const [mine, links, tok] = await Promise.all([
      q(`with s as (${STATS})
         select s.*, 1 + (select count(*) from s o where (o.ovl, o.years) > (s.ovl, s.years))::int as rank
         from s where s.id = $1`, [me]),
      q(`select l.ov, l.by_id, l.created_at, p.id, p.name, p.start_year, p.end_year, p.current, p.office, p.role
         from links l join players p on p.id = case when l.a = $1 then l.b else l.a end
         where l.a = $1 or l.b = $1 order by l.created_at desc`, [me]),
      q(`select scan_token from players where id = $1`, [me]),
    ]);
    return {
      me: { ...profile(mine[0]), rank: mine[0].rank, tok: tok[0].scan_token },
      links: links.map((r) => ({ other: profile(r), ov: r.ov, by: r.by_id, at: r.created_at })),
    };
  },

  async connect(req) {
    const me = await auth(req);
    const other = String(req.body?.id || ''), tok = String(req.body?.tok || '');
    if (other === me) throw httpError(400, 'That’s your own code. Scan someone else’s.');
    // One statement: find them by id and secret token, score the overlap the
    // same way for both people, and insert the pair unless it already exists.
    const [r] = await db()(`
      with o as (
        select a.id as me, b.id as other,
               greatest(0, least(a.end_year, b.end_year) - greatest(a.start_year, b.start_year) + 1) as ov
        from players a join players b on b.id = $2 and b.scan_token = $3
        where a.id = $1),
      ins as (
        insert into links (a, b, by_id, ov)
        select least(me, other), greatest(me, other), me, ov from o
        on conflict do nothing returning ov)
      select (select count(*) from o)::int as found, (select count(*) from ins)::int as inserted,
             (select ov from links where a = least($1, $2) and b = greatest($1, $2)) as stored_ov,
             (select ov from o) as ov`, [me, other, tok]);
    if (!r.found) throw httpError(404, 'That code didn’t work. Ask them to reopen the game and try again.');
    const [p] = await db()(`select * from players where id = $1`, [other]);
    return { other: profile(p), ov: r.inserted ? r.ov : (r.stored_ov ?? r.ov), already: !r.inserted };
  },

  async profile(req) {
    const me = await auth(req);
    const b = req.body || {};
    const name = clean(b.name);
    if (!name) throw httpError(400, 'Add your name.');
    await db()(`update players set name = $2, office = $3, role = $4 where id = $1`, [me, name, clean(b.office), clean(b.role)]);
    return { ok: true };
  },

  async board(req, res) {
    const q = db();
    const [rows, totals] = await Promise.all([
      q(`with s as (${STATS}) select * from s where met > 0 order by ovl desc, years desc, met desc, name limit 50`),
      q(`select (select count(*) from players)::int as players, (select count(*) from links)::int as links,
                (select min(start_year) from players) as earliest`),
    ]);
    res.setHeader('Cache-Control', 'public, s-maxage=3, stale-while-revalidate=10');
    return { rows: rows.map(profile), ...totals[0] };
  },
};

const WRITES = new Set(['join', 'connect', 'profile']);

export default async function handler(req, res) {
  const a = req.query?.a;
  const fn = Object.hasOwn(actions, a) ? actions[a] : null;
  try {
    if (!fn) throw httpError(404, 'Unknown action.');
    if (WRITES.has(a) !== (req.method === 'POST')) throw httpError(405, 'Wrong method.');
    await ensureSchema();
    const out = await fn(req, res);
    if (!res.getHeader('Cache-Control')) res.setHeader('Cache-Control', 'no-store');
    res.status(200).json(out);
  } catch (e) {
    if (!e.status) console.error(e);
    res.status(e.status || 500).json({ error: e.status ? e.message : 'Server error. Try again.' });
  }
}
