# Frontend regression tests

Run from the repository root with Node.js 22+ (native WebSocket), a local
Chromium-based browser executable and Python. These are optional test tools,
not runtime dependencies. No npm packages or FFmpeg are used.

```powershell
python -B -m unittest discover -s tests -v
node tests/frontend_regression.mjs "PATH TO EDGE OR CHROMIUM" "PATH TO PYTHON"
```

Optionally pass the approved Project Horizon CC BY 4.0 ZIP as a third argument
to include playback and metadata checks. The test verifies its SHA-256 before
extracting it. The suite uses a temporary browser profile, a temporary file-mode
copy, and an isolated loopback server and data directory. It does not read the
normal DRB data directory or write to the source ZIP.

The synthetic scenarios cover both modes, including valid imports, rejected
types and URLs, unchanged state on rejection, literal rendering, A/B selection,
verdicts, export, and history restore.

Suggested CI follow-up: run the synthetic scenarios in a dedicated browser-test
job with explicitly provisioned Node and Chromium and a timeout. Keep the
existing Python matrix unchanged; do not upload the Project Horizon ZIP to run
the synthetic tests. The runner was validated locally on Windows with Edge.
