// Run with local executables only: node tests/frontend_regression.mjs CHROMIUM PYTHON [HORIZON_ZIP]
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { withChromium } from '../demos/project-horizon/render.mjs';

const [browser, python, zip] = process.argv.slice(2);
assert(browser && python, 'Specify a local Chromium/Edge and Python executable');
const work = await mkdtemp(join(tmpdir(), 'drb-front-'));
let server, closed;
const quote = JSON.stringify;
const literal = '<b data-drb-probe="literal">Nota literal</b> — “edição” & \'aspas\' "duplas"';
const media = (id, n) => ({id, titulo: literal, tipo: 'corte', grupo: 'Control', versao: n,
  arquivo: `sintetico ${n}.mp4`, fps: 24, duracao: 10, blocos: [], segmentos: []});
const note = {id: 'note-"quoted" & 1', midia: 'clip-"1"', texto: literal, status: 'Aberto',
  prioridade: 'Alta', categoria: 'Outro', t: 1, quadro: 24, tc: '0:01.0'};
const project = {formato: 'painel-revisao', versao_formato: 1, id: 'synthetic_review',
  nome: literal, fps: 24, revisao: 1, categorias: ['Outro'], prioridades: ['Alta'],
  status: ['Aberto', 'Aprovado'], midias: [media(note.midia, 1), media('clip-2', 2)],
  comentarios: [note], eventos: [], vereditos: {}};
const packageOf = (...comentarios) => ({formato: 'painel-revisao/comentarios', versao_formato: 1, comentarios});

async function freePort() {
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const {port} = probe.address();
  await new Promise(r => probe.close(r));
  return port;
}

try {
  const data = join(work, 'dados');
  if (zip) {
    const hash = createHash('sha256').update(await readFile(zip)).digest('hex');
    assert.equal(hash, 'be9634487d254cb555e1df855de4d4ad6d2de09035fb6d921d56b9094b49a936',
      'Only the approved synthetic archive is accepted');
    execFileSync(resolve(python), ['-B', '-m', 'zipfile', '-e', resolve(zip), work]);
  } else await mkdir(data);
  // Keep the file:// profile and localStorage separate from any existing DRB instance.
  await cp('app', join(work, 'offline'), {recursive: true});
  const http = 'http://127.0.0.1:' + await freePort();
  server = spawn(resolve(python), ['-B', 'servidor.py', '--dados', data, '--porta', new URL(http).port,
    '--sem-navegador'], {stdio: 'ignore'});
  closed = once(server, 'close');
  for (let i = 0; ; i++) {
    if (await fetch(http+'/api/ping').then(r => r.ok).catch(() => false)) break;
    assert(i < 150 && server.exitCode === null, 'Synthetic server did not start');
    await delay(100);
  }

  await withChromium(resolve(browser), async ({send, evaluate}) => {
    await send('Network.enable');
    await send('Network.setBlockedURLs', {urls: ['*://fonts.googleapis.com/*', '*://fonts.gstatic.com/*']});
    await send('Page.enable');
    const expression = (fn, ...args) => evaluate(`(${fn})(...${quote(args)})`);
    async function until(fn, label, ...args) {
      for (let i = 0; i < 120; i++) {
        if (await expression(fn, ...args).catch(() => false)) return;
        await delay(50);
      }
      const message = await expression(() => document.querySelector('#aviso')?.textContent).catch(() => '');
      assert.fail(`${label}: ${message}`);
    }
    const waitFor = selector => until(s => !!document.querySelector(s), selector, selector);
    const click = selector => expression(s => document.querySelector(s).click(), selector);
    const set = (selector, value) => expression((s, v) => {
      const e = document.querySelector(s); e.value = v; e.dispatchEvent(new Event('change', {bubbles: true}));
    }, selector, value);
    const upload = (selector, payload, name) => expression((s, body, n) => {
      document.querySelector('#aviso').textContent = '';
      const input = document.querySelector(s);
      const transfer = new DataTransfer();
      transfer.items.add(new File([body], n));
      input.files = transfer.files;
      input.dispatchEvent(new Event('change', {bubbles: true}));
    }, selector, typeof payload === 'string' ? payload : quote(payload), name);
    const rejected = (reason = '') => until(expected => {
      const msg = document.querySelector('#aviso')?.textContent || '';
      return msg.includes('Não consegui importar:') && msg.includes(expected);
    }, 'Import rejection: ' + reason, reason);
    const confirmed = () => until(() => document.querySelector('#aviso')?.textContent.startsWith('Importado:'), 'Successful import');
    const state = (serverMode, id) => serverMode ?
      fetch(http + '/api/projetos/' + id).then(r => r.json()) :
      expression(key => JSON.parse(localStorage.getItem('painelRevisao:p:' + key)), id);
    async function go(base, suffix, selector) {
      await send('Page.navigate', {url: base + suffix});
      if (suffix) await until(hash => location.hash === hash, 'route', suffix);
      await waitFor(selector);
    }

    const offline = pathToFileURL(join(work, 'offline', 'index.html')).href;
    for (const [name, base, online] of [['browser', offline, false], ['server', http+'/', true]]) {
      await go(base, '', '#ni');
      await until(mode => document.querySelector('#modo').textContent.includes(mode), 'storage mode',
        online ? 'Servidor local' : 'Modo navegador');
      await set('#nn', 'Control created in UI');
      await click('#nc');
      await waitFor('#arqs');
      await go(base, '#/', '#ni');
      await upload('#ni', {...project, fps: '24'}, 'invalid.json');
      await rejected();
      assert(!await expression(() => [...document.querySelectorAll('.grade a')].some(x => x.hash.includes('synthetic_review'))));
      await upload('#ni', {...project, midias: [{...project.midias[0], arquivo: 'file:///synthetic-fixture.mp4'}]}, 'url.json');
      await rejected();
      const initialLinks = await expression(() => [...document.querySelectorAll('.grade a')].map(a => a.hash));
      const initialIds = online ? await fetch(http + '/api/projetos').then(r => r.json()) :
        await expression(() => JSON.parse(localStorage.getItem('painelRevisao:ids')));
      const projectCases = [
        [{...project, eventos: [{dados: {['__proto__']: null}}]}, 'chave reservada'],
        [{...project, comentarios: [{...note, historico: [null]}]}, 'historico[0]'],
        [{...project, midias: [{...project.midias[0], segmentos: [{inicio: 0, fim: '1'}]}]}, 'segmentos[0].fim'],
      ];
      for (const [invalid, reason] of projectCases) {
        await upload('#ni', invalid, 'invalid-structure.json');
        await rejected(reason);
        assert.deepEqual(await expression(() => [...document.querySelectorAll('.grade a')].map(a => a.hash)), initialLinks);
        assert.deepEqual(online ? await fetch(http + '/api/projetos').then(r => r.json()) :
          await expression(() => JSON.parse(localStorage.getItem('painelRevisao:ids'))), initialIds);
      }
      await upload('#ni', project, 'project.json');
      await waitFor('#vista .tx');
      assert.equal(await expression(() => document.querySelector('.tx').textContent), literal);
      assert.equal(await expression(() => document.querySelector('.tx b')), null);
      assert.equal(await expression(() => document.querySelector('li[data-c]').dataset.c), note.id);
      assert.equal(await expression(() => document.querySelectorAll('#vista [data-drb-probe]').length), 0);
      const id = await expression(() => location.hash.split('/')[2]);
      await click('[data-v=like]');
      await until(() => document.querySelector('[data-v=like]').classList.contains('on'), 'verdict');
      await go(base, '#/p/'+id+'/comparar?a='+encodeURIComponent(note.midia)+'&b=clip-2', '#selB');
      assert.equal(await expression(() => document.querySelector('#selA').value), note.midia);
      await go(base, '#/p/'+id+'/comentarios', '#imp');
      await set('[data-f=status]', '');
      const original = await state(online,id);
      assert.equal(original.vereditos['clip-2'].valor, 'like');
      await upload('#imp', packageOf({...note,id:'valid-first'}, {...note,id:'invalid-second',quadro:'24'}), 'notes.json');
      await rejected();
      assert.deepEqual(await state(online,id), original);
      await upload('#imp', packageOf({...note,id:'new-note'}), 'notes.json');
      await confirmed();
      assert.equal((await state(online,id)).comentarios.length, 2);
      await set('#impDest', note.midia);
      await upload('#imp', '- 0:02.0 My inert Markdown note & "quote"', 'notes.md');
      await confirmed();
      assert.equal((await state(online,id)).comentarios.length, 3);
      const beforeBadShape = await state(online,id);
      await upload('#imp', {...packageOf(note), vereditos: []}, 'shape.json');
      await rejected();
      assert.deepEqual(await state(online,id), beforeBadShape);
      for (const [invalidNote, reason] of [
        [{...note, origem: {dados: {['__proto__']: null}}}, 'chave reservada'],
        [{...note, historico: [{mudancas: {status: ['Aberto']}}]}, 'mudancas'],
      ]) {
        await upload('#imp', packageOf({...note,id:'not-applied'}, invalidNote), 'rejected-notes.json');
        await rejected(reason);
        assert.deepEqual(await state(online,id), beforeBadShape);
        assert(!await expression(() => [...document.querySelectorAll('#vista tr[data-c]')]
          .some(row => row.dataset.c === 'not-applied')));
      }
      await go(base, '#/p/'+id+'/midias', '#edlOk');
      const mediaRows = await expression(() => document.querySelectorAll('#lista [data-m]').length);
      await set('#edlT', 'sintetico-take.mp4 0 23 trecho válido\noutro-take.mp4 30 10 intervalo inválido');
      await click('#edlOk');
      await until(() => document.querySelector('#aviso').textContent.includes('EDL, linha 2'), 'EDL rejection');
      assert.deepEqual(await state(online,id), beforeBadShape);
      assert.equal(await expression(() => document.querySelectorAll('#lista [data-m]').length), mediaRows);
      await go(base, '#/p/'+id+'/projeto', '#exp');
      await expression(() => {
        const original = URL.createObjectURL;
        URL.createObjectURL = blob => { window.exported = blob.text(); return original(blob); };
      });
      await click('#exp');
      assert.equal(JSON.parse(await evaluate('window.exported')).comentarios.length, 3);
      await go(base, '#/p/'+id+'/historico', 'button[data-r]');
      const rev = (await state(online,id)).revisao;
      // The dialog is opened by the trusted UI click; accept with CDP while the click is pending.
      const pending = click('button[data-r]');
      await delay(150);
      await send('Page.handleJavaScriptDialog', {accept:true});
      await pending;
      await until(() => document.querySelector('#aviso').textContent === 'Cópia restaurada.', 'restore');
      const restored = await state(online,id);
      assert.equal(restored.revisao, rev+1);
      assert.equal(restored.comentarios.length, 2);
      await go(base, '#/p/'+id+'/comentarios', '#imp');
      const legacy = (id, t) => ({id, data: {cut: note.midia, t, frame: t * 24, text: literal}});
      await upload('#imp', {cut: note.midia, id: 'legacy-json', t: '3', frame: '72', text: literal}, 'legacy.json');
      await confirmed();
      await upload('#imp', [legacy('legacy-jsonl-1', 4), legacy('legacy-jsonl-2', 5)].map(quote).join('\n'), 'legacy.jsonl');
      await confirmed();
      const legacyNotes = (await state(online,id)).comentarios.filter(c => c.id.startsWith('legacy-'));
      assert.deepEqual(legacyNotes.map(c => [c.id, c.t, c.quadro, c.texto]), [
        ['legacy-json', 3, 72, literal], ['legacy-jsonl-1', 4, 96, literal], ['legacy-jsonl-2', 5, 120, literal],
      ]);
      assert.equal(await expression(() => document.querySelectorAll('#vista [data-drb-probe]').length), 0);
      console.log(`PASS ${name}: R1A and R1B — nested keys, history/segments, atomic EDL rejection, legacy JSON/JSONL, literal DOM`);
    }
    if (zip) {
      await go(http+'/', '#/p/project_horizon/comparar?a=h03-v1&b=h03-v2', '#selB');
      await until(() => {
        const videos = [...document.querySelectorAll('#vista video')];
        return videos.length === 2 && videos.every(v => v.videoWidth === 1280 && v.duration === 10);
      }, 'Project Horizon media');
      await expression(() => {
        for (const v of document.querySelectorAll('#vista video')) v.muted = true;
        document.querySelector('#ambosPlay').click();
      });
      await until(() => [...document.querySelectorAll('#vista video')].every(v => v.currentTime > 0.1),
        'Project Horizon playback');
      const p = await state(true,'project_horizon');
      assert.deepEqual([p.midias.length,p.comentarios.length,Object.keys(p.vereditos).length],[6,21,6]);
      await go(http+'/', '#/p/project_horizon/historico', 'button[data-r]');
      assert.equal(await expression(() => document.querySelectorAll('button[data-r]').length),2);
      const fixture = JSON.parse(await readFile(join(data,'project_horizon','projeto.json'),'utf8'));
      await go(offline,'#/','#ni');
      await upload('#ni', fixture, 'horizon.json');
      await until(() => document.querySelector('#titulo').textContent.includes('Project Horizon'), 'Project Horizon offline');
      assert.equal((await state(false,'project_horizon')).comentarios.length,21);
      console.log('PASS Project Horizon: A/B playback and 6 media, 21 notes, 6 verdicts, 2 snapshots; offline JSON opens');
    }
  });
} finally {
  if (server) { server.kill(); await closed; }
  await rm(work, {recursive:true, force:true});
}
