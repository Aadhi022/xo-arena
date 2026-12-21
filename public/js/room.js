/* =========================================================
   XO ARENA — PRIVATE ROOM LOBBY (js/room.js)
   ========================================================= */

const RoomLobby = (() => {
  let activeCode = null;
  let guestJoined = false;
  let hostProfile = null;
  let guestProfile = null;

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

  function renderLobby() {
    document.getElementById('display-room-code').textContent = activeCode;
    document.getElementById('room-host-name').textContent = hostProfile.name;
    document.getElementById('room-host-avatar').textContent = hostProfile.initials;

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
      document.getElementById('room-guest-avatar').textContent = guestProfile.initials;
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
    hostProfile = playerProfile;
    guestJoined = false;
    guestProfile = null;

    // Emit joinRoom to live Socket.IO server if connected
    SocketClient.joinRoom(activeCode);

    renderLobby();
    UI.navigateTo('room');

    if (autoCopyInvite) {
      UI.copyText(getInviteUrl(activeCode), `Room ${activeCode} created & invite link copied!`);
    } else {
      UI.toast(`Private room ${activeCode} created!`, 'success');
    }
  }

  function joinRoom(code, playerProfile) {
    const clean = code.trim().toUpperCase();
    if (clean.length < 3) {
      UI.toast('Please enter a valid room code.', 'error');
      return;
    }

    activeCode = clean;
    hostProfile = { name: 'RoomHost', initials: 'RH' };
    guestProfile = playerProfile;
    guestJoined = true;

    const sent = SocketClient.joinRoom(clean);
    if (sent) {
      UI.toast(`Joining room ${clean}...`, 'info');
      Game.startMatch({
        mode: 'room',
        roomId: clean,
        mySymbol: 'O',
        playerX: { name: 'Host', initials: 'HX', online: true },
        playerO: { name: playerProfile.name, initials: playerProfile.initials, online: true },
      });
    } else {
      renderLobby();
      UI.navigateTo('room');
      UI.toast(`Joined room ${clean} (Demo Mode)`, 'success');
    }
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
      activeCode = null;
      UI.navigateTo('modes');
    });

    document.getElementById('btn-simulate-guest').addEventListener('click', () => {
      SoundFX.matchFound();
      guestJoined = true;
      guestProfile = { name: 'Alex_Friend', initials: 'AF' };
      renderLobby();
      UI.toast('Alex_Friend joined your room!', 'success');
    });

    document.getElementById('btn-start-room-match').addEventListener('click', () => {
      if (!guestJoined) return;
      SoundFX.click();
      Game.startMatch({
        mode: 'room',
        roomId: activeCode,
        mySymbol: 'X',
        playerX: { name: hostProfile.name, initials: hostProfile.initials, online: true },
        playerO: { name: guestProfile.name, initials: guestProfile.initials, online: true },
      });
    });

    // If backend sends a live gameState with 2 players while in lobby, enter game
    SocketClient.on('gameState', (room) => {
      if (UI.getCurrentScreen() === 'room' && room && Object.keys(room.players || {}).length >= 2) {
        Game.startMatch({
          mode: 'room',
          roomId: activeCode,
          mySymbol: 'X',
          playerX: { name: hostProfile.name, initials: hostProfile.initials, online: true },
          playerO: { name: 'Opponent', initials: 'OP', online: true },
        });
      }
    });
  }

  return { init, createRoom, joinRoom };
})();
