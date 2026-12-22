# Director Review Board

![Director Review Board](docs/assets/branding/banner.svg)

Local-first audiovisual review for animation and video production. Compare cuts side by side and manage feedback frame by frame, on your computer without an account or AI service.

[Documentação em português](README.pt-BR.md)

## Features

- Independent projects with cuts, takes, references and version groups.
- Frame-based navigation, timecodes and timestamped review notes.
- Custom categories, priorities, statuses and production verdicts.
- Side-by-side version comparison with synchronization and looping.
- Links from cut annotations to source takes using edit decision lists (EDLs).
- JSON and Markdown import/export, activity history and up to 300 metadata snapshots per project.


## Demo: Project Horizon

![Simultaneous comparison and frame stepping in DRB](docs/assets/demo/project-horizon.gif)

Real screenshots of the Brazilian Portuguese interface, using only the fictional Project Horizon project:

[![A/B comparison of The Arrival](docs/assets/screenshots/comparison.png)](docs/assets/screenshots/comparison.png)

- [A/B comparison](docs/assets/screenshots/comparison.png)
- [Frame-by-frame review](docs/assets/screenshots/frame-review.png)
- [Comments, priorities and statuses](docs/assets/screenshots/comments.png)
- [Revision history](docs/assets/screenshots/history.png)
- [Media and versions](docs/assets/screenshots/media-versions.png)

If you already have the demo package, extract it into a new folder and open its data separately using the [bilingual guide](demos/project-horizon/USAGE.md). To rebuild the demo using the optional tools, see [Project Horizon](demos/project-horizon/README.md). The ZIP and source videos are not included in Git.

## Getting started

With access to the [GitHub repository](https://github.com/DoctorFlin/director-review-board), choose **Code → Download ZIP**, then extract it, or clone it:

```sh
git clone https://github.com/DoctorFlin/director-review-board.git
cd director-review-board
```

The source archive is separate from the optional Project Horizon demo ZIP. Run the commands below from the extracted or cloned folder.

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

## Architecture and workflow

The local HTTP server uses only the Python standard library; the browser interface uses plain HTML, CSS and JavaScript. The empty project template is in [modelos/projeto_vazio](modelos/projeto_vazio/). Each project stores metadata in `projeto.json`, video in `midia/` and snapshots in `historico/`. Use `--dados "path/to/projects"` to select another data directory, `--host 127.0.0.1` for the supported loopback address, and `--sem-navegador` to skip automatic browser launch.

Create a project (default 24 FPS), then import videos from **Mídias** as cuts, takes or references. Group related versions and edit their titles, production notes and timeline blocks. Step with the player buttons or arrow keys (Shift + arrow moves one second). The player displays a timecode, frame index and SMPTE readout, and supports speeds from 0.25× to 2×.

In **Comparar**, align corresponding moments, then lock synchronization so A drives B. Nearby comments appear within three seconds of each playhead. In **Comentários**, filter or bulk-update statuses, mark a note as fixed in a specific version, and inspect its edit history. Notes are archived rather than deleted. JSON imports recognize existing note IDs; Markdown accepts both exported notes and simple lines such as `- 0:19.1 Cut jumps without a transition`. **Histórico** lists activity and downloadable or restorable metadata snapshots.

To link a cut to its original takes, use **Mídias → EDL** with one line per segment: `take_filename first_frame last_frame label`. Import missing take files afterward, or set a note's take and frame manually. ProRes and DNxHD should be converted to a browser-playable format first.

The [Portuguese guide](README.pt-BR.md) includes the field-level `projeto.json` reference. To start manually, copy the empty template into a new project folder and set its `id` and `nome`.

## Tests and compatibility

```sh
python -m unittest discover -s tests -v
```

The DRB matrix covers Python 3.10, 3.11, 3.12 and 3.14 on Windows, Linux and macOS. The declared minimum, 3.8, is not in the matrix. The optional audiovisual generation pipeline was validated locally on Windows; it is not covered by the DRB matrix.

## Licenses and contributions

The software retains its [MIT license](LICENSE). The Project Horizon audiovisual material is licensed under [CC BY 4.0](demos/project-horizon/LICENSE-MEDIA.md), effective 21 December 2026 under [DEC-DRB-004-01](docs/audiovisual-license-proposal.md). Credit: **Project Horizon — DoctorFlin / Director Review Board contributors**. See the media notice for scope and exclusions.

Contributions: include reproduction steps, operating system and Python version, use synthetic data, and follow the [security guidance](SECURITY.md).
