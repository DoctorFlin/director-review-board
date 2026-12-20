#!/usr/bin/env python3
"""Painel de Revisão Audiovisual: servidor local.

Usa só a biblioteca padrão do Python 3.8+. Não precisa de internet nem de
nenhum serviço externo. Guarda cada projeto numa pasta própria:

    projetos/<id>/projeto.json      dados do projeto (mídias, comentários...)
    projetos/<id>/midia/            vídeos importados
    projetos/<id>/historico/        cópia do projeto.json a cada salvamento

Uso:
    python3 servidor.py                    abre em http://127.0.0.1:8765
    python3 servidor.py --porta 9000
    python3 servidor.py --host 127.0.0.1   acesso exclusivamente local
    python3 servidor.py --dados /outra/pasta/projetos
    python3 servidor.py --sem-navegador
"""
import argparse
import datetime as dt
import errno
import json
import math
import tempfile
import mimetypes
import os
import re
import shutil
import socket
import sys
import threading
import unicodedata
import urllib.parse
import webbrowser
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

AQUI = os.path.dirname(os.path.abspath(__file__))
APP = os.path.join(AQUI, "app")
MODELO = os.path.join(AQUI, "modelos", "projeto_vazio", "projeto.json")
MAX_HISTORICO = 300           # cópias guardadas por projeto
TRAVA = threading.Lock()
mimetypes.add_type("video/mp4", ".mp4")
mimetypes.add_type("video/webm", ".webm")
mimetypes.add_type("video/quicktime", ".mov")
mimetypes.add_type("text/markdown", ".md")
mimetypes.add_type("application/javascript", ".js")

DADOS = os.path.join(AQUI, "projetos")


def agora():
    return dt.datetime.now(dt.timezone.utc).astimezone().isoformat(timespec="seconds")


def slug(txt, padrao="projeto"):
    t = unicodedata.normalize("NFKD", str(txt)).encode("ascii", "ignore").decode()
    t = re.sub(r"[^A-Za-z0-9_-]+", "_", t).strip("_")
    return t[:60] or padrao


def nome_arquivo_seguro(nome):
    base, ext = os.path.splitext(os.path.basename(nome))
    return slug(base, "video") + re.sub(r"[^A-Za-z0-9.]", "", ext.lower())[:8]


def reservado(nome):
    return bool(re.fullmatch(r"CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9]", nome.split(".")[0], re.I))


def id_valido(pid):
    return isinstance(pid, str) and bool(re.fullmatch(r"[A-Za-z0-9_-]{1,80}", pid)) and not reservado(pid)


MAX_JSON = 16 * 1024**2
MAX_VIDEO = 2 * 1024**3
EXT_VIDEO = {".mp4", ".webm", ".mov", ".m4v", ".ogv", ".ogg", ".avi", ".mkv"}

def seguro(base, *partes):
    base = os.path.abspath(base)
    alvo = os.path.join(base, *partes)
    real = os.path.realpath(alvo)
    if os.path.commonpath([os.path.realpath(base), real]) != os.path.realpath(base):
        raise ValueError("caminho fora da pasta permitida")
    if os.path.normcase(os.path.abspath(alvo)) != os.path.normcase(real):
        raise ValueError("links simbólicos não permitidos")
    return alvo

def caminho_midia(v):
    if not isinstance(v, str) or not v or any(
        not p or p in (".", "..") or p.endswith((" ", ".")) or reservado(p) or not re.fullmatch(r"[\w .()-]+", p)
        for p in v.split("/")
    ) or os.path.splitext(v)[1].lower() not in EXT_VIDEO:
        raise ValueError("caminho de mídia inválido")
    return v

def validar(p):
    def exigir(ok):
        if not ok:
            raise ValueError("estrutura de projeto inválida")
    def numero(v):
        return type(v) in (int, float) and math.isfinite(v) and abs(v) <= 1e12
    def texto(v):
        return isinstance(v, str)
    def objetos(v):
        exigir(isinstance(v, list) and all(isinstance(x, dict) for x in v))
        return v
    exigir(isinstance(p, dict))
    exigir(p.get("formato") == "painel-revisao" and p.get("versao_formato") == 1)
    exigir(texto(p.get("nome")) and numero(p.get("fps")) and 0 < p["fps"] <= 240)
    exigir(type(p.get("revisao")) is int and p["revisao"] >= 1)
    for k in ("categorias", "prioridades", "status"):
        exigir(isinstance(p.get(k), list) and all(texto(x) for x in p[k]))
    for k in ("descricao", "autor_padrao", "criado", "atualizado"):
        exigir(texto(p.get(k, "")))
    for m in objetos(p.get("midias")) + objetos(p.get("removidas", [])):
        exigir(texto(m.get("id")) and texto(m.get("titulo")) and texto(m.get("tipo")))
        caminho_midia(m.get("arquivo"))
        exigir(numero(m.get("fps")) and 0 < m["fps"] <= 240)
        exigir(numero(m.get("duracao", 0)) and m.get("duracao", 0) >= 0)
        for b in objetos(m.get("blocos", [])) + objetos(m.get("segmentos", [])):
            exigir(numero(b.get("inicio")) and numero(b.get("fim")))
            if b.get("take_arquivo"):
                caminho_midia(b["take_arquivo"])
            for k in ("take_quadro", "take_quadro_final"):
                if k in b: exigir(numero(b[k]))
    for c in objetos(p.get("comentarios")):
        exigir(all(texto(c.get(k)) for k in ("id", "midia", "texto", "status")))
        exigir(numero(c.get("t")) and numero(c.get("quadro")))
        for k in ("tc", "categoria", "prioridade", "autor", "criado", "atualizado", "corrigido_em"):
            exigir(texto(c.get(k, "")))
        tk = c.get("take")
        if tk is not None:
            exigir(isinstance(tk, dict) and numero(tk.get("quadro")))
            if tk.get("arquivo"): caminho_midia(tk["arquivo"])
        objetos(c.get("historico", []))
    objetos(p.get("eventos", []))
    exigir(isinstance(p.get("vereditos"), dict) and all(isinstance(v, dict) for v in p["vereditos"].values()))
    return p


def pasta_projeto(pid):
    if not id_valido(pid):
        raise ValueError("id de projeto inválido")
    return seguro(DADOS, pid)


def ler_projeto(pid):
    with open(seguro(pasta_projeto(pid), "projeto.json"), encoding="utf-8") as f:
        return validar(json.load(f))


def gravar_projeto(pid, dados, motivo="salvar"):
    validar(dados)
    json.dumps(dados, allow_nan=False)
    pasta = pasta_projeto(pid)
    os.makedirs(seguro(pasta, "historico"), exist_ok=True)
    os.makedirs(seguro(pasta, "midia"), exist_ok=True)
    alvo = seguro(pasta, "projeto.json")
    if os.path.exists(alvo):
        carimbo = dt.datetime.now().strftime("%Y%m%d-%H%M%S-%f")
        shutil.copy2(alvo, seguro(pasta, "historico", f"{carimbo}_{slug(motivo, 'salvar')}.json"))
        copias = sorted(os.listdir(seguro(pasta, "historico")))
        for velho in copias[:-MAX_HISTORICO]:
            os.remove(seguro(pasta, "historico", velho))
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=pasta, delete=False) as f:
        tmp = f.name
        try:
            json.dump(dados, f, ensure_ascii=False, indent=2, allow_nan=False)
        except Exception:
            f.close()
            os.unlink(tmp)
            raise
    os.replace(tmp, alvo)


def novo_projeto(nome, fps=24, descricao=""):
    with open(MODELO, encoding="utf-8") as f:
        p = json.load(f)
    base = slug(nome)
    pid, n = base, 2
    while os.path.exists(os.path.join(DADOS, pid)):
        pid, n = f"{base}_{n}", n + 1
    p.update(id=pid, nome=nome or pid, descricao=descricao, fps=float(fps or 24),
             criado=agora(), atualizado=agora(), revisao=1)
    p["eventos"] = [{"quando": agora(), "autor": "", "acao": "projeto criado", "detalhe": nome}]
    gravar_projeto(pid, p, "criado")
    return p


class Painel(SimpleHTTPRequestHandler):
    server_version = "DirectorReviewBoard/1.1.0"

    def __init__(self, *a, **k):
        super().__init__(*a, directory=APP, **k)

    def log_message(self, fmt, *args):
        if "/api/" in (self.path or ""):
            sys.stderr.write("%s %s\n" % (self.log_date_time_string(), fmt % args))

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; media-src 'self' blob:; img-src 'self' data: blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        super().end_headers()

    # ---------- utilidades ----------
    def json_out(self, obj, code=200):
        corpo = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(corpo)))
        self.end_headers()
        self.wfile.write(corpo)

    def erro(self, code, msg):
        self.json_out({"erro": msg}, code)

    def tamanho(self, limite):
        if self.headers.get("Transfer-Encoding") or len(self.headers.get_all("Content-Length", [])) != 1:
            raise ValueError("Content-Length obrigatório")
        n = int(self.headers["Content-Length"])
        if not 0 < n <= limite:
            raise ValueError("tamanho de envio inválido ou acima do limite")
        return n

    def corpo_json(self):
        if self.headers.get_content_type() != "application/json":
            raise ValueError("esperado application/json")
        n = self.tamanho(MAX_JSON)
        d = json.loads(self.rfile.read(n).decode("utf-8"), parse_constant=lambda _: (_ for _ in ()).throw(ValueError("número inválido")))
        if not isinstance(d, dict):
            raise ValueError("esperado objeto JSON")
        return d

    def autorizado(self, escrita=False):
        hosts = {f"127.0.0.1:{self.server.server_port}", f"localhost:{self.server.server_port}"}
        host = self.headers.get("Host")
        origin = self.headers.get("Origin")
        if host not in hosts or (origin is not None and origin != "http://" + host) or (
            escrita and origin != "http://" + host
        ) or self.headers.get("Sec-Fetch-Site") in ("cross-site", "same-site"):
            self.erro(403, "requisição externa bloqueada")
            return False
        return True

    def setup(self):
        super().setup()
        self.connection.settimeout(30)

    def statico(self):
        caminho = urllib.parse.urlparse(self.path).path
        if caminho not in ("/", "/index.html", "/app.js", "/style.css"):
            return self.erro(404, "rota desconhecida")
        seguro(APP, caminho.lstrip("/") or "index.html")
        return super().do_HEAD() if self.command == "HEAD" else super().do_GET()


    def partes(self):
        u = urllib.parse.urlparse(self.path)
        return [urllib.parse.unquote(p) for p in u.path.split("/") if p], urllib.parse.parse_qs(u.query)

    # ---------- GET ----------
    def do_GET(self):
        if not self.autorizado(): return
        p, q = self.partes()
        try:
            if p[:1] == ["api"]:
                return self.api_get(p[1:], q)
            if p[:1] == ["projetos"] and len(p) >= 4 and p[2] == "midia":
                return self.servir_midia(p[1], "/".join(p[3:]))
        except FileNotFoundError:
            return self.erro(404, "não encontrado")
        except ValueError as e:
            return self.erro(400, str(e))
        try: return self.statico()
        except ValueError: return self.erro(404, "não encontrado")

    def api_get(self, p, q):
        if p == ["ping"]:
            return self.json_out({"ok": True, "app": "painel-revisao", "versao": 1})
        if p == ["projetos"]:
            lista = []
            os.makedirs(DADOS, exist_ok=True)
            for pid in sorted(os.listdir(DADOS)):
                arq = os.path.join(DADOS, pid, "projeto.json")
                if id_valido(pid) and os.path.isfile(arq):
                    try:
                        d = ler_projeto(pid)
                    except Exception:
                        continue
                    lista.append({"id": pid, "nome": d.get("nome", pid), "descricao": d.get("descricao", ""),
                                  "atualizado": d.get("atualizado"), "midias": len(d.get("midias", [])),
                                  "comentarios": len(d.get("comentarios", []))})
            return self.json_out(lista)
        if len(p) == 2 and p[0] == "projetos":
            return self.json_out(ler_projeto(p[1]))
        if len(p) == 3 and p[0] == "projetos" and p[2] == "historico":
            pasta = seguro(pasta_projeto(p[1]), "historico")
            itens = sorted(os.listdir(pasta), reverse=True) if os.path.isdir(pasta) else []
            return self.json_out([{"arquivo": i, "bytes": os.path.getsize(seguro(pasta, i))} for i in itens if re.fullmatch(r"[A-Za-z0-9_-]+\.json", i)])
        if len(p) == 4 and p[0] == "projetos" and p[2] == "historico":
            nome = p[3]
            if not re.fullmatch(r"[A-Za-z0-9_-]+\.json", nome): raise ValueError("nome inválido")
            with open(seguro(pasta_projeto(p[1]), "historico", nome), encoding="utf-8") as f:
                return self.json_out(json.load(f))
        return self.erro(404, "rota desconhecida")

    def servir_midia(self, pid, rel):
        base = seguro(pasta_projeto(pid), "midia")
        alvo = seguro(base, caminho_midia(rel))
        if not alvo.startswith(base + os.sep) or not os.path.isfile(alvo):
            return self.erro(404, "mídia não encontrada")
        tam = os.path.getsize(alvo)
        tipo = mimetypes.guess_type(alvo)[0] or "application/octet-stream"
        ini, fim, parcial = 0, tam - 1, False
        r = self.headers.get("Range")
        m = re.match(r"bytes=(\d*)-(\d*)", r or "")
        if m and tam:
            parcial = True
            if m.group(1):
                ini = int(m.group(1))
                fim = int(m.group(2)) if m.group(2) else tam - 1
            else:
                ini = max(0, tam - int(m.group(2) or 0))
            fim = min(fim, tam - 1)
            if ini > fim:
                self.send_response(416)
                self.send_header("Content-Range", f"bytes */{tam}")
                self.end_headers()
                return
        self.send_response(206 if parcial else 200)
        self.send_header("Content-Type", tipo)
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(fim - ini + 1))
        if parcial:
            self.send_header("Content-Range", f"bytes {ini}-{fim}/{tam}")
        self.end_headers()
        if self.command == "HEAD":
            return
        with open(alvo, "rb") as f:
            f.seek(ini)
            falta = fim - ini + 1
            try:
                while falta > 0:
                    bloco = f.read(min(1 << 20, falta))
                    if not bloco:
                        break
                    self.wfile.write(bloco)
                    falta -= len(bloco)
            except (BrokenPipeError, ConnectionResetError):
                pass

    def do_HEAD(self):
        if not self.autorizado(): return
        try:
            return self.head_seguro()
        except (ValueError, FileNotFoundError):
            return self.erro(404, "não encontrado")

    def head_seguro(self):
        p, _ = self.partes()
        if p[:1] == ["projetos"] and len(p) >= 4 and p[2] == "midia":
            return self.servir_midia(p[1], "/".join(p[3:]))
        return self.statico()

    # ---------- POST / PUT ----------
    def do_POST(self):
        if not self.autorizado(True): return
        p, q = self.partes()
        try:
            if p == ["api", "projetos"]:
                d = self.corpo_json()
                if "importar" in d:           # projeto completo vindo de um JSON exportado
                    proj = validar(d["importar"])
                    pid = slug(proj.get("id") or proj.get("nome") or "projeto")
                    base, n = pid, 2
                    with TRAVA:
                        while os.path.lexists(os.path.join(DADOS, pid)):
                            pid, n = f"{base}_{n}", n + 1
                        proj["id"] = pid
                        gravar_projeto(pid, proj, "importado")
                    return self.json_out(proj, 201)
                with TRAVA:
                    proj = novo_projeto(d.get("nome", "Novo projeto"), d.get("fps", 24), d.get("descricao", ""))
                return self.json_out(proj, 201)
            if len(p) == 4 and p[:2] == ["api", "projetos"] and p[3] == "midia":
                return self.receber_midia(p[2], q)
            if len(p) == 5 and p[:2] == ["api", "projetos"] and p[3] == "restaurar":
                pid, nome = p[2], p[4]
                if not re.fullmatch(r"[A-Za-z0-9_-]+\.json", nome): raise ValueError("nome inválido")
                with TRAVA:
                    with open(seguro(pasta_projeto(pid), "historico", nome), encoding="utf-8") as f:
                        velho = json.load(f)
                    atual = ler_projeto(pid)
                    velho["revisao"] = int(atual.get("revisao", 0)) + 1
                    velho["atualizado"] = agora()
                    velho.setdefault("eventos", []).append(
                        {"quando": agora(), "autor": "", "acao": "cópia restaurada", "detalhe": nome})
                    gravar_projeto(pid, velho, "antes_de_restaurar")
                return self.json_out(velho)
        except FileNotFoundError:
            return self.erro(404, "não encontrado")
        except (ValueError, KeyError, TypeError, OverflowError, RecursionError) as e:
            return self.erro(400, str(e))
        return self.erro(404, "rota desconhecida")

    def receber_midia(self, pid, q):
        pasta = seguro(pasta_projeto(pid), "midia")
        ler_projeto(pid)
        os.makedirs(pasta, exist_ok=True)
        nome = nome_arquivo_seguro((q.get("nome") or ["video.mp4"])[0])
        base, ext = os.path.splitext(nome)
        if ext not in EXT_VIDEO or reservado(nome):
            raise ValueError("extensão de vídeo não permitida")
        falta = self.tamanho(MAX_VIDEO)
        tmp = None
        try:
            with tempfile.NamedTemporaryFile(dir=pasta, delete=False) as f:
                tmp = f.name
                while falta:
                    bloco = self.rfile.read(min(1 << 20, falta))
                    if not bloco: raise ValueError("envio interrompido")
                    f.write(bloco)
                    falta -= len(bloco)
            with open(tmp, "rb") as f:
                h = f.read(32)
            if not ((ext in {".mp4", ".mov", ".m4v"} and h[4:8] in (b"ftyp", b"moov", b"mdat", b"wide")) or
                    (ext in {".webm", ".mkv"} and h.startswith(b"\x1a\x45\xdf\xa3")) or
                    (ext in {".ogg", ".ogv"} and h.startswith(b"OggS")) or
                    (ext == ".avi" and h[:4] == b"RIFF" and h[8:12] == b"AVI ")):
                raise ValueError("assinatura de vídeo inválida")
            with TRAVA:
                n = 2
                while os.path.lexists(seguro(pasta, nome)):
                    nome, n = f"{base}_{n}{ext}", n + 1
                os.replace(tmp, seguro(pasta, nome))
            return self.json_out({"arquivo": nome}, 201)
        finally:
            if tmp and os.path.exists(tmp): os.unlink(tmp)

    def do_PUT(self):
        if not self.autorizado(True): return
        p, _ = self.partes()
        if len(p) == 3 and p[:2] == ["api", "projetos"]:
            pid = p[2]
            try:
                d = self.corpo_json()
                with TRAVA:
                    atual = ler_projeto(pid)
                    if int(d.get("revisao", 0)) != int(atual.get("revisao", 0)):
                        return self.json_out({"erro": "conflito", "atual": atual}, 409)
                    d["id"] = pid
                    d["revisao"] = int(atual.get("revisao", 0)) + 1
                    d["atualizado"] = agora()
                    gravar_projeto(pid, d, d.pop("_motivo", "salvar"))
                return self.json_out({"revisao": d["revisao"], "atualizado": d["atualizado"]})
            except FileNotFoundError:
                return self.erro(404, "projeto não existe")
            except (ValueError, TypeError, OverflowError, RecursionError) as e:
                return self.erro(400, str(e))
        return self.erro(404, "rota desconhecida")


def main():
    global DADOS
    ap = argparse.ArgumentParser(description="Painel de Revisão Audiovisual (servidor local)")
    ap.add_argument("--porta", type=int, default=8765)
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--dados", default=DADOS, help="pasta onde ficam os projetos")
    ap.add_argument("--sem-navegador", action="store_true")
    a = ap.parse_args()
    if a.host != "127.0.0.1": ap.error("somente 127.0.0.1 é permitido")
    DADOS = os.path.realpath(a.dados)
    os.makedirs(DADOS, exist_ok=True)
    try:
        srv = ThreadingHTTPServer((a.host, a.porta), Painel)
    except OSError as e:
        ocupada = e.errno == errno.EADDRINUSE or getattr(e, 'winerror', None) == 10048
        if getattr(e, 'winerror', None) == 10013:
            try:
                with socket.socket() as s:
                    s.settimeout(0.5)
                    ocupada = s.connect_ex((a.host, a.porta)) == 0
            except Exception:
                ocupada = False
        if ocupada:
            print(f"A porta {a.porta} está ocupada. Use outra porta com --porta 9000.", file=sys.stderr)
            print(f"Port {a.porta} is in use. Choose another port with --porta 9000.", file=sys.stderr)
            return 1
        raise
    url = f"http://{'127.0.0.1' if a.host in ('0.0.0.0', '') else a.host}:{a.porta}/"
    print(f"Painel de Revisão rodando em {url}")
    print(f"Projetos em: {DADOS}")
    print("Para encerrar, feche esta janela ou aperte Ctrl+C.")
    if not a.sem_navegador:
        threading.Timer(0.8, lambda: webbrowser.open(url)).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\nEncerrado.")


if __name__ == "__main__":
    sys.exit(main())
