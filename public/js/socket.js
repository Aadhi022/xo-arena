/* =========================================================
   XO ARENA — SOCKET.IO CLIENT INTEGRATION (js/socket.js)
   Single configuration point & live event contract.
   ========================================================= */

const SocketClient = (() => {
  const CONFIG = {
    SERVER_URL: window.location.origin.startsWith('http')
      ? window.location.origin
      : 'http://localhost:3000',
    AUTO_CONNECT: true,

    EVENTS: {
      // Core authoritative room & game events
      JOIN_ROOM: 'joinRoom',
      LEAVE_ROOM: 'leaveRoom',
      MAKE_MOVE: 'makeMove',
      REQUEST_REMATCH: 'requestRematch',
      RESET_GAME: 'resetGame',
      PLAYER_ASSIGNED: 'playerAssigned',
      GAME_STATE: 'gameState',
      PLAYER_LEFT: 'playerLeft',
      ERROR_MSG: 'errorMsg',

      // Live social, timer & reconnection events
      ONLINE_COUNT: 'onlineCount',
      OPPONENT_RECONNECTING: 'opponentReconnecting',
      OPPONENT_RECONNECTED: 'opponentReconnected',
      TURN_TIMEOUT: 'turnTimeout',
      SEND_REACTION: 'sendReaction',
      SEND_CHAT: 'sendChat',

      // Future matchmaking placeholders
      REQUEST_MATCHMAKING: '/* PLACEHOLDER: requestMatchmaking */',
      CANCEL_MATCHMAKING: '/* PLACEHOLDER: cancelMatchmaking */',
      OPPONENT_FOUND: '/* PLACEHOLDER: opponentFound */',
    },
  };

  let socket = null;
  let isConnected = false;
  const listeners = new Map();

  function emitLocal(event, payload) {
    const callbacks = listeners.get(event) || [];
    callbacks.forEach((cb) => cb(payload));
  }

  function updateConnectionUI(connected, labelText) {
    const pill = document.getElementById('connection-pill');
    const label = document.getElementById('connection-label');
    if (!pill || !label) return;
    pill.classList.toggle('connected', connected);
    label.textContent = labelText || (connected ? 'Server Live' : 'Demo Mode');
  }

  function isPlaceholder(eventName) {
    return typeof eventName === 'string' && eventName.includes('PLACEHOLDER');
  }

  function connect(customUrl) {
    const targetUrl = customUrl || CONFIG.SERVER_URL;

    if (typeof window.io !== 'function') {
      updateConnectionUI(false, 'Demo Mode');
      return false;
    }

    try {
      socket = window.io(targetUrl, {
        transports: ['websocket', 'polling'],
        reconnectionAttempts: 10,
        reconnectionDelay: 800,
        reconnectionDelayMax: 3000,
        timeout: 4000,
      });

      socket.on('connect', () => {
        isConnected = true;
        updateConnectionUI(true, 'Server Live');
        emitLocal('connect', { id: socket.id });
      });

      socket.on('disconnect', (reason) => {
        isConnected = false;
        updateConnectionUI(false, 'Reconnecting...');
        emitLocal('disconnect', { reason });
      });

      socket.on('connect_error', (err) => {
        isConnected = false;
        updateConnectionUI(false, 'Demo Mode');
        emitLocal('connect_error', err);
      });

      const { EVENTS } = CONFIG;
      socket.on(EVENTS.PLAYER_ASSIGNED, (data) => emitLocal('playerAssigned', data));
      socket.on(EVENTS.GAME_STATE, (data) => emitLocal('gameState', data));
      socket.on(EVENTS.PLAYER_LEFT, (data) => emitLocal('playerLeft', data));
      socket.on(EVENTS.ERROR_MSG, (msg) => emitLocal('errorMsg', msg));
      socket.on(EVENTS.ONLINE_COUNT, (count) => emitLocal('onlineCount', count));
      socket.on(EVENTS.OPPONENT_RECONNECTING, (data) => emitLocal('opponentReconnecting', data));
      socket.on(EVENTS.OPPONENT_RECONNECTED, (data) => emitLocal('opponentReconnected', data));
      socket.on(EVENTS.TURN_TIMEOUT, (data) => emitLocal('turnTimeout', data));
      socket.on(EVENTS.SEND_REACTION, (data) => emitLocal('reaction', data));
      socket.on(EVENTS.SEND_CHAT, (data) => emitLocal('chat', data));

      // Bind optional placeholder listeners only if replaced with real names
      [['opponentFound', EVENTS.OPPONENT_FOUND]].forEach(([localName, backendEvent]) => {
        if (!isPlaceholder(backendEvent)) {
          socket.on(backendEvent, (data) => emitLocal(localName, data));
        }
      });

      return true;
    } catch {
      updateConnectionUI(false, 'Demo Mode');
      return false;
    }
  }

  function safeEmit(eventName, payload) {
    if (!socket || !isConnected || isPlaceholder(eventName)) {
      return false;
    }
    socket.emit(eventName, payload);
    return true;
  }

  return {
    CONFIG,
    connect,
    isConnected: () => isConnected,

    on(event, callback) {
      if (!listeners.has(event)) listeners.set(event, []);
      listeners.get(event).push(callback);
    },

    off(event, callback) {
      if (!listeners.has(event)) return;
      listeners.set(
        event,
        listeners.get(event).filter((cb) => cb !== callback)
      );
    },

    joinRoom(roomId, profile) {
      return safeEmit(CONFIG.EVENTS.JOIN_ROOM, { roomId, profile });
    },

    leaveRoom(roomId) {
      return safeEmit(CONFIG.EVENTS.LEAVE_ROOM, { roomId });
    },

    makeMove(roomId, index) {
      return safeEmit(CONFIG.EVENTS.MAKE_MOVE, { roomId, index });
    },

    requestRematch(roomId) {
      return safeEmit(CONFIG.EVENTS.REQUEST_REMATCH, { roomId });
    },

    resetGame(roomId, nextTurn = 'X') {
      return safeEmit(CONFIG.EVENTS.RESET_GAME, { roomId, nextTurn });
    },

    requestMatchmaking(playerProfile) {
      return safeEmit(CONFIG.EVENTS.REQUEST_MATCHMAKING, playerProfile);
    },

    cancelMatchmaking() {
      return safeEmit(CONFIG.EVENTS.CANCEL_MATCHMAKING);
    },

    sendReaction(roomId, reaction) {
      return safeEmit(CONFIG.EVENTS.SEND_REACTION, { roomId, reaction });
    },

    sendChat(roomId, text) {
      return safeEmit(CONFIG.EVENTS.SEND_CHAT, { roomId, text });
    },
  };
})();
