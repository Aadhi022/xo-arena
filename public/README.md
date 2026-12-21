# XO ARENA — Multiplayer Tic-Tac-Toe Frontend

A modern, responsive **Aurora Glass** multiplayer Tic-Tac-Toe frontend built purely with **HTML5**, **CSS3**, **Vanilla JavaScript (ES6+)**, and **Socket.IO Client**.

## Project Structure
```text
XO-ARENA/
├── index.html
├── README.md
├── css/
│   ├── style.css         # Aurora Glass design system & layout
│   ├── animations.css    # Micro-interactions, win line, reduced-motion
│   └── responsive.css    # Mobile, tablet & desktop breakpoints
├── js/
│   ├── app.js            # Entry point, profile modal, hero animation
│   ├── navigation.js     # Screen routing, modals, toasts, clipboard
│   ├── socket.js         # Configurable Socket.IO client integration
│   ├── game.js           # 3x3 board, Best-of-5, history, chat, confetti
│   ├── matchmaking.js    # Quick Match queue & countdown transition
│   ├── room.js           # Private rooms, code & ?room= invite links
│   ├── leaderboard.js    # Podium & searchable global rankings
│   └── sound.js          # Web Audio API synthesized sound effects
└── assets/
    ├── images/
    ├── icons/
    └── sounds/
```

## Running Locally
Run any simple static HTTP server inside the `XO-ARENA/` folder:

```bash
# Option 1: Node.js (npx)
npx serve .

# Option 2: Python 3
python3 -m http.server 8080
```
Then open `http://localhost:3000` (or `http://localhost:8080`) in your browser.

## Connecting to Your Existing Socket.IO Backend
1. Drop the contents of `XO-ARENA/` into your Node.js server's `public/` directory (or update `SERVER_URL` in `js/socket.js` to point to your backend URL, e.g. `https://your-app.onrender.com`).
2. `js/socket.js` is pre-wired to the verified backend events (`joinRoom`, `makeMove`, `resetGame`, `playerAssigned`, `gameState`, `playerLeft`, `errorMsg`).
3. Optional events (matchmaking, chat, reactions, reconnect events) are cleanly isolated as documented `PLACEHOLDER` entries inside `SocketClient.CONFIG.EVENTS`.
