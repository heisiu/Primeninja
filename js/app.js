/* UI Navigation, Event Bindings, Teacher PIN Gate, & Initialization */
let isTeacherUnlocked = false;

function showSection(sectionId) {
  document.getElementById('login-section').classList.add('hidden');
  document.getElementById('mode-section').classList.add('hidden');
  document.getElementById('arena-section').classList.add('hidden');
  document.getElementById('teacher-section').classList.add('hidden');
  document.getElementById('game-over-modal').classList.add('hidden');

  const target = document.getElementById(sectionId);
  if (target) target.classList.remove('hidden');

  const mainScroll = document.getElementById('main-scroll-container');
  if (mainScroll) {
    if (sectionId === 'arena-section') {
      mainScroll.style.overflowX = 'hidden';
      mainScroll.style.overflowY = 'hidden';
    } else {
      mainScroll.style.overflowX = 'hidden';
      mainScroll.style.overflowY = 'auto';
    }
  }
}

function openTeacherAdminDirectly(e) {
  if (e) e.preventDefault();
  audio.init();

  const requiredPin = (typeof TEACHER_PIN !== 'undefined' ? String(TEACHER_PIN) : (window.TEACHER_PIN || '')).trim();
  if (requiredPin && !isTeacherUnlocked) {
    const pinModal = document.getElementById('teacher-pin-modal');
    const pinInput = document.getElementById('teacher-pin-input');
    const pinError = document.getElementById('teacher-pin-error');
    if (pinModal && pinInput) {
      pinInput.value = '';
      if (pinError) pinError.classList.add('hidden');
      pinModal.classList.remove('hidden');
      setTimeout(() => pinInput.focus(), 50);
      return;
    }
  }

  enterTeacherSection();
}

function enterTeacherSection() {
  showSection('teacher-section');
  renderTeacherRecordsTable();
  fetchScoresFromGoogleSheet();
}

function verifyTeacherPin() {
  const requiredPin = (typeof TEACHER_PIN !== 'undefined' ? String(TEACHER_PIN) : (window.TEACHER_PIN || '')).trim();
  const pinInput = document.getElementById('teacher-pin-input');
  const pinError = document.getElementById('teacher-pin-error');
  const pinModal = document.getElementById('teacher-pin-modal');

  if (!pinInput) return;
  if (pinInput.value.trim() === requiredPin) {
    isTeacherUnlocked = true;
    if (pinModal) pinModal.classList.add('hidden');
    enterTeacherSection();
  } else {
    if (pinError) pinError.classList.remove('hidden');
    pinInput.value = '';
    pinInput.focus();
  }
}

function returnToHomeAndCleanup() {
  currentGameState = 'IDLE';
  isGamePaused = false;
  stopGameLoop();
  if (gameTimerInterval) clearInterval(gameTimerInterval);
  stopCameraStream();
  showSection('login-section');
  fetchScoresFromGoogleSheet();
}

// Teacher PIN modal bindings
const pinConfirmBtn = document.getElementById('teacher-pin-confirm-btn');
const pinCancelBtn = document.getElementById('teacher-pin-cancel-btn');
const pinInputEl = document.getElementById('teacher-pin-input');
if (pinConfirmBtn) pinConfirmBtn.addEventListener('click', verifyTeacherPin);
if (pinCancelBtn) {
  pinCancelBtn.addEventListener('click', () => {
    document.getElementById('teacher-pin-modal').classList.add('hidden');
  });
}
if (pinInputEl) {
  pinInputEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') verifyTeacherPin();
  });
}

// Teacher filters
document.getElementById('filter-speed-select').addEventListener('change', renderTeacherRecordsTable);
document.getElementById('filter-range-select').addEventListener('change', renderTeacherRecordsTable);
document.getElementById('filter-mode-select').addEventListener('change', renderTeacherRecordsTable);

document.querySelectorAll('.tgrade-pill').forEach(pill => {
  pill.addEventListener('click', () => {
    document.querySelectorAll('.tgrade-pill').forEach(p => {
      p.className = "tgrade-pill px-2.5 py-1 text-[11px] font-bold rounded-lg border border-slate-600 bg-slate-900 text-slate-300 cursor-pointer";
    });
    pill.className = "tgrade-pill px-2.5 py-1 text-[11px] font-black rounded-lg border-2 border-indigo-400 bg-indigo-600 text-white cursor-pointer";
    teacherGradeFilter = pill.getAttribute('data-tgrade');
    renderTeacherRecordsTable();
  });
});

// Fullscreen toggle
const fullscreenBtn = document.getElementById('toggle-fullscreen-btn');
if (fullscreenBtn) {
  fullscreenBtn.addEventListener('click', () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  });
}

// CSV Export (respects current filters & escapes CSV cells)
document.getElementById('teacher-export-csv-btn').addEventListener('click', () => {
  const recordsToExport = getFilteredTeacherRecords();
  let csv = "\uFEFF排名,年級,班別,學號,出刀速度,修煉賽事,質數範圍,斬爆質數數,最大連擊,最高得分,耗時秒數,修煉時間,誤切合成數,誤切1,答對率\n";
  const speedMap = { slow: '慢速(沉思)', normal: '一般(標準)', fast: '極速(高手)' };
  const modeMap = { normal: '一般修行賽', master: '終極大師賽' };
  const rangeMap = { 1: '1~20初階', 2: '1~50進階', 3: '1~100魔王' };

  recordsToExport.forEach((r, idx) => {
    const accuracyText = formatRecordAccuracy(r);
    const compositesValue = (r.compositesCut == null) ? '' : r.compositesCut;
    const onesValue = (r.onesCut == null) ? '' : r.onesCut;
    const rowCells = [
      idx + 1,
      r.grade,
      r.class,
      `${r.studentNo}號`,
      speedMap[r.speed] || r.speed,
      modeMap[r.mode] || r.mode,
      rangeMap[r.range] || r.range,
      r.primesCut || 0,
      r.maxCombo || 0,
      r.score,
      r.duration || 180,
      r.time || '',
      compositesValue,
      onesValue,
      accuracyText
    ].map(escapeCsvCell);
    csv += rowCells.join(',') + "\n";
  });

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `真鐸學校_質數忍者修煉紀錄表_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  triggerMathErrorToast(`已匯出 ${recordsToExport.length} 筆質數修煉成績 CSV！`);
});

document.getElementById('teacher-reset-btn').addEventListener('click', () => {
  teacherRecords = [];
  renderTeacherRecordsTable();
  triggerMathErrorToast("已清除本機快取數據！");
});

document.getElementById('teacher-reload-btn').addEventListener('click', () => {
  fetchScoresFromGoogleSheet();
  triggerMathErrorToast("正在從 Google Sheet 重新載入最新數據！");
});

// Student No dropdown (01..40)
const studentSelect = document.getElementById('student-no-select');
for (let i = 1; i <= 40; i++) {
  const numStr = i < 10 ? `0${i}` : `${i}`;
  const opt = document.createElement('option');
  opt.value = numStr;
  opt.innerText = `${numStr} 號同學`;
  studentSelect.appendChild(opt);
}
studentSelect.value = "01";

// Grade & Class selectors
document.querySelectorAll('.grade-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.grade-btn').forEach(b => {
      b.className = "grade-btn py-1.5 text-xs font-extrabold rounded-xl border-2 border-indigo-200 bg-white text-indigo-900 hover:border-indigo-400 transition cursor-pointer";
    });
    btn.className = "grade-btn py-1.5 text-xs font-extrabold rounded-xl border-2 border-indigo-500 bg-indigo-600 text-white shadow-md active-grade cursor-pointer";
    currentUser.grade = btn.getAttribute('data-grade');
    renderLeaderboard(currentUser.grade);
  });
});

document.querySelectorAll('.class-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.class-btn').forEach(b => {
      b.className = "class-btn p-2 rounded-xl border-2 border-indigo-200 bg-white text-slate-700 font-bold text-center transition hover:border-indigo-300 cursor-pointer";
    });
    btn.className = "class-btn p-2 rounded-xl border-2 border-indigo-500 bg-indigo-50 text-indigo-950 font-bold text-center active-class transition cursor-pointer";
    currentUser.className = btn.getAttribute('data-class');
  });
});

document.querySelectorAll('.ltab').forEach(tab => {
  tab.addEventListener('click', () => {
    renderLeaderboard(tab.getAttribute('data-ltab'));
  });
});

// Navigation buttons
document.getElementById('official-start-btn').addEventListener('click', () => {
  audio.init();
  const sNo = studentSelect.value || "01";
  currentUser.isGuest = false;
  currentUser.studentNo = sNo;

  document.getElementById('nav-user-badge').classList.remove('hidden');
  document.getElementById('nav-user-text').innerText = `${currentUser.grade} ${currentUser.className} ${currentUser.studentNo}號`;

  showSection('mode-section');
});

document.getElementById('guest-start-btn').addEventListener('click', () => {
  audio.init();
  currentUser.isGuest = true;
  document.getElementById('nav-user-badge').classList.remove('hidden');
  document.getElementById('nav-user-text').innerText = `訪客忍者 (體驗模式)`;
  showSection('mode-section');
});

document.getElementById('back-to-login-btn').addEventListener('click', () => {
  showSection('login-section');
});

document.getElementById('nav-home-btn').addEventListener('click', returnToHomeAndCleanup);
document.getElementById('quick-teacher-btn').addEventListener('click', openTeacherAdminDirectly);
document.getElementById('bottom-teacher-btn').addEventListener('click', openTeacherAdminDirectly);
document.getElementById('teacher-back-home-btn').addEventListener('click', () => {
  showSection('login-section');
});

// Mode & difficulty selectors
document.querySelectorAll('.diff-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    if (isChampionship) {
      triggerMathErrorToast("🏆 終極大師賽已鎖定「1 至 100 魔王級」！");
      return;
    }

    currentDifficulty = parseInt(btn.getAttribute('data-difficulty'), 10);

    document.querySelectorAll('.diff-btn').forEach(b => {
      const isMaster = b.getAttribute('data-difficulty') === '3';
      const spanClass = isMaster ? 'col-span-2 w-full' : '';

      if (b === btn) {
        b.className = `diff-btn ${spanClass} p-2.5 rounded-2xl border-2 border-amber-500 bg-amber-50 shadow-sm text-left relative overflow-hidden transition active:scale-95 active-diff cursor-pointer`;
      } else {
        b.className = `diff-btn ${spanClass} p-2.5 rounded-2xl border-2 border-slate-200 bg-white hover:border-amber-300 text-left relative overflow-hidden transition active:scale-95 cursor-pointer`;
      }
    });
  });
});

document.querySelectorAll('.speed-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    if (isChampionship) {
      triggerMathErrorToast("🏆 終極大師賽已鎖定「極速」！");
      return;
    }

    currentSpeedMode = btn.getAttribute('data-speed');
    document.querySelectorAll('.speed-btn').forEach(b => {
      if (b === btn) {
        b.className = "speed-btn p-2 rounded-2xl border-2 border-amber-500 bg-amber-50 text-amber-950 text-center active-speed transition cursor-pointer";
      } else {
        b.className = "speed-btn p-2 rounded-2xl border-2 border-slate-200 bg-white hover:border-amber-300 text-slate-800 text-center transition cursor-pointer";
      }
    });
  });
});

const normalMatchBtn = document.getElementById('mode-normal-match');
const masterMatchBtn = document.getElementById('mode-master-match');

normalMatchBtn.addEventListener('click', () => {
  isChampionship = false;
  normalMatchBtn.className = "match-mode-btn p-2.5 rounded-2xl border-2 border-indigo-500 bg-indigo-50 text-indigo-950 text-left active-match transition cursor-pointer";
  masterMatchBtn.className = "match-mode-btn p-2.5 rounded-2xl border-2 border-slate-200 bg-white hover:border-amber-400 text-slate-800 text-left transition relative overflow-hidden cursor-pointer";

  document.querySelectorAll('.diff-btn').forEach(b => {
    b.style.pointerEvents = 'auto';
    const isMaster = b.getAttribute('data-difficulty') === '3';
    const spanClass = isMaster ? 'col-span-2 w-full' : '';
    const dVal = parseInt(b.getAttribute('data-difficulty'), 10);
    if (dVal === currentDifficulty) {
      b.className = `diff-btn ${spanClass} p-2.5 rounded-2xl border-2 border-amber-500 bg-amber-50 shadow-sm text-left relative overflow-hidden transition active:scale-95 active-diff cursor-pointer`;
    } else {
      b.className = `diff-btn ${spanClass} p-2.5 rounded-2xl border-2 border-slate-200 bg-white hover:border-amber-300 text-left relative overflow-hidden transition active:scale-95 cursor-pointer`;
    }
  });

  document.querySelectorAll('.speed-btn').forEach(b => {
    b.style.pointerEvents = 'auto';
    if (b.getAttribute('data-speed') === currentSpeedMode) {
      b.className = "speed-btn p-2 rounded-2xl border-2 border-amber-500 bg-amber-50 text-amber-950 text-center active-speed transition cursor-pointer";
    } else {
      b.className = "speed-btn p-2 rounded-2xl border-2 border-slate-200 bg-white hover:border-amber-300 text-slate-800 text-center transition cursor-pointer";
    }
  });
});

masterMatchBtn.addEventListener('click', () => {
  isChampionship = true;
  masterMatchBtn.className = "match-mode-btn p-2.5 rounded-2xl border-2 border-amber-500 bg-gradient-to-r from-amber-50 to-orange-50 text-amber-950 text-left active-match shadow-md transition relative overflow-hidden cursor-pointer";
  normalMatchBtn.className = "match-mode-btn p-2.5 rounded-2xl border-2 border-slate-200 bg-white hover:border-indigo-300 text-slate-700 text-left transition cursor-pointer";

  currentDifficulty = 3;
  currentSpeedMode = 'fast';

  document.querySelectorAll('.diff-btn').forEach(b => {
    const isMaster = b.getAttribute('data-difficulty') === '3';
    const spanClass = isMaster ? 'col-span-2 w-full' : '';
    if (isMaster) {
      b.className = `diff-btn ${spanClass} p-2.5 rounded-2xl border-2 border-rose-500 bg-rose-50 text-left relative overflow-hidden transition active:scale-95 cursor-default`;
      b.style.pointerEvents = 'auto';
    } else {
      b.className = `diff-btn ${spanClass} p-2.5 rounded-2xl border-2 border-slate-200 bg-slate-100 opacity-40 text-slate-400 text-left relative overflow-hidden transition cursor-not-allowed`;
      b.style.pointerEvents = 'none';
    }
  });

  document.querySelectorAll('.speed-btn').forEach(b => {
    if (b.getAttribute('data-speed') === 'fast') {
      b.className = "speed-btn p-2 rounded-2xl border-2 border-rose-500 bg-rose-50 text-rose-950 text-center transition cursor-default";
      b.style.pointerEvents = 'auto';
    } else {
      b.className = "speed-btn p-2 rounded-2xl border-2 border-slate-200 bg-slate-100 opacity-40 text-slate-400 text-center transition cursor-not-allowed";
      b.style.pointerEvents = 'none';
    }
  });

  triggerMathErrorToast("🏆 終極大師賽：已強制鎖定 1~100 魔王級與極速！");
});

// Control mode selection
document.getElementById('select-camera-mode').addEventListener('click', () => {
  inputMode = 'camera';
  document.getElementById('select-camera-mode').className = "control-btn p-2.5 rounded-2xl border-2 border-emerald-500 bg-emerald-50 text-emerald-950 text-left active-control transition cursor-pointer";
  document.getElementById('select-touch-mode').className = "control-btn p-2.5 rounded-2xl border-2 border-slate-200 bg-white hover:border-indigo-300 text-slate-800 text-left transition cursor-pointer";
});
document.getElementById('select-touch-mode').addEventListener('click', () => {
  inputMode = 'touch';
  document.getElementById('select-touch-mode').className = "control-btn p-2.5 rounded-2xl border-2 border-emerald-500 bg-emerald-50 text-emerald-950 text-left active-control transition cursor-pointer";
  document.getElementById('select-camera-mode').className = "control-btn p-2.5 rounded-2xl border-2 border-slate-200 bg-white hover:border-indigo-300 text-slate-800 text-left transition cursor-pointer";
});

// Sound toggle
document.getElementById('toggle-sound-btn').addEventListener('click', () => {
  audio.init();
  const isMuted = audio.toggleMute();
  const icon = document.getElementById('sound-icon');
  if (isMuted) {
    icon.className = "fa-solid fa-volume-xmark text-slate-400";
  } else {
    icon.className = "fa-solid fa-volume-high text-amber-700";
  }
});

// In-game controls
document.getElementById('skip-camera-loading-btn').addEventListener('click', () => {
  switchToTouchControl();
});

document.getElementById('ingame-toggle-mode-btn').addEventListener('click', () => {
  audio.init();
  if (inputMode === 'touch') {
    setupCameraDevice();
  } else {
    switchToTouchControl();
  }
});

const pauseBtn = document.getElementById('ingame-pause-btn');
const resumeBtn = document.getElementById('resume-game-btn');
if (pauseBtn) pauseBtn.addEventListener('click', togglePauseGame);
if (resumeBtn) resumeBtn.addEventListener('click', togglePauseGame);

// Launch & Game Over Modal buttons
document.getElementById('launch-game-btn').addEventListener('click', launchNinjaBattle);
document.getElementById('modal-play-again-btn').addEventListener('click', launchNinjaBattle);
document.getElementById('modal-return-home-btn').addEventListener('click', returnToHomeAndCleanup);

window.onload = () => {
  resizeGameCanvas();
  renderLeaderboard('P4');
  fetchScoresFromGoogleSheet();
};
