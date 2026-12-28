"use strict";

const GRID_SIZE = 16;
const TILE_SIZE = 20; // 16 * 20 = 320px

const START_TICK_MS = 320;
const MIN_TICK_MS = 120;
const POINTS_PER_LEVEL = 100;
const MS_DROP_PER_LEVEL = 12;

const BONUS_POINTS = 20;
const BONUS_DURATION_MS = 7000;
const PENALTY_POINTS = 50;
const PENALTY_DURATION_MS = 8000;

const STORAGE_BEST_KEY = "retro_snake_nokia_best_v1";

const COLORS = {
  lcdBg: "#172235",
  tileLight: "rgba(255, 255, 255, 0.022)",
  tileDark: "rgba(2, 6, 23, 0.14)",
  gridLine: "rgba(148, 163, 184, 0.08)",
  gridNode: "rgba(163, 230, 53, 0.14)",
  shadow: "rgba(0, 0, 0, 0.38)",
  snakeOutline: "#064e3b",
  snakeOuter: "#15803d",
  snakeMain: "#22c55e",
  snakeHighlight: "#86efac",
  belly: "#dcfce7",
  scaleDark: "rgba(6, 78, 59, 0.48)",
  eyeWhite: "#fef9c3",
  pupil: "#052e16",
  tongue: "#ef4444",
  foodMain: "#f43f5e",
  foodDark: "#9f1239",
  foodShine: "#ffe4e6",
  leaf: "#4ade80"
};

const DIRS = {
  UP: { x: 0, y: -1 },
  DOWN: { x: 0, y: 1 },
  LEFT: { x: -1, y: 0 },
  RIGHT: { x: 1, y: 0 }
};

const OPPOSITE = {
  UP: "DOWN",
  DOWN: "UP",
  LEFT: "RIGHT",
  RIGHT: "LEFT"
};

const DIR_ANGLE = {
  RIGHT: 0,
  DOWN: Math.PI / 2,
  LEFT: Math.PI,
  UP: -Math.PI / 2
};

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const scoreEl = document.getElementById("score");
const bestEl = document.getElementById("best");
const speedEl = document.getElementById("speed");
const restartBtn = document.getElementById("restart");
const overlayRestartBtn = document.getElementById("overlay-restart");
const gameOverOverlay = document.getElementById("gameover-overlay");
const finalScoreEl = document.getElementById("final-score");
const dpadButtons = document.querySelectorAll(".dpad-btn[data-dir]");

let snake = [];
let prevSnake = [];
let currentDir = "RIGHT";
let nextDir = "RIGHT";
let food = { x: 10, y: 8 };
let specialItems = [];
let nextBonusTimer = 6000;
let nextPenaltyTimer = 8000;
let floatingTexts = [];

let score = 0;
let bestScore = loadBestScore();
let isGameOver = false;

let lastFrameTime = 0;
let accumulator = 0;
let animTime = 0;
let eatPulse = 0;
let particles = [];
let rafId = null;

function getCurrentTickMs() {
  if (score <= 0) return START_TICK_MS;
  const level = Math.floor(score / POINTS_PER_LEVEL);
  return Math.max(MIN_TICK_MS, START_TICK_MS - level * MS_DROP_PER_LEVEL);
}

function getSpeedMultiplierText() {
  const mult = START_TICK_MS / getCurrentTickMs();
  return `${mult.toFixed(1).replace(/\.0$/, "")}x`;
}

function loadBestScore() {
  try {
    const saved = Number(localStorage.getItem(STORAGE_BEST_KEY));
    return Number.isFinite(saved) && saved >= 0 ? Math.floor(saved) : 0;
  } catch (_) {
    return 0;
  }
}

function saveBestScore(value) {
  try {
    localStorage.setItem(STORAGE_BEST_KEY, String(Math.max(0, value)));
  } catch (_) {
    // เพิกเฉยหากเบราว์เซอร์บล็อก localStorage
  }
}

function syncBestScore() {
  if (score > bestScore) {
    bestScore = score;
    saveBestScore(bestScore);
  }
}

function updateHud() {
  scoreEl.textContent = String(score);
  bestEl.textContent = String(bestScore);
  if (speedEl) {
    speedEl.textContent = getSpeedMultiplierText();
  }
  const scorePill = scoreEl ? scoreEl.closest(".score-pill") : null;
  if (scorePill) {
    scorePill.classList.toggle("is-negative", score < 0);
  }
}

function getFreeCells(excludeFood = true) {
  const occupied = new Set(snake.map((seg) => `${seg.x},${seg.y}`));
  if (excludeFood && food) {
    occupied.add(`${food.x},${food.y}`);
  }
  for (const item of specialItems) {
    occupied.add(`${item.x},${item.y}`);
  }

  const freeCells = [];
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const key = `${x},${y}`;
      if (!occupied.has(key)) {
        freeCells.push({ x, y });
      }
    }
  }
  return freeCells;
}

function spawnFood() {
  const freeCells = getFreeCells(false);
  if (freeCells.length === 0) return null;
  return freeCells[Math.floor(Math.random() * freeCells.length)];
}

function spawnSpecialItem(type) {
  const freeCells = getFreeCells(true);
  if (freeCells.length === 0) return;

  const pos = freeCells[Math.floor(Math.random() * freeCells.length)];
  const duration = type === "bonus" ? BONUS_DURATION_MS : PENALTY_DURATION_MS;

  specialItems.push({
    type,
    x: pos.x,
    y: pos.y,
    lifeMs: duration,
    maxLifeMs: duration
  });
}

function spawnEatParticles(gridX, gridY, colors = ["#fde047", "#fb7185"]) {
  const cx = gridX * TILE_SIZE + TILE_SIZE / 2;
  const cy = gridY * TILE_SIZE + TILE_SIZE / 2;
  for (let i = 0; i < 12; i++) {
    const angle = (Math.PI * 2 * i) / 12 + Math.random() * 0.4;
    const speed = 1.2 + Math.random() * 2.2;
    particles.push({
      x: cx,
      y: cy,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 1,
      size: 2 + Math.random() * 2.5,
      color: colors[i % colors.length]
    });
  }
}

function spawnFloatingText(gridX, gridY, text, color) {
  floatingTexts.push({
    x: gridX * TILE_SIZE + TILE_SIZE / 2,
    y: gridY * TILE_SIZE + TILE_SIZE / 2 - 4,
    text,
    color,
    life: 1
  });
}

function cloneSnake(arr) {
  return arr.map((s) => ({ x: s.x, y: s.y }));
}

function resetGame() {
  snake = [
    { x: 5, y: 8 },
    { x: 4, y: 8 },
    { x: 3, y: 8 }
  ];
  prevSnake = cloneSnake(snake);
  currentDir = "RIGHT";
  nextDir = "RIGHT";
  score = 0;
  isGameOver = false;
  accumulator = 0;
  eatPulse = 0;
  particles = [];
  floatingTexts = [];
  specialItems = [];
  nextBonusTimer = 5000 + Math.random() * 4000;
  nextPenaltyTimer = 6000 + Math.random() * 4000;
  food = spawnFood() || { x: 10, y: 8 };

  gameOverOverlay.classList.add("hidden");
  updateHud();

  if (rafId !== null) cancelAnimationFrame(rafId);
  lastFrameTime = performance.now();
  rafId = requestAnimationFrame(gameLoop);
}

function queueDirection(dirName) {
  if (!DIRS[dirName] || isGameOver) return;
  if (OPPOSITE[currentDir] === dirName) return;
  nextDir = dirName;
}

function triggerGameOver() {
  isGameOver = true;
  finalScoreEl.textContent = `SCORE: ${score}`;
  gameOverOverlay.classList.remove("hidden");
  if (typeof ScoreManager !== "undefined") {
    ScoreManager.openPrompt(score);
  }
}

function wrapCoord(val) {
  return ((val % GRID_SIZE) + GRID_SIZE) % GRID_SIZE;
}

function updateSpecialItems(dtMs) {
  for (let i = specialItems.length - 1; i >= 0; i--) {
    specialItems[i].lifeMs -= dtMs;
    if (specialItems[i].lifeMs <= 0) {
      specialItems.splice(i, 1);
    }
  }

  const hasBonus = specialItems.some((item) => item.type === "bonus");
  if (!hasBonus) {
    nextBonusTimer -= dtMs;
    if (nextBonusTimer <= 0) {
      spawnSpecialItem("bonus");
      nextBonusTimer = 7000 + Math.random() * 7000;
    }
  }

  const hasPenalty = specialItems.some((item) => item.type === "penalty");
  if (!hasPenalty) {
    nextPenaltyTimer -= dtMs;
    if (nextPenaltyTimer <= 0) {
      spawnSpecialItem("penalty");
      nextPenaltyTimer = 6000 + Math.random() * 6000;
    }
  }
}

function step() {
  if (isGameOver) return;

  prevSnake = cloneSnake(snake);
  currentDir = nextDir;
  const delta = DIRS[currentDir];
  const head = snake[0];

  const newHead = {
    x: wrapCoord(head.x + delta.x),
    y: wrapCoord(head.y + delta.y)
  };

  const willEatFood = food && newHead.x === food.x && newHead.y === food.y;
  const bodyToCheck = willEatFood ? snake : snake.slice(0, -1);

  if (bodyToCheck.some((seg) => seg.x === newHead.x && seg.y === newHead.y)) {
    triggerGameOver();
    return;
  }

  snake.unshift(newHead);

  let shouldGrow = false;

  if (willEatFood) {
    score += 10;
    eatPulse = 1;
    spawnEatParticles(food.x, food.y, ["#fde047", "#fb7185"]);
    spawnFloatingText(food.x, food.y, "+10", "#a3e635");
    syncBestScore();

    if (score >= 0) {
      shouldGrow = true;
    }

    const nextFood = spawnFood();
    if (nextFood) {
      food = nextFood;
    } else {
      triggerGameOver();
      return;
    }
  }

  for (let i = specialItems.length - 1; i >= 0; i--) {
    const item = specialItems[i];
    if (item.x === newHead.x && item.y === newHead.y) {
      if (item.type === "bonus") {
        score += BONUS_POINTS;
        eatPulse = 1;
        spawnEatParticles(item.x, item.y, ["#facc15", "#fef08a"]);
        spawnFloatingText(item.x, item.y, `+${BONUS_POINTS}`, "#fde047");
        syncBestScore();

        if (score >= 0) {
          shouldGrow = true;
        }
      } else {
        score -= PENALTY_POINTS;
        spawnEatParticles(item.x, item.y, ["#a855f7", "#ef4444"]);
        spawnFloatingText(item.x, item.y, `-${PENALTY_POINTS}`, "#f87171");

        if (snake.length > 1) {
          snake.pop();
        }
      }
      specialItems.splice(i, 1);
    }
  }

  if (!shouldGrow) {
    if (snake.length > 1) {
      snake.pop();
    }
  } else {
    prevSnake.push({ ...prevSnake[prevSnake.length - 1] });
  }

  updateHud();
}

function getInterpolatedPoints(alpha) {
  const pts = [];
  const t = Math.min(1, Math.max(0, alpha));

  for (let i = 0; i < snake.length; i++) {
    const cur = snake[i];
    const prv = prevSnake[i] || cur;

    let dx = cur.x - prv.x;
    let dy = cur.y - prv.y;

    if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
      pts.push({
        x: cur.x * TILE_SIZE + TILE_SIZE / 2,
        y: cur.y * TILE_SIZE + TILE_SIZE / 2,
        wrapped: true
      });
    } else {
      pts.push({
        x: (prv.x + dx * t) * TILE_SIZE + TILE_SIZE / 2,
        y: (prv.y + dy * t) * TILE_SIZE + TILE_SIZE / 2,
        wrapped: false
      });
    }
  }
  return pts;
}

function drawGrid() {
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? COLORS.tileLight : COLORS.tileDark;
      ctx.fillRect(x * TILE_SIZE, y * TILE_SIZE, TILE_SIZE, TILE_SIZE);
    }
  }

  ctx.strokeStyle = COLORS.gridLine;
  ctx.lineWidth = 1;

  for (let i = 1; i < GRID_SIZE; i++) {
    const pos = i * TILE_SIZE + 0.5;
    ctx.beginPath();
    ctx.moveTo(pos, 0);
    ctx.lineTo(pos, canvas.height);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, pos);
    ctx.lineTo(canvas.width, pos);
    ctx.stroke();
  }

  ctx.fillStyle = COLORS.gridNode;
  for (let y = 1; y < GRID_SIZE; y += 2) {
    for (let x = 1; x < GRID_SIZE; x += 2) {
      ctx.fillRect(x * TILE_SIZE - 0.5, y * TILE_SIZE - 0.5, 2, 2);
    }
  }

  const edgeGrad = ctx.createLinearGradient(0, 0, 0, 14);
  edgeGrad.addColorStop(0, "rgba(2, 6, 23, 0.45)");
  edgeGrad.addColorStop(1, "rgba(2, 6, 23, 0)");
  ctx.fillStyle = edgeGrad;
  ctx.fillRect(0, 0, canvas.width, 14);
}

function drawFood() {
  if (!food) return;
  const cx = food.x * TILE_SIZE + TILE_SIZE / 2;
  const cy = food.y * TILE_SIZE + TILE_SIZE / 2;
  const pulse = 1 + Math.sin(animTime * 0.007) * 0.12;
  const r = TILE_SIZE * 0.34 * pulse;

  ctx.fillStyle = "rgba(0, 0, 0, 0.36)";
  ctx.beginPath();
  ctx.ellipse(cx + 1.5, cy + 5.5, r * 0.95, r * 0.48, 0, 0, Math.PI * 2);
  ctx.fill();

  const glow = ctx.createRadialGradient(cx, cy, 1, cx, cy, r * 2.1);
  glow.addColorStop(0, "rgba(244, 63, 94, 0.48)");
  glow.addColorStop(1, "rgba(244, 63, 94, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 2.1, 0, Math.PI * 2);
  ctx.fill();

  const grad = ctx.createRadialGradient(cx - 2, cy - 2, 1, cx, cy, r);
  grad.addColorStop(0, "#fda4af");
  grad.addColorStop(0.55, COLORS.foodMain);
  grad.addColorStop(1, COLORS.foodDark);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = COLORS.foodShine;
  ctx.beginPath();
  ctx.arc(cx - 2.3, cy - 2.3, 1.8, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = COLORS.leaf;
  ctx.beginPath();
  ctx.ellipse(cx + 2, cy - r, 3.2, 1.6, -0.5, 0, Math.PI * 2);
  ctx.fill();
}

function drawSpecialItems() {
  for (const item of specialItems) {
    const cx = item.x * TILE_SIZE + TILE_SIZE / 2;
    const cy = item.y * TILE_SIZE + TILE_SIZE / 2;
    const ratio = Math.max(0, item.lifeMs / item.maxLifeMs);

    if (item.lifeMs < 2000 && Math.floor(animTime / 120) % 2 === 0) {
      ctx.globalAlpha = 0.45;
    } else {
      ctx.globalAlpha = 1;
    }

    const isBonus = item.type === "bonus";
    const mainColor = isBonus ? "#facc15" : "#a855f7";
    const darkColor = isBonus ? "#a16207" : "#581c87";
    const glowColor = isBonus ? "rgba(250, 204, 21, 0.42)" : "rgba(168, 85, 247, 0.48)";
    const r = TILE_SIZE * 0.38;

    ctx.fillStyle = "rgba(0, 0, 0, 0.36)";
    ctx.beginPath();
    ctx.ellipse(cx + 1.5, cy + 5.5, r * 0.95, r * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();

    const glow = ctx.createRadialGradient(cx, cy, 1, cx, cy, r * 2.15);
    glow.addColorStop(0, glowColor);
    glow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 2.15, 0, Math.PI * 2);
    ctx.fill();

    const grad = ctx.createRadialGradient(cx - 2, cy - 2, 1, cx, cy, r);
    grad.addColorStop(0, isBonus ? "#fef08a" : "#e9d5ff");
    grad.addColorStop(0.6, mainColor);
    grad.addColorStop(1, darkColor);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = isBonus ? "#fef08a" : "#f87171";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(
      cx,
      cy,
      r + 2.2,
      -Math.PI / 2,
      -Math.PI / 2 + Math.PI * 2 * ratio
    );
    ctx.stroke();

    ctx.fillStyle = isBonus ? "#422006" : "#ffffff";
    ctx.font = "bold 7px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(isBonus ? "+20" : "-50", cx, cy + 0.5);

    ctx.globalAlpha = 1;
  }
}

function drawSnakeBodyPath(pts, width, color, offsetX = 0, offsetY = 0) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  ctx.beginPath();
  let started = false;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (!started) {
      ctx.moveTo(p.x + offsetX, p.y + offsetY);
      started = true;
    } else {
      const prev = pts[i - 1];
      const dist = Math.hypot(p.x - prev.x, p.y - prev.y);
      if (dist > TILE_SIZE * 2) {
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(p.x + offsetX, p.y + offsetY);
      } else {
        ctx.lineTo(p.x + offsetX, p.y + offsetY);
      }
    }
  }
  ctx.stroke();
}

function drawDirectionalScales(pts) {
  for (let i = pts.length - 1; i >= 1; i--) {
    const p = pts[i];
    const next = pts[i - 1];
    const dist = Math.hypot(next.x - p.x, next.y - p.y);
    if (dist > TILE_SIZE * 2) continue;

    const angle = Math.atan2(next.y - p.y, next.x - p.x);
    const t = i / pts.length;
    const scaleSize = Math.max(2.2, 4.4 * (1 - t * 0.45));

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(angle);

    ctx.strokeStyle = COLORS.scaleDark;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(-1, 0, scaleSize, -Math.PI * 0.42, Math.PI * 0.42);
    ctx.stroke();

    ctx.fillStyle = "rgba(220, 252, 231, 0.38)";
    ctx.beginPath();
    ctx.ellipse(0, 0, scaleSize * 0.65, scaleSize * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}

function drawSnakeHead(headPt, angle) {
  const pulse = 1 + eatPulse * 0.22;
  ctx.save();
  ctx.translate(headPt.x, headPt.y);
  ctx.rotate(angle);
  ctx.scale(pulse, pulse);

  const tongueCycle = Math.sin(animTime * 0.011);
  if (tongueCycle > 0.25) {
    const len = 6 + (tongueCycle - 0.25) * 6;
    ctx.strokeStyle = COLORS.tongue;
    ctx.lineWidth = 1.8;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(7, 0);
    ctx.lineTo(7 + len, 0);
    ctx.lineTo(7 + len + 2.5, -2.5);
    ctx.moveTo(7 + len, 0);
    ctx.lineTo(7 + len + 2.5, 2.5);
    ctx.stroke();
  }

  ctx.fillStyle = COLORS.snakeOutline;
  ctx.beginPath();
  ctx.ellipse(1, 0, 10.5, 8.8, 0, 0, Math.PI * 2);
  ctx.fill();

  const grad = ctx.createRadialGradient(2, -2, 1, 0, 0, 10);
  grad.addColorStop(0, COLORS.snakeHighlight);
  grad.addColorStop(0.55, COLORS.snakeMain);
  grad.addColorStop(1, COLORS.snakeOuter);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(1, 0, 9.2, 7.6, 0, 0, Math.PI * 2);
  ctx.fill();

  [-4, 4].forEach((ey) => {
    ctx.fillStyle = COLORS.eyeWhite;
    ctx.beginPath();
    ctx.arc(3.5, ey, 2.6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = COLORS.pupil;
    ctx.beginPath();
    ctx.arc(4.3, ey, 1.3, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(4.7, ey - 0.5, 0.5, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.fillStyle = COLORS.snakeOutline;
  ctx.beginPath();
  ctx.arc(8.2, -2, 0.8, 0, Math.PI * 2);
  ctx.arc(8.2, 2, 0.8, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx;
    p.y += p.vy;
    p.life -= dt * 2.4;

    if (p.life <= 0) {
      particles.splice(i, 1);
      continue;
    }

    ctx.globalAlpha = Math.max(0, p.life);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawFloatingTexts(dt) {
  ctx.font = "bold 11px monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  for (let i = floatingTexts.length - 1; i >= 0; i--) {
    const ft = floatingTexts[i];
    ft.y -= dt * 28;
    ft.life -= dt * 1.4;

    if (ft.life <= 0) {
      floatingTexts.splice(i, 1);
      continue;
    }

    ctx.globalAlpha = Math.max(0, ft.life);
    ctx.fillStyle = "#020617";
    ctx.fillText(ft.text, ft.x + 1, ft.y + 1);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, ft.x, ft.y);
  }
  ctx.globalAlpha = 1;
}

function draw(alpha, dt) {
  ctx.fillStyle = COLORS.lcdBg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  drawGrid();
  drawFood();
  drawSpecialItems();

  const pts = getInterpolatedPoints(alpha);
  if (pts.length > 0) {
    drawSnakeBodyPath(pts, 16, COLORS.shadow, 2, 3.5);
    drawSnakeBodyPath(pts, 16, COLORS.snakeOutline);
    drawSnakeBodyPath(pts, 13.5, COLORS.snakeOuter);
    drawSnakeBodyPath(pts, 9.5, COLORS.snakeMain);
    drawSnakeBodyPath(pts, 3.2, "rgba(220, 252, 231, 0.25)", 0, -1.5);
    drawDirectionalScales(pts);

    const headAngle = DIR_ANGLE[currentDir] || 0;
    drawSnakeHead(pts[0], headAngle);
  }

  drawParticles(dt);
  drawFloatingTexts(dt);
}

function gameLoop(now) {
  const dt = Math.min(0.05, (now - lastFrameTime) / 1000);
  const dtMs = dt * 1000;
  lastFrameTime = now;
  animTime = now;

  if (eatPulse > 0) {
    eatPulse = Math.max(0, eatPulse - dt * 4.5);
  }

  const tickMs = getCurrentTickMs();
  if (!isGameOver) {
    updateSpecialItems(dtMs);

    accumulator += dtMs;
    if (accumulator >= tickMs) {
      accumulator -= tickMs;
      step();
    }
  }

  const alpha = isGameOver ? 1 : accumulator / tickMs;
  draw(alpha, dt);

  rafId = requestAnimationFrame(gameLoop);
}

window.addEventListener("keydown", (e) => {
  const key = e.key.toLowerCase();
  let dir = null;

  if (e.key === "ArrowUp" || key === "w") dir = "UP";
  else if (e.key === "ArrowDown" || key === "s") dir = "DOWN";
  else if (e.key === "ArrowLeft" || key === "a") dir = "LEFT";
  else if (e.key === "ArrowRight" || key === "d") dir = "RIGHT";

  if (dir) {
    e.preventDefault();
    queueDirection(dir);
  }
});

dpadButtons.forEach((btn) => {
  const dir = btn.dataset.dir;

  const pressHandler = (e) => {
    e.preventDefault();
    btn.classList.add("is-pressed");
    queueDirection(dir);
  };

  const releaseHandler = () => {
    btn.classList.remove("is-pressed");
  };

  btn.addEventListener("pointerdown", pressHandler);
  btn.addEventListener("pointerup", releaseHandler);
  btn.addEventListener("pointerleave", releaseHandler);
  btn.addEventListener("pointercancel", releaseHandler);
});

restartBtn.addEventListener("click", resetGame);
overlayRestartBtn.addEventListener("click", resetGame);

resetGame();
