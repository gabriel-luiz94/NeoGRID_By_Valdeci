# NeoCAD — baseline de desempenho (Fase 0/1)

Medições feitas na máquina de desenvolvimento, em 2026-12-25. São baseline para
comparar as próximas etapas, não promessas de desempenho em qualquer hardware.

## Abertura de arquivos

| Arquivo | Tamanho | Caminho | Resultado |
|---|---:|---|---|
| `TESTE1.dxf` | 0,1 MB | `lerDxf` síncrono no Node | 32 ms, 3 entidades, 19 primitivas, 8 layouts |
| `MODELO.dxf` | 52,9 MB | `lerDxf` síncrono no Node | 2.635 ms, 3 entidades, 19 primitivas, 8 layouts, heap ~342 MB |
| `MODELO.dxf` | 52,9 MB | `lerDxfAsync` em Web Worker no WebView/Chrome | 3.378 ms, sem erros de console |

O worker elimina o bloqueio da thread da UI na abertura grande. A memória e o
custo de transformar o DXF em entidades continuam sendo o próximo gargalo a
atacar no backend (eventualmente `neogrid-cad`, sem reescrever o app).

## Culling espacial do canvas

Teste sintético com 50.000 entidades distribuídas em uma grade de 250 × 200
células de desenho:

| Medição | Resultado |
|---|---:|
| Construção inicial do índice espacial | 146,5 ms |
| Entidades visíveis no viewport testado | 2 de 50.000 |
| 30 consultas consecutivas com pequenos pans | 0,5 ms no total |

O índice usa `bboxEntidadeMundo`/`BBOX_ENT` e é invalidado pela revisão do
documento. A ordem de desenho original é preservada (`sort` pelo índice da
entidade). Em zoom muito afastado, o código volta a percorrer tudo para evitar
percorrer milhares de células sem ganho.

## Mudanças já aplicadas nesta etapa

- `dxf-worker.js` + `dxf-async.js`: arquivos acima de 512 KB são lidos em Web
  Worker quando disponível, com fallback para leitura síncrona.
- `finalizarImportacao`, `abrirArquivo(fundo)` e `inserirLayoutExterno` usam a
  leitura assíncrona.
- `sequenciaDxf` no canvas: índice espacial por array de entidades, reutilizado
  em redraws e viewports de layout.
- O limite antigo de 6.000 primitivas deixou de ser o comportamento normal:
  agora o teto de segurança é 50.000 por entidade/bloco e qualquer corte ou
  profundidade excessiva gera aviso explícito em `res.avisos`.
- **Seleção fora do fundo rasterizado:** o destaque e os grips passaram para o
  overlay (`desenharDestaquesDxf`). `assinaturaFundo` não muda mais ao trocar a
  seleção, então selecionar outra entidade não redesenha o documento inteiro.
  Os grips mantêm o índice original da entidade, inclusive em seleção múltipla.

## Validação

- `npm run test:js`: 54/54 (inclui culling e bloco com 6.001 primitivas).
- Worker testado com arquivo sintético e com `MODELO.dxf` real, sem erros.
- Seleção testada no navegador: `_bgKey` permanece idêntico ao trocar de
  entidade, grips continuam funcionando e viewports continuam redimensionáveis.
- `node rust/parity/contract-check.js`: contrato/ACL OK.

## Próximas etapas

1. Spike `neogrid-cad` em Rust, com índice espacial e leitura estruturada de
   DXF/DWG, sem depender de egui e sem mudar a interface do NeoGrid.
2. Separação do monólito `index.js` em `cad-core`, `cad-render`, `cad-io`,
   `neoenergia` e `cad-ui`, reaproveitando o núcleo também no módulo Projeto.
3. Evoluir o display list para caminhos em lote (Path2D) e cache de tiles na
   base rasterizada, se o profiling dos arquivos reais apontar ganho.

## Etapa 2 — histórico mais leve (aplicado)

Benchmark com projeto sintético de **1.000 postes + 1.250 trechos + 1.000
entidades de desenho**, 8 edições consecutivas:

| Operação | Antes | Depois |
|---|---:|---:|
| Snapshot do estado editável | 33,76 ms | 14,55 ms |
| Edição completa (`executar`: comparar + registrar) | 100,72 ms | **17,16 ms** |
| Restaurar snapshot no undo (com arrays independentes) | 13,48 ms | 33,19 ms |
| Projeto menor (200/250/200): edição completa | 28,15 ms | **10,33 ms** |

O ganho de ~6× por edição veio de:

- trocar `JSON.stringify(snapshot)` por comparação estrutural (`snapshotsIguais`);
- reutilizar o snapshot do topo do histórico como estado "antes" em vez de
  clonar o projeto inteiro antes e depois de cada edição;
- clone leve de arrays de primitivas com `slice()` e clone recursivo apenas
  para objetos/arrays compostos;
- transações (`iniciarTransacao`) reutilizam o snapshot do topo do histórico
  como ponto de restauração.

O custo maior do restore é intencional: ele clona os arrays restaurados para
que edições posteriores não corrompam snapshots do undo/redo. Em projetos
pequenos/médios o undo continua dentro do mesmo frame.

Novo teste em `tests/eproject.test.mjs` cobre: no-op não cria histórico,
comparação estrutural ignora desenho base e detecta desenho do usuário,
snapshot independente do projeto, cancelar transação restaura o estado e
undo/redo de transação finalizada.

## Etapa 3 — display list compartilhada (aplicado)

Novo módulo `display-list.js` (`obterDisplayListDxf`) e uso em `sequenciaDxf`:

- uma única varredura por revisão/filtros separa:
  - **fundo**: entidades não vinculadas, com índice espacial próprio;
  - **overlay**: entidades vinculadas a poste/cabo, sem varrer o desenho todo
    no redraw de overlay do Model nem nos viewports de layout;
  - **âncoras**: `INSERT` sem vínculo com ponto de inserção válido, usado por
    `desenharAncorasBlocos` sem varrer a lista inteira a cada frame.
- cache por array (`WeakMap`) invalidado por `_desenhoRev`, camadas ocultas,
  filtros, espaço ativo e XDATA CadSuite;
- o índice espacial do fundo agora é construído apenas sobre as entidades
  visíveis/não vinculadas;
- padrões de linetype (`padraoLinetypePx`) ganharam cache por definição, escala
  do linetype e `S.view.scale`, evitando recálculo de tokens/marcadores em cada
  viewport.
- o mesmo display list é compartilhado entre o Model, os viewports de layout e
  o overlay de anotações vinculadas.

Novo teste em `tests/eproject.test.mjs` verifica separação
fundo/overlay/âncoras, reaproveitamento por chave, invalidação explícita e
mudança de filtros, além do culling espacial continuar restrito ao viewport.
Worker, seleção/overlay e viewport foram revalidados no navegador sem erros.

## Etapa 4 - cache offscreen por viewport (aplicado)

Layouts com varios viewports (ex.: `FOLHAS DE IMPRESSAO` do `MODELO.dxf`, com
6 viewports) agora renderizam o conteudo do Model de cada viewport uma unica
vez em um canvas offscreen. O bitmap fica em um cache LRU (`VP_CACHE`, ate 18
entradas) indexado por projeto, revisoes do desenho/blocos, posicao do
historico, filtros/camadas, escala do layout e parametros do viewport
(`w`, `h`, `cx`, `cy`, `alturaModelo`). O redraw do layout apenas compoe os
bitmaps ja prontos no canvas visivel; pan/zoom no layout nao invalida o cache,
e mudancas no Model invalidam a entrada correspondente. O mesmo cache tambem
cobre a sobreposicao temporaria de calculo (`CS_CALCULO_VISUAL` /
`CS_POSTE_EDITANDO`).

## Etapa 5 - layouts densos de blocos (BLOCOS)

O layout `BLOCOS` (prancha de catalogo com milhares de INSERTs, simbolos e
textos) ficou lento por tres custos acumulados no canvas:

- **Overlay por frame:** `desenharOverlay` chamava `desenharAncorasBlocos` no
  espaco de layout, desenhando um circulo+cruz+alca para cada INSERT visivel a
  cada hover/selecao. Em layouts de blocos isso virava milhares de arcos a
  cada frame e ainda poluia a prancha. As ancoras agora ficam restritas ao
  Model (no layout o grip do bloco selecionado continua no ponto de insercao)
  e `atualizarVinculos` deixou de ser reconstruido em layout.
- **Redraw vetorial durante pan/roda:** `draw()` reaproveita o bitmap do fundo
  da vista anterior (transformado por escala/translacao) enquanto o usuario
  arrasta ou gira a roda; a vista final e redesenhada nitida apos ~90-180 ms
  de ociosidade. O clique esquerdo forca o redraw completo antes do pick.
- **Custo por primitiva:** tracos continuos (poly/circle) sao acumulados em
  `Path2D` por cor (um `stroke` por lote); solidos de HATCH tem caminho rapido
  sem `save/restore`; cores de primitiva, `layoutTextoMundo` e `bbox` de texto
  sao cacheados por identidade do prim (edicoes ja substituem a entidade por
  clone); textos sao desenhados com altura em pixels checada antes do layout e
  o `prT` deixou de ser clonado a cada frame para MTEXT sem transformacao.
- **Display list/indice espacial:** continuam sendo construidos uma vez por
  revisao/filtros/espaco, sem varredura completa do desenho a cada frame.

Validacao: `npm run test:js` (novo teste de cache de layout de texto + bbox).
O ganho real deve ser confirmado no app desktop com o DXF que contem o layout
`BLOCOS`.
