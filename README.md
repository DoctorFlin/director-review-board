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

Install Python 3.8 or newer (a currently supported Python release is recommended). No pip packages are required for the core application.

- Windows: run `iniciar_windows.bat`.
- Linux: run `bash iniciar_linux.sh`.
- macOS: run `bash iniciar_mac.command`.
- Alternatively: `python3 servidor.py`.

Open http://127.0.0.1:8765/ in a modern browser. The interface is currently in Brazilian Portuguese. Create a project, import a browser-compatible video, and start reviewing. MP4/H.264 and WebM are typical choices; container acceptance does not guarantee playback.

The optional legacy converter uses FFprobe for duration detection and FFmpeg and NumPy for calibration. See its `--help` for details.

## Storage and limitations

Projects are stored in `projetos/`, which is excluded from Git except for `.gitkeep`. Back up the entire project folder to preserve media and metadata. The browser-only mode uses localStorage and requires relinking media each session; export JSON regularly.

Frame numbers are estimated from playback time and configured FPS. Variable-frame-rate media and drop-frame timecode are not guaranteed to be frame-accurate. History snapshots contain metadata, not video backups. Concurrent edits may conflict; use one editing window per project.

The server is intended for trusted local use only. JSON requests are limited to 16 MiB and video uploads to 2 GiB; no total disk quota is enforced. See [SECURITY.md](SECURITY.md) for limitations. Do not expose the server to the internet.

## License

MIT — see [LICENSE](LICENSE).
