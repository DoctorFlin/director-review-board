#!/bin/bash
cd "$(dirname "$0")" || exit 1
if ! command -v python3 >/dev/null 2>&1 || ! python3 -c 'import sys; sys.exit(sys.version_info < (3, 8))' >/dev/null 2>&1; then
    echo 'Python 3.8 ou mais novo nao encontrado. Instale Python 3: https://www.python.org/downloads/' >&2
    echo 'Python 3.8 or newer not found. Install Python 3: https://www.python.org/downloads/' >&2
    echo 'Alternativa limitada: abra app/index.html no navegador; exporte seus projetos regularmente.' >&2
    echo 'Limited alternative: open app/index.html in a browser and export projects regularly.' >&2
    exit 1
fi
python3 servidor.py "$@"
