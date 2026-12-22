"""Build the review ZIP from a dedicated, already installed Horizon bundle."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import sys
import zipfile

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
PROJECT = 'dados/project_horizon'
ARCHIVE_NAME = 'project-horizon-demo-cc-by-4.0.zip'
VIDEOS = [f'h{i:02d}-v{v}.mp4' for i in range(1, 4) for v in (1, 2)]
EXPORTS = ('project-horizon.json', 'project-horizon-comentarios.json', 'project-horizon-pauta.md')


def local_path(base, name):
    path = base / name
    if path.resolve(strict=True) != path:
        raise ValueError(f'Links or redirected paths are not allowed: {name}')
    return path


def payload(bundle):
    names = [f'{PROJECT}/projeto.json']
    names += [f'{PROJECT}/midia/{name}' for name in VIDEOS]
    history = local_path(bundle, f'{PROJECT}/historico')
    snapshots = sorted(p.name for p in history.iterdir()
                       if re.fullmatch(r'\d{8}-\d{6}-\d{6}_(montagem_e_notas|revisao_ab)\.json', p.name))
    if len(snapshots) != 2:
        raise ValueError('Expected two Horizon snapshots')
    names += [f'{PROJECT}/historico/{name}' for name in snapshots]
    names += [f'exportacoes/{name}' for name in EXPORTS]
    project = json.loads(local_path(bundle, names[0]).read_text(encoding='utf-8'))
    if (project['id'], project['nome'], project['revisao']) != ('project_horizon', 'Project Horizon', 3):
        raise ValueError('Input is not the expected Horizon demo')
    if sorted(m['arquivo'] for m in project['midias']) != VIDEOS or len(project['comentarios']) != 21 or len(project['vereditos']) != 6:
        raise ValueError('Unexpected media, comments, or verdicts')
    return [(name, local_path(bundle, name)) for name in names] + [
        ('README.md', HERE / 'USAGE.md'), ('LICENSE', ROOT / 'LICENSE'),
        ('LICENSE-MEDIA.md', HERE / 'LICENSE-MEDIA.md'),
    ]


def build(bundle, output):
    files = payload(bundle)
    with zipfile.ZipFile(output, 'x', compression=zipfile.ZIP_DEFLATED) as archive:
        manifest = []
        for name, source in sorted(files):
            data = source.read_bytes()
            archive.writestr(zipfile.ZipInfo(name), data,
                             compress_type=zipfile.ZIP_STORED if name.endswith('.mp4') else zipfile.ZIP_DEFLATED)
            manifest.append(f'{hashlib.sha256(data).hexdigest()}  {name}')
        archive.writestr(zipfile.ZipInfo('SHA256SUMS.txt'), '\n'.join(manifest) + '\n')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('bundle', type=Path, help='dedicated folder containing dados/ and exportacoes/')
    parser.add_argument('destination', type=Path, help='existing output directory outside the repository')
    args = parser.parse_args()
    bundle = args.bundle.resolve(strict=True)
    destination = args.destination.resolve(strict=True)
    for folder in (bundle, destination):
        if folder == ROOT or ROOT in folder.parents or not folder.is_dir():
            parser.error('use directories outside the repository')
    output = destination / ARCHIVE_NAME
    build(bundle, output)
    print(output)


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, KeyError, zipfile.BadZipFile) as error:
        sys.exit(f'Project Horizon: {error}')
