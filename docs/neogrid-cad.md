# Spike `neogrid-cad` (Rust, sem egui)

Crate criada em `rust/neogrid-cad` para validar o próximo passo do planejamento:
ler DXF/DWG no backend Rust, montar um documento estruturado com display list
2D simples e índice espacial, sem alterar a UI existente do NeoGrid.

## O que a crate faz

- `CadSnapshot::read_file(path)`: lê `.dxf` (ASCII/binário) ou `.dwg` pelo
  `acadrust` (`DxfReader`/`DwgReader`, falha recuperável ligada no DXF).
- `CadSnapshot::read_dxf_bytes(bytes)`: leitura de DXF em memória (testes e
  integrações futuras).
- Documento estruturado (`CadEntity`):
  - `id`, `handle`, `kind` (LINE, LWPOLYLINE, CIRCLE, ARC, TEXT, MTEXT, INSERT,
    HATCH, etc.);
  - camada, cor ACI/TrueColor, linetype e linetype scale;
  - `bbox` `[minx, miny, maxx, maxy]` e `prims` 2D (`poly`, `circle`, `point`,
    `text`).
- Primitivas extraídas:
  - LINE, POINT, CIRCLE, SOLID;
  - LWPOLYLINE/POLYLINE/POLYLINE2D com bulges amostrados em arcos;
  - ARC e ELLIPSE amostrados em polilinhas;
  - SPLINE por `fit_points`/`control_points`;
  - TEXT/MTEXT;
  - INSERT: expansão recursiva dos blocos via `explode_from_document` (limite
    de profundidade 4, teto de 50.000 primitivas por entidade e 1.000.000 no
    total), caindo no ponto de inserção quando o bloco não resolve.
- Entidades sem primitiva 2D extraída (ex.: HATCH/DIMENSION) entram com o bbox
  do `acadrust` e `prims` vazio; continuam contadas no viewport/índice.
- `SpatialIndex`: grade em `HashMap<(i64,i64), Vec<usize>>`, com lista `large`
  para entidades que ocupam muitas células, consulta por retângulo em ordem
  crescente de índice e fallback para varredura em viewport gigante.
- Consultas:
  - `query_rect(minx,miny,maxx,maxy)`: candidatos de viewport (culling);
  - `pick_point(x,y,tol)`: seleção por ponto com distância a segmentos,
    círculos, pontos e caixa de texto;
  - `pick_window(minx,miny,maxx,maxy, crossing)`: janela (contenção total) ou
    crossing (interseção de segmentos/retângulo).
- `summary()`: resumo leve para diagnóstico/Tauri (formato, versão, contagem de
  entidades/primitivas, camadas, blocos, bbox geral, células do índice, avisos).

## CLI

```powershell
cargo run -p neogrid-cad --release --bin neogrid-cad -- target\...\target\x86_64-pc-windows-gnu\release\neogrid-cad.exe
neogrid-cad info  <arquivo.dxf|.dwg>
neogrid-cad query <arquivo> <minx> <miny> <maxx> <maxy>
neogrid-cad pick  <arquivo> <x> <y> [tol]
```

## Integração Tauri (incremental, sem mudar a tela)

- Novo command `eproject_cad_probe(path)` em
  `rust/neogrid-app/src/commands/eproject.rs`, executado fora da thread da UI
  (`fora_da_janela`/`spawn_blocking`).
- Retorna `summary()` + `ok`, `path`, `ms`; erros retornam `{ok:false,error}`.
- Registrado em `main.rs`, `build.rs` (AppManifest) e
  `capabilities/default.json` (ACL), auditado por
  `rust/parity/contract-check.js` (47 commands nas 3 listas).
- Exposto no adapter `src/js/core/desktop-tauri.js` como
  `window.desktop.eprojectCadProbe(path)` e no debug API do NeoCAD como
  `window.__eproject.cadProbe(path)`.

## Resultado do spike (medido em 2026-12-25)

CLI release (`neogrid-cad.exe`), lendo os DXF reais do CadSuite:

| Arquivo | Fonte | Entidades no Model | Primitivas extraídas | Blocos | Camadas | Índice | Leitura release |
|---|---:|---:|---:|---:|---:|---|---:|
| `TESTE1.dxf` (0,1 MB) | 34 | 3 (2 INSERT + LINE) | 18 | 13 | 7 | 3 células, 0 large | 24 ms (debug 86 ms) |
| `MODELO.dxf` (52,9 MB) | 52.807 | 3 (2 INSERT + LINE) | 18 | 820 | 147 | 2 células, 0 large | 2.072 ms (debug 13.614 ms) |

- `TESTE1.dxf` teve os INSERTs `POSTE_DT_I` e `CS_ANOT_*` explodidos em
  primitivas do Model; `pick` em (135.17, 148.5) retornou a LINE da camada
  `POSTE_INSTALANDO` (distância 0.015), e `query` no retângulo do poste
  retornou os 3 índices na ordem original.
- `MODELO.dxf` é um template com 52.807 entidades majoritariamente dentro de
  820 definições de bloco; o Model propriamente dito tem 3 entidades. O
  `acadrust` leu tudo em ~2,07 s no release (contra ~2,64 s do parser JS no
  Node para o mesmo arquivo), com 1 erro recuperado pelo modo failsafe.
- O leitor DXF do `acadrust 0.6.9` preenche `xref_path` de blocos internos
  com o próprio nome do bloco; `expandir_insert` contorna isso checando as
  flags de xref/external e usa `Insert::explode` diretamente.
- Leitura de DWG também foi exercitada: o teste gera um DWG com
  `DwgWriter::write_to_vec`, grava em arquivo temporário e relê por
  `CadSnapshot::read_file` com sucesso.

## Limites deliberados do spike

- Não substitui ainda o parser/DXF do frontend; o documento/display list Rust
  ainda não é consumido pelo canvas.
- Sem XDATA CadSuite, blocos oficiais de poste, anotações CadSuite, XLSX, XREF,
  HATCH/DIMENSION em primitivas, layouts/viewports completos ou edição.
- Cores ByLayer/ByBlock ainda não são resolvidas para RGB na extração (ficam
  como ACI 256/0; o frontend já resolve isso quando consumir).
- `INSERT` explodido usa o estilo do bloco referenciado no nível da entidade;
  estilos por primitiva filha ainda não são preservados.

## Próximos passos após o spike

1. Consumir `CadSnapshot` no frontend (viewport/pick) atrás de flag, mantendo o
   parser JS como fallback e comparando resultados.
2. Levar XDATA CadSuite/anotações e extração de HATCH/DIMENSION/MLEADER para o
   Rust conforme a paridade for validada em arquivos reais.
3. Migrar o histórico incremental/copy-on-write e a renderização por display
   lists para essa camada, mantendo Tauri + frontend atual.
