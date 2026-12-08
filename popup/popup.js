// HANU TKB Preview - Extension Popup
const PORTAL_HOST_PATTERNS = [
  'dangkyhocphan.hanu.edu.vn',
  'qldt.hanu.edu.vn',
];
const PORTAL_REGISTRATION_URL = 'https://dangkyhocphan.hanu.edu.vn/course-registration/';
const FILTER_STORAGE_KEY = 'filterEnabled';

let courses = [];
let filterEnabled = false;
let activePortalTabId = null;
let portalStatus = null; // null | { connected: boolean, unreachable?: boolean, data?: object }

function isPortalUrl(url) {
  if (!url) return false;
  try {
    const u = new URL(url);
    return PORTAL_HOST_PATTERNS.includes(u.hostname);
  } catch {
    return false;
  }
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
    end: parseDateStr(m.length >= 2 ? m[1] : m[0]),
  };
}

function datesOverlap(r1, r2) {
  const d1 = getDateBounds(r1);
  const d2 = getDateBounds(r2);
  if (!d1 || !d2) return true;
  return d1.start <= d2.end && d1.end >= d2.start;
}

function countCourseConflicts(courseList) {
  let pairs = 0;
  for (let i = 0; i < courseList.length; i++) {
    const a = courseList[i];
    for (let j = i + 1; j < courseList.length; j++) {
      const b = courseList[j];
      let hit = false;
      for (const sa of a.sessions || []) {
        for (const sb of b.sessions || []) {
          if (
            sa.day === sb.day &&
            sa.start <= sb.end &&
            sa.end >= sb.start &&
            datesOverlap(sa.dateRange, sb.dateRange)
          ) {
            hit = true;
            break;
          }
        }
        if (hit) break;
      }
      if (hit) pairs++;
    }
  }
  return pairs;
}

function formatCourseTag(course) {
  const grp = course.to ? `N${course.group}-T${course.to}` : `N${course.group}`;
  return `${course.courseCode} (${grp})`;
}

async function openOrFocusPreviewTab() {
  const previewUrl = chrome.runtime.getURL('preview/preview.html');
  try {
    const tabs = await chrome.tabs.query({ url: previewUrl });
    if (tabs && tabs.length > 0) {
      const existing = tabs[0];
      await chrome.tabs.update(existing.id, { active: true });
      if (existing.windowId != null) {
        await chrome.windows.update(existing.windowId, { focused: true });
      }
      window.close();
      return;
    }
  } catch {}
  await chrome.tabs.create({ url: previewUrl });
  window.close();
}

function renderStats() {
  const countEl = document.getElementById('stat-courses');
  const creditsEl = document.getElementById('stat-credits');
  const conflictEl = document.getElementById('stat-conflict');

  const totalCredits = courses.reduce((sum, c) => sum + (Number(c.credits) || 0), 0);
  countEl.textContent = String(courses.length);
  creditsEl.textContent = `${totalCredits} TC`;

  conflictEl.className = 'status-pill';
  if (courses.length === 0) {
    conflictEl.classList.add('neutral');
    conflictEl.textContent = 'Trống';
    return;
  }

  const conflictPairs = countCourseConflicts(courses);
  if (conflictPairs > 0) {
    conflictEl.classList.add('conflict');
    conflictEl.textContent = `${conflictPairs} cặp trùng`;
  } else {
    conflictEl.classList.add('ok');
    conflictEl.textContent = 'Không trùng';
  }
}

function renderFilterUI() {
  const card = document.getElementById('filter-card');
  const toggle = document.getElementById('filter-toggle');
  const badge = document.getElementById('filter-badge');
  const dot = document.getElementById('portal-dot');
  const statusText = document.getElementById('portal-status-text');
  const openPortalBtn = document.getElementById('open-portal-btn');
  const feedback = document.getElementById('filter-feedback');
  const missingList = document.getElementById('missing-list');

  const hasCourses = courses.length > 0;
  const effectiveEnabled = hasCourses && filterEnabled;

  toggle.disabled = !hasCourses;
  toggle.setAttribute('aria-checked', effectiveEnabled ? 'true' : 'false');
  card.classList.toggle('is-active', effectiveEnabled);
  badge.classList.toggle('hidden', !effectiveEnabled);

  feedback.className = 'filter-feedback hidden';
  feedback.textContent = '';
  missingList.classList.add('hidden');
  missingList.textContent = '';
  openPortalBtn.classList.add('hidden');

  if (!hasCourses) {
    dot.className = 'status-dot warn';
    statusText.textContent = 'Chưa có môn dự kiến để lọc.';
    feedback.className = 'filter-feedback info';
    feedback.textContent = 'Hãy chọn môn trên trang ĐKMH hoặc bấm "Mở trang Preview TKB" để nhập file .json trước khi bật bộ lọc.';
    return;
  }

  if (!portalStatus || !portalStatus.connected) {
    if (portalStatus && portalStatus.unreachable) {
      dot.className = 'status-dot warn';
      statusText.textContent = 'Tab ĐKMH chưa kết nối với tiện ích.';
      feedback.className = 'filter-feedback warn';
      feedback.textContent = 'Tab ĐKMH được mở trước khi cài hoặc cập nhật tiện ích. Hãy tải lại tab 1 lần trước giờ mở đăng ký để bộ lọc hoạt động.';
      return;
    }

    dot.className = 'status-dot neutral';
    statusText.textContent = 'Tab hiện tại không phải trang ĐKMH.';
    openPortalBtn.classList.remove('hidden');
    if (effectiveEnabled) {
      feedback.className = 'filter-feedback info';
      feedback.textContent = `Đã bật sẵn bộ lọc cho ${courses.length} môn — sẽ tự áp dụng ngay khi bạn mở trang đăng ký học phần.`;
    }
    return;
  }

  const data = portalStatus.data;
  if (!data || !data.tableFound) {
    dot.className = 'status-dot warn';
    statusText.textContent = 'Đã kết nối cổng ĐKMH (chưa thấy bảng môn học).';
    if (effectiveEnabled) {
      feedback.className = 'filter-feedback info';
      feedback.textContent = 'Bộ lọc đã bật sẵn và sẽ tự động áp dụng ngay khi bảng danh sách môn học tải xong.';
    }
    return;
  }

  dot.className = 'status-dot ok';
  const pageSuffix = data.pageInfo ? ` • Trang ${data.pageInfo}` : '';
  statusText.textContent = `Đã kết nối cổng ĐKMH${pageSuffix}`;

  if (!effectiveEnabled) {
    return;
  }

  const matched = data.matchedCount || 0;
  const registeredCount = Array.isArray(data.registeredCourses) ? data.registeredCourses.length : 0;
  const missing = Array.isArray(data.missingCourses) ? data.missingCourses : [];

  if (matched === 0 && registeredCount < courses.length) {
    feedback.className = 'filter-feedback warn';
    feedback.textContent =
      `Không tìm thấy môn nào khớp trong bảng đang hiển thị (0/${courses.length})` +
      (data.pageInfo ? ` ở trang ${data.pageInfo}. ` : '. ') +
      'Hãy chuyển trang phân trang, xoá ô tìm kiếm của bảng, hoặc tắt lọc (không cần tải lại trang).';
  } else if (missing.length > 0) {
    feedback.className = 'filter-feedback warn';
    const regPart = registeredCount > 0 ? ` • Đã ĐK: ${registeredCount}` : '';
    feedback.textContent =
      `Đang hiện ${matched}/${courses.length} môn${regPart} • Chưa thấy ${missing.length} môn` +
      (data.pageInfo ? ` (đang ở trang ${data.pageInfo}). ` : '. ') +
      'Kiểm tra trang khác hoặc ô lọc cột của bảng (không cần tải lại trang).';
  } else {
    feedback.className = 'filter-feedback ok';
    const regPart = registeredCount > 0 ? ` • Đã ĐK: ${registeredCount}` : '';
    feedback.textContent = `Đang lọc chính xác: hiển thị ${matched}/${courses.length} môn${regPart}.`;
  }

  if (missing.length > 0 || registeredCount > 0) {
    missingList.classList.remove('hidden');
    for (const c of (data.registeredCourses || [])) {
      const chip = document.createElement('span');
      chip.className = 'missing-chip registered';
      chip.title = `${c.courseName} (Đã đăng ký)`;
      chip.textContent = `✓ ${formatCourseTag(c)}`;
      missingList.appendChild(chip);
    }
    for (const c of missing) {
      const chip = document.createElement('span');
      chip.className = 'missing-chip';
      chip.title = `${c.courseName} (Chưa thấy ở bảng hiện tại)`;
      chip.textContent = `? ${formatCourseTag(c)}`;
      missingList.appendChild(chip);
    }
  }
}

async function queryActivePortalStatus() {
  activePortalTabId = null;
  portalStatus = { connected: false };

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !isPortalUrl(tab.url)) {
      renderFilterUI();
      return;
    }

    activePortalTabId = tab.id;
    try {
      const resp = await chrome.tabs.sendMessage(tab.id, { type: 'GET_FILTER_STATUS' });
      if (resp && typeof resp === 'object') {
        portalStatus = { connected: true, data: resp };
      } else {
        portalStatus = { connected: false, unreachable: true };
      }
    } catch {
      portalStatus = { connected: false, unreachable: true };
    }
  } catch {
    portalStatus = { connected: false };
  }

  renderFilterUI();
}

async function toggleFilter() {
  if (!courses.length) return;
  const next = !filterEnabled;
  filterEnabled = next;
  renderFilterUI();

  if (activePortalTabId != null) {
    try {
      const resp = await chrome.tabs.sendMessage(activePortalTabId, {
        type: 'SET_FILTER_STATE',
        enabled: next,
      });
      if (resp && typeof resp === 'object') {
        portalStatus = { connected: true, data: resp };
      }
    } catch {
      portalStatus = { connected: false, unreachable: true };
    }
  }

  try {
    await chrome.storage.local.set({ [FILTER_STORAGE_KEY]: next });
  } catch {}

  renderFilterUI();
}

async function loadState() {
  try {
    const manifest = chrome.runtime.getManifest();
    const verEl = document.getElementById('ext-version');
    if (verEl && manifest?.version) {
      verEl.textContent = `v${manifest.version}`;
    }
  } catch {}

  try {
    const data = await chrome.storage.local.get(['selectedCourses', FILTER_STORAGE_KEY]);
    courses = Array.isArray(data.selectedCourses) ? data.selectedCourses : [];
    filterEnabled = Boolean(data[FILTER_STORAGE_KEY]) && courses.length > 0;
  } catch {
    courses = [];
    filterEnabled = false;
  }

  renderStats();
  renderFilterUI();
  await queryActivePortalStatus();
}

if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    let dirty = false;
    if (changes.selectedCourses) {
      courses = Array.isArray(changes.selectedCourses.newValue) ? changes.selectedCourses.newValue : [];
      if (!courses.length) filterEnabled = false;
      renderStats();
      dirty = true;
    }
    if (changes[FILTER_STORAGE_KEY]) {
      filterEnabled = Boolean(changes[FILTER_STORAGE_KEY].newValue) && courses.length > 0;
      dirty = true;
    }
    if (dirty) {
      renderFilterUI();
      if (activePortalTabId != null) {
        queryActivePortalStatus();
      }
    }
  });
}

document.addEventListener('DOMContentLoaded', async () => {
  if (window.HanuTheme) {
    await window.HanuTheme.initThemeSwitcher();
  }

  document.getElementById('open-preview-btn').addEventListener('click', openOrFocusPreviewTab);
  document.getElementById('filter-toggle').addEventListener('click', toggleFilter);
  document.getElementById('open-portal-btn').addEventListener('click', async () => {
    await chrome.tabs.create({ url: PORTAL_REGISTRATION_URL });
    window.close();
  });

  await loadState();
});
