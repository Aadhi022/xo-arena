/* =========================================================
   XO ARENA — LEADERBOARD MODULE (js/leaderboard.js)
   Mock demonstration data ready to swap with backend API
   ========================================================= */

const Leaderboard = (() => {
  const players = [
    { rank: 1, name: 'Nova_X', initials: 'NX', accent: 'avatar-teal', wins: 142, losses: 19, draws: 11 },
    { rank: 2, name: 'Cipher_O', initials: 'CO', accent: 'avatar-x', wins: 129, losses: 24, draws: 14 },
    { rank: 3, name: 'AetherGrid', initials: 'AG', accent: 'avatar-o', wins: 118, losses: 29, draws: 9 },
    { rank: 4, name: 'KairoVex', initials: 'KV', accent: 'avatar-x', wins: 104, losses: 31, draws: 12 },
    { rank: 5, name: 'Lumina99', initials: 'L9', accent: 'avatar-o', wins: 96, losses: 33, draws: 15 },
    { rank: 6, name: 'ZephyrPlay', initials: 'ZP', accent: 'avatar-teal', wins: 88, losses: 38, draws: 10 },
    { rank: 7, name: 'Vortex_99', initials: 'V9', accent: 'avatar-o', wins: 81, losses: 40, draws: 8 },
    { rank: 8, name: 'EchoPulse', initials: 'EP', accent: 'avatar-x', wins: 74, losses: 41, draws: 13 },
  ];

  function winRate(p) {
    const total = p.wins + p.losses + p.draws;
    return total ? Math.round((p.wins / total) * 100) : 0;
  }

  function renderPodium() {
    const podium = document.getElementById('lb-podium');
    if (!podium) return;
    // Order visually: #2, #1, #3 on desktop
    const top3 = [players[1], players[0], players[2]];
    podium.innerHTML = top3
      .map(
        (p) => `
      <div class="podium-card glass-card rank-${p.rank}">
        <span class="podium-rank">#${p.rank}</span>
        <span class="avatar-circle avatar-lg ${p.accent}">${p.initials}</span>
        <h3>${p.name}</h3>
        <div class="podium-stats">
          <span><strong>${p.wins}</strong> W</span>
          <span><strong>${winRate(p)}%</strong> WR</span>
        </div>
      </div>`
      )
      .join('');
  }

  function renderTable(filter = '') {
    const tbody = document.getElementById('lb-tbody');
    if (!tbody) return;
    const query = filter.trim().toLowerCase();
    const list = players.filter((p) => p.name.toLowerCase().includes(query));

    if (!list.length) {
      tbody.innerHTML = `<tr><td colspan="6" class="empty-state">No players match "${filter}".</td></tr>`;
      return;
    }

    tbody.innerHTML = list
      .map(
        (p) => `
      <tr>
        <td><strong>#${p.rank}</strong></td>
        <td>
          <div class="lb-player-cell">
            <span class="avatar-circle avatar-sm ${p.accent}">${p.initials}</span>
            <span>${p.name}</span>
          </div>
        </td>
        <td class="x-color"><strong>${p.wins}</strong></td>
        <td>${p.losses}</td>
        <td>${p.draws}</td>
        <td><span class="wr-pill">${winRate(p)}%</span></td>
      </tr>`
      )
      .join('');
  }

  function init() {
    renderPodium();
    renderTable();
    const search = document.getElementById('lb-search-input');
    if (search) {
      search.addEventListener('input', (e) => renderTable(e.target.value));
    }
  }

  return { init, renderTable };
})();
