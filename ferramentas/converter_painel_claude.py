#!/usr/bin/env python3
"""Converte o painel de revisão antigo (o artefato do Claude) para o formato do
Painel de Revisão local.

Entradas:
  --cuts        cuts.json do painel antigo (lista de cortes com título, data,
                duração, arquivo, blocos e nota)
  --comentarios export da coleção "comments" (um JSON por linha, com
                id/data/updatedAt; é o que o banco do artefato exporta)
  --vereditos   export da coleção "verdicts" (opcional, mesmo formato)
  --edl         corte=arquivo.txt, pode repetir (opcional). Liga cada trecho
                do corte ao take original, no formato do montar.py:
                arquivo_do_take quadro_inicial quadro_final rótulo
  --takes       pasta com os vídeos dos takes (opcional, para ler duração)
  --nome, --id, --fps, --saida

Exemplo:
  python3 converter_painel_claude.py --cuts cuts.json --comentarios comments.jsonl \
      --vereditos verdicts.jsonl --edl corte1=edl_corte1.txt --nome "Meu filme" \
      --saida ../projetos/meu_filme/projeto.json
"""
import argparse
import datetime as dt
import json
import os
import subprocess


def linhas_json(caminho):
    if not caminho:
        return []
    txt = open(caminho, encoding="utf-8").read().strip()
    if txt.startswith("["):
        return json.loads(txt)
    return [json.loads(l) for l in txt.splitlines() if l.strip()]


def duracao(arq):
    try:
        out = subprocess.run(["ffprobe", "-v", "0", "-show_entries", "format=duration", "-of", "csv=p=0", arq],
                             capture_output=True, text=True, timeout=30).stdout.strip()
        return round(float(out), 3)
    except Exception:
        return 0


def quadro_cinza(arq, n, fps):
    out = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{(n + 0.5) / fps:.4f}", "-i", arq, "-frames:v", "1",
                          "-vf", "scale=96:54", "-f", "rawvideo", "-pix_fmt", "gray", "-"], capture_output=True).stdout
    return out if len(out) == 96 * 54 else None


def calibrar(proj, takes, pasta, fps):
    import numpy as np
    for m in proj["midias"]:
        arq_corte = os.path.join(pasta, m["arquivo"])
        for s in m.get("segmentos", []):
            arq_take = os.path.join(pasta, takes[s["take"]]["arquivo"])
            meio = int((s["fim"] - s["inicio"]) * fps / 2)
            alvo = quadro_cinza(arq_corte, int(round(s["inicio"] * fps)) + meio, fps)
            if alvo is None or not os.path.exists(arq_take):
                continue
            a = np.frombuffer(alvo, np.uint8).astype(int)
            notas = {}
            for d in range(-3, 4):
                b = quadro_cinza(arq_take, s["take_quadro"] + meio + d, fps)
                if b is not None:
                    notas[d] = abs(a - np.frombuffer(b, np.uint8).astype(int)).mean()
            if not notas:
                continue
            d = min(notas, key=notas.get)
            s["calibrado"] = {"desvio_quadros": d, "erro_medio": round(notas[d], 2)}
            if d and notas[d] < notas.get(0, 1e9):
                s["take_quadro"] += d
        print(m["id"], [s.get("calibrado", {}).get("desvio_quadros") for s in m.get("segmentos", [])])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cuts", required=True)
    ap.add_argument("--comentarios", required=True)
    ap.add_argument("--vereditos")
    ap.add_argument("--edl", action="append", default=[])
    ap.add_argument("--takes", help="pasta onde estão os takes (para ler duração)")
    ap.add_argument("--prefixo-takes", default="takes/", help="subpasta dos takes dentro de midia/")
    ap.add_argument("--nome", default="Projeto convertido")
    ap.add_argument("--id", default="")
    ap.add_argument("--descricao", default="")
    ap.add_argument("--fps", type=float, default=24)
    ap.add_argument("--saida", required=True)
    ap.add_argument("--midia", help="pasta midia/ do projeto, para --calibrar")
    ap.add_argument("--calibrar", action="store_true",
                    help="confere quadro a quadro (ffmpeg + numpy) onde cada trecho começa no take; "
                         "corrige desvios de 1 ou 2 quadros que a montagem pode criar")
    a = ap.parse_args()

    base = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    proj = json.load(open(os.path.join(base, "modelos", "projeto_vazio", "projeto.json"), encoding="utf-8"))
    agora = dt.datetime.now(dt.timezone.utc).astimezone().isoformat(timespec="seconds")
    proj.update(id=a.id or os.path.basename(os.path.dirname(os.path.abspath(a.saida))), nome=a.nome,
                descricao=a.descricao, fps=a.fps, criado=agora, atualizado=agora, revisao=1)

    cortes = json.load(open(a.cuts, encoding="utf-8"))
    for i, c in enumerate(cortes, 1):
        t, blocos = 0.0, []
        for b in c.get("blocks", []):
            blocos.append({"nome": b["name"], "inicio": round(t, 3), "fim": round(t + b["len"], 3)})
            t += b["len"]
        proj["midias"].append({"id": c["id"], "tipo": "corte", "titulo": c["title"], "grupo": "Filme completo",
                               "versao": i, "arquivo": c["file"], "fps": a.fps, "duracao": c.get("duration", 0),
                               "data": c.get("date", ""), "nota": c.get("note", ""), "blocos": blocos, "segmentos": []})

    takes = {}
    for par in a.edl:
        corte, arq = par.split("=", 1)
        m = next(x for x in proj["midias"] if x["id"] == corte)
        t, segs = 0.0, []
        for l in open(arq, encoding="utf-8"):
            if not l.strip() or l.lstrip().startswith("#"):
                continue
            f, ini, fim, *rot = l.split()
            ini, fim = int(ini), int(fim)
            nome = os.path.basename(f)
            tid = os.path.splitext(nome)[0]
            if tid not in takes:
                caminho = os.path.join(a.takes, nome) if a.takes else ""
                takes[tid] = {"id": tid, "tipo": "take", "titulo": tid, "grupo": "", "versao": "",
                              "arquivo": a.prefixo_takes + nome, "fps": a.fps,
                              "duracao": duracao(caminho) if caminho and os.path.exists(caminho) else 0,
                              "data": "", "nota": "", "blocos": [], "segmentos": []}
            d = (fim - ini + 1) / a.fps
            segs.append({"inicio": round(t, 3), "fim": round(t + d, 3), "take": tid, "take_arquivo": f,
                         "take_quadro": ini, "take_quadro_final": fim, "rotulo": " ".join(rot)})
            t += d
        m["segmentos"] = segs
        print(f"{corte}: {len(segs)} trechos, {t:.3f} s pela EDL (vídeo: {m['duracao']} s)")
    if a.calibrar and a.midia:
        calibrar(proj, takes, a.midia, a.fps)
    proj["midias"] = sorted(takes.values(), key=lambda x: x["id"]) + proj["midias"]

    def take_em(m, t):
        for s in m.get("segmentos", []):
            if s["inicio"] - 1e-4 <= t < s["fim"] - 1e-4:
                tt = s["take_quadro"] / a.fps + (t - s["inicio"])
                return {"midia": s["take"], "arquivo": s["take_arquivo"], "rotulo": s["rotulo"],
                        "quadro": int(tt * a.fps + 1e-4), "t": round(tt, 3), "auto": True}
        return None

    for x in linhas_json(a.comentarios):
        d = x.get("data", x)
        m = next((y for y in proj["midias"] if y["id"] == d["cut"]), None)
        quando = x.get("updatedAt") or agora
        proj["comentarios"].append({
            "id": x.get("id"), "midia": d["cut"], "t": d["t"], "quadro": int(d["t"] * a.fps + 1e-4),
            "tc": d["tc"], "texto": d["text"], "categoria": "", "prioridade": "", "status": "Aberto",
            "autor": d.get("autor", ""), "criado": quando, "atualizado": quando,
            "take": take_em(m, d["t"]) if m else None, "corrigido_em": "",
            "historico": [{"quando": quando, "autor": d.get("autor", ""), "acao": "criado", "mudancas": {}},
                          {"quando": agora, "autor": "", "acao": "convertido do painel antigo", "mudancas": {}}],
            "origem": {"formato": "painel-claude", "id": x.get("id"), "criado_local": d.get("created"),
                       "quadro_no_painel_antigo": d.get("frame")}})
    proj["comentarios"].sort(key=lambda c: (c["midia"], c["t"]))

    for x in linhas_json(a.vereditos):
        d = x.get("data", x)
        proj["vereditos"][d["cut"]] = {"valor": d["v"], "quando": x.get("updatedAt", ""), "autor": "",
                                       "quando_local": d.get("when")}

    proj["eventos"].append({"quando": agora, "autor": "", "acao": "projeto convertido do painel antigo",
                            "detalhe": f"{len(cortes)} cortes, {len(takes)} takes, {len(proj['comentarios'])} notas, "
                                       f"{len(proj['vereditos'])} vereditos"})
    os.makedirs(os.path.dirname(os.path.abspath(a.saida)), exist_ok=True)
    json.dump(proj, open(a.saida, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    print(f"Gravado {a.saida}: {len(proj['comentarios'])} notas, {len(proj['midias'])} mídias.")


if __name__ == "__main__":
    main()
