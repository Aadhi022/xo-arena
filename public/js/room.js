/* =========================================================
   XO ARENA — PRIVATE ROOM LOBBY (js/room.js)
   ========================================================= */

const RoomLobby = (() => {
  const ACTIVE_ROOM_KEY = 'xo_arena_active_room_v1';

  let activeCode = null;
  let mySymbol = 'X';
  let guestJoined = false;
  let hostProfile = null;
  let guestProfile = null;
  let pendingJoin = false;
  let lastLocalProfile = null;

  function generateCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    return code;
  }

  function getInviteUrl(code) {
    const url = new URL(window.location.href);
    url.searchParams.set('room', code);
    url.hash = '';
    return url.toString();
  }

  function clearActiveRoom() {
    try {
      sessionStorage.removeItem(ACTIVE_ROOM_KEY);
    } catch {}
  }

  function saveActiveRoom(code) {
    try {
      sessionStorage.setItem(ACTIVE_ROOM_KEY, code);
    } catch {}
  }

  function accentClass(accent, fallback) {
    if (accent === 'purple') return 'avatar-o';
    if (accent === 'teal') return 'avatar-teal';
    if (accent === 'cyan') return 'avatar-x';
    return fallback;
  }

  function renderLobby() {
    if (!activeCode || !hostProfile) return;
    document.getElementById('display-room-code').textContent = activeCode;
    document.getElementById('room-host-name').textContent = hostProfile.name;
    const hostAvatar = document.getElementById('room-host-avatar');
    hostAvatar.textContent = hostProfile.initials;
    hostAvatar.className = `avatar-circle avatar-md ${accentClass(hostProfile.accent, 'avatar-x')}`;

    const badge = document.getElementById('room-status-badge');
    const waitingEl = document.getElementById('room-guest-waiting');
    const joinedEl = document.getElementById('room-guest-joined');
    const startBtn = document.getElementById('btn-start-room-match');
    const simBtn = document.getElementById('btn-simulate-guest');

    if (guestJoined && guestProfile) {
      badge.textContent = 'Room Ready';
      badge.className = 'status-badge ready';
      waitingEl.classList.add('hidden');
      joinedEl.classList.remove('hidden');
      document.getElementById('room-guest-name').textContent = guestProfile.name;
      const guestAvatar = document.getElementById('room-guest-avatar');
      guestAvatar.textContent = guestProfile.initials;
      guestAvatar.className = `avatar-circle avatar-md ${accentClass(guestProfile.accent, 'avatar-o')}`;
      startBtn.disabled = false;
      simBtn.classList.add('hidden');
    } else {
      badge.textContent = 'Waiting for Player';
      badge.className = 'status-badge waiting';
      waitingEl.classList.remove('hidden');
      joinedEl.classList.add('hidden');
      startBtn.disabled = true;
      simBtn.classList.toggle('hidden', SocketClient.isConnected());
    }
  }

  function createRoom(playerProfile, autoCopyInvite = false) {
    activeCode = generateCode();
    mySymbol = 'X';
    hostProfile = playerProfile;
    lastLocalProfile = playerProfile;
    guestJoined = false;
    guestProfile = null;
    pendingJoin = false;

    const sent = SocketClient.joinRoom(activeCode, playerProfile);
    if (sent) saveActiveRoom(activeCode);

    renderLobby();
    UI.navigateTo('room');

    if (autoCopyInvite) {
      UI.copyText(getInviteUrl(activeCode), `Room ${activeCode} created & invite link copied!`);
    } else {
      UI.toast(`Private room ${activeCode} created!`, 'success');
    }
  }

  function joinRoom(code, playerProfile) {
    const clean = (code || '').trim().toUpperCase();
    if (clean.length < 3) {
      UI.toast('Please enter a valid room code.', 'error');
      return;
    }

    activeCode = clean;
    lastLocalProfile = playerProfile;
    hostProfile = { name: 'Waiting...', initials: '?', accent: 'cyan' };
    guestProfile = playerProfile;
    guestJoined = false;
    pendingJoin = true;

    const sent = SocketClient.joinRoom(clean, playerProfile);
    if (sent) {
      UI.toast(`Joining room ${clean}...`, 'info');
    } else {
      pendingJoin = false;
      guestJoined = true;
      hostProfile = { name: 'RoomHost', initials: 'RH', accent: 'cyan' };
      renderLobby();
      UI.navigateTo('room');
      UI.toast(`Joined room ${clean} (Demo Mode)`, 'success');
    }
  }

  function attemptReconnect(code, playerProfile) {
    if (!code) return;
    activeCode = code.trim().toUpperCase();
    lastLocalProfile = playerProfile;
    pendingJoin = true;
    SocketClient.joinRoom(activeCode, playerProfile);
  }

  function init() {
    document.getElementById('btn-copy-code').addEventListener('click', () => {
      if (activeCode) UI.copyText(activeCode, `Room code ${activeCode} copied!`);
    });

    document.getElementById('btn-copy-invite').addEventListener('click', () => {
      if (activeCode) UI.copyText(getInviteUrl(activeCode), 'Invitation link copied!');
    });

    document.getElementById('btn-leave-room').addEventListener('click', () => {
      SoundFX.click();
      if (activeCode) SocketClient.leaveRoom(activeCode);
      clearActiveRoom();
      activeCode = null;
      pendingJoin = false;
      UI.navigateTo('modes');
    });

    document.getElementById('btn-simulate-guest').addEventListener('click', () => {
      SoundFX.matchFound();
      guestJoined = true;
      guestProfile = { name: 'Alex_Friend', initials: 'AF', accent: 'purple' };
      renderLobby();
      UI.toast('Alex_Friend joined your room!', 'success');
    });

    document.getElementById('btn-start-room-match').addEventListener('click', () => {
      if (!guestJoined) return;
      SoundFX.click();
      Game.startMatch({
        mode: 'room',
        roomId: activeCode,
        mySymbol,
        playerX: { ...hostProfile, online: true },
        playerO: { ...guestProfile, online: true },
      });
    });

    SocketClient.on('playerAssigned', ({ symbol, roomId, reconnected }) => {
      mySymbol = symbol;
      activeCode = roomId;
      pendingJoin = false;
      saveActiveRoom(roomId);
      if (reconnected) {
        UI.toast(`Reconnected to room ${roomId}!`, 'success');
      }
    });

    SocketClient.on('errorMsg', (msg) => {
      if (pendingJoin) {
        pendingJoin = false;
        clearActiveRoom();
      }
      if (msg && msg.toLowerCase().includes('full')) {
        UI.navigateTo('modes');
      }
    });

    // When backend sends a live gameState, sync lobby or transition directly to game
    SocketClient.on('gameState', (room) => {
      if (!room || !room.playerProfiles) return;
      const pX = room.playerProfiles.X;
      const pO = room.playerProfiles.O;

      if (pX) hostProfile = pX;
      if (pO) {
        guestProfile = pO;
        guestJoined = true;
      }

      const screen = UI.getCurrentScreen();
      if (pX && pO && (screen === 'room' || screen === 'landing' || screen === 'modes' || pendingJoin)) {
        activeCode = room.roomId || activeCode;
        pendingJoin = false;
        // Avoid re-initializing if already playing this exact room
        if (screen !== 'game') {
          Game.startMatch({
            mode: 'room',
            roomId: activeCode,
            mySymbol,
            playerX: { ...pX, online: pX.connected !== false },
            playerO: { ...pO, online: pO.connected !== false },
            serverState: room,
          });
        }
      } else if (screen === 'room') {
        renderLobby();
      }
    });
  }

  return { init, createRoom, joinRoom, attemptReconnect, clearActiveRoom };
})();
