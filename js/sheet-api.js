/* Google Sheet Sync, Leaderboard (deduplicated per student), & Teacher Records */
let currentUser = {
  isGuest: false,
  grade: 'P4',
  className: '信班',
  studentNo: '01'
};

let leaderboardData = {
  P1: [], P2: [], P3: [], P4: [], P5: [], P6: []
};

let teacherRecords = [];
let teacherGradeFilter = 'ALL';
let currentLeaderboardGrade = 'P4';

function escapeHtml(value) {
  if (value == null) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeCsvCell(value) {
  if (value == null) return '';
  let str = String(value);
  // 防止試算表公式注入
  if (/^[=+\-@\t\r]/.test(str)) {
    str = "'" + str;
  }
  if (/[",\r\n]/.test(str)) {
    return '"' + str.replace(/"/g, '""') + '"';
  }
  return str;
}

function getSheetUrl() {
  return (typeof GOOGLE_SHEET_APP_URL !== 'undefined' && GOOGLE_SHEET_APP_URL)
    ? GOOGLE_SHEET_APP_URL
    : (window.GOOGLE_SHEET_APP_URL || "");
}

function getNinjaTitleByRank(rank, score) {
  if (rank === 1) return score >= 700 ? "真鐸忍皇至尊" : "初代火影神忍";
  if (rank === 2) return "暗部千鳥總長";
  if (rank === 3) return "大玉螺旋丸手";
  if (rank === 4) return "因數照妖鏡手";
  return "神速切果小神忍";
}

function buildDeduplicatedTop5(gradeRecs) {
  // 按「班別 + 學號」去重，每位同學只保留最高分一筆進入前 5 名
  const bestByStudent = new Map();
  for (const r of gradeRecs) {
    const key = `${r.class || ''}|${r.studentNo || ''}`;
    const existing = bestByStudent.get(key);
    if (!existing || Number(r.score) > Number(existing.score)) {
      bestByStudent.set(key, r);
    }
  }
  const uniqueList = Array.from(bestByStudent.values())
    .sort((a, b) => Number(b.score) - Number(a.score))
    .slice(0, 5);

  return uniqueList.map((r, idx) => ({
    rank: idx + 1,
    class: r.class,
    studentNo: r.studentNo,
    ninjaTitle: getNinjaTitleByRank(idx + 1, Number(r.score) || 0),
    score: Number(r.score) || 0
  }));
}

async function fetchScoresFromGoogleSheet() {
  const sheetUrl = getSheetUrl();
  if (!sheetUrl) return;

  const badge = document.getElementById('cloud-sync-badge');
  const text = document.getElementById('cloud-sync-text');
  const spinner = document.getElementById('reload-spinner');
  if (spinner) spinner.classList.add('animate-spin');
  if (text) text.innerText = "同步試算表中...";

  try {
    const response = await fetch(`${sheetUrl}?action=getLeaderboard&t=${Date.now()}`);
    if (!response.ok) throw new Error("Network response not ok");

    const resData = await response.json();
    if (resData && resData.status === 'success' && Array.isArray(resData.records)) {
      const grades = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6'];
      grades.forEach(g => {
        leaderboardData[g] = [];
      });

      teacherRecords = resData.records;
      teacherRecords.sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0));

      grades.forEach(g => {
        const gradeRecs = teacherRecords.filter(r => r.grade === g);
        if (gradeRecs.length > 0) {
          leaderboardData[g] = buildDeduplicatedTop5(gradeRecs);
        }
      });

      if (badge) {
        badge.className = "text-[10px] bg-emerald-100 text-emerald-800 font-black px-2 py-0.5 rounded-full flex items-center space-x-1";
        if (text) text.innerText = "Google Sheet 已連線";
      }
      renderLeaderboard(currentLeaderboardGrade);
      renderTeacherRecordsTable();
    }
  } catch (err) {
    console.warn("Google Sheet 連線延遲或試算表尚無數據:", err);
    if (badge) {
      badge.className = "text-[10px] bg-slate-100 text-slate-700 font-bold px-2 py-0.5 rounded-full flex items-center space-x-1";
      if (text) text.innerText = "試算表待記錄";
    }
  } finally {
    if (spinner) spinner.classList.remove('animate-spin');
  }
}

async function uploadScoreToGoogleSheet(record) {
  const sheetUrl = getSheetUrl();
  if (!sheetUrl || currentUser.isGuest) return;

  const modalStatus = document.getElementById('modal-cloud-status');
  if (modalStatus) {
    modalStatus.className = "text-[11px] text-cyan-300 font-bold py-1 px-3 bg-cyan-950/60 rounded-full inline-flex items-center space-x-1 border border-cyan-800/60 mb-3";
    modalStatus.innerHTML = `<i class="fa-solid fa-spinner animate-spin"></i><span>正在送出至 Google Sheet 試算表...</span>`;
  }

  try {
    // 僅使用單一 POST 請求，避免與 Image GET 同時發送造成試算表重複寫入兩筆
    await fetch(sheetUrl, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(record)
    });

    if (modalStatus) {
      modalStatus.className = "text-[11px] text-emerald-300 font-bold py-1 px-3 bg-emerald-950/60 rounded-full inline-flex items-center space-x-1 border border-emerald-800/60 mb-3";
      modalStatus.innerHTML = `<i class="fa-solid fa-check text-emerald-400"></i><span>成績已送出至 Google Sheet 試算表！</span>`;
    }

    setTimeout(fetchScoresFromGoogleSheet, 1800);
  } catch (err) {
    console.warn("上傳至試算表時發生錯誤:", err);
    if (modalStatus) {
      modalStatus.className = "text-[11px] text-amber-300 font-bold py-1 px-3 bg-amber-950/60 rounded-full inline-flex items-center space-x-1 border border-amber-800/60 mb-3";
      modalStatus.innerHTML = `<i class="fa-solid fa-triangle-exclamation text-amber-400"></i><span>雲端連線失敗，已先保留於本機！</span>`;
    }
  }
}

function renderLeaderboard(gradeKey) {
  currentLeaderboardGrade = gradeKey;
  const listContainer = document.getElementById('leaderboard-list');
  if (!listContainer) return;
  listContainer.innerHTML = '';
  const list = (leaderboardData[gradeKey] || []).slice(0, 5);

  document.querySelectorAll('.ltab').forEach(tab => {
    if (tab.getAttribute('data-ltab') === gradeKey) {
      tab.className = "ltab px-2.5 py-1 text-[11px] font-bold rounded-lg border-2 border-indigo-500 bg-indigo-50 text-indigo-700 font-black cursor-pointer";
    } else {
      tab.className = "ltab px-2.5 py-1 text-[11px] font-bold rounded-lg border border-slate-200 bg-white text-slate-600 cursor-pointer";
    }
  });

  if (list.length === 0) {
    listContainer.innerHTML = `
      <div class="text-center py-6 text-slate-400">
        <div class="text-2xl mb-1">🍙</div>
        <div class="font-extrabold text-xs text-slate-500">該年級暫無修煉紀錄</div>
        <div class="text-[10px] text-slate-400 mt-0.5">等待第一位真鐸神忍拔刀出征！</div>
      </div>
    `;
    return;
  }

  list.forEach((item) => {
    const row = document.createElement('div');
    let rankBadge = `#${item.rank}`;
    let rowBg = "bg-white hover:bg-slate-50";
    let tierPill = "";

    if (item.rank === 1) {
      rankBadge = "🥇 1";
      rowBg = "bg-gradient-to-r from-amber-100/90 via-amber-50 to-orange-50/70 border border-amber-300 shadow-sm";
      tierPill = `<span class="text-[9px] bg-gradient-to-r from-amber-500 to-rose-500 text-white font-black px-1.5 py-0.5 rounded-md shadow-xs">👑 超影神忍</span>`;
    } else if (item.rank === 2) {
      rankBadge = "🥈 2";
      rowBg = "bg-gradient-to-r from-slate-100 via-indigo-50/40 to-slate-50 border border-slate-300 shadow-xs";
      tierPill = `<span class="text-[9px] bg-slate-700 text-slate-100 font-extrabold px-1.5 py-0.5 rounded-md">⚡ 暗部總長</span>`;
    } else if (item.rank === 3) {
      rankBadge = "🥉 3";
      rowBg = "bg-gradient-to-r from-amber-50/80 to-amber-100/40 border border-amber-200/90";
      tierPill = `<span class="text-[9px] bg-amber-700 text-amber-100 font-bold px-1.5 py-0.5 rounded-md">🗡️ 上忍精英</span>`;
    } else if (item.rank === 4) {
      rankBadge = "#4";
      rowBg = "bg-white border border-slate-200/90";
      tierPill = `<span class="text-[9px] bg-indigo-100 text-indigo-800 font-semibold px-1.5 py-0.5 rounded-md">🥋 特別上忍</span>`;
    } else if (item.rank === 5) {
      rankBadge = "#5";
      rowBg = "bg-white border border-slate-200/80";
      tierPill = `<span class="text-[9px] bg-emerald-100 text-emerald-800 font-semibold px-1.5 py-0.5 rounded-md">🍙 精英中忍</span>`;
    }

    row.className = `grid grid-cols-12 items-center py-2 px-2 rounded-xl transition ${rowBg}`;
    row.innerHTML = `
      <div class="col-span-2 text-center font-black ${item.rank <= 3 ? 'text-amber-700 text-xs font-black' : 'text-slate-500 text-xs'}">${escapeHtml(rankBadge)}</div>
      <div class="col-span-2 text-center text-indigo-950 font-black text-xs">${escapeHtml(item.class)}</div>
      <div class="col-span-5 text-left pl-2 flex flex-col justify-center min-w-0">
        <div class="flex items-center space-x-1">
          <span class="font-extrabold text-slate-800 text-xs whitespace-nowrap">${escapeHtml(item.studentNo)}號</span>
          ${tierPill}
        </div>
        <span class="text-[11px] font-bold text-indigo-900 tracking-tight whitespace-nowrap overflow-visible">
          ${escapeHtml(item.ninjaTitle)}
        </span>
      </div>
      <div class="col-span-3 text-right pr-2">
        <span class="font-black text-amber-600 text-xs">${escapeHtml(item.score)}</span>
        <span class="text-[10px] text-slate-500 font-bold">分</span>
      </div>
    `;
    listContainer.appendChild(row);
  });
}

function formatRecordAccuracy(rec) {
  if (!rec) return '';
  if (typeof rec.accuracy === 'string') return rec.accuracy;
  if (rec.compositesCut != null || rec.onesCut != null) {
    return computeCutAccuracy(rec.primesCut || 0, rec.compositesCut || 0, rec.onesCut || 0);
  }
  return '';
}

function getFilteredTeacherRecords() {
  const speedEl = document.getElementById('filter-speed-select');
  const rangeEl = document.getElementById('filter-range-select');
  const modeEl = document.getElementById('filter-mode-select');
  const speedVal = speedEl ? speedEl.value : 'ALL';
  const rangeVal = rangeEl ? rangeEl.value : 'ALL';
  const modeVal = modeEl ? modeEl.value : 'ALL';

  const filtered = teacherRecords.filter(r => {
    if (teacherGradeFilter !== 'ALL' && r.grade !== teacherGradeFilter) return false;
    if (speedVal !== 'ALL' && r.speed !== speedVal) return false;
    if (rangeVal !== 'ALL' && String(r.range) !== rangeVal) return false;
    if (modeVal !== 'ALL' && r.mode !== modeVal) return false;
    return true;
  });

  filtered.sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0));
  return filtered;
}

function renderTeacherRecordsTable() {
  const tbody = document.getElementById('teacher-records-tbody');
  if (!tbody) return;
  tbody.innerHTML = '';

  const filtered = getFilteredTeacherRecords();
  const countEl = document.getElementById('filtered-records-count');
  if (countEl) countEl.innerText = filtered.length;

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" class="text-center py-6 text-slate-500 text-xs">查無符合條件的質數修煉紀錄</td></tr>`;
    return;
  }

  filtered.forEach((rec, idx) => {
    const tr = document.createElement('tr');
    tr.className = "hover:bg-slate-800/50 transition";

    let rankBadge = `#${idx + 1}`;
    if (idx === 0) rankBadge = '🥇 第1名';
    if (idx === 1) rankBadge = '🥈 第2名';
    if (idx === 2) rankBadge = '🥉 第3名';

    const speedBadge = rec.speed === 'slow' ? '🐢 慢速' : (rec.speed === 'fast' ? '⚡ 極速' : '🍙 一般');
    const modeBadge = rec.mode === 'master' ? '🏆 終極大師' : '🥋 一般修行';
    const rangeText = Number(rec.range) === 3 ? '🔥 1~100' : (Number(rec.range) === 2 ? '⚡ 1~50' : '🌱 1~20');
    const comboInfo = `${escapeHtml(rec.primesCut || 0)}個 <span class="text-amber-400 text-[10px]">(${escapeHtml(rec.maxCombo || 0)}連)</span>`;
    const accuracyText = formatRecordAccuracy(rec);
    const accuracyShown = accuracyText || '—';
    const mistakeDetail = (rec.compositesCut != null || rec.onesCut != null)
      ? `<div class="text-[10px] text-slate-400">合成 ${escapeHtml(rec.compositesCut || 0)} / 1號 ${escapeHtml(rec.onesCut || 0)}</div>`
      : '';

    tr.innerHTML = `
      <td class="py-2.5 px-3 font-bold text-amber-400 whitespace-nowrap">${rankBadge}</td>
      <td class="py-2.5 px-2 text-slate-200 font-semibold whitespace-nowrap">${escapeHtml(rec.grade)} ${escapeHtml(rec.class)} (${escapeHtml(rec.studentNo)}號)</td>
      <td class="py-2.5 px-2 whitespace-nowrap"><span class="text-cyan-300 font-bold">${modeBadge}</span> <span class="text-slate-400 text-[10px]">(${speedBadge})</span></td>
      <td class="py-2.5 px-2 text-amber-300 font-bold whitespace-nowrap">${rangeText}</td>
      <td class="py-2.5 px-2 text-center text-emerald-300 font-bold whitespace-nowrap">${comboInfo}</td>
      <td class="py-2.5 px-2 text-center whitespace-nowrap"><span class="text-cyan-200 font-black">${escapeHtml(accuracyShown)}</span>${mistakeDetail}</td>
      <td class="py-2.5 px-3 text-right font-black text-yellow-400 whitespace-nowrap">${escapeHtml(rec.score)} 分</td>
      <td class="py-2.5 px-3 text-right text-slate-400 whitespace-nowrap">${escapeHtml(rec.duration || 180)}秒</td>
    `;
    tbody.appendChild(tr);
  });
}

function recordGameResultToTeacherDatabase(finalScore, stats) {
  if (currentUser.isGuest) return;

  const durationSpent = stats.isChampionship
    ? (300 - Math.max(0, stats.matchTimeLeft))
    : (180 - Math.max(0, stats.matchTimeLeft));

  const record = {
    id: 'R' + (teacherRecords.length + 1),
    grade: currentUser.grade,
    class: currentUser.className,
    studentNo: currentUser.studentNo,
    speed: stats.currentSpeedMode,
    mode: stats.isChampionship ? 'master' : 'normal',
    range: stats.currentDifficulty,
    primesCut: stats.primesCut,
    compositesCut: stats.compositesCut,
    onesCut: stats.onesCut,
    wrongCuts: stats.compositesCut + stats.onesCut,
    accuracy: computeCutAccuracy(stats.primesCut, stats.compositesCut, stats.onesCut),
    maxCombo: stats.maxCombo,
    score: finalScore,
    duration: Math.max(1, durationSpent),
    time: new Date().toISOString().replace('T', ' ').slice(0, 16)
  };

  teacherRecords.unshift(record);
  teacherRecords.sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0));

  uploadScoreToGoogleSheet(record);
}
