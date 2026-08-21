/* =============================================
   CAMPO MINADO — Game Logic
   Author: Antigravity
============================================= */

// ────────────────────────────────────────────
// CONFIG
// ────────────────────────────────────────────
const DIFFICULTIES = {
  easy:   { rows: 9,  cols: 9,  mines: 10 },
  medium: { rows: 16, cols: 16, mines: 40 },
  hard:   { rows: 16, cols: 30, mines: 99 },
};

const RANK_KEY   = 'campoMinado_ranking';
const MAX_SCORES = 5;
const NAME_KEY   = 'campoMinado_playerName';
let   rankTab    = 'medium'; // currently shown tab

// ────────────────────────────────────────────
// STATE
// ────────────────────────────────────────────
let state = {
  difficulty: 'medium',
  rows: 0,
  cols: 0,
  mines: 0,
  board: [],       // { mine, revealed, flagged, neighbors }
  minesLeft: 0,
  started: false,
  over: false,
  won: false,
  timerInterval: null,
  seconds: 0,
};

// ────────────────────────────────────────────
// INIT
// ────────────────────────────────────────────
window.addEventListener('DOMContentLoaded', () => {
  spawnParticles();
  updateNameDisplay();
  if (!loadPlayerName()) showNameModal();
  initGame('medium');
  renderRanking();
  window.addEventListener('resize', computeCellSize);
});

function startGame(difficulty) {
  // Update UI selection
  document.querySelectorAll('.diff-card').forEach(el => el.classList.remove('selected'));
  document.getElementById(difficulty + 'Btn').classList.add('selected');
  switchRankTab(difficulty);
  initGame(difficulty);
}

function initGame(difficulty) {
  clearInterval(state.timerInterval);

  const cfg = DIFFICULTIES[difficulty];
  state = {
    difficulty,
    rows: cfg.rows,
    cols: cfg.cols,
    mines: cfg.mines,
    board: [],
    minesLeft: cfg.mines,
    started: false,
    over: false,
    won: false,
    timerInterval: null,
    seconds: 0,
  };

  updateMineCount();
  updateTimer(0);
  setResetIcon('😊');
  closeOverlay();
  buildBoard();
  computeCellSize();
}

function resetGame() {
  initGame(state.difficulty);
}

// ────────────────────────────────────────────
// BOARD CONSTRUCTION
// ────────────────────────────────────────────
function buildBoard() {
  const { rows, cols } = state;

  // Initialize empty cells
  state.board = Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_, c) => ({
      mine: false,
      revealed: false,
      flagged: false,
      neighbors: 0,
    }))
  );

  renderBoard();
}

function placeMines(safeR, safeC) {
  const { rows, cols, mines } = state;
  const forbidden = new Set();

  // Safe zone: 3×3 around first click
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      const nr = safeR + dr;
      const nc = safeC + dc;
      if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
        forbidden.add(nr * cols + nc);
      }
    }
  }

  let placed = 0;
  while (placed < mines) {
    const idx = Math.floor(Math.random() * rows * cols);
    if (!forbidden.has(idx) && !state.board[Math.floor(idx / cols)][idx % cols].mine) {
      state.board[Math.floor(idx / cols)][idx % cols].mine = true;
      placed++;
    }
  }

  // Calculate neighbor counts
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!state.board[r][c].mine) {
        state.board[r][c].neighbors = countNeighborMines(r, c);
      }
    }
  }
}

function countNeighborMines(r, c) {
  return getNeighbors(r, c).filter(([nr, nc]) => state.board[nr][nc].mine).length;
}

function getNeighbors(r, c) {
  const { rows, cols } = state;
  const result = [];
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const nr = r + dr;
      const nc = c + dc;
      if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
        result.push([nr, nc]);
      }
    }
  }
  return result;
}

// ────────────────────────────────────────────
// RENDER
// ────────────────────────────────────────────
function renderBoard() {
  const { rows, cols } = state;
  const boardEl = document.getElementById('board');
  boardEl.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
  boardEl.innerHTML = '';

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cell = document.createElement('div');
      cell.className = 'cell';
      cell.id = `cell-${r}-${c}`;
      cell.addEventListener('click', () => handleClick(r, c));
      cell.addEventListener('contextmenu', (e) => { e.preventDefault(); handleFlag(r, c); });
      cell.addEventListener('touchstart', handleTouchStart, { passive: true });
      cell.addEventListener('touchend', (e) => handleTouchEnd(e, r, c));
      boardEl.appendChild(cell);
    }
  }
}

function updateCell(r, c, animate = false) {
  const cell = document.getElementById(`cell-${r}-${c}`);
  if (!cell) return;

  const data = state.board[r][c];
  cell.className = 'cell';
  cell.removeAttribute('data-num');
  cell.textContent = '';

  if (data.revealed) {
    cell.classList.add('revealed');
    if (animate) cell.classList.add('reveal-anim');
    if (data.mine) {
      cell.classList.add('mine-revealed');
      cell.textContent = '💣';
    } else if (data.neighbors > 0) {
      cell.setAttribute('data-num', data.neighbors);
      cell.textContent = data.neighbors;
    }
  } else if (data.flagged) {
    cell.classList.add('flagged');
    cell.textContent = '🚩';
  }
}

// ────────────────────────────────────────────
// INPUT HANDLING
// ────────────────────────────────────────────
let touchTimer = null;
let touchMoved = false;

function handleTouchStart(e) {
  touchMoved = false;
  touchTimer = setTimeout(() => {
    // Long press = flag
    touchMoved = true; // prevent click from firing
    const cell = e.currentTarget;
    const [, r, c] = cell.id.split('-').map(Number);
    handleFlag(r, c);
  }, 500);
}

function handleTouchEnd(e, r, c) {
  clearTimeout(touchTimer);
  if (!touchMoved) {
    handleClick(r, c);
  }
  touchMoved = false;
}

function handleClick(r, c) {
  if (state.over) return;
  const data = state.board[r][c];
  if (data.revealed || data.flagged) return;

  // First click: place mines, start timer
  if (!state.started) {
    state.started = true;
    placeMines(r, c);
    startTimer();
    // Recalculate neighbors for the clicked cell
  }

  if (data.mine) {
    explode(r, c);
    return;
  }

  reveal(r, c);
  checkWin();
}

function handleFlag(r, c) {
  if (state.over) return;
  const data = state.board[r][c];
  if (data.revealed) return;

  data.flagged = !data.flagged;
  state.minesLeft += data.flagged ? -1 : 1;
  updateMineCount();
  updateCell(r, c);
}

// ────────────────────────────────────────────
// REVEAL LOGIC (flood fill)
// ────────────────────────────────────────────
function reveal(r, c) {
  const queue = [[r, c]];
  const visited = new Set();

  while (queue.length > 0) {
    const [cr, cc] = queue.shift();
    const key = cr * state.cols + cc;
    if (visited.has(key)) continue;
    visited.add(key);

    const cell = state.board[cr][cc];
    if (cell.revealed || cell.flagged || cell.mine) continue;

    cell.revealed = true;
    updateCell(cr, cc, true);

    // Propagate if empty
    if (cell.neighbors === 0) {
      getNeighbors(cr, cc).forEach(([nr, nc]) => {
        const nkey = nr * state.cols + nc;
        if (!visited.has(nkey)) queue.push([nr, nc]);
      });
    }
  }
}

// ────────────────────────────────────────────
// EXPLODE
// ────────────────────────────────────────────
function explode(r, c) {
  state.over = true;
  clearInterval(state.timerInterval);
  setResetIcon('😵');

  // Mark the clicked mine
  const hitCell = document.getElementById(`cell-${r}-${c}`);
  if (hitCell) {
    state.board[r][c].revealed = true;
    hitCell.className = 'cell mine-hit';
    hitCell.textContent = '💣';
  }

  // Reveal all mines with a staggered delay
  let delay = 80;
  for (let row = 0; row < state.rows; row++) {
    for (let col = 0; col < state.cols; col++) {
      if (row === r && col === c) continue;
      const cell = state.board[row][col];
      if (cell.mine && !cell.flagged) {
        ((row, col, d) => {
          setTimeout(() => {
            state.board[row][col].revealed = true;
            updateCell(row, col, true);
            document.getElementById(`cell-${row}-${col}`)?.classList.add('mine-revealed');
          }, d);
        })(row, col, delay);
        delay += 30;
      } else if (cell.flagged && !cell.mine) {
        // Wrong flag
        ((row, col, d) => {
          setTimeout(() => {
            const el = document.getElementById(`cell-${row}-${col}`);
            if (el) { el.textContent = '❌'; el.classList.add('flagged'); }
          }, d);
        })(row, col, delay);
        delay += 30;
      } else if (cell.flagged && cell.mine) {
        // Correct flag
        ((row, col) => {
          const el = document.getElementById(`cell-${row}-${col}`);
          if (el) el.classList.add('correct-flag');
        })(row, col);
      }
    }
  }

  setTimeout(() => showOverlay(false, state.seconds), delay + 300);
}

// ────────────────────────────────────────────
// WIN CHECK
// ────────────────────────────────────────────
function checkWin() {
  const { rows, cols, mines } = state;
  let revealedSafe = 0;
  const totalSafe = rows * cols - mines;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (state.board[r][c].revealed && !state.board[r][c].mine) revealedSafe++;
    }
  }

  if (revealedSafe === totalSafe) {
    state.over = true;
    state.won = true;
    clearInterval(state.timerInterval);
    setResetIcon('😎');

    // Auto-flag remaining mines
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (state.board[r][c].mine && !state.board[r][c].flagged) {
          state.board[r][c].flagged = true;
          updateCell(r, c);
        }
      }
    }
    state.minesLeft = 0;
    updateMineCount();

    // Save to ranking
    const isNew = saveScore(state.difficulty, state.seconds);
    switchRankTab(state.difficulty);
    renderRanking(isNew ? state.seconds : null);

    setTimeout(() => showOverlay(true, state.seconds), 500);
  }
}

// ────────────────────────────────────────────
// TIMER
// ────────────────────────────────────────────
function startTimer() {
  state.seconds = 0;
  state.timerInterval = setInterval(() => {
    state.seconds = Math.min(state.seconds + 1, 999);
    updateTimer(state.seconds);
  }, 1000);
}

function updateTimer(s) {
  document.getElementById('timer').textContent = String(s).padStart(3, '0');
}

function updateMineCount() {
  document.getElementById('mineCount').textContent = String(Math.max(state.minesLeft, -99)).padStart(3, ' ');
}

function setResetIcon(emoji) {
  document.getElementById('resetIcon').textContent = emoji;
}

// ────────────────────────────────────────────
// OVERLAY
// ────────────────────────────────────────────
function showOverlay(won, seconds) {
  const overlay = document.getElementById('overlay');
  const icon = document.getElementById('overlayIcon');
  const title = document.getElementById('overlayTitle');
  const subtitle = document.getElementById('overlaySubtitle');

  if (won) {
    icon.textContent = '🎉';
    title.textContent = 'Você Venceu!';
    title.style.color = '#5df9a4';
    subtitle.textContent = `Parabéns! Você limpou o campo em ${seconds} segundo${seconds !== 1 ? 's' : ''}.`;
  } else {
    icon.textContent = '💥';
    title.textContent = 'Boom!';
    title.style.color = '#f95d7c';
    subtitle.textContent = `Você pisou em uma mina depois de ${seconds} segundo${seconds !== 1 ? 's' : ''}. Tente novamente!`;
  }

  overlay.classList.add('active');
}

function closeOverlay() {
  document.getElementById('overlay').classList.remove('active');
}

// ────────────────────────────────────────────
// BACKGROUND PARTICLES
// ────────────────────────────────────────────
function spawnParticles() {
  const container = document.getElementById('particles');
  const colors = ['#4ade80', '#f97c5d', '#22d3ee', '#f95d7c', '#a78bfa'];
  const count = 18;

  for (let i = 0; i < count; i++) {
    const p = document.createElement('div');
    p.className = 'particle';
    const size = 4 + Math.random() * 14;
    p.style.cssText = `
      width: ${size}px;
      height: ${size}px;
      left: ${Math.random() * 100}%;
      background: ${colors[Math.floor(Math.random() * colors.length)]};
      animation-duration: ${10 + Math.random() * 20}s;
      animation-delay: ${Math.random() * -20}s;
      filter: blur(${Math.random() * 2}px);
    `;
    container.appendChild(p);
  }
}

// ────────────────────────────────────────────
// RANKING
// ────────────────────────────────────────────
function loadAllScores() {
  try {
    return JSON.parse(localStorage.getItem(RANK_KEY)) || { easy: [], medium: [], hard: [] };
  } catch { return { easy: [], medium: [], hard: [] }; }
}

function saveScore(difficulty, seconds) {
  const all = loadAllScores();
  const list = all[difficulty] || [];

  const entry = {
    player: loadPlayerName() || 'Jogador',
    time: seconds,
    date: new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' }),
  };

  list.push(entry);
  list.sort((a, b) => a.time - b.time);
  all[difficulty] = list.slice(0, MAX_SCORES);

  localStorage.setItem(RANK_KEY, JSON.stringify(all));

  // Returns true if this score made it into the top list
  const rank = all[difficulty].findIndex(e => e.time === seconds && e.date === entry.date);
  return rank !== -1;
}

function switchRankTab(diff) {
  rankTab = diff;
  ['easy', 'medium', 'hard'].forEach(d => {
    document.getElementById('tab' + d.charAt(0).toUpperCase() + d.slice(1))
      ?.classList.toggle('active', d === diff);
  });
  renderRanking();
}

function renderRanking(highlightTime = null) {
  const all   = loadAllScores();
  const list  = all[rankTab] || [];
  const table = document.getElementById('rankingTable');
  if (!table) return;

  if (list.length === 0) {
    table.innerHTML = `
      <div class="ranking-empty">
        <span>🎯</span>
        Nenhuma pontuação ainda. Jogue e vença para aparecer aqui!
      </div>`;
    return;
  }

  const medals = ['🥇', '🥈', '🥉'];
  const classes = ['gold', 'silver', 'bronze'];

  const header = `
    <div class="ranking-header">
      <span>#</span>
      <span>Jogador</span>
      <span style="text-align:right">Tempo</span>
      <span style="text-align:right">Data</span>
    </div>`;

  const rows = list.map((entry, i) => {
    const isNew = highlightTime !== null && entry.time === highlightTime;
    const medal = medals[i] || `#${i + 1}`;
    const cls   = classes[i] || '';
    const badge = isNew ? `<span class="rank-new-badge">NOVO</span>` : '';
    const timeStr = formatTime(entry.time);
    return `
      <div class="ranking-row ${cls}" style="animation-delay:${i * 60}ms">
        <span class="rank-pos">${medal}</span>
        <span class="rank-name">${entry.player || 'Jogador'}${badge}</span>
        <span class="rank-time">${timeStr}</span>
        <span class="rank-date">${entry.date}</span>
      </div>`;
  }).join('');

  table.innerHTML = header + rows;
}

function formatTime(s) {
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return `${m}m ${String(sec).padStart(2, '0')}s`;
}

// ────────────────────────────────────────────
// PLAYER NAME
// ────────────────────────────────────────────
function loadPlayerName() {
  return (localStorage.getItem(NAME_KEY) || '').trim();
}

function savePlayerName(name) {
  localStorage.setItem(NAME_KEY, name.trim());
}

function showNameModal() {
  const modal = document.getElementById('nameModal');
  const input = document.getElementById('nameInput');
  if (!modal) return;
  modal.classList.add('active');
  if (input) {
    input.value = loadPlayerName();
    setTimeout(() => input.focus(), 150);
    input.onkeydown = (e) => { if (e.key === 'Enter') confirmName(); };
  }
}

function hideNameModal() {
  document.getElementById('nameModal')?.classList.remove('active');
}

function confirmName() {
  const input = document.getElementById('nameInput');
  const raw   = input?.value.trim();
  const name  = raw || 'Jogador';
  savePlayerName(name);
  updateNameDisplay();
  hideNameModal();
}

function updateNameDisplay() {
  const el   = document.getElementById('playerNameDisplay');
  const name = loadPlayerName();
  if (el) el.textContent = name || 'Jogador';
}

// ────────────────────────────────────────────
// RESPONSIVE CELL SIZING
// ────────────────────────────────────────────
function computeCellSize() {
  const { cols } = state;
  if (!cols) return;

  // Available width: window - outer padding - board padding - gaps
  const outerPad  = 20;           // app side padding (8px × 2 + some margin)
  const boardPad  = 32;           // board internal padding (16px × 2)
  const gapTotal  = (cols - 1) * 3;
  const available = window.innerWidth - outerPad - boardPad - gapTotal;

  // Clamp between 20px and 36px
  const size = Math.max(20, Math.min(36, Math.floor(available / cols)));

  // Font size scales with cell
  const font = size <= 22 ? '0.58rem'
             : size <= 26 ? '0.68rem'
             : size <= 30 ? '0.76rem'
             : '0.85rem';

  const root = document.documentElement;
  root.style.setProperty('--cell-size', size + 'px');
  root.style.setProperty('--cell-font', font);
}
