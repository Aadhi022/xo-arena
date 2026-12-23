/* =========================================================
   XO ARENA — APPLICATION ENTRY POINT (js/app.js)
   ========================================================= */

(() => {
  const PROFILE_KEY = 'xo_arena_profile_v1';
  const ACTIVE_ROOM_KEY = 'xo_arena_active_room_v1';

  const profile = loadProfile();
  window.XOProfile = profile;

  function generatePlayerId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }
    return `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  }

  function makeInitials(name) {
    const clean = (name || 'P1').trim();
    const parts = clean.split(/[\s_-]+/).filter(Boolean);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return clean.slice(0, 2).toUpperCase();
  }

  function loadProfile() {
    try {
      const saved = JSON.parse(localStorage.getItem(PROFILE_KEY));
      if (saved && saved.name) {
        if (!saved.playerId) {
          saved.playerId = generatePlayerId();
          localStorage.setItem(PROFILE_KEY, JSON.stringify(saved));
        }
        return saved;
      }
    } catch {}
    const fresh = {
      playerId: generatePlayerId(),
      name: 'PlayerOne',
      initials: 'P1',
      accent: 'cyan',
    };
    try {
      localStorage.setItem(PROFILE_KEY, JSON.stringify(fresh));
    } catch {}
    return fresh;
  }

  function saveProfile(name, accent) {
    profile.name = name.trim() || 'PlayerOne';
    profile.initials = makeInitials(profile.name);
    profile.accent = accent || 'cyan';
    try {
      localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
    } catch {}
    syncProfileUI();
  }

  function syncProfileUI() {
    const navAvatar = document.getElementById('nav-avatar');
    const navName = document.getElementById('nav-username');
    navAvatar.textContent = profile.initials;
    navName.textContent = profile.name;

    const accentClass =
      profile.accent === 'purple'
        ? 'avatar-o'
        : profile.accent === 'teal'
        ? 'avatar-teal'
        : 'avatar-x';
    navAvatar.className = `avatar-circle avatar-sm ${accentClass}`;
  }

  async function refreshProfileStats() {
    const winsEl = document.getElementById('prof-wins');
    const lossesEl = document.getElementById('prof-losses');
    const drawsEl = document.getElementById('prof-draws');
    if (!winsEl || !lossesEl || !drawsEl) return;

    try {
      const res = await fetch(`/api/leaderboard?playerId=${encodeURIComponent(profile.playerId)}`);
      if (!res.ok) return;
      const data = await res.json();
      const me = data.me || { wins: 0, losses: 0, draws: 0 };
      winsEl.textContent = me.wins;
      lossesEl.textContent = me.losses;
      drawsEl.textContent = me.draws;
    } catch {
      winsEl.textContent = '0';
      lossesEl.textContent = '0';
      drawsEl.textContent = '0';
    }
  }

  // Animated Landing Page XO Board Loop
  function startHeroBoardAnimation() {
    const cells = document.querySelectorAll('#hero-preview-board .preview-cell');
    const winLine = document.querySelector('#hero-win-line line');
    if (!cells.length) return;

    const script = [
      { idx: 0, mark: 'X' },
      { idx: 4, mark: 'O' },
      { idx: 2, mark: 'X' },
      { idx: 1, mark: 'O' },
      { idx: 6, mark: 'X' },
      { idx: 3, mark: 'O' },
      { idx: 8, mark: 'X' },
      { idx: 5, mark: 'O' },
    ];

    let step = 0;
    function tick() {
      if (step === 0) {
        cells.forEach((c) => {
          c.innerHTML = '';
          c.classList.remove('x-color', 'o-color');
        });
        winLine.classList.remove('draw');
      }

      if (step < script.length) {
        const move = script[step];
        const cell = cells[move.idx];
        cell.innerHTML = `<span class="symbol-animate">${move.mark}</span>`;
        cell.classList.add(move.mark === 'X' ? 'x-color' : 'o-color');
        step++;
        setTimeout(tick, 680);
      } else {
        winLine.setAttribute('x1', 30);
        winLine.setAttribute('y1', 150);
        winLine.setAttribute('x2', 270);
        winLine.setAttribute('y2', 150);
        winLine.style.stroke = '#B99AFF';
        winLine.classList.add('draw');
        step = 0;
        setTimeout(tick, 2200);
      }
    }
    tick();
  }

  // Real Online Player Count synced from Socket.IO server
  function bindLiveOnlineCount() {
    const el = document.getElementById('live-player-count');
    if (!el) return;

    el.textContent = '1';
    SocketClient.on('onlineCount', (count) => {
      if (typeof count === 'number' && count >= 0) {
        el.textContent = count.toLocaleString();
      }
    });
  }

  function registerServiceWorker() {
    if ('serviceWorker' in navigator && window.location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
  }

  function bindEvents() {
    // Landing CTAs
    document.getElementById('cta-play-online').addEventListener('click', () => {
      SoundFX.click();
      UI.navigateTo('modes');
    });

    document.getElementById('cta-play-friends').addEventListener('click', () => {
      SoundFX.click();
      RoomLobby.createRoom(profile, false);
    });

    // Mode Selection Actions — Play with Computer
    let selectedDifficulty = 'medium';
    document.querySelectorAll('.difficulty-selector .diff-pill').forEach((pill) => {
      pill.addEventListener('click', () => {
        SoundFX.click();
        document.querySelectorAll('.difficulty-selector .diff-pill').forEach((p) => p.classList.remove('active'));
        pill.classList.add('active');
        selectedDifficulty = pill.dataset.diff;
      });
    });

    document.getElementById('btn-start-computer').addEventListener('click', () => {
      SoundFX.click();
      const botLabel =
        selectedDifficulty === 'hard'
          ? 'AI Bot (Max)'
          : selectedDifficulty === 'easy'
          ? 'AI Bot (Easy)'
          : 'AI Bot';
      Game.startMatch({
        mode: 'computer',
        mySymbol: 'X',
        aiDifficulty: selectedDifficulty,
        playerX: { name: profile.name, initials: profile.initials, accent: profile.accent, online: true },
        playerO: { name: botLabel, initials: 'AI', accent: 'purple', online: true },
      });
    });

    document.getElementById('btn-create-room').addEventListener('click', () => {
      SoundFX.click();
      RoomLobby.createRoom(profile, false);
    });

    document.getElementById('btn-quick-copy-link').addEventListener('click', () => {
      SoundFX.click();
      RoomLobby.createRoom(profile, true);
    });

    document.getElementById('btn-join-room').addEventListener('click', () => {
      const code = document.getElementById('input-join-code').value;
      RoomLobby.joinRoom(code, profile);
    });

    document.getElementById('input-join-code').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        RoomLobby.joinRoom(e.target.value, profile);
      }
    });

    document.getElementById('btn-start-local').addEventListener('click', () => {
      SoundFX.click();
      Game.startMatch({
        mode: 'local',
        mySymbol: 'X',
        playerX: { name: profile.name, initials: profile.initials, accent: profile.accent, online: true },
        playerO: { name: 'Player O', initials: 'PO', accent: 'purple', online: true },
      });
    });

    // Profile Modal
    const openProfileModal = () => {
      UI.closeMobileMenu();
      document.getElementById('input-username').value = profile.name;
      document.querySelectorAll('#avatar-picker .swatch').forEach((s) => {
        s.classList.toggle('active', s.dataset.accent === profile.accent);
      });
      refreshProfileStats();
      UI.openModal('modal-profile');
    };

    document.getElementById('btn-profile').addEventListener('click', openProfileModal);
    document.getElementById('btn-mobile-profile').addEventListener('click', openProfileModal);

    document.querySelectorAll('#avatar-picker .swatch').forEach((sw) => {
      sw.addEventListener('click', () => {
        document.querySelectorAll('#avatar-picker .swatch').forEach((s) => s.classList.remove('active'));
        sw.classList.add('active');
      });
    });

    document.getElementById('profile-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const name = document.getElementById('input-username').value;
      const activeSwatch = document.querySelector('#avatar-picker .swatch.active');
      saveProfile(name, activeSwatch ? activeSwatch.dataset.accent : 'cyan');
      UI.closeModal('modal-profile');
      UI.toast('Profile updated!', 'success');
    });

    // Auto-rejoin room after accidental refresh or brief socket reconnect
    SocketClient.on('connect', () => {
      const params = new URLSearchParams(window.location.search);
      const urlRoom = params.get('room');
      const savedRoom = sessionStorage.getItem(ACTIVE_ROOM_KEY);

      if (urlRoom) {
        RoomLobby.joinRoom(urlRoom, profile);
      } else if (savedRoom && (UI.getCurrentScreen() === 'game' || UI.getCurrentScreen() === 'room' || UI.getCurrentScreen() === 'landing')) {
        RoomLobby.attemptReconnect(savedRoom, profile);
      }
    });
  }

  // Bootstrap Application
  document.addEventListener('DOMContentLoaded', () => {
    UI.init();
    Game.init();
    RoomLobby.init();
    Leaderboard.init();
    syncProfileUI();
    bindEvents();
    bindLiveOnlineCount();
    startHeroBoardAnimation();
    registerServiceWorker();

    if (SocketClient.CONFIG.AUTO_CONNECT) {
      SocketClient.connect();
    }

    // Fallback for Demo Mode invite link when no server connects
    const params = new URLSearchParams(window.location.search);
    const roomCode = params.get('room');
    if (roomCode) {
      setTimeout(() => {
        if (!SocketClient.isConnected()) {
          RoomLobby.joinRoom(roomCode, profile);
        }
      }, 900);
    }
  });
})();
