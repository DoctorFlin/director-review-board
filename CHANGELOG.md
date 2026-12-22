# Changelog

## 1.2.0 — 2026-12-22

- Added automated Python tests and GitHub Actions coverage across Windows, Linux and macOS.
- Improved first-run launchers, Python detection and bilingual startup messages, including guidance when the local port is occupied.
- Added Project Horizon, a procedural A/B demo with six clips, review notes, verdicts and history. The prebuilt demo package is separate from the software distribution.
- Added an original visual identity and bilingual public documentation with screenshots and a walkthrough GIF.
- Hardened frontend import validation and rendering in browser-only and server modes. Invalid imports are rejected before they change the project; user text is handled as text in the reviewed paths.
- Preserved support for legacy JSON and JSONL comment imports and added browser regression tests for both execution modes.
- The software remains MIT. Project Horizon audiovisual material is CC BY 4.0 within the scope of its separate media notice.

## 1.1.0 — release candidate

- Local-only server, request origin checks, path restrictions and structural project validation.
- Upload size and container signature checks; unique temporary files.
- Corrected WebM/MKV signature literal and Windows launcher fallback.
- The interface references Google Fonts and retains system font fallbacks.
- Added local server content security policy and escaped selected annotation fields.
- Allow subsequent save attempts after a failed save.
- Added bilingual documentation and MIT license.

Full browser regression and cross-platform testing remain pending.
