/* =========================================================
   XO ARENA — SOCKET.IO CLIENT INTEGRATION (js/socket.js)
   Configurable client layer separated from UI logic.
   Does NOT modify or invent backend server code.
   ========================================================= */

const SocketClient = (() => {
  /**
   * SINGLE CONFIGURATION POINT
   * Update SERVER_URL to your deployed Socket.IO backend (e.g., Render URL)
   * or leave as window.location.origin when served from the same Node server.
   */
  const CONFIG = {
    SERVER_URL: window.location.origin.startsWith('http')
      ? window.location.origin
      : 'http://localhost:3000',
    AUTO_CONNECT: true,

    /**
     * EVENT CONTRACT MAPPING
     * Existing backend events (verified):
     *   - joinRoom, makeMove, resetGame
     *   - playerAssigned, gameState, playerLeft, errorMsg
     *
     * Documented placeholders below: update these names to match your backend
     * once those backend handlers are implemented.
     */
    EVENTS: {
      // Verified existing backend events
      JOIN_ROOM: 'joinRoom',
      MAKE_MOVE: 'makeMove',
      RESET_GAME: 'resetGame',
      PLAYER_ASSIGNED: 'playerAssigned',
      GAME_STATE: 'gameState',
      PLAYER_LEFT: 'playerLeft',
      ERROR_MSG: 'errorMsg',

      // Documented placeholders (enable/align when backend supports them)
      REQUEST_MATCHMAKING: '/* PLACEHOLDER: requestMatchmaking */',
      CANCEL_MATCHMAKING: '/* PLACEHOLDER: cancelMatchmaking */',
      OPPONENT_FOUND: '/* PLACEHOLDER: opponentFound */',
      CREATE_ROOM: '/* PLACEHOLDER: createRoom */',
      ROOM_UPDATE: '/* PLACEHOLDER: roomUpdate */',
      TURN_CHANGE: '/* PLACEHOLDER: turnChange */',
      MATCH_COMPLETE: '/* PLACEHOLDER: matchComplete */',
      OPPONENT_RECONNECTING: '/* PLACEHOLDER: opponentReconnecting */',
      OPPONENT_RECONNECTED: '/* PLACEHOLDER: opponentReconnected */',
      SEND_REACTION: '/* PLACEHOLDER: sendReaction */',
      SEND_CHAT: '/* PLACEHOLDER: sendChat */',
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
        reconnectionAttempts: 3,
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

      // Bind verified backend listeners
      const { EVENTS } = CONFIG;
      socket.on(EVENTS.PLAYER_ASSIGNED, (data) => emitLocal('playerAssigned', data));
      socket.on(EVENTS.GAME_STATE, (data) => emitLocal('gameState', data));
      socket.on(EVENTS.PLAYER_LEFT, (data) => emitLocal('playerLeft', data));
      socket.on(EVENTS.ERROR_MSG, (msg) => emitLocal('errorMsg', msg));

      // Bind optional placeholder listeners only if replaced with real names
      [
        ['opponentFound', EVENTS.OPPONENT_FOUND],
        ['roomUpdate', EVENTS.ROOM_UPDATE],
        ['opponentReconnecting', EVENTS.OPPONENT_RECONNECTING],
        ['opponentReconnected', EVENTS.OPPONENT_RECONNECTED],
        ['reaction', EVENTS.SEND_REACTION],
        ['chat', EVENTS.SEND_CHAT],
      ].forEach(([localName, backendEvent]) => {
        if (!isPlaceholder(backendEvent)) {
          socket.on(backendEvent, (data) => emitLocal(localName, data));
        }
      });

      return true;
    } catch (e) {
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

    // Reusable multiplayer action helpers
    joinRoom(roomId) {
      return safeEmit(CONFIG.EVENTS.JOIN_ROOM, roomId);
    },

    makeMove(roomId, index) {
      return safeEmit(CONFIG.EVENTS.MAKE_MOVE, { roomId, index });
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
