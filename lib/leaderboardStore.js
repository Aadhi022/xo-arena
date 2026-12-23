/* =========================================================
   XO ARENA — PERSISTENT LEADERBOARD STORE
   Supports Supabase REST API (via env vars) with automatic
   local JSON file persistence fallback (zero extra deps).
   ========================================================= */

const fs = require('node:fs');
const path = require('node:path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const DATA_FILE = path.join(DATA_DIR, 'leaderboard.json');

const SUPABASE_URL = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const USE_SUPABASE = Boolean(SUPABASE_URL && SUPABASE_KEY);

// Default starter records only used if a brand-new local file has never been created
function readLocalStore() {
  try {
    if (!fs.existsSync(DATA_FILE)) return [];
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.error('[leaderboard] Failed to read local store:', err.message);
    return [];
  }
}

function writeLocalStore(rows) {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpFile = `${DATA_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(rows, null, 2), 'utf8');
    fs.renameSync(tmpFile, DATA_FILE);
  } catch (err) {
    console.error('[leaderboard] Failed to write local store:', err.message);
  }
}

function computeWinRate(row) {
  const total = (row.wins || 0) + (row.losses || 0) + (row.draws || 0);
  return total ? Math.round(((row.wins || 0) / total) * 100) : 0;
}

function rankRows(rows) {
  const sorted = [...rows].sort((a, b) => {
    if ((b.wins || 0) !== (a.wins || 0)) return (b.wins || 0) - (a.wins || 0);
    const wrDiff = computeWinRate(b) - computeWinRate(a);
    if (wrDiff !== 0) return wrDiff;
    return (b.draws || 0) - (a.draws || 0);
  });

  return sorted.map((row, index) => ({
    rank: index + 1,
    playerId: row.playerId,
    name: row.name,
    initials: row.initials,
    accent: row.accent || 'cyan',
    wins: row.wins || 0,
    losses: row.losses || 0,
    draws: row.draws || 0,
    winRate: computeWinRate(row),
    updatedAt: row.updatedAt || null,
  }));
}

async function supabaseFetch(endpoint, options = {}) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${endpoint}`, {
    ...options,
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Supabase HTTP ${res.status}: ${body}`);
  }
  if (res.status === 204) return null;
  return res.json();
}

function mapFromSupabase(r) {
  return {
    playerId: r.player_id,
    name: r.name,
    initials: r.initials,
    accent: r.accent || 'cyan',
    wins: r.wins || 0,
    losses: r.losses || 0,
    draws: r.draws || 0,
    updatedAt: r.updated_at,
  };
}

async function getLeaderboard(limit = 100) {
  if (USE_SUPABASE) {
    try {
      const rows = await supabaseFetch(
        `leaderboard?select=player_id,name,initials,accent,wins,losses,draws,updated_at&order=wins.desc,draws.desc&limit=${encodeURIComponent(limit)}`
      );
      return {
        source: 'supabase',
        players: rankRows(rows.map(mapFromSupabase)),
      };
    } catch (err) {
      console.error('[leaderboard] Supabase read failed, falling back to local:', err.message);
    }
  }

  return {
    source: 'local',
    players: rankRows(readLocalStore()).slice(0, limit),
  };
}

async function upsertPlayerLocal(rows, profile, outcome) {
  const id = profile.playerId;
  let existing = rows.find((r) => r.playerId === id);
  if (!existing) {
    existing = {
      playerId: id,
      name: profile.name,
      initials: profile.initials,
      accent: profile.accent || 'cyan',
      wins: 0,
      losses: 0,
      draws: 0,
      updatedAt: new Date().toISOString(),
    };
    rows.push(existing);
  }
  existing.name = profile.name;
  existing.initials = profile.initials;
  existing.accent = profile.accent || existing.accent || 'cyan';
  if (outcome === 'win') existing.wins += 1;
  else if (outcome === 'loss') existing.losses += 1;
  else if (outcome === 'draw') existing.draws += 1;
  existing.updatedAt = new Date().toISOString();
}

async function upsertPlayerSupabase(profile, outcome) {
  const encodedId = encodeURIComponent(profile.playerId);
  const existingRows = await supabaseFetch(
    `leaderboard?select=player_id,wins,losses,draws&player_id=eq.${encodedId}&limit=1`
  );
  const prev = existingRows && existingRows[0] ? existingRows[0] : { wins: 0, losses: 0, draws: 0 };
  const payload = {
    player_id: profile.playerId,
    name: profile.name,
    initials: profile.initials,
    accent: profile.accent || 'cyan',
    wins: prev.wins + (outcome === 'win' ? 1 : 0),
    losses: prev.losses + (outcome === 'loss' ? 1 : 0),
    draws: prev.draws + (outcome === 'draw' ? 1 : 0),
    updated_at: new Date().toISOString(),
  };

  await supabaseFetch('leaderboard?on_conflict=player_id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify(payload),
  });
}

async function recordMatchResult({ playerX, playerO, winner }) {
  if (!playerX?.playerId || !playerO?.playerId) return;

  const xOutcome = winner === 'DRAW' ? 'draw' : winner === 'X' ? 'win' : 'loss';
  const oOutcome = winner === 'DRAW' ? 'draw' : winner === 'O' ? 'win' : 'loss';

  if (USE_SUPABASE) {
    try {
      await Promise.all([
        upsertPlayerSupabase(playerX, xOutcome),
        upsertPlayerSupabase(playerO, oOutcome),
      ]);
      return;
    } catch (err) {
      console.error('[leaderboard] Supabase write failed, falling back to local:', err.message);
    }
  }

  const rows = readLocalStore();
  await upsertPlayerLocal(rows, playerX, xOutcome);
  await upsertPlayerLocal(rows, playerO, oOutcome);
  writeLocalStore(rows);
}

module.exports = {
  getLeaderboard,
  recordMatchResult,
  isSupabaseEnabled: () => USE_SUPABASE,
};
