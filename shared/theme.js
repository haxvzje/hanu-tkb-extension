// HANU TKB Preview - Shared Theme Manager (Catppuccin Latte & Mocha)
(function (global) {
  const THEME_STORAGE_KEY = 'themeMode';
  const THEME_LOCAL_KEY = 'hanu-tkb-theme';
  const THEME_META = {
    light:  { icon: 'fa-sun',     label: 'Light Mode (Latte)' },
    dark:   { icon: 'fa-moon',    label: 'Dark Mode (Mocha)' },
    system: { icon: 'fa-desktop', label: 'Mặc định theo hệ thống' },
  };

  let themeMode = 'system';
  let forceLight = false;
  let changeListeners = [];
  let storageBound = false;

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
    return !forceLight && resolveTheme(themeMode) === 'dark';
  }

  // Apply cached theme immediately to avoid flash before DOMContentLoaded
  try {
    const cachedTheme = typeof localStorage !== 'undefined' ? localStorage.getItem(THEME_LOCAL_KEY) : null;
    if (cachedTheme && THEME_META[cachedTheme]) themeMode = cachedTheme;
  } catch {}
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.setAttribute('data-theme', resolveTheme(themeMode));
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

  function notifyListeners() {
    for (const fn of changeListeners) {
      try { fn(themeMode, resolveTheme(themeMode)); } catch {}
    }
  }

  function applyTheme(mode, { notify = true } = {}) {
    const validMode = THEME_META[mode] ? mode : 'system';
    themeMode = validMode;
    const resolved = forceLight ? 'light' : resolveTheme(validMode);
    if (typeof document !== 'undefined' && document.documentElement) {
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

    if (notify) notifyListeners();
  }

  async function setThemeMode(mode) {
    const validMode = THEME_META[mode] ? mode : 'system';
    applyTheme(validMode, { notify: true });
    try { localStorage.setItem(THEME_LOCAL_KEY, validMode); } catch {}
    try { await chrome.storage.local.set({ [THEME_STORAGE_KEY]: validMode }); } catch {}
  }

  function setForceLight(flag) {
    forceLight = Boolean(flag);
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.setAttribute('data-theme', forceLight ? 'light' : resolveTheme(themeMode));
    }
  }

  function bindStorageSync() {
    if (storageBound || typeof chrome === 'undefined' || !chrome.storage?.onChanged) return;
    storageBound = true;
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' || !changes[THEME_STORAGE_KEY]) return;
      const nextTheme = changes[THEME_STORAGE_KEY].newValue || 'system';
      if (nextTheme !== themeMode) {
        applyTheme(nextTheme, { notify: true });
        try { localStorage.setItem(THEME_LOCAL_KEY, nextTheme); } catch {}
      }
    });
  }

  async function initThemeSwitcher({ onThemeChange } = {}) {
    if (typeof onThemeChange === 'function' && !changeListeners.includes(onThemeChange)) {
      changeListeners.push(onThemeChange);
    }

    applyTheme(themeMode, { notify: false });
    bindStorageSync();

    try {
      const stored = await chrome.storage.local.get([THEME_STORAGE_KEY]);
      if (stored[THEME_STORAGE_KEY] && THEME_META[stored[THEME_STORAGE_KEY]]) {
        applyTheme(stored[THEME_STORAGE_KEY], { notify: false });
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

    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      const onSystemChange = () => {
        if (themeMode === 'system') applyTheme('system', { notify: true });
      };
      if (typeof mq.addEventListener === 'function') {
        mq.addEventListener('change', onSystemChange);
      } else if (typeof mq.addListener === 'function') {
        mq.addListener(onSystemChange);
      }
    }
  }

  global.HanuTheme = {
    THEME_STORAGE_KEY,
    THEME_LOCAL_KEY,
    THEME_META,
    getMode: () => themeMode,
    resolveTheme,
    isDarkTheme,
    setForceLight,
    applyTheme,
    setThemeMode,
    closeThemeMenu,
    initThemeSwitcher,
  };
})(window);
