/* Game Engine: Canvas, Physics (dt-normalized), Retina DPI, Camera/MediaPipe (lazy-loaded), & Pause/Mistakes */
const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const pipCanvas = document.getElementById('pip-canvas');
const pipCtx = pipCanvas.getContext('2d');
const videoElement = document.getElementById('webcam-video');

let canvasWidth = 360;
let canvasHeight = 600;
let canvasDpr = 1;

function resizeGameCanvas() {
  const arena = document.getElementById('arena-section');
  if (!arena) return;
  const rect = arena.getBoundingClientRect();
  const w = Math.max(300, Math.floor(rect.width || window.innerWidth || 360));
  const h = Math.max(380, Math.floor(rect.height || window.innerHeight || 600));

  canvasDpr = Math.min(window.devicePixelRatio || 1, 2);
  canvasWidth = w;
  canvasHeight = h;

  canvas.width = Math.floor(w * canvasDpr);
  canvas.height = Math.floor(h * canvasDpr);
  ctx.setTransform(canvasDpr, 0, 0, canvasDpr, 0, 0);

  pipCanvas.width = 160;
  pipCanvas.height = 120;
}
window.addEventListener('resize', resizeGameCanvas);

const bubbles = [];
const slices = [];
const particles = [];
const floatingTexts = [];
const bladeTrail = [];
const maxTrailPoints = 18;

let currentGameState = 'IDLE'; // 'IDLE' | 'WAITING_CAMERA' | 'PLAYING' | 'OVER'
let isGamePaused = false;
let score = 0;
let lives = 5;
let combo = 0;
let maxCombo = 0;
let primesCut = 0;
let compositesCut = 0;
let onesCut = 0;
let mistakesThisRound = [];

let currentDifficulty = 1;
let currentSpeedMode = 'slow';
let isChampionship = false;
let matchTimeLeft = 180;
let gameTimerInterval = null;
let inputMode = 'camera';
let spawnTimer = 0;
let spawnInterval = 130;
let lastPoint = null;

let gameLoopReq = null;
let lastFrameTime = 0;

let videoStream = null;
let handsInstance = null;
let cameraFrameReq = null;
let mediaPipeLoadPromise = null;
let isCameraStarting = false;

class DojoBubble {
  constructor() {
    const randType = Math.random();
    this.isClock = false;
    this.isTimeBomb = false;
    this.isOne = false;
    this.isPrime = false;

    if (randType < 0.08) {
      this.isClock = true;
      this.value = '+20s';
    } else if (randType < 0.16) {
      this.isTimeBomb = true;
      this.value = '-20s';
    } else {
      this.value = MathNinjaEngine.generateNumber(currentDifficulty);
      this.isPrime = MathNinjaEngine.isPrime(this.value);
      this.isOne = (this.value === 1);
    }

    const minDim = Math.min(canvasWidth, canvasHeight);
    this.radius = minDim * 0.09;
    if (this.radius < 40) this.radius = 40;
    if (this.radius > 84) this.radius = 84;

    const margin = this.radius * 1.5;
    const availableW = Math.max(100, canvasWidth - margin * 2);

    let bestX = Math.random() * availableW + margin;
    if (bubbles.length > 0) {
      const lastB = bubbles[bubbles.length - 1];
      if (lastB.x < canvasWidth * 0.5) {
        bestX = canvasWidth * 0.55 + Math.random() * (canvasWidth * 0.35);
      } else {
        bestX = margin + Math.random() * (canvasWidth * 0.35);
      }
    }
    this.x = Math.max(margin, Math.min(canvasWidth - margin, bestX));
    this.y = canvasHeight + this.radius + 10;

    let speedMult = 1.0;
    let grav = 0.05;

    if (currentSpeedMode === 'slow') {
      grav = 0.05;
      speedMult = 0.95;
    } else if (currentSpeedMode === 'normal') {
      grav = 0.075;
      speedMult = 1.0;
    } else if (currentSpeedMode === 'fast') {
      grav = 0.105;
      speedMult = 1.06;
    }

    this.gravity = grav;
    const targetPeakY = canvasHeight * (0.14 + Math.random() * 0.1);
    const deltaY = (canvasHeight + this.radius) - targetPeakY;
    this.vy = -Math.sqrt(2 * this.gravity * Math.max(240, deltaY)) * speedMult;

    const targetX = this.x + (Math.random() - 0.5) * (canvasWidth * 0.22);
    const flightFrames = Math.abs(this.vy / this.gravity);
    this.vx = (targetX - this.x) / (flightFrames * 1.3);

    this.wobblePhase = Math.random() * Math.PI * 2;
    this.wobbleSpeed = 0.03;

    if (this.isClock) {
      this.color = '#0284c7';
      this.innerColor = '#38bdf8';
      this.borderColor = '#7dd3fc';
      this.glowColor = 'rgba(56, 189, 248, 0.25)';
      this.fruitIcon = '⏰';
      this.fruitName = '加時鐘';
      this.juiceColor = '#38bdf8';
    } else if (this.isTimeBomb) {
      this.color = '#4c0519';
      this.innerColor = '#9f1239';
      this.borderColor = '#fda4af';
      this.glowColor = 'rgba(244, 63, 94, 0.28)';
      this.fruitIcon = '🧨'; // 與 1 號炸彈 (💣) 區分
      this.fruitName = '扣時炸彈';
      this.juiceColor = '#e11d48';
    } else if (this.isOne) {
      this.color = '#b91c1c';
      this.innerColor = '#ef4444';
      this.borderColor = '#fca5a5';
      this.glowColor = 'rgba(239, 68, 68, 0.30)';
      this.fruitIcon = '💣';
      this.fruitName = '1號炸彈';
      this.juiceColor = '#f43f5e';
    } else {
      const fruitPool = [
        { icon: '🍉', color: '#15803d', inner: '#f87171', border: '#bbf7d0', juice: '#ef4444', glow: 'rgba(248, 113, 113, 0.24)' },
        { icon: '🍊', color: '#c2410c', inner: '#fb923c', border: '#fed7aa', juice: '#f97316', glow: 'rgba(251, 146, 60, 0.24)' },
        { icon: '🍓', color: '#9f1239', inner: '#f43f5e', border: '#fecdd3', juice: '#e11d48', glow: 'rgba(244, 63, 94, 0.24)' },
        { icon: '🍍', color: '#a16207', inner: '#facc15', border: '#fef08a', juice: '#eab308', glow: 'rgba(250, 204, 21, 0.24)' },
        { icon: '🍇', color: '#581c87', inner: '#a855f7', border: '#e9d5ff', juice: '#9333ea', glow: 'rgba(168, 85, 247, 0.24)' },
        { icon: '🍎', color: '#b91c1c', inner: '#ef4444', border: '#fecaca', juice: '#dc2626', glow: 'rgba(239, 68, 68, 0.24)' },
        { icon: '🥝', color: '#3f6212', inner: '#84cc16', border: '#d9f99d', juice: '#65a30d', glow: 'rgba(132, 204, 22, 0.24)' },
        { icon: '🍑', color: '#be185d', inner: '#fb7185', border: '#fbcfe8', juice: '#f43f5e', glow: 'rgba(251, 113, 133, 0.24)' }
      ];
      const choice = fruitPool[Math.floor(Math.random() * fruitPool.length)];
      this.color = choice.color;
      this.innerColor = choice.inner;
      this.borderColor = choice.border;
      this.glowColor = choice.glow;
      this.fruitIcon = choice.icon;
      this.fruitName = '美味水果';
      this.juiceColor = choice.juice;
    }

    this.sliced = false;
  }

  update(dt) {
    this.x += this.vx * dt;
    this.y += this.vy * dt + 0.5 * this.gravity * dt * dt;
    this.vy += this.gravity * dt;
    this.wobblePhase += this.wobbleSpeed * dt;
  }

  draw(context) {
    context.save();
    context.translate(this.x, this.y);

    const wobbleAngle = Math.sin(this.wobblePhase) * 0.12;
    context.rotate(wobbleAngle);

    // 輕量外發光圈（取代高耗能 shadowBlur）
    context.beginPath();
    context.arc(0, 0, this.radius + 7, 0, Math.PI * 2);
    context.fillStyle = this.glowColor;
    context.fill();

    context.beginPath();
    context.arc(0, 0, this.radius, 0, Math.PI * 2);
    context.fillStyle = this.color;
    context.fill();

    context.beginPath();
    context.arc(0, 0, this.radius * 0.86, 0, Math.PI * 2);
    context.fillStyle = this.innerColor;
    context.fill();

    context.lineWidth = 3.5;
    context.strokeStyle = this.borderColor;
    context.stroke();

    context.beginPath();
    context.ellipse(-this.radius * 0.35, -this.radius * 0.38, this.radius * 0.28, this.radius * 0.14, Math.PI / 4, 0, Math.PI * 2);
    context.fillStyle = 'rgba(255, 255, 255, 0.45)';
    context.fill();

    context.font = `${Math.floor(this.radius * 0.45)}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(this.fruitIcon, 0, -this.radius * 0.44);

    context.rotate(-wobbleAngle);
    context.textAlign = 'center';
    context.textBaseline = 'middle';

    const fontSize = Math.floor(this.radius * 0.68);
    context.font = `900 ${fontSize}px 'Fredoka One', 'Noto Sans TC', sans-serif`;

    context.lineWidth = 6;
    context.strokeStyle = '#0f172a';
    context.strokeText(this.value, 0, this.radius * 0.18);

    context.fillStyle = '#ffffff';
    context.fillText(this.value, 0, this.radius * 0.18);

    context.restore();
  }
}

class SlicedFruitHalf {
  constructor(x, y, radius, color, innerColor, value, direction, juiceColor) {
    this.x = x;
    this.y = y;
    this.radius = radius;
    this.color = color;
    this.innerColor = innerColor;
    this.value = value;
    this.direction = direction;
    this.vx = (Math.random() * 3 + 2.5) * direction;
    this.vy = -(Math.random() * 4 + 2);
    this.gravity = 0.28;
    this.rotation = 0;
    this.rotSpeed = (Math.random() * 0.15 + 0.08) * direction;
    this.alpha = 1;
    this.juiceColor = juiceColor;
  }
  update(dt) {
    this.x += this.vx * dt;
    this.y += this.vy * dt + 0.5 * this.gravity * dt * dt;
    this.vy += this.gravity * dt;
    this.rotation += this.rotSpeed * dt;
    this.alpha -= 0.02 * dt;
  }
  draw(context) {
    if (this.alpha <= 0) return;
    context.save();
    context.globalAlpha = Math.max(0, this.alpha);
    context.translate(this.x, this.y);
    context.rotate(this.rotation);

    context.beginPath();
    if (this.direction < 0) {
      context.arc(0, 0, this.radius, Math.PI * 0.5, Math.PI * 1.5);
    } else {
      context.arc(0, 0, this.radius, -Math.PI * 0.5, Math.PI * 0.5);
    }
    context.closePath();
    context.fillStyle = this.innerColor;
    context.fill();
    context.lineWidth = 3;
    context.strokeStyle = this.color;
    context.stroke();

    context.restore();
  }
}

class JuiceSplashParticle {
  constructor(x, y, color) {
    this.x = x;
    this.y = y;
    this.color = color;
    const angle = Math.random() * Math.PI * 2;
    const spd = Math.random() * 7 + 3;
    this.vx = Math.cos(angle) * spd;
    this.vy = Math.sin(angle) * spd;
    this.radius = Math.random() * 5 + 3;
    this.life = 1;
    this.decay = Math.random() * 0.035 + 0.025;
  }
  update(dt) {
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.vy += 0.18 * dt;
    this.life -= this.decay * dt;
  }
  draw(context) {
    if (this.life <= 0) return;
    context.save();
    context.globalAlpha = Math.max(0, this.life);
    context.beginPath();
    context.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
    context.fillStyle = this.color;
    context.fill();
    context.restore();
  }
}

class FloatingDojoText {
  constructor(x, y, text, color) {
    this.x = x;
    this.y = y;
    this.text = text;
    this.color = color;
    this.vy = -2.2;
    this.alpha = 1;
  }
  update(dt) {
    this.y += this.vy * dt;
    this.alpha -= 0.025 * dt;
  }
  draw(context) {
    if (this.alpha <= 0) return;
    context.save();
    context.globalAlpha = Math.max(0, this.alpha);
    context.font = "900 18px 'Noto Sans TC', sans-serif";
    context.textAlign = 'center';
    context.lineWidth = 3;
    context.strokeStyle = 'rgba(0,0,0,0.75)';
    context.strokeText(this.text, this.x, this.y);
    context.fillStyle = this.color;
    context.fillText(this.text, this.x, this.y);
    context.restore();
  }
}

function lineIntersectsCircle(p1, p2, circle) {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return false;

  const u = ((circle.x - p1.x) * dx + (circle.y - p1.y) * dy) / (len * len);
  const clampedU = Math.max(0, Math.min(1, u));
  const nearestX = p1.x + clampedU * dx;
  const nearestY = p1.y + clampedU * dy;

  return Math.hypot(circle.x - nearestX, circle.y - nearestY) <= circle.radius;
}

function recordMistakeForReview(value, reason) {
  if (!mistakesThisRound.some(m => m.value === value)) {
    mistakesThisRound.push({ value, reason });
  }
}

function processBladeStrike(p1, p2) {
  audio.playSwoosh();

  for (let i = bubbles.length - 1; i >= 0; i--) {
    const b = bubbles[i];
    if (!b.sliced && lineIntersectsCircle(p1, p2, b)) {
      b.sliced = true;

      slices.push(new SlicedFruitHalf(b.x - 6, b.y, b.radius, b.color, b.innerColor, b.value, -1, b.juiceColor));
      slices.push(new SlicedFruitHalf(b.x + 6, b.y, b.radius, b.color, b.innerColor, b.value, 1, b.juiceColor));

      for (let p = 0; p < 16; p++) {
        particles.push(new JuiceSplashParticle(b.x, b.y, b.juiceColor));
      }

      if (b.isClock) {
        audio.playClockChime();
        matchTimeLeft += 20;
        updateTimerDisplay();
        floatingTexts.push(new FloatingDojoText(b.x, b.y, "⏰ 時間 +20 秒！", "#38bdf8"));
      } else if (b.isTimeBomb) {
        audio.playTimePenalty();
        matchTimeLeft = Math.max(0, matchTimeLeft - 20);
        updateTimerDisplay();
        floatingTexts.push(new FloatingDojoText(b.x, b.y, "🧨 扣時 -20 秒！", "#ef4444"));
        if (matchTimeLeft <= 0) {
          bubbles.splice(i, 1);
          finishGameSession("時間扣光！修煉結束！");
          return;
        }
      } else if (b.isOne) {
        audio.playBombBlast();
        onesCut++;
        score = Math.max(0, score - 30);
        combo = 0;
        const reason = "1 既不是質數也不是合成數！";
        recordMistakeForReview(1, reason);
        updateScoreBanner();
        updateComboBanner();
        floatingTexts.push(new FloatingDojoText(b.x, b.y, "💣 切中 1！扣命 -1", "#ef4444"));
        triggerMathErrorToast(reason);
        loseLifeHeart();
      } else if (b.isPrime) {
        audio.playPrimeSlice();
        primesCut++;
        combo++;
        if (combo > maxCombo) maxCombo = combo;

        const comboBonus = Math.min(30, (combo - 1) * 5);
        const addedScore = 10 + comboBonus;
        score += addedScore;

        floatingTexts.push(new FloatingDojoText(b.x, b.y, `+${addedScore} 質數斬！`, "#4ade80"));
        updateScoreBanner();
        updateComboBanner();
      } else {
        audio.playMistakeBoing();
        compositesCut++;
        combo = 0;
        const reason = MathNinjaEngine.getFactorReason(b.value);
        recordMistakeForReview(b.value, reason);
        floatingTexts.push(new FloatingDojoText(b.x, b.y, "❌ 誤切合成數！", "#fb7185"));
        triggerMathErrorToast(reason);
        updateComboBanner();
        loseLifeHeart();
      }

      bubbles.splice(i, 1);
    }
  }
}

/* ================= HUD & TOAST HELPERS ================= */
function loseLifeHeart() {
  lives--;
  updateHeartsDisplay();
  if (lives <= 0) {
    finishGameSession("修煉生命耗盡！");
  }
}

function updateHeartsDisplay() {
  for (let i = 1; i <= 5; i++) {
    const heartEl = document.getElementById(`heart-${i}`);
    if (!heartEl) continue;
    heartEl.className = i <= lives ? "fa-solid fa-heart text-rose-500" : "fa-regular fa-heart text-slate-600";
  }
}

function updateScoreBanner() {
  const el = document.getElementById('score-counter');
  if (el) el.innerText = score;
}

function updateTimerDisplay() {
  const timerText = document.getElementById('championship-timer-text');
  if (!timerText) return;
  const mins = Math.floor(Math.max(0, matchTimeLeft) / 60);
  const secs = Math.max(0, matchTimeLeft) % 60;
  timerText.innerText = `${mins < 10 ? '0' : ''}${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

function updateComboBanner() {
  const banner = document.getElementById('combo-display');
  const numEl = document.getElementById('combo-num');
  if (!banner || !numEl) return;
  if (combo >= 2) {
    numEl.innerText = combo;
    banner.classList.remove('scale-0');
    banner.classList.add('scale-110');
    setTimeout(() => banner.classList.remove('scale-110'), 150);
  } else {
    banner.classList.add('scale-0');
  }
}

let errorToastTimeout = null;
function triggerMathErrorToast(text) {
  const toast = document.getElementById('math-error-banner');
  const eqEl = document.getElementById('math-error-equation');
  if (!toast || !eqEl) return;

  let cleanText = text;
  if (text.includes('(')) {
    cleanText = text.split('(')[0].trim();
  }
  eqEl.innerText = cleanText;

  toast.classList.remove('opacity-0', 'scale-90');
  toast.classList.add('opacity-100', 'scale-100');

  if (errorToastTimeout) clearTimeout(errorToastTimeout);
  errorToastTimeout = setTimeout(() => {
    toast.classList.remove('opacity-100', 'scale-100');
    toast.classList.add('opacity-0', 'scale-90');
  }, 1800);
}

/* ================= LAZY MEDIAPIPE & CAMERA ================= */
function loadMediaPipeHandsScript() {
  if (typeof window.Hands === 'function') {
    return Promise.resolve();
  }
  if (mediaPipeLoadPromise) {
    return mediaPipeLoadPromise;
  }
  mediaPipeLoadPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/@mediapipe/hands/hands.js';
    script.crossOrigin = 'anonymous';
    script.onload = () => resolve();
    script.onerror = () => {
      mediaPipeLoadPromise = null;
      reject(new Error('無法載入 MediaPipe Hands 模組'));
    };
    document.head.appendChild(script);
  });
  return mediaPipeLoadPromise;
}

async function initHandsModel() {
  if (handsInstance) return handsInstance;
  try {
    await loadMediaPipeHandsScript();
    handsInstance = new Hands({
      locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`
    });

    handsInstance.setOptions({
      maxNumHands: 1,
      modelComplexity: 0,
      minDetectionConfidence: 0.5,
      minTrackingConfidence: 0.5
    });

    handsInstance.onResults(handleHandResults);
    return handsInstance;
  } catch (e) {
    console.warn("無法加載 MediaPipe Hands:", e);
    return null;
  }
}

function stopCameraStream() {
  if (cameraFrameReq) {
    cancelAnimationFrame(cameraFrameReq);
    cameraFrameReq = null;
  }
  if (videoStream) {
    videoStream.getTracks().forEach(t => t.stop());
    videoStream = null;
  }
  if (videoElement) {
    videoElement.srcObject = null;
  }
}

async function startCameraLoop() {
  if (cameraFrameReq) cancelAnimationFrame(cameraFrameReq);

  async function processVideoFrame() {
    if (inputMode === 'camera' && currentGameState === 'PLAYING' && !isGamePaused && videoElement.readyState >= 2 && handsInstance) {
      try {
        await handsInstance.send({ image: videoElement });
      } catch (e) {}
    }
    if (inputMode === 'camera' && currentGameState === 'PLAYING') {
      cameraFrameReq = requestAnimationFrame(processVideoFrame);
    }
  }
  cameraFrameReq = requestAnimationFrame(processVideoFrame);
}

async function setupCameraDevice(onReadyCallback) {
  if (isCameraStarting) return;
  isCameraStarting = true;

  const overlay = document.getElementById('camera-loading-overlay');
  const desc = document.getElementById('cam-status-desc');

  overlay.classList.remove('hidden');
  desc.innerText = "正在載入 AI 手勢模型並請求前置鏡頭授權，請點選「允許」...";

  try {
    const model = await initHandsModel();
    if (!model) throw new Error("手勢模型初始化失敗");

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error("此瀏覽器環境不支援相機 API");
    }

    stopCameraStream();

    let stream = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user" },
        audio: false
      });
    } catch (firstErr) {
      console.warn("特定前置約束失敗，改用通用視訊請求:", firstErr);
      stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    }

    // 若等待授權期間玩家已按「切換為手指觸控」或離開遊戲，立即釋放鏡頭
    if (inputMode !== 'camera' || currentGameState === 'IDLE' || currentGameState === 'OVER') {
      stream.getTracks().forEach(t => t.stop());
      isCameraStarting = false;
      return;
    }

    videoStream = stream;
    videoElement.srcObject = stream;
    await videoElement.play();

    inputMode = 'camera';
    overlay.classList.add('hidden');
    document.getElementById('camera-pip').classList.remove('hidden');
    document.getElementById('ingame-mode-icon').className = "fa-solid fa-camera text-emerald-400";
    document.getElementById('ingame-mode-text').innerText = "手刀中";

    isCameraStarting = false;
    if (typeof onReadyCallback === 'function') {
      onReadyCallback();
    }
    startCameraLoop();
    triggerMathErrorToast("AI 手刀鏡頭已就緒！揮動食指即可切擊！");
  } catch (err) {
    console.warn("啟動鏡頭遭遇阻礙:", err);
    isCameraStarting = false;
    switchToTouchControl();
    if (typeof onReadyCallback === 'function') {
      onReadyCallback();
    }
    triggerMathErrorToast("鏡頭未啟動，已切換至手指觸控模式！");
  }
}

function switchToTouchControl() {
  inputMode = 'touch';
  stopCameraStream();
  document.getElementById('camera-loading-overlay').classList.add('hidden');
  document.getElementById('camera-pip').classList.add('hidden');
  document.getElementById('ingame-mode-icon').className = "fa-solid fa-hand-pointer text-cyan-400";
  document.getElementById('ingame-mode-text').innerText = "觸控中";

  if (currentGameState === 'WAITING_CAMERA') {
    beginActiveGameplay();
  }
}

function handleHandResults(results) {
  pipCtx.save();
  pipCtx.clearRect(0, 0, pipCanvas.width, pipCanvas.height);
  pipCtx.drawImage(results.image, 0, 0, pipCanvas.width, pipCanvas.height);

  if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
    const landmarks = results.multiHandLandmarks[0];
    const indexTip = landmarks[8];

    pipCtx.beginPath();
    pipCtx.arc(indexTip.x * pipCanvas.width, indexTip.y * pipCanvas.height, 6, 0, Math.PI * 2);
    pipCtx.fillStyle = '#10b981';
    pipCtx.fill();

    const screenX = (1 - indexTip.x) * canvasWidth;
    const screenY = indexTip.y * canvasHeight;
    onPointerMoveCoords(screenX, screenY);
  } else {
    lastPoint = null;
  }
  pipCtx.restore();
}

function onPointerMoveCoords(x, y) {
  if (currentGameState !== 'PLAYING' || isGamePaused) return;

  const current = { x, y, time: performance.now() };
  bladeTrail.push(current);

  if (bladeTrail.length > maxTrailPoints) {
    bladeTrail.shift();
  }

  if (lastPoint) {
    const dist = Math.hypot(current.x - lastPoint.x, current.y - lastPoint.y);
    if (dist > 10) {
      processBladeStrike(lastPoint, current);
    }
  }
  lastPoint = current;
}

/* ================= UNIFIED ZERO-SLIP POINTER HANDLING ================= */
let isPointerActive = false;

function getCanvasCoords(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (clientX - rect.left) * (canvasWidth / rect.width),
    y: (clientY - rect.top) * (canvasHeight / rect.height)
  };
}

canvas.addEventListener('pointerdown', (e) => {
  if (currentGameState !== 'PLAYING' || isGamePaused) return;
  e.preventDefault();
  e.stopPropagation();
  isPointerActive = true;
  const coords = getCanvasCoords(e.clientX, e.clientY);
  lastPoint = { x: coords.x, y: coords.y, time: performance.now() };
}, { passive: false });

window.addEventListener('pointermove', (e) => {
  if (!isPointerActive || currentGameState !== 'PLAYING' || isGamePaused) return;
  e.preventDefault();
  e.stopPropagation();
  const coords = getCanvasCoords(e.clientX, e.clientY);
  onPointerMoveCoords(coords.x, coords.y);
}, { passive: false });

window.addEventListener('pointerup', (e) => {
  if (isPointerActive) {
    e.preventDefault();
    isPointerActive = false;
    lastPoint = null;
  }
}, { passive: false });

window.addEventListener('pointercancel', () => {
  isPointerActive = false;
  lastPoint = null;
});

/* ================= RENDERING & GAME LOOP ================= */
function drawSwordTrail() {
  if (bladeTrail.length < 2) return;

  const now = performance.now();
  while (bladeTrail.length > 0 && now - bladeTrail[0].time > 170) {
    bladeTrail.shift();
  }
  if (bladeTrail.length < 2) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (let i = 1; i < bladeTrail.length; i++) {
    const p1 = bladeTrail[i - 1];
    const p2 = bladeTrail[i];
    const progress = i / bladeTrail.length;

    // 外層柔光（取代 shadowBlur）
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.strokeStyle = `rgba(56, 189, 248, ${progress * 0.45})`;
    ctx.lineWidth = progress * 16;
    ctx.stroke();

    // 內層刀鋒白光
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.strokeStyle = `rgba(255, 255, 255, ${progress})`;
    ctx.lineWidth = progress * 4.5;
    ctx.stroke();
  }

  ctx.restore();
}

function stopGameLoop() {
  if (gameLoopReq) {
    cancelAnimationFrame(gameLoopReq);
    gameLoopReq = null;
  }
}

function startGameLoop() {
  stopGameLoop();
  lastFrameTime = performance.now();
  gameLoopReq = requestAnimationFrame(gameLoop);
}

function gameLoop(now) {
  if (currentGameState !== 'PLAYING' || isGamePaused) {
    gameLoopReq = null;
    return;
  }

  const elapsedMs = now - lastFrameTime;
  lastFrameTime = now;
  // 以 60fps (16.6667ms) 為基準標準化，並限制最大步長避免切分頁回來暴衝
  const dt = Math.max(0.1, Math.min(3, elapsedMs / 16.6667));

  ctx.clearRect(0, 0, canvasWidth, canvasHeight);

  spawnTimer += dt;
  const maxOnScreen = (currentSpeedMode === 'slow') ? 1 : 2;

  if (spawnTimer >= spawnInterval && bubbles.length < maxOnScreen) {
    spawnTimer = 0;
    bubbles.push(new DojoBubble());
  }

  for (let i = bubbles.length - 1; i >= 0; i--) {
    const b = bubbles[i];
    b.update(dt);
    b.draw(ctx);

    if (b.y > canvasHeight + b.radius * 2 && b.vy > 0) {
      if (b.isPrime && !b.sliced) {
        combo = 0;
        updateComboBanner();
      }
      bubbles.splice(i, 1);
    }
  }

  for (let i = slices.length - 1; i >= 0; i--) {
    const s = slices[i];
    s.update(dt);
    s.draw(ctx);
    if (s.alpha <= 0) slices.splice(i, 1);
  }

  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.update(dt);
    p.draw(ctx);
    if (p.life <= 0) particles.splice(i, 1);
  }

  for (let i = floatingTexts.length - 1; i >= 0; i--) {
    const ft = floatingTexts[i];
    ft.update(dt);
    ft.draw(ctx);
    if (ft.alpha <= 0) floatingTexts.splice(i, 1);
  }

  drawSwordTrail();

  gameLoopReq = requestAnimationFrame(gameLoop);
}

/* ================= MATCH LIFECYCLE ================= */
function beginActiveGameplay() {
  if (currentGameState === 'PLAYING') return;
  currentGameState = 'PLAYING';
  isGamePaused = false;

  const pauseOverlay = document.getElementById('pause-overlay');
  if (pauseOverlay) pauseOverlay.classList.add('hidden');
  updatePauseButtonUI();

  if (gameTimerInterval) clearInterval(gameTimerInterval);
  gameTimerInterval = setInterval(() => {
    if (currentGameState === 'PLAYING' && !isGamePaused) {
      matchTimeLeft--;
      updateTimerDisplay();
      if (matchTimeLeft <= 0) {
        clearInterval(gameTimerInterval);
        finishGameSession(isChampionship ? "時間到！至尊大師修行圓滿！" : "時間到！一般修行圓滿完成！");
      }
    }
  }, 1000);

  startGameLoop();

  setTimeout(() => {
    if (currentGameState === 'PLAYING' && !isGamePaused && bubbles.length === 0) {
      bubbles.push(new DojoBubble());
    }
  }, 400);
}

function updatePauseButtonUI() {
  const icon = document.getElementById('pause-btn-icon');
  if (!icon) return;
  icon.className = isGamePaused ? "fa-solid fa-play text-emerald-400" : "fa-solid fa-pause text-amber-300";
}

function togglePauseGame() {
  if (currentGameState !== 'PLAYING') return;
  isGamePaused = !isGamePaused;
  const pauseOverlay = document.getElementById('pause-overlay');

  if (isGamePaused) {
    stopGameLoop();
    if (pauseOverlay) pauseOverlay.classList.remove('hidden');
  } else {
    if (pauseOverlay) pauseOverlay.classList.add('hidden');
    startGameLoop();
    if (inputMode === 'camera') startCameraLoop();
  }
  updatePauseButtonUI();
}

function launchNinjaBattle() {
  audio.init();
  showSection('arena-section');

  requestAnimationFrame(() => {
    resizeGameCanvas();
    setTimeout(resizeGameCanvas, 60);
  });

  stopGameLoop();
  if (gameTimerInterval) clearInterval(gameTimerInterval);

  score = 0;
  lives = 5;
  combo = 0;
  maxCombo = 0;
  primesCut = 0;
  compositesCut = 0;
  onesCut = 0;
  mistakesThisRound = [];
  isGamePaused = false;
  spawnTimer = 0;
  bubbles.length = 0;
  slices.length = 0;
  particles.length = 0;
  floatingTexts.length = 0;
  bladeTrail.length = 0;
  lastPoint = null;
  ctx.clearRect(0, 0, canvasWidth, canvasHeight);

  const stageBadge = document.getElementById('game-stage-badge');
  const timerText = document.getElementById('championship-timer-text');

  if (isChampionship) {
    stageBadge.innerHTML = '👑 至尊大師 1~100 (極速)';
    matchTimeLeft = 300;
    timerText.innerText = "05:00";
    spawnInterval = 90;
  } else {
    let diffName = '🌱 1~20';
    if (currentDifficulty === 2) diffName = '⚡ 1~50';
    if (currentDifficulty === 3) diffName = '🔥 1~100';

    let speedName = '🐢 慢速';
    if (currentSpeedMode === 'normal') speedName = '🍙 一般';
    if (currentSpeedMode === 'fast') speedName = '⚡ 極速';

    stageBadge.innerHTML = `${diffName} • ${speedName}`;
    matchTimeLeft = 180;
    timerText.innerText = "03:00";

    if (currentSpeedMode === 'slow') {
      spawnInterval = 135;
    } else if (currentSpeedMode === 'normal') {
      spawnInterval = 105;
    } else {
      spawnInterval = 85;
    }
  }

  updateHeartsDisplay();
  updateScoreBanner();
  updateComboBanner();
  updatePauseButtonUI();

  if (inputMode === 'camera') {
    currentGameState = 'WAITING_CAMERA';
    setupCameraDevice(() => {
      if (currentGameState === 'WAITING_CAMERA') {
        beginActiveGameplay();
      }
    });
  } else {
    switchToTouchControl();
    beginActiveGameplay();
  }
}

function renderMistakesReview() {
  const box = document.getElementById('modal-mistakes-container');
  const listEl = document.getElementById('modal-mistakes-list');
  if (!box || !listEl) return;

  if (mistakesThisRound.length === 0) {
    box.classList.add('hidden');
    listEl.innerHTML = '';
    return;
  }

  box.classList.remove('hidden');
  listEl.innerHTML = mistakesThisRound.map(m => {
    const shortReason = m.reason.includes('(') ? m.reason.split('(')[0].trim() : m.reason;
    return `<div class="bg-rose-950/60 border border-rose-700/60 rounded-lg px-2.5 py-1 text-[11px] text-rose-100 flex items-center justify-between gap-2">
      <span class="font-black text-rose-300">誤切 ${escapeHtml(m.value)}</span>
      <span class="font-mono text-amber-300 font-bold">${escapeHtml(shortReason)}</span>
    </div>`;
  }).join('');
}

function finishGameSession(reasonText) {
  currentGameState = 'OVER';
  isGamePaused = false;
  stopGameLoop();
  if (gameTimerInterval) clearInterval(gameTimerInterval);
  stopCameraStream();
  audio.playBombBlast();

  document.getElementById('modal-final-score').innerText = score;
  document.getElementById('modal-max-combo').innerText = maxCombo;
  const primeCutEl = document.getElementById('modal-primes-cut');
  if (primeCutEl) primeCutEl.innerText = primesCut;
  const accuracyText = computeCutAccuracy(primesCut, compositesCut, onesCut);
  const accuracyEl = document.getElementById('modal-accuracy');
  if (accuracyEl) accuracyEl.innerText = accuracyText || '—';
  const cutDetailEl = document.getElementById('modal-cut-detail');
  if (cutDetailEl) {
    cutDetailEl.innerText = `斬中質數 ${primesCut} 個 ・ 誤切合成數 ${compositesCut} 次 ・ 誤切「1」${onesCut} 次（漏斬、時鐘、扣時炸彈不計）`;
  }

  renderMistakesReview();

  let rankTitle = "下忍見習生 🍙";
  if (score >= 200) rankTitle = "中忍質數快刀手 🗡️";
  if (score >= 450) rankTitle = "上忍因數結界師 ⚡";
  if (score >= 700) rankTitle = "神忍質數仙人 🐉✨";
  if (isChampionship && score >= 850) rankTitle = "至尊忍界之王 👑🔥";

  document.getElementById('modal-ninja-rank').innerText = reasonText
    ? `${reasonText} 獲得稱號：${rankTitle}`
    : `獲得稱號：${rankTitle}`;

  recordGameResultToTeacherDatabase(score, {
    isChampionship,
    matchTimeLeft,
    currentSpeedMode,
    currentDifficulty,
    primesCut,
    compositesCut,
    onesCut,
    maxCombo
  });

  document.getElementById('game-over-modal').classList.remove('hidden');
}
