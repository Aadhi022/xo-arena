const express = require("express");
const { createServer } = require("node:http");
const { Server } = require("socket.io");
const { randomUUID } = require("node:crypto");
const {
  getLeaderboard,
  recordMatchResult,
  isSupabaseEnabled,
} = require("./lib/leaderboardStore");

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer);

// Constants
const TURN_DURATION_MS = 15_000;
const RECONNECT_GRACE_MS = 20_000;
const NEXT_ROUND_DELAY_MS = 1_600;
const ALLOWED_REACTIONS = new Set(["👏", "🔥", "😅", "GG"]);
const ALLOWED_ACCENTS = new Set(["cyan", "purple", "teal", "indigo"]);
const WIN_PATTERNS = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8], // Rows
  [0, 3, 6], [1, 4, 7], [2, 5, 8], // Columns
  [0, 4, 8], [2, 4, 6],            // Diagonals
];

app.use(express.json());
app.use(express.static("public", { dotfiles: "allow" }));

// API Routes
app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    onlineCount: io.engine.clientsCount,
    activeRooms: Object.keys(rooms).length,
    leaderboardSource: isSupabaseEnabled() ? "supabase" : "local",
  });
});

app.get("/api/leaderboard", async (req, res) => {
  try {
    const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 200);
    const data = await getLeaderboard(limit);
    const playerId = typeof req.query.playerId === "string" ? req.query.playerId : null;
    const me = playerId ? data.players.find((p) => p.playerId === playerId) || null : null;
    res.json({
      source: data.source,
      players: data.players,
      me,
    });
  } catch (err) {
    console.error("[api/leaderboard] Error:", err);
    res.status(500).json({ error: "Failed to load leaderboard" });
  }
});

// In-memory store for active game rooms
const rooms = {};

function sanitizeRoomId(raw) {
  if (typeof raw !== "string") return "";
  return raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 12);
}

function makeInitials(name) {
  const clean = (name || "P1").trim();
  const parts = clean.split(/[\s_-]+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return clean.slice(0, 2).toUpperCase();
}

function sanitizeProfile(raw, fallbackSymbol, fallbackSocketId) {
  const rawName = typeof raw?.name === "string" ? raw.name.trim() : "";
  const name = (rawName || `Player ${fallbackSymbol}`).slice(0, 16);
  const rawInitials = typeof raw?.initials === "string" ? raw.initials.trim().toUpperCase() : "";
  const initials = (rawInitials || makeInitials(name)).slice(0, 2);
  const accent = ALLOWED_ACCENTS.has(raw?.accent)
    ? raw.accent
    : fallbackSymbol === "X"
    ? "cyan"
    : "purple";
  const rawPlayerId = typeof raw?.playerId === "string" ? raw.playerId.trim() : "";
  const playerId = rawPlayerId ? rawPlayerId.slice(0, 64) : `anon-${fallbackSocketId || randomUUID()}`;
  return { playerId, name, initials, accent };
}

function checkWinner(board) {
  for (const pattern of WIN_PATTERNS) {
    const [a, b, c] = pattern;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { winner: board[a], pattern };
    }
  }
  if (!board.includes("")) {
    return { winner: "DRAW", pattern: null };
  }
  return { winner: null, pattern: null };
}

function createRoom(roomId) {
  return {
    roomId,
    board: Array(9).fill(""),
    players: {}, // { socketId: "X" | "O" }
    seats: { X: null, O: null }, // { playerId, name, initials, accent, socketId, connected, disconnectedAt }
    turn: "X",
    turnDeadline: null,
    turnRemainingMs: TURN_DURATION_MS,
    winner: null,
    winPattern: null,
    round: 1,
    scores: { X: 0, O: 0, draws: 0 },
    history: [],
    seriesOver: false,
    seriesWinner: null,
    rematchVotes: [],
    statsRecorded: false,
    turnTimer: null,
    nextRoundTimer: null,
    reconnectTimers: { X: null, O: null },
  };
}

function clearTurnTimer(room) {
  if (room.turnTimer) {
    clearTimeout(room.turnTimer);
    room.turnTimer = null;
  }
  room.turnDeadline = null;
}

function clearRoomTimers(room) {
  clearTurnTimer(room);
  if (room.nextRoundTimer) {
    clearTimeout(room.nextRoundTimer);
    room.nextRoundTimer = null;
  }
  ["X", "O"].forEach((sym) => {
    if (room.reconnectTimers[sym]) {
      clearTimeout(room.reconnectTimers[sym]);
      room.reconnectTimers[sym] = null;
    }
  });
}

function getConnectedCount(room) {
  return ["X", "O"].filter((s) => room.seats[s] && room.seats[s].connected).length;
}

function getOccupiedCount(room) {
  return ["X", "O"].filter((s) => Boolean(room.seats[s])).length;
}

function serializeRoom(room) {
  return {
    roomId: room.roomId,
    board: room.board,
    players: room.players,
    playerProfiles: {
      X: room.seats.X
        ? {
            playerId: room.seats.X.playerId,
            name: room.seats.X.name,
            initials: room.seats.X.initials,
            accent: room.seats.X.accent,
            connected: room.seats.X.connected,
          }
        : null,
      O: room.seats.O
        ? {
            playerId: room.seats.O.playerId,
            name: room.seats.O.name,
            initials: room.seats.O.initials,
            accent: room.seats.O.accent,
            connected: room.seats.O.connected,
          }
        : null,
    },
    turn: room.turn,
    turnDeadline: room.turnDeadline,
    turnDurationMs: TURN_DURATION_MS,
    serverTime: Date.now(),
    winner: room.winner,
    winPattern: room.winPattern,
    round: room.round,
    scores: room.scores,
    history: room.history,
    seriesOver: room.seriesOver,
    seriesWinner: room.seriesWinner,
    rematchVotes: room.rematchVotes,
  };
}

function emitGameState(room) {
  io.to(room.roomId).emit("gameState", serializeRoom(room));
}

function broadcastOnlineCount() {
  io.emit("onlineCount", io.engine.clientsCount);
}

function startTurnTimer(room, durationMs = TURN_DURATION_MS) {
  clearTurnTimer(room);
  if (room.winner || room.seriesOver || getConnectedCount(room) < 2) {
    return;
  }

  const clamped = Math.max(1_000, Math.min(durationMs, TURN_DURATION_MS));
  room.turnRemainingMs = clamped;
  room.turnDeadline = Date.now() + clamped;

  room.turnTimer = setTimeout(() => {
    room.turnTimer = null;
    if (!rooms[room.roomId] || room.winner || room.seriesOver || getConnectedCount(room) < 2) {
      return;
    }
    const empty = room.board
      .map((val, idx) => (val === "" ? idx : -1))
      .filter((idx) => idx !== -1);
    if (!empty.length) return;

    const timedOutSymbol = room.turn;
    const autoIndex = empty[Math.floor(Math.random() * empty.length)];
    io.to(room.roomId).emit("turnTimeout", {
      symbol: timedOutSymbol,
      index: autoIndex,
      name: room.seats[timedOutSymbol]?.name || `Player ${timedOutSymbol}`,
    });
    executeMove(room, timedOutSymbol, autoIndex);
  }, clamped);
}

function pauseTurnTimer(room) {
  if (room.turnDeadline) {
    room.turnRemainingMs = Math.max(1_000, room.turnDeadline - Date.now());
  }
  clearTurnTimer(room);
}

function executeMove(room, playerSymbol, index) {
  room.board[index] = playerSymbol;
  const { winner, pattern } = checkWinner(room.board);
  room.winner = winner;
  room.winPattern = pattern;

  if (winner) {
    clearTurnTimer(room);
    if (winner === "DRAW") {
      room.scores.draws += 1;
      room.history.unshift({ round: room.round, winner: "DRAW", winnerName: "Draw" });
    } else {
      room.scores[winner] += 1;
      room.history.unshift({
        round: room.round,
        winner,
        winnerName: room.seats[winner]?.name || `Player ${winner}`,
      });
    }

    // Check Best-of-5 completion (first to 3 wins or 5 rounds completed)
    if (room.scores.X >= 3 || room.scores.O >= 3 || room.round >= 5) {
      room.seriesOver = true;
      room.seriesWinner =
        room.scores.X > room.scores.O
          ? "X"
          : room.scores.O > room.scores.X
          ? "O"
          : "DRAW";

      if (!room.statsRecorded && room.seats.X && room.seats.O) {
        room.statsRecorded = true;
        recordMatchResult({
          playerX: room.seats.X,
          playerO: room.seats.O,
          winner: room.seriesWinner,
        }).catch((err) => console.error("[leaderboard] record error:", err.message));
      }
      emitGameState(room);
    } else {
      emitGameState(room);
      if (room.nextRoundTimer) clearTimeout(room.nextRoundTimer);
      room.nextRoundTimer = setTimeout(() => {
        room.nextRoundTimer = null;
        if (!rooms[room.roomId] || room.seriesOver) return;
        room.round += 1;
        room.board = Array(9).fill("");
        room.winner = null;
        room.winPattern = null;
        room.turn = room.round % 2 === 1 ? "X" : "O";
        startTurnTimer(room, TURN_DURATION_MS);
        emitGameState(room);
      }, NEXT_ROUND_DELAY_MS);
    }
  } else {
    room.turn = room.turn === "X" ? "O" : "X";
    startTurnTimer(room, TURN_DURATION_MS);
    emitGameState(room);
  }
}

function resetSeries(room) {
  if (room.nextRoundTimer) {
    clearTimeout(room.nextRoundTimer);
    room.nextRoundTimer = null;
  }
  room.board = Array(9).fill("");
  room.turn = "X";
  room.winner = null;
  room.winPattern = null;
  room.round = 1;
  room.scores = { X: 0, O: 0, draws: 0 };
  room.history = [];
  room.seriesOver = false;
  room.seriesWinner = null;
  room.rematchVotes = [];
  room.statsRecorded = false;
  startTurnTimer(room, TURN_DURATION_MS);
  emitGameState(room);
}

function releaseSeat(room, symbol, expired = false) {
  const seat = room.seats[symbol];
  if (!seat) return;

  if (room.reconnectTimers[symbol]) {
    clearTimeout(room.reconnectTimers[symbol]);
    room.reconnectTimers[symbol] = null;
  }

  if (seat.socketId) {
    delete room.players[seat.socketId];
  }
  room.seats[symbol] = null;
  clearTurnTimer(room);

  if (getOccupiedCount(room) === 0) {
    clearRoomTimers(room);
    delete rooms[room.roomId];
    return;
  }

  io.to(room.roomId).emit("playerLeft", {
    symbol,
    name: seat.name,
    expired,
  });
  emitGameState(room);
}

io.on("connection", (socket) => {
  broadcastOnlineCount();

  // 1. Player joins or reconnects to a room
  socket.on("joinRoom", (payload) => {
    const rawRoomId = typeof payload === "string" ? payload : payload?.roomId;
    const roomId = sanitizeRoomId(rawRoomId);
    if (roomId.length < 3) {
      socket.emit("errorMsg", "Invalid room code.");
      return;
    }

    const rawProfile = typeof payload === "object" && payload ? payload.profile : null;

    if (!rooms[roomId]) {
      rooms[roomId] = createRoom(roomId);
    }

    const room = rooms[roomId];

    // If socket was previously in a different room, leave it cleanly
    if (socket.data.roomId && socket.data.roomId !== roomId && rooms[socket.data.roomId]) {
      const prevRoom = rooms[socket.data.roomId];
      const prevSym = prevRoom.players[socket.id];
      if (prevSym) releaseSeat(prevRoom, prevSym, false);
      socket.leave(socket.data.roomId);
    }

    // Check for reconnection to an existing seat by playerId
    const incomingPlayerId = typeof rawProfile?.playerId === "string" ? rawProfile.playerId.trim() : "";
    let reconnectedSymbol = null;
    if (incomingPlayerId) {
      for (const sym of ["X", "O"]) {
        if (room.seats[sym] && room.seats[sym].playerId === incomingPlayerId) {
          reconnectedSymbol = sym;
          break;
        }
      }
    }

    if (reconnectedSymbol) {
      const seat = room.seats[reconnectedSymbol];
      if (room.reconnectTimers[reconnectedSymbol]) {
        clearTimeout(room.reconnectTimers[reconnectedSymbol]);
        room.reconnectTimers[reconnectedSymbol] = null;
      }
      if (seat.socketId && seat.socketId !== socket.id) {
        delete room.players[seat.socketId];
      }
      const updatedProfile = sanitizeProfile(rawProfile, reconnectedSymbol, socket.id);
      seat.name = updatedProfile.name;
      seat.initials = updatedProfile.initials;
      seat.accent = updatedProfile.accent;
      seat.socketId = socket.id;
      seat.connected = true;
      seat.disconnectedAt = null;
      room.players[socket.id] = reconnectedSymbol;

      socket.join(roomId);
      socket.data.roomId = roomId;

      socket.emit("playerAssigned", { symbol: reconnectedSymbol, roomId, reconnected: true });

      if (getConnectedCount(room) === 2 && !room.winner && !room.seriesOver) {
        startTurnTimer(room, room.turnRemainingMs || TURN_DURATION_MS);
      }

      io.to(roomId).emit("opponentReconnected", {
        symbol: reconnectedSymbol,
        name: seat.name,
      });
      emitGameState(room);
      return;
    }

    // Otherwise assign first open seat
    const symbol = !room.seats.X ? "X" : !room.seats.O ? "O" : null;
    if (!symbol) {
      socket.emit("errorMsg", "Room is full!");
      return;
    }

    const profile = sanitizeProfile(rawProfile, symbol, socket.id);
    room.seats[symbol] = {
      ...profile,
      socketId: socket.id,
      connected: true,
      disconnectedAt: null,
    };
    room.players[socket.id] = symbol;

    socket.join(roomId);
    socket.data.roomId = roomId;

    socket.emit("playerAssigned", { symbol, roomId, reconnected: false });

    // Start the match timer once both seats are filled & connected
    if (getConnectedCount(room) === 2 && !room.winner && !room.seriesOver && !room.turnTimer) {
      startTurnTimer(room, TURN_DURATION_MS);
    }

    emitGameState(room);
  });

  // 2. Player attempts a move
  socket.on("makeMove", ({ roomId, index } = {}) => {
    const cleanRoomId = sanitizeRoomId(roomId);
    const room = rooms[cleanRoomId];
    if (!room || room.winner || room.seriesOver) return;

    if (!Number.isInteger(index) || index < 0 || index > 8) return;

    const playerSymbol = room.players[socket.id];
    if (!playerSymbol) return;
    if (getConnectedCount(room) < 2) return;
    if (playerSymbol !== room.turn) return;
    if (room.board[index] !== "") return;

    executeMove(room, playerSymbol, index);
  });

  // 3. Mutual rematch voting (also handles resetGame alias)
  function handleRematchVote(payload) {
    const rawRoomId = typeof payload === "string" ? payload : payload?.roomId;
    const room = rooms[sanitizeRoomId(rawRoomId)];
    if (!room) return;

    const playerSymbol = room.players[socket.id];
    if (!playerSymbol) return;

    if (getConnectedCount(room) < 2) {
      socket.emit("errorMsg", "Waiting for opponent to accept rematch.");
      return;
    }

    if (!room.rematchVotes.includes(playerSymbol)) {
      room.rematchVotes.push(playerSymbol);
    }

    if (room.rematchVotes.length >= 2) {
      resetSeries(room);
    } else {
      emitGameState(room);
    }
  }

  socket.on("requestRematch", handleRematchVote);
  socket.on("resetGame", handleRematchVote);

  // 4. Live Chat
  socket.on("sendChat", ({ roomId, text } = {}) => {
    const room = rooms[sanitizeRoomId(roomId)];
    if (!room) return;
    const playerSymbol = room.players[socket.id];
    if (!playerSymbol) return;

    const cleanText = typeof text === "string" ? text.trim().slice(0, 120) : "";
    if (!cleanText) return;

    socket.to(room.roomId).emit("sendChat", {
      symbol: playerSymbol,
      name: room.seats[playerSymbol]?.name || `Player ${playerSymbol}`,
      text: cleanText,
    });
  });

  // 5. Quick Reactions
  socket.on("sendReaction", ({ roomId, reaction } = {}) => {
    const room = rooms[sanitizeRoomId(roomId)];
    if (!room) return;
    const playerSymbol = room.players[socket.id];
    if (!playerSymbol) return;
    if (!ALLOWED_REACTIONS.has(reaction)) return;

    socket.to(room.roomId).emit("sendReaction", {
      symbol: playerSymbol,
      reaction,
    });
  });

  // 6. Intentional leave (frees seat immediately)
  socket.on("leaveRoom", (payload) => {
    const rawRoomId = typeof payload === "string" ? payload : payload?.roomId || socket.data.roomId;
    const room = rooms[sanitizeRoomId(rawRoomId)];
    if (!room) return;
    const symbol = room.players[socket.id];
    socket.leave(room.roomId);
    socket.data.roomId = null;
    if (symbol) releaseSeat(room, symbol, false);
  });

  // 7. Disconnect with 20-second reconnection grace period
  socket.on("disconnect", () => {
    broadcastOnlineCount();

    const roomId = socket.data.roomId;
    if (!roomId || !rooms[roomId]) return;
    const room = rooms[roomId];
    const symbol = room.players[socket.id];
    if (!symbol || !room.seats[symbol]) return;

    delete room.players[socket.id];
    room.seats[symbol].connected = false;
    room.seats[symbol].socketId = null;
    room.seats[symbol].disconnectedAt = Date.now();

    pauseTurnTimer(room);

    // If no one is connected at all, still hold briefly for refresh before deleting
    if (getConnectedCount(room) >= 1) {
      io.to(roomId).emit("opponentReconnecting", {
        symbol,
        name: room.seats[symbol].name,
        graceSeconds: Math.round(RECONNECT_GRACE_MS / 1000),
      });
      emitGameState(room);
    }

    if (room.reconnectTimers[symbol]) {
      clearTimeout(room.reconnectTimers[symbol]);
    }
    room.reconnectTimers[symbol] = setTimeout(() => {
      if (rooms[roomId] && rooms[roomId].seats[symbol] && !rooms[roomId].seats[symbol].connected) {
        releaseSeat(rooms[roomId], symbol, true);
      }
    }, RECONNECT_GRACE_MS);
  });
});

const PORT = process.env.PORT || 3000;

httpServer.listen(PORT, "0.0.0.0", () => {
  console.log(`Server running on port ${PORT} (leaderboard: ${isSupabaseEnabled() ? "supabase" : "local"})`);
});
