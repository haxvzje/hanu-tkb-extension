// HANU TKB Preview - Content Script
const LEGACY_TABLE_SELECTOR = 'table.table-dk';
const MANTINE_TABLE_SELECTOR = 'table.mantine-Table-table';
const DEBOUNCE_MS = 150;
const FILTER_STORAGE_KEY = 'filterEnabled';
const HUD_ID = 'hanu-filter-hud';

// Source of truth: in-memory Map of course objects
let selectedCourses = new Map();
let filterEnabled = false;
let hudExpanded = null; // null = auto (open on 0-match), boolean = user override
let lastFilterReport = null;
let autoExpandedPageSize = false;
let previousPageSizeLabel = null;
let expandedTableRef = null;
let pendingExpandUntil = 0;
let pageObserver = null;
let debounce = null;
let isMutating = false;

// Supports both legacy ("Thứ 4,tiết 5->6,09/09/26 đến 25/11/26")
// and new portal ("Thứ 2, tiết 3 → 4, GV GVCNTT10010, 04/01/27 đến 25/01/27 (TH)", single date "23/04/27")
const SESSION_RE = /(?:Thứ\s*(\d)|(?:Thứ\s*)?(Chủ\s*nhật|CN))\s*,\s*tiết\s*(\d+)\s*(?:→|->)\s*(\d+)\s*,\s*(?:GV\s+([^,]+?)\s*,\s*)?(.+?)(?:\s*\(TH\))?\s*$/i;

function normalizeCourseId(courseCode, group, to) {
  const code = String(courseCode || '').trim().toUpperCase();
  const grp = String(group || '').trim();
  const rawTo = String(to || '').trim();
  const normTo = rawTo === '-' ? '' : rawTo;
  return `${code}_${grp}_${normTo}`;
}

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
    // Registered courses table: col 0 = "xoá", has no "tổ" column (skipped automatically)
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

// Read-only scan of "DANH SÁCH MÔN HỌC ĐÃ ĐĂNG KÝ" table (never modifies its DOM)
function readRegisteredEntries() {
  const entries = [];
  const tables = document.querySelectorAll(MANTINE_TABLE_SELECTOR);
  for (const table of tables) {
    const firstHeaderRow = table.querySelector('thead tr');
    if (!firstHeaderRow) continue;
    const headers = [...firstHeaderRow.querySelectorAll('th')]
      .map(th => th.textContent.trim().toLowerCase());
    const isRegTable = (headers[0] === 'xoá' || headers[0] === 'xóa') &&
      headers.some(h => h.includes('mã mh'));
    if (!isRegTable) continue;

    const codeIdx = headers.findIndex(h => h.includes('mã mh'));
    const groupIdx = headers.findIndex(h => h === 'nhóm' || h.includes('nhóm tổ') || h.includes('nhóm'));
    const toIdx = headers.findIndex(h => h === 'tổ');
    const tbody = table.querySelector('tbody');
    if (!tbody || codeIdx < 0) continue;

    tbody.querySelectorAll(':scope > tr').forEach(row => {
      if (row.querySelector('td[colspan]')) return;
      const cells = [...row.querySelectorAll(':scope > td')];
      const code = (cells[codeIdx]?.textContent || '').trim().toUpperCase();
      if (!code) return;
      const group = groupIdx >= 0 ? (cells[groupIdx]?.textContent || '').trim() : '';
      const rawTo = toIdx >= 0 ? (cells[toIdx]?.textContent || '').trim() : '';
      const to = rawTo === '-' ? '' : rawTo;
      entries.push({ code, group, to });
    });
    break;
  }
  return entries;
}

function isCourseRegistered(course, regEntries) {
  const code = String(course.courseCode || '').trim().toUpperCase();
  const group = String(course.group || '').trim();
  const to = String(course.to || '').trim() === '-' ? '' : String(course.to || '').trim();
  for (const reg of regEntries) {
    if (reg.code !== code) continue;
    if (reg.to) {
      if (reg.group === group && reg.to === to) return true;
      continue;
    }
    if (!reg.group) return true;
    if (
      reg.group === group ||
      (to && (
        reg.group === `${group}-${to}` ||
        reg.group === `${group}/${to}` ||
        reg.group === `${group} - ${to}`
      )) ||
      reg.group.startsWith(group)
    ) {
      return true;
    }
  }
  return false;
}

function getPaginationInfo() {
  const roots = document.querySelectorAll('.mantine-Pagination-root');
  for (const root of roots) {
    const texts = [...root.querySelectorAll('p, span')];
    for (const el of texts) {
      const t = (el.textContent || '').trim();
      if (/^\d+\s*\/\s*\d+$/.test(t)) return t.replace(/\s+/g, '');
    }
  }
  return null;
}

// Locate the Mantine SegmentedControl ("Số dòng mỗi trang": 25 / 50 / 100 / Tất cả)
// scoped strictly to the available-courses card.
function findPageSizeControl(table) {
  if (!table) return null;
  const container = table.closest('.mantine-Paper-root') || table.parentElement?.parentElement || document;
  let group = container.querySelector('[role="radiogroup"][aria-label="Số dòng mỗi trang"]');
  if (!group) {
    const candidates = container.querySelectorAll('.mantine-SegmentedControl-root');
    for (const el of candidates) {
      const hasAll = [...el.querySelectorAll('label')].some(lbl =>
        /^tất\s*cả$/i.test((lbl.textContent || '').trim()) ||
        (lbl.getAttribute('for') || '').endsWith('-all')
      );
      if (hasAll) {
        group = el;
        break;
      }
    }
  }
  if (!group) return null;

  const labelEls = [...group.querySelectorAll('label.mantine-SegmentedControl-label, label')];
  const seen = new Set();
  const options = [];
  for (const labelEl of labelEls) {
    if (seen.has(labelEl)) continue;
    seen.add(labelEl);
    const text = (labelEl.textContent || '').trim();
    if (!text) continue;
    const forId = labelEl.getAttribute('for') || '';
    const inputEl = forId ? document.getElementById(forId) : null;
    const isActive =
      labelEl.getAttribute('data-active') === 'true' ||
      Boolean(inputEl && inputEl.checked);
    const isAll = /^tất\s*cả$/i.test(text) || forId.endsWith('-all');
    options.push({ labelEl, text, isAll, isActive });
  }

  const allOption = options.find(o => o.isAll) || null;
  const activeOption = options.find(o => o.isActive) || null;
  return { group, options, allOption, activeOption };
}

function ensureShowAllRows(table, mode, { force = false } = {}) {
  if (!table || mode !== 'mantine') {
    return { changed: false, isAll: true, hasControl: false };
  }
  const ctrl = findPageSizeControl(table);
  if (!ctrl || !ctrl.allOption) {
    return { changed: false, isAll: true, hasControl: false };
  }
  if (ctrl.allOption.isActive) {
    autoExpandedPageSize = true;
    expandedTableRef = table;
    return { changed: false, isAll: true, hasControl: true };
  }
  if (!force && autoExpandedPageSize && expandedTableRef === table) {
    return { changed: false, isAll: false, hasControl: true };
  }
  if (previousPageSizeLabel === null && ctrl.activeOption && !ctrl.activeOption.isAll) {
    previousPageSizeLabel = ctrl.activeOption.text;
  }
  autoExpandedPageSize = true;
  expandedTableRef = table;
  pendingExpandUntil = Date.now() + 300;
  ctrl.allOption.labelEl.click();
  return { changed: true, isAll: true, hasControl: true };
}

function restorePreviousPageSize(table, mode) {
  const prevLabel = previousPageSizeLabel;
  previousPageSizeLabel = null;
  autoExpandedPageSize = false;
  expandedTableRef = null;
  if (!prevLabel || !table || mode !== 'mantine') return;
  const ctrl = findPageSizeControl(table);
  if (!ctrl || !ctrl.allOption || !ctrl.allOption.isActive) return;
  const prevOpt = ctrl.options.find(o => o.text === prevLabel);
  if (prevOpt && !prevOpt.isActive) {
    prevOpt.labelEl.click();
  }
}

function waitForTableUpdate(table, prevRowCount, callback) {
  const start = Date.now();
  const maxWaitMs = 300;
  const minStableMs = 60;

  function check() {
    const tbody = table && table.querySelector('tbody');
    const curCount = tbody ? tbody.querySelectorAll(':scope > tr').length : 0;
    const elapsed = Date.now() - start;
    if (curCount !== prevRowCount || elapsed >= maxWaitMs) {
      callback();
      return;
    }
    if (elapsed >= minStableMs && !getPaginationInfo()) {
      callback();
      return;
    }
    setTimeout(check, 25);
  }
  setTimeout(check, 25);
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

function getRowIdentity(row, mode, colMap) {
  const table = row.closest('table');
  const resolvedMode = mode || detectTableMode(table);
  if (!isCourseRow(row, resolvedMode)) return null;

  const cells = getDataCells(row);
  const cols = colMap || getColumnMap(table, resolvedMode);
  const courseCode = (cells[cols.code]?.textContent || '').trim();
  if (!courseCode) return null;

  const group = (cells[cols.group]?.textContent || '').trim();
  const rawTo = (cells[cols.to]?.textContent || '').trim();
  const to = rawTo === '-' ? '' : rawTo;
  return {
    id: `${courseCode}_${group}_${to}`,
    normId: normalizeCourseId(courseCode, group, to),
    courseCode,
    group,
    to
  };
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

function buildNormalizedSelectedMap() {
  const map = new Map();
  for (const c of selectedCourses.values()) {
    map.set(normalizeCourseId(c.courseCode, c.group, c.to), c);
  }
  return map;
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
  const payload = { selectedCourses: courses, lastUpdated: Date.now() };
  if (courses.length === 0 && filterEnabled) {
    filterEnabled = false;
    payload[FILTER_STORAGE_KEY] = false;
  }
  try {
    chrome.storage.local.set(payload);
  } catch {}
  updateBadge(courses.length);
}

function updateBadge(count) {
  try {
    const p = chrome.runtime.sendMessage({
      type: 'UPDATE_BADGE',
      count,
      filterActive: Boolean(filterEnabled && count > 0)
    });
    if (p && typeof p.catch === 'function') p.catch(() => {});
  } catch {}
}

// ---- Injection & Styles ----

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
    tr[data-hanu-filter-hidden="true"] {
      display: none !important;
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

    /* Floating Filter Warning & Control HUD (mounted on document.body, outside React root) */
    #${HUD_ID} {
      position: fixed;
      right: 16px;
      bottom: 16px;
      z-index: 9999;
      max-width: min(440px, calc(100vw - 32px));
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      font-size: 12px;
      line-height: 1.4;
      color: #4c4f69;
      background: #eff1f5;
      border: 1px solid #ccd0da;
      border-left: 4px solid #1e66f5;
      border-radius: 10px;
      box-shadow: 0 10px 28px rgba(17, 17, 27, 0.2);
      overflow: hidden;
    }
    #${HUD_ID}.hud-warn {
      border-left-color: #df8e1d;
    }
    #${HUD_ID}.hud-empty {
      border-left-color: #d20f39;
    }
    #${HUD_ID} .hud-bar {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 9px 12px;
      flex-wrap: wrap;
    }
    #${HUD_ID} .hud-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: #40a02b;
      flex-shrink: 0;
    }
    #${HUD_ID}.hud-warn .hud-dot {
      background: #df8e1d;
    }
    #${HUD_ID}.hud-empty .hud-dot {
      background: #d20f39;
    }
    #${HUD_ID} .hud-summary {
      flex: 1;
      min-width: 140px;
      font-weight: 600;
      color: #4c4f69;
    }
    #${HUD_ID} .hud-summary small {
      display: block;
      font-weight: 400;
      font-size: 11px;
      color: #6c6f85;
    }
    #${HUD_ID} .hud-actions {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }
    #${HUD_ID} .hud-btn {
      cursor: pointer;
      padding: 4px 9px;
      border-radius: 6px;
      font-size: 11.5px;
      font-weight: 600;
      border: 1px solid #bcc0cc;
      background: #e6e9ef;
      color: #4c4f69;
      white-space: nowrap;
      transition: background-color 120ms ease, border-color 120ms ease;
    }
    #${HUD_ID} .hud-btn:hover {
      background: #dce0e8;
      border-color: #1e66f5;
    }
    #${HUD_ID} .hud-btn-off {
      background: #1e66f5;
      border-color: #1e66f5;
      color: #eff1f5;
    }
    #${HUD_ID} .hud-btn-off:hover {
      background: #1755d6;
      border-color: #1755d6;
    }
    #${HUD_ID}.hud-empty .hud-btn-off {
      background: #d20f39;
      border-color: #d20f39;
      color: #eff1f5;
    }
    #${HUD_ID} .hud-drawer {
      padding: 8px 12px 10px;
      border-top: 1px solid #ccd0da;
      background: #e6e9ef;
      display: flex;
      flex-direction: column;
      gap: 6px;
      max-height: 220px;
      overflow-y: auto;
    }
    #${HUD_ID} .hud-hint {
      font-size: 11px;
      color: #6c6f85;
      line-height: 1.45;
    }
    #${HUD_ID} .hud-missing-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 5px 8px;
      border-radius: 6px;
      background: #eff1f5;
      border: 1px solid #ccd0da;
    }
    #${HUD_ID} .hud-missing-meta {
      min-width: 0;
      flex: 1;
    }
    #${HUD_ID} .hud-missing-code {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-weight: 700;
      font-size: 11px;
      color: #1e66f5;
    }
    #${HUD_ID} .hud-missing-name {
      font-size: 11px;
      color: #4c4f69;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    #${HUD_ID} .hud-copy-btn {
      cursor: pointer;
      padding: 2px 7px;
      border-radius: 4px;
      border: 1px solid #bcc0cc;
      background: #e6e9ef;
      color: #4c4f69;
      font-size: 10.5px;
      font-weight: 600;
      white-space: nowrap;
      flex-shrink: 0;
    }
    #${HUD_ID} .hud-copy-btn:hover {
      border-color: #1e66f5;
      color: #1e66f5;
    }
    #${HUD_ID} .hud-reg-note {
      font-size: 11px;
      color: #40a02b;
      font-weight: 600;
    }

    /* Dark Mode for Floating Filter HUD (Catppuccin Mocha) */
    html[data-mantine-color-scheme="dark"] #${HUD_ID} {
      color: #cdd6f4;
      background: #1e1e2e;
      border-color: #313244;
      border-left-color: #89b4fa;
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45);
    }
    html[data-mantine-color-scheme="dark"] #${HUD_ID}.hud-warn {
      border-left-color: #f9e2af;
    }
    html[data-mantine-color-scheme="dark"] #${HUD_ID}.hud-empty {
      border-left-color: #f38ba8;
    }
    html[data-mantine-color-scheme="dark"] #${HUD_ID} .hud-dot {
      background: #a6e3a1;
    }
    html[data-mantine-color-scheme="dark"] #${HUD_ID}.hud-warn .hud-dot {
      background: #f9e2af;
    }
    html[data-mantine-color-scheme="dark"] #${HUD_ID}.hud-empty .hud-dot {
      background: #f38ba8;
    }
    html[data-mantine-color-scheme="dark"] #${HUD_ID} .hud-summary {
      color: #cdd6f4;
    }
    html[data-mantine-color-scheme="dark"] #${HUD_ID} .hud-summary small,
    html[data-mantine-color-scheme="dark"] #${HUD_ID} .hud-hint {
      color: #a6adc8;
    }
    html[data-mantine-color-scheme="dark"] #${HUD_ID} .hud-btn {
      border-color: #45475a;
      background: #313244;
      color: #cdd6f4;
    }
    html[data-mantine-color-scheme="dark"] #${HUD_ID} .hud-btn:hover {
      background: #45475a;
      border-color: #89b4fa;
    }
    html[data-mantine-color-scheme="dark"] #${HUD_ID} .hud-btn-off {
      background: #89b4fa;
      border-color: #89b4fa;
      color: #11111b;
    }
    html[data-mantine-color-scheme="dark"] #${HUD_ID} .hud-btn-off:hover {
      background: #b4befe;
      border-color: #b4befe;
    }
    html[data-mantine-color-scheme="dark"] #${HUD_ID}.hud-empty .hud-btn-off {
      background: #f38ba8;
      border-color: #f38ba8;
      color: #11111b;
    }
    html[data-mantine-color-scheme="dark"] #${HUD_ID} .hud-drawer {
      border-top-color: #313244;
      background: #181825;
    }
    html[data-mantine-color-scheme="dark"] #${HUD_ID} .hud-missing-item {
      background: #1e1e2e;
      border-color: #313244;
    }
    html[data-mantine-color-scheme="dark"] #${HUD_ID} .hud-missing-code {
      color: #89b4fa;
    }
    html[data-mantine-color-scheme="dark"] #${HUD_ID} .hud-missing-name {
      color: #cdd6f4;
    }
    html[data-mantine-color-scheme="dark"] #${HUD_ID} .hud-copy-btn {
      border-color: #45475a;
      background: #313244;
      color: #cdd6f4;
    }
    html[data-mantine-color-scheme="dark"] #${HUD_ID} .hud-copy-btn:hover {
      border-color: #89b4fa;
      color: #89b4fa;
    }
    html[data-mantine-color-scheme="dark"] #${HUD_ID} .hud-reg-note {
      color: #a6e3a1;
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
      if (filterEnabled && course) {
        const ok = confirm(
          `Đang bật Lọc môn đã chọn.\nBỏ ${course.courseCode} - ${course.courseName} (Nhóm ${course.group}) khỏi kế hoạch sẽ ẩn dòng này khỏi bảng lọc.\n\nTiếp tục?`
        );
        if (!ok) return;
      }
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
    if (filterEnabled) reconcilePage();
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
  const selectedNorm = buildNormalizedSelectedMap();
  tbody.querySelectorAll(':scope > tr').forEach(row => {
    if (!isCourseRow(row, mode)) return;
    const ident = getRowIdentity(row, mode, colMap);
    setRowSelectedState(row, Boolean(ident && selectedNorm.has(ident.normId)));
  });
}

// ---- Non-Destructive Course Filter & Floating HUD ----

function removeFilterHud() {
  const existing = document.getElementById(HUD_ID);
  if (existing) existing.remove();
}

function disableFilterFromHud() {
  filterEnabled = false;
  hudExpanded = null;
  const found = findAvailableTable();
  if (found) restorePreviousPageSize(found.table, found.mode);
  else {
    previousPageSizeLabel = null;
    autoExpandedPageSize = false;
    expandedTableRef = null;
  }
  try {
    chrome.storage.local.set({ [FILTER_STORAGE_KEY]: false });
  } catch {}
  reconcilePage();
}

function renderFilterHud(report) {
  if (!report || !report.filterEnabled || !report.tableFound) {
    removeFilterHud();
    return;
  }

  let hud = document.getElementById(HUD_ID);
  if (!hud) {
    hud = document.createElement('div');
    hud.id = HUD_ID;
    hud.setAttribute('role', 'status');
    hud.setAttribute('aria-live', 'polite');
    document.body.appendChild(hud);
  }

  const missingCount = report.missingCourses.length;
  const regCount = report.registeredCourses.length;
  const isZeroMatch = report.matchedCount === 0 && regCount < report.totalSelected;
  const isPartialWarn = !isZeroMatch && missingCount > 0;

  hud.className = isZeroMatch ? 'hud-empty' : (isPartialWarn ? 'hud-warn' : '');
  hud.textContent = '';

  const bar = document.createElement('div');
  bar.className = 'hud-bar';

  const dot = document.createElement('span');
  dot.className = 'hud-dot';
  dot.setAttribute('aria-hidden', 'true');

  const summary = document.createElement('div');
  summary.className = 'hud-summary';

  const mainLine = document.createElement('span');
  if (isZeroMatch) {
    mainLine.textContent = `Đang lọc: không thấy môn khớp (0/${report.totalSelected})`;
  } else if (missingCount > 0) {
    mainLine.textContent = `Đang lọc: hiện ${report.matchedCount}/${report.totalSelected} môn • thiếu ${missingCount}`;
  } else {
    mainLine.textContent = `Đang bật Lọc môn đã chọn (${report.matchedCount}/${report.totalSelected})`;
  }

  const subLine = document.createElement('small');
  const subParts = [];
  if (regCount > 0) subParts.push(`Đã ĐK: ${regCount}`);
  if (report.pageInfo) subParts.push(`Trang ${report.pageInfo}`);
  subParts.push('Khớp đúng Mã MH + Nhóm + Tổ');
  subLine.textContent = subParts.join(' • ');

  summary.append(mainLine, subLine);

  const actions = document.createElement('div');
  actions.className = 'hud-actions';

  const isExpanded = hudExpanded !== null ? hudExpanded : isZeroMatch;

  if (report.canExpandAll && missingCount > 0) {
    const showAllBtn = document.createElement('button');
    showAllBtn.type = 'button';
    showAllBtn.className = 'hud-btn';
    showAllBtn.textContent = 'Hiện tất cả dòng';
    showAllBtn.title = 'Chuyển "Số dòng" sang "Tất cả" để hiển thị đủ mọi lớp trên trang (không cần tải lại trang)';
    showAllBtn.addEventListener('click', () => {
      const found = findAvailableTable();
      if (!found) return;
      const tbody = found.table.querySelector('tbody');
      const prevCount = tbody ? tbody.querySelectorAll(':scope > tr').length : 0;
      const res = ensureShowAllRows(found.table, found.mode, { force: true });
      if (res.changed) {
        waitForTableUpdate(found.table, prevCount, () => reconcilePage());
      } else {
        reconcilePage();
      }
    });
    actions.appendChild(showAllBtn);
  }

  if (missingCount > 0) {
    const toggleDetailBtn = document.createElement('button');
    toggleDetailBtn.type = 'button';
    toggleDetailBtn.className = 'hud-btn';
    toggleDetailBtn.textContent = isExpanded ? 'Thu gọn' : `Xem ${missingCount} môn thiếu`;
    toggleDetailBtn.addEventListener('click', () => {
      hudExpanded = !isExpanded;
      renderFilterHud(lastFilterReport);
    });
    actions.appendChild(toggleDetailBtn);
  }

  const offBtn = document.createElement('button');
  offBtn.type = 'button';
  offBtn.className = 'hud-btn hud-btn-off';
  offBtn.textContent = isZeroMatch ? 'Hiện lại tất cả' : 'Tắt lọc';
  offBtn.title = 'Tắt chế độ lọc và hiển thị lại toàn bộ danh sách môn (không cần tải lại trang)';
  offBtn.addEventListener('click', disableFilterFromHud);
  actions.appendChild(offBtn);

  bar.append(dot, summary, actions);
  hud.appendChild(bar);

  if (missingCount > 0 && isExpanded) {
    const drawer = document.createElement('div');
    drawer.className = 'hud-drawer';

    if (regCount > 0) {
      const regNote = document.createElement('div');
      regNote.className = 'hud-reg-note';
      regNote.textContent = `Đã đăng ký thành công ${regCount} môn trong kế hoạch.`;
      drawer.appendChild(regNote);
    }

    const hint = document.createElement('div');
    hint.className = 'hud-hint';
    const pageTip = report.pageInfo
      ? `Hiện đang ở trang ${report.pageInfo}. Hãy chuyển trang phân trang, `
      : 'Hãy ';
    hint.textContent =
      `${pageTip}xoá ô tìm kiếm cột của bảng hoặc copy Mã MH bên dưới để tìm (không cần tải lại trang). ` +
      'Nếu nhóm dự kiến đã hết chỗ và muốn tìm nhóm khác, bấm "Tắt lọc".';
    drawer.appendChild(hint);

    for (const c of report.missingCourses) {
      const item = document.createElement('div');
      item.className = 'hud-missing-item';

      const meta = document.createElement('div');
      meta.className = 'hud-missing-meta';

      const codeEl = document.createElement('div');
      codeEl.className = 'hud-missing-code';
      const grpLabel = c.to ? `Nhóm ${c.group} - Tổ ${c.to}` : `Nhóm ${c.group}`;
      codeEl.textContent = `${c.courseCode} (${grpLabel})`;

      const nameEl = document.createElement('div');
      nameEl.className = 'hud-missing-name';
      nameEl.textContent = c.courseName;
      nameEl.title = c.courseName;

      meta.append(codeEl, nameEl);

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'hud-copy-btn';
      copyBtn.textContent = 'Copy mã';
      copyBtn.title = `Sao chép mã ${c.courseCode} để dán vào ô tìm kiếm của bảng`;
      copyBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(c.courseCode);
          copyBtn.textContent = 'Đã copy ✓';
          setTimeout(() => { copyBtn.textContent = 'Copy mã'; }, 1500);
        } catch {
          copyBtn.textContent = c.courseCode;
        }
      });

      item.append(meta, copyBtn);
      drawer.appendChild(item);
    }

    hud.appendChild(drawer);
  }
}

function unhideAllRows(table) {
  const scope = table || document;
  scope.querySelectorAll('tr[data-hanu-filter-hidden]').forEach(row => {
    row.removeAttribute('data-hanu-filter-hidden');
  });
}

function applyCourseFilter(table, mode) {
  const totalSelected = selectedCourses.size;
  const pageInfo = getPaginationInfo();

  // Safety guard: never allow filter to hide everything when no courses are selected
  if (filterEnabled && totalSelected === 0) {
    filterEnabled = false;
    try { chrome.storage.local.set({ [FILTER_STORAGE_KEY]: false }); } catch {}
  }

  if (!table) {
    removeFilterHud();
    lastFilterReport = {
      filterEnabled,
      tableFound: false,
      totalSelected,
      matchedCount: 0,
      totalRows: 0,
      pageInfo,
      registeredCourses: [],
      missingCourses: []
    };
    updateBadge(totalSelected);
    return lastFilterReport;
  }

  const tbody = table.querySelector('tbody');
  if (!filterEnabled || !tbody) {
    unhideAllRows(table);
    removeFilterHud();
    lastFilterReport = {
      filterEnabled: false,
      tableFound: true,
      totalSelected,
      matchedCount: 0,
      totalRows: tbody ? tbody.querySelectorAll(':scope > tr').length : 0,
      pageInfo,
      registeredCourses: [],
      missingCourses: []
    };
    updateBadge(totalSelected);
    return lastFilterReport;
  }

  const colMap = getColumnMap(table, mode);
  const selectedNorm = buildNormalizedSelectedMap();
  const matchedNormIds = new Set();
  let totalRows = 0;

  tbody.querySelectorAll(':scope > tr').forEach(row => {
    if (!isCourseRow(row, mode)) {
      row.removeAttribute('data-hanu-filter-hidden');
      return;
    }
    totalRows++;
    const ident = getRowIdentity(row, mode, colMap);
    if (ident && selectedNorm.has(ident.normId)) {
      row.removeAttribute('data-hanu-filter-hidden');
      matchedNormIds.add(ident.normId);
    } else {
      row.setAttribute('data-hanu-filter-hidden', 'true');
    }
  });

  const regEntries = readRegisteredEntries();
  const registeredCourses = [];
  const missingCourses = [];

  for (const [normId, course] of selectedNorm.entries()) {
    if (matchedNormIds.has(normId)) continue;
    const summary = {
      id: course.id,
      courseCode: course.courseCode,
      courseName: course.courseName,
      group: course.group,
      to: course.to
    };
    if (isCourseRegistered(course, regEntries)) {
      registeredCourses.push(summary);
    } else {
      missingCourses.push(summary);
    }
  }

  const pageCtrl = mode === 'mantine' ? findPageSizeControl(table) : null;
  const canExpandAll = Boolean(pageCtrl && pageCtrl.allOption && !pageCtrl.allOption.isActive);

  lastFilterReport = {
    filterEnabled: true,
    tableFound: true,
    totalSelected,
    matchedCount: matchedNormIds.size,
    totalRows,
    pageInfo,
    canExpandAll,
    registeredCourses,
    missingCourses
  };

  renderFilterHud(lastFilterReport);
  updateBadge(totalSelected);
  return lastFilterReport;
}

function reconcilePage() {
  if (isMutating) return lastFilterReport;
  const found = findAvailableTable();

  // Auto-switch Mantine "Số dòng" to "Tất cả" when Filter is active so all rows are in DOM
  if (found && filterEnabled && selectedCourses.size > 0) {
    const tbody = found.table.querySelector('tbody');
    const prevCount = tbody ? tbody.querySelectorAll(':scope > tr').length : 0;
    const expandRes = ensureShowAllRows(found.table, found.mode);
    if (expandRes.changed) {
      waitForTableUpdate(found.table, prevCount, () => {
        pendingExpandUntil = 0;
        reconcilePage();
      });
      return lastFilterReport;
    }
  }

  isMutating = true;
  if (pageObserver) pageObserver.disconnect();
  try {
    ensureStyles();
    if (!found) {
      applyCourseFilter(null, null);
      return lastFilterReport;
    }
    const thead = found.table.querySelector('thead');
    if (thead) injectHeaderColumn(thead, found.mode);
    injectAllRows(found.table, found.mode);
    applyCourseFilter(found.table, found.mode);
    return lastFilterReport;
  } finally {
    isMutating = false;
    if (pageObserver && document.body) {
      pageObserver.observe(document.body, { childList: true, subtree: true });
    }
  }
}

function scheduleReconcile(mutations) {
  if (isMutating) return;
  if (Array.isArray(mutations) && mutations.length > 0) {
    const hud = document.getElementById(HUD_ID);
    if (hud && mutations.every(m => hud.contains(m.target))) return;
  }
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
  const data = await chrome.storage.local.get(['selectedCourses', FILTER_STORAGE_KEY]);
  if (Array.isArray(data.selectedCourses)) {
    selectedCourses = new Map(data.selectedCourses.map(c => [c.id, c]));
    console.log('[HANU] Loaded ' + selectedCourses.size + ' courses from storage');
  }
  filterEnabled = Boolean(data[FILTER_STORAGE_KEY]) && selectedCourses.size > 0;
  updateBadge(selectedCourses.size);
}

function init() {
  loadFromStorage().then(() => {
    reconcilePage();
    startObserving();
  });
}

window.addEventListener('popstate', () => scheduleReconcile());

// Sync across tabs / Preview tab / Popup edits
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  let dirty = false;
  if (changes.selectedCourses) {
    const list = changes.selectedCourses.newValue || [];
    selectedCourses = new Map(list.map(c => [c.id, c]));
    if (selectedCourses.size === 0 && filterEnabled) {
      filterEnabled = false;
    }
    dirty = true;
  }
  if (changes[FILTER_STORAGE_KEY]) {
    const nextFilter = Boolean(changes[FILTER_STORAGE_KEY].newValue) && selectedCourses.size > 0;
    if (nextFilter !== filterEnabled) {
      filterEnabled = nextFilter;
      if (!filterEnabled) {
        hudExpanded = null;
        const found = findAvailableTable();
        if (found) restorePreviousPageSize(found.table, found.mode);
        else {
          previousPageSizeLabel = null;
          autoExpandedPageSize = false;
          expandedTableRef = null;
        }
      } else {
        autoExpandedPageSize = false;
      }
      dirty = true;
    }
  }
  if (dirty) {
    updateBadge(selectedCourses.size);
    reconcilePage();
  }
});

// Messages
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'GET_SELECTED_COURSES') {
    sendResponse({ courses: [...selectedCourses.values()] });
  } else if (msg.type === 'GET_FILTER_STATUS') {
    const found = findAvailableTable();
    if (found && filterEnabled && selectedCourses.size > 0) {
      const tbody = found.table.querySelector('tbody');
      const prevCount = tbody ? tbody.querySelectorAll(':scope > tr').length : 0;
      const expandRes = ensureShowAllRows(found.table, found.mode);
      if (expandRes.changed || Date.now() < pendingExpandUntil) {
        waitForTableUpdate(found.table, prevCount, () => {
          pendingExpandUntil = 0;
          sendResponse(reconcilePage());
        });
        return true;
      }
    }
    const report = reconcilePage();
    sendResponse(report || {
      filterEnabled,
      tableFound: false,
      totalSelected: selectedCourses.size,
      matchedCount: 0,
      totalRows: 0,
      pageInfo: getPaginationInfo(),
      registeredCourses: [],
      missingCourses: []
    });
  } else if (msg.type === 'SET_FILTER_STATE') {
    const requested = Boolean(msg.enabled);
    filterEnabled = requested && selectedCourses.size > 0;
    hudExpanded = null;
    const found = findAvailableTable();
    if (!filterEnabled) {
      pendingExpandUntil = 0;
      if (found) restorePreviousPageSize(found.table, found.mode);
      else {
        previousPageSizeLabel = null;
        autoExpandedPageSize = false;
        expandedTableRef = null;
      }
      const report = reconcilePage();
      sendResponse(report);
    } else if (found) {
      autoExpandedPageSize = false;
      const tbody = found.table.querySelector('tbody');
      const prevCount = tbody ? tbody.querySelectorAll(':scope > tr').length : 0;
      const expandRes = ensureShowAllRows(found.table, found.mode, { force: true });
      if (expandRes.changed || Date.now() < pendingExpandUntil) {
        waitForTableUpdate(found.table, prevCount, () => {
          pendingExpandUntil = 0;
          const report = reconcilePage();
          sendResponse(report);
        });
      } else {
        const report = reconcilePage();
        sendResponse(report);
      }
    } else {
      const report = reconcilePage();
      sendResponse(report);
    }
  } else if (msg.type === 'REMOVE_COURSE') {
    selectedCourses.delete(msg.courseId);
    if (selectedCourses.size === 0) filterEnabled = false;
    const found = findAvailableTable();
    if (found) {
      restoreVisualSelection(found.table, found.mode);
      applyCourseFilter(found.table, found.mode);
    } else {
      document.querySelectorAll('tr[data-hanu-selected="true"]').forEach(row => {
        const p = parseRow(row);
        if (p && p.id === msg.courseId) setRowSelectedState(row, false);
      });
      removeFilterHud();
    }
    updateBadge(selectedCourses.size);
    sendResponse({ ok: true });
  } else if (msg.type === 'CLEAR_ALL') {
    selectedCourses.clear();
    filterEnabled = false;
    hudExpanded = null;
    const found = findAvailableTable();
    if (found) restorePreviousPageSize(found.table, found.mode);
    else {
      previousPageSizeLabel = null;
      autoExpandedPageSize = false;
      expandedTableRef = null;
    }
    document.querySelectorAll('tr[data-hanu-selected="true"]').forEach(row => {
      setRowSelectedState(row, false);
    });
    unhideAllRows();
    removeFilterHud();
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
