# Director Review Board

Local-first audiovisual review tool for animation and video production. Born from the AZOR ASTRA production workflow, it runs on your computer without an account or AI service.

[Documentação em português](README.pt-BR.md)

## Features

- Independent projects with cuts, takes, references and version groups.
- Frame-based navigation, timecodes and timestamped review notes.
- Custom categories, priorities, statuses and production verdicts.
- Side-by-side version comparison with synchronization and looping.
- Links from cut annotations to source takes using edit decision lists (EDLs).
- JSON and Markdown import/export, activity history and up to 300 metadata snapshots per project.

## Getting started

The declared minimum is Python 3.8; CI currently tests Python 3.10, 3.11, 3.12 and 3.14 on Windows, Linux and macOS. The minimum itself is not currently verified by CI. No pip packages are required for the core application. Check with `python --version` on Windows or `python3 --version` on Linux/macOS. If missing, install Python from [python.org](https://www.python.org/downloads/) or your system package manager; on Windows enable “Add Python to PATH”.

- Windows: run `iniciar_windows.bat`.
- Linux: run `bash iniciar_linux.sh`.
- macOS: run `bash iniciar_mac.command`.
- Alternatively: `python3 servidor.py`.

The browser may open automatically; otherwise open http://127.0.0.1:8765/ manually. If port 8765 is busy, run the launcher with `--porta 9000` (Windows: `iniciar_windows.bat --porta 9000`; Linux/macOS: `python3 servidor.py --porta 9000`) and open http://127.0.0.1:9000/. Keep the terminal open while using the server. The interface is currently in Brazilian Portuguese. Create a project, import a browser-compatible video, and start reviewing. MP4/H.264 and WebM are typical choices; container acceptance does not guarantee playback.

Without Python, open `app/index.html` directly in a browser for limited browser-only use. Projects are stored in browser localStorage, videos are linked rather than copied and must be relinked each session; export project JSON regularly. Server-side validation and HTTP security headers do not apply in this mode.

The optional legacy converter uses FFprobe for duration detection and FFmpeg and NumPy for calibration. See its `--help` for details.

## Storage and limitations

Projects are stored in `projetos/`, which is excluded from Git except for `.gitkeep`. Back up the entire project folder to preserve media and metadata. The browser-only mode uses localStorage and requires relinking media each session; export JSON regularly.

Frame numbers are estimated from playback time and configured FPS. Variable-frame-rate media and drop-frame timecode are not guaranteed to be frame-accurate. History snapshots contain metadata, not video backups. Concurrent edits may conflict; use one editing window per project.

The server is intended for trusted local use only. JSON requests are limited to 16 MiB and video uploads to 2 GiB; no total disk quota is enforced. See [SECURITY.md](SECURITY.md) for limitations. Do not expose the server to the internet.

## License

MIT — see [LICENSE](LICENSE).
