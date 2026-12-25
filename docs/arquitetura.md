# Arquitetura do NeoGrid

Documento curto das fronteiras principais do aplicativo (Tauri 2 + Rust + JS).

## Backend Rust (`rust/`)

- `neogrid-core`: parsing determinístico (encoding, delimitador, cabeçalhos, WKT, UTM).
- `neogrid-build`: conversor CSV → SQLite (lib + CLI `neogrid-build`).
- `neogrid-query`: leitura do banco por viewport, busca, página, vínculos e SQL.
- `neogrid-app`: shell Tauri.
  - `main.rs`: bootstrap, janela, servidor local e `generate_handler!`.
  - `state.rs` (dentro de `commands/mod.rs`): estados compartilhados (`DbState`, `BuildState`, `WsState`, `PackState`).
  - `commands/`: um módulo por domínio, todos expondo commands Tauri com os mesmos nomes de antes:
    - `db.rs` (abrir/consultar/área/SQL/build de SQLite)
    - `workspace.rs` (chave/valor local em SQLite)
    - `pack.rs` (Pacote de Projeto e pacote de ruas offline)
    - `projects.rs` (autosave/salvar/abrir `.neogrid`)
    - `eproject.rs` (diálogo DXF/XLSX, salvar texto, proxy HTTP da IA)
    - `files.rs` (salvar/revelar/abrir externo/info, atualização, tema da barra)
    - `auth.rs` (proxy Supabase Auth)
    - `net.rs` (fetch com allowlist de hosts)
    - `mod.rs` (helpers comuns: base64, sanitize, proxy do sistema, `fora_da_janela`, `document_dir`, testes)
  - `api.rs`: API HTTP local para o CadSuite (mesma porta do servidor do frontend; descoberta em `%APPDATA%\br.com.neogrid.desktop\api.json`).
  - `projeto.rs`: cópia do projeto recebido do CadSuite (`projeto-cadsuite.json`).
  - `serve.rs`: servidor local do frontend (`src/` embutido ou `NEOGRID_SRC_DIR` em dev).
  - `updater.rs`: verificação/instalação de atualização (GitHub Releases).

Contrato e ACL: qualquer command novo precisa entrar em `main.rs` (`generate_handler!`), `build.rs` (AppManifest), `capabilities/default.json`, `src/js/core/desktop-tauri.js` e `rust/parity/contract-check.js`. O `contract-check` lê todos os arquivos de `src/commands/*.rs`.

## Frontend (`src/`)

- `src/js/core/desktop-tauri.js`: adaptador `window.desktop` (contrato tipado em `desktop.d.ts`).
- `src/js/data/`: importação/CSV, persistência, SQLite sob demanda, biblioteca de camadas.
- `src/js/modules/map/`: Leaflet, basemaps, renderer em canvas, inspetor.
- `src/js/modules/projeto/`: motor do módulo Projeto (scripts clássicos carregados sob demanda; `window.NG`).
- `src/js/modules/views/`: telas (CadSuite, Exportações, Configurações, Pré-processador).
- `src/js/modules/eproject/`: Pré-processador eProject, em ES modules:
  - `index.js` (orquestração, canvas, eventos, init)
  - `estado.js` (estado, preferências, utilidades)
  - `dxf.js` (leitura/escrita DXF), `xlsx.js` (XLSX no WebView), `analise.js`, `catalogo.js`, `mapa.js`
  - `modais.js`, `ia.js`, `blocos-template.js`, `blocos-template-dxf.js`
  - `editor.js` (editor 2D: undo/redo por snapshot, snap objeto/grade, criar/mover/dividir/aparar/estender/offset/copiar/colar, camadas e utilitarios), `anotacao.js` (geometria da anotacao padrao CadSuite — bolha/guia/texto solto/X — compartilhada entre canvas e DXF), `base.js` (camada de fundo com postes/redes BT/MT da base aberta e vinculo de barramento por proximidade/texto); `dxf.js` tambem extrai o desenho completo (`desenho`) para o visualizador fiel com cor 7 adaptativa

- Anotacoes originais de DXF/DWG com XDATA `CADSUITE` sao vinculadas por GUID (`vinculoProjeto`) e desenhadas das entidades cruas na posicao original; `anotacaoOriginal`, `anotacaoPos` e `anotacaoOffset` preservam o desenho original ao arrastar (translacao) e controlam a transicao para anotacao calculada ao editar os dados. O visualizador permite selecionar/editar entidades do desenho de fundo com grips (vertices/raio/texto), arrasto, edicao de texto e undo/redo por snapshot (`desenhoRev`).

- XDATA `CADSUITE` de postes e cabos e lida por completo em `dxf.js` (`dadosXdataPoste`, `ESTRUTURAS` com codigo do poste separado das estruturas, `ESTRUTURA_INSTALAR/REMOVER`, `BARRAMENTO`, `RAMAIS`; cabos com `CABO/CABO_REMOVER/METRAGEM_REMOVER`) e reconcilia com o modelo de `analise.js`.

- Editor do desenho de fundo: blocos (`INSERT`) tem `insercao` no modelo e selecao/grip unicos; guias de anotacao (PAPEL `GUIA`/`LINHA`/`GUIA_ANOT`) tem o extremo proximo ao poste/cabo ancorado na posicao atual do dono e o restante transladado por `anotacaoOffset`; `Ctrl+E` gira entidades DXF e textos livres; a linha `VAO` dos cabos nao recebe `vinculoProjeto`, evitando duplicacao e arrasto indevido.

## Testes

- `npm run core:test` — testes Rust (`neogrid-core/build/query/app`).
- `npm run core:parity` — auditoria contrato + ACL (adapter × commands × manifest × capabilities).
- `npm run test:js` — testes unitários Node do núcleo JS (catálogo, DXF, análise, UTM).
- `npm run e2e:projeto` / `e2e:busca` / `e2e:print` — E2E via CDP no app real.
