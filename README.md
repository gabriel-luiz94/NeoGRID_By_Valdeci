# NeoGrid

Console desktop para operação de redes, postes e ativos elétricos da Neoenergia PE, construído a partir do mapa original `BASE-NEOENERGIA.html`.

A versão 3 une o NeoGrid ao CTWeb: o módulo **Projeto** (edição do desenho, arruamento, anotações) e o **Pacote de Projeto** rodam dentro do app. Veja a seção "Módulo Projeto".

O NeoGrid é um aplicativo **desktop** (Tauri 2 + Rust), não um site. Ele não precisa de servidor, publica nada na internet e processa os CSVs localmente. A interface foi organizada como um workspace profissional: mapa operacional, explorador de dados, exportações e configurações.

Os dados importados ficam persistentes no programa: o NeoGrid salva automaticamente um snapshot local em `%APPDATA%\br.com.neogrid.desktop\projects\autosave.neogrid`. O snapshot usa dicionário por coluna + gzip; em uma base de teste com 2.303 registros, 199,6 KB de JSON viraram aproximadamente 34 KB em disco (83% menor). Também é possível exportar e abrir projetos portáteis `.neogrid`.

![Mapa operacional](screenshots/02-map.png)

---

## 1. Como executar

### Desenvolvimento

```powershell
npm install     # só na primeira vez (CLI do Tauri, usada para o instalador)
npm start
```

`npm start` compila e abre o aplicativo (Tauri). Em modo debug o próprio app
serve o frontend direto de `src/`, então editar HTML/CSS/JS e recarregar
(`Ctrl+R`) basta — sem rebuild. Atalhos úteis:

```powershell
npm run app:release-run   # roda o release (frontend embutido)
npm run core:test         # testes do núcleo Rust
npm run core:parity       # audita adapter x commands x ACL
npm run e2e:projeto -- --port 9222 --db <base.sqlite> --out <pasta>   # módulo Projeto no app real
npm run e2e:print -- --port 9222 --db <base.sqlite> --out <pasta>     # impressão pelo botão do mapa
npm run e2e:busca -- --port 9222 --db <base.sqlite> --out <pasta>     # barra de pesquisa e controles de camadas
npm run test:coord                                                    # interpretação de coordenadas
```

### Instalador para Windows

```powershell
npm run package           # equivale a app:build
npm run app:install       # compila e instala por cima (por usuário, sem admin)
```

Saída:

```
rust/target/x86_64-pc-windows-gnu/release/bundle/nsis/NeoGrid_3.0.0_x64-setup.exe
```

O instalador tem ~7 MB, instala **por usuário** (sem admin) em
`%LOCALAPPDATA%\NeoGrid`, cria atalho no Menu Iniciar e desinstalador, e
depende apenas do **WebView2** (já presente no Windows 10/11). O executável
carrega o frontend embutido — não é preciso instalar Node.js, Electron ou
nenhum servidor.

> O executável não possui assinatura digital comercial. Em máquinas com
> SmartScreen, o Windows pode exibir um aviso na primeira execução; nesse caso,
> use **Mais informações → Executar assim mesmo**.

### Atualizações automáticas

A cópia instalada verifica o GitHub **ao abrir e a cada 6 horas**. Quando há
versão nova, aparece sozinho logo depois do login um aviso com **Instalar agora**
e **Depois** (fica na tela até você decidir):

1. consulta `releases/latest` do repositório `gabriel-luiz94/NeoGRID_By_Valdeci`;
2. compara a versão publicada com a instalada;
3. se houver versão nova, avisa no canto e mostra o cartão **Configurações → Atualizações**;
4. ao confirmar, baixa o `*setup.exe` anexado à release (~7 MB), fecha o app e
   aplica o instalador em modo silencioso (`/S`) — instalação por usuário.

As bases, projetos e preferências ficam em `%APPDATA%\br.com.neogrid.desktop` e
não são afetadas pela atualização. Cópias de desenvolvimento (rodando de
`rust/target/...`) também verificam, mas o cartão avisa que a atualização será
aplicada em `%LOCALAPPDATA%\NeoGrid`.

Para publicar uma versão:

```powershell
.\rust\scripts\release.ps1 -Version 3.0.1 -Notes "Corrige rótulos por camada"
# ou: npm run release -- -Version 3.0.1
```

O script atualiza a versão em `package.json`, `Cargo.toml` e `tauri.conf.json`,
gera o instalador NSIS, commita, cria a tag `v3.0.1`, envia para o GitHub e
publica a release com o instalador anexado (usa `gh` ou `GITHUB_TOKEN`). Sem
nenhum dos dois, ele para com o link para anexar o arquivo manualmente.

> O atualizador não usa assinatura digital: a confiança vem do HTTPS e do
> repositório fixo no código. Quem puder publicar releases nesse repositório
> pode distribuir um instalador — proteja o acesso ao GitHub.

### Login e perfis (Supabase)

O app pede login antes de carregar qualquer dado. As contas são as do
**Supabase Auth** (e-mail + senha), não uma tabela própria. O login já aponta
para o projeto `rtolhyhqjnovnzgtlbkj.supabase.co` (URL e chave `anon` em
`src/js/core/auth-config.js`; as chamadas saem pelo Rust, usando o proxy do
Windows e sem depender de CORS do WebView):

1. Para apontar para outro projeto, edite `SUPABASE_URL`/`SUPABASE_ANON_KEY`
   em `src/js/core/auth-config.js` e recompile — ou abra **Conexão** na tela de
   login e cole os dois valores (fica salvo só naquele computador).
2. Em **Authentication → Users**, crie/confirme os usuários.
3. Defina o perfil em `app_metadata.role` (`admin`, `operador` ou `leitor`).
   `user_metadata.role` também é aceito, por compatibilidade. Pelo SQL editor:

```sql
update auth.users
set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role":"admin"}'::jsonb
where email = 'fulano@neoenergia.com';
```

   O novo perfil vale no próximo login (ou renovação da sessão).

| Perfil | Pode |
|---|---|
| `admin` | tudo: importar, gerar base, exportar, limpar base, restaurar preferências |
| `operador` | importar, gerar base, exportar, limpar base, restaurar preferências, projeto, atualizações |
| `leitor` | visualizar, exportar e abrir projeto `.neogrid` |

A sessão é renovada em segundo plano. Sem internet, a última sessão validada
continua valendo por **7 dias**; depois disso o app volta a pedir login.

> O login protege a **interface** do app, não os dados: o NeoGrid roda local e
> não tem servidor. Regras de acesso a dados de verdade precisam estar no RLS
> do Supabase. Nunca guarde senhas numa tabela comum — use `auth.users`.

Nos testes automatizados (`?test=1`) o login é dispensado com um usuário
fictício `admin`, para os e2e continuarem rodando sem rede.

### Requisitos de build

- Rust (toolchain `x86_64-pc-windows-gnu`) + [w64devkit](https://github.com/skeeto/w64devkit)
  para o linker (com MSVC Build Tools instalado, o alvo `msvc` dispensa o
  w64devkit e o workaround de `resource.lib`). Nada exige administrador.
- NSIS para gerar o instalador.
- GitHub CLI (`gh`) ou `GITHUB_TOKEN` apenas para publicar releases.
- Os caminhos são resolvidos por `rust/scripts/env.ps1`: variáveis
  `NEOGRID_W64DEVKIT`, `NEOGRID_NSIS` e `NEOGRID_NODE` ou, por padrão,
  `%LOCALAPPDATA%\neogrid-tools\{w64devkit,nsis,node}`.
- O script de build já trata o caso sem MSVC: converte `resource.lib` com
  `windres` e repete o link.

O shell Electron foi removido na versão 3. O histórico da migração para o Tauri
está em `rust/PARITY.md`, `rust/TAURI.md` e `rust/CUTOVER.md`.

---

## 2. Funcionalidades

### Módulo Projeto

Abra pelo item **Projeto** da barra lateral. O painel fica ao lado do mapa, sem cobri-lo.

1. **Área**: retângulo ou polígono desenhado no mapa. Vale para a base SQLite e para CSVs em memória.
2. **Edição**: mover, girar e editar textos, blocos e linhas; anotações; organizar (alinhar, distribuir, girar); **Anotar poste** (instalar, reaplicar, remover); localizar e substituir; desfazer e refazer. Nada altera a base.
3. **Ruas**: pistas com largura real a partir do OpenStreetMap, ajustadas ao redor dos postes, com ajuste fino de eixo, bordas e vértices. O cálculo roda em segundo plano, sem travar a janela.
4. **Entregar**: gera de uma vez, em `.zip` ou pasta:
   - DXF do projeto com as edições;
   - prancha PDF **vetorial** de A4 a A0 com carimbo, norte e barra de escala, em várias folhas quando a área não cabe na escala (ou ajustada a uma folha);
   - quantitativo da rede existente **mais os serviços anotados** (instalar, reaplicar, remover);
   - dados da área em CSV por camada, GeoJSON, arquivo do projeto (`.neogrid-projeto.json`) e `LEIA-ME.txt`.

   Nas opções recolhidas ficam o DXF R2000 (MTEXT, tipos de linha, blocos com atributos), o quantitativo e o GeoJSON avulsos.

Durante a criação do projeto, um painel mostra cada etapa, o tempo e o servidor em uso, com **Cancelar** e **Continuar sem arruamento**. Projetos `.ctweb.json` do CTWeb também abrem.

### NeoCAD

Abra pelo item **NeoCAD** da barra lateral. Importa o **DXF + XLSX** exportados pelo eProject (ou apenas um DXF já convertido pelo CadSuite) e gera o **DXF final pronto para o CAD** no padrão CadSuite/NeoEnergia (blocos `POSTE_*`, camadas `REDE_MT`/`REDE_BT`, anotações e XDATA `CADSUITE`).

- Lê postes/estruturas/equipamentos e a rede MT/BT do XLSX (incluindo condutor/fases a retirar, distância GPS/terna) e reconcilia com os cabos desenhados no DXF (`REDE PRIMARIA/SECUNDARIA - <operação>`).
- Condutor com equivalência exata no catálogo vira o label CadSuite; sem equivalência exata **mantém a anotação original do eProject** (nada é descartado).
- **Filtros do visualizador** (Camadas): por padrão oculta anotações/linhas da camada 0 do eProject (linhas de chamada e textos `TIPO PG`), rótulos `PONTO FOTO` e a rede de uso mútuo (`REDE U.M`); em arquivos CadSuite (XDATA `CADSUITE`) a camada 0 é mantida, pois contém anotações reais (realocadas retiradas, metragens e notas do projeto), e entidades vinculadas a poste/cabo nunca são ocultadas; árvores, cercas, trafos e textos do mapa ficam visíveis e podem ser ligados/desligados por grupo ou camada. O DXF exportado continua limpo (só postes, cabos e anotações CadSuite).
- **Visualizador de DXF fiel**: o canvas desenha todas as entidades do DXF de entrada (árvores, cercas, ruas, trafos, textos do mapa, ponto foto etc.) com a cor ACI e o linetype originais; a cor 7 é adaptativa (branca no fundo escuro, preta no fundo claro — botão **Fundo escuro/claro** e troca automática ao escolher Ruas OSM). Os postes usam sempre os **blocos oficiais CadSuite** (`POSTE_*`), com a anotação no padrão CadSuite: bolha de cantos arredondados (raio 0,5) + linha guia para instalar/substituir, texto solto com sublinhado no existente, texto riscado com X vermelho no removido, rótulo `Px` azul (cor 5), texto/bolha/guia na cor 7 e altura única de 1,3. Mapa de fundo satélite/ruas alinhado pela coordenada UTM (zona/hemisfério do XLSX) e opacidade ajustável.
- Sugere estruturas pela angulação MT (Fim/Tangência/Ângulo/Derivação) e permite aplicar por poste ou em todos.
- Edição de postes (inclusive rotação: **Ctrl+E** no poste selecionado, roda do mouse ±5°/Shift ±1°, Enter confirma, Esc cancela; ou campo/botões no diálogo) e de cabos (descrição final, catálogo, metragem).
- **Editor de rede 2D** na barra do canvas: seleção por clique/caixa (Ctrl+clique adiciona), mover postes com snap (postes/cabos/grade) e orto, criar poste, criar cabo MT/BT entre postes (escolhendo operação e vários cabos no modal antes de desenhar; botão direito no poste desancora a rede para reancorar em outro ponto/poste e, em poste Substituir, leva o bloco removendo à coordenada), dividir cabo, estruturas do poste (ATR/CFU etc.) selecionáveis com rotação e posição próprias (arrastar, Ctrl+E ou botão direito ±15°/restaurar; girar o poste gira tudo junto), aparar/estender cabo, offset paralelo, copiar/colar, excluir, desfazer/refazer (Ctrl+Z/Ctrl+Y), atalhos (V, M, P, C, B, D, A, E, F3/F7/F8, Del, Ctrl+A), camadas/filtros do DXF de fundo, relatório de alterações (.txt), importar DXF de fundo e **Ponte nanoCAD** (monitora um DXF salvo e reanalisa automaticamente). Os cálculos (metragem, sugestão de estruturas, catálogo) são refeitos a cada edição e o histórico usa snapshots do projeto.
- **Mover anotação**: ferramenta Mover anotação (R) ou Alt+arrastar no Selecionar arrasta a bolha/texto do poste no desenho (posição salva em `anotacaoPos` e respeitada no DXF). É só a posição visual da anotação — não altera a estrutura nem os campos **Realocar**; o botão **Anotação automática** no modal restaura a posição padrão.
- **Realocar estrutura (CadSuite)**: o modal do poste tem os campos **Realocar estrutura** (`REALOCAR` / `ESTRUTURAS_REALOCA`, estruturas existentes realocadas para o poste) e **Realocar a retirar** (`REALOCAR_REMOVER` / `ESTRUTURAS_REALOCAR_REMOVER`), com autocomplete. As realocadas saem dentro da bolha, abaixo do divisor; as realocadas retiradas saem riscadas com X junto às estruturas removidas. Tudo é lido e gravado no XDATA `CADSUITE`, e a linha guia (XDATA `PAPEL=LINHA`) acompanha a anotação original.
- **Organizar anotações**: comando automático que reposiciona todas as bolhas/textos evitando sobreposição com postes, cabos, outras anotações e o desenho de fundo.
- **Localizar e substituir (Ctrl+F)**: procura em postes (barramento, observação, estruturas) e cabos (descrição, condutor, fases, remover, anotação original), clica no resultado para focar e substitui tudo de uma vez (com undo).
- **Autocomplete de estruturas CadSuite**: catálogo completo do Atlas NeoEnergia (131 códigos: N1-N4, N3-N3, B1-B4, CE*, U*, HT/HTE, M*, FL*, etc.) nos campos de estruturas do poste, com sugestões enquanto digita (código, nome e família).
- **Arruamento OSM**: baixa as ruas da área do projeto (UTM do XLSX), gera o contorno em **polyline fechada** na camada `ARRUAMENTO` (cor 8) e os nomes das ruas; sai no DXF gerado e aparece no visualizador (filtrável em Camadas).
- **Ramais, MTEXT e bloco removido separado**: campo **Ramais** no modal do poste (ex.: `RT 03 AA`) sai na anotação em verde (cor 3) e na XDATA `RAMAIS`; ferramenta **Texto (MTEXT)** cria/edita textos livres com altura, rotação e cor ACI (camada `TEXTOS`, entra no DXF); no poste **Substituir** o bloco retirado pode ser selecionado e movido separadamente (posição salva em `blocoRemovidoPos` e usada no DXF).
- **Atalhos configuráveis**: botão de teclado na barra abre o editor de atalhos; clique em uma ação e pressione a nova combinação (detecta conflito, salva em localStorage e pode restaurar o padrão). Padrões: V/M/P/C/B/D/A/E, R = mover anotação, T = MTEXT, Ctrl+Z/Y/C/V/A/E/F, Del, F/F3/F7/F8.
- **Importar DWG sem instalar nada**: o diálogo do DXF aceita `.dwg` e converte nativamente para DXF no backend Rust com o crate **acadrust** (MPL-2.0, biblioteca Rust pura usada pelo OpenCAD Studio/CadCraft, DWG R12–R2018+); mantém fallback para ODA File Converter/Teigha/dwg2dxf se existirem.
- **Anotacoes originais preservadas no DWG/DXF convertido**: quando o arquivo tem XDATA `CADSUITE` (desenho ja convertido pelo CadSuite), as anotacoes de postes e cabos sao desenhadas exatamente na posicao original do arquivo (sem recalcular nem duplicar). Ao arrastar, a anotacao original e transladada sem alterar o texto/desenho dela (`anotacaoOffset`) e `anotacaoPos` acompanha; ao editar os dados no modal, passa a anotacao calculada ancorada em `anotacaoPos` (sem rotulo P duplicado). Duplo clique na anotacao do cabo abre o modal do cabo e a do poste abre o modal do poste.
- **Leitura completa do XDATA CADSUITE**: de postes le `DESCRICAO/OPERACAO/TIPO/ALTURA/ESFORCO/ESTRUTURAS/ESTRUTURA_INSTALAR/ESTRUTURA_REMOVER/BARRAMENTO/RAMAIS` (o codigo da anotacao, ex. `122000D`, define altura/esforco/tipo e e separado das estruturas, ex. `N4`); de cabos le `REDE/OPERACAO/CABO/CABO_REMOVER/METRAGEM/METRAGEM_REMOVER/POSTE1/POSTE2`. Isso preenche os modais de poste e cabo ao abrir apenas o DWG/DXF convertido; salvar sem alterar nada mantem a anotacao original.
- **Edicao dos elementos do desenho de fundo**: linhas, polylines, circulos e textos do DXF podem ser selecionados por clique/caixa; a selecao mostra grips (vertices, meio da linha, raio, texto) para editar, arrastar move, duplo clique em texto abre a edicao do conteudo, Del exclui e Ctrl+Z/Ctrl+Y desfaz/refaz. Textos tem prioridade de selecao sobre linhas sobrepostas.
- **Ajustes no editor com desenhos CadSuite**: mover a anotacao do poste mantem a linha guia ancorada no poste (ela estica ate a bolha); mover a anotacao do cabo nao desloca mais a linha do cabo (a linha VAO nao e mais vinculada a anotacao) e cada cabo e desenhado uma unica vez; blocos (arvores, simbolos etc.) sao selecionados como uma entidade unica (caixa tracejada + um grip) e podem ser movidos/girados; `Ctrl+E` gira poste, elemento do desenho (line, polilinha, circulo, bloco, texto) ou texto livre, com roda do mouse para ajuste fino.
- **Linha de comando estilo CAD**: barra no rodapé do canvas com autocomplete e histórico (botão de terminal na barra ou **Ctrl+Shift+L**). Ex.: `POSTE`, `POSTE x,y`, `CABOMT P1 P2`, `CABO BT P1 P2`, `MOVER`, `TEXTO`, `TEXTO olá`, `ORGANIZAR`, `UNDO`, `REDO`, `DXF`, `ANALISAR`, `SNAP/GRADE/ORTO`, `FIND`, `CAMADAS`, `ATALHOS`, `ARRUAMENTO`, `PONTE`, `FIT`; setas navegam histórico/sugestões, Tab completa, Enter executa e Esc volta ao desenho.
- Assistente de IA opcional via API do OpenCode (chave/modelo/base URL em **IA → Configurar OpenCode**), com ferramentas controladas sobre o próprio módulo.
- **Base NeoGrid de fundo** no canvas (postes, rede BT e MT da base operacional ja aberta no app), com liga/desliga e opacidade; **Barramento** no modal do poste, com vinculo individual (busca por texto/ID ou poste mais proximo por raio em metros) e em massa (**Vincular todos**), gravado no JSON e na XDATA `BARRAMENTO` do DXF.
- Edicao em lote dos cabos: marque cabos na lista (ou use **Editar filtro**) e aplique operacao, metragem, condutor, fases e descricoes de uma vez; filtro textual na lista de cabos.
- O canvas mostra a mesma anotacao do DXF final (bolha com codigo, estruturas, barramento e `P` do poste; descricao, metragem, `REM:` e X de remocao nos cabos).
- A busca global do topo fica oculta fora do mapa operacional (em especial no NeoCAD).
- Exporta DXF final e JSON normalizado; em dev/sem Tauri usa fallback de download.

### Pacote de ruas offline

Um único arquivo `.neogrid-ruas` com as vias de Pernambuco em ladrilhos: rodovias, ruas, estradas vicinais e rurais, vias de serviço e caminhos, conforme mapeados no OpenStreetMap. Com ele, as áreas abrem sem internet e sem depender dos servidores públicos.

Em **Exportações → Pacote de ruas offline**: baixar e gerar (extrato do Nordeste no Geofabrik, ~445 MB), **importar** um arquivo recebido de um colega ou um `.osm.pbf`, e **exportar para compartilhar**. Fora do app: `neogrid-ruas <extrato.osm.pbf> <saida.neogrid-ruas> [data]`.

Dados de vias © colaboradores do OpenStreetMap, licença ODbL.

### Configuração única

Estilos, regras, blocos e rótulos, inclusive os do KML, ficam em um só lugar (**Estilos**, na barra lateral) e valem para o **mapa inteiro**, para o projeto e para o DXF. Fonte, tamanho, cor, contorno, balão e posição dos rótulos aparecem no mapa, e o projeto aberto se refaz ao mudar um estilo.

Arquivos do Google Earth têm uma área própria na barra lateral (**KML/KMZ**): importar, ligar/desligar cada arquivo, ir para o arquivo, remover, controlar pontos/linhas/áreas/rótulos e trocar o KMZ embutido da Copergás. A espessura e as cores das linhas ficam em **Estilos → KML linhas e áreas** (ou pelo atalho na área KML).

As camadas se ligam e desligam pela legenda do mapa, que fica sempre à vista, pelo painel de camadas e pelo painel do Projeto. A legenda também traz **Arruamento** (ruas guardadas no mapa e inclusão no DXF), **KML** e **Rótulos**. No Projeto, desligar uma camada também a tira do DXF, da prancha e do quantitativo. Na primeira abertura, blocos, regras e rótulos configurados em versões anteriores são convertidos.

As edições, estilos e ruas ficam em `workspace.sqlite`, na pasta de dados do app, separado da base: gerar a base do mês seguinte não apaga o trabalho.

O **estilo padrão de fábrica** (cores, formas, blocos, rótulos e regras) fica em `src/js/projeto/estilo-padrao.js`, gerado a partir de **Estilos → Geral → Exportar configuração**. Ele vale para instalações novas e para o botão **Restaurar tudo ao padrão**; só os blocos DXF usados pelas regras são embutidos (o JSON exportado pode ter centenas). Para trocar o padrão, substitua esse arquivo e recompile — o arquivo de exportação completo continua servindo para importar em cada máquina.

### Consultar

Filtro por expressão (mesma linguagem dos rótulos) em qualquer camada, e **SQL somente leitura** na base. As visões `v_poste`, `v_inst`, `v_bt` e `v_mt` já devolvem os valores por extenso e o WKT. Limites: um comando por vez, 60 segundos e 20.000 linhas.

### Regionais e limites

Ao gerar a base, as pastas abaixo da origem viram a coluna `REGIONAL`. A base pode vir de uma **pasta ou de um `.zip`**. No painel de camadas dá para escolher quais regionais aparecem no mapa e entram nas áreas. O painel também traz os limites de Pernambuco e a busca de município (dados do IBGE embutidos), e a barra do mapa ganhou a **medição de distâncias**.

### Mapa operacional
- Renderização em canvas, somente da área visível, com suporte a bases extensas.
- Camadas de **postes**, **rede BT**, **rede MT** e **instalações**.
- Fundos: satélite Esri, ruas Esri, CARTO escuro, CARTO Voyager, OpenStreetMap e sem fundo.
- **Ruas guardadas** como camada de consulta: mostra o que está no pacote de ruas ou já foi baixado, sem acessar a internet.
- **KML/KMZ** com pontos, linhas, áreas e nomes, com escolha do que aparece e navegação até o arquivo. Arquivos grandes (ex.: rede de gás, 27 MB e 19 mil trechos) entram por um leitor rápido e são desenhados agrupados em canvas. O **KMZ da Rede Copergás vai embutido** (`src/data/copergas.kmz`) e carrega sozinho ao abrir; pode ser **substituído** em KML → Rede Copergás (embutida) → Substituir KMZ, com **Restaurar original** a qualquer momento.
- **Editor de cada KML** (sem digitar expressões): camadas/pastas e **estilos do arquivo com checkboxes**, espessura, cor e opacidade das linhas, tamanho/cor dos pontos, preenchimento das áreas, **rótulos** ligados por nome do elemento ou da pasta e lista das linhas com busca e “Ir”. Tudo aparece no mapa na hora.
- **Anotações no mapa**: botão de anotação → clique no ponto → escreva. O texto fica preso ao local (arraste para mover), salvo no `workspace.sqlite`, com opção de mostrar o texto na tela e excluir pela própria nota. As anotações **saem na impressão/PDF**, com fundo branco no texto para leitura no papel.
- **Modo marcação** (botão de caneta no mapa): texto com fundo e tamanho ajustável, **seta**, **linha** e **desenho livre**, com cor e espessura. Tudo sai na **impressão/PDF** e é **apagado ao sair** do modo (com confirmação), como o modo Projeto; “Limpar” apaga sem sair.
- **Estilo das linhas do KML**: espessura, cor e opacidade em Estilos → KML linhas e áreas, com opções para **usar** ou **ignorar** o que vem no arquivo (`<width>`, cor e transparência).
- Rótulos com desvio de colisão, priorização e exibição a partir do zoom configurado.
- Construtor de rótulos por camada: escolha um ou vários campos de postes, instalações, BT e MT em uma lista (com exemplo de valor), escolha o separador e insira no texto sem digitar modelos; a mesma configuração vale para o mapa e o DXF.
- Substituições de anotação: troque valores ou trechos do rótulo por padrões (ex.: trechos cujo nome contém `LIG` viram `Ligação`).
- Detalhes do ativo em painel lateral, com atributos, vínculos e equipamentos relacionados.
- Painel de camadas recolhível e detalhes sob demanda para manter o mapa limpo.
- Clique em ativos sobrepostos mostra uma lista para escolher o elemento correto.
- Escala calculada em tempo real, barra de escala, norte, tela cheia e transparência do fundo.
- Busca global por ID de poste, instalação ou trecho, barramento (`DE_BARRAMENTO`), placa (`DE_PLACA`), coordenada ou endereço (OSM/Nominatim/Photon). Barramento e placa aceitam **qualquer trecho do valor** (digitar `44357` acha `H044357`), com o valor exato e o começo do código primeiro. Coordenadas aceitam graus decimais, graus e minutos e UTM no formato do Google Earth (`25M 291443 9108420`). Códigos e coordenadas não vão para os serviços de endereço nas sugestões automáticas. A busca por barramento e placa usa um índice próprio (cerca de 50 MB nos dados do app), gerado sozinho na primeira abertura de cada base, sem alterar a base.

### Importação
- Leitura em **Web Worker** com envio por lotes, evitando travar a interface.
- Detecção automática do tipo de camada pelo nome do arquivo e pelo cabeçalho.
- Detecção de separador (`;`, `,`, tabulação) e codificação (UTF-8, Windows-1252 e UTF-16).
- Combinação de arquivos do mesmo tipo, inclusive quando a ordem ou a quantidade de colunas muda.
- Barra de progresso por arquivo, cancelamento e resumo de importação.
- Aviso quando as coordenadas parecem estar em UTM (o mapa usa WGS 84).

### Base completa em SQLite (milhões de registros)

Para a base completa da Neoenergia PE (~2 GB, 5,6 milhões de registros), o NeoGrid usa um banco SQLite externo em vez de carregar tudo na memória:

1. Gere o banco a cada extração mensal direto no programa: **Importar → Base completa em SQLite → Gerar a partir de CSVs…**, selecione a pasta da extração e onde salvar o `.sqlite`. A conversão roda em segundo plano com progresso, pode ser cancelada, e ao final oferece abrir o banco. Equivale ao comando abaixo, que continua disponível para automação:
   ```powershell
   node scripts/build-sqlite.js "D:\...\BASE EXPORTADA COMPLETA" "D:\...\neogrid_base_completa.sqlite" --manifesto-out manifesto.json
   ```
   O conversor detecta sozinho por arquivo: encoding (BOM, UTF-16, UTF-8, Windows-1252), delimitador (`;`, `,`, TAB), camada (nome + confirmação pelo cabeçalho) e colunas novas. Todo campo é guardado como texto original; linhas malformadas vão para quarentena com número da linha e motivo; colunas repetitivas viram dicionário e WKTs longos são comprimidos — tudo sem perda. Vínculos poste↔instalação/rede são pré-computados. Ao final ele valida as contagens, compara com o manifesto do mês anterior (`--manifesto-base`) e falha sem gerar banco se os rejeitos passarem do limite (`--reject-limit`).
2. No NeoGrid, abra **Importar → Base completa em SQLite → Abrir base .sqlite…**.
3. O mapa consulta o banco **por área visível** (só o que está na tela entra em memória); a busca por ID, a ficha com vinculados e a exportação DXF por área funcionam sob demanda.

Números medidos com a base completa (5.602.772 registros, 70.309 km de rede): ~650 MB de RAM total contra ~16 GB projetados no modo em memória. O modo CSV continua disponível para regionais e bases menores, sem nenhuma mudança.

Limitações do modo banco: o CSV exporta a página atual (para áreas maiores, use o DXF por área) e não há snapshot `.neogrid` (o próprio `.sqlite` é a persistência).

### Persistência e projetos
- Salvamento automático após importações e alterações da base.
- Restauração automática ao abrir o programa.
- Compressão por coluna: valores repetidos (material, tipo, condutor etc.) são armazenados como dicionário + índices binários; geometrias e IDs são preservados integralmente.
- Gzip no snapshot final, com escrita atômica para evitar arquivo parcial após queda de energia.
- Exportação de projeto `.neogrid` para backup ou transferência para outra máquina.
- A opção **Limpar base de dados** remove a memória e o snapshot automático; os CSVs originais permanecem intactos.

### Exportações
- **DXF** pelo módulo Projeto, em UTM/SIRGAS 2000.
- Camadas DXF organizadas: `POSTES`, `INSTALACOES`, `REDE_BT`, `REDE_MT`, textos, arruamento e KML (`KML_PONTOS`, `KML_LINHAS`, `KML_AREAS`, `TXT_KML`).
- Desenho configurável: blocos por tipo de poste e de instalação, formas de fallback, cores ACI por camada e rótulos montados com colunas do CSV. O mapa e o DXF usam a mesma configuração.
- **Ponto de inserção dos blocos**: ponta inferior (padrão do poste), centro, topo, laterais ou o ponto base do próprio bloco. Assim a ponta do poste cai na coordenada do CSV, como no mapa, em vez de o eixo ficar no centro do símbolo.
- **Cor dos blocos**: preto/branco ACI 7 por padrão (o padrão do CAD), com opção de escolher outra cor por tipo ou manter as cores internas do DXF. As cores internas podem ser uniformizadas para BYBLOCK.
- **Regras de blocos por atributos**: uma ou mais condições com `E`/`OU`, operadores de texto e número, ordem de prioridade e contagem de registros que combinam. A primeira regra que combinar escolhe o bloco; por tipo e o bloco padrão ficam como fallback.
- **KML**: importe arquivos, veja pontos/linhas/áreas, escolha o que exibir e inclua os elementos visíveis no DXF.
- **Configuração de blocos portátil**: exporte blocos, regras, cores e rótulos para um `.json` e importe em outra máquina pelo botão **Importar…** do desenho.
- **CSV** por camada, completo (um arquivo por camada).
- **Prancha/PDF** de A4 a A0, paisagem ou retrato, com moldura de área, carimbo, legenda, norte e escala exata. A janela de impressão só abre com a rede e o fundo da folha completos; a impressão não usa os limites de desempenho da tela. Se algo faltar (camada acima de 20.000 elementos, imagens de fundo, escala abaixo de 1:17.800), o app avisa antes de imprimir. Rótulos sobrepostos ou abaixo do zoom mínimo dos estilos ficam de fora, com aviso ao final, ou entram com **Imprimir todos os rótulos**.
- Histórico de exportações da sessão.

### Configurações
- Tema escuro/claro e quatro cores de destaque.
- Densidade compacta.
- Fundo padrão, escala padrão e rótulos.
- Otimização automática do mapa: limita o custo de desenho, usa DPI adaptativo e mantém a fluidez em bases grandes.
- Limites de elementos e rótulos e qualidade do canvas (DPI) em ajustes avançados.
- Restauração de preferências e limpeza da base.

---

## 3. Formato dos CSVs

O app aceita arquivos `.csv` ou `.txt` com cabeçalho. Os nomes são reconhecidos por padrões:

| Arquivo | Tipo | Exemplos |
|---|---|---|
| `postes.csv` | Postes | `POSTE`, `postes_2026.csv` |
| `rede_bt.csv` | Rede BT | `REDE_BT`, `rede-bt.csv` |
| `rede_mt.csv` | Rede MT | `REDE_MT`, `rede_mt.csv` |
| `instalacoes.csv` | Instalações | `INSTALACOES`, `instalações.csv` |

Se o nome não for reconhecido, o tipo é inferido pelas colunas. O usuário também pode corrigir o tipo manualmente antes de importar.

### Coordenadas

O app espera coordenadas geográficas em **WGS 84**:

- colunas `GEO_X` (longitude) e `GEO_Y` (latitude);
- `NU_LONGITUDE` e `NU_LATITUDE`; ou
- coluna `GEOMETRIA_WKT` com `LINESTRING`, `MULTILINESTRING` ou `POINT`.

Para redes, a geometria WKT é a fonte principal para desenho, medição e DXF. Os campos de comprimento `NU_COMPRIMENTO_REAL` ou `SHP_LENGTH` são usados quando disponíveis.

### Colunas reconhecidas

O app é tolerante a nomes ausentes. As principais colunas usadas são:

**Postes:** `NU_PG_ID`, `GEO_X`, `GEO_Y`, `NU_ANGULO`, `NU_ALTURA`, `NU_ESFORCO`, `DE_BARRAMEN`, `MATERIAL`, `TIPO_PG`, `NU_INSTALA`.

**Instalações:** `NU_INSTALA`, `TIPO_INSTA`, `TIPO_SIGLA`, `DE_PLACA`, `NU_PG_ID`, `GEO_X`, `GEO_Y`, `NU_ANGULO`.

**Redes:** `NU_TRECHO`, `NU_PG_INI`, `NU_PG_FIN`, `CONDUTOR_A/B/C/N`, `NU_COMPRIMENTO_REAL`, `SHP_LENGTH`, `CD_FASE`, `GEOMETRIA_WKT`.

Colunas extras são preservadas e aparecem no detalhe do ativo. Campos terminados em `_DESC` são usados como descrição amigável do campo correspondente.

---

## 4. Atalhos

| Atalho | Ação |
|---|---|
| `Ctrl K` | Focar a busca global |
| `Ctrl O` | Abrir importação |
| `Ctrl P` | Abrir compositor de impressão |
| `1` … `3` | Mapa, exportações, configurações |
| `F` | Ir à concentração de dados |
| `S` | Voltar à escala configurada (padrão 1:1000) |
| `+` / `-` | Zoom do mapa |
| `Esc` | Fechar busca/painéis e limpar seleção |

---

## 5. Arquitetura

```
rust/                        aplicativo oficial (Tauri 2 + Rust)
  neogrid-core/              parsing determinístico: encoding, delimitador, headers, WKT, UTM
  neogrid-build/             conversor CSV → SQLite (lib + CLI `neogrid-build`)
  neogrid-query/             leitura do banco (viewport, busca, página, vínculos)
  neogrid-app/               shell Tauri: commands IPC, janela, servidor do frontend
    src/serve.rs             serve `src/` embutido em localhost:<porta efêmera> (ou do disco em dev)
    build.rs                 manifesto ACL dos commands
  parity/                    harness de paridade, E2E via CDP e auditoria de contrato
  scripts/                   env.ps1, build-app.ps1, run-app.ps1, fix-tauri-res.ps1
src/
  index.html                 shell da aplicação
  css/
    tokens.css               design tokens, temas e densidade
    base.css                 reset, tipografia e utilitários
    layout.css               shell, sidebar, topbar, status bar
    components.css           botões, modais, formulários, toasts
    map.css                  workspace do mapa, painel, inspetor
    views.css                exportações, configurações, print
  js/
    main.js                  composição da aplicação e roteamento
    boot.js                  aplica tema antes da primeira pintura
    core/
      desktop-tauri.js       adapter da superfície `window.desktop` no Tauri
    data/
      schema.js              metadados das camadas e detecção de arquivos
      layer-store.js         armazenamento em memória + índice espacial
      sqlite-store.js        camada lida sob demanda do banco SQLite (cache por área)
      database-client.js     cliente das consultas ao banco via IPC
      library.js             agregação das camadas e estatísticas
      labels.js              rótulos de postes/redes/instalações
      geometry.js            parser WKT, geodésia
      csv-export.js          geração e salvamento de CSV
      import-controller.js   orquestração da importação
      workers/csv-worker.js  leitura streaming com PapaParse
    projeto/                 motor do módulo Projeto (scripts clássicos, carregados no primeiro uso)
      00..03                 expressões, DXF, Clipper, geometria das ruas
      10..17                 configuração, estilos, seleção, consulta, limites, arruamento, projeto
      18-pacote.js           Pacote de Projeto e prancha PDF vetorial
      19-integracao.js       eventos do mapa e painéis
    modules/
      projeto/index.js       ponte entre o NeoGrid e o motor (`window.NG`)
      map/                   Leaflet, canvas, basemaps, inspetor
      views/                 exportações, configurações
      dxf/                   UTM, geração DXF, UI de seleção e configuração do desenho
      print.js               compositor e prancha de impressão
    ui/                      toasts, confirmação, diálogos, ficha, construtor de rótulos
  vendor/                    Leaflet, PapaParse, Inter, @tauri-apps/api e licenças
build/                       ícones do aplicativo
```

### Decisões de desempenho

- A importação roda em Web Worker e envia os dados em lotes de 8.000 linhas.
- Cada camada mantém um índice espacial em células de ~1 km (`grid`), usado para renderização e hit-test.
- O canvas desenha apenas os elementos dentro do viewport (com margem) e aplica limite configurável.
- O DPI do canvas acompanha a tela e o modo de otimização (até 1,5× por padrão), evitando custo desnecessário em telas 4K.
- Rótulos e blocos resolvidos são memorizados por versão de configuração e base; o mesmo rótulo não é recalculado a cada quadro.
- A geometria WKT é interpretada sob demanda e armazenada em cache com descarte em blocos, sem limpar toda a memória.
- O conversor CSV → SQLite em Rust é ~1,7× mais rápido que o Node e usa menos memória (base completa em ~4,4 min); as consultas do banco rodam em Rust, com a mesma resposta do backend anterior.

### Limitações atuais

- O NeoGrid mantém a base inteira em memória. A base completa da Neoenergia PE (cerca de **2 GB e 5,6 milhões de registros**) não cabe nesse modelo: importe **uma regional por vez**, com Poste + Rede BT + Rede MT + Instalação. O aplicativo bloqueia seleções acima de ~950 mil registros ou 600 MB.
- O snapshot local é limitado a 700 mil registros. Acima disso o salvamento automático é pausado para evitar travamento; importe uma parte menor para persistir.
- A renderização vetorial usa um canvas único; bases com milhões de elementos devem ser operadas com zoom próximo.
- Fundos de mapa, busca de endereços e arruamento dependem de internet. O modo **Sem fundo** funciona offline.
- Sem o pacote de ruas, o primeiro download de cada área depende dos servidores públicos e pode levar minutos. Eles também podem estar fora do ar. O KML e o arruamento carregados são salvos no navegador/armazenamento local; arquivos muito grandes continuam válidos para a sessão, mas podem não ser persistidos.

---

## 6. Privacidade

- Nenhum CSV é enviado para servidores.
- Não há telemetria, login ou analytics.
- Apenas as requisições de tiles (Esri/CARTO/OSM), geocodificação (Photon/Nominatim) e arruamento (Overpass/OSM) saem do computador, e somente quando esses recursos são usados.
- O KML e o arruamento carregados ficam no armazenamento local do aplicativo; nenhum arquivo é enviado para servidores.
- A aplicação roda em WebView isolado, sem Node.js no frontend: o acesso a
  disco, rede e banco passa só pelos commands do shell Rust, com permissões
  explícitas (`capabilities/default.json`). O `net_fetch_text` aceita apenas os
  9 hosts de mapas/geocodificação/arruamento.

---

## 7. Tecnologias e licenças

- [Tauri](https://tauri.app/) — MIT / Apache-2.0
- [Rust](https://www.rust-lang.org/) + crates: `rusqlite` (SQLite bundled, domínio público), `csv`, `encoding_rs`, `flate2`, `serde`, `tiny_http`, `include_dir`, `rfd`, `ureq`
- [Leaflet](https://leafletjs.com/) — BSD-2-Clause
- [PapaParse](https://www.papaparse.com/) — MIT
- [Inter](https://rsms.me/inter/) — SIL Open Font License 1.1
- [Clipper](http://www.angusj.com/clipper2/) (porte JavaScript, usado no arruamento) — Boost Software License
- [@tauri-apps/api](https://www.npmjs.com/package/@tauri-apps/api) — MIT (vendorizado em `src/vendor/tauri/`)

As licenças dos componentes estão incluídas em `src/vendor/` e nos `Cargo.toml`
do workspace `rust/`.

O arquivo `BASE-NEOENERGIA.html` permanece no repositório como referência da versão original.

> **Distribuição no Windows:** use o instalador
> `NeoGrid_3.0.0_x64-setup.exe` (por usuário, sem admin). Ele instala o
> executável e o `WebView2Loader.dll` juntos; copiar somente o `.exe` fora da
> pasta de instalação não é suportado.

---

## 8. Capturas e exemplo

A pasta `screenshots/` reúne capturas reais da interface:

- [`02-map.png`](screenshots/02-map.png) — mapa com rótulos e camadas
- [`03-map-inspector.png`](screenshots/03-map-inspector.png) — detalhe de um ativo
- [`10-import-dialog.png`](screenshots/10-import-dialog.png) — importação
- [`12-print-panel.png`](screenshots/12-print-panel.png) — compositor de prancha
- [`13-dxf-dock.png`](screenshots/13-dxf-dock.png) - exportação DXF
- [`21-dxf-settings.png`](screenshots/21-dxf-settings.png) - blocos, regras por atributos, cores e rótulos do mapa e do DXF
- [`22-map-blocks.png`](screenshots/22-map-blocks.png) - blocos configurados no mapa
- [`23-labels-dialog.png`](screenshots/23-labels-dialog.png) - construtor de rótulos por camada
- [`25-labels-mt.png`](screenshots/25-labels-mt.png) - campos disponíveis para a Rede MT
- [`26-labels-substitutions.png`](screenshots/26-labels-substitutions.png) - substituições de anotação
- [`24-dxf-rule-editor.png`](screenshots/24-dxf-rule-editor.png) - regras de blocos por atributos
- [`43-dxf-settings-share.png`](screenshots/43-dxf-settings-share.png) - exportar/importar configuração de blocos
- [`08-exports-light.png`](screenshots/08-exports-light.png) — tema claro

O arquivo [`screenshots/exemplo-prancha-a3.pdf`](screenshots/exemplo-prancha-a3.pdf) é uma prancha A3 1:1000 gerada a partir da base de demonstração.

---

NeoGrid 3.0 · Console de redes · Neoenergia PE
