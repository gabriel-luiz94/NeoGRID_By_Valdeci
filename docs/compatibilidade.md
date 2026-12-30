# Compatibilidade DWG / DXF / XLSX e saídas do NeoCAD

Levantamento feito com arquivos reais do projeto **Brejão** (`9101568564` e `9101568572`)
e com os testes automatizados (`npm run test:js`).

## 1. DWG

- A abertura de `.dwg` no app desktop usa conversão nativa em Rust com
  `acadrust` (`eproject_convert_dwg`), sem exigir nanoCAD/ODA instalados.
  Se a leitura nativa falhar, o código ainda procura `ODAFileConverter.exe`,
  `TeighaFileConverter.exe` ou `dwg2dxf.exe`.
- O DWG real `NOTA_9101568564_PROJETO.dwg` é **AC1027 (AutoCAD 2013)** e foi
  convertido com sucesso para DXF (`AC1027`), gerando **6.230 entidades** na
  seção `ENTITIES`.
- Depois da conversão, a análise encontrou **93 postes** e **98 trechos**
  (91 MT + 7 BT) no DWG do 8564; no 8572 foram 57 postes e 61 trechos.
- Entidades encontradas no DWG convertido do 8564:
  `LINE` 4.393, `MTEXT` 763, `INSERT` 449, `LWPOLYLINE` 210, `HATCH` 99,
  `CIRCLE` 94, `TEXT` 77, `ATTRIB` 72, `ARC` 32, `SEQEND` 5.
- Limitações identificadas no DWG convertido:
  - `ACAD_TABLE` (24): tabelas do CAD não são desenhadas no visualizador;
  - `VIEWPORT` (5): viewports de layout suportados (recorte do Model dentro da janela, criação/edição no layout e exportação DXF);
  - `OLE2FRAME` (4): objetos OLE ignorados;
  - `DIMENSION` (3): cotas não são recalculadas (apenas referência de leitura).
- O programa exporta **DXF (AC1015 / AutoCAD 2000)** e **DWG binário R2000
  (AC1015)** pelo botão **Gerar** (clique = DXF; seta = menu com DXF/DWG).
  No desktop o DWG é gravado com `acadrust` (`eproject_export_dwg`); se a
  conversão falhar, o DXF continua disponível.

## 2. DXF + XLSX

### DXF do eProject

- `NOTA_9101568564_DXF.dxf`: **AC1021 (AutoCAD 2007)**, 936 entidades na seção
  `ENTITIES`: `MTEXT` 337, `LINE` 170, `LWPOLYLINE` 169, `INSERT` 137,
  `TEXT` 123. Todos os tipos são reconhecidos pelo parser/visualizador.
- O parser também trata `POLYLINE/VERTEX/SEQEND`, `ARC`, `ELLIPSE`,
  `SOLID/TRACE/3DFACE`, `POINT`, `HATCH` (padrões e `SOLID`), `ATTRIB`,
  blocos aninhados, `LTYPE` (inclusive `CERCA`), `VIEWPORT` (layout recortando o Model),
  cores ACI e XDATA `CADSUITE`.
- Resultado da análise (DXF + XLSX): **111 postes**, **126 trechos**
  (116 MT + 10 BT), 84 anotações originais e 42 conversões exatas, 0 erros.
- Observação: comparando com o `projeto_normalizado.json` existente da pasta,
  apenas o rótulo de mapeamento de `MT:P4-P8` diverge (`original` no app atual
  contra `exato` no arquivo); condutor (`CA4`), descrição e metragem (22 m)
  são idênticos. O `resumo` reflete essa única diferença (84/42 contra 83/43).

### XLSX do eProject

- `NOTA_9101568564_EXCEL.xlsx`: 13 abas reconhecidas
  (`Postes`, `Estrutura MT`, `Estrutura BT`, `Ramal de Serviço`, `Uso Mútuo`,
  `Ancoragem`, `Iluminação Pública`, `Proteção`, `Diversos`, `Equipamentos`,
  `Rede MT`, `Rede BT`, `Pontos Geográficos`), sem abas obrigatórias faltando.
- Extraído: 111 postes, 126 linhas de rede (10 sem condutor/operação),
  151 estruturas, 30 equipamentos, UTM zona 24S.

## 3. O que o programa gera

- **DXF final no padrão CadSuite** (`escreverDxf`, AC1015):
  - para o 8564: ~1.017 KB, **1.295 entidades**, XDATA `CADSUITE` presente;
  - round-trip conferido pelo Diagnóstico: **111 postes** e **126 cabos**
    relidos exatamente como esperado;
  - camadas de poste/rede/arrumamento/textos, blocos oficiais, bolhas,
    estruturas, ramais, textos livres (`TEXTOS`), arruamento e agora
    desenhos livres na camada `DESENHO`.
- **Cerca CadSuite** (`CercaService`/`CercaPage`): aba **Cerca** com desenhar, converter linhas e padrao TR/PL/POR; camada `06- CERCADO`, linetype `CERCA` (escala 2.5), blocos `SECC_CERCA`/`ATR_I`, sobras/seccionamentos/aterramentos/porteira e anotacao `ATR-CERCA-<tipo> <fios> <FF|FL>`.
- **Desenho importado preservado**: o DXF final regrava as entidades
  importadas não vinculadas a postes/cabos do projeto (camadas da `LAYER`
  table com cor ACI e linetype originais, estilos usados na `STYLE` table) e
  os MTEXT com quebra (`41`), entrelinha (`44`), attachment (`71`/`72`) e cor
  parcial (`\C<aci>;`).
- **Texto livre / MTEXT**: leitura de MTEXT com `\C<aci>;`, grupos `3+1`,
  `\P`, grupos `{}`; edição inline com duplo clique (Ctrl+Enter confirma, Esc
  cancela), cor parcial ACI por trecho selecionado e desfazer/refazer.
- **Mover tudo arrastando**: postes, cabos, anotações de poste e de cabo
  (originais do DXF ou geradas), textos livres e elementos do desenho são
  movidos clicando e arrastando com **Selecionar** ou **Mover** (`Ctrl+D`).
  O antigo comando/ferramenta "Mover anotação do poste" foi removido.
- **Guia do cabo Existente**: usa a guia antiga do CadSuite — sublinhado
  horizontal sob a descrição (acima da metragem) + diagonal até o meio do
  vão — tanto no desenho quanto no DXF exportado (`GUIA_ANOT`).
- **TRIM**: comando `TRIM`/`CORTAR` (e botão na aba Editar); clique em um
  contorno fechado (retângulo, polilinha fechada ou círculo) e depois nas
  linhas/polilinhas que passam por dentro — só a parte interna é cortada.
- **DAN interativo**: botão `DAN ∠` / comando `DAN` ativa a medição; clique
  em duas linhas ou cabos para ver o arco com `∠ ângulo · deflexão`.
- **Arruamento editável**: as vias e nomes do OSM entram como entidades na
  camada `ARRUAMENTO` (selecionáveis, movíveis, com alças e exclusão) e são
  exportadas uma única vez no DXF.
- **Organizar anotações**: considera anotações de poste e de cabo, evitando
  sobreposição entre elas (e gera as anotações organizadas).
- **Seleção completa**: caixa de seleção e `Ctrl+A` incluem elementos do
  desenho (linhas, polilinhas, círculos, arruamento, textos), não só postes
  e cabos; `Del` exclui, `Ctrl+clique` adiciona/remove entidades.
- **Painel do poste**: campos de estruturas/realocação/barramento/ramais
  aparecem conforme a operação (Instalar mostra só Estruturas + Realocar e
  oculta barramento/ramais), seguindo a lógica da `PostePage` do CadSuite.

## 5. Assistente de IA (OpenCode), MCP e voz

- **Chat de IA** na aba **IA** do painel lateral: usa a API compatível com
  OpenAI do OpenCode (`Base URL` padrão `https://opencode.ai/inference/openai/v1`,
  modelo e API key configuráveis em "Configurar OpenCode").
- **Ferramentas locais** (function calling): analisar projeto, listar
  postes/cabos/pendências, obter/selecionar postes, atualizar um ou vários
  postes em lote (`atualizar_postes`) trocando estruturas (manter/instalar/
  remover/realocar), operação, tipo, altura, rotação, barramento e ramais,
  aplicar estruturas sugeridas, atualizar cabos, exportar DXF/JSON. As
  alterações entram no histórico (desfazer/refazer).
- **MCP (cliente)**: configure servidores em JSON, aceitando lista simples ou
  o formato do OpenCode (`mcp.servers` / `mcp`):
  - **remoto (HTTP Streamable)**: `{ "nome": "...", "url": "https://.../mcp", "headers": {...} }` — faz `initialize`/`tools/list`/`tools/call`, com sessão (`Mcp-Session-Id`), `MCP-Protocol-Version` e respostas JSON ou SSE;
  - **local (stdio)**: `{ "nome": "...", "command": "npx", "args": [...], "env": {...} }` — no app desktop o comando Rust `eproject_mcp_stdio` executa `initialize` + chamada e lê as respostas; no navegador/preview só MCP remoto funciona.
  - As ferramentas MCP descobertas são prefixadas (`mcp__<servidor>__<ferramenta>`) e enviadas junto com as locais; cabeçalhos/chaves ficam apenas no armazenamento local do app.
- **Microfone**: botão ao lado do campo de mensagem usa a Web Speech API
  (`SpeechRecognition`/`webkitSpeechRecognition`, pt-BR, resultados
  interinos) para ditar a mensagem. Se o ambiente (WebView/rede) não suportar
  reconhecimento de voz, o app avisa e o campo continua digitável.
- **Hachura do POSTE_DT_I**: modelo e DXF exportado com hachura `JIS_WOOD`
  (compatível com o CadSuite).
- **JSON normalizado** (`projetoParaJson`): inclui `resumo`, `postes`,
  `trechos`, `textos`, `problemas`, `camadasOrigem` e a nova lista
  `desenhoUsuario` com as entidades criadas no editor.
- **Cálculo de esforço** (motor Rust `neogrid-calculo`): saída JSON própria,
  com visualização em overlay (`CS_CALCULO_VISUAL` / `CS_POSTE_EDITANDO`)
  que não é gravada no DXF.

## 4. Desenho e interface no estilo CAD

- Ferramentas novas no próprio NeoGrid:
  **Linha** (L), **Polilinha** (Shift+L), **Retângulo**,
  **Círculo**, **Arco** e **Texto** já existente (T), com cor ACI selecionável,
  snap/grade/orto, pré-visualização com medidas e crosshair.
- As entidades criadas ficam na camada `DESENHO`, são selecionáveis,
  movíveis por arrasto, editáveis por grips, giráveis (Ctrl+E), copiáveis
  (Ctrl+C/Ctrl+V) e excluíveis (Del), com undo/redo.
- **Novo desenho** (botão no topo/estado vazio ou comando `NOVO`) abre um
  projeto vazio para montar postes, cabos e geometria do zero e exportar DXF.
- Ribbon agrupada com legendas (Desenho, Editar, Rede e anotação, Visualizar,
  Ferramentas), barra de status com coordenadas X/Y, toggles SNAP/GRADE/ORTO e
  escala, linha de comando e modais de **Guia rápido** (F1) e **Diagnóstico**.

## 6. Cerca: anotacao movel e biblioteca de blocos

- **Anotacao da cerca**: a bolha, os dois textos e a linha guia da anotacao
  `ATR-CERCA-*` formam um grupo (`cercaAnot`). Arrastar qualquer membro
  (Selecionar/Mover ou grip) move bolha+textos e recalcula a guia ligando a
  borda da bolha a ancora fixa no ponto original da cerca; vale para
  **Desenhar cerca**, **Converter** e para cercas geradas pelo padrao
  TR/PL/POR, com undo/redo e exportacao DXF.
- **Biblioteca de blocos** (botao **Blocos** na aba Projeto):
  - importa um **DXF** e lista todos os blocos (inclusive vazios), com
    **preview** em canvas e ponto de insercao marcado;
  - escolhe a **escala** por bloco ou global (numerica, padrao **1:1**, aceita
    `1:50`, `0.02`, `50:1`), embute a geometria nos dados do usuario (nao
    depende mais do DXF externo);
  - codigo/familia + sufixo por operacao, igual ao CadSuite: `PR` -> `PR_I`
    (Instalando/Substituindo/Realocando), `PR_E` (Existente/Manter), `PR_R`
    (Removendo); opcao **Simbolo solto** usa o bloco sem sufixo em qualquer
    operacao;
  - **automacao por codigo de estrutura**: as estruturas dos postes
    (Instalar/Manter/Remover/Realocar) resolvem para o bloco correspondente
    e sao desenhadas sobre o poste e exportadas como `INSERT` no DXF; os
    campos de estruturas sugerem os codigos/familias do usuario;
  - **precedencia**: blocos do usuario prevalecem sobre os padroes CadSuite
    (mesmo nome ou mesma familia/variante); os blocos originais de DWG/DXF
    importados continuam dinamicos no projeto (`blocosOriginais`);
  - **persistencia**: JSON em `%LOCALAPPDATA%\NeoGrid\blocos\blocos-usuario.json`
    (comandos Tauri `eproject_blocks_load` / `eproject_blocks_save`); no modo
    web/preview usa `localStorage`;
  - **exportacao**: JSON com padroes CadSuite + usuario e DXF com as
    definicoes de blocos (`escreverDxfBlocos`), alem de o DXF final do
    projeto incluir os blocos do usuario usados nos postes/estruturas.

## 7. Layout e calculo de esforco por poste (vao regulador por poste)

- **LAYOUT**: o comando/ribbon passou a listar os layouts de papel do
  proprio arquivo do projeto (`S.dxfRes.layouts`) e as abas ja abertas,
  alem do botao **Escolher outro DXF/DWG**; nao lista mais o `Model` como se
  fosse layout. `LAYOUT nome` troca para a aba existente e `LAYOUT ABRIR`
  forca a escolha de um DXF/DWG externo. Arquivo so com Model avisa para
  usar **FUNDO** em vez de inserir nada.
- **Calculo de esforco por poste** (`porPoste` no payload do motor Rust
  `neogrid-calculo`, botao **Por poste** na aba Calculo e comando
  `CALCULOPOSTE`/`PORPOSTE`/`VRCALC`/`VAOREGULADOR`):
  - primeiro clique marca o **poste alvo** do calculo; os cliques seguintes
    adicionam os postes que formam o **vao regulador**;
  - o Rust monta o caminho de MT (Dijkstra por comprimento entre os postes
    clicados, como o *Tramo por postes* do CadSuite), calcula VR/VR5 pelo
    mesmo motor (`calcular_vao_regulador`), aplica o VR5 como vao dos
    lances do caminho e devolve o resultado focado no poste alvo;
  - o desenho mostra o alvo, os postes do vao e o caminho em destaque nas
    camadas temporarias (`CS_CALCULO_VISUAL`/`CS_POSTE_EDITANDO`, nao vao
    para o DXF); Backspace/Delete/U remove o ultimo poste, Enter conclui e
    Esc cancela. O calculo normal da rede inteira continua em **Calcular**.

## 8. Sidebar contextual, busca global e cards (poste/cabo)

- **Sidebar contextual**: o painel lateral fica oculto por padrão e aparece
  quando um poste, cabo, texto ou elemento do desenho é selecionado (abrindo
  o card em Detalhes). O botão no canto direito do canvas abre os painéis
  (Pendências, Postes, Cabos, IA) manualmente; ao limpar a seleção o painel
  volta a recolher. A aba isolada de Cálculo foi removida.
- **Cálculo de esforço no card do poste**: ao selecionar um poste, o card
  mostra a seção **Cálculo de esforço** com área (urbana/rural), visualização
  e ângulos, botões **Calcular esforço** (rede toda), **Vão regulador por
  poste** (clique nos postes do vão; alvo já é o poste selecionado),
  **Concluir**, **JSON** e **Limpar**, além de R (daN), Deq (daN), VR5,
  estrutura/norma, papel, tramos e divergências/avisos daquele poste.
- **Busca no desenho** (`epBuscaGlobal`, Ctrl+K): campo no topo do NeoCAD que
  sugere postes (P12, barramento, código, estruturas) e cabos (MT:P1-P2,
  descrição, condutor) conforme digita. Setas navegam, Enter/clique escolhe,
  seleciona o item e dá zoom/centraliza no desenho.
- **Card de cabo estilo CadSuite**: o card do cabo foi simplificado para
  **Cabo do vão** com Rede, Operação, Cabo (descrição com sugestões do
  catálogo/lista), Remover (quando Realocando/Substituindo), Metragem com
  botão **Usar distância entre postes**, escala da anotação e os dados do
  eProject (condutor, fases, mapeamento, anotação original) em um bloco
  recolhível. O modal de edição de cabo segue o mesmo layout.

## 9. Blocos (explodir/atributos/onde usar), viewport ativo, seleção múltipla, régua MTEXT e padronização

- **Explodir bloco**: com um `INSERT` selecionado (Model ou layout), use o
  botão **Explodir bloco** no card, o botão **Explodir** da aba Editar ou o
  comando **EXPLODIR** (`EXPLODE`). O bloco é substituído por elementos
  independentes (LWPOLYLINE/LINE, CIRCLE, POINT, TEXT/MTEXT, HATCH),
  preservando camada, cor, linetype e os atributos como textos; a ação entra
  no histórico (Ctrl+Z desfaz).
- **Atributos ATTRIB**: o leitor DXF associa os `ATTRIB` que seguem um
  `INSERT` até o `SEQEND` (`ent.atributos` com `tag`, `valor`, `primIdx`). Os
  valores são desenhados como textos do bloco (invisíveis só aparecem com o
  bloco selecionado) e editáveis no card **Atributos do bloco**; ao exportar,
  os textos com o novo valor vão para o DXF.
- **Onde usar (blocos do usuário)**: cada bloco guarda `operacoes` e
  `contextos` (Instalando, Removendo, Existente, Realocando, Substituindo;
  Poste, Estrutura, Cabo, Cerca, Desenho livre). A biblioteca mostra o resumo
  e o botão **Onde usar** para configurar e salvar no JSON da biblioteca. O
  sufixo `_I/_E/_R/_S` define a operação padrão (ex.: `ATR_I` = Instalando +
  Cerca) e o resolvedor só devolve o bloco nas operações permitidas. A
  importação de DXF já permite escolher as operações por bloco.
- **Viewport ativo**: no layout, **duplo clique** dentro de um viewport
  ativa a vista do Model (borda tracejada e aviso). Arraste para deslocar
  `cx/cy` (pan), a roda do mouse altera `alturaModelo` com zoom no ponto do
  cursor (mantendo a escala papel/Model) e duplo clique ou **Esc** saem.
- **Mover seleção múltipla**: caixa de seleção ou Ctrl+clique selecionam
  postes, cabos, textos livres e entidades do desenho (blocos, linhas, MTEXT
  etc.). Arrastar qualquer item selecionado move todos juntos: postes e
  cabos presos a eles via `moverPostesComBase`, entidades DXF por translação
  preservando os originais (undo/redo) e textos livres por deslocamento de
  `x/y`. O status bar mostra a quantidade de itens selecionados.
- **Régua de largura do MTEXT**: além do MTEXT livre, o MTEXT importado
  selecionado mostra a caixa tracejada e a régua com alças nas duas pontas;
  arrastar altera `boxW` (largura da caixa no DXF, grupo 41) com prévia,
  registro no histórico e campo **Largura da caixa (m)** sincronizado.
- **Padronização do eProject** (`PADRONIZAR` / `NORMALIZAR`, botão
  **Padronizar...**): modal com prévia e opções para (1) cabos — descrições
  pelo catálogo CadSuite via `descricaoFinal`, operação normalizada, descrição
  de retirada e metragem mínima pela distância entre postes; (2) estruturas —
  códigos canônicos do catálogo, `B1..B4` → `B1-MT..B4-MT`, sem duplicatas e
  flags de realocação coerentes; (3) anotações — volta ao padrão CadSuite
  (`anotacaoOriginal=false`, escala 1, posição automática) e reorganiza com
  `organizarAnotacoes`. Tudo é aplicado em uma única transação (Ctrl+Z).

## 8. Perfil global, georreferenciamento por poste, calculo vetorial e novos recursos

- **Abas Pendências/Postes/Cabos removidas da sidebar**: a lista de postes/cabos
  continua no card de detalhes e na busca global; o painel lateral ficou com
  **Detalhes** e **IA**.
- **Barra lateral de acoes rapidas**: barra vertical somente com icones no
  canto esquerdo do canvas. O usuario escolhe as acoes e a ordem em
  **Personalizar barra de acoes** (botao de engrenagem no fim da barra ou
  modal aberto pelo proprio botao). O tooltip mostra o titulo e o atalho.
  Configuracao em `localStorage` (`neogrid_eproject_barra_acoes_v1`).
- **Atalhos**: `Ctrl+D` = Mover e `Ctrl+E` = Rotacionar sao os padroes; a
  barra de acoes usa o mesmo roteamento de acoes dos atalhos.
- **Biblioteca de blocos**: botao **Restaurar padrao** com confirmacao inline
  remove os blocos adicionados pelo usuario e mantem os blocos padrao do
  perfil/CadSuite.
- **Chamada de blocos por estrutura**: o perfil global traz regras de chamada
  (`padrao`, `modo`, `familia`, `operacoes`). Ex.: `ATRINT-EQ` -> familia
  `ATR`; `PR`, `PR-*`, `PR ...` e `... PR` -> familia `PR`. As variantes
  `_I` (Instalando/Substituindo/Realocando), `_E` (Existente/Manter) e `_R`
  (Removendo) sao escolhidas pela operacao. Os blocos `ATR_*` e `PR_*`
  acompanham o padrao CadSuite (geometria extraida do `MODELO-CADSUITE.dxf`).
- **Perfil global do NeoCAD (botoes na aba Projeto)**: configuracao global do app, nao
  por projeto, com perfis oficiais embutidos no codigo (`PERFIS_EMBUTIDOS`,
  atualmente **Neoenergia**). O editor visual cobre Geral, Blocos e regras,
  Anotacoes (com preview em canvas), Cabos (padronizacao do usuario), Cards e
  acoes/funcoes personalizadas e Exportar (JSON e codigo JS para embutir em
  outro build/projeto). Alteracoes ficam em rascunho local ate exportar; ha
  botao para restaurar o padrao embutido.
- **Anotacoes configuraveis pelo perfil**: guia, bolha, rotulo, codigo,
  estruturas, barramento, ramais, realocacao, riscos, escala e altura do texto
  para poste e cabo. O padrao Neoenergia mantem o comportamento atual.
- **Cards do poste/cabo**: modo minimalista (menos ruido visual, secao de
  anotacao recolhida), campos adicionais (texto/numero/select/checkbox) e
  botoes/funcoes extras definidos no perfil; valores ficam em `extras` do
  poste/trecho e entram no undo/redo.
- **Georreferenciamento por poste**: **Georreferenciar** pede para clicar em
  um poste do desenho, usa o ponto dele como ancora geodesica e abre o modal
  com o poste; o modal aceita UTM (E/N) ou **graus decimais** (latitude/
  longitude, convertidas via SIRGAS2000/WGS84 para UTM).
- **Padronizacao**: inclui a opcao **Blocos**; somente aliases/mapeamentos
  explicitos do perfil alteram INSERTs (desconhecidos ficam intactos).
  **Minha padronizacao** cria regras a partir dos cabos do DXF/XLSX
  importado (rede + condutor + fases) e salva no perfil global para reuso.
- **Textos**: `TEXT` do DXF e convertido para `MTEXT` (caixa automatica,
  `boxW=0`, alinhamento convertido). A barra flutuante de propriedades do
  MTEXT ganhou largura ajustavel (alca lateral, largura salva localmente) e a
  regua de largura continua disponivel para todo MTEXT selecionado.
- **Layouts**: o leitor combina entidades do espaco de papel que ficam em
  `BLOCKS` e em `ENTITIES` (`67=1` + owner `*Paper_Space*`), preserva layouts
  vazios e ordena pelo grupo 71 (validado no `MODELO.dxf`: `A0`..`A4`,
  `BLOCOS`, `FOLHAS DE IMPRESSÃO` e vazios).
- **Desempenho de viewports**: o conteudo de cada viewport e renderizado em
  canvas offscreen e reaproveitado por cache LRU enquanto viewport/modelo/
  historico/escala nao mudam; o redraw do layout apenas compoe os bitmaps.
- **Calculo vetorial e automatico**: o motor Rust passou a serializar
  `forcas` (nome, angulo, forca, descricao), rotacao sugerida,
  `deltaRotacao`, `rotacaoAproveita`, `precisaRotacionar`, `esforcoAtual` e
  `recDt/recCirc/recFibra`. O card do poste desenha o diagrama vetorial SVG
  (forcas, resultante R, rumo, phi, Deq, zona) e o canvas mostra as setas no
  poste selecionado. **Calcular automaticamente** usa o poste selecionado e
  os postes vizinhos ligados por cabos como vao regulador, mantendo **Escolher
  vao manualmente** e **Rede toda** como opcoes avancadas.

## 9. Ajustes visuais do canvas, barra de acoes e perfil na aba Projeto

- **Perfil na aba Projeto**: removida a aba separada `Perfil` do ribbon; os
  botoes **Editar perfil** e **Exportar codigo** agora ficam no grupo de
  perfil da aba **Projeto** (com a legenda `Perfil: Neoenergia`).
- **Canvas limpo**: removidos o chip de selecao/instrucoes (`epSelectionBar`)
  e a bolha da **Legenda** no canto superior esquerdo do desenho.
- **Barra de acoes reposicionavel**: no modal de personalizacao da barra
  (engrenagem) agora e possivel fixa-la em **Esquerda**, **Direita**, **Topo**
  ou **Base**; a posicao fica salva em `localStorage`
  (`neogrid_eproject_barra_posicao_v1`). Quando fica na base, a linha de
  comando e os controles sobem automaticamente.
- **Sem sobreposicao na linha de comando**: o historico e a lista de
  sugestoes reservam espaco real (`--ep-cmd-reserve`) e os controles de mapa,
  a barra de zoom (botoes +/-, enquadrar) e a barra de acoes ficam sempre
  acima deles. O empilhamento inferior ficou: status bar, abas de layout,
  linha de comando, controles de mapa e zoom.

## 10. Calculo de esforco mais limpo e camada temporaria movel

- **Editando Px no topo**: o texto `EDITANDO Px` e o anel magenta sobre o
  poste sairam do desenho; agora aparece um badge/bullet compacto no topo do
  canvas (`Editando P2`), mantendo a area do poste livre.
- **Camada temporaria menos poluida**: com um poste selecionado, somente ele
  mostra texto/detalhe do calculo no desenho; os demais postes ficam com um
  anel colorido compacto. Os rotulos do calculo ficam menores e abaixo das
  anotacoes/postes na ordem de desenho, evitando cobrir textos do projeto.
- **Rotulos do calculo arrastaveis**: textos da camada temporaria (vao, poste,
  direcao e angulo) podem ser arrastados com o mouse no Model; o deslocamento
  fica em `S.calculo.offsets` (somente em memoria, nao vai para DXF/XDATA).
  Cliques sobre anotacoes/textos do projeto continuam pertencendo a anotacao.
- **Fluxo do calculo**: o card do poste mostra primeiro as acoes principais
  (**Calcular automaticamente** e **Escolher vao manualmente**) e o resultado
  vetorial; opcoes de area/visualizacao/angulos/vetor, **Rede toda**, JSON e
  Limpar ficam em **Opcoes e acoes avancadas**. Uma dica no card orienta a
  arrastar os rotulos da camada temporaria.

## 11. Assistente IA como agente autonomo (criar/alterar/remover)

O assistente do NeoCAD agora executa acoes de edicao no projeto via
ferramentas (cada edicao entra no historico Ctrl+Z):

- **Contexto/posicionamento**: `obter_contexto_tela` devolve centro da tela em
  coordenadas do mundo, zoom, espaco ativo, selecao e contagens; ferramentas
  de criacao aceitam `posicao="centro_tela"`, `[x,y]` ou `relativo_a` + `dx/dy`.
- **Postes**: `criar_poste`, `remover_postes`, `mover_postes`, alem do ja
  existente `atualizar_poste`/`atualizar_postes` (propriedades e estruturas).
- **Cabos**: `criar_cabo`, `remover_cabos`, alem de `atualizar_cabo`.
- **Textos**: `criar_texto`, `listar_textos`, `atualizar_texto`, `remover_textos`.
- **Geometria livre**: `criar_entidade` (linha, polilinha, retangulo, circulo,
  arco), `listar_desenho`, `remover_entidades_desenho`.
- **Selecao e acoes**: `selecionar_postes`, `selecionar_cabos`, `limpar_selecao`,
  `remover_selecao`, `calcular_esforco` (auto por poste ou rede toda),
  `limpar_calculo`, `padronizar_projeto`, `organizar_anotacoes`,
  `enquadrar_desenho`, `definir_ferramenta`, `desfazer`, `refazer`,
  `listar_estruturas` e `listar_camadas`.
- O loop de ferramentas foi ampliado para ate 24 passos e o prompt do sistema
  orienta o modelo a executar sem pedir permissao e encadear varias chamadas.
  Exemplo: "crie um poste no centro da tela" cria o poste via `criar_poste`.

## 12. Entrada de voz do assistente (melhorias de reconhecimento)

- A escuta agora continua ativa mesmo com pausas: quando o reconhecedor do
  WebView encerra sozinho (`onend`) ou devolve `no-speech`/`aborted`, o app
  reinicia automaticamente enquanto o microfone estiver ligado.
- `maxAlternatives = 5` com escolha da alternativa de maior confiança e
  concatenacao sem duplicar frases finalizadas/interinas.
- Erros fatais (`not-allowed`, `service-not-allowed`, `audio-capture`) param a
  escuta com mensagem clara; erro de rede e avisado uma vez e tenta novamente.
- O botao do microfone continua indicando gravacao; parar manualmente limpa o
  timer de reinicio e interrompe o reconhecedor.

## 13. Arruamento OSM sem linhas internas nos cruzamentos

- O buffer de cada via OSM (`bufferLinha`) continua gerando o corredor
  individual; antes da materializacao/exportacao os corredores passam por
  `unirPoligonos` em `arruamento.js`.
- A uniao quebra as arestas nos cruzamentos, descarta trechos internos a
  outros corredores e arestas coincidentes, e costura o contorno externo em
  aneis fechados simplificados (pontos colineares removidos).
- Resultado: continuacoes colineares viram um unico retangulo, cruzamentos e
  juncoes em T/4 vias viram um contorno unico sem as linhas diagonais/divisorias
  no meio; vias desconectadas continuam como contornos separados.
- `arruamento.vias` mantem a contagem de ways OSM e `arruamento.contornos`
  informa quantos contornos dissolvidos foram gerados. Para aplicar em um
  arruamento ja existente, gere novamente pelo botao Arruamento.

## 14. Card do poste: editar numero, modo minimalista e estruturas

- O cabecalho do poste ganhou o botao **Editar** ao lado de `Px`, abrindo o modal
  **Editar numero do ponto**; ao salvar, o numero e validado como unico, os
  cabos ligados (`origem`/`destino`) e a selecao/calculo sao atualizados e a
  alteracao entra no historico (Ctrl+Z).
- Removidas as pilulas de metadados do poste (codigo/tipo/altura/esforco/X/Y)
  e os textos auxiliares da secao **Operacao** (acao prevista e descricao
  longa), deixando a secao minimalista com os botoes Instalar/Manter/Remover/
  Substituir. A descricao do tipo de poste tambem saiu do card.
- A secao **Dimensionamento** ganhou mais padding interno (12-14px); o campo de
  rotacao ficou compacto (apenas -15 / input / +15, largura reduzida).
- **Estruturas** redesenhadas: titulos claros por grupo (`Estrutura instalando`,
  `Estrutura mantendo`, `Estrutura removendo`, `Realocar estrutura`,
  `Realocar a retirar`), placeholders indicando o grupo (ex.: `Adicionar
  estrutura instalando (ex.: N3, N4)…`), chips e input mais espacados.
- **Realocar** virou subbloco (`ep-struct-sub`) dentro da estrutura principal
  (instalando, ou removendo/manter quando e a principal disponivel), e
  **Realocar a retirar** fica como subbloco de **Estrutura removendo**.

## 15. Paleta do NeoCAD alinhada ao NeoGrid

- `eproject.css` deixou de usar a paleta azul/ciano fixa e passou a consumir os
  tokens do tema global do NeoGrid (`--bg`, `--surface`, `--surface-2`,
  `--surface-3`, `--surface-hover`, `--text`, `--text-2`, `--muted`, `--border`,
  `--accent`, `--accent-2`, `--accent-ink`, `--accent-text`, `--success`,
  `--warning`, `--danger`, `--layer-inst`).
- Fundos translúcidos e bordas usam `color-mix(in srgb, var(...) N%, transparent)`,
  acompanhando automaticamente os temas escuro/claro e o destaque neutro.
- Botoes primarios e abas ativas usam o gradiente neutro `--accent-2 -> --accent`,
  assim como o NeoGrid.
- O canvas usa `#0b0b0d` no fundo escuro e `#f3f3f4` no fundo claro, e os
  destaques de UI no canvas (reguas, grips, selecao, marquee) seguem o destaque
  neutro `#d9d9de` no escuro e `#1f1f23` no claro.

## 16. Catálogo de cabos na padronização e substituição em lote

- "Minha padronização de cabos" agora lista o catálogo da rede (MT/BT) em um
  seletor por linha, agrupado em **Compatíveis com NF** (conforme o faseamento
  do DXF) e **Outros cabos da rede**. Alterar as fases reorganiza o seletor e
  recalcula a sugestão automática; só cabos do catálogo são aceitos ao salvar.
- Novo botão **Substituir cabos em lote** na aba Desenho abre um modal que lista
  todos os cabos do projeto com ID, rede, operação, condutor, faseamento (DXF),
  descrição atual e novo cabo do catálogo.
- Filtros por rede, operação, faseamento e busca textual; marcar filtrados,
  desmarcar, sugerir equivalentes e aplicar um cabo do catálogo a todos os
  marcados da mesma rede.
- a substituição atualiza `descricao`, `fases` (quando ajustado), marca
  `mapeamento = "manual"`, limpa avisos de condutor e entra no histórico de
  edição (desfazer/refazer).

## 17. Ancoragem da rede BT nos blocos dos postes (padrão CadSuite)

- Novo módulo `ancoragem.js` replica o `PosteCadService.PontosDeAncoragem` /
  `AncoragemMaisProxima`: a MT continua ligando no centro do poste e a BT liga
  nos pontos de ancoragem do bloco.
- Pontos candidatos: se o bloco tem `POINT`s (caso do `POSTE_R_I`, com dois
  anéis e o externo usado), usa só os do anel externo; senão usa o meio das
  pontas do lado mais longo da caixa do bloco, ignorando linhas diagonais
  (como o X de remoção) quando há geometria alinhada aos eixos. Os pontos são
  transformados por posição, rotação e escala do poste.
- Escolha da âncora: criação interativa usa a âncora mais próxima do clique em
  cada poste; criação por IA/lote e importação XLSX-only usam a âncora mais
  próxima do centro do outro poste; ao mover/rotacionar/editar o poste, as
  pontas BT são reancoradas para a âncora mais próxima da ponta antiga
  (mantendo o lado).
- Pontas ajustadas manualmente (aparar, estender, offset) são preservadas.
- As pontas ancoradas são gravadas em `inicio`/`fim` e exportadas na linha e na
  XDATA `P1X/P1Y/P2X/P2Y`, mantendo compatibilidade com o CadSuite. A metragem
  BT do vão continua entre os centros dos postes.
- O template `POSTE_R_I` voltou a carregar os 16 `POINT`s (8 externos usados
  para ancoragem) e o desenho do bloco ignora primitivas `point`.
- Atualização: ver seção 26 — a ancoragem BT passou a usar sempre o ponto do
  meio (centro) do poste.

## 18. Equivalencia de cabos com a tabela do sistema (Bitola de Rede MT/BT)

- `catalogo.js` passou a cobrir os codigos das abas `Bitola de Rede MT` (35) e
  `Bitola de Rede BT` (19) da planilha `system_tables.xlsx`, alem da
  `Bitola de Ramal de Servico` (mesmos codigos multiplex).
- A equivalencia agora e resolvida por rede e por fases, usando a aba `Fases`
  (o `N` e neutro e nao conta como fase: `AN`=1, `ABN`=2, `ABCN`=3).
- Equivalencias diretas MT: `CAA2/0`, `CAA4/0`, `CAA 336,4`, `CA4/0`, `P35`,
  `P70`, `185` e `SP185` (ambos protegido 185 -> `3xA185P(7,94)-13,8kV`).
- Equivalencias MT por fase: `CAA4`, `CAA1/0`, `CCN16` (1 fase -> `1x...`;
  2/3 fases -> `3x...`).
- Equivalencias BT diretas: `M16` -> `RAMA25`, `M25` -> `RAMA25`, `M35` ->
  `PB35`, `M70` -> `PB70`, `M120(70)` -> `PB120`, `AM025M` -> `RAMA25`,
  `AM035T` -> `PB35`.
- Equivalencias BT por fase: `CA4`, `CA2`, `AN004` (1F/2F/3F -> `1x/2x/3x`);
  `CA1/0` e `CA4/0` somente 3F (`3xA1/0(1/0)` / `3xA4/0(4/0)`), ficando 1F/2F
  sem equivalente.
- Codigos sem equivalente no catalogo continuam com a anotacao original e
  aviso informativo; descricoes da planilha tambem sao reconhecidas como
  aliases dos codigos.

## 19. Exportacao DXF/DWG: HATCH dos blocos POSTE_DT_I

- O HATCH de padrao `JIS_WOOD` dentro da definicao do bloco `POSTE_DT_I`
  agora e escrito com o mesmo formato do CadSuite: flag de contorno
  `92=7` (externo + polilinha + derivado), contorno fechado (`73=1`) e
  coordenadas com 6 casas decimais (sem arredondar o contorno a 3 casas).
- HATCH de bloco sai sem `62=0` (ByBlock), como no DXF original do CadSuite.
- O hatch SOLID do ponto do poste tambem usa `92=7` e coordenadas com
  precisao de 6 casas.
- Corrigido tambem o contorno de ilhas: o primeiro laco e externo (`92=7`)
  e os demais nao levam o bit externo (`92=6`).

## 20. Reconstrucao do desenho a partir do JSON normalizado

- `projetoParaJson` exporta o schema `neogrid-projeto-v1` com todos os campos
  necessarios para reconstruir o desenho: postes (inclui escala, guid,
  anotacoes, equipamentos e extras), trechos completos, textos, camadas/ltDefs
  de origem, problemas, avisos e as entidades do usuario (`desenhoUsuario`)
  com suas primitivas completas.
- `projetoDeJson(entrada)` aceita o objeto ou o texto JSON e reconstroi o
  projeto/desenho: postes, cabos MT/BT (reancorados), textos e desenho do
  usuario. Retorna um projeto com os mesmos metodos do `analisar`.
- Nesta etapa a reconstrucao e somente de desenho (Model): layouts, viewports
  e objetos de papel do JSON sao ignorados (o JSON guarda apenas o resumo dos
  layouts). A exportacao DXF/DWG a partir do projeto reconstruido nao gera
  LAYOUT nem VIEWPORT.
- No modal **Novo projeto** foi adicionado o cartao **JSON** para escolher um
  JSON normalizado e reconstruir o desenho em uma nova aba. O seletor de
  arquivo do app desktop aceita `kind = "json"`.

## 21. Criar cabo: escolher o cabo antes de desenhar

- Ao clicar em **Cabo MT**/**Cabo BT**, usar o atalho (`C`/`B`) ou os comandos
  `CABOMT`/`CABOBT`/`CABO` sem postes, o editor abre primeiro o modal
  **Criar cabo MT/BT** para definir a **operacao**, o **cabo** (com sugestoes
  do catalogo da rede), o **cabo a remover** (quando Realocando/Substituindo)
  e a **escala da anotacao**.
- Somente depois de confirmar o cabo a ferramenta entra em modo de desenho:
  clique no poste de origem e no destino. O cabo ja nasce com a operacao e a
  descricao escolhidas, e a ferramenta continua ativa para lancar outros vaos
  com o mesmo cabo; clicar de novo no botao/atalho reabre o modal para trocar.
- O `criarCaboEditor(rede, origem, destino, refs, dados)` aceita essa
  configuracao como 5o parametro; sem ela mantem o comportamento antigo
  (operacao Instalando e condutor padrao da rede). A barra de status e o HUD
  mostram o cabo/operacao ativos durante o desenho.
- Comandos com postes (`CABOMT P1 P2` / `CABO BT P1 P2`) continuam criando
  direto, reaproveitando a ultima configuracao escolhida para a rede quando
  existir.

## 22. Lista de cabos com multipla selecao, desancorar rede e mudar coordenada

- O modal **Criar cabo MT/BT** trocou o campo com `datalist` por um seletor
  proprio: busca no catalogo, lista rolavel com tags de fases/tencao, chips dos
  selecionados (com `−`/`+` de quantidade) e opcao de adicionar cabo
  personalizado. E possivel marcar **varios cabos** (inclusive repetir o mesmo
  cabo com `+` para varias redes iguais) e todos sao lancados no mesmo vao ao
  clicar origem/destino (varias redes MT ou BT no mesmo poste). A lista lateral
  **Cabos** tambem ficou mais legivel, com trecho/rede/operacao/metragem no
  topo, descricao em destaque e metadados abaixo.
- **Botao direito no poste**: o menu de contexto lista **Desancorar rede**
  para cada ponta de cabo ligada ao poste. Ao escolher uma, o editor entra em
  modo de reancoragem: o proximo clique em um ponto de ancoragem (BT, bolinhas
  verdes) ou em outro poste (MT/BT) move aquela ponta, podendo trocar o ponto
  de ancoragem no mesmo poste ou levar o cabo para outro poste; `Esc` cancela.
- Em poste com operacao **Substituir**, o ponto de coordenada e sempre o ponto
  preto no centro do poste. O menu de contexto (no poste ou no bloco livre)
  traz **Trocar poste da coordenada**, que troca as posicoes dos blocos:
  normalmente o instalando fica na coordenada e o removendo livre; ao trocar,
  o removendo vai para o ponto de coordenada e o instalando vai para o lugar
  livre. O bloco que nao esta na coordenada pode ser arrastado livremente. A
  acao fica no historico (desfazer/refazer).
- Cabos ligados a poste em **Substituir** seguem a funcao do bloco:
  Instalando, Realocando, Existente e Substituindo conectam no bloco
  instalando (mesmo se ele estiver no lugar livre); somente cabos **Removendo**
  conectam no bloco removendo (MT no centro; BT nas ancoras do bloco).
- Cabos BT importados do eProject tem as pontas encaixadas na ancora mais
  proxima do bloco mesmo quando o DXF original desenha a linha afastada do
  simbolo do poste; a MT importada usa sempre o centro do poste (pontas
  manuais de aparar/estender/offset continuam preservadas).

## 23. Estruturas do poste com rotacao e posicao proprias (ATR, CFU etc.)

- As estruturas resolvidas para bloco (ex.: `ATRINT-EQ` -> `ATR_I`) agora sao
  desenhadas com transformacao propria por estrutura, guardada em
  `p.extras.estruturas[CHAVE] = { rot, dx, dy }` (angulo proprio em graus e
  deslocamento no referencial local do poste). A rotacao efetiva e
  `rotacao do poste + rot`, e o deslocamento acompanha a rotacao do poste.
- No desenho, clicar no simbolo da estrutura seleciona **somente aquela
  estrutura** (pick pelos tracos reais do bloco, nao pela caixa do poste);
  arrastar move o offset local; `Ctrl+E` gira no mouse/roda como nos demais
  elementos; o botao direito oferece **Girar +15° / -15°**, **Rotacionar no
  desenho (Ctrl+E)**, **Restaurar posicao/rotacao padrao** e **Selecionar
  poste**. O card lateral da estrutura tambem edita rotacao, X/Y e restaurar.
- Girar o poste continua girando o conjunto todo (poste + todas as estruturas),
  pois a rotacao da estrutura e relativa ao poste.
- Exportacao DXF: o INSERT de cada estrutura sai com posicao e rotacao
  efetivas, e a XDATA `ESTRUTURAS_TRANSFORM` do poste guarda os offsets para
  round-trip no NeoGrid; `analise`/JSON/snapshot preservam `p.extras`.

## 24. Mapeamento de blocos e acessorios ATR/PR (CadSuite x NeoCAD)

- **Poste**: `POSTE_DT_*`, `POSTE_R_*`, `POSTE_FV_*`, com sufixo pela operacao
  `_I` (Instalando/Substituindo), `_E` (Existente/Manter) e `_R`
  (Removendo). Em `Substituir` o bloco instalado usa `_I` e o removido usa
  `_R` separadamente.
- **Acessorios ATR/PR** (equivalente ao `PosteCadService.BlocosAcessorios`
  do CadSuite): a estrutura e reconhecida como acessorio quando comeca com
  `ATR` (`ATRINT-EQ`, `ATREXT-BT`, `ATR`...) ou quando e `PR`, comeca com
  `PR-`/`PR ` ou termina com ` PR` (`CE2 PR`). Para cada campo:
  - `Estruturas` principal do poste: `_I` em Instalar/Substituir, `_E` em
    Manter/Existente, `_R` em Remover;
  - `Estrutura instalar` / `Realocar estrutura`: `_I`;
  - `Estrutura remover` / `Realocar a retirar`: `_R`.
  Os blocos padrao sao `ATR_I/ATR_E/ATR_R` e `PR_I/PR_E/PR_R` (o CadSuite
  nao possui `_S`; em Substituindo usa `_I` para instaladas e `_R` para
  retiradas). As geometrias em `blocos-acessorios-template.js` foram
  extraidas do `MODELO-CADSUITE.dxf`; `ATR_E` e `PR_E` sao visualmente
  distintos de `ATR_I`/`PR_I`.
- **NeoCAD**: a resolucao usa as regras do perfil + regras de acessorio
  equivalentes; a ordem de deduplicacao segue o CadSuite (estruturas
  principais primeiro). Blocos do usuario com o mesmo nome/familia continuam
  tendo precedencia sobre os padroes CadSuite.

## 25. Mover estilo CAD e Deslocar poste no bloco livre (Substituir)

- **Mover (CAD)**: ao ativar a ferramenta Mover (`Ctrl+D`, botão Mover ou
  comando `MOVER`) com uma seleção existente, o foco vai para a linha de
  comando. Digitar uma distância em metros (ex.: `10` ou `12,5`) move a
  seleção nessa distância na direção apontada pelo mouse a partir do ponto
  base (centro da seleção por padrão). Digitar uma coordenada `x,y` move o
  ponto base até essa coordenada; quando o projeto está georreferenciado, a
  coordenada é interpretada em UTM e convertida para o desenho. `@dx,dy`
  aplica um deslocamento relativo. `BASE` permite clicar um ponto base no
  desenho e `BASE AUTO` volta ao centro da seleção. O comando `MOVER 10` ou
  `MOVER x,y` já executa a entrada. O deslocamento vale para postes, trechos
  (cabos), textos, entidades do desenho e bloco livre selecionado; o overlay
  mostra a linha/ângulo/distância da direção do mouse.
- **Deslocar poste (Substituir)**: com o botão direito sobre o bloco livre
  (instalando ou removendo) de um poste em `Substituir`, o menu oferece
  **Deslocar poste** em modo interativo no desenho. O overlay acompanha o
  mouse (respeitando snap/orto e mostrando direção e distância): cada clique
  no desenho aplica uma direção, move o bloco livre até o ponto clicado e cria
  uma seta (haste + ponta) e um MTEXT com a metragem em vermelho (ACI 1) na
  camada `DESENHO`. Várias direções podem ser clicadas em sequência; Enter,
  duplo clique ou botão direito conclui e Esc sai do modo. As entidades ficam
  no desenho do usuário, entram no undo/redo, no JSON e na exportação DXF; o
  Mover normal (arrastar ou mover numérico) não cria setas nem MTEXT.

## 26. Ancoragem BT no ponto do meio, desancorar pelo cabo e realce no menu

- A rede **BT** agora ancora sempre no **ponto do meio** (centro/inserção) do
  poste, como a MT: criação interativa, importação DXF/XLSX, sincronização,
  rotação/deslocamento e reancoragem usam o centro do bloco correspondente
  (instalando ou removendo em `Substituir`). As bolinhas verdes de criação e
  reancoragem BT ficam no ponto central do poste. Pontas ajustadas
  manualmente (aparar, estender, offset) continuam preservadas; reancorar uma
  ponta limpa a marca manual daquele lado para voltar a seguir o centro.
- **Botão direito no cabo**: além do menu do poste, o cabo tem **Desancorar
  rede · P<origem>** e **Desancorar rede · P<destino>**, permitindo escolher
  diretamente de qual poste soltar a ponta e, no clique seguinte, reancorar no
  ponto do meio do poste de destino. `Esc` cancela.
- **Realce do cabo no menu**: passar o mouse (ou focar pelo teclado) sobre uma
  opção **Desancorar rede** — no menu do poste ou do cabo — destaca o cabo
  correspondente em azul no desenho, mesmo que ele esteja selecionado. Ao
  sair da opção, o cabo volta à cor normal/selecionada.

## 27. Base de fundo: postes, equipamentos, rótulos legíveis e cópia

- A base de fundo agora carrega também a camada **Instalações/Equipamentos**
  (`inst`), não só postes, BT e MT. Cada equipamento recebe número
  (`NU_INSTALA`/`NU_INSTALACAO_MT_ID`), placa (`DE_PLACA`), tipo
  (`TIPO_INSTA`) e vínculo com o poste (`NU_PG_ID`), herdando o barramento do
  poste vinculado quando existir.
- No desenho, a base segue a **mesma aparência do mapa operacional**: linhas
  MT/MT nas cores do mapa (rosa/verde-água), postes em âmbar (bloco CadSuite
  DT/R/FV, ou retângulo simples quando não há bloco), equipamentos em violeta
  (religadora quadrada, trafo triangular, chave em traço, ponto redondo) e
  rótulos em **texto com contorno** (sem caixas), como no mapa operacional:
  poste em âmbar com número/barramento; equipamento claro com tipo/placa ou
  número.
- O botão **Rótulos** na barra do mapa (`#epBtnBaseRotulos`, com o texto
  visível) abre o painel de rótulos da base de fundo:
  - chave geral **Mostrar rótulos da base** (`#epBaseRotulos`) desliga só os
    textos, mantendo símbolos e linhas;
  - **Postes**: Nº do poste, Barramento, Tipo, Material, Altura (m),
    Esforço (daN) e Ângulo;
  - **Equipamentos**: Tipo/sigla, Nº do equipamento, Placa, Barramento,
    Potência (kVA), Poste vinculado e Ângulo;
  - botão **Restaurar padrão** (Poste: Nº + Barramento; Equipamento:
    Tipo/sigla + Placa).
  Cada campo marcado vira uma linha do rótulo (valores numéricos recebem
  unidade: `12 m`, `600 daN`, `30°`, `75 kVA`). As escolhas são salvas junto
  com as demais opções do mapa e valem para a base operacional e para a base
  capturada do mapa.
- **Botão direito** sobre um poste/equipamento da base (inclusive sobre o
  rótulo) abre opções para copiar: nº do equipamento, placa do equipamento,
  nº do barramento, nº do poste. O HUD também mostra os dados ao passar o
  mouse. A base é redesenhada quando os dados ou a vista mudam.

## 28. Base capturada do mapa operacional: fundo manipulável e atribuir postes

- **Capturar área no Mapa operacional**: na aba **Projeto** do mapa, depois de
  marcar a área (Retângulo ou Polígono), o botão **Enviar para o NeoCAD** lê
  postes, equipamentos (`inst`), BT e MT da área (mesmo camadas que estejam
  ocultas no mapa) e envia tudo para o NeoCAD/eProject. Se não houver projeto
  aberto, um novo desenho é criado e nomeado "Área do mapa"; a vista é
  enquadrada na base recebida.
- **Fundo manipulável**: a área capturada vira `baseCapturada` do projeto
  (coordenadas locais em metros, com georreferência preservada). Ela usa a
  mesma aparência da base operacional (linhas BT/MT, postes, equipamentos,
  rótulos com contorno) e tem controle próprio **Base capturada** na barra do
  mapa (`#epBaseCapOn`), compartilhando opacidade e a chave **Rótulos**. Ao
  receber, se o projeto já tem georreferenciamento, a base entra alinhada pelo
  UTM; se não tem, fica centralizada na vista.
- **Mover base** (aba Visualizar/Mapa e medição ou comando `MOVERBASE`):
  arraste no desenho para deslocar a base toda em tempo real; Enter, duplo
  clique, botão direito ou Esc encerram. O movimento entra no histórico
  (Desfazer/Refazer). A base também pode ser girada/escalada pelo alinhamento
  de postes.
- **Atribuir poste** (comando `ATRIBUIRPOSTE`): clique em um poste da base
  capturada e depois no poste correspondente do desenho. Cada par ajusta a
  base imediatamente: **1 par** desloca (translação); **2 ou mais pares**
  resolvem por mínimos quadrados a semelhança completa (translação + rotação +
  escala uniforme), casando a base desatualizada ao desenho. Os pares ficam
  marcados, podem ser refeitos e são salvos no JSON do projeto junto com a
  base. O menu do botão direito sobre um poste da base capturada também oferece
  **Atribuir poste da base...**. Enter, duplo clique ou botão direito concluem;
  Esc sai. `REMOVERBASE` remove a base capturada (undo restaura).
