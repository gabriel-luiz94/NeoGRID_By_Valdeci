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
  - codigo/familia + sufixo por operacao: `PR` -> `PR_I` (Instalando),
    `PR_E` (Existente/Manter), `PR_R` (Removendo), `PR_S` (Substituindo);
    opcao **Simbolo solto** usa o bloco sem sufixo em qualquer operacao;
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
