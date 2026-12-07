// HANU TKB Preview - Content Script
const LEGACY_TABLE_SELECTOR = 'table.table-dk';
const MANTINE_TABLE_SELECTOR = 'table.mantine-Table-table';
const DEBOUNCE_MS = 150;

// Source of truth: in-memory Map of course objects
let selectedCourses = new Map();
let pageObserver = null;
let debounce = null;
let isMutating = false;

// Supports both legacy ("Thứ 4,tiết 5->6,09/09/26 đến 25/11/26")
// and new portal ("Thứ 2, tiết 3 → 4, GV GVCNTT10010, 04/01/27 đến 25/01/27 (TH)", single date "23/04/27")
const SESSION_RE = /(?:Thứ\s*(\d)|(?:Thứ\s*)?(Chủ\s*nhật|CN))\s*,\s*tiết\s*(\d+)\s*(?:→|->)\s*(\d+)\s*,\s*(?:GV\s+([^,]+?)\s*,\s*)?(.+?)(?:\s*\(TH\))?\s*$/i;

function parseDay(numStr, sundayStr) {
  if (sundayStr) return 0;
  return parseInt(numStr.trim(), 10);
}

function parseSessions(html) {
  const parts = html.split(/<hr\s*\/?>/i);
  const out = [];
  for (const p of parts) {
    const tmp = document.createElement('div');
    tmp.innerHTML = p;
    const text = tmp.textContent.trim();
    if (!text) continue;
    const m = text.match(SESSION_RE);
    if (m) {
      const session = {
        day: parseDay(m[1], m[2]),
        start: parseInt(m[3], 10),
        end: parseInt(m[4], 10),
        dateRange: m[6].trim(),
        isTheory: !/\(TH\)/i.test(text)
      };
      if (m[5]) session.teacher = m[5].trim();
      out.push(session);
    }
  }
  return out;
}

function parseDateStr(s) {
  const [d, m, y] = s.split('/').map(Number);
  return new Date(y < 100 ? 2000 + y : y, m - 1, d);
}

function getDateBounds(dateRange) {
  if (!dateRange) return null;
  const m = dateRange.match(/\d{1,2}\/\d{1,2}\/\d{2,4}/g);
  if (!m) return null;
  return {
    start: parseDateStr(m[0]),
    end: parseDateStr(m.length >= 2 ? m[1] : m[0])
  };
}

function datesOverlap(r1, r2) {
  const d1 = getDateBounds(r1);
  const d2 = getDateBounds(r2);
  if (!d1 || !d2) return true;
  return d1.start <= d2.end && d1.end >= d2.start;
}

// ---- Portal & Table Detection ----

function findAvailableTable() {
  const legacy = document.querySelector(LEGACY_TABLE_SELECTOR);
  if (legacy) return { table: legacy, mode: 'legacy' };

  const tables = document.querySelectorAll(MANTINE_TABLE_SELECTOR);
  for (const table of tables) {
    const firstHeaderRow = table.querySelector('thead tr');
    if (!firstHeaderRow) continue;
    const headers = [...firstHeaderRow.querySelectorAll('th:not(.hanu-hdr)')]
      .map(th => th.textContent.trim().toLowerCase());
    // Available courses table: col 0 = "chọn", has "mã mh", "nhóm", "tổ", "thời khóa biểu"
    // Registered courses table: col 0 = "xoá", has "nhóm tổ" (skipped automatically)
    const hasSelectCol = headers[0] === 'chọn';
    const hasCourseCols = headers.some(h => h.includes('mã mh')) &&
      headers.some(h => h.includes('thời khóa biểu') || h === 'tkb');
    const hasGroupAndTo = headers.includes('nhóm') && headers.includes('tổ');
    if (hasSelectCol && hasCourseCols && hasGroupAndTo) {
      return { table, mode: 'mantine' };
    }
  }
  return null;
}

function detectTableMode(table) {
  if (!table) return 'legacy';
  if (table.matches(LEGACY_TABLE_SELECTOR)) return 'legacy';
  return 'mantine';
}

function getColumnMap(table, mode) {
  const fallback = { code: 1, name: 2, group: 3, to: 4, credits: 5, schedule: 9 };
  if (mode === 'legacy' || !table) return fallback;

  const firstHeaderRow = table.querySelector('thead tr');
  if (!firstHeaderRow) return fallback;

  const headers = [...firstHeaderRow.querySelectorAll('th:not(.hanu-hdr)')]
    .map(th => th.textContent.trim().toLowerCase());

  const findIdx = (pred, def) => {
    const idx = headers.findIndex(pred);
    return idx >= 0 ? idx : def;
  };

  return {
    code: findIdx(h => h.includes('mã mh'), fallback.code),
    name: findIdx(h => h.includes('tên môn học'), fallback.name),
    group: findIdx(h => h === 'nhóm', fallback.group),
    to: findIdx(h => h === 'tổ', fallback.to),
    credits: findIdx(h => h.includes('số tc') || h === 'tc', fallback.credits),
    schedule: findIdx(h => h.includes('thời khóa biểu') || h === 'tkb', fallback.schedule)
  };
}

function getDataCells(row) {
  return [...row.querySelectorAll(':scope > td:not(.hanu-cell)')];
}

function isCourseRow(row, mode) {
  if (!row || row.querySelector('td[colspan]')) return false;
  if (mode === 'legacy') {
    return Boolean(row.querySelector('td.tkb, td.col_400'));
  }
  return getDataCells(row).length >= 10;
}

function parseRow(row, mode, colMap) {
  const table = row.closest('table');
  const resolvedMode = mode || detectTableMode(table);
  if (!isCourseRow(row, resolvedMode)) return null;

  const cells = getDataCells(row);
  const cols = colMap || getColumnMap(table, resolvedMode);
  const scheduleCell = resolvedMode === 'legacy'
    ? row.querySelector('td.tkb, td.col_400')
    : cells[cols.schedule];

  if (!scheduleCell) return null;

  const courseCode = (cells[cols.code]?.textContent || '').trim();
  const courseName = (cells[cols.name]?.textContent || '').trim();
  const group      = (cells[cols.group]?.textContent || '').trim();
  const rawTo      = (cells[cols.to]?.textContent || '').trim();
  const to         = rawTo === '-' ? '' : rawTo;
  const credits    = parseInt((cells[cols.credits]?.textContent || '').trim(), 10) || 0;
  if (!courseCode) return null;

  const sessions = parseSessions(scheduleCell.innerHTML);
  const id = `${courseCode}_${group}_${to}`;
  return { id, courseCode, courseName, group, to, credits, sessions };
}

function getSelectedCourses() {
  return [...selectedCourses.values()];
}

function checkConflict(course) {
  const c = [];
  for (const e of selectedCourses.values()) {
    if (e.id === course.id) continue;
    for (const ns of course.sessions) {
      for (const es of e.sessions) {
        if (
          ns.day === es.day &&
          ns.start <= es.end &&
          ns.end >= es.start &&
          datesOverlap(ns.dateRange, es.dateRange)
        ) {
          const dayLabel = ns.day === 0 ? 'Chủ nhật' : `Thứ ${ns.day}`;
          c.push(`${e.courseCode} - ${e.courseName} (N${e.group}): ${dayLabel}, Tiết ${Math.max(ns.start, es.start)}-${Math.min(ns.end, es.end)}`);
        }
      }
    }
  }
  return [...new Set(c)].join('\n') || null;
}

function syncToStorage() {
  const courses = [...selectedCourses.values()];
  try {
    chrome.storage.local.set({ selectedCourses: courses, lastUpdated: Date.now() });
  } catch {}
  updateBadge(courses.length);
}

function updateBadge(count) {
  try {
    const p = chrome.runtime.sendMessage({ type: 'UPDATE_BADGE', count });
    if (p && typeof p.catch === 'function') p.catch(() => {});
  } catch {}
}

// ---- Injection ----

function ensureStyles() {
  if (document.getElementById('hanu-tkb-style')) return;
  const style = document.createElement('style');
  style.id = 'hanu-tkb-style';
  style.textContent = `
    .hanu-btn {
      cursor: pointer;
      padding: 3px 8px;
      font-size: 11px;
      font-weight: 600;
      line-height: 1.3;
      border: 1px solid #07689F;
      border-radius: 4px;
      background: #fff;
      color: #07689F;
      white-space: nowrap;
      transition: background-color 120ms ease, color 120ms ease;
    }
    .hanu-btn:hover {
      background: #e8f4fd;
    }
    .hanu-btn.selected {
      background: #07689F;
      color: #fff;
      border-color: #07689F;
    }
    .hanu-btn.selected:hover {
      background: #05527d;
      border-color: #05527d;
    }
    tr[data-hanu-selected="true"],
    tr.mantine-Table-tr[data-hanu-selected="true"] {
      background-color: #e8f4fd !important;
    }
    html[data-mantine-color-scheme="dark"] .hanu-btn {
      background: transparent;
      color: #74c0fc;
      border-color: #74c0fc;
    }
    html[data-mantine-color-scheme="dark"] .hanu-btn:hover {
      background: rgba(7, 104, 159, 0.28);
    }
    html[data-mantine-color-scheme="dark"] .hanu-btn.selected {
      background: #07689F;
      color: #fff;
      border-color: #07689F;
    }
    html[data-mantine-color-scheme="dark"] tr[data-hanu-selected="true"],
    html[data-mantine-color-scheme="dark"] tr.mantine-Table-tr[data-hanu-selected="true"] {
      background-color: rgba(7, 104, 159, 0.28) !important;
    }
  `;
  (document.head || document.documentElement).appendChild(style);
}

function setRowSelectedState(row, selected) {
  const btn = row.querySelector('.hanu-btn');
  if (selected) {
    row.setAttribute('data-hanu-selected', 'true');
    if (btn) {
      btn.textContent = 'Bỏ';
      btn.classList.add('selected');
    }
  } else {
    row.removeAttribute('data-hanu-selected');
    row.style.backgroundColor = '';
    if (btn) {
      btn.textContent = 'Chọn';
      btn.classList.remove('selected');
    }
  }
}

function injectHeaderColumn(thead, mode) {
  if (thead.querySelector('.hanu-hdr')) return;
  const rows = thead.querySelectorAll('tr');
  if (!rows.length) return;

  if (mode === 'mantine') {
    const th1 = document.createElement('th');
    th1.className = 'mantine-Table-th hanu-hdr';
    th1.setAttribute('data-with-column-border', 'true');
    th1.style.cssText = 'width:58px;min-width:58px;text-align:center;padding:8px 4px;font-size:12px;font-weight:700;text-transform:uppercase;color:#07689F;white-space:nowrap;';
    th1.title = 'Chọn xem trước thời khoá biểu (HANU TKB Preview)';
    th1.textContent = 'TKB';
    rows[0].prepend(th1);

    if (rows.length >= 2) {
      const th2 = document.createElement('th');
      th2.className = 'mantine-Table-th hanu-hdr';
      th2.setAttribute('data-with-column-border', 'true');
      th2.style.cssText = 'text-align:center;padding:4px;';
      rows[1].prepend(th2);
    }
    return;
  }

  // Legacy qldt.hanu.edu.vn
  if (rows.length >= 2) {
    const th1 = document.createElement('th');
    th1.className = 'hanu-hdr';
    th1.style.cssText = 'position:sticky;top:0;z-index:2;background:#fff;width:3%;text-align:center;vertical-align:middle;';
    th1.textContent = 'Chọn';
    rows[0].prepend(th1);
    const th2 = document.createElement('th');
    th2.className = 'hanu-hdr';
    th2.style.cssText = 'position:sticky;top:34px;z-index:1;background:#fff;width:3%;';
    rows[1].prepend(th2);
  } else {
    const th = document.createElement('th');
    th.className = 'hanu-hdr';
    th.style.cssText = 'position:sticky;top:0;z-index:2;background:#fff;width:3%;text-align:center;vertical-align:middle;';
    th.textContent = 'Chọn';
    rows[0].prepend(th);
  }
}

function injectRowButton(row, mode) {
  if (row.querySelector('.hanu-btn')) return;
  if (!isCourseRow(row, mode)) return;

  const td = document.createElement('td');
  td.className = mode === 'mantine' ? 'mantine-Table-td hanu-cell' : 'hanu-cell';
  if (mode === 'mantine') {
    td.setAttribute('data-with-column-border', 'true');
  }
  td.style.cssText = 'text-align:center;vertical-align:middle;';

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = 'Chọn';
  btn.className = 'hanu-btn';
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    const isSel = row.getAttribute('data-hanu-selected') === 'true';
    const course = parseRow(row, mode);
    if (isSel) {
      setRowSelectedState(row, false);
      if (course) selectedCourses.delete(course.id);
    } else {
      if (!course) return;
      const conflict = checkConflict(course);
      if (conflict) {
        if (!confirm(`Môn ${course.courseCode} - ${course.courseName} (Nhóm ${course.group}) bị trùng lịch với:\n\n${conflict}\n\nVẫn chọn?`)) return;
      }
      selectedCourses.set(course.id, course);
      setRowSelectedState(row, true);
    }
    syncToStorage();
  });

  td.appendChild(btn);
  row.prepend(td);
}

function injectAllRows(table, mode) {
  const tbody = table.querySelector('tbody');
  if (!tbody) return;
  tbody.querySelectorAll(':scope > tr').forEach(r => injectRowButton(r, mode));
  restoreVisualSelection(table, mode);
}

// Restore visual state on visible rows only — does NOT touch storage
function restoreVisualSelection(table, mode) {
  const tbody = table.querySelector('tbody');
  if (!tbody) return;
  const colMap = getColumnMap(table, mode);
  tbody.querySelectorAll(':scope > tr').forEach(row => {
    if (!isCourseRow(row, mode)) return;
    const p = parseRow(row, mode, colMap);
    setRowSelectedState(row, Boolean(p && selectedCourses.has(p.id)));
  });
}

function reconcilePage() {
  if (isMutating) return;
  const found = findAvailableTable();
  if (!found) return;

  isMutating = true;
  if (pageObserver) pageObserver.disconnect();
  try {
    ensureStyles();
    const thead = found.table.querySelector('thead');
    if (thead) injectHeaderColumn(thead, found.mode);
    injectAllRows(found.table, found.mode);
  } finally {
    isMutating = false;
    if (pageObserver && document.body) {
      pageObserver.observe(document.body, { childList: true, subtree: true });
    }
  }
}

function scheduleReconcile() {
  if (isMutating) return;
  clearTimeout(debounce);
  debounce = setTimeout(reconcilePage, DEBOUNCE_MS);
}

function startObserving() {
  if (!document.body) return;
  if (!pageObserver) {
    pageObserver = new MutationObserver(scheduleReconcile);
  }
  pageObserver.observe(document.body, { childList: true, subtree: true });
}

async function loadFromStorage() {
  const data = await chrome.storage.local.get(['selectedCourses']);
  if (Array.isArray(data.selectedCourses)) {
    selectedCourses = new Map(data.selectedCourses.map(c => [c.id, c]));
    console.log('[HANU] Loaded ' + selectedCourses.size + ' courses from storage');
  }
  updateBadge(selectedCourses.size);
}

// init func
function init() {
  loadFromStorage().then(() => {
    reconcilePage();
    startObserving();
  });
}

window.addEventListener('popstate', scheduleReconcile);

// Sync across tabs / TKB tab edits
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes.selectedCourses) return;
  const list = changes.selectedCourses.newValue || [];
  selectedCourses = new Map(list.map(c => [c.id, c]));
  updateBadge(selectedCourses.size);
  reconcilePage();
});

// Messages
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'GET_SELECTED_COURSES') {
    sendResponse({ courses: [...selectedCourses.values()] });
  } else if (msg.type === 'REMOVE_COURSE') {
    selectedCourses.delete(msg.courseId);
    const found = findAvailableTable();
    if (found) {
      restoreVisualSelection(found.table, found.mode);
    } else {
      document.querySelectorAll('tr[data-hanu-selected="true"]').forEach(row => {
        const p = parseRow(row);
        if (p && p.id === msg.courseId) setRowSelectedState(row, false);
      });
    }
    updateBadge(selectedCourses.size);
    sendResponse({ ok: true });
  } else if (msg.type === 'CLEAR_ALL') {
    selectedCourses.clear();
    document.querySelectorAll('tr[data-hanu-selected="true"]').forEach(row => {
      setRowSelectedState(row, false);
    });
    updateBadge(0);
    sendResponse({ ok: true });
  }
  return true;
});

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
