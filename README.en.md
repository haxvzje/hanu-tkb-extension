<div align="center">

<img src="icons/icon128.png" alt="HANU TKB Preview" width="84" height="84" />

# HANU TKB Preview

**A lightweight Chrome Extension for Hanoi University (HANU) students to preview weekly timetables, catch schedule conflicts, and export plans directly from the course registration portal.**

[![Release](https://img.shields.io/github/v/release/haxvzje/hanu-tkb-extension?label=Release&color=1e66f5)](https://github.com/haxvzje/hanu-tkb-extension/releases/latest)
[![Manifest V3](https://img.shields.io/badge/Chrome-Manifest%20V3-1e66f5?logo=googlechrome&logoColor=white)](https://developer.chrome.com/docs/extensions/mv3/intro/)
[![Zero Dependencies](https://img.shields.io/badge/Dependencies-0-40a02b)](#architecture--privacy)
[![License: GPL-3.0](https://img.shields.io/github/license/haxvzje/hanu-tkb-extension?color=8839ef)](LICENSE)

<p>
  <a href="README.md"><img src="https://img.shields.io/badge/Ngôn%20ngữ-Tiếng%20Việt-6c6f85?style=for-the-badge" alt="Tiếng Việt" /></a>
  <a href="README.en.md"><img src="https://img.shields.io/badge/Language-English-1e66f5?style=for-the-badge" alt="English" /></a>
</p>

<br />

<img src="screenshots/tkb-dark.png" alt="HANU TKB Preview - Dark Mode" width="100%" />

</div>

---

## Overview

Planning a semester schedule on the university registration portal usually means squinting at dense table rows, cross-checking theory vs. practice dates by hand, and copying periods into spreadsheets just to make sure nothing overlaps.

**HANU TKB Preview** injects a non-intrusive `TKB` action column right into the course table on `dangkyhocphan.hanu.edu.vn` (with backward compatibility for `qldt.hanu.edu.vn`). You can draft and test combinations even before official registration windows open — completely client-side, without ever touching the university's registration checkboxes.

## Key Features

- **Native Portal Integration** — Injects independent `Chọn` / `Bỏ` buttons into the available courses table on both `dangkyhocphan.hanu.edu.vn` (Mantine UI) and legacy `qldt.hanu.edu.vn`, keeping your selection intact across pagination and filters.
- **Selected-Course Filter for Registration Rush** — Toggle **Filter Selected Courses** from the popup to display only the exact `Course Code + Group + Section` rows from your draft plan via non-destructive CSS hiding (zero interference with official checkboxes), paired with a floating status/warning HUD bar and 1-click disable with no page reload.
- **Unified Extension Popup** — Check selected courses, total credits, and conflict status at a glance, toggle course filtering, switch synced Catppuccin themes, and open or focus the full-tab Preview page in one click.
- **7-Day × 14-Period Timetable Grid** — Displays HANU period timestamps, visually distinguishes **Theory** (blue accent) and **Practice** (red accent) sessions, and shows rich hover tooltips with instructor codes, class groups, and date ranges.
- **Instant Conflict Detection** — Warns you immediately if a newly selected course overlaps an existing session on the same day, period range, and active date range, while highlighting conflicting cells and listing them in a summary bar on the timetable tab.
- **Real-Time Sync & Persistence** — Powered by `chrome.storage.local`, updates made on the portal appear instantly in the timetable tab and persist across browser restarts.
- **Smart Week Navigation** — Automatically jumps to the first active week of the semester when planning ahead, and filters every session accurately against its actual calendar date.
- **PDF & JSON Export / Import** —
  - **Export PDF:** Automatically picks the week with the highest course coverage, formats a landscape A4 printable sheet with a full credit summary table, and flags courses that only meet in other weeks.
  - **Export / Import JSON:** Back up schedule drafts or share a `.json` file with classmates so they can load and tweak the exact same timetable in one click.
- **Catppuccin Themes & Responsive Layout** — Switch between **Light (Latte)**, **Dark (Mocha)**, and **System** themes. Adapts seamlessly from wide desktop monitors (side-by-side grid + course sidebar) to split-screen and narrow windows.

## Screenshots

<table>
  <tr>
    <td align="center" width="50%">
      <img src="screenshots/tkb.png" alt="Light Mode (Catppuccin Latte)" /><br />
      <sub><b>Light Mode (Catppuccin Latte)</b> — Weekly grid, course sidebar &amp; hover tooltip</sub>
    </td>
    <td align="center" width="50%">
      <img src="screenshots/tkb-dark.png" alt="Dark Mode (Catppuccin Mocha)" /><br />
      <sub><b>Dark Mode (Catppuccin Mocha)</b> — Comfortable late-night schedule planning</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="screenshots/dkmh.png" alt="Course Registration Portal" /><br />
      <sub><b>Registration Portal</b> — Injected <code>TKB</code> column with <code>Chọn</code> / <code>Bỏ</code> controls</sub>
    </td>
    <td align="center" width="50%">
      <img src="screenshots/conflict.png" alt="Schedule Conflict Detection" /><br />
      <sub><b>Conflict Detection</b> — Flashing conflict cells and clear summary banner</sub>
    </td>
  </tr>
</table>

<details>
<summary><b>More: PDF &amp; JSON Export Dialog</b></summary>
<br />
<p align="center">
  <img src="screenshots/export-modal.png" alt="Export PDF &amp; JSON modal" width="85%" />
</p>
</details>

## Installation

Works on any Chromium-based browser (**Chrome, Edge, Brave, Arc, Cốc Cốc**).

### Option 1: Download Pre-Packaged Release (Recommended)

1. Download the latest `hanu-tkb-preview-v*.zip` archive from [**Releases**](https://github.com/haxvzje/hanu-tkb-extension/releases/latest).
2. Extract the `.zip` archive to a permanent folder on your computer.
3. Navigate to `chrome://extensions` in your browser.
4. Enable **Developer mode** in the top-right corner.
5. Click **Load unpacked** and select the extracted folder.

### Option 2: Load from Source

Built with plain Vanilla JavaScript (**zero-build, zero runtime dependencies**) — no Node.js or build step required:

```bash
git clone https://github.com/haxvzje/hanu-tkb-extension.git
```

Open `chrome://extensions` → enable **Developer mode** → click **Load unpacked** → select the `hanu-tkb-extension/` directory.

## Usage

1. Sign in to the HANU course registration portal at [dangkyhocphan.hanu.edu.vn/course-registration/](https://dangkyhocphan.hanu.edu.vn/course-registration/).
2. In the available courses table, click **Chọn** in the leftmost **TKB** column to add a class to your draft schedule.
   - Any time overlap triggers a confirmation prompt detailing the conflicting course and periods.
   - The extension toolbar badge keeps a live count of selected courses.
3. Click the **HANU TKB Preview** icon in your toolbar to open the **Quick Control Popup**:
   - View your course count, total credits, conflict status, and switch between synced **Light / Dark / System** themes.
   - Click **Mở trang Preview TKB** to open (or focus) the full-tab timetable view, inspect hover tooltips, **Export** (PDF or JSON), or **Import** a shared `.json` timetable.
   - When official registration opens, toggle **Lọc môn đã chọn** to show only the exact classes (**Course Code + Group + Section**) in your plan. If a planned group fills up or sits on another page, copy the course code or click **Tắt lọc** on the floating bottom-right HUD bar to restore the entire table instantly without reloading.

## Architecture & Privacy

- **100% Local & Private:** No external backend, no telemetry, and no network requests. Selected courses and theme preferences live solely in `chrome.storage.local`.
- **Minimal Permissions:** Requests only `storage` and `host_permissions` strictly scoped to HANU's official portals (`dangkyhocphan.hanu.edu.vn` and `qldt.hanu.edu.vn`).
- **Self-Contained Assets:** Font Awesome 7 icons are bundled locally under `shared/vendor/` for reliable offline rendering and PDF printing.

```text
hanu-tkb-extension/
├── manifest.json          # Chrome Manifest V3 configuration
├── background.js          # Service Worker: badge updates & filter indicator
├── content.js             # Portal injection, DOM parser, conflict detector & course filter
├── shared/
│   ├── theme.css          # Catppuccin Latte/Mocha tokens & theme switcher styles
│   ├── theme.js           # Synced theme manager for Popup & Preview
│   └── vendor/            # Bundled offline Font Awesome 7 assets
├── popup/
│   ├── popup.html         # Compact action popup UI
│   ├── popup.js           # Quick stats, Preview launcher & course filter toggle
│   └── popup.css          # Popup styles extending shared/theme.css
├── preview/
│   ├── preview.html       # Full-tab timetable preview UI
│   ├── preview.js         # 7×14 grid, week filter, PDF/JSON export-import, tooltips
│   └── preview.css        # Responsive & print styles for Preview page
└── icons/                 # Extension icons (16, 48, 128px)
```

## Feedback & Issues

Spot a schedule format that fails to parse or a layout quirk on the portal? Open an [Issue](https://github.com/haxvzje/hanu-tkb-extension/issues) with a sample schedule string so it can be fixed promptly.

If this extension saved you time during course registration, consider giving the repository a ⭐ **Star**!

## License

Released under the **GNU GPL v3.0** license — see [LICENSE](LICENSE) for details.
