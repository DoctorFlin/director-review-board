# Project Horizon — ready-to-open demo / demonstração pronta

## English

1. Extract `project-horizon-demo-cc-by-4.0.zip` into a **new folder**, separate from your existing DRB projects.
2. From your installed DRB directory, run:
   `python servidor.py --dados "PATH TO EXTRACTED FOLDER/dados" --porta 8765 --sem-navegador`.
   Replace the placeholder with the absolute path, keep the quotes, and use `python3` if that is your Python command.
3. Open [Project Horizon](http://127.0.0.1:8765/#/p/project_horizon/comparar?a=h01-v1&b=h01-v2).
   In **Comparar**, select the two versions of the same shot. Click **Histórico** to inspect the two snapshots.
   If the port is already in use, choose a different one in both the command and browser URL.

The archive includes six MP4s, 21 review notes, six verdicts, two snapshots and example JSON and Markdown exports.
Do not import the exported JSON as a substitute for the included data directory: the JSON alone does not carry the media or snapshots.
The package uses your existing DRB and browser; no Node.js, FFmpeg or separate Chromium installation is needed.

## Português

1. Extraia `project-horizon-demo-cc-by-4.0.zip` em uma **pasta nova**, separada dos seus projetos DRB existentes.
2. Na pasta do DRB instalado, execute:
   `python servidor.py --dados "CAMINHO DA PASTA EXTRAÍDA/dados" --porta 8765 --sem-navegador`.
   Substitua o exemplo pelo caminho absoluto, mantenha as aspas e use `python3` se esse for o comando disponível.
3. Abra [Project Horizon](http://127.0.0.1:8765/#/p/project_horizon/comparar?a=h01-v1&b=h01-v2).
   Em **Comparar**, selecione as duas versões da mesma cena. Use **Histórico** para consultar as duas cópias.
   Se a porta estiver ocupada, escolha outra no comando e no endereço do navegador.

O pacote inclui seis MP4s, 21 notas, seis vereditos, duas cópias históricas e exemplos de exportação JSON e Markdown.
Não use o JSON exportado em substituição à pasta de dados: ele não contém as mídias nem as cópias históricas.
Use o DRB e o navegador já instalados; não é preciso instalar Node.js, FFmpeg ou Chromium à parte.

## Provenance and integrity / Origem e integridade

All footage, geometry, textures, animation and sound were generated locally for this fictional demo.
There are no external footage, samples, fonts embedded in the videos, or personal project data.
The toolchain binaries are not redistributed. The separate MIT notice applies to the Director Review Board software. For the media terms and credit, see [LICENSE-MEDIA.md](LICENSE-MEDIA.md).

Todas as imagens, geometrias, texturas, animações e sons foram gerados localmente para esta demonstração fictícia.
Não há imagens, amostras ou fontes externas embutidas nos vídeos, nem dados de projetos pessoais.
Os executáveis das ferramentas não são redistribuídos. O aviso MIT separado aplica-se ao software Director Review Board. Para os termos e o crédito da mídia, consulte [LICENSE-MEDIA.md](LICENSE-MEDIA.md).

`SHA256SUMS.txt` lists every payload file except itself / lista todos os arquivos, exceto o próprio manifesto.
