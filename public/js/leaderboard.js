/* =========================================================
   XO ARENA — LEADERBOARD MODULE (js/leaderboard.js)
   Fetches persistent rankings from /api/leaderboard
   (Supabase when configured, local JSON store fallback)
   ========================================================= */

const Leaderboard = (() => {
  let players = [];
  let source = 'local';
  let loadedOnce = false;

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function accentClass(accent) {
    if (accent === 'purple') return 'avatar-o';
    if (accent === 'teal') return 'avatar-teal';
    return 'avatar-x';
  }

  function renderPodium() {
    const podium = document.getElementById('lb-podium');
    if (!podium) return;

    if (!players.length) {
      podium.innerHTML = '';
      return;
    }

    // Visual order on desktop: #2, #1, #3 when 3+ exist
    const top = players.slice(0, 3);
    const ordered = top.length >= 3 ? [top[1], top[0], top[2]] : top;

    podium.innerHTML = ordered
      .map(
        (p) => `
      <div class="podium-card glass-card rank-${p.rank}">
        <span class="podium-rank">#${p.rank}</span>
        <span class="avatar-circle avatar-lg ${accentClass(p.accent)}">${escapeHtml(p.initials)}</span>
        <h3>${escapeHtml(p.name)}</h3>
        <div class="podium-stats">
          <span><strong>${p.wins}</strong> W</span>
          <span><strong>${p.winRate}%</strong> WR</span>
        </div>
      </div>`
      )
      .join('');
  }

  function renderTable(filter = '') {
    const tbody = document.getElementById('lb-tbody');
    if (!tbody) return;

    if (!loadedOnce) {
      tbody.innerHTML = `<tr><td colspan="6" class="empty-state">Loading rankings...</td></tr>`;
      return;
    }

    const query = filter.trim().toLowerCase();
    const list = players.filter((p) => (p.name || '').toLowerCase().includes(query));

    if (!players.length) {
      tbody.innerHTML = `<tr><td colspan="6" class="empty-state">No ranked matches recorded yet. Finish an online Best-of-5 match to claim #1!</td></tr>`;
      return;
    }

    if (!list.length) {
      tbody.innerHTML = `<tr><td colspan="6" class="empty-state">No players match "${escapeHtml(filter)}".</td></tr>`;
      return;
    }

    tbody.innerHTML = list
      .map(
        (p) => `
      <tr>
        <td><strong>#${p.rank}</strong></td>
        <td>
          <div class="lb-player-cell">
            <span class="avatar-circle avatar-sm ${accentClass(p.accent)}">${escapeHtml(p.initials)}</span>
            <span>${escapeHtml(p.name)}</span>
          </div>
        </td>
        <td class="x-color"><strong>${p.wins}</strong></td>
        <td>${p.losses}</td>
        <td>${p.draws}</td>
        <td><span class="wr-pill">${p.winRate}%</span></td>
      </tr>`
      )
      .join('');
  }

  function renderUserRank(me) {
    const rankEl = document.getElementById('lb-user-rank');
    const wrEl = document.getElementById('lb-user-wr');
    if (!rankEl || !wrEl) return;

    if (me) {
      rankEl.textContent = `#${me.rank}`;
      wrEl.textContent = `${me.winRate}%`;
    } else {
      rankEl.textContent = 'Unranked';
      wrEl.textContent = '0%';
    }
  }

  async function refresh() {
    const playerId = window.XOProfile?.playerId || '';
    const searchVal = document.getElementById('lb-search-input')?.value || '';
    try {
      const qs = playerId ? `?playerId=${encodeURIComponent(playerId)}` : '';
      const res = await fetch(`/api/leaderboard${qs}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      players = Array.isArray(data.players) ? data.players : [];
      source = data.source || 'local';
      loadedOnce = true;
      renderPodium();
      renderTable(searchVal);
      renderUserRank(data.me || null);
    } catch {
      loadedOnce = true;
      renderPodium();
      const tbody = document.getElementById('lb-tbody');
      if (tbody && !players.length) {
        tbody.innerHTML = `<tr><td colspan="6" class="empty-state">Connect to the server to view live global rankings.</td></tr>`;
      }
      renderUserRank(null);
    }
  }

  function init() {
    renderTable();
    refresh();

    const search = document.getElementById('lb-search-input');
    if (search) {
      search.addEventListener('input', (e) => renderTable(e.target.value));
    }

    document.querySelectorAll('[data-nav="leaderboard"]').forEach((btn) => {
      btn.addEventListener('click', () => refresh());
    });
  }

  const api = { init, refresh, renderTable, getSource: () => source };
  window.Leaderboard = api;
  return api;
})();
