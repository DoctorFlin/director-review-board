# Director Review Board — Português

![Director Review Board](docs/assets/branding/banner.svg)

Ferramenta de revisão audiovisual local-first para animação e produção de vídeo. Compare cortes lado a lado e gerencie o feedback quadro a quadro, no seu computador, sem conta ou serviço de IA.

[English documentation](README.md)

A interface oferece: o player com −1 e +1 quadro, o botão “Comentar em m:ss.s”, a linha do tempo com os blocos e as marcas vermelhas, os vereditos e a nota da produção. Agora ela funciona para qualquer projeto.

## O que ela faz

- Cria **projetos independentes**, cada um na sua pasta.
- **Importa vídeos** como corte/versão, take ou referência. Versões de um mesmo trecho ficam no mesmo **grupo** e recebem número de versão.
- **Reproduz e navega quadro a quadro.** Você pode usar os botões ou as setas (Shift + seta pula 1 s). A barra mostra o timecode, o número do quadro e o SMPTE, e tem velocidades de 0,25× a 2×.
- **Registra notas presas ao timecode e ao quadro estimado.**
- **Classifica** cada nota por categoria, prioridade e status. As listas são editáveis por projeto.
- **Exporta e importa** as notas em **JSON** e **Markdown**. O Markdown exportado pode ser editado e reimportado. Também aceita uma lista simples, como `- 0:19.1 a espada inverte sem transição`.
- **Preserva o histórico.** Cada nota guarda quem mudou o quê e quando. Notas nunca são apagadas, só arquivadas. Cada salvamento guarda uma cópia do projeto inteiro (até 300), que você pode baixar ou restaurar.
- **Compara versões** lado a lado. Você trava a sincronia no mesmo momento da ação, mesmo que o trecho esteja em tempos diferentes em cada versão. Dá para avançar quadro a quadro nos dois lados, repetir um trecho em loop e comentar em qualquer um deles.
- **Liga cada nota ao take original.** Isso funciona quando o corte tem uma lista de edição (EDL). A nota mostra “take N2_t1 · quadro 43”, e um clique abre o take naquele quadro. Você também pode escolher o take e o quadro à mão.


## Demonstração: Project Horizon

![Comparação simultânea e navegação entre quadros no DRB](docs/assets/demo/project-horizon.gif)

Capturas reais da interface em português, usando exclusivamente o projeto fictício Project Horizon:

[![Comparação A/B de The Arrival](docs/assets/screenshots/comparison.png)](docs/assets/screenshots/comparison.png)

- [Comparação A/B](docs/assets/screenshots/comparison.png)
- [Revisão quadro a quadro](docs/assets/screenshots/frame-review.png)
- [Comentários, prioridades e estados](docs/assets/screenshots/comments.png)
- [Histórico de revisões](docs/assets/screenshots/history.png)
- [Mídias e versões](docs/assets/screenshots/media-versions.png)

Se você já tem o pacote demonstrativo, extraia-o em uma pasta nova e abra os dados isoladamente, seguindo o [guia bilíngue](demos/project-horizon/USAGE.md). Para gerar o projeto com as ferramentas opcionais, veja [Project Horizon](demos/project-horizon/README.md). O ZIP e os vídeos não fazem parte do Git.

## Instalação

Com acesso ao [repositório no GitHub](https://github.com/DoctorFlin/director-review-board), escolha **Code → Download ZIP** e extraia o arquivo, ou clone o repositório:

```sh
git clone https://github.com/DoctorFlin/director-review-board.git
cd director-review-board
```

O arquivo de código-fonte é separado do ZIP demonstrativo opcional do Project Horizon. Execute os comandos abaixo na pasta extraída ou clonada.

A versão mínima declarada é **Python 3.8**; o CI testa atualmente Python 3.10, 3.11, 3.12 e 3.14 em Windows, Linux e macOS. A versão mínima não é atualmente verificada pelo CI. Não há nada para instalar com pip para a aplicação principal. Verifique com `python --version` no Windows ou `python3 --version` no Linux/macOS. Se necessário, instale pelo [python.org](https://www.python.org/downloads/) ou pelo gerenciador de pacotes do sistema. O conversor opcional usa FFprobe para duração e FFmpeg e NumPy para calibração.

- **Windows:** instale pelo site python.org e marque “Add Python to PATH”. Depois dê dois cliques em `iniciar_windows.bat`.
- **macOS:** execute `bash iniciar_mac.command` no terminal ou dê dois cliques em `iniciar_mac.command`. Na primeira vez, pode ser preciso clicar com o botão direito e escolher Abrir.
- **Linux:** rode `bash iniciar_linux.sh` ou `python3 servidor.py`.

O navegador pode abrir automaticamente; caso contrário, acesse `http://127.0.0.1:8765` manualmente. Se a porta estiver ocupada, passe `--porta 9000` ao inicializador (Windows: `iniciar_windows.bat --porta 9000`; Linux/macOS: `python3 servidor.py --porta 9000`) e acesse `http://127.0.0.1:9000`. Mantenha o terminal aberto durante o uso; para encerrar, feche-o.

Opções do servidor:

```
python3 servidor.py --porta 9000          # outra porta
python3 servidor.py --host 127.0.0.1      # acesso exclusivamente local
python3 servidor.py --dados D:/revisoes   # guardar os projetos em outra pasta
python3 servidor.py --sem-navegador
```

Prefira Chrome, Edge ou Firefox. O vídeo precisa estar num formato que o navegador toque, como MP4 (H.264) ou WebM. ProRes e DNxHD precisam ser convertidos antes.

### Sem Python (modo navegador)

Abrir `app/index.html` direto no navegador também funciona. Nesse modo, os projetos ficam guardados no armazenamento local do navegador. Os vídeos não são copiados: a cada sessão, aponte os arquivos em **Mídias → Vincular vídeos**. A validação no servidor e os cabeçalhos HTTP de segurança não se aplicam. Use esse modo só para revisões rápidas e exporte o JSON do projeto com frequência.

## Uso

1. **Criar o projeto:** na tela inicial, preencha o nome e os FPS (24 por padrão).
2. **Importar vídeos** (aba Mídias): escolha os arquivos, o tipo e o grupo, por exemplo “Filme completo” ou “Cena 3”. Os vídeos são copiados para `projetos/<id>/midia/`. Em cada mídia, você edita o título, a versão, a nota da produção e os blocos da linha do tempo (`nome | início | fim`, em segundos).
3. **Ligar o corte aos takes** (opcional, aba Mídias → EDL): cole uma lista com uma linha por trecho, na ordem do corte: `arquivo_do_take quadro_inicial quadro_final rótulo`. Os takes que faltarem são criados, e você pode importar os vídeos deles depois.
4. **Revisar** (aba Revisão): pause, ajuste com −1/+1 e toque em **Comentar em** (ou na tecla C). Escolha a categoria, a prioridade e o status, e salve. Na lista, você muda o status, marca “corrigido em” (a versão que resolveu), edita o texto e vê o histórico de cada nota. Os filtros ficam no topo.
5. **Comparar** (aba Comparar): escolha as versões A e B. Leve cada lado ao mesmo momento da ação e toque em **Travar sincronia**. Depois disso, o lado A comanda os dois. Abaixo de cada player aparecem as notas a até 3 s do ponto.
6. **Exportar e importar** (aba Comentários): exporte em JSON ou Markdown, com todas as notas ou só as filtradas. Na importação, notas que já existem são reconhecidas pelo id e não duplicam. Também dá para mudar o status de várias notas de uma vez.
7. **Histórico** (aba Histórico): mostra o registro de atividades e as cópias salvas, com opções para baixar ou restaurar.
8. **Projeto** (aba Projeto): edita o nome, os FPS, as listas de categorias, prioridades e status, e o seu nome, que é gravado em cada nota. Também exporta o projeto completo em JSON.

Para fazer backup ou levar o projeto para outro computador, copie a pasta `projetos/<id>/` inteira.

## Estrutura

```
servidor.py                         servidor local (só biblioteca padrão)
app/                                interface (HTML, CSS e JS puros)
modelos/projeto_vazio/              modelo vazio de projeto
projetos/<id>/projeto.json          dados do projeto
projetos/<id>/midia/                vídeos
projetos/<id>/historico/            cópias automáticas a cada salvamento
ferramentas/converter_painel_claude.py   converte o painel antigo (artefato do Claude)
```

Para começar um projeto a partir do modelo à mão, copie `modelos/projeto_vazio` para `projetos/<novo_id>`, depois troque `id` e `nome` no `projeto.json`.

### Formato do `projeto.json`

- `midias[]`: `id`, `tipo` (`corte`, `take` ou `referencia`), `titulo`, `grupo`, `versao`, `arquivo` (relativo a `midia/`), `fps`, `duracao`, `data`, `nota`, `blocos[]` (`nome`, `inicio`, `fim`) e `segmentos[]`. Cada segmento tem `inicio` e `fim` no corte, `take`, `take_quadro` (o quadro do take no início do trecho) e `rotulo`.
- `comentarios[]`: `id`, `midia`, `t` (segundos), `quadro`, `tc`, `texto`, `categoria`, `prioridade`, `status`, `autor`, `criado`, `atualizado` e `take` (`midia`, `quadro`, `t`, `auto`). Também tem `corrigido_em`, `historico[]` (`quando`, `autor`, `acao`, `mudancas{campo:[de, para]}`) e, opcionalmente, `arquivado` e `origem`.
- `vereditos{midia: {valor, quando, autor}}`, `eventos[]` (registro de atividades), `categorias[]`, `prioridades[]`, `status[]`.

O quadro é contado a partir de 0, como `floor(t × fps)`. A posição é estimada pelo FPS configurado e pelo tempo do navegador; não garante precisão em vídeos com FPS variável ou timecode drop-frame.


## Segurança e dados privados

Projetos reais ficam em `projetos/`, excluídos do Git. O repositório contém o modelo vazio e as fontes da demonstração, não os vídeos. O servidor aceita somente loopback e origens locais; uploads de vídeo até 2 GiB e JSON até 16 MiB. A assinatura do contêiner é verificada, mas não garante que o vídeo seja decodificável. Não exponha o servidor na internet.

O histórico guarda metadados, não cópias dos vídeos. Não há quota total de disco. Importe apenas arquivos confiáveis e use uma janela de edição por projeto para evitar conflitos. A interface atual está em português.

## Testes e compatibilidade

```sh
python -m unittest discover -s tests -v
```

A matriz do DRB cobre Python 3.10, 3.11, 3.12 e 3.14 no Windows, Linux e macOS. A versão mínima declarada, 3.8, não está na matriz. O pipeline opcional de geração audiovisual foi validado localmente no Windows; a matriz do DRB não valida esse pipeline.

## Licenças e contribuições

O software mantém a [licença MIT](LICENSE). O material audiovisual do Project Horizon está sob [CC BY 4.0](demos/project-horizon/LICENSE-MEDIA.md), efetivada em 21 de dezembro de 2026 pela [DEC-DRB-004-01](docs/audiovisual-license-proposal.md). Crédito: **Project Horizon — DoctorFlin / Director Review Board contributors**. O aviso audiovisual detalha o escopo e as exclusões.

Contribuições: descreva passos de reprodução, sistema operacional e versão do Python; use dados sintéticos e siga as [orientações de segurança](SECURITY.md).
