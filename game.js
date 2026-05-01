const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const overlay = document.getElementById('overlay');
const startBtn = document.getElementById('startBtn');
const scoreEl = document.getElementById('score');
const bestEl = document.getElementById('best');
const timeEl = document.getElementById('time');
const enemyCountEl = document.getElementById('enemyCount');
const statusTextEl = document.getElementById('statusText');
const splitBtn = document.getElementById('splitBtn');
const ejectBtn = document.getElementById('ejectBtn');
const joystick = document.getElementById('joystick');
const stick = document.getElementById('stick');
const resultBoard = document.getElementById('resultBoard');

let w = canvas.width = window.innerWidth;
let h = canvas.height = window.innerHeight;
const world = { width: 3600, height: 3600 };
const ENEMY_TARGET = 38;
const MATCH_DURATION = 180;
const RESPAWN_DELAY = 5;
let running = false;
let paused = false;
let startTime = 0;
let lastTime = 0;
let matchTimeLeft = MATCH_DURATION;
let respawnTimer = 0;
let bestScore = Number(localStorage.getItem('cell_arena_best') || 0);
bestEl.textContent = bestScore;

const pointer = { x: w / 2, y: h / 2 };
const control = { active: false, dx: 0, dy: 0, strength: 0 };
const joystickState = { active: false, id: null, cx: 0, cy: 0, radius: 52 };
const BOT_NAMES = ['丸子','旋风','猎手','泡泡','夜刃','雷达','影子','阿星','火花','青柠','白虎机','风暴','追猎者','疾行','吞吞','零号'];
const PLAYER_SPEED_BASE = 1680;
const PLAYER_ACCEL = 10.4;
const ENEMY_SPEED_BASE = 700;
const ENEMY_ACCEL = 5.1;
let audioCtx = null;

window.addEventListener('resize', () => {
  w = canvas.width = window.innerWidth;
  h = canvas.height = window.innerHeight;
  centerPointer();
});
window.addEventListener('mousemove', e => {
  if (control.active) return;
  pointer.x = e.clientX;
  pointer.y = e.clientY;
});
window.addEventListener('keydown', e => {
  if (!running && e.code !== 'Escape') return;
  if (e.code === 'Space') splitPlayer();
  if (e.key.toLowerCase() === 'w') ejectMass();
  if (e.code === 'Escape') togglePause();
});
startBtn.addEventListener('click', startGame);
splitBtn.addEventListener('click', splitPlayer);
ejectBtn.addEventListener('click', ejectMass);

function ensureAudio() {
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) audioCtx = new Ctx();
  }
  if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
}

function playTone(type) {
  ensureAudio();
  if (!audioCtx) return;
  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  if (type === 'split') {
    osc.type = 'square';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.12);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.07, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    osc.start(now);
    osc.stop(now + 0.17);
  } else if (type === 'eject') {
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.08);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.05, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
    osc.start(now);
    osc.stop(now + 0.1);
  } else if (type === 'eat') {
    osc.type = 'sine';
    osc.frequency.setValueAtTime(330, now);
    osc.frequency.exponentialRampToValueAtTime(180, now + 0.1);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.06, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
    osc.start(now);
    osc.stop(now + 0.12);
  }
}

function togglePause() {
  paused = !paused;
  overlay.classList.toggle('show', paused);
  if (paused) overlay.querySelector('h2').textContent = '已暂停';
}

function centerPointer() {
  pointer.x = w / 2;
  pointer.y = h / 2;
}
centerPointer();
actionText('开始游戏');
statusTextEl.textContent = '待开始';

function rand(min, max) { return Math.random() * (max - min) + min; }
function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
function dist(ax, ay, bx, by) { return Math.hypot(ax - bx, ay - by); }
function massToRadius(m) { return Math.sqrt(m) * 3.2; }
function color(seed) {
  const palette = ['#66e3ff', '#7ef7b8', '#ffd166', '#ff7aa2', '#b892ff', '#ff9f43', '#73f0ff', '#ff6bd6'];
  return palette[seed % palette.length];
}

let pellets = [];
let enemies = [];
let ejected = [];
let player = null;

function createCell(x, y, mass, col, name = '') {
  return { x, y, mass, r: massToRadius(mass), color: col, vx: 0, vy: 0, name, mergeLock: 0 };
}

function createPlayerCells() {
  return [createCell(world.width / 2, world.height / 2, 135, '#78e6b0', '你')];
}

function startGame() {
  ensureAudio();
  pellets = [];
  enemies = [];
  ejected = [];
  player = {
    cells: createPlayerCells(),
    score: 135,
    alive: true,
    deaths: 0,
    name: '你'
  };
  respawnTimer = 0;
  matchTimeLeft = MATCH_DURATION;
  for (let i = 0; i < 1300; i++) spawnPellet();
  for (let i = 0; i < ENEMY_TARGET; i++) spawnEnemy(true);
  running = true;
  paused = false;
  overlay.classList.remove('show');
  resultBoard.classList.add('hidden');
  resultBoard.innerHTML = '';
  startBtn.textContent = '开始';
  startTime = performance.now();
  lastTime = performance.now();
  centerPointer();
  statusTextEl.textContent = '进行中';
  requestAnimationFrame(loop);
}

function actionText(title, body) {
  const h2 = overlay.querySelector('h2');
  const p = overlay.querySelector('p');
  h2.textContent = title;
  if (body) p.textContent = body;
}

function spawnPellet() {
  pellets.push({ x: rand(10, world.width - 10), y: rand(10, world.height - 10), r: rand(3.2, 6.4), color: color((Math.random() * 20) | 0) });
}

function getSpawnNearPlayer(minD = 450, maxD = 1200) {
  const c = centerOf(player.cells.length ? player.cells : createPlayerCells());
  const ang = rand(0, Math.PI * 2);
  const dis = rand(minD, maxD);
  return {
    x: clamp(c.x + Math.cos(ang) * dis, 120, world.width - 120),
    y: clamp(c.y + Math.sin(ang) * dis, 120, world.height - 120)
  };
}

function spawnEnemy(preferNear = false) {
  let pos;
  if (player && preferNear) {
    pos = getSpawnNearPlayer(260, 720);
  } else {
    pos = { x: rand(100, world.width - 100), y: rand(100, world.height - 100) };
  }
  const mass = rand(70, 230);
  const name = BOT_NAMES[(Math.random() * BOT_NAMES.length) | 0];
  enemies.push({
    name,
    cells: [createCell(pos.x, pos.y, mass, color((Math.random() * 20) | 0), name)],
    think: rand(1.0, 1.6),
    aggressiveness: rand(0.95, 1.45),
    splitCd: rand(2.5, 6)
  });
}

function totalMass(cells) {
  return cells.reduce((s, c) => s + c.mass, 0);
}

function centerOf(cells) {
  const safeCells = cells.length ? cells : createPlayerCells();
  const sum = safeCells.reduce((acc, c) => {
    acc.x += c.x * c.mass;
    acc.y += c.y * c.mass;
    acc.m += c.mass;
    return acc;
  }, { x: 0, y: 0, m: 0 });
  return { x: sum.x / sum.m, y: sum.y / sum.m };
}

function getCamera() {
  const c = centerOf(player && player.cells ? player.cells : createPlayerCells());
  return { x: c.x - w / 2, y: c.y - h / 2 };
}

function updateCellRadius(cell) { cell.r = massToRadius(cell.mass); }

function getPlayerTargetWorld() {
  const cam = getCamera();
  if (control.active && control.strength > 0.04 && player.alive) {
    return {
      x: centerOf(player.cells).x + control.dx * 1650,
      y: centerOf(player.cells).y + control.dy * 1650
    };
  }
  return { x: cam.x + pointer.x, y: cam.y + pointer.y };
}

function movePlayer(dt) {
  if (!player.alive) return;
  const target = getPlayerTargetWorld();
  for (const cell of player.cells) {
    const angle = Math.atan2(target.y - cell.y, target.x - cell.x);
    const boost = control.active ? (1.25 + control.strength * 1.75) : 1.25;
    const speed = PLAYER_SPEED_BASE / Math.max(0.82, Math.sqrt(cell.r)) * boost;
    cell.vx += Math.cos(angle) * speed * dt * PLAYER_ACCEL;
    cell.vy += Math.sin(angle) * speed * dt * PLAYER_ACCEL;
    const maxV = speed * 1.08;
    const len = Math.hypot(cell.vx, cell.vy);
    if (len > maxV) {
      cell.vx = (cell.vx / len) * maxV;
      cell.vy = (cell.vy / len) * maxV;
    }
    cell.x += cell.vx * dt;
    cell.y += cell.vy * dt;
    cell.vx *= 0.972;
    cell.vy *= 0.972;
    cell.x = clamp(cell.x, cell.r, world.width - cell.r);
    cell.y = clamp(cell.y, cell.r, world.height - cell.r);
    cell.mergeLock = Math.max(0, cell.mergeLock - dt);
  }
  tryMerge(player.cells);
}

function splitCells(cells, targetX, targetY) {
  const next = [];
  for (const cell of cells) {
    if (cell.mass < 80 || next.length >= 16) { next.push(cell); continue; }
    const m = cell.mass / 2;
    cell.mass = m;
    updateCellRadius(cell);
    const angle = Math.atan2(targetY - cell.y, targetX - cell.x);
    const clone = createCell(cell.x + Math.cos(angle) * cell.r, cell.y + Math.sin(angle) * cell.r, m, cell.color, cell.name);
    clone.vx = Math.cos(angle) * 620;
    clone.vy = Math.sin(angle) * 620;
    clone.mergeLock = 8;
    cell.mergeLock = 8;
    next.push(cell, clone);
  }
  return next.slice(0, 16);
}

function splitPlayer() {
  if (!player || !player.alive || player.cells.length >= 16) return;
  const target = getPlayerTargetWorld();
  player.cells = splitCells(player.cells, target.x, target.y);
  playTone('split');
}

function ejectMassFromCells(cells, targetX, targetY) {
  for (const cell of cells) {
    if (cell.mass < 45) continue;
    const angle = Math.atan2(targetY - cell.y, targetX - cell.x);
    cell.mass -= 8;
    updateCellRadius(cell);
    ejected.push({
      x: cell.x + Math.cos(angle) * (cell.r + 8),
      y: cell.y + Math.sin(angle) * (cell.r + 8),
      vx: Math.cos(angle) * 400,
      vy: Math.sin(angle) * 400,
      mass: 8,
      r: massToRadius(8) * 0.8,
      color: '#d7f56b'
    });
    cell.vx -= Math.cos(angle) * 46;
    cell.vy -= Math.sin(angle) * 46;
  }
}

function ejectMass() {
  if (!player || !player.alive) return;
  const target = getPlayerTargetWorld();
  ejectMassFromCells(player.cells, target.x, target.y);
  playTone('eject');
}

function tryMerge(cells) {
  for (let i = 0; i < cells.length; i++) {
    for (let j = i + 1; j < cells.length; j++) {
      const a = cells[i], b = cells[j];
      if (a.mergeLock > 0 || b.mergeLock > 0) continue;
      const d = dist(a.x, a.y, b.x, b.y);
      if (d < Math.max(a.r, b.r) * 0.55) {
        if (a.mass >= b.mass) {
          a.mass += b.mass;
          updateCellRadius(a);
          cells.splice(j, 1);
          j--;
        } else {
          b.mass += a.mass;
          updateCellRadius(b);
          cells.splice(i, 1);
          i--;
          break;
        }
      }
    }
  }
}

function strongestCell(cells) {
  return [...cells].sort((a, b) => b.mass - a.mass)[0];
}

function nearestThreat(cell, ownerGroup) {
  let threat = null;
  if (player.alive) {
    for (const pCell of player.cells) {
      const d = dist(cell.x, cell.y, pCell.x, pCell.y);
      if (pCell.mass > cell.mass * 1.16 && (!threat || d < threat.d)) threat = { cell: pCell, d, type: 'player' };
    }
  }
  for (const enemy of enemies) {
    if (enemy === ownerGroup) continue;
    for (const other of enemy.cells) {
      const d = dist(cell.x, cell.y, other.x, other.y);
      if (other.mass > cell.mass * 1.2 && (!threat || d < threat.d)) threat = { cell: other, d, type: 'enemy', group: enemy };
    }
  }
  return threat;
}

function nearestPrey(cell, ownerGroup) {
  let prey = null;
  if (player.alive) {
    for (const pCell of player.cells) {
      const d = dist(cell.x, cell.y, pCell.x, pCell.y);
      if (cell.mass > pCell.mass * 1.18 && (!prey || d < prey.d)) prey = { cell: pCell, d, type: 'player' };
    }
  }
  for (const enemy of enemies) {
    if (enemy === ownerGroup) continue;
    for (const other of enemy.cells) {
      const d = dist(cell.x, cell.y, other.x, other.y);
      if (cell.mass > other.mass * 1.18 && (!prey || d < prey.d)) prey = { cell: other, d, type: 'enemy', group: enemy };
    }
  }
  return prey;
}

function nearestRival(cell, ownerGroup) {
  let rival = null;
  for (const enemy of enemies) {
    if (enemy === ownerGroup) continue;
    for (const other of enemy.cells) {
      const d = dist(cell.x, cell.y, other.x, other.y);
      if (!rival || d < rival.d) rival = { cell: other, d, group: enemy };
    }
  }
  return rival;
}

function nearestPellet(cell) {
  let best = null;
  for (let i = 0; i < pellets.length; i++) {
    const p = pellets[i];
    const d = dist(cell.x, cell.y, p.x, p.y);
    if (!best || d < best.d) best = { p, d };
  }
  return best;
}

function updateEnemies(dt) {
  const pCenter = centerOf(player.alive ? player.cells : createPlayerCells());
  const pStrong = player.alive ? strongestCell(player.cells) : null;
  for (const enemy of enemies) {
    enemy.splitCd -= dt;
    const enemyCenter = centerOf(enemy.cells);
    for (const cell of enemy.cells) {
      let tx = pCenter.x;
      let ty = pCenter.y;
      const threat = nearestThreat(cell, enemy);
      const prey = nearestPrey(cell, enemy);
      const rival = nearestRival(cell, enemy);
      const pellet = nearestPellet(cell);
      const wantsFightPlayer = pStrong && cell.mass > pStrong.mass * 1.12;
      const playerDistance = pStrong ? dist(cell.x, cell.y, pStrong.x, pStrong.y) : Infinity;
      const preferRivalFight = rival && rival.d < 520 && (!prey || rival.d < prey.d * 0.92);

      if (threat && threat.d < 360) {
        tx = cell.x - (threat.cell.x - cell.x) * 1.35;
        ty = cell.y - (threat.cell.y - cell.y) * 1.35;
      } else if (prey && (prey.type === 'enemy' || prey.d < 980 * enemy.aggressiveness)) {
        tx = prey.cell.x;
        ty = prey.cell.y;
        if (enemy.splitCd <= 0 && prey.d < 260 && cell.mass > prey.cell.mass * 1.28 && cell.mass > 95 && enemy.cells.length < 10) {
          enemy.cells = splitCells(enemy.cells, tx, ty);
          enemy.splitCd = rand(3, 6);
        }
      } else if (preferRivalFight) {
        tx = rival.cell.x;
        ty = rival.cell.y;
      } else if (wantsFightPlayer && playerDistance < 680) {
        tx = pCenter.x;
        ty = pCenter.y;
      } else if (pellet && pellet.d < 320) {
        tx = pellet.p.x;
        ty = pellet.p.y;
      } else {
        tx = enemyCenter.x + rand(-260, 260);
        ty = enemyCenter.y + rand(-260, 260);
      }

      const angle = Math.atan2(ty - cell.y, tx - cell.x);
      const speed = ENEMY_SPEED_BASE / Math.max(0.95, Math.sqrt(cell.r));
      cell.vx += Math.cos(angle) * speed * dt * enemy.think * ENEMY_ACCEL;
      cell.vy += Math.sin(angle) * speed * dt * enemy.think * ENEMY_ACCEL;
      const maxV = speed * 0.58 * Math.max(0.95, enemy.aggressiveness);
      const len = Math.hypot(cell.vx, cell.vy);
      if (len > maxV) {
        cell.vx = (cell.vx / len) * maxV;
        cell.vy = (cell.vy / len) * maxV;
      }
      cell.x += cell.vx * dt;
      cell.y += cell.vy * dt;
      cell.vx *= 0.945;
      cell.vy *= 0.945;
      cell.x = clamp(cell.x, cell.r, world.width - cell.r);
      cell.y = clamp(cell.y, cell.r, world.height - cell.r);
      cell.mergeLock = Math.max(0, cell.mergeLock - dt);
    }
    tryMerge(enemy.cells);
  }
  while (enemies.length < ENEMY_TARGET) spawnEnemy(true);
}

function consumePellets(group, isPlayerGroup = false) {
  for (const cell of group.cells) {
    for (let i = 0; i < pellets.length; i++) {
      const p = pellets[i];
      if (dist(cell.x, cell.y, p.x, p.y) < cell.r) {
        cell.mass += p.r * 0.45;
        updateCellRadius(cell);
        pellets.splice(i, 1);
        spawnPellet();
        if (isPlayerGroup) playTone('eat');
        i--;
      }
    }
    for (let i = 0; i < ejected.length; i++) {
      const m = ejected[i];
      if (dist(cell.x, cell.y, m.x, m.y) < cell.r) {
        cell.mass += m.mass;
        updateCellRadius(cell);
        ejected.splice(i, 1);
        if (isPlayerGroup) playTone('eat');
        i--;
      }
    }
  }
}

function updateEjected(dt) {
  for (const m of ejected) {
    m.x += m.vx * dt;
    m.y += m.vy * dt;
    m.vx *= 0.96;
    m.vy *= 0.96;
  }
}

function canEat(a, b) {
  return a.mass > b.mass * 1.15 && dist(a.x, a.y, b.x, b.y) < a.r - b.r * 0.25;
}

function respawnPlayer() {
  player.cells = createPlayerCells();
  player.alive = true;
  player.score = Math.floor(totalMass(player.cells));
  statusTextEl.textContent = '复活';
}

function handleBattles() {
  if (player.alive) {
    for (const pCell of [...player.cells]) {
      for (const enemy of [...enemies]) {
        for (const eCell of [...enemy.cells]) {
          if (canEat(pCell, eCell)) {
            pCell.mass += eCell.mass;
            updateCellRadius(pCell);
            enemy.cells.splice(enemy.cells.indexOf(eCell), 1);
            playTone('eat');
            if (!enemy.cells.length) enemies.splice(enemies.indexOf(enemy), 1);
          } else if (canEat(eCell, pCell)) {
            eCell.mass += pCell.mass;
            updateCellRadius(eCell);
            player.cells.splice(player.cells.indexOf(pCell), 1);
            if (!player.cells.length) {
              player.alive = false;
              player.deaths += 1;
              respawnTimer = RESPAWN_DELAY;
              statusTextEl.textContent = `复活 ${RESPAWN_DELAY}s`;
              break;
            }
          }
        }
      }
    }
  }

  for (const enemy of [...enemies]) {
    for (const cell of [...enemy.cells]) {
      for (const otherEnemy of [...enemies]) {
        if (otherEnemy === enemy) continue;
        for (const otherCell of [...otherEnemy.cells]) {
          if (canEat(cell, otherCell)) {
            cell.mass += otherCell.mass;
            updateCellRadius(cell);
            otherEnemy.cells.splice(otherEnemy.cells.indexOf(otherCell), 1);
            if (!otherEnemy.cells.length) enemies.splice(enemies.indexOf(otherEnemy), 1);
          }
        }
      }
    }
  }

  player.score = player.alive ? Math.floor(totalMass(player.cells)) : player.score;
}

function decay(dt) {
  const groups = [player, ...enemies];
  for (const g of groups) {
    if (!g || !g.cells) continue;
    for (const c of g.cells) {
      if (c.mass > 260) {
        c.mass -= c.mass * 0.014 * dt;
        updateCellRadius(c);
      }
    }
  }
}

function getRankings() {
  const board = [];
  if (player) board.push({ name: '你', score: player.alive ? Math.floor(totalMass(player.cells)) : player.score, isPlayer: true });
  for (const enemy of enemies) {
    board.push({ name: enemy.name, score: Math.floor(totalMass(enemy.cells)) });
  }
  board.sort((a, b) => b.score - a.score);
  return board;
}

function endMatch(reason = '时间到') {
  running = false;
  paused = false;
  const rankings = getRankings();
  const playerRank = rankings.findIndex(x => x.isPlayer) + 1;
  bestScore = Math.max(bestScore, player.score);
  localStorage.setItem('cell_arena_best', String(bestScore));
  bestEl.textContent = bestScore;
  actionText(reason, `本局结束，你的排名第 ${playerRank || '-'} 名，分数 ${player.score}。`);
  resultBoard.classList.remove('hidden');
  resultBoard.innerHTML = `<h3>本局排名</h3><ol>${rankings.slice(0, 8).map(item => `<li class="${item.isPlayer ? 'highlight' : ''}">${item.name} - ${item.score}</li>`).join('')}</ol><p class="${playerRank ? 'highlight' : ''}">你的名次：第 ${playerRank || '-'} 名</p><p>复活时间设置：${RESPAWN_DELAY} 秒</p><p>单局时长：${MATCH_DURATION} 秒</p>`;
  startBtn.textContent = '再来一局';
  overlay.classList.add('show');
  statusTextEl.textContent = '已结束';
}

function drawGrid(cam) {
  const step = 60;
  ctx.strokeStyle = 'rgba(255,255,255,0.05)';
  ctx.lineWidth = 1;
  for (let x = -cam.x % step; x < w; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
  }
  for (let y = -cam.y % step; y < h; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
  }
}

function drawWorldBounds(cam) {
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 6;
  ctx.strokeRect(-cam.x, -cam.y, world.width, world.height);
}

function drawCell(cell, cam, isPlayer) {
  const x = cell.x - cam.x;
  const y = cell.y - cam.y;
  const g = ctx.createRadialGradient(x - cell.r * 0.3, y - cell.r * 0.3, cell.r * 0.2, x, y, cell.r);
  g.addColorStop(0, '#ffffffcc');
  g.addColorStop(0.08, cell.color);
  g.addColorStop(1, '#00000044');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, cell.r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = isPlayer ? 'rgba(255,255,255,0.5)' : 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 2;
  ctx.stroke();
  if (cell.r > 18) {
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.font = `${Math.max(12, cell.r * 0.32)}px Segoe UI`;
    ctx.textAlign = 'center';
    ctx.fillText(cell.name, x, y - 4);
    ctx.font = `${Math.max(10, cell.r * 0.22)}px Segoe UI`;
    ctx.fillText(Math.floor(cell.mass), x, y + Math.max(12, cell.r * 0.28));
  }
}

function render() {
  ctx.clearRect(0, 0, w, h);
  const cam = getCamera();
  drawGrid(cam);
  drawWorldBounds(cam);

  for (const p of pellets) {
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x - cam.x, p.y - cam.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const m of ejected) {
    ctx.fillStyle = m.color;
    ctx.beginPath();
    ctx.arc(m.x - cam.x, m.y - cam.y, m.r, 0, Math.PI * 2);
    ctx.fill();
  }
  enemies.forEach(enemy => enemy.cells.forEach(cell => drawCell(cell, cam, false)));
  if (player.alive) player.cells.forEach(cell => drawCell(cell, cam, true));
}

function loop(now) {
  if (!running) return;
  if (paused) {
    requestAnimationFrame(loop);
    return;
  }
  const dt = Math.min(0.033, (now - lastTime) / 1000);
  lastTime = now;
  matchTimeLeft = Math.max(0, MATCH_DURATION - (now - startTime) / 1000);
  if (matchTimeLeft <= 0) {
    endMatch('时间到');
    return;
  }

  if (!player.alive) {
    respawnTimer -= dt;
    statusTextEl.textContent = `复活 ${Math.ceil(Math.max(0, respawnTimer))}s`;
    if (respawnTimer <= 0) respawnPlayer();
  }

  movePlayer(dt);
  updateEnemies(dt);
  updateEjected(dt);
  if (player.alive) consumePellets(player, true);
  enemies.forEach(enemy => consumePellets(enemy));
  handleBattles();
  decay(dt);
  scoreEl.textContent = player.score;
  timeEl.textContent = String(Math.ceil(matchTimeLeft));
  enemyCountEl.textContent = String(enemies.length);
  if (player.alive && statusTextEl.textContent !== '进行中') statusTextEl.textContent = '进行中';
  render();
  requestAnimationFrame(loop);
}

function setJoystick(clientX, clientY) {
  const rect = joystick.getBoundingClientRect();
  joystickState.cx = rect.left + rect.width / 2;
  joystickState.cy = rect.top + rect.height / 2;
  const dx = clientX - joystickState.cx;
  const dy = clientY - joystickState.cy;
  const len = Math.hypot(dx, dy);
  const max = joystickState.radius;
  const use = Math.min(max, len || 0.0001);
  const nx = len ? dx / len : 0;
  const ny = len ? dy / len : 0;
  const sx = nx * use;
  const sy = ny * use;
  stick.style.transform = `translate(${sx}px, ${sy}px)`;
  control.active = true;
  control.dx = nx;
  control.dy = ny;
  control.strength = clamp(use / max, 0, 1);
}

function resetJoystick() {
  stick.style.transform = 'translate(0px, 0px)';
  control.active = false;
  control.dx = 0;
  control.dy = 0;
  control.strength = 0;
  joystickState.active = false;
  joystickState.id = null;
}

joystick.addEventListener('pointerdown', e => {
  joystickState.active = true;
  joystickState.id = e.pointerId;
  joystick.setPointerCapture(e.pointerId);
  setJoystick(e.clientX, e.clientY);
  ensureAudio();
});
joystick.addEventListener('pointermove', e => {
  if (!joystickState.active || joystickState.id !== e.pointerId) return;
  setJoystick(e.clientX, e.clientY);
});
joystick.addEventListener('pointerup', e => {
  if (joystickState.id === e.pointerId) resetJoystick();
});
joystick.addEventListener('pointercancel', resetJoystick);
