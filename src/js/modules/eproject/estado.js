/* Estado compartilhado, preferencias e utilidades do Pre-processador. */

import { $, $$ } from "../../core/dom.js";

export const LS = {
  opcoes: "neogrid_eproject_opcoes",
  modo: "neogrid_eproject_modo_blocos",
  mapa: "neogrid_eproject_mapa",
  ia: "neogrid_eproject_ia",
  sidebar: "neogrid_eproject_sidebar",
  calculo: "neogrid_eproject_calculo",
};

export function criarEditorEstado() {
  return {
    ferramenta: "select",
    snapOn: true, gridOn: true, gridPasso: 1, orto: false,
    selecionados: new Set(),
    historico: [], histIdx: -1, alteracoes: [],
    clipboard: null,
    clipboardDesenho: null,
    desenhoExtra: [],
    blocoInserir: null,
    layersOcultas: new Set(),
    mostrarDesenho: true,
    mostrarAngulacao: false,
    mostrarAncoras: true,
    filtros: {
      anotacoes0: true, pontoFoto: true, redeUm: true,
      textosMapa: false, cercas: false, simbolos: false, trafos: false, arruamento: false,
    },
    marquee: null, arrastandoAnot: null, arrastandoAnotCabo: null, arrastandoRemovido: null, arrastandoEstrutura: null, textoSelecionado: null, textoDrag: null,
    arrastando: null, arrastandoDxf: null, arrastandoCercaAnot: null, dxfSel: null,
    pendenteCabo: null,
    reancorarCabo: null,
    caboConfig: null,
    cabosCfg: { MT: null, BT: null },
    pendenteDesenho: null,
    pendenteViewport: null,
    cercaDesenho: null,
    cercaSel: [],
    cercaCfg: { tipo: "TR", fios: 10, fio: "FF", fios2: 10, fio2: "FF", espacamento: 300, noInicio: true },
    corDesenho: 7,
    espacoAtivo: "modelo",
    viewsPorEspaco: {},
    mouseMundo: null,
    mouseScreen: null,
    atalhos: {},
    ponte: { ativo: false, caminho: "", ultimoMtime: 0, timer: 0, ultimoTexto: "" },
    arrastandoView: null,
    moverCAD: null,
    deslocandoPoste: null,
    movendoBase: null,
    atribuindoPoste: null,
  };
}

export const S = {
  dxf: null,          // { name, path, text }
  dwgInfo: null,      // { nome, conversor, caminho } quando aberto via DWG
  dxfRes: null,       // resultado de lerDxf usado na última análise
  xlsx: null,         // { name, path, buffer }
  xlsRes: null,
  projeto: null,
  projetos: [],       // abas de projetos abertos (estado completo por projeto)
  projetoAtivoId: null,
  importPendente: null,
  selecionado: null,  // { tipo: "poste", numero } | { tipo: "trecho", idx }
  tab: "detalhes",
  filtroProb: "todos",
  filtroCabo: "todos",
  opcoes: { reconciliar: true, sugerirEstruturas: true, usarAnotacaoOriginal: false, toleranciaPoste: 5 },
  sidebarOculta: false,
  sidebarManual: false,
  sidebarLargura: 470,
  calculo: { resultado: null, carregando: false, erro: null, mostrarVisual: true, mostrarAngulos: true, mostrarVetor: true, area: "urbana", filtro: "todos", selecionado: null, desatualizado: false, porPoste: null, offsets: {} },
  mapa: { on: false, fonte: "esri", opacidade: 60, baseOn: false, baseOpacidade: 55, baseRotulos: true, baseCampos: null, baseCapOn: true, fundoClaro: false },
  base: null,
  baseRevisao: null,
  selecaoCabos: new Set(),
  filtroCaboTexto: "",
  editor: criarEditorEstado(),
  view: { scale: 1, ox: 0, oy: 0, fitted: false },
  canvas: { w: 0, h: 0, dpr: 1 },
  drag: null,
  hover: null,
  baseHover: null,
  picks: { postes: [], estruturas: [], cabos: [], anotacoes: [], anotCabo: [], anotDxf: [], entidades: [], grips: [] },
  rot: { ativo: false, modo: null, numero: null, chave: null, original: 0, offset: null },
  ia: {
    msgs: [], enviando: false, ouvindo: false, anexos: [], modelos: [], provedor: "opencode",
    cfg: {
      provider: "opencode", apiKey: "", chaves: {}, model: "deepseek-v4.1-flash",
      baseUrl: "https://opencode.ai/inference/openai/v1", mcp: [],
      sttMode: "auto", sttModel: "gpt-4o-mini-transcribe", sttBaseUrl: "https://api.openai.com/v1", sttApiKey: "",
      previa: true, preferencias: "",
      agente: "auto", regrasProjeto: "",
      perfis: {}, perfilAtivo: "", playbooksCustom: [], correcoesAprovadas: [],
    },
  },
  tiles: null,
  raf: null,
  modal: null,
  iniciado: false,
};

const fmt = (n) => (n == null || n === "" ? "—" : String(n));
export const escapeHtml = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;")
  .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
export const baseName = (p) => String(p || "").replace(/\\/g, "/").split("/").pop();

export function mostrarLoading(txt) {
  const el = $("#epLoading");
  if (!el) return;
  $("#epLoadingText").textContent = txt || "Processando…";
  el.classList.remove("hidden");
}
export function ocultarLoading() { $("#epLoading")?.classList.add("hidden"); }

export function b64ParaBuffer(b64) {
  const bin = atob(b64 || "");
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return u8.buffer;
}

/* ---------------------------------------------------------- opcoes -------- */
export function carregarPreferencias() {
  try {
    const o = JSON.parse(localStorage.getItem(LS.opcoes) || "null");
    if (o) Object.assign(S.opcoes, o);
  } catch (e) { /* */ }
  try {
    const m = JSON.parse(localStorage.getItem(LS.mapa) || "null");
    if (m) Object.assign(S.mapa, m);
  } catch (e) { /* */ }
  try {
    const ia = JSON.parse(localStorage.getItem(LS.ia) || "null");
    if (ia) Object.assign(S.ia.cfg, ia);
  } catch (e) { /* */ }
  S.sidebarOculta = false;
  S.sidebarManual = false;
  try {
    const w = Number(localStorage.getItem("neogrid_eproject_sidebar_w") || "0");
    if (Number.isFinite(w) && w >= 260 && w <= 1600) S.sidebarLargura = w;
  } catch (e) { /* */ }
  try {
    const calc = JSON.parse(localStorage.getItem(LS.calculo) || "null");
    if (calc) {
      if (calc.area === "rural" || calc.area === "urbana") S.calculo.area = calc.area;
      if (typeof calc.mostrarVisual === "boolean") S.calculo.mostrarVisual = calc.mostrarVisual;
      if (typeof calc.mostrarAngulos === "boolean") S.calculo.mostrarAngulos = calc.mostrarAngulos;
  if (typeof calc.mostrarVetor === "boolean") S.calculo.mostrarVetor = calc.mostrarVetor;
    }
  } catch (e) { /* */ }
  sincronizarPreferenciasUI();
}
export function salvarOpcoes() {
  const elRec = $("#epOptReconciliar"); if (elRec) S.opcoes.reconciliar = elRec.checked;
  const elEst = $("#epOptEstruturas"); if (elEst) S.opcoes.sugerirEstruturas = elEst.checked;
  const elOri = $("#epOptOriginal"); if (elOri) S.opcoes.usarAnotacaoOriginal = elOri.checked;
  const elTol = $("#epOptTolerancia");
  if (elTol) {
    let t = parseFloat(String(elTol.value || "5").replace(",", "."));
    if (!Number.isFinite(t) || t <= 0) t = 5;
    S.opcoes.toleranciaPoste = t;
  }
  try { localStorage.setItem(LS.opcoes, JSON.stringify(S.opcoes)); } catch (e) { /* */ }
}
export function sincronizarPreferenciasUI() {
  if ($("#epOptReconciliar")) $("#epOptReconciliar").checked = !!S.opcoes.reconciliar;
  if ($("#epOptEstruturas")) $("#epOptEstruturas").checked = !!S.opcoes.sugerirEstruturas;
  if ($("#epOptOriginal")) $("#epOptOriginal").checked = !!S.opcoes.usarAnotacaoOriginal;
  if ($("#epOptTolerancia")) $("#epOptTolerancia").value = S.opcoes.toleranciaPoste;
  if ($("#epMapOn")) {
    $("#epMapOn").checked = !!S.mapa.on;
    $("#epMapSource").value = S.mapa.fonte === "osm" ? "osm" : "esri";
    $("#epMapOpacity").value = String(S.mapa.opacidade);
    $("#epMapOpacityVal").textContent = Math.round(S.mapa.opacidade) + "%";
    if ($("#epBaseOn")) $("#epBaseOn").checked = !!S.mapa.baseOn;
    if ($("#epBaseOpacity")) {
      $("#epBaseOpacity").value = String(S.mapa.baseOpacidade ?? 55);
      $("#epBaseOpacityVal").textContent = Math.round(S.mapa.baseOpacidade ?? 55) + "%";
    }
    if ($("#epBaseRotulos")) $("#epBaseRotulos").checked = S.mapa.baseRotulos !== false;
    if ($("#epBaseCapOn")) $("#epBaseCapOn").checked = S.mapa.baseCapOn !== false;
    if ($("#epBtnFundo")) {
      const ic = $("#epFundoIcon");
      if (ic) ic.setAttribute("href", S.mapa.fundoClaro ? "#i-sun" : "#i-moon");
      const titulo = S.mapa.fundoClaro ? "Fundo claro (clique para escuro)" : "Fundo escuro (clique para claro)";
      $("#epBtnFundo").title = titulo;
      $("#epBtnFundo").setAttribute("aria-label", titulo);
    }
  }
  if ($("#epBuscaCabos")) $("#epBuscaCabos").value = S.filtroCaboTexto || "";
  if ($("#epCalcArea")) $("#epCalcArea").value = S.calculo.area === "rural" ? "rural" : "urbana";
  if ($("#epCalcVisual")) $("#epCalcVisual").checked = !!S.calculo.mostrarVisual;
  if ($("#epCalcAngulos")) $("#epCalcAngulos").checked = !!S.calculo.mostrarAngulos;
  if ($("#epIaKey")) {
    if ($("#epIaProvider")) $("#epIaProvider").value = S.ia.cfg.provider || "opencode";
    $("#epIaKey").value = S.ia.cfg.apiKey || "";
    if ($("#epIaModel")) {
      const sel = $("#epIaModel");
      const atual = S.ia.cfg.model || "";
      if (atual && !Array.from(sel.options || []).some((o) => o.value === atual)) {
        const opt = document.createElement("option");
        opt.value = atual; opt.textContent = atual;
        sel.appendChild(opt);
      }
      if (atual) sel.value = atual;
    }
    if ($("#epIaModelCustom")) $("#epIaModelCustom").value = S.ia.cfg.model || "";
    if ($("#epIaBase")) $("#epIaBase").value = S.ia.cfg.baseUrl || "";
    if ($("#epIaModelBadge")) $("#epIaModelBadge").textContent = S.ia.cfg.model ? "· " + S.ia.cfg.model : "";
    const mcpEl = $("#epIaMcp");
    if (mcpEl && document.activeElement !== mcpEl) {
      const lista = Array.isArray(S.ia.cfg.mcp) ? S.ia.cfg.mcp : [];
      mcpEl.value = lista.length ? JSON.stringify(lista, null, 2) : "";
    }
  }
}

export function acharPoste(numero) {
  if (!S.projeto) return null;
  return S.projeto.postes.find((p) => p.numero === numero) || null;
}
export function acharTrecho(idx) {
  if (!S.projeto) return null;
  return S.projeto.trechos[idx] || null;
}
