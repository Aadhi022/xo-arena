/* =========================================================
   XO ARENA — APPLICATION ENTRY POINT (js/app.js)
   ========================================================= */

(() => {
  const PROFILE_KEY = 'xo_arena_profile_v1';

  const profile = loadProfile();

  function makeInitials(name) {
    const clean = (name || 'P1').trim();
    const parts = clean.split(/[\s_-]+/).filter(Boolean);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return clean.slice(0, 2).toUpperCase();
  }

  function loadProfile() {
    try {
      const saved = JSON.parse(localStorage.getItem(PROFILE_KEY));
      if (saved && saved.name) return saved;
    } catch {}
    return { name: 'PlayerOne', initials: 'P1', accent: 'cyan' };
  }

  function saveProfile(name, accent) {
    profile.name = name.trim() || 'PlayerOne';
    profile.initials = makeInitials(profile.name);
    profile.accent = accent || 'cyan';
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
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
      { idx: 5, mark: 'O' }, // O wins middle row [3,4,5]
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
        // Draw middle-row win line for O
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

  // Subtle Live Player Count Fluctuation
  function startLiveCounter() {
    const el = document.getElementById('live-player-count');
    if (!el) return;
    let count = 1284;
    setInterval(() => {
      count += Math.floor(Math.random() * 7) - 3;
      if (count < 1100) count = 1150;
      el.textContent = count.toLocaleString();
    }, 4500);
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
        playerX: { name: profile.name, initials: profile.initials, online: true },
        playerO: { name: botLabel, initials: 'AI', online: true },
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
        playerX: { name: profile.name, initials: profile.initials, online: true },
        playerO: { name: 'Player O', initials: 'PO', online: true },
      });
    });

    // Profile Modal
    const openProfileModal = () => {
      UI.closeMobileMenu();
      document.getElementById('input-username').value = profile.name;
      document.querySelectorAll('#avatar-picker .swatch').forEach((s) => {
        s.classList.toggle('active', s.dataset.accent === profile.accent);
      });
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
  }

  function handleUrlInvite() {
    const params = new URLSearchParams(window.location.search);
    const roomCode = params.get('room');
    if (roomCode) {
      setTimeout(() => RoomLobby.joinRoom(roomCode, profile), 350);
    }
  }

  // Bootstrap Application
  document.addEventListener('DOMContentLoaded', () => {
    UI.init();
    Game.init();
    RoomLobby.init();
    Leaderboard.init();
    syncProfileUI();
    bindEvents();
    startHeroBoardAnimation();
    startLiveCounter();

    if (SocketClient.CONFIG.AUTO_CONNECT) {
      SocketClient.connect();
    }

    handleUrlInvite();
  });
})();
