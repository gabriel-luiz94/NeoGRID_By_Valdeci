/* Linha de comando estilo CAD do editor 2D (com autocomplete e historico). */

export const COMANDOS = [
  { nome: "POSTE", aliases: ["P", "PT"], desc: "Criar poste (opcional: POSTE x,y [qtd]; ex.: POSTE x,y 2 cria 2 postes com a mesma anotação)", acao: "poste" },
  { nome: "CABOMT", aliases: ["C", "CMT", "LINHAMT"], desc: "Criar cabo MT (opcional: CABOMT P1 P2)", acao: "cabo-mt" },
  { nome: "CABOBT", aliases: ["B", "CBT", "LINHABT"], desc: "Criar cabo BT (opcional: CABOBT P1 P2)", acao: "cabo-bt" },
  { nome: "CABO", aliases: ["CABO", "CABOS"], desc: "Criar cabo: CABO MT P1 P2 ou CABO BT P1 P2", acao: "cabo" },
  { nome: "SELECIONAR", aliases: ["V", "SEL", "SELECT"], desc: "Ferramenta selecionar (ou SELECIONAR TUDO / NENHUM)", acao: "selecionar" },
  { nome: "MOVER", aliases: ["M", "MOVE"], desc: "Mover CAD (Ctrl+D): arraste ou digite distancia (m) na direcao do mouse / coordenada x,y (UTM)", acao: "mover" },
  { nome: "DIVIDIR", aliases: ["D", "DIV", "SPLIT"], desc: "Dividir cabo", acao: "dividir" },
  { nome: "APARAR", aliases: ["A"], desc: "Aparar cabo", acao: "aparar" },
  { nome: "TRIM", aliases: ["CORTAR"], desc: "Cortar linhas dentro de um contorno fechado", acao: "trim" },
  { nome: "ESTENDER", aliases: ["E", "EXTEND"], desc: "Estender cabo", acao: "estender" },
  { nome: "TEXTO", aliases: ["T", "MTEXT", "TEXT"], desc: "Inserir texto MTEXT (opcional: TEXTO texto livre)", acao: "texto" },
  { nome: "LINHA", aliases: ["L", "LINE"], desc: "Desenhar linha (clique nos pontos; Esc encerra)", acao: "linha" },
  { nome: "POLILINHA", aliases: ["PL", "PLINE", "POLYLINE"], desc: "Desenhar polilinha (clique nos vertices; Enter conclui)", acao: "polilinha" },
  { nome: "RETANGULO", aliases: ["REC", "RECT", "RECTANGLE"], desc: "Desenhar retangulo por dois cantos", acao: "retangulo" },
  { nome: "VIEWPORT", aliases: ["VPORT", "JANELA"], desc: "Criar viewport em layout (janela do Model)", acao: "viewport" },
  { nome: "CERCA", aliases: ["CSCERCA", "CERCAR"], desc: "Cerca CadSuite: desenhar (CERCA) ou converter selecao (CERCA CONVERTER)", acao: "cerca" },
  { nome: "CERCAPADRAO", aliases: ["CSCERCAPADRAO", "CSCERCATR"], desc: "Cerca padrao TR/PL/POR com seccionamentos e aterramentos", acao: "cercaPadrao" },
  { nome: "CERCASELECAO", aliases: ["CSCERCASELECAO"], desc: "Converter selecao de linhas no padrao de cerca TR/PL/POR", acao: "cercaSelecao" },
  { nome: "CIRCULO", aliases: ["CI", "CIRC", "CIRCLE"], desc: "Desenhar circulo (centro e raio)", acao: "circulo" },
  { nome: "ARCO", aliases: ["ARC"], desc: "Desenhar arco (centro, inicio e fim)", acao: "arco" },
  { nome: "SALVAR", aliases: ["SAVE", "SALVARPROJETO"], desc: "Salvar o progresso do projeto agora (autosave/recuperacao)", acao: "salvar" },
  { nome: "INSERT", aliases: ["I", "INSERIR", "INSERIRBLOCO", "BLOCO"], desc: "Abrir paleta lateral de blocos (projeto + biblioteca) com busca e preview para inserir", acao: "insert" },
  { nome: "DESFAZER", aliases: ["U", "UNDO"], desc: "Desfazer", acao: "desfazer" },
  { nome: "REFAZER", aliases: ["RE", "REDO"], desc: "Refazer", acao: "refazer" },
  { nome: "COPIAR", aliases: ["CO", "COPY"], desc: "Copiar selecao", acao: "copiar" },
  { nome: "COLAR", aliases: ["PASTE", "COL"], desc: "Colar", acao: "colar" },
  { nome: "APAGAR", aliases: ["DEL", "ERASE", "EXCLUIR"], desc: "Excluir selecao/texto", acao: "excluir" },
  { nome: "ORGANIZAR", aliases: ["AUTO", "ORG"], desc: "Organizar anotacoes automaticamente", acao: "organizar" },
  { nome: "EXPLODIR", aliases: ["EXPLODE", "EXPLOD"], desc: "Explodir blocos, polylines e hachuras selecionados em elementos independentes", acao: "explodir" },
  { nome: "PADRONIZAR", aliases: ["PADRONIZACAO", "NORMALIZAR"], desc: "Padronizar cabos, estruturas e anotacoes do eProject pelo padrao CadSuite", acao: "padronizar" },
  { nome: "OFFSET", aliases: ["DESLOCAR", "OFF"], desc: "Offset paralelo dos cabos selecionados", acao: "offset" },
  { nome: "CALCULAR", aliases: ["CALC", "CALCULO", "ESFORCO"], desc: "Calcular esforco da rede (motor Rust)", acao: "calcular" },
  { nome: "CALCULOPOSTE", aliases: ["PORPOSTE", "VRCALC", "VAOREGULADOR", "CALCPOSTE"], desc: "Calculo de esforco por poste (vao regulador por poste)", acao: "calculoPoste" },
  { nome: "ANOTMAIS", aliases: ["AUMENTARANOT", "ESCALA+"], desc: "Aumentar a escala da anotacao selecionada (+0,1)", acao: "anotMais" },
  { nome: "ANOTMENOS", aliases: ["DIMINUIRANOT", "ESCALA-"], desc: "Diminuir a escala da anotacao selecionada (-0,1)", acao: "anotMenos" },
  { nome: "LOCALIZAR", aliases: ["FIND", "PROCURAR"], desc: "Localizar e substituir", acao: "find" },
  { nome: "CAMADAS", aliases: ["LAYERS", "FILTROS"], desc: "Camadas e filtros do desenho", acao: "camadas" },
  { nome: "ALTERACOES", aliases: ["HISTORY", "HIST"], desc: "Relatorio de alteracoes", acao: "alteracoes" },
  { nome: "ATALHOS", aliases: ["SHORTCUTS", "TECLAS"], desc: "Configurar atalhos de teclado", acao: "atalhos" },
  { nome: "ARRUAMENTO", aliases: ["RUAS", "STREETS"], desc: "Gerar arruamento OSM", acao: "arruamento" },
  { nome: "PONTE", aliases: ["NANOCAD", "BRIDGE"], desc: "Ponte nanoCAD", acao: "ponte" },
  { nome: "FUNDO", aliases: ["IMPORTARFUNDO", "BG"], desc: "Importar DXF de fundo", acao: "fundo" },
  { nome: "ANALISAR", aliases: ["PROCESSAR", "REANALISAR"], desc: "Analisar DXF + XLSX", acao: "analisar" },
  { nome: "NOVO", aliases: ["NOVODESENHO", "LIMPARPROJETO"], desc: "Criar desenho vazio para desenhar no NeoGrid", acao: "novo" },
  { nome: "DXF", aliases: ["GERAR", "EXPORTAR"], desc: "Gerar DXF final", acao: "dxf" },
  { nome: "JSON", aliases: ["EXPORTARJSON"], desc: "Salvar JSON normalizado", acao: "json" },
  { nome: "ENQUADRAR", aliases: ["FIT", "ZOOM", "Z"], desc: "Enquadrar o desenho", acao: "enquadrar" },
  { nome: "SNAP", aliases: ["OSNAP"], desc: "Alternar snap em postes/cabos", acao: "snap" },
  { nome: "GRADE", aliases: ["GRID"], desc: "Alternar snap na grade", acao: "grade" },
  { nome: "ORTO", aliases: ["ORTHO"], desc: "Alternar orto", acao: "orto" },
  { nome: "DAN", aliases: ["ANGULO", "ANGULACAO", "DIMANG"], desc: "DAN: medir angulo entre linhas/cabos e exibir angulacao dos postes", acao: "dan" },
  { nome: "GEO", aliases: ["GEORREF", "GEORREFERENCIAR", "UTM"], desc: "Georreferenciar o desenho (zona UTM e ponto de referencia)", acao: "geo" },
  { nome: "MOVERBASE", aliases: ["MOVEBASE", "BASEMOVER"], desc: "Mover a base capturada do mapa operacional (arrastar no desenho)", acao: "moverBase" },
  { nome: "ATRIBUIRPOSTE", aliases: ["ATRIBUIR", "BASEPOSTE"], desc: "Atribuir postes da base capturada a postes do desenho (ajusta a base)", acao: "atribuirPoste" },
  { nome: "REMOVERBASE", aliases: ["LIMPARBASE", "TIRARBASE"], desc: "Remover a base capturada do mapa deste projeto", acao: "removerBase" },
  { nome: "LAYOUT", aliases: ["INSERIRLAYOUT", "LAYOUTS"], desc: "Abrir layout do projeto ou de DXF/DWG (LAYOUT nome / LAYOUT ABRIR)", acao: "layout" },
  { nome: "AJUDA", aliases: ["HELP", "GUIA", "?"], desc: "Abrir o guia rapido de uso", acao: "ajuda" },
  { nome: "DIAGNOSTICO", aliases: ["COMPATIBILIDADE", "CHECK", "DIAG"], desc: "Verificar compatibilidade DWG/DXF/XLSX e saidas", acao: "diagnostico" },
  { nome: "LIMPAR", aliases: ["CLEAR", "CLS"], desc: "Limpar a linha de comando", acao: "limpar" },
  { nome: "PAINEL", aliases: ["SIDEBAR", "LATERAL"], desc: "Mostrar/ocultar o painel lateral", acao: "sidebar" },
];

function normTxt(s) {
  return String(s || "").toUpperCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
}

export function buscarComandos(termo, limite = 8) {
  const q = normTxt(termo).trim();
  if (!q) return COMANDOS.slice(0, limite);
  const starts = [], contem = [];
  for (const c of COMANDOS) {
    if (c.nome.startsWith(q) || c.aliases.some((a) => a.startsWith(q))) starts.push(c);
    else if (c.nome.includes(q) || c.desc.toUpperCase().includes(q) || c.aliases.some((a) => a.includes(q))) contem.push(c);
  }
  return starts.concat(contem).slice(0, limite);
}

export function resolverComando(linha) {
  const raw = String(linha || "").trim();
  if (!raw) return { erro: "Digite um comando." };
  const partes = raw.split(/\s+/);
  const token = normTxt(partes[0]);
  const resto = raw.slice(partes[0].length).trim();
  let cmd = null;
  for (const c of COMANDOS) {
    if (c.nome === token || c.aliases.includes(token)) { cmd = c; break; }
  }
  if (!cmd) return { erro: `Comando desconhecido: ${partes[0]} (digite AJUDA).` };
  return { cmd, acao: cmd.acao, args: resto ? resto.split(/\s+/) : [], resto: resto || "", raw };
}

export function parseCoordenada(txt) {
  const s = String(txt || "").trim().replace(/^@/, "");
  const m = s.match(/^(-?\d+(?:[.,]\d+)?)\s*[,; ]\s*(-?\d+(?:[.,]\d+)?)$/);
  if (!m) return null;
  const x = parseFloat(m[1].replace(",", "."));
  const y = parseFloat(m[2].replace(",", "."));
  return Number.isFinite(x) && Number.isFinite(y) ? [x, y] : null;
}

export function parseDistanciaMover(txt) {
  const s = String(txt == null ? "" : txt).trim();
  const m = s.match(/^([+-]?\d+(?:[.,]\d+)?)\s*m?$/i);
  if (!m) return null;
  const n = parseFloat(m[1].replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

export function iniciarCommandLine(executar) {
  const wrap = document.getElementById("epCmdline");
  const input = document.getElementById("epCmdInput");
  const histBox = document.getElementById("epCmdHistory");
  const sugBox = document.getElementById("epCmdSuggest");
  const btnClear = document.getElementById("epCmdLimpar");
  if (!wrap || !input || !histBox || !sugBox) return null;
  let hist = [], histIdx = -1, sugestoes = [], sugIdx = -1;
  let capturar = null;
  const placeholderOriginal = input.getAttribute("placeholder") || "";

  /* Mede a altura real da linha de comando (historico + sugestoes) e publica
     em --ep-cmd-reserve para que mapa/zoom/anotacoes fiquem acima dela sem
     sobreposicao. */
  const atualizarReserva = () => {
    const host = wrap.parentElement;
    if (!host) return;
    const row = wrap.querySelector(".ep-cmd-row");
    const rowH = row ? row.offsetHeight : 28;
    const histH = wrap.classList.contains("has-history") && histBox.offsetHeight > 0 ? histBox.offsetHeight + 3 : 0;
    const sugH = sugBox.classList.contains("open") && sugBox.offsetHeight > 0 ? sugBox.offsetHeight + 4 : 0;
    const reserva = Math.max(28, Math.round(rowH + Math.max(histH, sugH)));
    host.style.setProperty("--ep-cmd-reserve", reserva + "px");
  };
  const agendarReserva = () => {
    const fn = () => atualizarReserva();
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(fn);
    else setTimeout(fn, 0);
  };

  const log = (texto, tipo) => {
    const div = document.createElement("div");
    div.className = "ep-cmd-line" + (tipo ? " " + tipo : "");
    div.textContent = texto;
    histBox.appendChild(div);
    while (histBox.children.length > 80) histBox.removeChild(histBox.firstChild);
    histBox.scrollTop = histBox.scrollHeight;
    wrap.classList.add("has-history");
    agendarReserva();
  };
  const limpar = () => { histBox.innerHTML = ""; wrap.classList.remove("has-history"); fecharSug(); agendarReserva(); };
  const fecharSug = () => { sugBox.classList.remove("open"); sugestoes = []; sugIdx = -1; agendarReserva(); };
  const renderSug = () => {
    if (capturar) { fecharSug(); return; }
    const termo = input.value.trim().split(/\s+/)[0] || "";
    if (!termo || /\s/.test(input.value.trim())) { fecharSug(); return; }
    sugestoes = buscarComandos(termo, 8);
    if (!sugestoes.length) { fecharSug(); return; }
    sugIdx = 0;
    sugBox.innerHTML = "";
    sugestoes.forEach((c, i) => {
      const item = document.createElement("div");
      item.className = "ep-cmd-sug-item" + (i === 0 ? " active" : "");
      item.innerHTML = `<b>${c.nome}</b><span>${c.aliases.filter((a) => a !== c.nome).slice(0, 2).join(", ")}</span><em>${c.desc}</em>`;
      item.addEventListener("mousedown", (ev) => { ev.preventDefault(); input.value = c.nome; fecharSug(); input.focus(); });
      sugBox.appendChild(item);
    });
    sugBox.classList.add("open");
    agendarReserva();
  };
  const marcarSug = () => {
    Array.from(sugBox.children).forEach((el, i) => el.classList.toggle("active", i === sugIdx));
    if (sugBox.children[sugIdx]) sugBox.children[sugIdx].scrollIntoView({ block: "nearest" });
  };
  const executarAtual = () => {
    const texto = input.value.trim();
    if (!texto) return;
    log("› " + texto, "cmd");
    fecharSug();
    hist.unshift(texto);
    if (hist.length > 80) hist.pop();
    histIdx = -1;
    input.value = "";
    if (capturar) {
      try {
        if (capturar(texto, { log, fecharSug, input }) === true) {
          input.focus();
          return;
        }
      } catch (e) {
        log(String(e && e.message || e), "err");
        return;
      }
    }
    const res = resolverComando(texto);
    if (res.erro) { log(res.erro, "err"); return; }
    try {
      if (res.acao === "limpar") { limpar(); wrap.classList.add("has-history"); log("Linha de comando limpa.", "info"); return; }
      const r = executar(res, { log, fecharSug, blur: () => input.blur() });
      if (r && typeof r.then === "function") r.catch((e) => log(String(e && e.message || e), "err"));
      else input.blur();
    } catch (e) { log(String(e && e.message || e), "err"); }
  };

  input.addEventListener("input", renderSug);
  input.addEventListener("focus", renderSug);
  input.addEventListener("blur", () => setTimeout(fecharSug, 120));
  input.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter") {
      ev.preventDefault();
      if (sugBox.classList.contains("open") && sugIdx >= 0 && sugestoes[sugIdx] && normTxt(input.value.trim()) !== sugestoes[sugIdx].nome) {
        // se ha espaco (args), executa direto; senao completa a sugestao escolhida
        if (!/\s/.test(input.value.trim())) { input.value = sugestoes[sugIdx].nome; fecharSug(); return; }
      }
      executarAtual();
      return;
    }
    if (ev.key === "ArrowDown" && sugBox.classList.contains("open")) { ev.preventDefault(); sugIdx = Math.min(sugestoes.length - 1, sugIdx + 1); marcarSug(); return; }
    if (ev.key === "ArrowUp" && sugBox.classList.contains("open")) { ev.preventDefault(); sugIdx = Math.max(0, sugIdx - 1); marcarSug(); return; }
    if (ev.key === "Tab" && sugBox.classList.contains("open") && sugestoes[sugIdx]) { ev.preventDefault(); input.value = sugestoes[sugIdx].nome; fecharSug(); return; }
    if (ev.key === "ArrowUp" && !sugBox.classList.contains("open")) {
      if (hist.length) { histIdx = Math.min(hist.length - 1, histIdx + 1); input.value = hist[histIdx]; setTimeout(renderSug, 0); } ev.preventDefault(); return;
    }
    if (ev.key === "ArrowDown" && !sugBox.classList.contains("open")) {
      if (histIdx > 0) { histIdx--; input.value = hist[histIdx]; } else { histIdx = -1; input.value = ""; } ev.preventDefault(); return;
    }
    if (ev.key === "Escape") { ev.preventDefault(); fecharSug(); input.blur(); document.getElementById("epCanvas")?.focus(); return; }
  });
  btnClear?.addEventListener("click", limpar);
  window.addEventListener("resize", agendarReserva);
  agendarReserva();
  // clique no canvas mantem foco no canvas
  return {
    focar: () => { input.focus(); input.select(); },
    executar: (texto) => { input.value = texto; executarAtual(); },
    log,
    limpar,
    historico: () => hist.slice(),
    parseCoordenada,
    parseDistancia: parseDistanciaMover,
    definirCaptura: (fn, placeholder) => {
      capturar = typeof fn === "function" ? fn : null;
      input.setAttribute("placeholder", capturar && placeholder ? placeholder : placeholderOriginal);
      fecharSug();
    },
  };
}
