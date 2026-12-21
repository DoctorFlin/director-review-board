import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { constants } from 'node:fs';
import { copyFile, lstat, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';

const here = dirname(fileURLToPath(import.meta.url));
const width = 1280, height = 720, fps = 24, seconds = 10;
const clips = [1, 2, 3].flatMap(scene => [1, 2].map(version =>
  ({scene, version, id: `h0${scene}-v${version}`})));

const run = promisify(execFile);

async function pathInfo(path) {
  try { return await lstat(path); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
}

async function checkFFmpeg() {
  let stdout;
  try {
    ({stdout} = await run('ffmpeg', ['-hide_banner', '-encoders'], {timeout: 10000}));
  } catch (error) {
    throw new Error(`FFmpeg unavailable on PATH: ${error.message}`);
  }
  if (!/\blibx264\s/.test(stdout) || !/\baac\s/.test(stdout))
    throw new Error('FFmpeg must provide the libx264 and aac encoders');
}

async function stop(child) {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
  const graceful = once(child, 'exit', {signal: AbortSignal.timeout(3000)});
  child.kill();
  try { await graceful; }
  catch (error) {
    if (error.name !== 'AbortError') throw error;
    if (child.exitCode !== null || child.signalCode !== null) return;
    const forced = once(child, 'exit', {signal: AbortSignal.timeout(3000)});
    child.kill('SIGKILL');
    await forced;
  }
}

export async function withChromium(executable, work) {
  const profile = await mkdtemp(join(tmpdir(), 'horizon-chromium-'));
  const process = spawn(executable, ['--headless', '--disable-gpu',
    '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
    '--disable-sync', '--disable-component-update', '--no-proxy-server',
    '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0',
    '--autoplay-policy=no-user-gesture-required',
    `--user-data-dir=${profile}`, 'about:blank'], {stdio: 'ignore'});
  let socket;
  try {
    await once(process, 'spawn');
    let target;
    for (let i = 0; i < 100 && process.exitCode === null; i++) {
      try {
        const port = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0].trim();
        if (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535) continue;
        const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`, {signal: AbortSignal.timeout(1000)})).json();
        target = pages.find(page => page.type === 'page' &&
          page.webSocketDebuggerUrl?.startsWith(`ws://127.0.0.1:${port}/devtools/page/`));
      } catch (error) {
        if (!['ENOENT', undefined].includes(error.code)) throw error;
      }
      if (target) break;
      await delay(100);
    }
    if (!target) throw new Error('Chromium did not expose its local rendering tab');
    socket = new WebSocket(target.webSocketDebuggerUrl);
    await once(socket, 'open', {signal: AbortSignal.timeout(5000)});
    let sequence = 0;
    const pending = new Map();
    socket.addEventListener('message', ({data}) => {
      const {id, result, error} = JSON.parse(data);
      if (!pending.has(id)) return;
      const {resolve, reject, timer} = pending.get(id);
      pending.delete(id);
      clearTimeout(timer);
      if (error) reject(new Error(error.message)); else resolve(result);
    });
    socket.addEventListener('close', () => {
      for (const {reject, timer} of pending.values()) {
        clearTimeout(timer);
        reject(new Error('Chromium closed its local debugging connection'));
      }
      pending.clear();
    });
    function send(method, params) {
      return new Promise((resolve, reject) => {
        const id = ++sequence;
        const timer = setTimeout(() => {
          pending.delete(id);
          reject(new Error(`Chromium command timed out: ${method}`));
        }, 30000);
        pending.set(id, {resolve, reject, timer});
        socket.send(JSON.stringify({id, method, params}));
      });
    }
    async function evaluate(expression) {
      const response = await send('Runtime.evaluate', {expression, awaitPromise: true, returnByValue: true});
      if (response.exceptionDetails)
        throw new Error(response.exceptionDetails.exception?.description ?? response.exceptionDetails.text);
      return response.result.value;
    }
    return await work({evaluate, send});
  } finally {
    socket?.close();
    try {
      await stop(process);
    } finally {
      await rm(profile, {recursive: true, force: true, maxRetries: 8, retryDelay: 150});
    }
  }
}

function score(scene, version) {
  const rate = 48000, count = rate * seconds;
  const wav = Buffer.alloc(44 + count * 4);
  wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(2, 22);
  wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 4, 28);
  wav.writeUInt16LE(4, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(count * 4, 40);
  const sine = phase => Math.sin(2 * Math.PI * phase);
  const root = [48.999, 55, 43.654][scene - 1];
  let seed = 413, noise = 0;
  const beat = [5.1, version === 1 ? 4.7 : 5.5, version === 1 ? 8.25 : 6.2][scene - 1];
  for (let i = 0; i < count; i++) {
    const t = i / rate;
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    noise = .94 * noise + .06 * (seed / 2147483648 - 1);
    const envelope = Math.min(1, t / .85, (seconds - t) / 1.1);
    const swell = Math.exp(-((t - beat) ** 2) / (scene === 2 ? .30 : .95));
    const pulse = scene === 2 ? .32 + .68 * (.5 + .5 * sine(t * (version === 1 ? 2.2 : 1.4))) ** 2 : .6 + .4 * sine(t * .23);
    const engine = .10 * sine(root * t + .31 * sine(.15 * t)) + .045 * sine(2 * root * t) + noise * (.13 + .32 * swell);
    for (let c = 0; c < 2; c++) {
      const chord = .036 * sine(root * 3 * t + .09 * sine(t * .48 + c * .25))
        + .03 * sine(root * 4.01 * t + c * .12) + .018 * sine(root * 5.99 * t);
      wav.writeInt16LE(Math.round(32767 * envelope * (engine * pulse + chord + .06 * swell * sine(31 * t))), 44 + 4 * i + 2 * c);
    }
  }
  return wav;
}

async function render(clip, evaluate, media, workdir) {
  const wav = join(workdir, 'score.wav');
  const partial = join(workdir, `${clip.id}.mp4`);
  await writeFile(wav, score(clip.scene, clip.version));
  const encoder = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-n',
    '-protocol_whitelist', 'pipe', '-f', 'image2pipe', '-framerate', String(fps), '-vcodec', 'mjpeg', '-i', 'pipe:0',
    '-protocol_whitelist', 'file', '-f', 'wav', '-i', wav,
    '-c:v', 'libx264', '-preset', 'fast', '-crf', '17', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', '-shortest', partial],
  {stdio: ['pipe', 'inherit', 'inherit']});
  const closed = new Promise((resolve, reject) => {
    encoder.once('error', reject);
    encoder.once('close', code => code === 0 ? resolve() : reject(new Error(`FFmpeg exited: ${code}`)));
  });
  closed.catch(() => {}); // Also observed below if the encoder exits while frames are in flight.
  encoder.stdin.on('error', () => {});
  try {
    for (let frame = 0; frame < fps * seconds; frame++) {
      const jpeg = await evaluate(`horizonFrame(${clip.scene},${clip.version},${frame / fps});
        document.querySelector('canvas').toDataURL('image/jpeg', .97).split(',')[1]`);
      await new Promise((resolve, reject) => encoder.stdin.write(Buffer.from(jpeg, 'base64'),
        error => error ? reject(error) : resolve()));
    }
    encoder.stdin.end();
    const timeout = AbortSignal.timeout(30000);
    if (encoder.exitCode === null)
      await once(encoder, 'close', {signal: timeout});
    await closed;
    await copyFile(partial, join(media, `${clip.id}.mp4`), constants.COPYFILE_EXCL);
    console.log(`Rendered ${clip.id} (${fps * seconds} frames)`);
  } finally {
    await stop(encoder);
  }
}

async function main() {
  const [output, browser, selection] = process.argv.slice(2);
  const selected = selection && selection !== 'preview' ? clips.filter(c => c.id === selection) : clips;
  if (!output || !browser || !selected.length)
    throw new Error('Usage: node render.mjs OUTPUT CHROMIUM_EXECUTABLE [preview|h01-v1|…]');
  const requested = resolve(output);
  const existing = await pathInfo(requested);
  if (existing && !existing.isDirectory()) throw new Error('Output must be a real directory');
  const out = existing ? await realpath(requested) :
    join(await realpath(dirname(requested)), basename(requested));
  const delta = relative(await realpath(join(here, '..', '..')), out);
  if (!delta || (!isAbsolute(delta) && delta !== '..' && !delta.startsWith('..' + sep)))
    throw new Error('Place generated media outside the repository');
  const executable = await realpath(resolve(browser)).catch(error => {
    throw new Error(`Chromium executable unavailable: ${error.message}`);
  });
  if (!(await lstat(executable)).isFile()) throw new Error('Chromium executable must be a file');
  const media = join(out, 'midias');
  if (selection === 'preview') {
    if (await pathInfo(join(out, 'style-frames.png'))) throw new Error('Preview already exists');
  } else {
    const info = await pathInfo(media);
    if (info && !info.isDirectory()) throw new Error('midias must be a real directory');
    for (const clip of selected)
      if (await pathInfo(join(media, `${clip.id}.mp4`))) throw new Error(`Clip already exists: ${clip.id}`);
    await checkFFmpeg();
  }
  if (!existing) await mkdir(out);
  if (selection !== 'preview' && !await pathInfo(media)) await mkdir(media);
  const work = await mkdtemp(join(tmpdir(), 'horizon-render-'));
  try {
    await withChromium(executable, async ({evaluate, send}) => {
      await send('Network.enable');
      await send('Network.emulateNetworkConditions', {
        offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0,
      });
      await evaluate(`document.body.innerHTML = '<canvas width="${width}" height="${height}"></canvas>'`);
      await evaluate(await readFile(join(here, 'horizon.js'), 'utf8'));
      if (selection === 'preview') {
        const rows = await evaluate(`(() => {
          const sheet = document.createElement('canvas'); sheet.width = 960; sheet.height = 1080;
          const c = sheet.getContext('2d');
          ${JSON.stringify(clips)}.forEach(({scene, version}, row) => [1.5, 4.5, 8.5].forEach((t, column) => {
            horizonFrame(scene, version, t);
            c.drawImage(document.querySelector('canvas'), column * 320, row * 180, 320, 180);
          }));
          return sheet.toDataURL().split(',')[1];
        })()`);
        await writeFile(join(out, 'style-frames.png'), Buffer.from(rows, 'base64'), {flag: 'wx'});
        return;
      }
      for (const clip of selected) await render(clip, evaluate, media, work);
    });
  } finally {
    await rm(work, {recursive: true, force: true});
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href)
  await main().catch(error => { console.error(error.message); process.exitCode = 1; });
