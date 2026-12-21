"""Install the six local renders into an isolated Director Review Board project."""
import argparse
import http.client
import json
import os
from pathlib import Path
import sys
import tempfile
import threading
from urllib.parse import urlencode


ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
import servidor


ID = 'project_horizon'
FPS = 24
CREATED = '2026-01-12T10:00:00+00:00'
REVIEWED = '2026-01-13T16:00:00+00:00'
SCENES = (
    ('H01 — The Approach', 'Escala orbital', 'Travelling pelo limbo',
     ('Leitura da órbita', 'Aproximação', 'Encontro com o limbo'), (3.0, 7.0), (2.5, 6.0)),
    ('H02 — The Crossing', 'Travessia em risco', 'Corredor de leitura',
     ('Entrada no campo', 'Desvio de primeiro plano', 'Saída do campo'), (3.0, 6.8), (3.0, 7.0)),
    ('H03 — The Arrival', 'Descida contemplativa', 'Pouso na luz quente',
     ('Aproximação à plataforma', 'Descida final', 'Toque e poeira'), (4.0, 8.25), (3.3, 6.2)),
)

# Seconds, priority, status, category, and a direction note for the loaded version.
NOTES = (
    ((1.5,'Baixa','Aprovado','Câmera / enquadramento','A nave pequena à esquerda estabelece a escala do planeta antes de disputar a atenção com o flare.'),
     (4.5,'Alta','Corrigido','Câmera / enquadramento','A silhueta ainda se perde no plano aberto. Na próxima versão, aproximar a câmera sem esconder o horizonte do planeta.'),
     (6.5,'Média','Aberto','Cenário','Quebrar as faixas mais uniformes de nuvens para sugerir circulação entre camadas.'),
     (8.5,'Baixa','Não será feito','Elogio','Preservar o pequeno satélite como contraponto; não acrescentar texto sobre ele.')),
    ((1.5,'Média','Aprovado','Personagem / modelo','A cabine ciano e as duas emissões identificam a nave mesmo no contraluz.'),
     (4.5,'Baixa','Aprovado','Câmera / enquadramento','O tracking mantém a nave legível sem soltar o planeta do lado direito.'),
     (7.5,'Alta','Em correção','Câmera / enquadramento','Ao sobrepor a nave ao bordo iluminado, reduzir um pouco o flare para segurar contraste na ponta da asa.')),
    ((1.25,'Média','Aprovado','Cenário','A rocha escura no canto superior cria profundidade sem cobrir a rota inicial.'),
     (4.5,'Crítica','Corrigido','Câmera / enquadramento','O bloco central compete com a nave durante o desvio; abrir uma faixa de leitura na versão seguinte.'),
     (5.75,'Alta','Aberto','Áudio / fala','Testar um pouco mais de ataque na passagem mais próxima, mantendo a trilha sem impacto literal.'),
     (8.25,'Média','Em correção','Animação / movimento','Suavizar a retomada da inclinação depois que o grande bloco cruza o primeiro plano.')),
    ((1.5,'Baixa','Aprovado','Continuidade','O planeta âmbar no fundo ancora a sequência depois da aproximação orbital.'),
     (4.5,'Alta','Aprovado','Câmera / enquadramento','O corredor mais limpo resolve a leitura do desvio; as rochas laterais ainda dão sensação de velocidade.'),
     (7.75,'Média','Aberto','Cenário','Dar contraste ligeiramente diferente aos dois planos de rochas na saída para reforçar a paralaxe.')),
    ((2.0,'Média','Aprovado','Cenário','As cristas azul-violeta e o sol baixo fazem a plataforma surgir como único destino legível.'),
     (6.75,'Alta','Aprovado','Animação / movimento','O trem aparece na descida final antes do toque; manter essa antecipação mecânica.'),
     (8.25,'Alta','Corrigido','Edição / ritmo','O toque aos 8,25 s deixa pouco tempo para a poeira assentar. Antecipar na segunda versão.'),
     (9.0,'Baixa','Não será feito','Cenário','Manter o terreno sem estruturas extras no fundo para preservar o isolamento da plataforma.')),
    ((3.0,'Média','Aprovado','Cenário','A luz pêssego separa os planos de montanhas e destaca a linha de balizas.'),
     (6.25,'Alta','Aprovado','Animação / movimento','O toque antecipado e a desaceleração permitem ler a pluma de poeira para os dois lados.'),
     (8.0,'Baixa','Aberto','Cenário','Considerar uma leve variação de intensidade nas balizas no plano de repouso.')),
)


class DemoAPI:
    def __init__(self, port):
        self.port = port

    def request(self, method, path, data=None, expected=200):
        conn = http.client.HTTPConnection('127.0.0.1', self.port, timeout=30)
        headers = {'Origin': f'http://127.0.0.1:{self.port}'}
        try:
            if isinstance(data, dict):
                headers['Content-Type'] = 'application/json'
                data = json.dumps(data, ensure_ascii=False).encode()
            if isinstance(data, Path):
                headers.update({'Content-Type': 'video/mp4', 'Content-Length': str(data.stat().st_size)})
                with data.open('rb') as media:
                    conn.request(method, path, media, headers)
            else:
                conn.request(method, path, data, headers)
            result = conn.getresponse()
            body = result.read()
            if result.status != expected:
                raise RuntimeError(f'{method} {path}: HTTP {result.status}, {body[:900]!r}')
            return json.loads(body)
        finally:
            conn.close()


def event(when, action, detail):
    return dict(quando=when, autor='Equipe Horizon', acao=action, detalhe=detail)


def populate(api, source):
    base = Path(servidor.MODELO)
    project = json.loads(base.read_text(encoding='utf-8'))
    project.update(id=ID, nome='Project Horizon', descricao='Demonstração fictícia de direção audiovisual: da órbita à superfície.',
                   criado=CREATED, atualizado=CREATED, autor_padrao='Equipe Horizon',
                   eventos=[event(CREATED, 'projeto criado', 'Montagem das seis versões de demonstração.')])
    collection = '/api/projetos'
    project = api.request('POST', collection, {'importar': project}, expected=201)
    if project['id'] != ID:
        raise RuntimeError(f"Identificador inesperado: {project['id']}")
    route = f'{collection}/{ID}'
    for i, (title, v1, v2, labels, bounds1, bounds2) in enumerate(SCENES, 1):
        for version, decision, bounds in ((1, v1, bounds1), (2, v2, bounds2)):
            key = f'h{i:02d}-v{version}'
            filename = key + '.mp4'
            upload = api.request('POST', route + '/midia?' + urlencode({'nome': filename}),
                                 source / filename, expected=201)
            edges = (0, *bounds, 10)
            project['midias'].append(dict(
                id=key, tipo='corte', titulo=f'{title} · V{version}', grupo=title, versao=version,
                arquivo=upload['arquivo'], fps=FPS, duracao=10, nota=decision, segmentos=[],
                blocos=[dict(nome=label, inicio=begin, fim=end)
                        for label, begin, end in zip(labels, edges, edges[1:])],
            ))
    project['eventos'].append(event(CREATED, 'mídias importadas', 'Três cenas, cada uma com duas versões.'))
    for media, notes in zip(project['midias'], NOTES):
        for i, (t, priority, _, category, note) in enumerate(notes, 1):
            project['comentarios'].append(dict(
                id=f"{media['id']}-nota-{i:02d}", midia=media['id'], t=t, quadro=round(t * FPS),
                tc=f'0:{t:04.1f}', texto=note, categoria=category, prioridade=priority,
                status='Aberto', autor='Equipe Horizon', criado=CREATED, atualizado=CREATED,
                take=None, corrigido_em='', historico=[dict(quando=CREATED, autor='Equipe Horizon',
                                                           acao='criado', mudancas={})],
            ))
    project.update(api.request('PUT', route, dict(project, _motivo='montagem_e_notas')))
    for comment, (_, _, status, _, _) in zip(project['comentarios'], (n for notes in NOTES for n in notes)):
        if status == 'Aberto':
            continue
        changes = {'status': ['Aberto', status]}
        if status == 'Corrigido':
            comment['corrigido_em'] = comment['midia'].replace('-v1', '-v2')
            changes['corrigido_em'] = ['', comment['corrigido_em']]
        comment.update(status=status, atualizado=REVIEWED)
        comment['historico'].append(dict(quando=REVIEWED, autor='Equipe Horizon',
                                         acao='alterado', mudancas=changes))
    for media in project['midias']:
        project['vereditos'][media['id']] = dict(valor='like' if media['versao'] == 2 else 'work',
                                                quando=REVIEWED, autor='Equipe Horizon')
    project['eventos'].append(event(REVIEWED, 'veredito', 'Comparações A/B concluídas; V2 aprovadas para demonstração.'))
    api.request('PUT', route, dict(project, _motivo='revisao_ab'))
    result = api.request('GET', route)
    if len(api.request('GET', route + '/historico')) != 2:
        raise RuntimeError('Duas cópias de histórico esperadas')
    return result


def write_json(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def export(project, directory):
    directory.mkdir()
    write_json(directory / 'project-horizon.json', project)
    keys = ('id', 'titulo', 'tipo', 'grupo', 'versao', 'arquivo', 'fps')
    write_json(directory / 'project-horizon-comentarios.json', dict(
        formato='painel-revisao/comentarios', versao_formato=1, exportado=project['atualizado'],
        projeto={key: project[key] for key in ('id', 'nome', 'fps')},
        midias=[{key: m[key] for key in keys} for m in project['midias']],
        vereditos=project['vereditos'], comentarios=project['comentarios'],
    ))
    lines = ['# Project Horizon — pauta de revisão', '']
    for media in project['midias']:
        verdict = project['vereditos'][media['id']]['valor']
        lines.extend([f"## {media['titulo']}", '', media['nota'],
                      '', 'Veredito: ' + ('Gostei' if verdict == 'like' else 'Precisa de ajustes'), ''])
        for c in project['comentarios']:
            if c['midia'] == media['id']:
                lines.append(f"- **{c['tc']}**, quadro {c['quadro']} · {c['prioridade']} / {c['status']} — {c['texto']}")
        lines.append('')
    (directory / 'project-horizon-pauta.md').write_text('\n'.join(lines), encoding='utf-8')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path, help='diretório de saída usado pelo renderizador')
    out = parser.parse_args().output.resolve(strict=True)
    if out == ROOT or ROOT in out.parents:
        parser.error('use um diretório de saída fora do repositório')
    media = out / 'midias'
    expected = [media / f'h{scene:02d}-v{version}.mp4' for scene in range(1, 4) for version in (1, 2)]
    if any(os.path.lexists(out / part) for part in ('dados', 'exportacoes', 'instalado')):
        parser.error('dados ou exportações já existem; use uma nova pasta de saída')
    if media.resolve() != media or not all(path.resolve() == path and path.is_file() for path in expected):
        parser.error('coloque os seis MP4 regulares em midias/, sem links ou junções')
    destination = out / 'instalado'
    with tempfile.TemporaryDirectory(prefix='horizon-build-', dir=out) as staging:
        work = Path(staging)
        servidor.DADOS = str((work / 'dados').resolve())
        with servidor.ThreadingHTTPServer(('127.0.0.1', 0), servidor.Painel) as httpd:
            worker = threading.Thread(target=httpd.serve_forever)
            worker.start()
            try:
                project = populate(DemoAPI(httpd.server_port), media)
            finally:
                httpd.shutdown()
                worker.join()
        export(project, work / 'exportacoes')
        # Claim an empty directory exclusively before moving any staged output.
        destination.mkdir()
        (work / 'dados').rename(destination / 'dados')
        (work / 'exportacoes').rename(destination / 'exportacoes')
    print(f"{project['nome']}: {len(project['midias'])} clipes, "
          f"{len(project['comentarios'])} notas, revisão {project['revisao']} -> {destination / 'dados'}")


if __name__ == '__main__':
    try:
        main()
    except (OSError, RuntimeError, ValueError) as error:
        sys.exit(f'Project Horizon: {error}')
