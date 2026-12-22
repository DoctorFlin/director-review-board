/* Painel de Revisão Audiovisual
 * Funciona de dois jeitos:
 *  - com o servidor local (servidor.py): projetos e vídeos ficam em pastas no disco;
 *  - sem servidor (abrindo index.html direto): projetos ficam no navegador
 *    (localStorage) e os vídeos são vinculados a cada sessão.
 * Nenhuma dependência externa além das fontes (opcionais). */
(() => {
'use strict';

// ---------------------------------------------------------------- utilidades
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = t => { t = Math.max(0, +t || 0); const m = Math.floor(t / 60), s = t - m * 60; return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1); };
const fmtSMPTE = (t, fps) => { const f = quadroDe(t, fps), F = Math.round(fps); const fr = f % F, s = Math.floor(f / F); return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60, fr].map(n => String(n).padStart(2, '0')).join(':'); };
const quadroDe = (t, fps) => Math.floor((+t || 0) * fps + 1e-4);
const agoraISO = () => new Date().toISOString();
const dataBR = iso => { if (!iso) return ''; const d = new Date(iso); return isNaN(d) ? String(iso) : d.toLocaleString('pt-BR', {dateStyle: 'short', timeStyle: 'short'}); };
const novoId = p => p + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const slug = s => (String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60)) || 'projeto';
const baixar = (nome, texto, tipo = 'application/json') => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([texto], {type: tipo + ';charset=utf-8'})); a.download = nome; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); };
const lerArquivo = f => new Promise((ok, ruim) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = ruim; r.readAsText(f, 'utf-8'); });
const clone = o => JSON.parse(JSON.stringify(o));
let avisoTimer;
function aviso(t, ms = 3500) { const a = $('#aviso'); a.textContent = t; a.classList.add('vis'); clearTimeout(avisoTimer); avisoTimer = setTimeout(() => a.classList.remove('vis'), ms); }

const MODELO = {
  formato: 'painel-revisao', versao_formato: 1, id: '', nome: '', descricao: '', fps: 24, criado: '', atualizado: '', revisao: 1, autor_padrao: '',
  categorias: ['Anatomia', 'Continuidade', 'Personagem / modelo', 'Cenário', 'Câmera / enquadramento', 'Animação / movimento', 'Efeitos / sangue', 'Áudio / fala', 'Edição / ritmo', 'Elogio', 'Outro'],
  prioridades: ['Crítica', 'Alta', 'Média', 'Baixa'],
  status: ['Aberto', 'Em correção', 'Corrigido', 'Aprovado', 'Não será feito'],
  midias: [], comentarios: [], vereditos: {}, eventos: []
};
const VEREDITOS = [['like', 'Gostei'], ['work', 'Precisa de ajustes'], ['dislike', 'Não gostei']];
const FECHADOS = new Set(['Corrigido', 'Aprovado', 'Não será feito']);
const TIPOS = [['corte', 'Corte / versão'], ['take', 'Take'], ['referencia', 'Referência']];

// Contrato dos arquivos JSON e das cópias persistidas. Campos extras de
// versões anteriores são preservados, mas não podem alterar protótipos.
const objeto = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const texto = v => typeof v === 'string';
const numero = v => Number.isFinite(v) && Math.abs(v) <= 1e12;
const fpsValido = v => numero(v) && v > 0 && v <= 240;
const idSeguro = v => texto(v) && v.length > 0 && !/[\u0000-\u001f\u007f]/.test(v) &&
  !Object.prototype.hasOwnProperty.call(Object.prototype, v);
const idProjeto = v => texto(v) && /^[A-Za-z0-9_-]{1,80}$/.test(v);
const rotaProjeto = id => '#/p/' + encodeURIComponent(id);
function exigir(ok, campo, esperado) {
  if (!ok) throw new Error(`Campo ${campo}: ${esperado}.`);
}
function campos(registro, nomes, tipo, local, esperado, opcional = false) {
  exigir(objeto(registro), local, 'esperado um objeto');
  for (const nome of nomes)
    exigir((opcional && registro[nome] === undefined) || tipo(registro[nome]), local + '.' + nome, esperado);
}
function lista(v, campo, validar) {
  exigir(Array.isArray(v), campo, 'esperada uma lista');
  v.forEach((item, i) => validar(item, `${campo}[${i}]`));
}
function validarArvore(v, profundidade = 0) {
  exigir(profundidade < 100, 'JSON', 'estrutura muito profunda');
  if (Array.isArray(v)) v.forEach(item => validarArvore(item, profundidade + 1));
  else if (objeto(v)) {
    for (const [k, item] of Object.entries(v)) {
      exigir(k !== '__proto__', 'JSON', 'chave reservada');
      validarArvore(item, profundidade + 1);
    }
  } else exigir(v === null || texto(v) || typeof v === 'boolean' || Number.isFinite(v), 'JSON', 'valor inválido');
}
const reservado = /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i;
function arquivoRelativo(v, servidor) {
  if (!texto(v) || !v || /[\u0000-\u001f\u007f\\:]/.test(v)) return false;
  return v.split('/').every(p => p && p !== '.' && p !== '..' && !reservado.test(p) &&
    (!servidor || (!/[ .]$/.test(p) && /^[\p{L}\p{N}_ .()-]+$/u.test(p)))) &&
    (!servidor || /\.(?:mp4|webm|mov|m4v|ogv|ogg|avi|mkv)$/i.test(v));
}
function urlRemota(v) {
  if (!texto(v) || !/^https?:\/\//i.test(v) || /[\u0000-\u0020\u007f\\]/.test(v)) return null;
  try {
    const url = new URL(v);
    return !url.username && !url.password ? url.href : null;
  } catch { return null; }
}
const arquivoValido = (v, servidor) => arquivoRelativo(v, servidor) || (!servidor && !!urlRemota(v));
function validarComentario(c, local, servidor, importar = false) {
  campos(c, ['texto'], texto, local, 'esperado texto');
  campos(c, ['midia'], idSeguro, local, 'identificador inválido');
  campos(c, ['t', 'quadro'], numero, local, 'esperado número finito');
  if (importar && (c.id === undefined || c.id === null || c.id === '')) c.id = novoId('c');
  campos(c, ['id'], idSeguro, local, 'identificador inválido');
  if (importar && c.status === undefined) c.status = MODELO.status[0];
  campos(c, ['status'], texto, local, 'esperado texto');
  campos(c, ['tc', 'categoria', 'prioridade', 'autor', 'criado', 'atualizado', 'corrigido_em'],
    texto, local, 'esperado texto', true);
  campos(c, ['arquivado'], v => typeof v === 'boolean', local, 'esperado booleano', true);
  if (c.take !== undefined && c.take !== null) {
    campos(c.take, ['quadro'], numero, local + '.take', 'esperado número finito');
    campos(c.take, ['midia'], v => v === null || v === '' || idSeguro(v), local + '.take', 'identificador inválido', true);
    campos(c.take, ['rotulo'], texto, local + '.take', 'esperado texto', true);
    campos(c.take, ['t'], numero, local + '.take', 'esperado número finito', true);
    campos(c.take, ['auto'], v => typeof v === 'boolean', local + '.take', 'esperado booleano', true);
    campos(c.take, ['arquivo'], v => v === '' || arquivoValido(v, servidor), local + '.take', 'arquivo ou URL inválida', true);
  }
  if (c.historico !== undefined) lista(c.historico, local + '.historico', (h, ponto) => {
    campos(h, ['quando', 'autor', 'acao'], texto, ponto, 'esperado texto', true);
    if (h.mudancas !== undefined) {
      exigir(objeto(h.mudancas), ponto + '.mudancas', 'esperado um objeto');
      for (const par of Object.values(h.mudancas))
        exigir(Array.isArray(par) && par.length === 2, ponto + '.mudancas', 'esperado par de valores');
    }
  });
}
function validarMidia(m, local, servidor) {
  campos(m, ['id'], idSeguro, local, 'identificador inválido');
  campos(m, ['tipo', 'titulo'], texto, local, 'esperado texto');
  campos(m, ['grupo', 'data', 'nota'], texto, local, 'esperado texto', true);
  campos(m, ['versao'], v => texto(v) || numero(v), local, 'esperado texto ou número', true);
  campos(m, ['arquivo'], v => (!servidor && v === '') || arquivoValido(v, servidor), local, 'arquivo ou URL inválida');
  campos(m, ['fps'], fpsValido, local, 'FPS deve ser maior que 0 e até 240');
  campos(m, ['duracao'], v => numero(v) && v >= 0, local, 'esperada duração não negativa', true);
  for (const k of ['blocos', 'segmentos']) if (m[k] !== undefined) lista(m[k], local + '.' + k, (b, ponto) => {
    campos(b, ['inicio', 'fim'], numero, ponto, 'esperado número finito');
    campos(b, ['nome', 'rotulo'], texto, ponto, 'esperado texto', true);
    campos(b, ['take'], v => v === '' || v === null || idSeguro(v), ponto, 'identificador inválido', true);
    campos(b, ['take_arquivo'], v => v === '' || arquivoValido(v, servidor), ponto, 'arquivo ou URL inválida', true);
    campos(b, ['take_quadro', 'take_quadro_final'], numero, ponto, 'esperado número finito', true);
  });
}
function validarVereditos(v, local) {
  exigir(objeto(v), local, 'esperado um objeto');
  for (const [i, [id, item]] of Object.entries(v).entries()) {
    exigir(idSeguro(id), local, 'identificador inválido');
    campos(item, ['valor', 'quando', 'autor'], texto, `${local}[${i}]`, 'esperado texto', true);
  }
}
function validarProjeto(p, servidor, importar = false) {
  validarArvore(p);
  exigir(objeto(p) && p.formato === MODELO.formato && p.versao_formato === 1, 'projeto', 'formato não reconhecido');
  campos(p, ['id'], importar ? texto : idProjeto, 'projeto', 'identificador inválido', importar);
  campos(p, ['nome'], texto, 'projeto', 'esperado texto');
  campos(p, ['fps'], fpsValido, 'projeto', 'FPS deve ser maior que 0 e até 240');
  campos(p, ['revisao'], v => Number.isSafeInteger(v) && v >= 1, 'projeto', 'esperada revisão inteira positiva');
  campos(p, ['descricao', 'autor_padrao', 'criado', 'atualizado'], texto, 'projeto', 'esperado texto', true);
  for (const k of ['categorias', 'prioridades', 'status'])
    lista(p[k], k, (item, local) => exigir(texto(item), local, 'esperado texto'));
  lista(p.midias, 'midias', (m, local) => validarMidia(m, local, servidor));
  if (p.removidas !== undefined) lista(p.removidas, 'removidas', (m, local) => validarMidia(m, local, servidor));
  lista(p.comentarios, 'comentarios', (c, local) => validarComentario(c, local, servidor, importar));
  validarVereditos(p.vereditos, 'vereditos');
  if (p.eventos === undefined) p.eventos = [];  // campo opcional em projetos já aceitos pelo servidor
  lista(p.eventos, 'eventos', (e, local) => campos(e, ['quando', 'autor', 'acao', 'detalhe'], texto, local, 'esperado texto', true));
  return p;
}

// ---------------------------------------------------------------- armazenamento
const Servidor = {
  nome: 'Servidor local',
  async req(metodo, url, corpo) {
    const r = await fetch(url, {method: metodo, headers: corpo ? {'Content-Type': 'application/json'} : {}, body: corpo ? JSON.stringify(corpo) : undefined});
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(j.erro || r.statusText); e.status = r.status; e.dados = j; throw e; }
    return j;
  },
  listar() { return this.req('GET', 'api/projetos'); },
  async abrir(id) { return validarProjeto(await this.req('GET', 'api/projetos/' + encodeURIComponent(id)), true); },
  criar(nome, fps, descricao) { return this.req('POST', 'api/projetos', {nome, fps, descricao}); },
  importar(proj) { return this.req('POST', 'api/projetos', {importar: validarProjeto(proj, true, true)}); },
  async salvar(p, motivo) { validarProjeto(p, true); const r = await this.req('PUT', 'api/projetos/' + encodeURIComponent(p.id), {...p, _motivo: motivo}); p.revisao = r.revisao; p.atualizado = r.atualizado; },
  enviar(pid, arquivo, progresso) {
    return new Promise((ok, ruim) => {
      const x = new XMLHttpRequest();
      x.open('POST', 'api/projetos/' + encodeURIComponent(pid) + '/midia?nome=' + encodeURIComponent(arquivo.name));
      x.upload.onprogress = e => e.lengthComputable && progresso && progresso(e.loaded / e.total);
      x.onload = () => x.status < 300 ? ok(JSON.parse(x.responseText).arquivo) : ruim(new Error('falha no envio (' + x.status + ')'));
      x.onerror = () => ruim(new Error('falha no envio'));
      x.send(arquivo);
    });
  },
  url(pid, arq) { return idProjeto(pid) && arquivoRelativo(arq, true) ? 'projetos/' + encodeURIComponent(pid) + '/midia/' + arq.split('/').map(encodeURIComponent).join('/') : null; },
  historico(pid) { return this.req('GET', 'api/projetos/' + encodeURIComponent(pid) + '/historico'); },
  copia(pid, nome) { return this.req('GET', 'api/projetos/' + encodeURIComponent(pid) + '/historico/' + encodeURIComponent(nome)); },
  async restaurar(pid, nome) {
    validarProjeto(await this.copia(pid, nome), true);
    return validarProjeto(await this.req('POST', 'api/projetos/' + encodeURIComponent(pid) + '/restaurar/' + encodeURIComponent(nome)), true);
  }
};

const blobs = new Map();   // URLs criadas nesta sessão a partir de arquivos escolhidos
function vincularArquivo(arquivo) {
  const anterior = blobs.get(arquivo.name);
  if (anterior) URL.revokeObjectURL(anterior);
  blobs.set(arquivo.name, URL.createObjectURL(arquivo));
}
const Local = {
  nome: 'Modo navegador (sem servidor)',
  chave: id => 'painelRevisao:p:' + id,
  async listar() {
    const ids = JSON.parse(localStorage.getItem('painelRevisao:ids') || '[]');
    return ids.filter(idProjeto).map(id => { try { const d = validarProjeto(JSON.parse(localStorage.getItem(this.chave(id))), false); return {id, nome: d.nome, descricao: d.descricao, atualizado: d.atualizado, midias: d.midias.length, comentarios: d.comentarios.length}; } catch { return null; } }).filter(Boolean);
  },
  async abrir(id) { const d = idProjeto(id) && localStorage.getItem(this.chave(id)); if (!d) throw new Error('projeto não encontrado'); return validarProjeto(JSON.parse(d), false); },
  gravar(p, motivo) {
    validarProjeto(p, false);
    const ids = new Set(JSON.parse(localStorage.getItem('painelRevisao:ids') || '[]'));
    const atual = localStorage.getItem(this.chave(p.id));
    if (atual) {   // histórico: guarda as últimas 30 versões
      const h = JSON.parse(localStorage.getItem('painelRevisao:h:' + p.id) || '[]');
      h.unshift({arquivo: new Date().toISOString() + '_' + slug(motivo), dados: atual});
      try { localStorage.setItem('painelRevisao:h:' + p.id, JSON.stringify(h.slice(0, 30))); } catch { localStorage.setItem('painelRevisao:h:' + p.id, JSON.stringify(h.slice(0, 5))); }
    }
    localStorage.setItem(this.chave(p.id), JSON.stringify(p));
    ids.add(p.id); localStorage.setItem('painelRevisao:ids', JSON.stringify([...ids]));
  },
  async criar(nome, fps, descricao) {
    const ids = JSON.parse(localStorage.getItem('painelRevisao:ids') || '[]');
    let id = slug(nome), n = 2; const base = id; while (ids.includes(id)) id = base + '_' + n++;
    const p = {...clone(MODELO), id, nome, descricao: descricao || '', fps: +fps || 24, criado: agoraISO(), atualizado: agoraISO(), eventos: [{quando: agoraISO(), autor: '', acao: 'projeto criado', detalhe: nome}]};
    this.gravar(p, 'criado'); return p;
  },
  async importar(proj) {
    validarProjeto(proj, false, true);
    const ids = JSON.parse(localStorage.getItem('painelRevisao:ids') || '[]');
    let id = slug(proj.id || proj.nome), n = 2; const base = id; while (ids.includes(id)) id = base + '_' + n++;
    proj.id = id; this.gravar(proj, 'importado'); return proj;
  },
  async salvar(p, motivo) { const novo = {...p, revisao: p.revisao + 1, atualizado: agoraISO()}; this.gravar(novo, motivo); Object.assign(p, {revisao: novo.revisao, atualizado: novo.atualizado}); },
  async enviar(pid, arquivo) { exigir(arquivoRelativo(arquivo.name, false), 'mídia', 'nome inválido'); vincularArquivo(arquivo); return arquivo.name; },
  url(pid, arq) { return urlRemota(arq) || (arquivoRelativo(arq, false) ? blobs.get(arq) || blobs.get(arq.split('/').pop()) || null : null); },
  async historico(pid) { return JSON.parse(localStorage.getItem('painelRevisao:h:' + pid) || '[]').map(x => ({arquivo: x.arquivo, bytes: x.dados.length})); },
  async copia(pid, nome) { const h = JSON.parse(localStorage.getItem('painelRevisao:h:' + pid) || '[]'); return JSON.parse(h.find(x => x.arquivo === nome).dados); },
  async restaurar(pid, nome) { const v = validarProjeto(await this.copia(pid, nome), false); const a = await this.abrir(pid); v.id = pid; v.revisao = a.revisao; v.eventos.push({quando: agoraISO(), autor: '', acao: 'cópia restaurada', detalhe: nome}); await this.salvar(v, 'restaurado'); return v; }
};

let Store = Local;
let P = null;               // projeto aberto
let rota = {aba: 'revisao'};
const filtro = {tipo: 'corte', status: 'abertos', categoria: '', prioridade: '', busca: '', grupo: ''};
const ganchos = new Set();  // funções que repintam listas sem recriar players

const eu = () => localStorage.getItem('painelRevisao:autor') || (P && P.autor_padrao) || '';
const midia = id => P.midias.find(m => m.id === id);
const fpsDe = m => +(m && m.fps) || +P.fps || 24;
const durDe = m => +(m && m.duracao) || 0;
const nomeMidia = id => { const m = midia(id); return m ? m.titulo : id; };
function evento(acao, detalhe) { P.eventos = P.eventos || []; P.eventos.push({quando: agoraISO(), autor: eu(), acao, detalhe: detalhe || ''}); }

let fila = Promise.resolve();
function salvar(motivo) {
  const projeto = P;
  const tarefa = fila.then(async () => {
    try { await Store.salvar(projeto, motivo); }
    catch (e) {
      if (e.status === 409 && e.dados && e.dados.atual) {   // outra pessoa salvou antes: mescla e tenta de novo
        const remoto = validarProjeto(e.dados.atual, true); mesclarProjeto(remoto, projeto);
        await Store.salvar(remoto, motivo + '_mesclado');
        if (P === projeto) P = remoto;
        aviso('Havia alterações de outra janela. As duas foram mescladas.');
      } else { aviso('Não salvou: ' + e.message, 6000); throw e; }
    }
    repintar();
  });
  fila = tarefa.catch(() => {});
  return tarefa;
}
function repintar() { ganchos.forEach(f => { try { f(); } catch (e) { console.error(e); } }); }

// ---------------------------------------------------------------- comentários: lógica
function segmentoEm(m, t) { return (m.segmentos || []).find(s => t >= s.inicio - 1e-4 && t < s.fim - 1e-4) || null; }
function takeEm(m, t, projeto = P) {
  const s = segmentoEm(m, t); if (!s) return null;
  const tk = s.take ? projeto.midias.find(x => x.id === s.take) : null; const f = tk ? fpsDe(tk) : fpsDe(m);
  const tt = (s.take_quadro || 0) / f + (t - s.inicio);
  return {midia: s.take || null, arquivo: s.take_arquivo || (tk && tk.arquivo) || '', rotulo: s.rotulo || '', quadro: quadroDe(tt, f), t: Math.round(tt * 1000) / 1000, auto: true};
}
function descTake(tk) { if (!tk) return ''; const nome = tk.midia ? nomeMidia(tk.midia) : (tk.arquivo || '').split('/').pop(); return `${nome} · quadro ${tk.quadro}`; }
function mudar(c, campos, acao) {
  const mud = {};
  for (const [k, v] of Object.entries(campos)) { const de = c[k]; if (JSON.stringify(de) !== JSON.stringify(v)) { mud[k] = [de ?? null, v ?? null]; c[k] = v; } }
  if (!Object.keys(mud).length) return false;
  c.atualizado = agoraISO();
  (c.historico = c.historico || []).push({quando: c.atualizado, autor: eu(), acao: acao || 'editado', mudancas: mud});
  return true;
}
function novoComentario(m, t, dados) {
  const f = fpsDe(m);
  const c = {id: novoId('c'), midia: m.id, t: Math.round(t * 1000) / 1000, quadro: quadroDe(t, f), tc: fmt(t), texto: dados.texto,
    categoria: dados.categoria || '', prioridade: dados.prioridade || '', status: dados.status || P.status[0] || 'Aberto',
    autor: eu(), criado: agoraISO(), atualizado: agoraISO(), take: dados.take === undefined ? takeEm(m, t) : dados.take, corrigido_em: '', historico: []};
  c.historico.push({quando: c.criado, autor: c.autor, acao: 'criado', mudancas: {}});
  P.comentarios.push(c);
  evento('comentário criado', `${m.titulo} ${c.tc} (quadro ${c.quadro})`);
  return c;
}
function passaFiltro(c) {
  if (filtro.status === 'abertos' && FECHADOS.has(c.status)) return false;
  if (filtro.status && filtro.status !== 'abertos' && c.status !== filtro.status) return false;
  if (filtro.categoria && c.categoria !== filtro.categoria) return false;
  if (filtro.prioridade && c.prioridade !== filtro.prioridade) return false;
  if (filtro.busca && !(c.texto + ' ' + c.tc + ' ' + (c.autor || '')).toLowerCase().includes(filtro.busca.toLowerCase())) return false;
  return true;
}
const ordemC = (a, b) => (a.midia === b.midia ? a.t - b.t : ordemMidia(a.midia) - ordemMidia(b.midia));
function ordemMidia(id) { const i = P.midias.findIndex(m => m.id === id); return i < 0 ? 1e9 : i; }

function mesclarComentarios(destino, lista, mapaMidia = x => x) {
  const r = {novos: 0, atualizados: 0, iguais: 0};
  for (const bruto of lista) {
    const c = {...bruto}; c.midia = mapaMidia(c.midia); if (!c.id) c.id = novoId('c');
    c.historico = c.historico || [];
    const ex = destino.comentarios.find(x => x.id === c.id);
    if (!ex) { destino.comentarios.push(c); r.novos++; continue; }
    const novo = (c.atualizado || c.criado || '') > (ex.atualizado || ex.criado || '');
    const anterior = ex.historico || [];
    const chaves = new Set(anterior.map(h => h.quando + h.acao));
    const hist = anterior.concat(c.historico.filter(h => !chaves.has(h.quando + h.acao))).sort((a, b) => (a.quando > b.quando ? 1 : -1));
    if (novo) { Object.assign(ex, c, {historico: hist}); r.atualizados++; } else { ex.historico = hist; r.iguais++; }
  }
  return r;
}
function mesclarProjeto(destino, origem) {   // usado quando duas janelas salvam ao mesmo tempo
  mesclarComentarios(destino, origem.comentarios || []);
  for (const m of origem.midias || []) if (!destino.midias.find(x => x.id === m.id)) destino.midias.push(m);
  destino.vereditos = {...(origem.vereditos || {}), ...(destino.vereditos || {})};
  const ev = new Set((destino.eventos || []).map(e => e.quando + e.acao)); destino.eventos = (destino.eventos || []).concat((origem.eventos || []).filter(e => !ev.has(e.quando + e.acao)));
}

// ---------------------------------------------------------------- exportar / importar
function pacoteComentarios(lista) {
  const ids = new Set(lista.map(c => c.midia));
  return {formato: 'painel-revisao/comentarios', versao_formato: 1, exportado: agoraISO(), projeto: {id: P.id, nome: P.nome, fps: P.fps},
    midias: P.midias.filter(m => ids.has(m.id)).map(m => ({id: m.id, titulo: m.titulo, tipo: m.tipo, grupo: m.grupo, versao: m.versao, arquivo: m.arquivo, fps: fpsDe(m)})),
    vereditos: Object.fromEntries(Object.entries(P.vereditos || {}).filter(([k]) => ids.has(k))),
    comentarios: lista.slice().sort(ordemC)};
}
function paraMarkdown(lista) {
  const L = [`# ${P.nome}: comentários de revisão`, '', `Exportado em ${dataBR(agoraISO())} · ${lista.length} comentário(s).`, '',
    '<!-- Arquivo gerado pelo Painel de Revisão. Pode ser reimportado: o painel lê as linhas "painel-revisao:comentario". Para notas novas à mão, use uma lista no formato "- 0:19.1 texto". -->', ''];
  const porMidia = Object.create(null); lista.slice().sort(ordemC).forEach(c => (porMidia[c.midia] = porMidia[c.midia] || []).push(c));
  for (const [mid, cs] of Object.entries(porMidia)) {
    const m = midia(mid);
    L.push(`## ${m ? m.titulo : mid}`, '', `<!-- painel-revisao:midia ${JSON.stringify({id: mid, arquivo: m && m.arquivo})} -->`);
    const v = P.vereditos && P.vereditos[mid]; if (v) L.push(`Veredito: **${(VEREDITOS.find(x => x[0] === v.valor) || [, v.valor])[1]}** (${dataBR(v.quando)})`);
    L.push('');
    for (const c of cs) {
      L.push(`### ${c.tc} · quadro ${c.quadro}`);
      const {texto, ...meta} = c;
      L.push(`<!-- painel-revisao:comentario ${JSON.stringify(meta)} -->`);
      L.push(`- **Categoria:** ${c.categoria || '—'} · **Prioridade:** ${c.prioridade || '—'} · **Status:** ${c.status || '—'}`);
      if (c.take) L.push(`- **Take:** ${descTake(c.take)}`);
      if (c.corrigido_em) L.push(`- **Corrigido em:** ${nomeMidia(c.corrigido_em)}`);
      L.push(`- **Autor:** ${c.autor || '—'} · ${dataBR(c.criado)}`);
      L.push('', texto.split('\n').map(l => (/^(#|<!--)/.test(l) ? '\\' + l : l)).join('\n'), '');
      const h = (c.historico || []).filter(x => x.acao !== 'criado');
      if (h.length) { L.push('<details><summary>Histórico</summary>', ''); h.forEach(x => L.push(`- ${dataBR(x.quando)} · ${x.autor || '—'} · ${x.acao}: ${descMud(x.mudancas)}`)); L.push('', '</details>', ''); }
    }
  }
  return L.join('\n');
}
function descMud(m) { return Object.entries(m || {}).map(([k, [a, b]]) => `${k}: ${k === 'texto' ? '(texto alterado)' : `${a ?? '—'} → ${b ?? '—'}`}`).join('; '); }

function deMarkdown(txt, midiaPadrao) {
  const linhas = txt.replace(/\r/g, '').split('\n'); const out = []; let cur = null, midAtual = midiaPadrao, corpo = [];
  const fecha = () => { if (cur) { cur.texto = corpo.join('\n').replace(/^<details><summary>Histórico<\/summary>[\s\S]*$/m, '').trim().replace(/^\\(?=#|<!--)/gm, ''); out.push(cur); } cur = null; corpo = []; };
  for (const l of linhas) {
    let mm;
    if (/^<!-- painel-revisao:(?:midia|comentario) /.test(l)) {
      fecha();
      mm = l.match(/^<!-- painel-revisao:(midia|comentario) (\{.*\}) -->$/);
      exigir(mm, 'Markdown', 'metadados inválidos');
      const meta = JSON.parse(mm[2]);
      validarArvore(meta);
      if (mm[1] === 'midia') {
        campos(meta, ['id'], idSeguro, 'Markdown.midia', 'identificador inválido');
        midAtual = meta.id;
      } else cur = meta;
      continue;
    }
    if (/^#{1,3} /.test(l)) { fecha(); continue; }
    if (cur) { if (/^- \*\*(Categoria|Take|Autor|Corrigido em):\*\*/.test(l)) continue; corpo.push(l); continue; }
    if ((mm = l.match(/^\s*[-*•]\s*(\d{1,2}:\d{2}(?:[.,]\d+)?)\s*[-–:]?\s*(.+)$/))) {   // lista simples "- 0:19.1 texto"
      const [m, s] = mm[1].replace(',', '.').split(':'); const t = +m * 60 + +s; const md = midia(midAtual);
      exigir(md, 'Markdown', 'selecione uma mídia de destino');
      out.push({id: '', midia: midAtual, t, quadro: quadroDe(t, fpsDe(md)), tc: fmt(t), texto: mm[2].trim(), categoria: '', prioridade: '', status: P.status[0] || 'Aberto', autor: eu(), criado: agoraISO(), atualizado: agoraISO(), take: takeEm(md, t), corrigido_em: '', historico: [{quando: agoraISO(), autor: eu(), acao: 'importado de lista Markdown', mudancas: {}}]});
    }
  }
  fecha(); return out;
}
function deJSON(txt, midiaPadrao) {
  let dados; try { dados = JSON.parse(txt); } catch { dados = txt.split('\n').filter(l => l.trim()).map(l => JSON.parse(l)); }
  validarArvore(dados);
  if (objeto(dados) && ['painel-revisao', 'painel-revisao/comentarios'].includes(dados.formato)) {
    exigir(dados.versao_formato === 1, 'versao_formato', 'versão não reconhecida');
    return dados;
  }
  const arr = Array.isArray(dados) ? dados : [dados];  // exportação legada JSON/JSONL
  exigir(arr.length > 0, 'comentários', 'lista vazia ou formato não reconhecido');
  const legadoNumero = v => numero(v) || (texto(v) && v.trim() !== '' && numero(Number(v)));
  return {comentarios: arr.map((x, i) => {
    const campo = `comentários[${i}]`;
    exigir(objeto(x), campo, 'esperado um objeto');
    const d = x.data ?? x;
    campos(d, ['text'], texto, campo, 'esperado texto');
    campos(d, ['t', 'frame'], legadoNumero, campo, 'esperado número finito');
    const iso = x.updatedAt ?? agoraISO();
    return {id: x.id ?? '', midia: d.cut ?? midiaPadrao, t: Number(d.t), quadro: Number(d.frame),
      tc: d.tc ?? fmt(d.t), texto: d.text, categoria: '', prioridade: '', status: 'Aberto',
      autor: d.autor ?? '', criado: iso, atualizado: iso, take: null, corrigido_em: '',
      historico: [{quando: iso, autor: d.autor ?? '', acao: 'criado', mudancas: {}}],
      origem: {formato: 'painel-claude', criado_local: d.created ?? ''}};
  })};
}
function prepararImportacao(txt, nomeArq, midiaPadrao) {
  const ehMD = /\.(md|markdown|txt)$/i.test(nomeArq) && !/^\s*[[{]/.test(txt);
  const r = ehMD ? {comentarios: deMarkdown(txt, midiaPadrao)} : deJSON(txt, midiaPadrao);
  const servidor = Store === Servidor;
  lista(r.comentarios, 'comentários', (c, local) => validarComentario(c, local, servidor, true));
  if (r.midias !== undefined) lista(r.midias, 'mídias de referência', (m, local) => {
    campos(m, ['id'], idSeguro, local, 'identificador inválido');
    campos(m, ['arquivo'], v => v === '' || arquivoValido(v, servidor), local, 'arquivo ou URL inválida', true);
  });
  if (r.vereditos !== undefined) validarVereditos(r.vereditos, 'vereditos');
  const mapa = id => {
    if (midia(id)) return id;
    const ref = (r.midias || []).find(m => m.id === id);
    const porArq = ref && P.midias.find(m => m.arquivo && ref.arquivo && m.arquivo.split('/').pop() === ref.arquivo.split('/').pop());
    if (porArq) return porArq.id;
    const porNome = P.midias.find(m => m.arquivo && m.arquivo.split('/').pop().startsWith(String(id)));
    return porNome ? porNome.id : (midiaPadrao || id);
  };
  r.comentarios.forEach(c => { const m = midia(mapa(c.midia)); if (m && !c.take) c.take = takeEm(m, c.t); });
  const projeto = clone(P);
  const res = mesclarComentarios(projeto, r.comentarios, mapa);
  if (r.vereditos) for (const [k, v] of Object.entries(r.vereditos)) {
    const id = mapa(k);
    if (!Object.hasOwn(projeto.vereditos, id) || (v.quando || '') > (projeto.vereditos[id].quando || ''))
      projeto.vereditos[id] = v;
  }
  projeto.eventos.push({quando: agoraISO(), autor: eu(), acao: 'comentários importados',
    detalhe: `${nomeArq}: ${res.novos} novos, ${res.atualizados} atualizados, ${res.iguais} sem mudança`});
  return {projeto: validarProjeto(projeto, servidor), res};
}
function importarTexto(txt, nomeArq, midiaPadrao, origem) {
  const tarefa = fila.catch(() => {}).then(async () => {
    exigir(P === origem, 'importação', 'o projeto aberto mudou');
    const {projeto, res} = prepararImportacao(txt, nomeArq, midiaPadrao);
    await Store.salvar(projeto, 'importar');
    if (P === origem) {
      // Mantém os objetos de mídia usados pelos players já montados.
      Object.assign(P, {comentarios: projeto.comentarios, vereditos: projeto.vereditos,
        eventos: projeto.eventos, revisao: projeto.revisao, atualizado: projeto.atualizado});
      repintar();
    }
    return res;
  });
  fila = tarefa.catch(() => {});
  return tarefa;
}

// ---------------------------------------------------------------- player reutilizável
function criarPlayer(m, opts = {}) {
  const el = opts.raiz || document.createElement('div'); const fps = fpsDe(m); const url = m.arquivo ? Store.url(P.id, m.arquivo) : null;
  const v = url ? document.createElement('video') : null;
  if (v) {
    v.preload = 'metadata'; v.playsInline = true; v.src = url; el.append(v);
  } else {
    const msg = document.createElement('div');
    msg.className = 'semvideo';
    msg.textContent = (Store === Local ? 'Vincule o vídeo em Mídias: ' : 'Vídeo não disponível: ') + (m.arquivo || '');
    el.append(msg);
  }
  el.insertAdjacentHTML('beforeend', `
    <div class="bar">
      <button data-a="play" title="Espaço">▶︎ / ❚❚</button>
      <button data-a="prev" title="Seta para a esquerda">−1 quadro</button>
      <button data-a="next" title="Seta para a direita">+1 quadro</button>
      <span class="tc">0:00.0</span><span class="qd">quadro <b class="qn">0</b> · <span class="smpte">00:00:00:00</span></span>
      <select data-a="vel" title="Velocidade" aria-label="Velocidade"><option value="0.25">0,25×</option><option value="0.5">0,5×</option><option value="1" selected>1×</option><option value="2">2×</option></select>
      ${opts.semComentar ? '' : '<button class="gold" data-a="cmt" title="Tecla C">Comentar em <span class="tc2">0:00.0</span></button>'}
    </div>
    <div class="tl" title="Clique para ir ao ponto"><div class="blocks"></div><i></i><span class="marks"></span></div>
    <div class="segs"></div>`);
  const api = {el, m, v, fps, ouvintes: []};
  const dur = () => (v && v.duration) || durDe(m) || 1;
  api.t = () => (v ? v.currentTime : 0);
  api.quadro = () => quadroDe(api.t(), fps);
  api.irQuadro = f => { if (!v) return; v.pause(); v.currentTime = Math.max(0, Math.min(dur() - 0.5 / fps, (Math.max(0, f) + 0.5) / fps)); };
  api.irT = t => { if (!v) return; v.currentTime = Math.max(0, Math.min(dur(), t)); };
  const upd = () => { const t = api.t(); $('.tc', el).textContent = fmt(t); const tc2 = $('.tc2', el); if (tc2) tc2.textContent = fmt(t); $('.qn', el).textContent = api.quadro(); $('.smpte', el).textContent = fmtSMPTE(t, fps); $('.tl i', el).style.left = (t / dur() * 100) + '%'; api.ouvintes.forEach(f => f(t)); };
  api.pintarLinha = () => {
    const D = dur();
    $('.blocks', el).innerHTML = (m.blocos || []).map(b => `<div style="width:${(b.fim - b.inicio) / D * 100}%;margin-left:0" title="${esc(b.nome)} (${fmt(b.inicio)}–${fmt(b.fim)})">${esc(b.nome)}</div>`).join('');
    const segs = m.segmentos || []; $('.segs', el).style.display = segs.length ? '' : 'none';
    $('.segs', el).innerHTML = segs.map(s => `<span style="left:${s.inicio / D * 100}%;width:${(s.fim - s.inicio) / D * 100}%" title="${esc((s.take ? nomeMidia(s.take) : s.take_arquivo) + ' · ' + (s.rotulo || '') + ' · a partir do quadro ' + s.take_quadro)}"></span>`).join('');
    const cs = P.comentarios.filter(c => c.midia === m.id && passaFiltro(c));
    const fragment = document.createDocumentFragment();
    for (const c of cs) {
      const mark = document.createElement('b');
      mark.className = 'st-' + c.status;
      mark.style.left = (c.t / D * 100) + '%';
      mark.title = (c.tc || '') + ' · ' + c.texto.slice(0, 80);
      mark.dataset.t = String(c.t);
      fragment.append(mark);
    }
    $('.marks', el).replaceChildren(fragment);
  };
  if (v) {
    v.addEventListener('timeupdate', upd); v.addEventListener('seeked', upd);
    v.addEventListener('loadedmetadata', () => { if (numero(v.duration) && v.duration > 0 && Math.abs(v.duration - durDe(m)) > 0.05) { m.duracao = Math.round(v.duration * 1000) / 1000; } api.pintarLinha(); upd(); if (opts.inicio != null) api.irT(opts.inicio); if (opts.quadro != null) api.irQuadro(opts.quadro); });
    if (v.requestVideoFrameCallback) { const cb = () => { upd(); v.requestVideoFrameCallback(cb); }; v.requestVideoFrameCallback(cb); }
  }
  $('.tl', el).addEventListener('click', e => { const b = e.target.closest('b[data-t]'); if (b) return api.irQuadro(quadroDe(+b.dataset.t, fps)); const r = e.currentTarget.getBoundingClientRect(); api.irT((e.clientX - r.left) / r.width * dur()); });
  el.addEventListener('click', e => {
    const a = e.target.closest('[data-a]')?.dataset.a; if (!a || !v) return; ativo = api;
    if (a === 'play') v.paused ? v.play().catch(() => {}) : v.pause();
    if (a === 'prev') api.irQuadro(api.quadro() - 1);
    if (a === 'next') api.irQuadro(api.quadro() + 1);
    if (a === 'cmt') { v.pause(); opts.comentar && opts.comentar(api.t()); }
  });
  $('[data-a="vel"]', el).addEventListener('change', e => { if (v) v.playbackRate = +e.target.value; });
  el.addEventListener('pointerdown', () => { ativo = api; });
  api.comentar = () => { if (v) v.pause(); opts.comentar && opts.comentar(api.t()); };
  api.pintarLinha();
  return api;
}
let ativo = null;
document.addEventListener('keydown', e => {
  if (!ativo || !ativo.v || !document.body.contains(ativo.el) || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  const v = ativo.v;
  if (e.key === ' ') { e.preventDefault(); v.paused ? v.play().catch(() => {}) : v.pause(); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); e.shiftKey ? ativo.irT(v.currentTime - 1) : ativo.irQuadro(ativo.quadro() - 1); }
  else if (e.key === 'ArrowRight') { e.preventDefault(); e.shiftKey ? ativo.irT(v.currentTime + 1) : ativo.irQuadro(ativo.quadro() + 1); }
  else if (e.key.toLowerCase() === 'c' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); ativo.comentar(); }
});

// formulário de comentário (usado no card, na comparação e no modal)
function criarCompose(m, getT) {
  const el = document.createElement('div'); el.className = 'compose';
  const opc = (lista, sel, vazio) => (vazio ? `<option value="">${vazio}</option>` : '') + lista.map(x => `<option ${x === sel ? 'selected' : ''}>${esc(x)}</option>`).join('');
  const takes = P.midias.filter(x => x.tipo === 'take');
  el.innerHTML = `<textarea placeholder="Escreva ou dite a nota para este quadro"></textarea>
    <div class="campos">
      <label>Categoria<select data-k="categoria">${opc(P.categorias, '', '—')}</select></label>
      <label>Prioridade<select data-k="prioridade">${opc(P.prioridades, '', '—')}</select></label>
      <label>Status<select data-k="status">${opc(P.status, P.status[0])}</select></label>
      <label>Take de origem<select data-k="take"><option value="auto">Automático</option><option value="">Nenhum</option>${takes.map(t => `<option value="${esc(t.id)}">${esc(t.titulo)}</option>`).join('')}</select></label>
      <label>Quadro no take<input data-k="tq" type="number" min="0" style="width:9ch"></label>
    </div>
    <div class="mute alvo"></div>
    <div class="bar" style="padding:0"><button class="gold" data-c="save">Salvar nota</button><button data-c="cancel">Cancelar</button></div>`;
  let at = 0;
  const auto = () => takeEm(m, at);
  const mostra = () => { const tk = auto(); $('.alvo', el).textContent = `Nota em ${fmt(at)} · quadro ${quadroDe(at, fpsDe(m))}` + (tk ? ` · take automático: ${descTake(tk)}` : ''); if ($('[data-k="take"]', el).value === 'auto') $('[data-k="tq"]', el).value = tk ? tk.quadro : ''; };
  $('[data-k="take"]', el).addEventListener('change', mostra);
  const api = {el, abrir(t) { at = t; el.classList.add('open'); mostra(); $('textarea', el).focus(); }, fechar() { el.classList.remove('open'); $('textarea', el).value = ''; }};
  el.addEventListener('click', async e => {
    const a = e.target.closest('[data-c]')?.dataset.c; if (!a) return;
    if (a === 'cancel') return api.fechar();
    const texto = $('textarea', el).value.trim(); if (!texto) return $('textarea', el).focus();
    const sel = $('[data-k="take"]', el).value; let take;
    if (sel === 'auto') { take = auto(); const q = $('[data-k="tq"]', el).value; if (take && q !== '' && +q !== take.quadro) { take.quadro = +q; take.auto = false; } }
    else if (!sel) take = null;
    else { const tk = midia(sel); const q = +$('[data-k="tq"]', el).value || 0; take = {midia: sel, arquivo: tk.arquivo, quadro: q, t: Math.round(q / fpsDe(tk) * 1000) / 1000, auto: false}; }
    novoComentario(m, at, {texto, take, categoria: $('[data-k="categoria"]', el).value, prioridade: $('[data-k="prioridade"]', el).value, status: $('[data-k="status"]', el).value});
    api.fechar(); await salvar('comentario'); aviso('Nota salva em ' + fmt(at) + '.');
  });
  return api;
}

// item da lista de comentários (com edição, status e histórico)
function htmlComentario(c, comMidia) {
  const opc = (lista, sel) => `<option value="">—</option>` + lista.map(x => `<option ${x === sel ? 'selected' : ''}>${esc(x)}</option>`).join('');
  const hist = (c.historico || []).map(h => `${dataBR(h.quando)} · ${h.autor || '—'} · ${h.acao}${Object.keys(h.mudancas || {}).length ? ': ' + descMud(h.mudancas) : ''}`).join('\n');
  const versoes = P.midias.filter(x => x.tipo !== 'take');
  return `<li data-c="${esc(c.id)}" class="${FECHADOS.has(c.status) ? 'fechado' : ''}">
    <a class="tcl" data-ir="${esc(c.midia)}" data-t="${esc(c.t)}">${esc(c.tc)}</a>
    <div class="corpo">
      <div class="meta">${comMidia ? `<span class="tag">${esc(nomeMidia(c.midia))}</span>` : ''}<span>quadro ${esc(c.quadro)}</span>
        ${c.categoria ? `<span class="tag">${esc(c.categoria)}</span>` : ''}${c.prioridade ? `<span class="tag p-${esc(c.prioridade)}">${esc(c.prioridade)}</span>` : ''}<span class="tag s-${esc(c.status)}">${esc(c.status || '—')}</span>
        ${c.take ? `<a class="take" data-take="${esc(c.take.midia || '')}" data-q="${esc(c.take.quadro)}">take ${esc(descTake(c.take))}</a>` : ''}
        ${c.corrigido_em ? `<span>corrigido em ${esc(nomeMidia(c.corrigido_em))}</span>` : ''}
        <span>${esc(c.autor || '')} ${esc(dataBR(c.criado))}</span></div>
      <div class="tx">${esc(c.texto)}</div>
      <div class="meta">
        <select data-e="status" aria-label="Status">${opc(P.status, c.status)}</select>
        <select data-e="categoria" aria-label="Categoria">${opc(P.categorias, c.categoria)}</select>
        <select data-e="prioridade" aria-label="Prioridade">${opc(P.prioridades, c.prioridade)}</select>
        <select data-e="corrigido_em" aria-label="Corrigido em"><option value="">corrigido em…</option>${versoes.map(x => `<option value="${esc(x.id)}" ${x.id === c.corrigido_em ? 'selected' : ''}>${esc(x.titulo)}</option>`).join('')}</select>
        <button class="peq" data-e="editar">Editar texto</button>
        <button class="peq" data-e="hist">Histórico (${(c.historico || []).length})</button>
        <button class="peq perigo" data-e="apagar">Arquivar</button>
      </div>
      <div class="hist" hidden>${esc(hist)}</div>
    </div></li>`;
}
async function tratarAcaoComentario(e, irPara) {
  const li = e.target.closest('li[data-c]');
  const ir = e.target.closest('[data-ir]'); if (ir && e.type === 'click') { irPara(ir.dataset.ir, +ir.dataset.t); return true; }
  const tk = e.target.closest('[data-take]'); if (tk && e.type === 'click') { if (tk.dataset.take) abrirModalMidia(tk.dataset.take, +tk.dataset.q); else aviso('O take não está importado neste projeto.'); return true; }
  if (!li) return false;
  const c = P.comentarios.find(x => x.id === li.dataset.c); if (!c) return false;
  const k = e.target.dataset.e; if (!k) return false;
  if (e.type === 'change' && ['status', 'categoria', 'prioridade', 'corrigido_em'].includes(k)) {
    const campos = {[k]: e.target.value}; if (k === 'corrigido_em' && e.target.value && !FECHADOS.has(c.status)) campos.status = P.status.includes('Corrigido') ? 'Corrigido' : c.status;
    if (mudar(c, campos, 'alterado')) { evento('comentário alterado', `${nomeMidia(c.midia)} ${c.tc}: ${descMud(c.historico.at(-1).mudancas)}`); await salvar(k); }
    return true;
  }
  if (e.type !== 'click') return false;
  if (k === 'hist') { const h = $('.hist', li); h.hidden = !h.hidden; return true; }
  if (k === 'editar') { const t = prompt('Texto da nota:', c.texto); if (t != null && t.trim() && mudar(c, {texto: t.trim()}, 'texto editado')) { evento('comentário editado', `${nomeMidia(c.midia)} ${c.tc}`); await salvar('editar'); } return true; }
  if (k === 'apagar') { if (confirm('Arquivar esta nota? Ela sai das listas abertas, mas continua no histórico e nas exportações.')) { mudar(c, {status: 'Não será feito', arquivado: true}, 'arquivado'); evento('comentário arquivado', `${nomeMidia(c.midia)} ${c.tc}`); await salvar('arquivar'); } return true; }
  return false;
}

// ---------------------------------------------------------------- vistas
function barraFiltros(extra = '') {
  const opc = (lista, sel) => lista.map(x => `<option ${x === sel ? 'selected' : ''}>${esc(x)}</option>`).join('');
  return `<div class="filtros">${extra}
    <label>Status<select data-f="status"><option value="abertos" ${filtro.status === 'abertos' ? 'selected' : ''}>Só abertos</option><option value="" ${!filtro.status ? 'selected' : ''}>Todos</option>${opc(P.status, filtro.status)}</select></label>
    <label>Categoria<select data-f="categoria"><option value="">Todas</option>${opc(P.categorias, filtro.categoria)}</select></label>
    <label>Prioridade<select data-f="prioridade"><option value="">Todas</option>${opc(P.prioridades, filtro.prioridade)}</select></label>
    <label>Buscar<input data-f="busca" value="${esc(filtro.busca)}" placeholder="texto, timecode, autor"></label></div>`;
}
function ligarFiltros(raiz, depois) {
  raiz.addEventListener('input', e => { const k = e.target.dataset.f; if (!k) return; filtro[k] = e.target.value; depois(); });
}

function vistaRevisao(V) {
  const grupos = [...new Set(P.midias.map(m => m.grupo).filter(Boolean))];
  const extra = `<label>Mostrar<select data-f="tipo"><option value="corte" ${filtro.tipo === 'corte' ? 'selected' : ''}>Cortes e versões</option><option value="take" ${filtro.tipo === 'take' ? 'selected' : ''}>Takes</option><option value="referencia" ${filtro.tipo === 'referencia' ? 'selected' : ''}>Referências</option><option value="" ${!filtro.tipo ? 'selected' : ''}>Tudo</option></select></label>
    ${grupos.length > 1 ? `<label>Trecho / grupo<select data-f="grupo"><option value="">Todos</option>${grupos.map(g => `<option ${g === filtro.grupo ? 'selected' : ''}>${esc(g)}</option>`).join('')}</select></label>` : ''}`;
  V.innerHTML = barraFiltros(extra) + '<div id="cards"></div>';
  const montar = () => {
    ganchos.clear();
    const lista = P.midias.filter(m => (!filtro.tipo || m.tipo === filtro.tipo) && (!filtro.grupo || m.grupo === filtro.grupo)).slice().reverse();
    const C = $('#cards', V); C.innerHTML = lista.length ? '' : `<p class="status">Nenhuma mídia aqui ainda. Importe vídeos na aba <a href="#/p/${esc(P.id)}/midias" style="color:var(--gold)">Mídias</a>.</p>`;
    lista.forEach(m => C.append(cardMidia(m)));
  };
  let ultTipo = filtro.tipo + filtro.grupo;
  ligarFiltros(V, () => { if (filtro.tipo + filtro.grupo !== ultTipo) { ultTipo = filtro.tipo + filtro.grupo; montar(); } else repintar(); });
  montar();
}
function cardMidia(m, opts = {}) {
  const sec = document.createElement('section'); sec.className = 'card'; sec.id = 'm-' + m.id;
  sec.innerHTML = `<div class="top"><h2>${esc(m.titulo)}</h2><span>${esc([m.tipo === 'take' ? 'take' : m.grupo, m.versao ? 'v' + m.versao : '', m.data, durDe(m) ? durDe(m).toFixed(1) + ' s' : '', fpsDe(m) + ' fps'].filter(Boolean).join(' · '))}</span></div>`;
  let comp;
  const pl = criarPlayer(m, {comentar: t => comp.abrir(t), quadro: opts.quadro, raiz: sec});
  comp = criarCompose(m);
  sec.append(comp.el);
  const vd = document.createElement('div'); vd.className = 'bar';
  vd.innerHTML = VEREDITOS.map(([k, n]) => `<button data-v="${k}">${n}</button>`).join('');
  sec.append(vd);
  const st = document.createElement('div'); st.className = 'status'; sec.append(st);
  const ul = document.createElement('ul'); ul.className = 'lista'; sec.append(ul);
  if (m.nota) { const n = document.createElement('div'); n.className = 'note'; n.innerHTML = `<strong>Nota da produção:</strong>\n${esc(m.nota)}`; sec.append(n); }
  sec.addEventListener('click', async e => {
    const v = e.target.closest('[data-v]')?.dataset.v;
    if (v) { const ant = P.vereditos[m.id]?.valor; P.vereditos[m.id] = {valor: v, quando: agoraISO(), autor: eu()}; evento('veredito', `${m.titulo}: ${ant || '—'} → ${v}`); await salvar('veredito'); return; }
    await tratarAcaoComentario(e, (mid, t) => { if (mid === m.id) pl.irQuadro(quadroDe(t, pl.fps)); });
  });
  sec.addEventListener('change', e => tratarAcaoComentario(e, () => {}));
  const pintar = () => {
    if (sec._vivo && !sec.isConnected) { ganchos.delete(pintar); return; }
    const cs = P.comentarios.filter(c => c.midia === m.id);
    const vis = cs.filter(passaFiltro).sort((a, b) => a.t - b.t);
    ul.innerHTML = vis.map(c => htmlComentario(c)).join('');
    st.textContent = cs.length ? `${vis.length} de ${cs.length} nota(s) visíveis com os filtros atuais.` : '';
    $$('[data-v]', sec).forEach(b => b.classList.toggle('on', P.vereditos[m.id]?.valor === b.dataset.v));
    pl.pintarLinha();
  };
  ganchos.add(pintar); pintar(); setTimeout(() => { sec._vivo = true; });
  return sec;
}

function abrirModalMidia(mid, quadro) {
  const m = midia(mid); if (!m) return aviso('Mídia não encontrada no projeto.');
  const corpo = $('#modal-corpo'); corpo.innerHTML = '';
  corpo.append(cardMidia(m, {quadro}));
  $('#modal').hidden = false;
}
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal' || e.target.closest('[data-fechar]')) { $('#modal').hidden = true; $$('#modal video').forEach(v => v.pause()); $('#modal-corpo').innerHTML = ''; } });

function vistaComparar(V) {
  const opcoes = sel => P.midias.map(m => `<option value="${esc(m.id)}" ${m.id === sel ? 'selected' : ''}>${esc(m.titulo)}${m.tipo === 'take' ? ' (take)' : ''}</option>`).join('');
  const cortes = P.midias.filter(m => m.tipo !== 'take');
  let a = midia(rota.q.a)?.id || (cortes.at(-2) || P.midias[0] || {}).id, b = midia(rota.q.b)?.id || (cortes.at(-1) || P.midias[1] || P.midias[0] || {}).id;
  if (!a || !b) { V.innerHTML = '<p class="status">Importe pelo menos uma mídia para comparar.</p>'; return; }
  V.innerHTML = `<div class="filtros">
      <label>Versão A<select id="selA">${opcoes(a)}</select></label>
      <label>Versão B<select id="selB">${opcoes(b)}</select></label>
      <button id="ambosPlay">▶︎ / ❚❚ ambos</button><button id="ambosPrev">−1 ambos</button><button id="ambosNext">+1 ambos</button>
      <button id="trava">Travar sincronia</button>
      <button id="trecho">Repetir trecho A: marcar início</button>
    </div>
    <p class="mute" id="sincInfo">Ajuste cada lado no mesmo momento da ação e toque em “Travar sincronia”. Depois os dois andam juntos, mesmo que o trecho esteja em tempos diferentes em cada versão.</p>
    <div class="lado"><div id="ladoA"></div><div id="ladoB"></div></div>`;
  ganchos.clear();
  const lados = {};
  const montaLado = (id, alvo, letra) => {
    const m = midia(id); const box = $(alvo, V); box.innerHTML = '';
    const card = document.createElement('section'); card.className = 'card';
    card.innerHTML = `<div class="top"><h2>${letra} · ${esc(m.titulo)}</h2><span>${durDe(m).toFixed(1)} s</span></div>`;
    let comp; const pl = criarPlayer(m, {comentar: t => comp.abrir(t), raiz: card}); comp = criarCompose(m);
    if ((m.blocos || []).length) { const s = document.createElement('div'); s.className = 'bar'; s.innerHTML = `<label>Ir para o bloco<select class="irbloco">${m.blocos.map((bl, i) => `<option value="${i}">${esc(bl.nome)} (${fmt(bl.inicio)})</option>`).join('')}</select></label>`; card.append(s); $('.irbloco', s).addEventListener('change', e => pl.irQuadro(quadroDe(m.blocos[+e.target.value].inicio + 1e-3, pl.fps))); }
    card.append(comp.el);
    const ul = document.createElement('ul'); ul.className = 'lista'; card.append(ul);
    const perto = () => { const t = pl.t(); ul.innerHTML = '<li class="mute" style="border:0">Notas a até 3 s deste ponto:</li>' + P.comentarios.filter(c => c.midia === m.id && Math.abs(c.t - t) <= 3).sort((x, y) => x.t - y.t).map(c => htmlComentario(c)).join(''); };
    let ult = -1; pl.ouvintes.push(t => { if (Math.abs(t - ult) > 0.4) { ult = t; perto(); } });
    card.addEventListener('click', e => tratarAcaoComentario(e, (mid, t) => { if (mid === m.id) pl.irQuadro(quadroDe(t, pl.fps)); }));
    card.addEventListener('change', e => tratarAcaoComentario(e, () => {}));
    ganchos.add(() => { pl.pintarLinha(); perto(); });
    box.append(card); perto(); lados[letra] = pl;
  };
  montaLado(a, '#ladoA', 'A'); montaLado(b, '#ladoB', 'B');
  let offset = null, seguindo = false, trechoIni = null, trechoFim = null;
  const A = () => lados.A, B = () => lados.B;
  const sincroniza = () => { if (offset == null || seguindo || !A().v || !B().v) return; seguindo = true; const alvo = A().v.currentTime + offset; if (Math.abs(B().v.currentTime - alvo) > 0.5 / B().fps) B().v.currentTime = Math.max(0, alvo); seguindo = false; };
  A().v && A().v.addEventListener('seeked', sincroniza);
  A().v && A().v.addEventListener('pause', () => { if (offset != null && B().v) { B().v.pause(); sincroniza(); } });
  A().v && A().v.addEventListener('timeupdate', () => { if (trechoFim != null && A().v.currentTime >= trechoFim) { A().irT(trechoIni); if (offset != null) B().irT(trechoIni + offset); } if (offset != null && !A().v.paused && Math.abs(B().v.currentTime - (A().v.currentTime + offset)) > 0.15) B().v.currentTime = A().v.currentTime + offset; });
  $('#selA', V).addEventListener('change', e => { location.hash = `#/p/${P.id}/comparar?a=${encodeURIComponent(e.target.value)}&b=${encodeURIComponent(b)}`; });
  $('#selB', V).addEventListener('change', e => { location.hash = `#/p/${P.id}/comparar?a=${encodeURIComponent(a)}&b=${encodeURIComponent(e.target.value)}`; });
  $('#ambosPlay', V).onclick = () => { const tocar = A().v && A().v.paused; [A(), B()].forEach(p => p.v && (tocar ? p.v.play().catch(() => {}) : p.v.pause())); };
  $('#ambosPrev', V).onclick = () => { A().irQuadro(A().quadro() - 1); if (offset == null) B().irQuadro(B().quadro() - 1); };
  $('#ambosNext', V).onclick = () => { A().irQuadro(A().quadro() + 1); if (offset == null) B().irQuadro(B().quadro() + 1); };
  $('#trava', V).onclick = e => {
    if (offset == null) { offset = B().t() - A().t(); e.target.textContent = 'Destravar'; e.target.classList.add('on'); $('#sincInfo', V).textContent = `Sincronia travada: B = A ${offset >= 0 ? '+' : '−'} ${Math.abs(offset).toFixed(3)} s (${Math.round(offset * A().fps)} quadros). Controle pelo lado A.`; }
    else { offset = null; e.target.textContent = 'Travar sincronia'; e.target.classList.remove('on'); $('#sincInfo', V).textContent = 'Sincronia solta: cada lado anda sozinho.'; }
  };
  $('#trecho', V).onclick = e => {
    if (trechoIni == null) { trechoIni = A().t(); e.target.textContent = `Início ${fmt(trechoIni)}: marcar fim`; }
    else if (trechoFim == null) { trechoFim = Math.max(A().t(), trechoIni + 0.2); e.target.textContent = `Repetindo ${fmt(trechoIni)}–${fmt(trechoFim)} (parar)`; e.target.classList.add('on'); A().irT(trechoIni); if (offset != null) B().irT(trechoIni + offset); }
    else { trechoIni = trechoFim = null; e.target.textContent = 'Repetir trecho A: marcar início'; e.target.classList.remove('on'); }
  };
}

function vistaComentarios(V) {
  const opM = P.midias.map(m => `<option value="${esc(m.id)}">${esc(m.titulo)}</option>`).join('');
  V.innerHTML = barraFiltros(`<label>Mídia<select data-g="midia"><option value="">Todas</option>${opM}</select></label>`) + `
    <div class="card caixa">
      <h3 style="margin-top:0">Exportar e importar</h3>
      <div class="bar" style="padding:0">
        <button data-x="json">Exportar JSON (filtrados)</button><button data-x="md">Exportar Markdown (filtrados)</button>
        <button data-x="jsonT">Exportar JSON (todos)</button><button data-x="mdT">Exportar Markdown (todos)</button>
      </div>
      <div class="campos" style="margin-top:12px">
        <label>Importar arquivo (.json, .md, .txt)<input type="file" id="imp" accept=".json,.md,.markdown,.txt,.jsonl"></label>
        <label>Mídia de destino para notas sem mídia reconhecida<select id="impDest"><option value="">—</option>${opM}</select></label>
      </div>
      <p class="mute">O Markdown exportado pode ser editado e reimportado. Também dá para importar uma lista simples, uma nota por linha, como <code>- 0:19.1 A espada inverte sem transição</code>, escolhendo a mídia de destino. Notas repetidas são reconhecidas pelo id e não duplicam.</p>
    </div>
    <div class="card"><div class="top"><h2>Notas</h2><span id="cont"></span></div>
      <div class="bar"><label>Alterar status dos selecionados<select id="lote"><option value="">—</option>${P.status.map(s => `<option>${esc(s)}</option>`).join('')}</select></label></div>
      <div style="overflow:auto;padding:0 16px 16px"><table><thead><tr><th><input type="checkbox" id="todos" aria-label="Selecionar todos"></th><th>Mídia</th><th>Tempo</th><th>Quadro</th><th>Take</th><th>Categoria</th><th>Prioridade</th><th>Status</th><th>Nota</th></tr></thead><tbody></tbody></table></div></div>`;
  let mid = '';
  const visiveis = () => P.comentarios.filter(c => (!mid || c.midia === mid) && passaFiltro(c)).sort(ordemC);
  const pintar = () => {
    const vs = visiveis();
    $('#cont', V).textContent = `${vs.length} de ${P.comentarios.length}`;
    $('tbody', V).innerHTML = vs.map(c => `<tr data-c="${esc(c.id)}"><td><input type="checkbox" class="sel" value="${esc(c.id)}"></td><td>${esc(nomeMidia(c.midia))}</td><td><a class="tcl" data-ir="${esc(c.midia)}" data-t="${esc(c.t)}">${esc(c.tc)}</a></td><td>${esc(c.quadro)}</td><td>${c.take ? `<a class="take" data-take="${esc(c.take.midia || '')}" data-q="${esc(c.take.quadro)}">${esc(descTake(c.take))}</a>` : '—'}</td><td>${esc(c.categoria || '—')}</td><td>${esc(c.prioridade || '—')}</td><td><span class="tag s-${esc(c.status)}">${esc(c.status)}</span></td><td class="tx">${esc(c.texto)}</td></tr>`).join('');
  };
  ganchos.clear(); ganchos.add(pintar);
  ligarFiltros(V, pintar);
  $('[data-g="midia"]', V).addEventListener('change', e => { mid = e.target.value; pintar(); });
  V.addEventListener('click', async e => {
    const x = e.target.closest('[data-x]')?.dataset.x;
    const nome = slug(P.nome) + '_comentarios_' + new Date().toISOString().slice(0, 10);
    if (x === 'json') baixar(nome + '.json', JSON.stringify(pacoteComentarios(visiveis()), null, 2));
    if (x === 'jsonT') baixar(nome + '.json', JSON.stringify(pacoteComentarios(P.comentarios), null, 2));
    if (x === 'md') baixar(nome + '.md', paraMarkdown(visiveis()), 'text/markdown');
    if (x === 'mdT') baixar(nome + '.md', paraMarkdown(P.comentarios), 'text/markdown');
    const ir = e.target.closest('[data-ir]'); if (ir) abrirModalMidia(ir.dataset.ir, quadroDe(+ir.dataset.t, fpsDe(midia(ir.dataset.ir))));
    const tk = e.target.closest('[data-take]'); if (tk) tk.dataset.take ? abrirModalMidia(tk.dataset.take, +tk.dataset.q) : aviso('O take não está importado neste projeto.');
  });
  $('#todos', V).addEventListener('change', e => $$('.sel', V).forEach(c => (c.checked = e.target.checked)));
  $('#lote', V).addEventListener('change', async e => {
    const s = e.target.value; if (!s) return; const ids = $$('.sel:checked', V).map(c => c.value); if (!ids.length) { aviso('Marque pelo menos uma nota.'); e.target.value = ''; return; }
    let n = 0; ids.forEach(id => { const c = P.comentarios.find(x => x.id === id); if (c && mudar(c, {status: s}, 'status em lote')) n++; });
    evento('status em lote', `${n} nota(s) → ${s}`); e.target.value = ''; await salvar('lote'); aviso(`${n} nota(s) agora em “${s}”.`);
  });
  $('#imp', V).addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    const origem = P, destino = $('#impDest', V).value;
    try { const r = await importarTexto(await lerArquivo(f), f.name, destino, origem); aviso(`Importado: ${r.novos} novas, ${r.atualizados} atualizadas, ${r.iguais} já existiam.`, 6000); }
    catch (err) { aviso('Não consegui importar: ' + err.message, 6000); }
    e.target.value = '';
  });
  pintar();
}

function vistaMidias(V) {
  const grupos = [...new Set(P.midias.map(m => m.grupo).filter(Boolean))];
  V.innerHTML = `<div class="card caixa">
      <h3 style="margin-top:0">Importar vídeos</h3>
      <div class="campos">
        <label>Arquivos<input type="file" id="arqs" accept="video/*" multiple></label>
        <label>Tipo<select id="tipo">${TIPOS.map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></label>
        <label>Trecho / grupo<input id="grupo" list="grupos" placeholder="ex.: Filme completo, Cena 3"><datalist id="grupos">${grupos.map(g => `<option>${esc(g)}</option>`).join('')}</datalist></label>
        <label>FPS<input id="fps" type="number" step="0.001" value="${P.fps}" style="width:9ch"></label>
        <button class="gold" id="enviar">Importar</button>
      </div>
      <p class="mute" id="prog">Versões do mesmo trecho devem ter o mesmo grupo; o número da versão é dado em sequência. ${Store === Local ? 'No modo navegador os vídeos não são copiados: a cada sessão, use “Vincular vídeos” abaixo.' : 'Os vídeos são copiados para a pasta do projeto.'}</p>
      ${Store === Local ? '<div class="campos"><label>Vincular vídeos desta sessão (pelo nome do arquivo)<input type="file" id="vinc" accept="video/*" multiple></label></div>' : ''}
    </div>
    <div class="card caixa">
      <h3 style="margin-top:0">Lista de edição (EDL) para ligar o corte aos takes</h3>
      <p class="mute">Uma linha por trecho: <code>arquivo_do_take quadro_inicial quadro_final rótulo</code>, na ordem do corte (mesmo formato do <code>montar.py</code>). Takes que ainda não existem no projeto são criados como itens sem vídeo, e você pode importar o arquivo depois.</p>
      <div class="campos"><label>Corte<select id="edlM">${P.midias.filter(m => m.tipo !== 'take').map(m => `<option value="${esc(m.id)}">${esc(m.titulo)}</option>`).join('')}</select></label><label>Arquivo EDL<input type="file" id="edlF" accept=".txt,.edl"></label></div>
      <textarea id="edlT" placeholder="takes/B1_t1.mp4 5 455 caminhada"></textarea>
      <div class="bar" style="padding:8px 0 0"><button id="edlOk">Aplicar EDL</button></div>
    </div>
    <div id="lista"></div>`;
  const pintar = () => {
    $('#lista', V).innerHTML = P.midias.slice().reverse().map(m => `<div class="card caixa" data-m="${esc(m.id)}">
      <div class="campos">
        <label>Título<input data-k="titulo" value="${esc(m.titulo)}"></label>
        <label>Tipo<select data-k="tipo">${TIPOS.map(([k, n]) => `<option value="${k}" ${k === m.tipo ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <label>Grupo<input data-k="grupo" value="${esc(m.grupo || '')}" list="grupos"></label>
        <label>Versão<input data-k="versao" type="number" value="${esc(m.versao || '')}" style="width:7ch"></label>
        <label>Data<input data-k="data" value="${esc(m.data || '')}" style="width:12ch"></label>
        <label>FPS<input data-k="fps" type="number" step="0.001" value="${fpsDe(m)}" style="width:9ch"></label>
        <label>Arquivo<input data-k="arquivo" value="${esc(m.arquivo || '')}"></label>
      </div>
      <label style="margin-top:10px">Nota da produção<textarea data-k="nota">${esc(m.nota || '')}</textarea></label>
      <label style="margin-top:10px">Blocos da linha do tempo (um por linha: <code>nome | início em s | fim em s</code>)<textarea data-k="blocos">${esc((m.blocos || []).map(b => `${b.nome} | ${b.inicio} | ${b.fim}`).join('\n'))}</textarea></label>
      <p class="mute">${durDe(m).toFixed(2)} s · ${(m.segmentos || []).length} trecho(s) ligados a takes · ${P.comentarios.filter(c => c.midia === m.id).length} nota(s) · id <code>${esc(m.id)}</code></p>
      <div class="bar" style="padding:0"><button data-a="salvar" class="gold">Salvar mudanças</button><button data-a="ver">Abrir</button><button data-a="remover" class="perigo">Remover da lista</button></div></div>`).join('') || '<p class="status">Nenhuma mídia ainda.</p>';
  };
  ganchos.clear(); ganchos.add(pintar); pintar();
  const duracao = url => new Promise(ok => { if (!url) return ok(0); const v = document.createElement('video'); v.preload = 'metadata'; v.onloadedmetadata = () => ok(v.duration || 0); v.onerror = () => ok(0); v.src = url; });
  $('#enviar', V).onclick = async () => {
    const fs = [...$('#arqs', V).files]; if (!fs.length) return aviso('Escolha um ou mais vídeos.');
    const tipo = $('#tipo', V).value, grupo = $('#grupo', V).value.trim() || (tipo === 'take' ? '' : 'Principal'), fps = +$('#fps', V).value || P.fps;
    for (const [i, f] of fs.entries()) {
      $('#prog', V).textContent = `Enviando ${f.name} (${i + 1}/${fs.length})…`;
      const arq = await Store.enviar(P.id, f, p => ($('#prog', V).textContent = `Enviando ${f.name}: ${Math.round(p * 100)}%`)).catch(e => { aviso(e.message); return null; });
      if (!arq) continue;
      const dur = await duracao(Store.url(P.id, arq));
      const versao = grupo ? P.midias.filter(m => m.grupo === grupo && m.tipo === tipo).length + 1 : '';
      const base = f.name.replace(/\.[^.]+$/, '');
      let id = slug(base), n = 2; const b0 = id; while (midia(id)) id = b0 + '_' + n++;
      P.midias.push({id, tipo, titulo: tipo === 'take' ? base : `${grupo} · versão ${versao}`, grupo: tipo === 'take' ? '' : grupo, versao: tipo === 'take' ? '' : versao, arquivo: arq, fps, duracao: Math.round(dur * 1000) / 1000, data: new Date().toLocaleDateString('pt-BR'), nota: '', blocos: [], segmentos: []});
      evento('mídia importada', `${f.name} (${tipo})`);
    }
    $('#prog', V).textContent = 'Pronto.'; await salvar('midia'); vistaMidias(V);
  };
  const vinc = $('#vinc', V); if (vinc) vinc.onchange = () => { [...vinc.files].filter(f => arquivoRelativo(f.name, false)).forEach(vincularArquivo); aviso(`${vinc.files.length} vídeo(s) vinculados nesta sessão.`); };
  $('#edlF', V).onchange = async e => { const f = e.target.files[0]; if (f) $('#edlT', V).value = await lerArquivo(f); };
  $('#edlOk', V).onclick = async () => {
    const m = midia($('#edlM', V).value); if (!m) return aviso('Escolha o corte.');
    try {
      const projeto = clone(P);
      const corte = projeto.midias.find(x => x.id === m.id);
      const r = aplicarEDL(projeto, corte, $('#edlT', V).value);
      validarProjeto(projeto, Store === Servidor);
      Object.assign(P, {midias: projeto.midias, comentarios: projeto.comentarios, eventos: projeto.eventos});
      await salvar('edl');
      aviso(`EDL aplicada: ${r.trechos} trechos, ${r.novosTakes} take(s) novos. Duração pela EDL: ${r.dur.toFixed(2)} s.`, 6000);
      vistaMidias(V);
    } catch (err) { aviso('Não consegui aplicar a EDL: ' + err.message); }
  };
  V.addEventListener('click', async e => {
    const a = e.target.closest('[data-a]')?.dataset.a; const box = e.target.closest('[data-m]'); if (!a || !box) return;
    const m = midia(box.dataset.m);
    if (a === 'ver') return abrirModalMidia(m.id, 0);
    if (a === 'remover') { const n = P.comentarios.filter(c => c.midia === m.id).length; if (!confirm(`Remover “${m.titulo}” da lista? ${n ? `As ${n} nota(s) dela continuam no projeto e nas exportações.` : ''} O arquivo de vídeo não é apagado.`)) return; P.removidas = (P.removidas || []).concat(m); P.midias = P.midias.filter(x => x !== m); evento('mídia removida da lista', m.titulo); await salvar('remover_midia'); return vistaMidias(V); }
    if (a === 'salvar') {
      const g = k => $(`[data-k="${k}"]`, box).value;
      const blocos = g('blocos').split('\n').map(l => l.split('|').map(s => s.trim())).filter(x => x[0]).map(([nome, i, f]) => ({nome, inicio: +i || 0, fim: +f || 0}));
      const editada = {...m, titulo: g('titulo'), tipo: g('tipo'), grupo: g('grupo'), versao: g('versao') ? +g('versao') : '', data: g('data'), fps: +g('fps') || P.fps, arquivo: g('arquivo'), nota: g('nota'), blocos};
      try { validarMidia(editada, 'mídia', Store === Servidor); }
      catch (err) { return aviso(err.message); }
      Object.assign(m, editada);
      evento('mídia editada', m.titulo); await salvar('midia_editada'); aviso('Salvo.');
    }
  });
}
function aplicarEDL(projeto, m, txt) {
  const fps = fpsDe(m); let t = 0, novos = 0; const segs = [];
  for (const [i, l] of txt.split('\n').entries()) {
    if (!l.trim() || l.trim().startsWith('#')) continue;
    const [arq, a, b, ...rot] = l.trim().split(/\s+/); const ini = +a, fim = +b;
    exigir(arquivoRelativo(arq, Store === Servidor) && numero(ini) && numero(fim) && fim >= ini,
      `EDL, linha ${i + 1}`, 'arquivo ou intervalo de quadros inválido');
    const nome = arq.split('/').pop();
    let tk = projeto.midias.find(x => x.tipo === 'take' && x.arquivo && x.arquivo.split('/').pop() === nome);
    if (!tk) { let id = slug(nome.replace(/\.[^.]+$/, '')), n = 2; const b0 = id; while (projeto.midias.some(x => x.id === id)) id = b0 + '_' + n++; tk = {id, tipo: 'take', titulo: nome.replace(/\.[^.]+$/, ''), grupo: '', versao: '', arquivo: nome, fps, duracao: 0, data: '', nota: 'Criado pela EDL; importe o vídeo se quiser vê-lo.', blocos: [], segmentos: []}; projeto.midias.unshift(tk); novos++; }
    const d = (fim - ini + 1) / fps;
    segs.push({inicio: Math.round(t * 1000) / 1000, fim: Math.round((t + d) * 1000) / 1000, take: tk.id, take_arquivo: arq, take_quadro: ini, take_quadro_final: fim, rotulo: rot.join(' ')});
    t += d;
  }
  m.segmentos = segs;
  projeto.comentarios.filter(c => c.midia === m.id && (!c.take || c.take.auto)).forEach(c => { const tk = takeEm(m, c.t, projeto); if (JSON.stringify(tk) !== JSON.stringify(c.take)) mudar(c, {take: tk}, 'take recalculado pela EDL'); });
  projeto.eventos.push({quando: agoraISO(), autor: eu(), acao: 'EDL aplicada', detalhe: `${m.titulo}: ${segs.length} trechos`});
  return {trechos: segs.length, novosTakes: novos, dur: t};
}

async function vistaHistorico(V) {
  V.innerHTML = `<div class="lado"><div class="card"><div class="top"><h2>Registro de atividades</h2><span>${(P.eventos || []).length} eventos</span></div><ul class="lista" id="ev"></ul></div>
    <div class="card"><div class="top"><h2>Cópias salvas</h2><span id="nc"></span></div><p class="status">Cada salvamento guarda uma cópia completa do projeto anterior. Você pode baixar qualquer uma ou voltar a ela (a versão atual também fica guardada).</p><ul class="lista" id="cp"><li class="mute">Carregando…</li></ul></div></div>`;
  const pintar = () => { $('#ev', V).innerHTML = (P.eventos || []).slice().reverse().slice(0, 500).map(e => `<li><span class="qd" style="flex:none">${esc(dataBR(e.quando))}</span><div class="corpo"><strong>${esc(e.acao)}</strong><span class="mute">${esc(e.autor || '')} ${esc(e.detalhe || '')}</span></div></li>`).join(''); };
  ganchos.clear(); ganchos.add(pintar); pintar();
  const lista = await Store.historico(P.id).catch(() => []);
  $('#nc', V).textContent = lista.length + ' cópias';
  $('#cp', V).innerHTML = lista.slice(0, 300).map(h => `<li><span class="corpo"><code>${esc(h.arquivo)}</code><span class="mute">${Math.round(h.bytes / 1024)} KB</span></span><button class="peq" data-b="${esc(h.arquivo)}">Baixar</button><button class="peq perigo" data-r="${esc(h.arquivo)}">Restaurar</button></li>`).join('') || '<li class="mute">Nenhuma cópia ainda.</li>';
  V.addEventListener('click', async e => {
    const b = e.target.dataset.b, r = e.target.dataset.r;
    if (b) baixar(b.endsWith('.json') ? b : b + '.json', JSON.stringify(await Store.copia(P.id, b), null, 2));
    if (r && confirm('Voltar o projeto para esta cópia? A versão atual é guardada antes.')) {
      try { P = await Store.restaurar(P.id, r); aviso('Cópia restaurada.'); navegar(); }
      catch (err) { aviso('Não consegui restaurar: ' + err.message); }
    }
  });
}

function vistaProjeto(V) {
  V.innerHTML = `<div class="card caixa">
    <div class="campos"><label>Nome<input id="pn" value="${esc(P.nome)}"></label><label>FPS padrão<input id="pf" type="number" step="0.001" value="${P.fps}" style="width:9ch"></label>
      <label>Seu nome (fica só neste navegador)<input id="pa" value="${esc(localStorage.getItem('painelRevisao:autor') || '')}" placeholder="ex.: Revic"></label></div>
    <label style="margin-top:10px">Descrição<textarea id="pd">${esc(P.descricao || '')}</textarea></label>
    <div class="lado" style="margin-top:10px">
      <label>Categorias (uma por linha)<textarea id="pc" rows="8">${esc(P.categorias.join('\n'))}</textarea></label>
      <div><label>Prioridades (uma por linha)<textarea id="pp">${esc(P.prioridades.join('\n'))}</textarea></label>
      <label style="margin-top:10px">Status (uma por linha; o primeiro é o padrão de nota nova)<textarea id="ps">${esc(P.status.join('\n'))}</textarea></label></div></div>
    <div class="bar" style="padding:10px 0 0"><button class="gold" id="ok">Salvar</button><button id="exp">Exportar projeto completo (JSON)</button></div>
    <p class="mute">O JSON do projeto completo leva mídias, notas, vereditos e o registro de atividades, mas não os vídeos. Para levar tudo, copie a pasta <code>projetos/${esc(P.id)}</code> inteira.</p></div>`;
  ganchos.clear();
  $('#ok', V).onclick = async () => {
    const linhas = id => $(id, V).value.split('\n').map(s => s.trim()).filter(Boolean);
    const fps = +$('#pf', V).value || 24;
    if (!fpsValido(fps)) return aviso('FPS deve ser maior que 0 e até 240.');
    localStorage.setItem('painelRevisao:autor', $('#pa', V).value.trim());
    Object.assign(P, {nome: $('#pn', V).value.trim() || P.nome, fps, descricao: $('#pd', V).value, categorias: linhas('#pc'), prioridades: linhas('#pp'), status: linhas('#ps')});
    evento('projeto editado', ''); await salvar('projeto'); aviso('Salvo.'); $('#titulo').textContent = P.nome + ' · Revisão';
  };
  $('#exp', V).onclick = () => baixar(slug(P.nome) + '_projeto_' + new Date().toISOString().slice(0, 10) + '.json', JSON.stringify(P, null, 2));
}

async function vistaInicio(V) {
  $('#titulo').textContent = 'Painel de Revisão'; $('#abas').hidden = true;
  $('#sub').textContent = 'Projetos de revisão audiovisual. Cada projeto guarda seus vídeos, versões, takes, notas por quadro e o histórico de correções.';
  const lista = await Store.listar().catch(e => { aviso(e.message); return []; });
  V.innerHTML = `<div class="grade">${lista.map(p => `<div class="card"><a href="#/p/${esc(p.id)}">${esc(p.nome)}</a><span class="mute">${p.midias} mídia(s) · ${p.comentarios} nota(s)${p.atualizado ? ' · ' + esc(dataBR(p.atualizado)) : ''}</span><span class="mute">${esc(p.descricao || '')}</span></div>`).join('')}</div>
    <div class="lado"><div class="card caixa"><h3 style="margin-top:0">Novo projeto</h3><div class="campos"><label>Nome<input id="nn" placeholder="ex.: Curta da lua"></label><label>FPS<input id="nf" type="number" step="0.001" value="24" style="width:9ch"></label><button class="gold" id="nc">Criar</button></div></div>
    <div class="card caixa"><h3 style="margin-top:0">Importar projeto (.json)</h3><input type="file" id="ni" accept=".json"><p class="mute">Use um JSON exportado em “Projeto → Exportar projeto completo”.</p></div></div>`;
  $('#nc', V).onclick = async () => { const n = $('#nn', V).value.trim(); if (!n) return $('#nn', V).focus(); const p = await Store.criar(n, +$('#nf', V).value || 24, ''); location.hash = '#/p/' + p.id + '/midias'; };
  $('#ni', V).onchange = async e => { const f = e.target.files[0]; if (!f) return; try { const d = JSON.parse(await lerArquivo(f)); const p = await Store.importar(d); location.hash = rotaProjeto(p.id); } catch (err) { aviso('Não consegui importar: ' + err.message); } finally { e.target.value = ''; } };
}

// ---------------------------------------------------------------- rotas
const VISTAS = {revisao: vistaRevisao, comparar: vistaComparar, comentarios: vistaComentarios, midias: vistaMidias, historico: vistaHistorico, projeto: vistaProjeto};
async function navegar() {
  const [caminho, qs] = location.hash.replace(/^#/, '').split('?');
  let partes;
  try { partes = caminho.split('/').filter(Boolean).map(decodeURIComponent); }
  catch { partes = []; }
  rota = {aba: partes[2] || 'revisao', q: Object.fromEntries(new URLSearchParams(qs || ''))};
  const V = $('#vista'); ganchos.clear(); ativo = null;
  if (partes[0] !== 'p' || !idProjeto(partes[1])) { P = null; return vistaInicio(V); }
  if (!P || P.id !== partes[1]) { try { P = await Store.abrir(partes[1]); } catch (e) { V.innerHTML = `<p class="status">Projeto não encontrado. <a href="#/" style="color:var(--gold)">Voltar</a></p>`; return; } }
  for (const k of ['categorias', 'prioridades', 'status']) if (!Array.isArray(P[k]) || !P[k].length) P[k] = clone(MODELO[k]);
  P.midias = P.midias || []; P.comentarios = P.comentarios || []; P.vereditos = P.vereditos || {};
  $('#titulo').textContent = P.nome + ' · Revisão'; $('#abas').hidden = false;
  $('#sub').textContent = 'Pause no quadro que incomoda, use −1 e +1 (ou as setas) para achar o quadro exato e toque em “Comentar em” (ou C). Cada nota fica presa ao timecode e ao quadro.';
  $$('#abas [data-aba]').forEach(a => { a.href = `#/p/${encodeURIComponent(P.id)}/${a.dataset.aba}`; a.classList.toggle('ativa', a.dataset.aba === rota.aba); });
  V.replaceWith(V.cloneNode(false)); const N = $('#vista');   // remove ouvintes antigos
  await (Object.hasOwn(VISTAS, rota.aba) ? VISTAS[rota.aba] : vistaRevisao)(N);
}
window.addEventListener('hashchange', navegar);

// recarrega quando outra pessoa ou janela salva (modo servidor)
setInterval(async () => {
  if (Store !== Servidor || !P || document.hidden || $('.compose.open') || !$('#modal').hidden) return;
  try { const r = await Servidor.abrir(P.id); if (r.revisao !== P.revisao) { P = r; repintar(); } } catch {}
}, 6000);

(async () => {
  try { const r = await fetch('api/ping', {cache: 'no-store'}); if (r.ok && (await r.json()).app === 'painel-revisao') Store = Servidor; } catch {}
  $('#modo').textContent = Store.nome;
  $('#modo').title = Store === Servidor ? 'Projetos e vídeos ficam na pasta projetos/ do computador que roda o servidor.' : 'Sem servidor: os projetos ficam neste navegador. Exporte o JSON com frequência.';
  navegar();
})();
})();
