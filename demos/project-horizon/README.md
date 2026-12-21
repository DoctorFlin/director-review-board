# Project Horizon

Uma nave de reconhecimento segue o arco do amanhecer até uma planície mineral.
A silhueta em delta, a cabine ciano e as duas emissões do motor identificam a mesma
nave nas três cenas. Toda a geometria, textura, animação e trilha foram geradas
para esta demonstração; não há imagens, modelos, amostras de áudio ou mídias externas.

| Cena | V1 | V2 |
| --- | --- | --- |
| H01 — The Approach | Escala e observação: entrada discreta e arco orbital amplo. | Aproximação mais íntima: câmera acompanha a nave em direção ao limbo. |
| H02 — The Crossing | Travessia rápida com inclinação e obstáculos em primeiro plano. | Trajetória mais controlada: rochas laterais abrem um corredor de leitura. |
| H03 — The Arrival | Descida longa sob luz violeta; pouso com pouco tempo para contemplar. | Luz mais quente e toque antecipado, com tempo para a poeira assentar. |

Entrega: seis planos de 10 s, 1280 × 720, 24 fps; H.264 e trilha sintética AAC.
Não há diálogos. A trilha usa apenas síntese de sinais.

## Usar o ZIP / Use the ZIP

Se você já tem o DRB, não precisa renderizar nada. Consulte o [guia bilíngue](USAGE.md)
para abrir a demonstração pronta em um diretório separado. As ferramentas abaixo
são opcionais e só servem para reconstruir os materiais.

If you already have DRB, use the [bilingual guide](USAGE.md) to open the ready-made
demo in a separate data directory. The tools below are only for rebuilding it.

## Reproduzir / Rebuild

Na raiz do repositório, use Node.js 22+ com WebSocket nativo, um Chromium local
(Edge/Chrome/Chromium), FFmpeg com `libx264` e AAC, e Python 3.8+ para a instalação
no DRB. FFprobe é opcional para inspeção. Use executáveis confiáveis; o FFmpeg é
localizado pelo PATH. Não é necessário Pillow, pacote Node/Python, serviço externo
ou acesso à internet.

```powershell
$out = Join-Path $env:TEMP 'Meu Horizon'
$browser = Read-Host 'Caminho absoluto do executável Chromium, Edge ou Chrome'
node demos/project-horizon/render.mjs "$out" "$browser"
python demos/project-horizon/install.py "$out"
python demos/project-horizon/package_demo.py "$out/instalado" "$out"
python servidor.py --dados "$out/instalado/dados" --porta 8765 --sem-navegador
```

Use uma pasta de saída dedicada, fora do repositório, com pasta-pai existente.
O render recusa substituir clipes e o ZIP não substitui um pacote anterior.
Para renderizar só um clipe, passe seu ID (por exemplo `h02-v2`) ao comando Node;
para uma folha de estilo, passe `preview`. Em outros sistemas, adapte os comandos
ao shell; não houve execução de validação em Linux ou macOS.

Abra [o DRB local](http://127.0.0.1:8765/) e selecione **Project Horizon**.
Em **Comparar**, escolha V1 e V2 da mesma cena; use os blocos para saltar entre
batidas narrativas. Links diretos:

- [H01 · V1 × V2](http://127.0.0.1:8765/#/p/project_horizon/comparar?a=h01-v1&b=h01-v2)
- [H02 · V1 × V2](http://127.0.0.1:8765/#/p/project_horizon/comparar?a=h02-v1&b=h02-v2)
- [H03 · V1 × V2](http://127.0.0.1:8765/#/p/project_horizon/comparar?a=h03-v1&b=h03-v2)

O instalador parte do modelo vazio e usa
as rotas reais de importação, envio de mídia e salvamento. Recusa substituir
um projeto existente. Para reconstruir sem apagar nada, use uma nova pasta de saída.
Os MP4 são gerados em `midias/` no diretório de saída e copiados pela API para
`instalado/dados/project_horizon/midia/`. Em `instalado/exportacoes/` ficam o JSON de projeto,
o JSON de comentários compatível com a importação e uma pauta Markdown para leitura.
O JSON não contém os vídeos nem as cópias históricas; a pasta completa do projeto contém ambos.

## Ambiente validado / Tested environment

- Windows, Node.js 26.13.1, Edge 159.0.4402.72, FFmpeg/FFprobe 9.1 e Python 3.15.2.
- O render abre um perfil temporário do Chromium, com depuração em loopback, e
  coloca a aba de geração offline. Os protocolos de entrada do FFmpeg são
  limitados a pipe e arquivo local. Isso não substitui um bloqueio de rede no
  sistema operacional; para isolamento de todo o processo, execute sem rede.
- A reprodução **funcional** mantém as cenas, a duração e o formato com sementes
  fixas, mas não promete arquivos binariamente idênticos. Canvas, codificadores,
  versões do sistema e datas dos registros do DRB podem alterar os bytes. Para
  manter os renders aprovados, use a cópia do ZIP e confira o SHA-256.
- O código e os documentos de software seguem o aviso MIT do repositório. O ZIP
  mantém esse aviso, informa a origem procedural e não inclui executáveis.
