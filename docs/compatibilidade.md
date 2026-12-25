# Compatibilidade DWG / DXF / XLSX e saídas do Pré-processador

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
  - `VIEWPORT` (5): viewport de layout ignorado;
  - `OLE2FRAME` (4): objetos OLE ignorados;
  - `DIMENSION` (3): cotas não são recalculadas (apenas referência de leitura).
- O programa **exporta DXF (AC1015 / AutoCAD 2000)**, não grava DWG binário.

## 2. DXF + XLSX

### DXF do eProject

- `NOTA_9101568564_DXF.dxf`: **AC1021 (AutoCAD 2007)**, 936 entidades na seção
  `ENTITIES`: `MTEXT` 337, `LINE` 170, `LWPOLYLINE` 169, `INSERT` 137,
  `TEXT` 123. Todos os tipos são reconhecidos pelo parser/visualizador.
- O parser também trata `POLYLINE/VERTEX/SEQEND`, `ARC`, `ELLIPSE`,
  `SOLID/TRACE/3DFACE`, `POINT`, `HATCH` (padrões e `SOLID`), `ATTRIB`,
  blocos aninhados, `LTYPE` (inclusive `CERCA`), cores ACI e XDATA `CADSUITE`.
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
- **JSON normalizado** (`projetoParaJson`): inclui `resumo`, `postes`,
  `trechos`, `textos`, `problemas` e a nova lista `desenhoUsuario` com as
  entidades criadas no editor.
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
