// HANU TKB Preview - Schedule tab
const PORTAL_URLS = ['*://dangkyhocphan.hanu.edu.vn/*', '*://qldt.hanu.edu.vn/*'];
const DAY_HEADERS = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ Nhật'];
const PERIOD_TIMES = [
  '5:30','6:20',  // Tiết 1-2 (Ca 1: 5:30-7:10)
  '7:10','7:55',  // Tiết 3-4
  '8:40',         // Tiết 5 (Ca 2: 7:10-9:15)
  '9:30','10:15', // Tiết 6-7
  '11:00',        // Tiết 8 (Ca 3: 9:30-11:35)
  '12:20','13:05',// Tiết 9-10
  '13:50',        // Tiết 11 (Ca 4: 12:20-14:25)
  '14:40','15:25',// Tiết 12-13
  '16:10',        // Tiết 14 (Ca 5: 14:40-16:45)
];
const PERIODS = PERIOD_TIMES.length;
// Catppuccin Latte (Light) & Mocha (Dark) course card palettes
const COURSE_COLORS = [
  '#dce6fb','#f7e0f0','#ddf0d9','#fbe3d2','#eadcfb',
  '#d5eeef','#f9edd3','#d4effa','#e3e7fc','#f8d8df',
  '#d6ecf1','#f8dfdf','#f9dce0','#f7e5e0'
];
const COURSE_COLORS_DARK = [
  '#2c334a','#3e2f44','#2c3b36','#3f3132','#362d49',
  '#293a3e','#3f3936','#2a3846','#32344b','#3e2b38',
  '#283546','#3d303c','#3d2d3a','#3d333d'
];
const THEME_STORAGE_KEY = 'themeMode';
const THEME_LOCAL_KEY = 'hanu-tkb-theme';
const THEME_META = {
  light:  { icon: 'fa-sun',     label: 'Light Mode (Latte)' },
  dark:   { icon: 'fa-moon',    label: 'Dark Mode (Mocha)' },
  system: { icon: 'fa-desktop', label: 'Mặc định theo hệ thống' },
};

let courses = [];
let colorMap = {};
let weekOffset = 0;
let userNavigatedWeek = false;
let printRestore = null;
let printForceLight = false;
let themeMode = 'system';
let toastTimer = null;
const tooltipDataMap = new WeakMap();

function systemPrefersDark() {
  return typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function resolveTheme(mode) {
  if (mode === 'light' || mode === 'dark') return mode;
  return systemPrefersDark() ? 'dark' : 'light';
}

function isDarkTheme() {
  return !printForceLight && resolveTheme(themeMode) === 'dark';
}

// Apply cached theme immediately to avoid flash before DOMContentLoaded
try {
  const cachedTheme = typeof localStorage !== 'undefined' ? localStorage.getItem(THEME_LOCAL_KEY) : null;
  if (cachedTheme && THEME_META[cachedTheme]) themeMode = cachedTheme;
} catch {}
if (typeof document !== 'undefined' && document.documentElement) {
  document.documentElement.setAttribute('data-theme', resolveTheme(themeMode));
}

function parseDate(s) { const [d,m,y]=s.split('/').map(Number); return new Date(y<100?2000+y:y,m-1,d); }
function getMonday(d) { d=new Date(d); const day=d.getDay(); d.setDate(d.getDate()+(day===0?-6:1-day)); d.setHours(0,0,0,0); return d; }
function fmt(d) { return `${String(d.getDate()).padStart(2,'0')}/${String(d.getMonth()+1).padStart(2,'0')}`; }
function fmtFull(d) { return `${fmt(d)}/${d.getFullYear()}`; }
function fmtDateTime(d) {
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${fmtFull(d)} ${hh}:${mm}`;
}
function dayToIdx(day) { return day===0?6:day-2; }

function sessionDates(dateRange) {
  if (!dateRange) return null;
  const m = dateRange.match(/(\d{1,2}\/\d{1,2}\/\d{2,4})/g);
  if (!m) return null;
  return { start: parseDate(m[0]), end: m.length>=2 ? parseDate(m[1]) : parseDate(m[0]) };
}

function inWeek(session, monday) {
  const d = sessionDates(session.dateRange);
  if (!d) return true;
  const di = dayToIdx(session.day);
  if (di < 0 || di > 6) {
    const sun = new Date(monday); sun.setDate(sun.getDate()+6); sun.setHours(23,59,59,999);
    return d.start <= sun && d.end >= monday;
  }
  const sessionDate = new Date(monday);
  sessionDate.setDate(sessionDate.getDate() + di);
  sessionDate.setHours(0, 0, 0, 0);
  return sessionDate >= d.start && sessionDate <= d.end;
}

function weekLabel(m) {
  const sun = new Date(m);
  sun.setDate(sun.getDate() + 6);
  return `${fmt(m)} - ${fmt(sun)}`;
}

function getDefaultWeekOffset(courseList, now = new Date()) {
  let earliestStart = null;
  for (const c of courseList) {
    for (const s of c.sessions) {
      const d = sessionDates(s.dateRange);
      if (!d) continue;
      if (!earliestStart || d.start < earliestStart) {
        earliestStart = d.start;
      }
    }
  }
  if (!earliestStart) return 0;

  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  if (today < earliestStart) {
    const todayMon = getMonday(today);
    const firstMon = getMonday(earliestStart);
    return Math.round((firstMon.getTime() - todayMon.getTime()) / (7 * 86400000));
  }
  return 0;
}

function findBestWeek(courseList) {
  const candidateTimes = new Set();
  for (const c of courseList) {
    for (const s of c.sessions) {
      const d = sessionDates(s.dateRange);
      if (!d) continue;
      const cur = getMonday(d.start);
      const endMon = getMonday(d.end);
      let guard = 0;
      while (cur <= endMon && guard < 52) {
        candidateTimes.add(cur.getTime());
        cur.setDate(cur.getDate() + 7);
        guard++;
      }
    }
  }

  if (!candidateTimes.size) {
    const fallback = getMonday(new Date());
    fallback.setDate(fallback.getDate() + weekOffset * 7);
    candidateTimes.add(fallback.getTime());
  }

  const sortedMondays = [...candidateTimes].sort((a, b) => a - b);
  let bestMonday = new Date(sortedMondays[0]);
  let bestCourseIds = new Set();
  let bestSessionCount = -1;

  for (const ts of sortedMondays) {
    const mon = new Date(ts);
    const courseIds = new Set();
    let sessionCount = 0;
    for (const c of courseList) {
      for (const s of c.sessions) {
        if (inWeek(s, mon)) {
          courseIds.add(c.id);
          sessionCount++;
        }
      }
    }
    if (
      courseIds.size > bestCourseIds.size ||
      (courseIds.size === bestCourseIds.size && sessionCount > bestSessionCount)
    ) {
      bestMonday = mon;
      bestCourseIds = courseIds;
      bestSessionCount = sessionCount;
    }
  }

  const missingCourses = courseList.filter(c => !bestCourseIds.has(c.id));
  return {
    monday: bestMonday,
    coveredCount: bestCourseIds.size,
    missingCourses,
  };
}

function updatePrintMeta(monday, coveredCount, missingCourses) {
  const sun = new Date(monday);
  sun.setDate(sun.getDate() + 6);

  const weekInfo = document.getElementById('print-week-info');
  if (weekInfo) {
    weekInfo.textContent = `Tuần ${fmtFull(monday)} - ${fmtFull(sun)} (${coveredCount}/${courses.length} môn)`;
  }

  const notice = document.getElementById('print-missing-notice');
  if (notice) {
    if (missingCourses.length > 0) {
      const names = missingCourses.map(c => `${c.courseCode} - ${c.courseName}`).join(', ');
      notice.textContent = '';
      const strong = document.createElement('strong');
      const warnIcon = document.createElement('i');
      warnIcon.className = 'fa-solid fa-triangle-exclamation';
      warnIcon.setAttribute('aria-hidden', 'true');
      strong.append(warnIcon, document.createTextNode(` Lưu ý: Có ${missingCourses.length} môn không trùng lịch với tuần hiển thị`));
      notice.appendChild(strong);
      notice.appendChild(document.createTextNode(` (học ở tuần riêng: ${names}). Xem đầy đủ trong bảng danh sách bên dưới.`));
      notice.classList.remove('hidden');
    } else {
      notice.textContent = '';
      notice.classList.add('hidden');
    }
  }

  const footerMeta = document.getElementById('print-footer-meta');
  if (footerMeta) {
    footerMeta.textContent = `Xuất lúc ${fmtDateTime(new Date())} • dangkyhocphan.hanu.edu.vn`;
  }
}

function exportPdf() {
  if (!courses.length) return;
  const best = findBestWeek(courses);
  const todayMon = getMonday(new Date());
  const bestOffset = Math.round((best.monday.getTime() - todayMon.getTime()) / (7 * 86400000));

  printRestore = { weekOffset, title: document.title };
  printForceLight = true;
  document.documentElement.setAttribute('data-theme', 'light');
  weekOffset = bestOffset;
  updateUI();
  updatePrintMeta(best.monday, best.coveredCount, best.missingCourses);
  document.title = 'HANU-TKB-Preview';
  window.print();
}

function restoreAfterPrint() {
  const notice = document.getElementById('print-missing-notice');
  if (notice) {
    notice.textContent = '';
    notice.classList.add('hidden');
  }
  const wasForcedLight = printForceLight;
  printForceLight = false;
  if (wasForcedLight) {
    document.documentElement.setAttribute('data-theme', resolveTheme(themeMode));
  }
  if (!printRestore) {
    if (wasForcedLight && courses.length) updateUI();
    return;
  }
  weekOffset = printRestore.weekOffset;
  document.title = printRestore.title;
  printRestore = null;
  updateUI();
}

function closeThemeMenu() {
  const menu = document.getElementById('theme-menu');
  const btn = document.getElementById('theme-btn');
  if (menu) menu.classList.add('hidden');
  if (btn) btn.setAttribute('aria-expanded', 'false');
}

function toggleThemeMenu() {
  const menu = document.getElementById('theme-menu');
  const btn = document.getElementById('theme-btn');
  if (!menu || !btn) return;
  const willOpen = menu.classList.contains('hidden');
  menu.classList.toggle('hidden', !willOpen);
  btn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
}

function applyTheme(mode, { rerender = true } = {}) {
  const validMode = THEME_META[mode] ? mode : 'system';
  themeMode = validMode;
  const resolved = printForceLight ? 'light' : resolveTheme(validMode);
  if (document.documentElement) {
    document.documentElement.setAttribute('data-theme', resolved);
  }

  const iconEl = document.getElementById('theme-btn-icon');
  const btnEl = document.getElementById('theme-btn');
  const meta = THEME_META[validMode];
  if (iconEl) iconEl.className = `fa-solid ${meta.icon}`;
  if (btnEl) {
    btnEl.title = `Giao diện: ${meta.label}`;
    btnEl.setAttribute('aria-label', `Giao diện: ${meta.label}`);
  }

  document.querySelectorAll('#theme-menu .theme-option').forEach(opt => {
    opt.setAttribute('aria-checked', opt.dataset.themeValue === validMode ? 'true' : 'false');
  });

  if (rerender && courses.length) updateUI();
}

async function setThemeMode(mode) {
  const validMode = THEME_META[mode] ? mode : 'system';
  applyTheme(validMode);
  try { localStorage.setItem(THEME_LOCAL_KEY, validMode); } catch {}
  try { await chrome.storage.local.set({ [THEME_STORAGE_KEY]: validMode }); } catch {}
}

async function initThemeSwitcher() {
  applyTheme(themeMode, { rerender: false });

  try {
    const stored = await chrome.storage.local.get([THEME_STORAGE_KEY]);
    if (stored[THEME_STORAGE_KEY] && THEME_META[stored[THEME_STORAGE_KEY]]) {
      applyTheme(stored[THEME_STORAGE_KEY], { rerender: false });
      try { localStorage.setItem(THEME_LOCAL_KEY, stored[THEME_STORAGE_KEY]); } catch {}
    }
  } catch {}

  const btn = document.getElementById('theme-btn');
  const menu = document.getElementById('theme-menu');
  const switcher = document.getElementById('theme-switcher');
  if (btn) {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleThemeMenu();
    });
  }
  if (menu) {
    menu.querySelectorAll('.theme-option').forEach(opt => {
      opt.addEventListener('click', () => {
        closeThemeMenu();
        setThemeMode(opt.dataset.themeValue);
      });
    });
  }
  document.addEventListener('click', (e) => {
    if (switcher && !switcher.contains(e.target)) closeThemeMenu();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeThemeMenu();
  });

  if (typeof window.matchMedia === 'function') {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onSystemChange = () => {
      if (themeMode === 'system') applyTheme('system');
    };
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onSystemChange);
    } else if (typeof mq.addListener === 'function') {
      mq.addListener(onSystemChange);
    }
  }
}

function showToast(message, isError = false) {
  const el = document.getElementById('toast');
  if (!el) return;
  clearTimeout(toastTimer);
  el.textContent = message;
  el.classList.toggle('error', isError);
  el.classList.remove('hidden');
  toastTimer = setTimeout(() => el.classList.add('hidden'), 3500);
}

// ---- Smooth custom tooltip ----
const tooltipState = {
  el: null,
  activeTarget: null,
  visible: false,
  showTimer: null,
  hideTimer: null,
  warmUntil: 0,
  rafId: null,
  curX: 0,
  curY: 0,
  targetX: 0,
  targetY: 0,
  lastPointerX: 0,
  lastPointerY: 0,
};

function renderTooltipContent(el, data) {
  el.textContent = '';

  const head = document.createElement('div');
  head.className = 'tt-head';

  const code = document.createElement('span');
  code.className = 'tt-code';
  code.textContent = data.code;

  const badge = document.createElement('span');
  badge.className = `tt-badge ${data.isTheory ? 'theory' : 'practice'}`;
  badge.textContent = data.isTheory ? 'Lý thuyết' : 'Thực hành';

  head.append(code, badge);
  el.appendChild(head);

  if (data.title) {
    const title = document.createElement('div');
    title.className = 'tt-title';
    title.textContent = data.title;
    el.appendChild(title);
  }

  if (data.rows && data.rows.length) {
    const rows = document.createElement('div');
    rows.className = 'tt-rows';
    for (const [label, value] of data.rows) {
      const row = document.createElement('div');
      row.className = 'tt-row';
      const lbl = document.createElement('span');
      lbl.className = 'tt-label';
      lbl.textContent = `${label}:`;
      const val = document.createElement('span');
      val.textContent = value;
      row.append(lbl, val);
      rows.appendChild(row);
    }
    el.appendChild(rows);
  }
}

function clampTooltipPos(clientX, clientY) {
  const el = tooltipState.el;
  const pad = 8;
  const offsetX = 14;
  const offsetY = 16;
  const w = el ? el.offsetWidth : 240;
  const h = el ? el.offsetHeight : 90;
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  let x = clientX + offsetX;
  if (x + w + pad > vw) x = clientX - w - offsetX;
  x = Math.max(pad, Math.min(x, vw - w - pad));

  let y = clientY + offsetY;
  if (y + h + pad > vh) y = clientY - h - 12;
  y = Math.max(pad, Math.min(y, vh - h - pad));

  return { x, y };
}

function stepTooltipFollow() {
  tooltipState.rafId = null;
  if (!tooltipState.visible || !tooltipState.el) return;

  const dx = tooltipState.targetX - tooltipState.curX;
  const dy = tooltipState.targetY - tooltipState.curY;
  if (Math.abs(dx) < 0.35 && Math.abs(dy) < 0.35) {
    tooltipState.curX = tooltipState.targetX;
    tooltipState.curY = tooltipState.targetY;
    tooltipState.el.style.transform = `translate3d(${tooltipState.curX}px, ${tooltipState.curY}px, 0)`;
    return;
  }

  tooltipState.curX += dx * 0.28;
  tooltipState.curY += dy * 0.28;
  tooltipState.el.style.transform = `translate3d(${tooltipState.curX.toFixed(2)}px, ${tooltipState.curY.toFixed(2)}px, 0)`;
  tooltipState.rafId = requestAnimationFrame(stepTooltipFollow);
}

function startTooltipFollow() {
  if (!tooltipState.rafId && tooltipState.visible) {
    tooltipState.rafId = requestAnimationFrame(stepTooltipFollow);
  }
}

function showTooltipFor(target, snapPosition) {
  const el = tooltipState.el;
  if (!el || !target || !target.isConnected) return;
  const data = tooltipDataMap.get(target);
  if (!data) return;

  renderTooltipContent(el, data);
  const pos = clampTooltipPos(tooltipState.lastPointerX, tooltipState.lastPointerY);
  tooltipState.targetX = pos.x;
  tooltipState.targetY = pos.y;

  if (snapPosition || !tooltipState.visible) {
    tooltipState.curX = pos.x;
    tooltipState.curY = pos.y;
    el.style.transform = `translate3d(${pos.x}px, ${pos.y}px, 0)`;
  } else {
    startTooltipFollow();
  }

  tooltipState.visible = true;
  el.setAttribute('aria-hidden', 'false');
  el.classList.add('visible');
}

function hideTooltipImmediate() {
  clearTimeout(tooltipState.showTimer);
  clearTimeout(tooltipState.hideTimer);
  if (tooltipState.rafId) {
    cancelAnimationFrame(tooltipState.rafId);
    tooltipState.rafId = null;
  }
  if (tooltipState.visible) {
    tooltipState.warmUntil = Date.now() + 220;
  }
  tooltipState.visible = false;
  tooltipState.activeTarget = null;
  if (tooltipState.el) {
    tooltipState.el.classList.remove('visible');
    tooltipState.el.setAttribute('aria-hidden', 'true');
  }
}

function initTooltip() {
  tooltipState.el = document.getElementById('course-tooltip');
  if (!tooltipState.el) return;

  const findTipTarget = (node) => {
    if (!node || typeof node.closest !== 'function') return null;
    if (node.closest('.remove-btn')) return null;
    const hit = node.closest('.course-card, .sched-item');
    return hit && tooltipDataMap.has(hit) ? hit : null;
  };

  document.addEventListener('pointerover', (e) => {
    const target = findTipTarget(e.target);
    if (!target) return;

    tooltipState.lastPointerX = e.clientX;
    tooltipState.lastPointerY = e.clientY;
    clearTimeout(tooltipState.hideTimer);

    if (target === tooltipState.activeTarget && tooltipState.visible) return;
    tooltipState.activeTarget = target;
    clearTimeout(tooltipState.showTimer);

    // Already visible or within warm handoff window: switch immediately (0ms)
    if (tooltipState.visible || Date.now() < tooltipState.warmUntil) {
      showTooltipFor(target, !tooltipState.visible);
    } else {
      tooltipState.showTimer = setTimeout(() => {
        if (tooltipState.activeTarget === target) {
          showTooltipFor(target, true);
        }
      }, 90);
    }
  });

  document.addEventListener('pointermove', (e) => {
    tooltipState.lastPointerX = e.clientX;
    tooltipState.lastPointerY = e.clientY;
    if (!tooltipState.activeTarget) return;
    if (!tooltipState.activeTarget.isConnected) {
      hideTooltipImmediate();
      return;
    }
    if (!tooltipState.visible) return;
    const pos = clampTooltipPos(e.clientX, e.clientY);
    tooltipState.targetX = pos.x;
    tooltipState.targetY = pos.y;
    startTooltipFollow();
  }, { passive: true });

  document.addEventListener('pointerout', (e) => {
    if (!tooltipState.activeTarget) return;
    const fromTarget = findTipTarget(e.target);
    const toTarget = findTipTarget(e.relatedTarget);
    if (fromTarget && fromTarget === toTarget) return;
    if (toTarget) return;

    clearTimeout(tooltipState.showTimer);
    clearTimeout(tooltipState.hideTimer);
    tooltipState.hideTimer = setTimeout(hideTooltipImmediate, 80);
  });

  document.addEventListener('pointerdown', hideTooltipImmediate, true);
  window.addEventListener('blur', hideTooltipImmediate);
  document.addEventListener('scroll', hideTooltipImmediate, true);
}

function openExportModal() {
  if (!courses.length) return;
  const modal = document.getElementById('export-modal');
  if (modal) modal.classList.remove('hidden');
}

function closeExportModal() {
  const modal = document.getElementById('export-modal');
  if (modal) modal.classList.add('hidden');
}

function exportJson() {
  if (!courses.length) return;
  closeExportModal();
  const now = new Date();
  const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const filename = `hanu-tkb-${stamp}.json`;
  const payload = {
    app: 'HANU TKB Preview',
    version: 1,
    exportedAt: now.toISOString(),
    courses,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast(`Đã xuất ${courses.length} môn ra file ${filename}.`);
}

function parseImportedJson(rawText) {
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('File JSON không hợp lệ hoặc bị lỗi cú pháp.');
  }

  const rawList = Array.isArray(parsed)
    ? parsed
    : (parsed && Array.isArray(parsed.courses) ? parsed.courses : null);
  if (!rawList) {
    throw new Error('Cấu trúc file JSON không đúng định dạng của HANU TKB Preview.');
  }

  const dedup = new Map();
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const courseCode = String(item.courseCode ?? '').trim();
    const courseName = String(item.courseName ?? '').trim();
    if (!courseCode || !courseName || !Array.isArray(item.sessions)) continue;

    const group = String(item.group ?? '').trim();
    const rawTo = String(item.to ?? '').trim();
    const to = rawTo === '-' ? '' : rawTo;
    const credits = Math.max(0, parseInt(item.credits, 10) || 0);

    const sessions = [];
    for (const s of item.sessions) {
      if (!s || typeof s !== 'object') continue;
      const day = Number(s.day);
      const start = Number(s.start);
      const end = Number(s.end);
      const validDay = day === 0 || (Number.isInteger(day) && day >= 2 && day <= 7);
      if (!validDay || !Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end < start) continue;
      const session = {
        day,
        start,
        end,
        dateRange: String(s.dateRange ?? '').trim(),
        isTheory: s.isTheory !== false,
      };
      if (typeof s.teacher === 'string' && s.teacher.trim()) {
        session.teacher = s.teacher.trim();
      }
      sessions.push(session);
    }

    const id = `${courseCode}_${group}_${to}`;
    dedup.set(id, { id, courseCode, courseName, group, to, credits, sessions });
  }

  const imported = [...dedup.values()];
  if (!imported.length) {
    throw new Error('Không tìm thấy môn học hợp lệ nào trong file JSON.');
  }
  return imported;
}

async function importJsonFile(file) {
  if (!file) return;
  if (!file.name.toLowerCase().endsWith('.json')) {
    showToast('Chỉ hỗ trợ nhập file định dạng .json.', true);
    return;
  }

  try {
    const text = await file.text();
    const imported = parseImportedJson(text);
    const totalCredits = imported.reduce((sum, c) => sum + c.credits, 0);

    if (courses.length > 0) {
      const ok = confirm(
        `Hiện đang có ${courses.length} môn trong danh sách.\n` +
        `Nhập file này sẽ thay thế bằng ${imported.length} môn (${totalCredits} tín chỉ) từ ${file.name}.\n\nTiếp tục?`
      );
      if (!ok) return;
    }

    courses = imported;
    colorMap = {};
    userNavigatedWeek = false;
    weekOffset = getDefaultWeekOffset(imported);
    await chrome.storage.local.set({ selectedCourses: imported, lastUpdated: Date.now() });
    updateUI();
    showToast(`Đã nhập ${imported.length} môn (${totalCredits} tín chỉ) từ ${file.name}.`);
  } catch (err) {
    showToast(err.message || 'Không thể đọc file JSON.', true);
  }
}

function getColor(id) {
  if (colorMap[id] === undefined) colorMap[id] = Object.keys(colorMap).length % COURSE_COLORS.length;
  const palette = isDarkTheme() ? COURSE_COLORS_DARK : COURSE_COLORS;
  return palette[colorMap[id]];
}

function buildGrid() {
  const mon = getMonday(new Date()); mon.setDate(mon.getDate()+weekOffset*7);
  const grid = Array.from({length:PERIODS}, () => Array.from({length:7}, () => []));
  for (const c of courses) {
    for (const s of c.sessions) {
      if (!inWeek(s, mon)) continue;
      const di = dayToIdx(s.day);
      for (let p = s.start; p <= s.end; p++) {
        const pi = p-1;
        if (pi>=0 && pi<PERIODS && di>=0 && di<7) grid[pi][di].push({course:c, session:s});
      }
    }
  }
  return grid;
}

function conflicts(grid) {
  const c = [];
  for (let p=0;p<PERIODS;p++) for (let d=0;d<7;d++) {
    const uniqueCourses = new Map();
    for (const e of grid[p][d]) uniqueCourses.set(e.course.id, e.course);
    if (uniqueCourses.size > 1) {
      c.push({ day: d, period: p + 1, courses: [...uniqueCourses.values()] });
    }
  }
  return c;
}

function formatCourseLabel(course) {
  const groupPart = course.to ? `N${course.group}-T${course.to}` : `N${course.group}`;
  return `${course.courseCode} (${groupPart})`;
}

function renderHeader() {
  const mon = getMonday(new Date()); mon.setDate(mon.getDate()+weekOffset*7);
  const thead = document.querySelector('#schedule-grid thead');
  thead.innerHTML = '';
  const tr = document.createElement('tr');
  const th0 = document.createElement('th'); th0.innerHTML = 'Tiết<br><small>Giờ</small>'; tr.appendChild(th0);
  for (let d=0;d<7;d++) {
    const th = document.createElement('th');
    const dt = new Date(mon);
    dt.setDate(dt.getDate() + d);
    th.innerHTML = `${DAY_HEADERS[d]}<br><small>${fmt(dt)}</small>`;
    tr.appendChild(th);
  }
  thead.appendChild(tr);
}

function renderGrid(grid, confl) {
  const cs = new Set(confl.map(c=>`${c.day}:${c.period}`));
  const tbody = document.querySelector('#schedule-grid tbody');
  tbody.innerHTML = '';
  for (let p=0;p<PERIODS;p++) {
    const tr = document.createElement('tr');
    const td0 = document.createElement('td');
    td0.innerHTML = `<b>${p+1}</b><br><small>${PERIOD_TIMES[p]}</small>`;
    tr.appendChild(td0);
    for (let d=0;d<7;d++) {
      const td = document.createElement('td');
      if (cs.has(`${d}:${p+1}`)) td.classList.add('tkb-trung');
      for (const e of grid[p][d]) td.appendChild(card(e.course, e.session));
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  }
}

function card(course, session) {
  const div = document.createElement('div');
  div.className = `course-card ${session.isTheory?'theory':'practice'}`;
  div.style.backgroundColor = getColor(course.id);

  const dayLabel = session.day === 0 ? 'Chủ Nhật' : `Thứ ${session.day}`;
  const groupMeta = course.to ? `Nhóm ${course.group} • Tổ ${course.to}` : `Nhóm ${course.group}`;
  const rows = [
    ['Lớp', `${groupMeta} (${course.credits} TC)`],
    ['Giờ học', `${dayLabel}, Tiết ${session.start}–${session.end}`],
  ];
  if (session.teacher) rows.push(['Giảng viên', session.teacher]);
  if (session.dateRange) rows.push(['Thời gian', session.dateRange]);
  tooltipDataMap.set(div, {
    code: course.courseCode,
    title: course.courseName,
    isTheory: session.isTheory,
    rows,
  });

  const a=document.createElement('div');a.className='code';a.textContent=course.courseCode;
  const b=document.createElement('div');b.className='name';b.textContent=course.courseName;
  const c=document.createElement('div');c.className='meta';c.textContent=`N${course.group}`;
  const x=document.createElement('button');x.className='remove-btn';x.type='button';x.setAttribute('aria-label','Bỏ môn');
  const xi=document.createElement('i');xi.className='fa-solid fa-xmark';xi.setAttribute('aria-hidden','true');
  x.appendChild(xi);
  x.addEventListener('click',e=>{e.stopPropagation();hideTooltipImmediate();removeCourse(course.id);});
  div.appendChild(a);div.appendChild(b);div.appendChild(c);div.appendChild(x);
  return div;
}

function updateUI() {
  hideTooltipImmediate();
  const mc = document.getElementById('main-content');
  const gc = document.getElementById('grid-container');
  const es = document.getElementById('empty-state');
  const wn = document.getElementById('week-nav');
  const cl = document.getElementById('course-list-section');
  const ep = document.getElementById('export-btn');
  const cb = document.getElementById('clear-btn');
  if (!courses.length) {
    if (mc) mc.classList.add('hidden');
    gc.classList.add('hidden');wn.classList.add('hidden');es.classList.remove('hidden');cl.classList.add('hidden');
    if (ep) ep.disabled = true;
    if (cb) cb.disabled = true;
    document.getElementById('total-credits').textContent='0 TC';
    document.getElementById('course-count').textContent='0';
    document.getElementById('course-credits').textContent='0';
    const bar=document.getElementById('conflict-bar');if(bar)bar.classList.add('hidden');
    return;
  }
  if (mc) mc.classList.remove('hidden');
  if (ep) ep.disabled = false;
  if (cb) cb.disabled = false;
  gc.classList.remove('hidden');wn.classList.remove('hidden');es.classList.add('hidden');cl.classList.remove('hidden');
  const g=buildGrid();const cf=conflicts(g);
  renderHeader();renderGrid(g,cf);
  renderCourseList();
  const tc=courses.reduce((s,c)=>s+c.credits,0);
  document.getElementById('total-credits').textContent=`${tc} TC`;
  const mon=getMonday(new Date());mon.setDate(mon.getDate()+weekOffset*7);
  document.getElementById('week-label').textContent=weekLabel(mon);
  let bar=document.getElementById('conflict-bar');
  if(!cf.length){if(bar)bar.classList.add('hidden');}
  else{
    if(!bar){bar=document.createElement('div');bar.id='conflict-bar';document.getElementById('week-nav').after(bar);}
    bar.classList.remove('hidden');
    bar.textContent = '';
    const strong = document.createElement('strong');
    const warnIcon = document.createElement('i');
    warnIcon.className = 'fa-solid fa-triangle-exclamation';
    warnIcon.setAttribute('aria-hidden', 'true');
    strong.append(warnIcon, document.createTextNode(' Trùng lịch'));
    const conflictCourseLabels = new Map();
    for (const item of cf) {
      for (const course of item.courses) {
        if (!conflictCourseLabels.has(course.id)) {
          conflictCourseLabels.set(course.id, formatCourseLabel(course));
        }
      }
    }
    bar.append(strong, document.createTextNode(` ${cf.length} vị trí — ${[...conflictCourseLabels.values()].join(', ')}`));
  }
}

function renderCourseList() {
  const tbody = document.querySelector('#course-list tbody');
  tbody.innerHTML = '';
  document.getElementById('course-count').textContent = courses.length;
  document.getElementById('course-credits').textContent = courses.reduce((s, c) => s + c.credits, 0);

  const sorted = [...courses].sort((a, b) => a.courseCode.localeCompare(b.courseCode));

  sorted.forEach((c, i) => {
    const tr = document.createElement('tr');

    const tdIdx = document.createElement('td');
    tdIdx.className = 'col-idx';
    tdIdx.textContent = String(i + 1);

    const tdCode = document.createElement('td');
    tdCode.className = 'col-code';
    const strongCode = document.createElement('strong');
    strongCode.textContent = c.courseCode;
    tdCode.appendChild(strongCode);

    const tdName = document.createElement('td');
    tdName.className = 'col-name';
    tdName.textContent = c.courseName;

    const tdGroup = document.createElement('td');
    tdGroup.className = 'col-group';
    tdGroup.textContent = c.group;

    const tdTo = document.createElement('td');
    tdTo.className = c.to ? 'col-to' : 'col-to is-empty';
    tdTo.textContent = c.to || '-';

    const tdCredits = document.createElement('td');
    tdCredits.className = 'col-credits';
    tdCredits.textContent = String(c.credits);

    const teachers = [...new Set(c.sessions.map(s => s.teacher).filter(Boolean))];
    const tdTeacher = document.createElement('td');
    tdTeacher.className = teachers.length ? 'col-teacher' : 'col-teacher is-empty';
    tdTeacher.textContent = teachers.length ? teachers.join(', ') : '-';

    const tdSched = document.createElement('td');
    tdSched.className = 'col-sched';
    const schedMap = new Map();
    for (const s of c.sessions) {
      const key = `${s.day}_${s.start}_${s.end}_${s.isTheory}`;
      if (!schedMap.has(key)) {
        schedMap.set(key, { session: s, ranges: [] });
      }
      if (s.dateRange) schedMap.get(key).ranges.push(s.dateRange);
    }
    for (const { session: s, ranges } of schedMap.values()) {
      const span = document.createElement('span');
      span.className = `sched-item${s.isTheory ? '' : ' th'}`;
      span.textContent = `${s.day === 0 ? 'CN' : 'Thứ ' + s.day} T${s.start}-${s.end}`;
      if (ranges.length) {
        const dayLabel = s.day === 0 ? 'Chủ Nhật' : `Thứ ${s.day}`;
        tooltipDataMap.set(span, {
          code: c.courseCode,
          title: `${dayLabel} • Tiết ${s.start}–${s.end}`,
          isTheory: s.isTheory,
          rows: ranges.map((r, idx) => [ranges.length > 1 ? `Đợt ${idx + 1}` : 'Thời gian', r]),
        });
      }
      tdSched.appendChild(span);
    }

    const tdAction = document.createElement('td');
    tdAction.className = 'col-action';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'remove-btn';
    const btnIcon = document.createElement('i');
    btnIcon.className = 'fa-solid fa-xmark';
    btnIcon.setAttribute('aria-hidden', 'true');
    btn.append(btnIcon, document.createTextNode(' Bỏ'));
    btn.addEventListener('click', () => removeCourse(c.id));
    tdAction.appendChild(btn);

    tr.append(tdIdx, tdCode, tdName, tdGroup, tdTo, tdCredits, tdTeacher, tdSched, tdAction);
    tbody.appendChild(tr);
  });
}

async function loadFromStorage() {
  const d=await chrome.storage.local.get(['selectedCourses','lastUpdated']);
  if(d.selectedCourses){
    courses=d.selectedCourses;
    if (!userNavigatedWeek) weekOffset = getDefaultWeekOffset(courses);
    console.log('[HANU Tab] Loaded '+courses.length+' courses');
  }
  updateUI();
}

async function sync() {
  try {
    const tabs=await chrome.tabs.query({url:PORTAL_URLS});
    for (const tab of tabs) {
      try {
        const resp=await chrome.tabs.sendMessage(tab.id,{type:'GET_SELECTED_COURSES'});
        if(resp&&Array.isArray(resp.courses)){
          courses=resp.courses;
          colorMap={};
          if (!userNavigatedWeek) weekOffset = getDefaultWeekOffset(courses);
          updateUI();
          return;
        }
      }catch(e){}
    }
  }catch(e){console.log('[HANU Tab] Sync err:',e.message);}
}

async function removeCourse(id) {
  courses=courses.filter(c=>c.id!==id);
  if (!userNavigatedWeek) weekOffset = getDefaultWeekOffset(courses);
  await chrome.storage.local.set({selectedCourses:courses,lastUpdated:Date.now()});
  try{
    const tabs=await chrome.tabs.query({url:PORTAL_URLS});
    for (const tab of tabs) {
      try{await chrome.tabs.sendMessage(tab.id,{type:'REMOVE_COURSE',courseId:id});}catch(e){}
    }
  }catch(e){}
  updateUI();
}

async function clearAll() {
  if (!courses.length) return;
  const totalCredits = courses.reduce((s, c) => s + c.credits, 0);
  if (!confirm(`Xoá tất cả ${courses.length} môn (${totalCredits} tín chỉ) khỏi thời khoá biểu dự kiến?`)) return;
  courses=[];
  userNavigatedWeek = false;
  weekOffset = 0;
  await chrome.storage.local.set({selectedCourses:[],lastUpdated:Date.now()});
  try{
    const tabs=await chrome.tabs.query({url:PORTAL_URLS});
    for (const tab of tabs) {
      try{await chrome.tabs.sendMessage(tab.id,{type:'CLEAR_ALL'});}catch(e){}
    }
  }catch(e){}
  colorMap={};updateUI();
}

// Real-time: listen for storage changes from content script / other tabs
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes[THEME_STORAGE_KEY]) {
    const nextTheme = changes[THEME_STORAGE_KEY].newValue || 'system';
    if (nextTheme !== themeMode) {
      applyTheme(nextTheme);
      try { localStorage.setItem(THEME_LOCAL_KEY, nextTheme); } catch {}
    }
  }
  if (!changes.selectedCourses) return;
  courses = changes.selectedCourses.newValue || [];
  colorMap = {};
  if (!courses.length) {
    userNavigatedWeek = false;
    weekOffset = 0;
  } else if (!userNavigatedWeek) {
    weekOffset = getDefaultWeekOffset(courses);
  }
  updateUI();
});

document.addEventListener('DOMContentLoaded', async () => {
  await initThemeSwitcher();
  initTooltip();
  renderHeader();
  await loadFromStorage();
  await sync();

  const fileInput = document.getElementById('import-file-input');
  document.getElementById('import-btn').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files && fileInput.files[0];
    try {
      await importJsonFile(file);
    } finally {
      fileInput.value = '';
    }
  });

  const exportModal = document.getElementById('export-modal');
  document.getElementById('export-btn').addEventListener('click', openExportModal);
  document.getElementById('export-modal-close').addEventListener('click', closeExportModal);
  exportModal.addEventListener('click', (e) => {
    if (e.target === exportModal) closeExportModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !exportModal.classList.contains('hidden')) closeExportModal();
  });
  document.getElementById('export-choose-pdf').addEventListener('click', () => {
    closeExportModal();
    exportPdf();
  });
  document.getElementById('export-choose-json').addEventListener('click', exportJson);

  document.getElementById('refresh-btn').addEventListener('click',async()=>{colorMap={};await sync();});
  document.getElementById('clear-btn').addEventListener('click',clearAll);
  document.getElementById('prev-week').addEventListener('click',()=>{userNavigatedWeek=true;weekOffset--;updateUI();});
  document.getElementById('next-week').addEventListener('click',()=>{userNavigatedWeek=true;weekOffset++;updateUI();});
  document.getElementById('today-week').addEventListener('click',()=>{userNavigatedWeek=true;weekOffset=0;updateUI();});
  window.addEventListener('beforeprint', () => {
    if (!printForceLight) {
      printForceLight = true;
      document.documentElement.setAttribute('data-theme', 'light');
      if (courses.length) updateUI();
    }
    if (printRestore || !courses.length) return;
    const mon = getMonday(new Date());
    mon.setDate(mon.getDate() + weekOffset * 7);
    const activeIds = new Set(courses.filter(c => c.sessions.some(s => inWeek(s, mon))).map(c => c.id));
    const missing = courses.filter(c => !activeIds.has(c.id));
    updatePrintMeta(mon, activeIds.size, missing);
  });
  window.addEventListener('afterprint', restoreAfterPrint);
});
