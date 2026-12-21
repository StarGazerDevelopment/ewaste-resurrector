# Changelog

## [2.0.0] - 2026-12-21
- Rewrote server with zero dependencies (removed Express requirement).
- Added real CPU usage sampling, memory totals, disk usage via `fs.statfsSync`,
  LAN URLs, and in-memory history API.
- Rebuilt dashboard as legacy-browser-compatible ES5 page with live bars and
  history sparkline.
- Added tests covering health, stats, history, dashboard compatibility, and 404.

## [1.0.0] - 2026-12-21
- Initial stub release.
