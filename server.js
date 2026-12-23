const express = require("express");
const { createServer } = require("node:http");
const { Server } = require("socket.io");

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer);

// Serve static files from the "public" folder
app.use(express.static("public"));

// In-memory store for active game rooms
const rooms = {};

const WIN_PATTERNS = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8], // Rows
  [0, 3, 6], [1, 4, 7], [2, 5, 8], // Columns
  [0, 4, 8], [2, 4, 6],            // Diagonals
];

function checkWinner(board) {
  for (const [a, b, c] of WIN_PATTERNS) {
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return board[a]; // "X" or "O"
    }
  }
  return board.includes("") ? null : "DRAW";
}

io.on("connection", (socket) => {
  console.log(`Connected: ${socket.id}`);

  // 1. Player joins a room
  socket.on("joinRoom", (roomId) => {
    if (!rooms[roomId]) {
      rooms[roomId] = {
        board: Array(9).fill(""),
        players: {}, // { socketId: "X" | "O" }
        turn: "X",
        winner: null,
      };
    }

    const room = rooms[roomId];
    const playerCount = Object.keys(room.players).length;

    if (playerCount >= 2) {
      socket.emit("errorMsg", "Room is full!");
      return;
    }

    // Assign X to first player, O to second
    const symbol = playerCount === 0 ? "X" : "O";
    room.players[socket.id] = symbol;
    socket.join(roomId);
    socket.data.roomId = roomId;

    // Tell this player their symbol
    socket.emit("playerAssigned", { symbol, roomId });

    // Broadcast updated game state to everyone in the room
    io.to(roomId).emit("gameState", room);
  });

  // 2. Player attempts a move
  socket.on("makeMove", ({ roomId, index }) => {
    const room = rooms[roomId];
    if (!room || room.winner) return;

    const playerSymbol = room.players[socket.id];

    // Server-side validation (Anti-cheat & sync)
    if (Object.keys(room.players).length < 2) return; // Wait for 2 players
    if (playerSymbol !== room.turn) return;           // Not their turn
    if (room.board[index] !== "") return;             // Cell already taken

    // Apply move
    room.board[index] = playerSymbol;
    room.winner = checkWinner(room.board);
    room.turn = room.turn === "X" ? "O" : "X";

    // Broadcast the authoritative state to both players
    io.to(roomId).emit("gameState", room);
  });

  // 3. Rematch / Reset (supports alternating starting player per round)
  socket.on("resetGame", (payload) => {
    const roomId = typeof payload === "string" ? payload : payload?.roomId;
    const nextTurn = typeof payload === "object" && payload?.nextTurn ? payload.nextTurn : "X";
    const room = rooms[roomId];
    if (!room) return;
    room.board = Array(9).fill("");
    room.turn = nextTurn;
    room.winner = null;
    io.to(roomId).emit("gameState", room);
  });

  // 4. Handle disconnects
  socket.on("disconnect", () => {
    const roomId = socket.data.roomId;
    if (roomId && rooms[roomId]) {
      delete rooms[roomId].players[socket.id];
      io.to(roomId).emit("playerLeft");
      if (Object.keys(rooms[roomId].players).length === 0) {
        delete rooms[roomId]; // Clean up empty room
      }
    }
  });
});


const PORT = process.env.PORT || 3000;

httpServer.listen(PORT, "0.0.0.0", () => {
  console.log(`Server running on port ${PORT}`);
});
