/* =========================================================
   XO ARENA — GAME ENGINE & BOARD UI (js/game.js)
   Supports Local 2P, Online Socket.IO, and Demo Mode
   ========================================================= */

const Game = (() => {
  const WIN_PATTERNS = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8], // Rows
    [0, 3, 6], [1, 4, 7], [2, 5, 8], // Columns
    [0, 4, 8], [2, 4, 6],            // Diagonals
  ];

  // SVG 300x300 center coordinates for each of the 9 cells
  const CELL_COORDS = [
    [50, 50],  [150, 50],  [250, 50],
    [50, 150], [150, 150], [250, 150],
    [50, 250], [150, 250], [250, 250],
  ];

  const state = {
    mode: 'local', // 'local' | 'computer' | 'room'
    aiDifficulty: 'medium',
    roomId: null,
    mySymbol: 'X', // In local mode, user plays both sides
    board: Array(9).fill(''),
    turn: 'X',
    roundOver: false,
    seriesOver: false,
    round: 1,
    scores: { X: 0, O: 0, draws: 0 },
    players: {
      X: { name: 'Player X', initials: 'PX', online: true },
      O: { name: 'Player O', initials: 'PO', online: true },
    },
    history: [],
    startTime: null,
    clockInterval: null,
    isReconnecting: false,
    demoOpponentTimer: null,
  };

  function getSymbolSVG(symbol) {
    if (symbol === 'X') {
      return `<svg class="xo-symbol symbol-animate" viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <line x1="14" y1="14" x2="50" y2="50" stroke="#62CFFF" stroke-width="7.5" stroke-linecap="round"/>
        <line x1="50" y1="14" x2="14" y2="50" stroke="#62CFFF" stroke-width="7.5" stroke-linecap="round"/>
      </svg>`;
    }
    return `<svg class="xo-symbol symbol-animate" viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <circle cx="32" cy="32" r="20" stroke="#B99AFF" stroke-width="7.5"/>
    </svg>`;
  }

  function formatDuration(ms) {
    const totalSec = Math.max(0, Math.floor(ms / 1000));
    const m = String(Math.floor(totalSec / 60)).padStart(2, '0');
    const s = String(totalSec % 60).padStart(2, '0');
    return `${m}:${s}`;
  }

  function startClock() {
    stopClock();
    state.startTime = Date.now();
    const clockEl = document.getElementById('match-clock');
    clockEl.textContent = '00:00';
    state.clockInterval = setInterval(() => {
      clockEl.textContent = formatDuration(Date.now() - state.startTime);
    }, 1000);
  }

  function stopClock() {
    if (state.clockInterval) {
      clearInterval(state.clockInterval);
      state.clockInterval = null;
    }
  }

  function checkWinner(board) {
    for (const pattern of WIN_PATTERNS) {
      const [a, b, c] = pattern;
      if (board[a] && board[a] === board[b] && board[a] === board[c]) {
        return { winner: board[a], pattern };
      }
    }
    if (!board.includes('')) {
      return { winner: 'DRAW', pattern: null };
    }
    return null;
  }

  function drawWinLine(pattern, winner) {
    const svg = document.getElementById('game-win-line');
    const line = svg.querySelector('line');
    if (!pattern) {
      line.classList.remove('draw');
      line.setAttribute('x1', 0);
      line.setAttribute('y1', 0);
      line.setAttribute('x2', 0);
      line.setAttribute('y2', 0);
      return;
    }
    const [startX, startY] = CELL_COORDS[pattern[0]];
    const [endX, endY] = CELL_COORDS[pattern[2]];
    line.setAttribute('x1', startX);
    line.setAttribute('y1', startY);
    line.setAttribute('x2', endX);
    line.setAttribute('y2', endY);
    line.style.stroke = winner === 'X' ? '#62CFFF' : '#B99AFF';
    line.classList.remove('draw');
    void line.getBoundingClientRect(); // restart animation
    line.classList.add('draw');

    pattern.forEach((idx) => {
      const cell = document.querySelector(`.xo-cell[data-index="${idx}"]`);
      if (cell) cell.classList.add('win-cell');
    });
  }

  function renderBoard() {
    const cells = document.querySelectorAll('#game-board .xo-cell');
    cells.forEach((cell, idx) => {
      const val = state.board[idx];
      const existing = cell.dataset.val || '';
      if (val !== existing) {
        cell.dataset.val = val;
        cell.innerHTML = val ? getSymbolSVG(val) : '';
      }
      cell.classList.toggle('taken', Boolean(val));
      if (!val) cell.classList.remove('win-cell');
      cell.disabled = Boolean(val) || state.roundOver || state.isReconnecting;
    });
  }

  function setStatus(text, styleClass = '', showSpinner = false) {
    const banner = document.getElementById('game-status-banner');
    const textEl = document.getElementById('game-status-text');
    const spinner = document.getElementById('status-spinner');
    banner.className = `status-banner glass-pill ${styleClass}`.trim();
    textEl.textContent = text;
    spinner.classList.toggle('hidden', !showSpinner);
  }

  function updateHUD() {
    document.getElementById('game-x-name').textContent = state.players.X.name;
    document.getElementById('game-x-avatar').textContent = state.players.X.initials;
    document.getElementById('game-o-name').textContent = state.players.O.name;
    document.getElementById('game-o-avatar').textContent = state.players.O.initials;

    document.getElementById('score-x').textContent = state.scores.X;
    document.getElementById('score-o').textContent = state.scores.O;
    document.getElementById('score-draws').textContent = state.scores.draws;
    document.getElementById('round-counter').textContent = `Round ${Math.min(state.round, 5)}/5`;

    const cardX = document.getElementById('card-player-x');
    const cardO = document.getElementById('card-player-o');
    cardX.classList.toggle('active-turn-x', !state.roundOver && state.turn === 'X');
    cardO.classList.toggle('active-turn-o', !state.roundOver && state.turn === 'O');

    if (!state.isReconnecting && !state.roundOver) {
      if (state.turn === 'X') {
        setStatus("PLAYER X'S TURN", 'turn-x', false);
      } else {
        setStatus("PLAYER O'S TURN", 'turn-o', false);
      }
    }
  }

  function renderHistory() {
    const list = document.getElementById('match-history-list');
    if (!state.history.length) {
      list.innerHTML = `<li class="empty-state">No rounds completed yet. Make your opening move!</li>`;
      return;
    }
    list.innerHTML = state.history
      .map(
        (item) => `
      <li class="history-item">
        <span>Round ${item.round}</span>
        <strong class="${item.winner === 'X' ? 'x-color' : item.winner === 'O' ? 'o-color' : ''}">
          ${item.winner === 'DRAW' ? 'Draw' : `${item.winnerName} (${item.winner})`}
        </strong>
      </li>`
      )
      .join('');
  }

  function appendChat(text, type = 'system') {
    const box = document.getElementById('chat-messages');
    if (!box) return;
    const div = document.createElement('div');
    div.className = `chat-msg ${type}`;
    div.textContent = text;
    box.appendChild(div);
    box.scrollTop = box.scrollHeight;
  }

  function showReaction(symbol, emoji) {
    const anchor = document.getElementById(symbol === 'X' ? 'reaction-x' : 'reaction-o');
    if (!anchor) return;
    const bubble = document.createElement('span');
    bubble.className = 'reaction-bubble';
    bubble.textContent = emoji;
    anchor.appendChild(bubble);
    setTimeout(() => bubble.remove(), 1550);
  }

  function triggerConfetti() {
    const canvas = document.getElementById('confetti-canvas');
    if (!canvas) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const ctx = canvas.getContext('2d');
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    const colors = ['#62CFFF', '#B99AFF', '#62E6D5', '#9B8CFF', '#FFFFFF'];
    const particles = Array.from({ length: 75 }, () => ({
      x: canvas.width / 2 + (Math.random() - 0.5) * 260,
      y: canvas.height * 0.32,
      vx: (Math.random() - 0.5) * 9,
      vy: Math.random() * -8 - 3,
      size: Math.random() * 6 + 4,
      color: colors[Math.floor(Math.random() * colors.length)],
      alpha: 1,
      rot: Math.random() * 360,
    }));

    let frame = 0;
    function step() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      particles.forEach((p) => {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.22;
        p.alpha -= 0.008;
        p.rot += 4;
        if (p.alpha > 0) {
          ctx.save();
          ctx.globalAlpha = p.alpha;
          ctx.translate(p.x, p.y);
          ctx.rotate((p.rot * Math.PI) / 180);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
          ctx.restore();
        }
      });
      frame++;
      if (frame < 140) requestAnimationFrame(step);
      else ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    requestAnimationFrame(step);
  }

  function openResultsScreen(seriesWinner) {
    stopClock();
    state.seriesOver = true;
    const duration = formatDuration(Date.now() - state.startTime);

    const isDraw = seriesWinner === 'DRAW';
    const winnerObj = !isDraw ? state.players[seriesWinner] : null;

    document.getElementById('results-eyebrow').textContent = isDraw ? 'SERIES DRAW' : 'VICTORY';
    document.getElementById('results-title').textContent = isDraw
      ? "It's a Draw!"
      : `${winnerObj.name} Wins!`;
    document.getElementById('results-subtitle').textContent = isDraw
      ? 'An evenly matched battle on the board.'
      : `Claimed the arena as Player ${seriesWinner}`;

    const avatarEl = document.getElementById('results-winner-avatar');
    avatarEl.textContent = isDraw ? 'XO' : winnerObj.initials;
    avatarEl.className = `avatar-circle avatar-xl ${
      isDraw ? 'avatar-teal' : seriesWinner === 'X' ? 'avatar-x' : 'avatar-o'
    }`;

    document.getElementById('res-p1-label').textContent = state.players.X.name;
    document.getElementById('res-p2-label').textContent = state.players.O.name;
    document.getElementById('res-p1-score').textContent = state.scores.X;
    document.getElementById('res-p2-score').textContent = state.scores.O;
    document.getElementById('res-draws').textContent = state.scores.draws;
    document.getElementById('res-duration').textContent = duration;

    UI.navigateTo('results');
    if (!isDraw) {
      SoundFX.win();
      triggerConfetti();
    } else {
      SoundFX.draw();
    }
  }

  function handleRoundComplete(result) {
    state.roundOver = true;
    drawWinLine(result.pattern, result.winner);

    if (result.winner === 'DRAW') {
      state.scores.draws++;
      SoundFX.draw();
      setStatus('ROUND DRAW!', '', false);
      state.history.unshift({ round: state.round, winner: 'DRAW', winnerName: 'Draw' });
    } else {
      state.scores[result.winner]++;
      SoundFX.win();
      const wName = state.players[result.winner].name;
      setStatus(`${wName.toUpperCase()} WINS ROUND!`, result.winner === 'X' ? 'turn-x' : 'turn-o', false);
      state.history.unshift({ round: state.round, winner: result.winner, winnerName: wName });
    }

    updateHUD();
    renderHistory();

    // Check Best-of-5 completion (first to 3 wins or 5 rounds completed)
    if (state.scores.X >= 3 || state.scores.O >= 3 || state.round >= 5) {
      const seriesWinner =
        state.scores.X > state.scores.O
          ? 'X'
          : state.scores.O > state.scores.X
          ? 'O'
          : 'DRAW';
      setTimeout(() => openResultsScreen(seriesWinner), 1150);
    } else {
      setTimeout(() => {
        if (UI.getCurrentScreen() === 'game' && state.roundOver) {
          nextRound();
        }
      }, 1500);
    }
  }

  function nextRound() {
    state.round++;
    state.board = Array(9).fill('');
    state.turn = state.round % 2 === 1 ? 'X' : 'O';
    state.roundOver = false;
    drawWinLine(null);
    renderBoard();
    updateHUD();

    // Sync the new round's empty board and starting turn with the server (host triggers once)
    if (state.mode === 'room' && SocketClient.isConnected() && state.roomId && state.mySymbol === 'X') {
      SocketClient.resetGame(state.roomId, state.turn);
    }

    // In Computer mode or Demo mode, if O starts, trigger opponent move
    if ((state.mode === 'computer' || (state.mode === 'room' && !SocketClient.isConnected())) && state.turn !== state.mySymbol) {
      scheduleDemoOpponentMove();
    }
  }

  // Minimax algorithm for Unbeatable Computer AI
  function minimax(board, isMaximizing, aiSym, humanSym, depth = 0) {
    const res = checkWinner(board);
    if (res) {
      if (res.winner === aiSym) return 10 - depth;
      if (res.winner === humanSym) return depth - 10;
      return 0;
    }

    if (isMaximizing) {
      let best = -Infinity;
      for (let i = 0; i < 9; i++) {
        if (board[i] === '') {
          board[i] = aiSym;
          best = Math.max(best, minimax(board, false, aiSym, humanSym, depth + 1));
          board[i] = '';
        }
      }
      return best;
    } else {
      let best = Infinity;
      for (let i = 0; i < 9; i++) {
        if (board[i] === '') {
          board[i] = humanSym;
          best = Math.min(best, minimax(board, true, aiSym, humanSym, depth + 1));
          board[i] = '';
        }
      }
      return best;
    }
  }

  function findBestMinimaxMove(aiSym, humanSym) {
    let bestScore = -Infinity;
    let bestMove = null;
    const copy = [...state.board];
    for (let i = 0; i < 9; i++) {
      if (copy[i] === '') {
        copy[i] = aiSym;
        const score = minimax(copy, false, aiSym, humanSym, 0);
        copy[i] = '';
        if (score > bestScore) {
          bestScore = score;
          bestMove = i;
        }
      }
    }
    return bestMove;
  }

  // Computer AI move scheduler (Easy / Medium / Unbeatable)
  function scheduleDemoOpponentMove() {
    clearTimeout(state.demoOpponentTimer);
    setStatus(
      state.mode === 'computer' ? 'COMPUTER IS THINKING...' : 'Waiting for opponent...',
      'turn-o',
      true
    );
    state.demoOpponentTimer = setTimeout(() => {
      if (state.roundOver || state.isReconnecting) return;
      const opp = state.mySymbol === 'X' ? 'O' : 'X';
      const empty = state.board.map((v, i) => (v === '' ? i : -1)).filter((i) => i !== -1);
      if (!empty.length) return;

      let move = null;
      if (state.mode === 'computer' && state.aiDifficulty === 'easy') {
        move = empty[Math.floor(Math.random() * empty.length)];
      } else if (state.mode === 'computer' && state.aiDifficulty === 'hard') {
        move = findBestMinimaxMove(opp, state.mySymbol);
      } else {
        // Medium: try winning move, then block, then center, then random
        move = findTacticalMove(opp) ?? findTacticalMove(state.mySymbol);
        if (move === null) {
          move = state.board[4] === '' ? 4 : empty[Math.floor(Math.random() * empty.length)];
        }
      }
      applyLocalMove(move);
    }, 550 + Math.random() * 350);
  }

  function findTacticalMove(symbol) {
    for (const [a, b, c] of WIN_PATTERNS) {
      const vals = [state.board[a], state.board[b], state.board[c]];
      if (vals.filter((v) => v === symbol).length === 2 && vals.includes('')) {
        return [a, b, c][vals.indexOf('')];
      }
    }
    return null;
  }

  function applyLocalMove(index) {
    if (state.board[index] !== '' || state.roundOver || state.isReconnecting) return;
    state.board[index] = state.turn;
    state.turn === 'X' ? SoundFX.moveX() : SoundFX.moveO();
    renderBoard();

    const result = checkWinner(state.board);
    if (result) {
      handleRoundComplete(result);
    } else {
      state.turn = state.turn === 'X' ? 'O' : 'X';
      updateHUD();
      if ((state.mode === 'computer' || (state.mode === 'room' && !SocketClient.isConnected())) && state.turn !== state.mySymbol) {
        scheduleDemoOpponentMove();
      }
    }
  }

  function handleCellClick(index) {
    if (state.roundOver || state.isReconnecting || state.board[index] !== '') return;

    // Live Socket.IO online mode
    if (state.mode === 'room' && SocketClient.isConnected() && state.roomId) {
      if (state.turn !== state.mySymbol) {
        UI.toast("Wait for your opponent's move.", 'info', 1800);
        return;
      }
      SocketClient.makeMove(state.roomId, index);
      return;
    }

    // Demo online mode: prevent clicking during opponent's turn
    if (state.mode !== 'local' && state.turn !== state.mySymbol) return;

    applyLocalMove(index);
  }

  function setOpponentReconnecting(reconnecting) {
    state.isReconnecting = reconnecting;
    const overlay = document.getElementById('board-reconnect-overlay');
    const oStatus = document.getElementById('game-o-status');
    const oText = document.getElementById('game-o-presence-text');

    overlay.classList.toggle('hidden', !reconnecting);
    if (reconnecting) {
      setStatus('Reconnecting...', 'warn', true);
      oStatus.className = 'presence-dot reconnecting';
      oText.textContent = 'Reconnecting...';
    } else {
      oStatus.className = 'presence-dot online';
      oText.textContent = 'Online';
      updateHUD();
    }
    renderBoard();
  }

  function startMatch({ mode, roomId = null, mySymbol = 'X', aiDifficulty = 'medium', playerX, playerO }) {
    clearTimeout(state.demoOpponentTimer);
    state.mode = mode;
    state.aiDifficulty = aiDifficulty;
    state.roomId = roomId;
    state.mySymbol = mySymbol;
    state.board = Array(9).fill('');
    state.turn = 'X';
    state.roundOver = false;
    state.seriesOver = false;
    state.round = 1;
    state.scores = { X: 0, O: 0, draws: 0 };
    state.history = [];
    state.isReconnecting = false;

    state.players.X = playerX || { name: 'Player X', initials: 'PX', online: true };
    state.players.O = playerO || { name: 'Player O', initials: 'PO', online: true };

    const label =
      mode === 'local'
        ? 'LOCAL MATCH'
        : mode === 'computer'
        ? `VS COMPUTER • ${aiDifficulty.toUpperCase()}`
        : SocketClient.isConnected()
        ? `LIVE • ROOM ${roomId || 'ONLINE'}`
        : 'LIVE MATCH (DEMO)';
    document.getElementById('game-mode-label').textContent = label;

    document.getElementById('chat-messages').innerHTML =
      `<div class="chat-msg system">Match started (${label}). Good luck!</div>`;

    drawWinLine(null);
    setOpponentReconnecting(false);
    renderBoard();
    renderHistory();
    updateHUD();
    startClock();
    UI.navigateTo('game');
  }

  function rematch() {
    SoundFX.click();
    if (state.mode !== 'local' && SocketClient.isConnected() && state.roomId) {
      SocketClient.resetGame(state.roomId);
      UI.toast('Rematch requested!', 'info');
    }
    startMatch({
      mode: state.mode,
      roomId: state.roomId,
      mySymbol: state.mySymbol,
      aiDifficulty: state.aiDifficulty,
      playerX: state.players.X,
      playerO: state.players.O,
    });
  }

  function requestLeave() {
    UI.confirm({
      title: 'Leave Match?',
      message: 'Your current match progress will be lost if you return to the lobby.',
      okLabel: 'Leave Match',
      onConfirm: () => {
        clearTimeout(state.demoOpponentTimer);
        stopClock();
        UI.navigateTo('modes');
        UI.toast('Returned to Arena Lobby.', 'info');
      },
    });
  }

  function init() {
    // Board cells
    document.querySelectorAll('#game-board .xo-cell').forEach((cell) => {
      cell.addEventListener('click', () => handleCellClick(Number(cell.dataset.index)));
    });

    // Sound toggle
    document.getElementById('btn-sound-toggle').addEventListener('click', () => {
      const on = SoundFX.toggle();
      document.getElementById('icon-sound-on').classList.toggle('hidden', !on);
      document.getElementById('icon-sound-off').classList.toggle('hidden', on);
      UI.toast(on ? 'Sound effects enabled' : 'Sound muted', 'info', 1600);
    });

    // Exit / Leave / Rematch
    document.getElementById('btn-exit-game').addEventListener('click', requestLeave);
    document.getElementById('btn-leave-match').addEventListener('click', requestLeave);
    document.getElementById('btn-rematch').addEventListener('click', rematch);
    document.getElementById('btn-results-rematch').addEventListener('click', rematch);
    document.getElementById('btn-results-lobby').addEventListener('click', () => {
      SoundFX.click();
      UI.navigateTo('modes');
    });

    // Share Result
    document.getElementById('btn-results-share').addEventListener('click', () => {
      const summary = `XO ARENA Match Result — ${state.players.X.name} (${state.scores.X}) vs ${state.players.O.name} (${state.scores.O}) | Draws: ${state.scores.draws}. Challenge me on XO ARENA!`;
      UI.copyText(summary, 'Match result copied to clipboard!');
    });

    // Quick Reactions
    document.querySelectorAll('.reaction-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const emoji = btn.dataset.reaction;
        SoundFX.click();
        showReaction(state.mySymbol, emoji);
        if (state.roomId) SocketClient.sendReaction(state.roomId, emoji);
      });
    });

    // Toggle chat panel visibility on mobile/desktop
    document.getElementById('btn-toggle-chat').addEventListener('click', () => {
      const chat = document.getElementById('chat-panel');
      chat.classList.toggle('hidden');
      if (!chat.classList.contains('hidden')) {
        chat.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    });

    // Chat submission
    document.getElementById('chat-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const input = document.getElementById('chat-input');
      const text = input.value.trim();
      if (!text) return;
      appendChat(text, 'me');
      input.value = '';
      if (state.roomId) SocketClient.sendChat(state.roomId, text);
    });

    // Demo helper to preview Opponent Disconnected / Reconnecting UX
    document.getElementById('btn-sim-disconnect').addEventListener('click', () => {
      if (state.isReconnecting) return;
      setOpponentReconnecting(true);
      UI.toast('Opponent disconnected — attempting to reconnect...', 'info', 2600);
      setTimeout(() => {
        setOpponentReconnecting(false);
        UI.toast('Opponent reconnected!', 'success', 2200);
      }, 2800);
    });

    // Socket.IO live backend listeners (verified backend contract)
    SocketClient.on('playerAssigned', ({ symbol, roomId }) => {
      state.mySymbol = symbol;
      state.roomId = roomId;
    });

    SocketClient.on('gameState', (room) => {
      if (!room || !Array.isArray(room.board)) return;
      state.board = [...room.board];
      state.turn = room.turn;
      renderBoard();
      const playerCount = Object.keys(room.players || {}).length;
      if (playerCount < 2) {
        setStatus('Waiting for opponent...', 'warn', true);
      } else if (room.winner) {
        if (!state.roundOver) {
          const res = checkWinner(state.board) || { winner: room.winner, pattern: null };
          handleRoundComplete(res);
        }
      } else {
        state.roundOver = false;
        drawWinLine(null);
        updateHUD();
      }
    });

    SocketClient.on('playerLeft', () => {
      setOpponentReconnecting(true);
      document.getElementById('reconnect-overlay-text').textContent =
        'Your opponent disconnected. Waiting for reconnection...';
    });

    SocketClient.on('errorMsg', (msg) => UI.toast(msg, 'error'));
  }

  return { init, startMatch };
})();
