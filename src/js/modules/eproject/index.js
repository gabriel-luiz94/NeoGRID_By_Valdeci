/* Modulo Pre-processador eProject -> CadSuite (NeoGrid).
   Nova entrada da sidebar: importa DXF+XLSX do eProject, resolve blocos,
   cabos e estruturas, visualiza no canvas (com mapa e blocos CAD reais),
   permite editar e exporta o DXF final pronto para o CAD. */

import { $, $$ } from "../../core/dom.js";
import { bus } from "../../core/bus.js";
import { toast } from "../../ui/toast.js";
import { lerDxf, escreverDxf, corAciAdaptativa } from "./dxf.js";
import { lerXlsx } from "./xlsx.js";
import { analisar, revalidarEstruturas, resumo, projetoParaJson } from "./analise.js";
import { desenharMapa, CacheTiles } from "./mapa.js";
import {
  S, LS, escapeHtml, baseName, mostrarLoading, ocultarLoading, b64ParaBuffer, criarEditorEstado,
  acharPoste, acharTrecho, carregarPreferencias, salvarOpcoes, sincronizarPreferenciasUI,
} from "./estado.js";
import { criarModais } from "./modais.js";
import { criarIA } from "./ia.js";
import { carregarBaseFundo } from "./base.js";
import { linhasAnotacaoPoste, anotacaoPoste, ANOT, bboxAnotacao, anotacaoCabo, contextoAnotacoesCabos, ANOT_CABO } from "./anotacao.js";
import { extrairArruamento } from "./arruamento.js";
import { carregarAtalhos, acaoDoEvento, ACOES_ATALHO } from "./atalhos.js";
import { iniciarCommandLine } from "./cmdline.js";
import * as editor from "./editor.js";
import { descricaoFinal } from "./catalogo.js";
import { estiloTexto, caixaTexto, mundoParaLocal, localParaMundo, ESTILOS_TEXTO, CORES_TEXTO, normalizarEstilo, normalizarHalign, normalizarValign } from "./texto.js";
import { geoConfig, temGeo, definirGeo, detectarGeo, utmDeDesenho, desenhoDeUtm, bboxDesenho } from "./geo.js";
import { abrirColorPicker, atualizarBotaoCor, htmlBotaoCor, normalizarCor, cssDaCor, rotuloCor } from "./cores.js";

let modaisApi = null;
let iaApi = null;
let cmdlineApi = null;

/* Contexto passado ao editor.js para atualizar a UI depois de cada operacao. */
const editorCtx = {
  after: () => afterEditor(),
  toast: (titulo, msg) => toast.info(titulo, msg),
};
function afterEditor() {
  if (!S.projeto) return;
  const ed = S.editor;
  const validos = new Set();
  for (const k of ed.selecionados) {
    if (k.startsWith("poste:")) { if (acharPoste(Number(k.slice(6)))) validos.add(k); }
    else if (k.startsWith("trecho:")) { if (acharTrecho(Number(k.slice(7)))) validos.add(k); }
  }
  ed.selecionados = validos;
  if (ed.dxfSel && !((listaDesenhoAtiva() || [])[ed.dxfSel.entIdx])) ed.dxfSel = null;
  if (S.selecionado) {
    if (S.selecionado.tipo === "poste" && !acharPoste(S.selecionado.numero)) S.selecionado = null;
    else if (S.selecionado.tipo === "trecho" && !acharTrecho(S.selecionado.idx)) S.selecionado = null;
  }
  if (ed.selecionados.size) {
    const k = Array.from(ed.selecionados)[ed.selecionados.size - 1];
    if (!S.selecionado) {
      if (k.startsWith("poste:")) S.selecionado = { tipo: "poste", numero: Number(k.slice(6)) };
      else S.selecionado = { tipo: "trecho", idx: Number(k.slice(7)) };
    }
  } else S.selecionado = null;
  if (S.calculo && S.calculo.resultado) S.calculo.desatualizado = true;
  atualizarSelecaoListas();
  renderTudo();
  atualizarToolbarEditor();
  draw();
}
function chaveItem(item) {
  return item.tipo === "poste" ? editor.chavePoste(item.numero) : editor.chaveTrecho(item.idx);
}
function estaSelecionadoPoste(numero) { return S.editor.selecionados.has(editor.chavePoste(numero)); }
function estaSelecionadoTrecho(idx) { return S.editor.selecionados.has(editor.chaveTrecho(idx)); }
function itensSelecionados() {
  const out = [];
  for (const k of S.editor.selecionados) {
    if (k.startsWith("poste:")) {
      const n = Number(k.slice(6));
      if (acharPoste(n)) out.push({ tipo: "poste", numero: n });
    } else if (k.startsWith("trecho:")) {
      const idx = Number(k.slice(7));
      if (acharTrecho(idx)) out.push({ tipo: "trecho", idx });
    }
  }
  return out;
}
function definirSelecao(itens, primario) {
  S.editor.textoSelecionado = null;
  S.editor.dxfSel = null;
  const uniq = new Map();
  for (const it of itens || []) if (it) uniq.set(chaveItem(it), it);
  S.editor.selecionados = new Set(uniq.keys());
  S.selecionado = primario || (uniq.size ? Array.from(uniq.values())[uniq.size - 1] : null);
  atualizarSelecaoListas();
  renderSelectionBar();
  renderDetalhes();
  atualizarToolbarEditor();
  draw();
}
function atualizarToolbarEditor() {
  const ed = S.editor;
  $$("#epEditBar [data-ep-tool]").forEach((b) => b.classList.toggle("active", b.dataset.epTool === ed.ferramenta));
  $("#epTglSnap")?.classList.toggle("active", !!ed.snapOn);
  $("#epTglGrade")?.classList.toggle("active", !!ed.gridOn);
  $("#epTglOrto")?.classList.toggle("active", !!ed.orto);
  $("#epBtnDan")?.classList.toggle("active", !!ed.mostrarAngulacao);
  const bu = $("#epBtnUndo"); if (bu) bu.disabled = ed.histIdx <= 0;
  const br = $("#epBtnRedo"); if (br) br.disabled = ed.histIdx >= ed.historico.length - 1;
  const ec = $("#epEditCount"); if (ec) ec.textContent = String(ed.alteracoes.length);
  const bc = $("#epBtnAlteracoes"); if (bc) bc.title = `Relatório de alterações (${ed.alteracoes.length})`;
  const bp = $("#epBtnPonte"); if (bp) bp.classList.toggle("active", !!ed.ponte.ativo);
  const pg = $("#epBtnPonte");
  if (pg) pg.title = ed.ponte.ativo ? `Ponte ativa: ${ed.ponte.caminho}` : "Ponte nanoCAD (monitorar DXF salvo)";
  // Barra de status estilo CAD
  const marcarSt = (id, on) => {
    const el = $(id); if (!el) return;
    el.classList.toggle("on", !!on);
    el.setAttribute("aria-pressed", on ? "true" : "false");
  };
  marcarSt("#epStSnap", ed.snapOn);
  marcarSt("#epStGrade", ed.gridOn);
  marcarSt("#epStOrto", ed.orto);
  const nomes = { select: "Selecionar", mover: "Mover", poste: "Poste", "cabo-mt": "Cabo MT", "cabo-bt": "Cabo BT",
    dividir: "Dividir", aparar: "Aparar", estender: "Estender", anotacao: "Anotação", texto: "Texto",
    linha: "Linha", polilinha: "Polilinha", retangulo: "Retângulo", circulo: "Círculo", arco: "Arco" };
  const stTool = $("#epStatusTool");
  if (stTool) stTool.textContent = nomes[ed.ferramenta] || ed.ferramenta;
}

const FONT_UI = '"Inter Variable", "Inter", "Segoe UI", system-ui, sans-serif';

/* ------------------------------------------------- projetos em abas ------- */
let seqProjeto = 0;
function estadoCalculoInicial() {
  const atual = S.calculo || {};
  return {
    resultado: null, carregando: false, erro: null,
    mostrarVisual: atual.mostrarVisual !== false,
    mostrarAngulos: atual.mostrarAngulos !== false,
    area: atual.area === "rural" ? "rural" : "urbana",
    filtro: "todos", selecionado: null, desatualizado: false,
  };
}
function abaAtiva() {
  return (S.projetos || []).find((t) => t.id === S.projetoAtivoId) || null;
}
function salvarEstadoProjetoAtivo() {
  const tab = abaAtiva();
  if (!tab) return;
  tab.projeto = S.projeto;
  tab.dxf = S.dxf; tab.xlsx = S.xlsx; tab.xlsRes = S.xlsRes; tab.dxfRes = S.dxfRes; tab.dwgInfo = S.dwgInfo;
  tab.view = S.view; tab.editor = S.editor; tab.calculo = S.calculo; tab.selecionado = S.selecionado;
  tab.base = S.base; tab.baseRevisao = S.baseRevisao; tab.tab = S.tab;
  tab.filtroProb = S.filtroProb; tab.filtroCabo = S.filtroCabo; tab.filtroCaboTexto = S.filtroCaboTexto;
  tab.selecaoCabos = S.selecaoCabos;
}
function selecionarAbaSidebar(nome) {
  S.tab = nome || "detalhes";
  $$("#epTabs .ep-tab").forEach((b) => b.classList.toggle("active", b.dataset.epTab === S.tab));
  $$(".ep-panel").forEach((p) => p.classList.toggle("active", p.id === "epPanel" + S.tab[0].toUpperCase() + S.tab.slice(1)));
}
/* ------------------------------------------------- espacos de layout ------ */
let seqLayout = 0;
function layoutsProjeto() {
  if (!S.projeto) return [];
  if (!Array.isArray(S.projeto.layouts)) S.projeto.layouts = [];
  return S.projeto.layouts;
}
function espacoAtivoId() { return (S.editor && S.editor.espacoAtivo) || "modelo"; }
function layoutAtivo() {
  const id = espacoAtivoId();
  if (!S.projeto || id === "modelo") return null;
  return (S.projeto.layouts || []).find((l) => l.id === id) || null;
}
function listaDesenhoAtiva() {
  const lay = layoutAtivo();
  if (lay) {
    if (!Array.isArray(lay.desenho)) lay.desenho = [];
    return lay.desenho;
  }
  if (!S.projeto) return [];
  if (!Array.isArray(S.projeto.desenho)) S.projeto.desenho = [];
  return S.projeto.desenho;
}
function viewParaLista(lista, c) {
  const b = bboxListaEntidades(lista);
  const w = Math.max(200, c && c.w ? c.w : 900);
  const h = Math.max(200, c && c.h ? c.h : 600);
  if (!b) return { scale: 1, ox: w / 2, oy: h / 2, fitted: true };
  const margem = { esq: 40, dir: 40, topo: 56, base: 148 };
  const availW = Math.max(80, w - margem.esq - margem.dir);
  const availH = Math.max(80, h - margem.topo - margem.base);
  const larg = Math.max(1e-3, b.x2 - b.x1), alt = Math.max(1e-3, b.y2 - b.y1);
  let sc = Math.min(availW / larg, availH / alt);
  if (!Number.isFinite(sc) || sc <= 0) sc = 1;
  sc = Math.max(sc, 1e-5);
  const cx = (b.x1 + b.x2) / 2, cy = (b.y1 + b.y2) / 2;
  const cxTela = margem.esq + availW / 2, cyTela = margem.topo + availH / 2;
  return { scale: sc, ox: cxTela - cx * sc, oy: cyTela + cy * sc, fitted: true };
}
function renderLayoutTabs() {
  const box = $("#epLayoutTabs");
  if (!box) return;
  if (!S.projeto) { box.classList.add("hidden"); box.innerHTML = ""; return; }
  box.classList.remove("hidden");
  const atual = espacoAtivoId();
  const layouts = layoutsProjeto();
  if (atual !== "modelo" && !layouts.some((l) => l.id === atual)) {
    S.editor.espacoAtivo = "modelo";
  }
  box.innerHTML = "";
  const criar = (id, nome, fechar) => {
    const el = document.createElement("div");
    el.className = "ep-layout-tab" + (espacoAtivoId() === id ? " active" : "");
    el.title = id === "modelo" ? "Espaço do desenho (Model)" : `Layout ${nome} — clique para ver/copiar blocos`;
    el.innerHTML = `<span>${escapeHtml(nome)}</span>${fechar ? '<span class="ep-layout-tab-x" role="button" aria-label="Remover layout" title="Remover layout">×</span>' : ""}`;
    el.addEventListener("click", (ev) => {
      if (ev.target.closest(".ep-layout-tab-x")) return;
      trocarEspacoLayout(id);
    });
    el.querySelector(".ep-layout-tab-x")?.addEventListener("click", (ev) => { ev.stopPropagation(); removerLayout(id); });
    box.appendChild(el);
  };
  criar("modelo", "Modelo", false);
  for (const l of layouts) criar(l.id, l.nome || "Layout", true);
}
function trocarEspacoLayout(id) {
  if (!S.projeto) return;
  const layouts = layoutsProjeto();
  if (id !== "modelo" && !layouts.some((l) => l.id === id)) id = "modelo";
  const atual = espacoAtivoId();
  if (atual === id) { renderLayoutTabs(); return; }
  S.editor.viewsPorEspaco = S.editor.viewsPorEspaco || {};
  S.editor.viewsPorEspaco[atual] = { scale: S.view.scale, ox: S.view.ox, oy: S.view.oy, fitted: S.view.fitted };
  S.editor.espacoAtivo = id;
  S.editor.dxfSel = null;
  S.editor.selecionados = new Set();
  S.editor.textoSelecionado = null;
  S.editor.marquee = null;
  S.editor.arrastandoDxf = null;
  S.editor.pendenteDesenho = null;
  S.editor.pendenteCabo = null;
  S.selecionado = null;
  S.hover = null;
  if (S.editor.ferramenta !== "select") S.editor.ferramenta = "select";
  const c = S.canvas;
  const salvo = S.editor.viewsPorEspaco[id];
  if (salvo && Number(salvo.scale) > 0) {
    S.view = { scale: salvo.scale, ox: salvo.ox, oy: salvo.oy, fitted: salvo.fitted !== false };
  } else if (id === "modelo") {
    S.view = { scale: S.view.scale || 1, ox: S.view.ox || 0, oy: S.view.oy || 0, fitted: false };
    fitView();
  } else {
    const lay = layoutAtivo();
    S.view = viewParaLista(lay ? lay.desenho : [], c);
  }
  S._bgKey = null;
  S._projToken = (S._projToken || 0) + 1;
  renderLayoutTabs();
  atualizarSelecaoListas();
  renderSelectionBar();
  renderDetalhes();
  atualizarToolbarEditor();
  draw();
  if ($("#epHud")) $("#epHud").textContent = layoutAtivo() ? ("Layout " + layoutAtivo().nome) : "Modelo";
}
function removerLayout(id) {
  const lista = layoutsProjeto();
  const idx = lista.findIndex((l) => l.id === id);
  if (idx < 0) return;
  const nome = lista[idx].nome || "Layout";
  const eraAtivo = espacoAtivoId() === id;
  lista.splice(idx, 1);
  if (eraAtivo) {
    S.editor.espacoAtivo = "modelo";
    S.editor.dxfSel = null; S.editor.selecionados = new Set();
    const salvo = (S.editor.viewsPorEspaco || {})["modelo"];
    if (salvo && salvo.scale > 0) S.view = { ...salvo };
    else fitView();
    S._bgKey = null;
    S._projToken = (S._projToken || 0) + 1;
  }
  if (S.projeto) S.projeto._desenhoRev = (S.projeto._desenhoRev || 0) + 1;
  renderLayoutTabs();
  renderTudo();
  atualizarToolbarEditor();
  draw();
  toast.info("Layout removido", nome);
}

function renderProjTabs() {
  const box = $("#epProjTabs");
  if (!box) return;
  box.innerHTML = "";
  for (const tab of S.projetos || []) {
    const el = document.createElement("div");
    el.className = "ep-proj-tab" + (tab.id === S.projetoAtivoId ? " active" : "");
    el.title = tab.nome;
    const alterado = tab.editor && ((tab.editor.historico && tab.editor.historico.length > 1) || (tab.editor.alteracoes && tab.editor.alteracoes.length > 0));
    el.innerHTML = `<span class="ep-proj-estado${alterado ? " dirty" : ""}"></span><span class="ep-proj-nome">${escapeHtml(tab.nome)}</span><span class="ep-proj-fechar" title="Fechar projeto" role="button" aria-label="Fechar projeto">×</span>`;
    el.addEventListener("click", (ev) => {
      if (ev.target.closest(".ep-proj-fechar")) return;
      ativarProjeto(tab.id);
    });
    el.querySelector(".ep-proj-fechar")?.addEventListener("click", (ev) => {
      ev.stopPropagation();
      fecharProjeto(tab.id);
    });
    box.appendChild(el);
  }
}
function carregarProjetoNaTela(tab) {
  const atalhos = S.editor ? S.editor.atalhos : {};
  S.projetoAtivoId = tab.id;
  S.projeto = tab.projeto || null;
  S.dxf = tab.dxf || null; S.xlsx = tab.xlsx || null; S.xlsRes = tab.xlsRes || null;
  S.dxfRes = tab.dxfRes || null; S.dwgInfo = tab.dwgInfo || null;
  S.view = tab.view || { scale: 1, ox: 0, oy: 0, fitted: false };
  S.editor = tab.editor || criarEditorEstado();
  if (!S.editor.atalhos || !Object.keys(S.editor.atalhos).length) S.editor.atalhos = atalhos || {};
  S.calculo = tab.calculo || estadoCalculoInicial();
  S.selecionado = tab.selecionado || null;
  S.base = tab.base || null; S.baseRevisao = tab.baseRevisao || null;
  S.filtroProb = tab.filtroProb || "todos";
  S.filtroCabo = tab.filtroCabo || "todos";
  S.filtroCaboTexto = tab.filtroCaboTexto || "";
  S.selecaoCabos = tab.selecaoCabos || new Set();
  S.hover = null;
  S._projToken = (S._projToken || 0) + 1;
  S._bgKey = null;
  selecionarAbaSidebar(tab.tab || S.tab || "detalhes");
  renderProjTabs();
  atualizarArquivosUI();
  renderTudo();
  atualizarToolbarEditor();
  sincronizarPreferenciasUI();
  if (isVisible()) resizeCanvas();
  draw();
}
function ativarProjeto(id) {
  if (!id || id === S.projetoAtivoId) return;
  const alvo = (S.projetos || []).find((t) => t.id === id);
  if (!alvo) return;
  salvarEstadoProjetoAtivo();
  carregarProjetoNaTela(alvo);
}
function fecharProjeto(id) {
  const idx = (S.projetos || []).findIndex((t) => t.id === id);
  if (idx < 0) return;
  const eraAtivo = id === S.projetoAtivoId;
  if (!eraAtivo) salvarEstadoProjetoAtivo();
  S.projetos.splice(idx, 1);
  if (!S.projetos.length) {
    S.projetoAtivoId = null; S.projeto = null; S.dxf = null; S.xlsx = null; S.xlsRes = null;
    S.dxfRes = null; S.dwgInfo = null; S.selecionado = null; S.base = null; S.baseRevisao = null;
    S.editor = criarEditorEstado(); S.calculo = estadoCalculoInicial(); S.selecaoCabos = new Set();
    S._projToken = (S._projToken || 0) + 1; S._bgKey = null;
    renderProjTabs(); atualizarArquivosUI(); renderTudo(); atualizarToolbarEditor(); draw();
    return;
  }
  if (eraAtivo) {
    const prox = S.projetos[Math.min(idx, S.projetos.length - 1)];
    S.projetoAtivoId = null;
    carregarProjetoNaTela(prox);
  } else {
    renderProjTabs();
  }
}
function nomeProjetoSugerido(dxf, xlsx) {
  const bruto = (dxf && (dxf.name || dxf.path)) || (xlsx && (xlsx.name || xlsx.path)) || "";
  let nome = baseName(bruto).replace(/\.(dxf|dwg|xlsx)$/i, "").replace(/_DXF$/i, "").replace(/_PROJETO$/i, "");
  if (!nome) nome = "Projeto " + (seqProjeto + 1);
  const usados = new Set((S.projetos || []).map((t) => t.nome));
  let final = nome, n = 2;
  while (usados.has(final)) final = `${nome} (${n++})`;
  return final;
}
function criarAbaProjeto(opts) {
  if (S.projetoAtivoId) salvarEstadoProjetoAtivo();
  const id = "proj" + (++seqProjeto);
  const atalhos = S.editor ? S.editor.atalhos : {};
  const tab = { id, nome: opts.nome || ("Projeto " + seqProjeto), projeto: opts.projeto || null };
  S.projetos.push(tab);
  S.projetoAtivoId = id;
  S.projeto = tab.projeto;
  S.dxf = opts.dxf || null; S.xlsx = opts.xlsx || null; S.xlsRes = opts.xlsRes || null;
  S.dxfRes = opts.dxfRes || null; S.dwgInfo = opts.dwgInfo || null;
  S.editor = criarEditorEstado();
  S.editor.atalhos = atalhos || {};
  editor.resetarEditor();
  S.calculo = estadoCalculoInicial();
  S.selecionado = null; S.base = null; S.baseRevisao = null;
  S.filtroProb = "todos"; S.filtroCabo = "todos"; S.filtroCaboTexto = "";
  S.selecaoCabos = new Set();
  S.hover = null;
  S._projToken = (S._projToken || 0) + 1;
  S._bgKey = null;
  if (opts.viewInicial) S.view = opts.viewInicial;
  else {
    S.view = { scale: 1, ox: 0, oy: 0, fitted: false };
    if (S.canvas.w) fitView();
    else S.view = { scale: 1, ox: 0, oy: 0, fitted: true };
  }
  selecionarAbaSidebar("pendencias");
  salvarEstadoProjetoAtivo();
  renderProjTabs();
  atualizarArquivosUI();
  renderTudo();
  atualizarToolbarEditor();
  sincronizarPreferenciasUI();
  if (isVisible()) resizeCanvas();
  draw();
  return tab;
}

function lerArquivoEscolhidoProjeto(kind) {
  return new Promise((resolve) => {
    if (window.desktop?.eprojectOpenFile) {
      Promise.resolve(window.desktop.eprojectOpenFile(kind)).then((r) => resolve(r || { canceled: true })).catch((e) => resolve({ canceled: false, error: e.message || String(e) }));
      return;
    }
    const inp = document.createElement("input");
    inp.type = "file";
    inp.accept = kind === "xlsx" ? ".xlsx" : ".dxf,.dwg";
    inp.style.display = "none";
    document.body.appendChild(inp);
    inp.onchange = async () => {
      const f = inp.files && inp.files[0];
      inp.remove();
      if (!f) { resolve({ canceled: true }); return; }
      try {
        const buf = await f.arrayBuffer();
        resolve({ canceled: false, name: f.name, path: "", buffer: buf });
      } catch (e) { resolve({ canceled: false, error: e.message || String(e) }); }
    };
    inp.click();
  });
}
async function escolherArquivoProjeto(kind) {
  if (!S.importPendente) S.importPendente = { dxf: null, xlsx: null };
  try {
    const r = await lerArquivoEscolhidoProjeto(kind);
    if (!r || r.canceled) return { canceled: true };
    if (r.error) throw new Error(r.error);
    if (kind === "xlsx") {
      const buffer = r.buffer instanceof ArrayBuffer ? r.buffer : new Uint8Array(r.base64 ? b64ParaBuffer(r.base64) : []).buffer;
      S.importPendente.xlsx = { name: r.name || "planilha.xlsx", path: r.path || "", buffer };
      toast.success("XLSX selecionado", S.importPendente.xlsx.name);
      return { ok: true, name: S.importPendente.xlsx.name };
    }
    let nome = r.name || baseName(r.path || "") || "desenho.dxf";
    let buffer = r.buffer instanceof ArrayBuffer ? r.buffer : new Uint8Array(b64ParaBuffer(r.base64)).buffer;
    let infoDwg = null;
    if (/\.dwg$/i.test(nome)) {
      if (!window.desktop?.eprojectConvertDwg) throw new Error("Abrir DWG requer o app desktop (conversão nativa acadrust).");
      mostrarLoading("Convertendo DWG para DXF…");
      const conv = await window.desktop.eprojectConvertDwg(r.path || nome);
      if (!conv || !conv.ok) throw new Error((conv && conv.error) || "Falha ao converter DWG.");
      buffer = b64ParaBuffer(conv.base64);
      const nomeOriginal = nome;
      nome = conv.name || nome.replace(/\.dwg$/i, ".dxf");
      infoDwg = { nome: nomeOriginal, conversor: conv.conversor || "acadrust", caminho: r.path || "" };
    }
    const texto = new TextDecoder("utf-8").decode(buffer);
    S.importPendente.dxf = { name: nome, path: r.path || "", text: texto, dwgInfo: infoDwg, originalName: infoDwg ? infoDwg.nome : nome };
    toast.success(infoDwg ? "DWG convertido" : "DXF selecionado", nome + (infoDwg ? " · via " + baseName(infoDwg.conversor) : ""));
    return { ok: true, name: nome };
  } catch (e) {
    toast.error("Falha ao escolher arquivo", e.message || String(e));
    return { error: e.message || String(e) };
  } finally {
    ocultarLoading();
  }
}
async function finalizarImportacao() {
  const pend = S.importPendente;
  if (!pend || !(pend.dxf || pend.xlsx)) throw new Error("Escolha ao menos um DXF/DWG ou XLSX.");
  mostrarLoading("Pré-processando o projeto…");
  try {
    await new Promise((r) => setTimeout(r, 20));
    const dxfRes = pend.dxf ? lerDxf(pend.dxf.text, { toleranciaPoste: S.opcoes.toleranciaPoste }) : null;
    if (dxfRes) dxfRes.caminho = pend.dxf.path || pend.dxf.name;
    const xlsRes = pend.xlsx ? await lerXlsx(pend.xlsx.buffer) : null;
    if (xlsRes) xlsRes.caminho = pend.xlsx.path || pend.xlsx.name;
    const projeto = analisar({ dxf: dxfRes, xlsx: xlsRes, opcoes: S.opcoes });
    const dxfObj = pend.dxf ? { name: pend.dxf.name, path: pend.dxf.path || "", text: pend.dxf.text, dwgInfo: pend.dxf.dwgInfo || null } : null;
    const xlsxObj = pend.xlsx ? { name: pend.xlsx.name, path: pend.xlsx.path || "", buffer: pend.xlsx.buffer } : null;
    const tab = criarAbaProjeto({
      nome: nomeProjetoSugerido(pend.dxf, pend.xlsx), projeto,
      dxf: dxfObj, xlsx: xlsxObj, xlsRes, dxfRes, dwgInfo: pend.dxf && pend.dxf.dwgInfo ? pend.dxf.dwgInfo : null,
    });
    S.importPendente = { dxf: null, xlsx: null };
    const r = resumo(projeto);
    toast.success("Projeto aberto", `${tab.nome} · ${r.postes} postes · ${r.trechos} trechos · ${r.convertidos} convertidos · ${r.originais} anotação original`);
    return tab;
  } catch (e) {
    toast.error("Falha ao analisar", e.message || String(e));
    throw e;
  } finally { ocultarLoading(); }
}
/* Altura de texto DXF = altura das maiusculas (cap height). No canvas o font-size
   e o tamanho "em"; para Arial/Inter a cap height e ~0.72 em. */
const FONT_EM = 4 / 3;
/* ---------------------------------------------------------- arquivos ------ */
async function abrirArquivo(tipo) {
  const ehFundo = tipo === "fundo";
  const ehDxf = tipo === "dxf" || ehFundo;
  try {
    let nome = "", caminho = "", buffer = null, infoDwg = null;
    if (window.desktop?.eprojectOpenFile) {
      const r = await window.desktop.eprojectOpenFile(ehFundo ? "dxf" : tipo);
      if (!r || r.canceled) return;
      if (r.error) throw new Error(r.error);
      nome = r.name || baseName(r.path || "");
      caminho = r.path || "";
      buffer = b64ParaBuffer(r.base64 || "");
    } else {
      // fallback (modo web/dev sem Tauri)
      const inp = document.createElement("input");
      inp.type = "file";
      inp.accept = ehDxf ? ".dxf,.dwg" : ".xlsx";
      inp.style.display = "none";
      document.body.appendChild(inp);
      const escolhido = await new Promise((resolve) => {
        inp.onchange = () => resolve(inp.files && inp.files[0]);
        inp.click();
      });
      inp.remove();
      if (!escolhido) return;
      nome = escolhido.name;
      buffer = await escolhido.arrayBuffer();
    }
    if (ehFundo) {
      const texto = new TextDecoder("utf-8").decode(buffer);
      const res = lerDxf(texto, { toleranciaPoste: S.opcoes.toleranciaPoste });
      S.editor.desenhoExtra.push({ nome, caminho, desenho: res.desenho || [] });
      toast.success("Fundo DXF importado", `${nome} · ${(res.desenho || []).length} entidade(s)`);
      draw();
      return;
    }
    if (ehDxf && /\.dwg$/i.test(nome)) {
      if (!window.desktop?.eprojectConvertDwg) {
        throw new Error("Abrir DWG requer o app desktop (conversão nativa acadrust) ou salve como DXF no nanoCAD.");
      }
      mostrarLoading("Convertendo DWG para DXF…");
      const nomeOriginal = nome;
      const conv = await window.desktop.eprojectConvertDwg(caminho || nome);
      if (!conv || !conv.ok) throw new Error((conv && conv.error) || "Falha ao converter DWG.");
      buffer = b64ParaBuffer(conv.base64);
      nome = conv.name || nome.replace(/\.dwg$/i, ".dxf");
      infoDwg = { nome: nomeOriginal, conversor: conv.conversor || "acadrust", caminho };
      S.dwgInfo = infoDwg;
      toast.info("DWG convertido", nome + " · via " + baseName(conv.conversor || "conversor"));
    }
    if (ehDxf) {
      const texto = new TextDecoder("utf-8").decode(buffer);
      if (!infoDwg) S.dwgInfo = null;
      S.dxfRes = null;
      S.dxf = { name: nome, path: caminho, text: texto, dwgInfo: infoDwg };
      toast.success("DXF carregado", nome);
    } else {
      mostrarLoading("Lendo XLSX…");
      const res = await lerXlsx(buffer);
      S.xlsx = { name: nome, path: caminho, buffer };
      S.xlsRes = res;
      toast.success("XLSX carregado", `${nome} · ${res.abas.length} abas`);
    }
    atualizarArquivosUI();
  } catch (e) {
    toast.error("Falha ao abrir arquivo", e.message || String(e));
  } finally {
    ocultarLoading();
  }
}

function atualizarArquivosUI() {
  const pd = $("#epPathDxf"), px = $("#epPathXlsx");
  if (pd) {
    pd.textContent = S.dxf ? S.dxf.name : "Nenhum DXF";
    pd.title = S.dxf ? (S.dxf.path || S.dxf.name) : "";
    pd.classList.toggle("ok", !!S.dxf);
  }
  if (px) {
    px.textContent = S.xlsx ? S.xlsx.name : "Nenhum XLSX";
    px.title = S.xlsx ? (S.xlsx.path || S.xlsx.name) : "";
    px.classList.toggle("ok", !!S.xlsx);
  }
}

/* -------------------------------------------------------- novo desenho ---- */
function novoDesenhoVazio() {
  const projeto = analisar({ dxf: null, xlsx: null, opcoes: S.opcoes });
  projeto.origemXlsx = ""; projeto.origemDxf = "";
  const c = S.canvas;
  let viewInicial;
  if (c.w && c.h) {
    const sc = Math.min(10, Math.max(2, Math.min(c.w, c.h) / 60));
    viewInicial = { scale: sc, ox: c.w / 2, oy: c.h / 2, fitted: true };
  } else viewInicial = { scale: 5, ox: 400, oy: 300, fitted: true };
  const tab = criarAbaProjeto({ nome: nomeProjetoSugerido(null, null), projeto, viewInicial });
  if ($("#epBuscaCabos")) $("#epBuscaCabos").value = "";
  toast.success("Novo desenho", `${tab.nome}: use Poste, Cabo MT/BT, Linha, Polilinha, Retângulo, Círculo, Arco ou Texto.`);
  return true;
}

/* ------------------------------------------------------------ analise ----- */
async function analisarProjeto() {
  if (!S.importPendente) S.importPendente = { dxf: null, xlsx: null };
  modaisApi?.abrirModalNovoProjeto();
}

/* ------------------------------------------------------------- export ----- */
async function salvarTexto({ titulo, nomePadrao, filtros, conteudo, caminhoDireto }) {
  if (window.desktop?.eprojectSaveText && caminhoDireto) {
    const r = await window.desktop.eprojectSaveText(caminhoDireto, conteudo);
    if (r && r.ok) return { salvo: true, caminho: r.path || caminhoDireto };
    if (r && r.error) throw new Error(r.error);
  }
  if (window.desktop?.saveFile) {
    const r = await window.desktop.saveFile({
      title: titulo, defaultName: nomePadrao, filters: filtros, content: conteudo,
    });
    if (r && r.saved) return { salvo: true, caminho: r.path };
    return { salvo: false };
  }
  // fallback navegador
  const blob = new Blob([conteudo], { type: "text/plain;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = nomePadrao;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  return { salvo: true, caminho: nomePadrao };
}

function nomeBaseSaida() {
  const base = (S.dxf && S.dxf.path) || (S.xlsx && S.xlsx.path) || "";
  if (base) return base.replace(/\.(dxf|xlsx)$/i, "");
  const nome = (S.dxf && S.dxf.name) || (S.xlsx && S.xlsx.name) || "projeto";
  return nome.replace(/\.(dxf|xlsx)$/i, "");
}

async function exportarDxf(caminhoDireto) {
  if (!S.projeto) { toast.warning("Exportar", "Analise o projeto antes de gerar o DXF."); return { ok: false }; }
  try {
    mostrarLoading("Gerando DXF no padrão CadSuite…");
    await new Promise((r) => setTimeout(r, 20));
    const conteudo = escreverDxf(S.projeto);
    const base = nomeBaseSaida();
    const r = await salvarTexto({
      titulo: "Salvar DXF final (padrão CadSuite)",
      nomePadrao: baseName(base) + "_PRONTO.dxf",
      filtros: [{ name: "Desenho DXF", extensions: ["dxf"] }],
      conteudo, caminhoDireto: caminhoDireto || null,
    });
    if (r.salvo) {
      toast.success("DXF final gerado", r.caminho || "", {
        actionLabel: "Revelar",
        action: () => window.desktop?.revealFile?.(r.caminho),
      });
      return { ok: true, caminho: r.caminho };
    }
    return { ok: false, cancelado: true };
  } catch (e) {
    toast.error("Falha ao gerar DXF", e.message || String(e));
    return { ok: false, erro: e.message };
  } finally {
    ocultarLoading();
  }
}

async function salvarJson(caminhoDireto) {
  if (!S.projeto) { toast.warning("Exportar", "Analise o projeto antes de salvar o JSON."); return { ok: false }; }
  try {
    const conteudo = JSON.stringify(projetoParaJson(S.projeto), null, 2);
    const base = nomeBaseSaida();
    const r = await salvarTexto({
      titulo: "Salvar projeto normalizado (JSON)",
      nomePadrao: baseName(base) + "_normalizado.json",
      filtros: [{ name: "JSON", extensions: ["json"] }],
      conteudo, caminhoDireto: caminhoDireto || null,
    });
    if (r.salvo) {
      toast.success("JSON salvo", r.caminho || "");
      return { ok: true, caminho: r.caminho };
    }
    return { ok: false };
  } catch (e) {
    toast.error("Falha ao salvar JSON", e.message || String(e));
    return { ok: false, erro: e.message };
  }
}

/* ------------------------------------------------------ render lateral ---- */
function renderTudo() {
  renderLayoutTabs();
  $("#epEmptyState")?.classList.toggle("hidden", !!S.projeto);
  renderBadges();
  renderResumo();
  renderProblemas();
  renderPostes();
  renderCabos();
  renderCalculo();
  if (!detalhesTemFoco()) renderDetalhes();
  renderSelectionBar();
}
function detalhesTemFoco() {
  const box = $("#epDetalhesBox");
  const at = document.activeElement;
  return !!(box && at && box !== at && box.contains(at));
}

function renderBadges() {
  const p = S.projeto;
  if ($("#epBadgeProb")) $("#epBadgeProb").textContent = p ? p.problemas.length : 0;
  if ($("#epBadgePos")) $("#epBadgePos").textContent = p ? p.postes.length : 0;
  if ($("#epBadgeCab")) $("#epBadgeCab").textContent = p ? p.trechos.length : 0;
  const erros = p ? p.problemas.filter((q) => q.severidade === "erro").length : 0;
  $("#epBadgeProb")?.classList.toggle("alert", erros > 0);
}

function renderResumo() {
  const box = $("#epSummary");
  if (!box) return;
  if (!S.projeto) {
    box.innerHTML = '<div class="ep-summary-empty">Abra ou crie um projeto para começar.</div>';
    return;
  }
  const r = resumo(S.projeto);
  box.innerHTML = `
    <div class="ep-stat-grid">
      <div class="ep-stat"><div class="num">${r.postes}</div><div class="lbl">Postes</div></div>
      <div class="ep-stat info"><div class="num">${r.trechos}</div><div class="lbl">Trechos</div></div>
      <div class="ep-stat ${r.erros ? "err" : "ok"}"><div class="num">${r.erros}</div><div class="lbl">Erros</div></div>
      <div class="ep-stat ${r.avisos ? "warn" : ""}"><div class="num">${r.avisos}</div><div class="lbl">Avisos</div></div>
    </div>
    <div class="ep-summary-line">MT <b>${r.trechosMt}</b> · BT <b>${r.trechosBt}</b> · convertidos <b>${r.convertidos}</b> ·
      anotação original <b>${r.originais}</b> · postes no DXF <b>${r.postesNoDxf}/${r.postes}</b></div>
    ${S.projeto.avisos?.length ? `<div class="ep-summary-line">${S.projeto.avisos.slice(0, 2).map((a) => "• " + escapeHtml(a)).join("<br>")}</div>` : ""}`;
}

function renderProblemas() {
  const box = $("#epListProb");
  if (!box) return;
  if (!S.projeto) { box.innerHTML = '<div class="ep-empty-list">Nenhuma análise ainda.</div>'; return; }
  const itens = S.projeto.problemas.filter((p) => S.filtroProb === "todos" || p.severidade === S.filtroProb);
  if (!itens.length) {
    box.innerHTML = '<div class="ep-empty-list">' + (S.filtroProb === "erro" ? "Nenhum erro encontrado. 🎉" : "Nenhuma pendência neste filtro.") + "</div>";
    return;
  }
  box.innerHTML = "";
  for (const p of itens) {
    const row = document.createElement("div");
    row.className = "ep-row ep-row-prob";
    row.innerHTML = `<span class="ep-sev-dot ${p.severidade}"></span>
      <div class="ep-col-main"><div class="ep-col-title">${escapeHtml(p.mensagem)}</div>
      <div class="ep-col-sub ep-prob-cat">${escapeHtml(p.categoria)}</div></div>
      <div class="ep-col-side ep-mono">${escapeHtml(p.referencia || "")}</div>`;
    row.addEventListener("click", () => focarProblema(p));
    box.appendChild(row);
  }
}

function focarProblema(p) {
  const txt = (p.referencia || "") + " " + (p.mensagem || "");
  const mt = txt.match(/\b(MT|BT):P(\d+)-P(\d+)\b/i);
  if (mt) {
    const alvo = `${mt[1]}:P${mt[2]}-P${mt[3]}`.toUpperCase();
    const idx = S.projeto.trechos.findIndex((t) => t.id.toUpperCase() === alvo);
    if (idx >= 0) { selecionarTrecho(idx, true); return; }
  }
  const tref = String(p.referencia || "").match(/^P(\d+)$/i);
  if (tref && acharPoste(parseInt(tref[1], 10))) { selecionarPoste(parseInt(tref[1], 10), true); return; }
  const m2 = txt.match(/\bP(\d+)\b/i);
  if (m2 && acharPoste(parseInt(m2[1], 10))) { selecionarPoste(parseInt(m2[1], 10), true); }
}

function renderPostes() {
  const box = $("#epListPostes");
  if (!box) return;
  if (!S.projeto) { box.innerHTML = '<div class="ep-empty-list">Sem postes.</div>'; return; }
  box.innerHTML = "";
  for (const p of S.projeto.postes) {
    const row = document.createElement("div");
    const sel = S.selecionado && S.selecionado.tipo === "poste" && S.selecionado.numero === p.numero;
    row.className = "ep-row ep-row-poste" + (sel ? " selected" : "");
    row.dataset.poste = String(p.numero);
    const sub = [`Estruturas: ${p.resumoEstruturas() || "—"}`];
    if (p.baterramento) sub.push(`Barramento: ${p.baterramento}`);
    if (p.estruturaSugerida) {
      const ang = p.anguloExterno != null ? ` · ${p.anguloExterno.toFixed(1)}° ${p.situacaoEstrutura || ""}` : "";
      sub.push(`Sugestão: ${p.estruturaSugerida}${ang}`);
    }
    row.innerHTML = `<div class="ep-post-id${p.semDados ? " warn" : ""}">${escapeHtml(p.id)}</div>
      <div class="ep-col-main"><div class="ep-col-title">${escapeHtml(`${p.operacao} · ${p.codigoDescricao} · ${p.tipo} ${p.altura} m`)}</div>
      <div class="ep-col-sub">${escapeHtml(sub.join("  |  "))}</div></div>
      <div class="ep-col-side ep-mono" title="Bloco CadSuite: ${escapeHtml(p.blocoCadsuite)}">${escapeHtml(p.encontradoNoDxf ? (p.blocoDxf || "bloco") : "fora do DXF")}</div>`;
    row.addEventListener("click", (ev) => selecionarPoste(p.numero, false, ev));
    row.addEventListener("dblclick", () => abrirDetalhesLateral("poste", p.numero));
    box.appendChild(row);
  }
}

function caboNoFiltro(t) {
  if (!t) return false;
  if (S.filtroCabo === "MT" && t.rede !== "MT") return false;
  if (S.filtroCabo === "BT" && t.rede !== "BT") return false;
  if (S.filtroCabo === "pendentes" && t.mapeamento === "exato") return false;
  const termo = String(S.filtroCaboTexto || "").trim().toUpperCase();
  if (termo) {
    const alvo = `${t.id} P${t.origem}-P${t.destino} ${t.rede} ${t.operacao} ${t.condutor} ${t.fases} ${t.descricao} ${t.descricaoRemover} ${t.fonte}`.toUpperCase();
    if (!alvo.includes(termo)) return false;
  }
  return true;
}

function cabosFiltrados() {
  if (!S.projeto) return [];
  return S.projeto.trechos.map((t, idx) => ({ t, idx })).filter(({ t }) => caboNoFiltro(t));
}

function atualizarBotoesLoteCabos() {
  const totalFiltro = S.projeto ? S.projeto.trechos.filter(caboNoFiltro).length : 0;
  const marcados = S.selecaoCabos ? S.selecaoCabos.size : 0;
  const b1 = $("#epBtnCabosLoteSel");
  const b2 = $("#epBtnCabosLoteFiltro");
  const hint = $("#epHintCabos");
  const q1 = $("#epLoteSelQtd"), q2 = $("#epLoteFiltroQtd");
  if (q1) q1.textContent = String(marcados);
  if (q2) q2.textContent = String(totalFiltro);
  if (b1) b1.title = `Editar cabos marcados (${marcados})`;
  if (b2) b2.title = `Editar todos os cabos do filtro (${totalFiltro})`;
  if (hint) hint.textContent = totalFiltro
    ? `${totalFiltro} cabo(s) no filtro · ${marcados} marcado(s)`
    : "Nenhum cabo neste filtro.";
}

function renderCabos() {
  const box = $("#epListCabos");
  if (!box) return;
  if (!S.projeto) { box.innerHTML = '<div class="ep-empty-list">Sem cabos.</div>'; atualizarBotoesLoteCabos(); return; }
  const itens = cabosFiltrados();
  atualizarBotoesLoteCabos();
  if (!itens.length) { box.innerHTML = '<div class="ep-empty-list">Nenhum cabo neste filtro.</div>'; return; }
  box.innerHTML = "";
  for (const { t, idx } of itens) {
    const row = document.createElement("div");
    const sel = S.selecionado && S.selecionado.tipo === "trecho" && S.selecionado.idx === idx;
    const marcado = S.selecaoCabos.has(idx);
    row.className = "ep-row ep-row-cabo" + (sel ? " selected" : "");
    row.dataset.trecho = String(idx);
    let lado = "";
    if (t.mapeamento === "original") lado = '<span class="ep-pill orig">anotação original</span>';
    else if (t.mapeamento === "manual") lado = '<span class="ep-pill manual">manual</span>';
    else if (t.mapeamento === "exato") lado = '<span class="ep-pill exato">catálogo</span>';
    const sub = [
      `<span class="ep-pill ${t.rede.toLowerCase()}">${escapeHtml(t.rede)}</span>`,
      `<span class="ep-pill op ${String(t.operacao).toLowerCase()}">${escapeHtml(t.operacao)}</span>`,
      `condutor ${escapeHtml(t.condutor || "—")}`, `${t.metragem || "—"} m`,
    ];
    if (t.descricaoRemover) sub.push(`retira ${escapeHtml(t.descricaoRemover)}`);
    row.innerHTML = `<input class="ep-chk" type="checkbox"${marcado ? " checked" : ""} title="Marcar para edição em lote">
      <div class="ep-col-main"><div class="ep-col-title">${escapeHtml(`P${t.origem}–P${t.destino}  ${t.descricao || t.condutor || "sem condutor"}`)}</div>
      <div class="ep-col-sub">${sub.join(" ")}</div></div><div class="ep-col-side">${lado}</div>`;
    const chk = row.querySelector(".ep-chk");
    chk.addEventListener("click", (ev) => ev.stopPropagation());
    chk.addEventListener("change", () => {
      if (chk.checked) S.selecaoCabos.add(idx); else S.selecaoCabos.delete(idx);
      atualizarBotoesLoteCabos();
    });
    row.addEventListener("click", (ev) => selecionarTrecho(idx, false, ev));
    row.addEventListener("dblclick", () => abrirDetalhesLateral("trecho", idx));
    box.appendChild(row);
  }
}

/* ------------------------------------------- detalhes em aba lateral ----- */
function abrirDetalhesLateral(tipo, ref) {
  if (tipo === "poste") S.selecionado = { tipo: "poste", numero: ref };
  else if (tipo === "trecho") S.selecionado = { tipo: "trecho", idx: ref };
  selecionarAbaSidebar("detalhes");
  renderDetalhes();
}
function opcoesSelect(lista, atual) {
  return lista.map((o) => `<option value="${escapeHtml(o)}"${String(atual) === String(o) ? " selected" : ""}>${escapeHtml(o)}</option>`).join("");
}
function splitLista(v) {
  return String(v || "").split(",").map((x) => x.trim()).filter(Boolean);
}
/* ------------------------------------- barra de propriedades (estilo CAD) -- */
function fmtProp(v, dec = 2) {
  const n = Number(v);
  if (!Number.isFinite(n)) return "—";
  return n.toFixed(dec).replace(".", ",");
}
function fmtIn(v, dec = 2) {
  const n = Number(v);
  if (!Number.isFinite(n)) return "";
  return n.toFixed(dec);
}
function opcoesCorAci(atual) {
  const c = Number(atual) || 7;
  return CORES_TEXTO.map(([v, n]) => `<option value="${v}"${c === v ? " selected" : ""}>${v} - ${escapeHtml(n)}</option>`).join("");
}
function opcoesEstiloTexto(atual) {
  const id = estiloTexto(atual).id;
  return ESTILOS_TEXTO.map((e) => `<option value="${e.id}"${id === e.id ? " selected" : ""}>${escapeHtml(e.nome)}</option>`).join("");
}
function opcoesAlin(atual, eixo) {
  const val = eixo === "h" ? (atual === "left" || atual === "right" ? atual : "center") : (atual === "top" || atual === "bottom" ? atual : "middle");
  const itens = eixo === "h" ? [["left", "Esquerda"], ["center", "Centro"], ["right", "Direita"]] : [["top", "Topo"], ["middle", "Meio"], ["bottom", "Base"]];
  return itens.map(([v, n]) => `<option value="${v}"${val === v ? " selected" : ""}>${n}</option>`).join("");
}
const LINETYPES_CAD = [
  ["CONTINUOUS", "Continuous (contínua)"],
  ["DASHED", "DASHED (tracejada)"],
  ["DASHED2", "DASHED2 (tracejada 0,5x)"],
  ["HIDDEN", "HIDDEN (oculta)"],
  ["DASHDOT", "DASHDOT (traço-ponto)"],
  ["CENTER", "CENTER (eixo)"],
  ["BORDER2", "BORDER2 (contorno 0,5x)"],
  ["ACAD_ISO02W100", "ACAD_ISO02W100 (ISO tracejada)"],
  ["ACAD_ISO10W100", "ACAD_ISO10W100 (ISO traço-ponto)"],
  ["E-RURAL", "E-RURAL (rural)"],
  ["ABNT_02W018", "ABNT_02W018 (ABNT tracejada)"],
  ["CERCA", "CERCA (cerca CadSuite)"],
];
function normalizarLinetype(v) {
  const s = String(v == null ? "" : v).trim().toUpperCase();
  if (!s || s === "0" || s === "BYLAYER" || s === "BYBLOCK") return "CONTINUOUS";
  return s;
}
function rotuloLinetype(nome) {
  const n = normalizarLinetype(nome);
  const par = LINETYPES_CAD.find(([v]) => v === n);
  return par ? par[1] : n;
}
function opcoesLinetype(atual) {
  const sel = normalizarLinetype(atual);
  const nomes = LINETYPES_CAD.map(([v]) => v);
  const defs = S.projeto && S.projeto.ltDefs ? Object.keys(S.projeto.ltDefs) : [];
  for (const k of defs) {
    const n = String(k || "").trim().toUpperCase();
    if (n && !nomes.includes(n)) nomes.push(n);
  }
  if (!nomes.includes(sel)) nomes.push(sel);
  return nomes.map((n) => `<option value="${escapeHtml(n)}"${n === sel ? " selected" : ""}>${escapeHtml(rotuloLinetype(n))}</option>`).join("");
}
function primSuportaLinetype(pr) {
  return !!pr && (pr.t === "poly" || pr.t === "circle");
}
function geometriaPoly(pts, fechada) {
  const arr = pts || [];
  let len = 0;
  for (let i = 1; i < arr.length; i++) len += Math.hypot(arr[i][0] - arr[i - 1][0], arr[i][1] - arr[i - 1][1]);
  if (fechada && arr.length > 2) len += Math.hypot(arr[0][0] - arr[arr.length - 1][0], arr[0][1] - arr[arr.length - 1][1]);
  let area = 0;
  if (fechada && arr.length > 2) {
    for (let i = 0; i < arr.length; i++) {
      const a = arr[i], b = arr[(i + 1) % arr.length];
      area += a[0] * b[1] - b[0] * a[1];
    }
    area = Math.abs(area) / 2;
  }
  return { len, area };
}
function propRow(rotulo, valor) {
  return `<div class="ep-prop-ro"><span>${escapeHtml(rotulo)}</span><b>${escapeHtml(valor)}</b></div>`;
}
function renderPropriedadesProjeto(box) {
  if (!S.projeto) {
    box.innerHTML = '<div class="ep-empty-list">Nenhum projeto aberto. Use <b>+</b> para abrir um projeto DXF/DWG + XLSX.</div>';
    return;
  }
  const lay = layoutAtivo();
  const geo = geoConfig(S.projeto);
  const entLista = listaDesenhoAtiva();
  const tab = abaAtiva();
  const dxfNome = (S.dxf && S.dxf.name) || "—";
  const xlsxNome = (S.xlsx && S.xlsx.name) || "—";
  box.innerHTML = `
    <div class="ep-det-head">
      <div><span class="ep-det-eyebrow">Propriedades</span><h3>${lay ? "Layout " + escapeHtml(lay.nome) : "Modelo"}</h3></div>
      <span class="ep-det-badge">${lay ? "Layout" : "Model"}</span>
    </div>
    <div class="ep-det-sub">Selecione um poste, cabo, texto, bloco ou elemento do desenho para ver e editar suas propriedades aqui.</div>
    <div class="ep-prop-sec">
      <div class="ep-prop-title">Desenho</div>
      <div class="ep-prop-rows">
        ${propRow("Projeto", tab ? tab.nome : "—")}
        ${propRow("DXF/DWG", dxfNome)}
        ${propRow("XLSX", xlsxNome)}
        ${propRow("Espaço", lay ? "Layout " + lay.nome : "Modelo")}
        ${propRow("Entidades no espaço", String(entLista.length))}
        ${propRow("Postes", String((S.projeto.postes || []).length))}
        ${propRow("Trechos", String((S.projeto.trechos || []).length))}
        ${propRow("Layouts importados", String((S.projeto.layouts || []).length))}
      </div>
    </div>
    <div class="ep-prop-sec">
      <div class="ep-prop-title">Georreferenciamento</div>
      <div class="ep-prop-rows">
        ${propRow("Zona UTM", geo ? `${geo.zona}${geo.hemisferio}` : "não definida")}
        ${propRow("Escala", geo ? `${fmtProp(geo.escala, 4)} m/un` : "—")}
        ${propRow("Rotação", geo ? `${fmtProp(geo.rotacao, 2)}°` : "—")}
      </div>
      <div class="ep-det-actions"><button type="button" class="ep-btn small" id="epPropGeoBtn">Georreferenciar…</button></div>
    </div>`;
  box.querySelector("#epPropGeoBtn")?.addEventListener("click", () => modaisApi?.abrirModalGeo());
}
function renderPropriedadesTexto(box) {
  const idx = S.editor.textoSelecionado;
  const tx = S.projeto && S.projeto.textos ? S.projeto.textos[idx] : null;
  if (!tx) { renderPropriedadesProjeto(box); return; }
  const bx = caixaTexto(tx);
  box.innerHTML = `
    <div class="ep-det-head">
      <div><span class="ep-det-eyebrow">Propriedades</span><h3>Texto MTEXT</h3></div>
      <span class="ep-det-badge">MTEXT</span>
    </div>
    <div class="ep-det-sub">${escapeHtml(String(tx.texto || "").slice(0, 70))}</div>
    <div class="ep-prop-sec">
      <div class="ep-prop-title">Geral</div>
      <div class="ep-form-grid ep-det-grid">
        <div class="ep-field"><span>Cor</span>${htmlBotaoCor({ cor: { aci: tx.cor, rgb: tx.rgb, trueColor: tx.trueColor }, attrs: 'data-prop-txt="cor"' })}</div>
        <label class="ep-field"><span>Estilo de fonte</span><select data-prop-txt="estilo">${opcoesEstiloTexto(tx.estilo)}</select></label>
        <label class="ep-field"><span>Tamanho (m)</span><input type="number" min="0.05" step="0.1" data-prop-txt="h" value="${fmtIn(tx.h, 2)}"></label>
        <label class="ep-field"><span>Rotação (°)</span><input type="number" step="1" data-prop-txt="rot" value="${fmtIn(tx.rot, 2)}"></label>
        <label class="ep-field"><span>Largura da caixa (m)</span><input type="number" min="0" step="0.1" data-prop-txt="largura" value="${fmtIn(tx.largura || 0, 2)}"></label>
        <label class="ep-field"><span>Alinhamento H</span><select data-prop-txt="halign">${opcoesAlin(bx.ha, "h")}</select></label>
        <label class="ep-field"><span>Alinhamento V</span><select data-prop-txt="valign">${opcoesAlin(bx.va, "v")}</select></label>
        <label class="ep-field"><span>X</span><input type="number" step="0.01" data-prop-txt="x" value="${fmtIn(tx.x, 2)}"></label>
        <label class="ep-field"><span>Y</span><input type="number" step="0.01" data-prop-txt="y" value="${fmtIn(tx.y, 2)}"></label>
      </div>
      <div class="ep-prop-rows">${propRow("Caixa", `${fmtProp(bx.w, 2)} × ${fmtProp(bx.totalH, 2)} m`)}${propRow("Camada", "TEXTOS")}</div>
    </div>
    <div class="ep-prop-sec">
      <div class="ep-prop-title">Texto</div>
      <label class="ep-field full"><textarea rows="3" data-prop-txt="texto">${escapeHtml(tx.texto || "")}</textarea></label>
    </div>`;
  const btnCorTxt = box.querySelector('.ep-color-trigger[data-prop-txt="cor"]');
  if (btnCorTxt) {
    btnCorTxt.addEventListener("click", () => abrirColorPicker(btnCorTxt, { aci: tx.cor, rgb: tx.rgb, trueColor: tx.trueColor }, (corSel) => {
      const c = normalizarCor(corSel);
      editor.executar("Cor do texto MTEXT", () => { tx.cor = c.aci; tx.rgb = c.rgb; tx.trueColor = c.trueColor; }, editorCtx);
      atualizarBotaoCor(btnCorTxt, c);
      setTimeout(() => renderDetalhes(), 0);
    }));
  }
  box.querySelectorAll("[data-prop-txt]").forEach((el) => {
    if (el.tagName === "BUTTON") return;
    el.addEventListener("change", () => {
      const campo = el.dataset.propTxt;
      const valor = el.value;
      editor.executar("Editar texto MTEXT", () => {
        if (campo === "estilo") tx.estilo = normalizarEstilo(valor);
        else if (campo === "h") { const v = parseFloat(String(valor).replace(",", ".")); if (Number.isFinite(v) && v >= 0.05) tx.h = v; }
        else if (campo === "rot") { const v = parseFloat(String(valor).replace(",", ".")); if (Number.isFinite(v)) tx.rot = v; }
        else if (campo === "largura") { const v = parseFloat(String(valor).replace(",", ".")); tx.largura = Number.isFinite(v) && v > 0 ? v : 0; }
        else if (campo === "halign") tx.halign = normalizarHalign(valor);
        else if (campo === "valign") tx.valign = normalizarValign(valor);
        else if (campo === "x") { const v = parseFloat(String(valor).replace(",", ".")); if (Number.isFinite(v)) tx.x = v; }
        else if (campo === "y") { const v = parseFloat(String(valor).replace(",", ".")); if (Number.isFinite(v)) tx.y = v; }
        else if (campo === "texto") tx.texto = String(valor || "");
      }, editorCtx);
      setTimeout(() => renderDetalhes(), 0);
    });
  });
}
function editarEntidadeAtiva(desc, fn) {
  const dsel = S.editor.dxfSel;
  if (!dsel || !S.projeto) return;
  const arr = listaDesenhoAtiva();
  const idx = dsel.entIdx;
  const atual = arr[idx];
  if (!atual) return;
  const lay = layoutAtivo();
  const aplicar = () => {
    const novo = clonarEntidade(atual);
    fn(novo);
    if (JSON.stringify(novo) === JSON.stringify(atual)) return;
    if (lay) {
      arr[idx] = novo;
      S.projeto._desenhoRev = (S.projeto._desenhoRev || 0) + 1;
    } else {
      substituirEntidadeDxf("desenho", idx, novo);
    }
  };
  if (lay) { aplicar(); renderTudo(); draw(); }
  else editor.executar(desc, aplicar, editorCtx);
}
function renderPropriedadesEntidade(box) {
  const arr = listaDesenhoAtiva();
  const ent = arr[S.editor.dxfSel.entIdx];
  if (!ent) { renderPropriedadesProjeto(box); return; }
  const lay = layoutAtivo();
  const prims = ent.prims || [];
  const pr0 = prims[0] || null;
  const ehBloco = ent.tipo === "INSERT";
  const tipoTxt = ehBloco && ent.bloco ? ("BLOCO " + ent.bloco) : (ent.tipo || (ent.usuario ? "DESENHO" : "DXF"));
  const bbox = bboxEntidadeMundo(ent);
  let cor = pr0 && pr0.aci != null ? pr0.aci : 7;
  const prLinetype = prims.find((p) => primSuportaLinetype(p)) || null;
  const ltAtual = normalizarLinetype(prLinetype ? prLinetype.lt : "CONTINUOUS");
  const ltEscala = prLinetype && Number(prLinetype.ltS) > 0 ? Number(prLinetype.ltS) : 1;
  let secoes = "";
  // Geral
  secoes += `<div class="ep-prop-sec"><div class="ep-prop-title">Geral</div>
    <div class="ep-form-grid ep-det-grid">
      <label class="ep-field"><span>Camada</span><input type="text" data-prop-ent="camada" value="${escapeHtml(ent.camada || "0")}"></label>
      <div class="ep-field"><span>Cor</span>${htmlBotaoCor({ cor: { aci: cor, rgb: pr0 && pr0.rgb, trueColor: pr0 && pr0.trueColor }, attrs: 'data-prop-ent="cor"' })}</div>
      <div class="ep-field"><span>Tipo</span><div class="ep-prop-val">${escapeHtml(tipoTxt)}</div></div>
      <div class="ep-field"><span>Espaço</span><div class="ep-prop-val">${lay ? "Layout " + escapeHtml(lay.nome) : "Modelo"}</div></div>
      ${prLinetype ? `<label class="ep-field"><span>Linetype</span><select data-prop-ent="linetype" title="Tipo de linha do elemento">${opcoesLinetype(ltAtual)}</select></label>
      <label class="ep-field"><span>Linetype scale</span><input type="number" min="0.01" max="1000" step="0.1" data-prop-ent="ltscale" title="Escala do padrão de linetype" value="${fmtIn(ltEscala, 2)}"></label>` : ""}
    </div>
    <div class="ep-prop-rows">
      ${propRow("Primitivas", String(prims.length))}
      ${propRow("Largura (X)", bbox ? fmtProp(bbox.x2 - bbox.x1, 2) + " m" : "—")}
      ${propRow("Altura (Y)", bbox ? fmtProp(bbox.y2 - bbox.y1, 2) + " m" : "—")}
      ${propRow("Camada / cor", `${ent.camada || "0"} / ACI ${cor}`)}
      ${prLinetype ? propRow("Linetype", `${ltAtual} · escala ${fmtProp(ltEscala, 2)}`) : ""}
    </div></div>`;
  // Bloco
  if (ehBloco) {
    const ins = Array.isArray(ent.insercao) ? ent.insercao : (bbox ? [(bbox.x1 + bbox.x2) / 2, (bbox.y1 + bbox.y2) / 2] : [0, 0]);
    secoes += `<div class="ep-prop-sec"><div class="ep-prop-title">Bloco</div>
      <div class="ep-form-grid ep-det-grid">
        <div class="ep-field"><span>Nome do bloco</span><div class="ep-prop-val">${escapeHtml(ent.bloco || "—")}</div></div>
        <div class="ep-field"><span>Inserções</span><div class="ep-prop-val">${prims.length} primitiva(s)</div></div>
        <label class="ep-field"><span>Âncora X</span><input type="number" step="0.01" data-prop-ent="ancoraX" value="${fmtIn(ins[0], 2)}"></label>
        <label class="ep-field"><span>Âncora Y</span><input type="number" step="0.01" data-prop-ent="ancoraY" value="${fmtIn(ins[1], 2)}"></label>
      </div></div>`;
  }
  // Geometria simples (primeira primitiva)
  if (pr0 && pr0.t === "poly") {
    const pts = pr0.pts || [];
    const geo = geometriaPoly(pts, pr0.closed);
    if (pts.length === 2 && !pr0.closed) {
      const dx = pts[1][0] - pts[0][0], dy = pts[1][1] - pts[0][1];
      const ang = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
      secoes += `<div class="ep-prop-sec"><div class="ep-prop-title">Geometria — linha</div>
        <div class="ep-form-grid ep-det-grid">
          <label class="ep-field"><span>X inicial</span><input type="number" step="0.01" data-prop-ent="x1" value="${fmtIn(pts[0][0], 2)}"></label>
          <label class="ep-field"><span>Y inicial</span><input type="number" step="0.01" data-prop-ent="y1" value="${fmtIn(pts[0][1], 2)}"></label>
          <label class="ep-field"><span>X final</span><input type="number" step="0.01" data-prop-ent="x2" value="${fmtIn(pts[1][0], 2)}"></label>
          <label class="ep-field"><span>Y final</span><input type="number" step="0.01" data-prop-ent="y2" value="${fmtIn(pts[1][1], 2)}"></label>
        </div>
        <div class="ep-prop-rows">${propRow("Comprimento", fmtProp(geo.len, 2) + " m")}${propRow("Ângulo", fmtProp(ang, 1) + "°")}</div></div>`;
    } else {
      const nV = pts.length;
      const fechada = !!pr0.closed;
      secoes += `<div class="ep-prop-sec"><div class="ep-prop-title">Geometria — polilinha</div>
        <div class="ep-form-grid ep-det-grid">
          <label class="ep-field"><span>Fechada</span><select data-prop-ent="closed"><option value="0"${!fechada ? " selected" : ""}>Não</option><option value="1"${fechada ? " selected" : ""}>Sim</option></select></label>
          <div class="ep-field"><span>Vértices</span><div class="ep-prop-val">${nV}</div></div>
        </div>
        <div class="ep-prop-rows">
          ${propRow("Comprimento", fmtProp(geo.len, 2) + " m")}
          ${propRow("Área", fechada ? fmtProp(geo.area, 2) + " m²" : "—")}
          ${bbox ? propRow("X mín / máx", `${fmtProp(bbox.x1, 2)} / ${fmtProp(bbox.x2, 2)} m`) : ""}
          ${bbox ? propRow("Y mín / máx", `${fmtProp(bbox.y1, 2)} / ${fmtProp(bbox.y2, 2)} m`) : ""}
        </div></div>`;
    }
  } else if (pr0 && pr0.t === "circle") {
    const r = Number(pr0.r) || 0;
    secoes += `<div class="ep-prop-sec"><div class="ep-prop-title">Geometria — círculo</div>
      <div class="ep-form-grid ep-det-grid">
        <label class="ep-field"><span>Centro X</span><input type="number" step="0.01" data-prop-ent="cx" value="${fmtIn(pr0.c[0], 2)}"></label>
        <label class="ep-field"><span>Centro Y</span><input type="number" step="0.01" data-prop-ent="cy" value="${fmtIn(pr0.c[1], 2)}"></label>
        <label class="ep-field"><span>Raio (m)</span><input type="number" min="0.001" step="0.01" data-prop-ent="raio" value="${fmtIn(r, 2)}"></label>
      </div>
      <div class="ep-prop-rows">${propRow("Diâmetro", fmtProp(r * 2, 2) + " m")}${propRow("Área", fmtProp(Math.PI * r * r, 2) + " m²")}${propRow("Perímetro", fmtProp(2 * Math.PI * r, 2) + " m")}</div></div>`;
  } else if (pr0 && pr0.t === "text") {
    const tp = prims.filter((p) => p.t === "text");
    secoes += `<div class="ep-prop-sec"><div class="ep-prop-title">Texto</div>
      ${tp.length === 1 ? `<div class="ep-form-grid ep-det-grid">
        <label class="ep-field full"><span>Conteúdo</span><textarea rows="3" data-prop-ent="txt">${escapeHtml(pr0.txt || "")}</textarea></label>
        <label class="ep-field"><span>Altura (m)</span><input type="number" min="0.05" step="0.1" data-prop-ent="th" value="${fmtIn(pr0.h, 2)}"></label>
        <label class="ep-field"><span>Rotação (°)</span><input type="number" step="1" data-prop-ent="trot" value="${fmtIn(pr0.rot, 2)}"></label>
        <label class="ep-field"><span>Estilo</span><select data-prop-ent="testilo">${opcoesEstiloTexto(pr0.style || "STANDARD")}</select></label>
        <label class="ep-field"><span>Alinhamento H</span><select data-prop-ent="thalign">${opcoesAlin(pr0.halign || "left", "h")}</select></label>
        <label class="ep-field"><span>Alinhamento V</span><select data-prop-ent="tvalign">${opcoesAlin(pr0.valign || "top", "v")}</select></label>
      </div>` : `<div class="ep-prop-rows">${propRow("Textos no bloco", String(tp.length))}</div>`}
      </div>`;
  } else if (pr0 && pr0.t === "point") {
    secoes += `<div class="ep-prop-sec"><div class="ep-prop-title">Geometria — ponto</div>
      <div class="ep-form-grid ep-det-grid">
        <label class="ep-field"><span>X</span><input type="number" step="0.01" data-prop-ent="px" value="${fmtIn(pr0.p[0], 2)}"></label>
        <label class="ep-field"><span>Y</span><input type="number" step="0.01" data-prop-ent="py" value="${fmtIn(pr0.p[1], 2)}"></label>
      </div></div>`;
  } else if (!ehBloco) {
    const geos = prims.filter((p) => p.t === "poly").map((p) => geometriaPoly(p.pts || [], p.closed));
    const len = geos.reduce((s, g) => s + g.len, 0);
    secoes += `<div class="ep-prop-sec"><div class="ep-prop-title">Geometria</div>
      <div class="ep-prop-rows">${propRow("Comprimento total", len ? fmtProp(len, 2) + " m" : "—")}${bbox ? propRow("Dimensões", `${fmtProp(bbox.x2 - bbox.x1, 2)} × ${fmtProp(bbox.y2 - bbox.y1, 2)} m`) : ""}</div></div>`;
  }
  if (ent.guid || ent.idXdata) {
    secoes += `<div class="ep-prop-sec"><div class="ep-prop-title">Identificação</div><div class="ep-prop-rows">${ent.idXdata ? propRow("ID XDATA", ent.idXdata) : ""}${ent.guid ? propRow("GUID", ent.guid) : ""}</div></div>`;
  }
  if (lay) secoes += `<div class="ep-info-box">Elemento do layout <b>${escapeHtml(lay.nome)}</b>: alterações aqui ficam só na referência do layout e não vão para o DXF final. Use Ctrl+C e cole na aba Modelo.</div>`;
  box.innerHTML = `
    <div class="ep-det-head">
      <div><span class="ep-det-eyebrow">Propriedades</span><h3>${escapeHtml(tipoTxt)}</h3></div>
      <span class="ep-det-badge">${lay ? "Layout" : "Modelo"}</span>
    </div>
    <div class="ep-det-sub">Elemento ${ehBloco ? "bloco" : "do desenho"} · seleção atual</div>
    ${secoes}`;
  const btnCorEnt = box.querySelector('.ep-color-trigger[data-prop-ent="cor"]');
  if (btnCorEnt) {
    btnCorEnt.addEventListener("click", () => abrirColorPicker(btnCorEnt, { aci: cor, rgb: pr0 && pr0.rgb, trueColor: pr0 && pr0.trueColor }, (corSel) => {
      const c = normalizarCor(corSel);
      editarEntidadeAtiva("Editar cor do elemento", (novo) => {
        for (const pr of novo.prims || []) {
          pr.aci = c.aci;
          if (c.rgb && c.trueColor != null) { pr.rgb = c.rgb; pr.trueColor = c.trueColor; }
          else { delete pr.rgb; delete pr.trueColor; }
        }
      });
      setTimeout(() => renderDetalhes(), 0);
    }));
  }
  box.querySelectorAll("[data-prop-ent]").forEach((el) => {
    if (el.tagName === "BUTTON") return;
    el.addEventListener("change", () => { if (!el.isConnected) return; aplicarPropEntidade(el); });
  });
}
function aplicarPropEntidade(el) {
  const campo = el.dataset.propEnt;
  const valor = el.type === "checkbox" ? el.checked : el.value;
  const entAtual = (listaDesenhoAtiva() || [])[S.editor.dxfSel ? S.editor.dxfSel.entIdx : -1];
  if (!entAtual) return;
  editarEntidadeAtiva("Editar propriedades de " + (entAtual.tipo || "elemento"), (novo) => {
    const pr0 = (novo.prims || [])[0] || null;
    const num = (v) => { const n = parseFloat(String(v).replace(",", ".")); return Number.isFinite(n) ? n : null; };
    if (campo === "camada") { novo.camada = String(valor || "").trim() || "0"; return; }
    if (campo === "cor") {
      const c = Number(valor) || 7;
      for (const pr of novo.prims || []) { pr.aci = c; delete pr.color; }
      return;
    }
    if (campo === "closed" && pr0 && pr0.t === "poly") { pr0.closed = String(valor) === "1" || valor === true; return; }
    if (campo === "linetype") {
      const lt = normalizarLinetype(valor);
      for (const pr of novo.prims || []) if (primSuportaLinetype(pr)) pr.lt = lt;
      return;
    }
    if (campo === "ltscale") {
      const v = num(valor);
      if (v == null || v <= 0) return;
      const esc = Math.max(0.01, Math.min(1000, v));
      for (const pr of novo.prims || []) if (primSuportaLinetype(pr)) pr.ltS = esc;
      return;
    }
    if ((campo === "x1" || campo === "y1" || campo === "x2" || campo === "y2") && pr0 && pr0.t === "poly" && pr0.pts && pr0.pts.length >= 2) {
      const v = num(valor); if (v == null) return;
      if (campo === "x1") pr0.pts[0][0] = v;
      else if (campo === "y1") pr0.pts[0][1] = v;
      else if (campo === "x2") pr0.pts[1][0] = v;
      else pr0.pts[1][1] = v;
      return;
    }
    if ((campo === "cx" || campo === "cy" || campo === "raio") && pr0 && pr0.t === "circle") {
      const v = num(valor); if (v == null) return;
      if (campo === "cx") pr0.c[0] = v;
      else if (campo === "cy") pr0.c[1] = v;
      else pr0.r = Math.max(0.001, v);
      return;
    }
    if ((campo === "px" || campo === "py") && pr0 && pr0.t === "point") {
      const v = num(valor); if (v == null) return;
      if (campo === "px") pr0.p[0] = v; else pr0.p[1] = v;
      return;
    }
    if (campo === "ancoraX" || campo === "ancoraY") {
      const v = num(valor); if (v == null) return;
      const atual = Array.isArray(novo.insercao) ? novo.insercao : [0, 0];
      const dx = campo === "ancoraX" ? v - atual[0] : 0;
      const dy = campo === "ancoraY" ? v - atual[1] : 0;
      transladarEntidade(novo, dx, dy);
      novo.insercao = [campo === "ancoraX" ? v : atual[0], campo === "ancoraY" ? v : atual[1]];
      return;
    }
    if (campo === "txt" || campo === "th" || campo === "trot" || campo === "testilo" || campo === "thalign" || campo === "tvalign") {
      const tp = (novo.prims || []).filter((p) => p.t === "text");
      if (!tp.length) return;
      if (campo === "txt") { tp[0].txt = String(valor ?? ""); return; }
      const v = num(valor);
      for (const pr of tp) {
        if (campo === "th" && v != null && v >= 0.05) pr.h = v;
        else if (campo === "trot" && v != null) pr.rot = v;
        else if (campo === "testilo") pr.style = normalizarEstilo(valor);
        else if (campo === "thalign") pr.halign = normalizarHalign(valor);
        else if (campo === "tvalign") pr.valign = normalizarValign(valor);
      }
    }
  });
  setTimeout(() => { if (S.editor.dxfSel) renderDetalhes(); }, 0);
}

function renderDetalhes(focoId) {
  const box = $("#epDetalhesBox");
  if (!box) return;
  const ed = S.editor;
  if (S.projeto && ed && ed.dxfSel) { renderPropriedadesEntidade(box); return; }
  if (S.projeto && ed && ed.textoSelecionado != null && Array.isArray(S.projeto.textos) && S.projeto.textos[ed.textoSelecionado]) {
    renderPropriedadesTexto(box);
    return;
  }
  const sel = S.selecionado;
  if (!S.projeto || !sel) {
    renderPropriedadesProjeto(box);
    return;
  }
  if (sel.tipo === "poste") {
    const p = acharPoste(sel.numero);
    if (!p) { box.innerHTML = '<div class="ep-empty-list">Poste não encontrado.</div>'; return; }
    const rot = Math.round((Number(p.rotacao) || 0) * 100) / 100;
    const sug = p.estruturaSugerida
      ? `<div class="ep-info-box warn">Sugestão pela angulação: <b>${escapeHtml(p.estruturaSugerida)}</b>${p.situacaoEstrutura ? " · " + escapeHtml(p.situacaoEstrutura) : ""}${p.anguloExterno != null ? " · deflexão " + Number(p.anguloExterno).toFixed(1) + "°" : ""}
          <div class="ep-det-actions-inline"><button type="button" class="ep-btn small" data-det-acao="aplicarSugestao">Usar sugestão</button></div></div>`
      : "";
    box.innerHTML = `
      <div class="ep-det-head">
        <div><span class="ep-det-eyebrow">Poste</span><h3>${escapeHtml(p.id)}</h3></div>
        <span class="ep-det-badge op">${escapeHtml(p.operacao)}</span>
      </div>
      <div class="ep-det-sub">Código <b>${escapeHtml(p.codigoDescricao)}</b> · bloco ${escapeHtml(p.blocoDxf || "—")} · no DXF: ${p.encontradoNoDxf ? "sim" : "não"} · X ${Number(p.x).toFixed(2)} · Y ${Number(p.y).toFixed(2)}</div>
      <div class="ep-form-grid ep-det-grid">
        <label class="ep-field"><span>Operação</span><select id="epDetPostOp" data-det-campo="operacao">${opcoesSelect(["Instalar", "Manter", "Remover", "Substituir"], p.operacao)}</select></label>
        <label class="ep-field"><span>Tipo</span><select id="epDetPostTipo" data-det-campo="tipo">${opcoesSelect(["DT", "Circular", "Fibra"], p.tipo)}</select></label>
        <label class="ep-field"><span>Altura (m)</span><input id="epDetPostAlt" type="number" min="4" max="30" step="1" value="${p.altura}" data-det-campo="altura"></label>
        <label class="ep-field"><span>Esforço (daN)</span><input id="epDetPostEsf" type="text" value="${escapeHtml(p.esforcoTxt)}" data-det-campo="esforco"></label>
        <label class="ep-field full"><span>Rotação do bloco (° anti-horário)</span>
          <div class="ep-rot-control">
            <button type="button" class="ep-btn small" data-det-rot="-90">−90°</button>
            <button type="button" class="ep-btn small" data-det-rot="-15">−15°</button>
            <input type="number" id="epDetPostRot" step="1" value="${rot}" data-det-campo="rotacao">
            <button type="button" class="ep-btn small" data-det-rot="15">+15°</button>
            <button type="button" class="ep-btn small" data-det-rot="90">+90°</button>
          </div></label>
        <label class="ep-field full"><span>Estruturas manter</span><input id="epDetPostManter" type="text" value="${escapeHtml((p.estruturasManter || []).join(", "))}" data-det-campo="estruturasManter"></label>
        <label class="ep-field full"><span>Estruturas instalar</span><input id="epDetPostInstalar" type="text" value="${escapeHtml((p.estruturasInstalar || []).join(", "))}" data-det-campo="estruturasInstalar"></label>
        <label class="ep-field full"><span>Estruturas remover</span><input id="epDetPostRemover" type="text" value="${escapeHtml((p.estruturasRemover || []).join(", "))}" data-det-campo="estruturasRemover"></label>
        <label class="ep-field full"><span>Realocar estrutura</span><input id="epDetPostRealoca" type="text" value="${escapeHtml((p.estruturasRealoca || []).join(", "))}" placeholder="Ex.: LD" data-det-campo="estruturasRealoca"></label>
        <label class="ep-field full"><span>Realocar a retirar</span><input id="epDetPostRealocaRem" type="text" value="${escapeHtml((p.estruturasRealocarRemover || []).join(", "))}" placeholder="Ex.: LD" data-det-campo="estruturasRealocarRemover"></label>
        <label class="ep-field"><span>Escala da anotação</span><input id="epDetPostEscala" type="number" min="0.25" max="4" step="0.05" value="${Math.max(0.25, Math.min(4, Number(p.escalaAnotacao) || 1))}" data-det-campo="escalaAnotacao"></label>
        <label class="ep-field"><span>Barramento</span><input id="epDetPostBarr" type="text" value="${escapeHtml(p.baterramento || "")}" data-det-campo="baterramento"></label>
        <label class="ep-field full"><span>Ramais (um por linha)</span><textarea id="epDetPostRamais" rows="2" data-det-campo="ramais">${escapeHtml(p.ramais || "")}</textarea></label>
      </div>${sug}
      <div class="ep-det-actions">
        <button type="button" class="ep-btn small" data-det-acao="vincular">Vincular barramento</button>
        <button type="button" class="ep-btn small" data-det-acao="resetAnot">Anotação automática</button>
        <button type="button" class="ep-btn small" data-det-acao="centrar">Centralizar no desenho</button>
      </div>`;
  } else if (sel.tipo === "trecho") {
    const t = acharTrecho(sel.idx);
    if (!t) { box.innerHTML = '<div class="ep-empty-list">Cabo não encontrado.</div>'; return; }
    const lista = t.rede === "MT" ? CABOS_MT_LISTA : CABOS_BT_LISTA;
    const optsCat = ['<option value="">— escolha um cabo do catálogo —</option>']
      .concat(lista.map((x) => `<option value="${escapeHtml(x)}">${escapeHtml(x)}</option>`)).join("");
    let info = "";
    if (t.textoOriginal) info += `Anotação original: <span class="ep-mono">${escapeHtml(t.textoOriginal)}</span><br>`;
    info += `Mapeamento: <b>${escapeHtml(t.mapeamento || "—")}</b>`;
    if (t.avisoCondutor) info += "<br>" + escapeHtml(t.avisoCondutor);
    box.innerHTML = `
      <div class="ep-det-head">
        <div><span class="ep-det-eyebrow">Cabo ${escapeHtml(t.rede)}</span><h3>${escapeHtml(t.id)}</h3></div>
        <span class="ep-det-badge ${String(t.operacao).toLowerCase()}">${escapeHtml(t.operacao)}</span>
      </div>
      <div class="ep-det-sub">P${t.origem} → P${t.destino} · ${escapeHtml(t.fonte || "")} · ${t.metragem ?? "—"} m</div>
      <div class="ep-form-grid ep-det-grid">
        <label class="ep-field"><span>Operação</span><select id="epDetCaboOp" data-det-campo="operacao">${opcoesSelect(["Instalando", "Removendo", "Existente", "Substituindo"], t.operacao)}</select></label>
        <label class="ep-field"><span>Metragem (m)</span><input id="epDetCaboMet" type="number" min="0" step="1" value="${t.metragem ?? ""}" data-det-campo="metragem"></label>
        <label class="ep-field"><span>Condutor (eProject)</span><input id="epDetCaboCond" type="text" value="${escapeHtml(t.condutor || "")}" data-det-campo="condutor"></label>
        <label class="ep-field"><span>Fases</span><input id="epDetCaboFases" type="text" value="${escapeHtml(t.fases || "")}" data-det-campo="fases"></label>
        <label class="ep-field"><span>Escala da anotação</span><input id="epDetCaboEscala" type="number" min="0.25" max="4" step="0.05" value="${Math.max(0.25, Math.min(4, Number(t.escalaAnotacao) || 1))}" data-det-campo="escalaAnotacao"></label>
        <label class="ep-field full"><span>Descrição final no desenho</span><input id="epDetCaboDesc" type="text" value="${escapeHtml(t.descricao || "")}" data-det-campo="descricao"></label>
        <label class="ep-field full"><span>Usar cabo do catálogo CadSuite</span><select id="epDetCaboCat">${optsCat}</select></label>
        ${t.condutorRemover ? `<label class="ep-field full"><span>Descrição a retirar</span><input id="epDetCaboDescRem" type="text" value="${escapeHtml(t.descricaoRemover || "")}" data-det-campo="descricaoRemover"></label>` : ""}
      </div>
      <div class="ep-info-box">${info}</div>
      <div class="ep-det-actions">
        <button type="button" class="ep-btn small" data-det-acao="catUsar">Usar do catálogo</button>
        <button type="button" class="ep-btn small" data-det-acao="restaurarOriginal">Usar condutor original</button>
        <button type="button" class="ep-btn small" data-det-acao="centrarCabo">Centralizar no desenho</button>
      </div>`;
  }
  ligarEventosDetalhes(box, sel);
  if (focoId) {
    const el = box.querySelector("#" + focoId);
    if (el) setTimeout(() => { try { el.focus(); if (el.select && el.tagName === "INPUT") el.select(); } catch (e) { /* */ } }, 0);
  }
}
const CABOS_MT_LISTA = ["1xS1/0-7,9kV", "1xS04-7,9kV", "1xC16-7,9kV", "1xC95-13,8kV", "(S04)", "3xS04-13,8kV", "3xS1/0-13,8kV", "3xS2/0-13,8kV", "3xA4/0-13,8kV", "3xS4/0-13,8kV", "3xS336,4-13,8kV", "3xC16-13,8kV", "3xC25-13,8kV", "3xC35-13,8kV", "3xC70-13,8kV", "3xC120-13,8kV", "3xW2,25", "3xA35P(7,94)-13,8kV", "3xA70P(7,94)-13,8kV", "3xA185P(7,94)-13,8kV", "3xA35P-13,8kV", "3xA70P-13,8kV", "3xA185P-13,8kV", "C 3x1x50(50)-20kV", "C 3x1x70(70)-20kV", "C 3x1x120(120)-20kV", "C 3x1x300(300)-20kV"];
const CABOS_BT_LISTA = ["RAMA25", "PB35", "PB70", "PB120", "1xA04(04)", "2xA04(04)", "3xA04(04)", "1xA02(02)", "2xA02(02)", "3xA02(02)", "3xA1/0(1/0)", "3xA2/0(2/0)", "3xA4/0(4/0)", "1xC16(16)", "1xC25(25)", "1xC35(35)", "1xC70(70)", "1xC120(120)", "2xC16(16)", "2xC25(25)", "2xC35(35)", "2xC70(70)", "2xC120(120)", "3xC16(16)", "3xC25(25)", "3xC35(35)", "3xC70(70)", "3xC120(120)", "1xS25P(25)", "3xS25P(25)", "3xS50P(35)", "3xS95P(50)", "16", "(C16)", "(C25)", "(C35)", "(C70)", "(C120)", "C 3x1x95(95)"];

function aplicarCampoDetalhe(campo, el) {
  if (!S.projeto || !S.selecionado) return;
  const sel = S.selecionado;
  const valor = el.type === "checkbox" ? el.checked : el.value;
  if (sel.tipo === "poste") {
    const p = acharPoste(sel.numero); if (!p) return;
    const idEl = el.id;
    editor.executar("Editar poste " + p.id, () => {
      if (campo === "operacao") p.operacao = String(valor);
      else if (campo === "tipo") p.tipo = String(valor);
      else if (campo === "altura") { const v = Number(valor); if (v > 0) p.altura = v; }
      else if (campo === "esforco") p.esforco = String(valor || "").trim() || "600";
      else if (campo === "rotacao") { const v = parseFloat(String(valor).replace(",", ".")); if (Number.isFinite(v)) p.rotacao = ((v % 360) + 360) % 360; }
      else if (campo === "estruturasManter") p.estruturasManter = splitLista(valor);
      else if (campo === "estruturasInstalar") p.estruturasInstalar = splitLista(valor);
      else if (campo === "estruturasRemover") p.estruturasRemover = splitLista(valor);
      else if (campo === "estruturasRealoca") { p.estruturasRealoca = splitLista(valor); p.realocar = p.estruturasRealoca.length > 0 || !!p.realocar; }
      else if (campo === "estruturasRealocarRemover") { p.estruturasRealocarRemover = splitLista(valor); p.realocarRemover = p.estruturasRealocarRemover.length > 0 || !!p.realocarRemover; }
      else if (campo === "escalaAnotacao") { const v = parseFloat(String(valor).replace(",", ".")); if (Number.isFinite(v)) p.escalaAnotacao = Math.max(0.25, Math.min(4, v)); }
      else if (campo === "baterramento") p.baterramento = String(valor || "").trim();
      else if (campo === "ramais") p.ramais = String(valor || "").replace(/\r/g, "").trim();
      else return;
      p.semDados = false;
      if (campo !== "escalaAnotacao" && campo !== "baterramento" && campo !== "ramais") p.anotacaoOriginal = false;
      revalidarEstruturas(S.projeto);
    }, editorCtx);
  } else if (sel.tipo === "trecho") {
    const t = acharTrecho(sel.idx); if (!t) return;
    const idEl = el.id;
    editor.executar("Editar cabo " + t.id, () => {
      if (campo === "operacao") t.operacao = String(valor);
      else if (campo === "metragem") { const raw = String(valor ?? "").trim(); const v = raw === "" ? null : Number(raw); t.metragem = Number.isFinite(v) ? v : null; }
      else if (campo === "condutor") t.condutor = String(valor || "").trim();
      else if (campo === "fases") t.fases = String(valor || "").trim();
      else if (campo === "escalaAnotacao") { const v = parseFloat(String(valor).replace(",", ".")); if (Number.isFinite(v)) t.escalaAnotacao = Math.max(0.25, Math.min(4, v)); }
      else if (campo === "descricao") t.descricao = String(valor || "").trim() || t.condutor || "";
      else if (campo === "descricaoRemover") t.descricaoRemover = String(valor || "").trim();
      else return;
      if (campo === "operacao" || campo === "metragem") t.anotacaoOriginal = false;
      if (campo === "condutor" || campo === "fases" || campo === "descricao") {
        const auto = descricaoFinal(t.condutor, t.rede, t.fases);
        if (auto.descricao === t.descricao && auto.mapeamento === "exato") t.mapeamento = "exato";
        else if (t.descricao === String(t.condutor || "").trim() && auto.mapeamento === "original") t.mapeamento = "original";
        else t.mapeamento = "manual";
        t.anotacaoOriginal = false;
      }
    }, editorCtx);
  }
}
function ligarEventosDetalhes(box, sel) {
  box.querySelectorAll("[data-det-campo]").forEach((el) => {
    el.addEventListener("change", () => aplicarCampoDetalhe(el.dataset.detCampo, el));
  });
  box.querySelectorAll("[data-det-rot]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const inp = box.querySelector("#epDetPostRot");
      if (!inp) return;
      const atual = parseFloat(String(inp.value || "0").replace(",", ".")) || 0;
      const delta = Number(btn.dataset.detRot) || 0;
      inp.value = String(Math.round((((atual + delta) % 360) + 360) % 360 * 100) / 100);
      aplicarCampoDetalhe("rotacao", inp);
    });
  });
  box.querySelectorAll("[data-det-acao]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const acao = btn.dataset.detAcao;
      if (acao === "aplicarSugestao") {
        if (sel.tipo === "poste") { const p = acharPoste(sel.numero); if (p && p.estruturaSugerida) aplicarEstruturas([p.numero]); }
      } else if (acao === "vincular") {
        if (sel.tipo === "poste") modaisApi?.abrirModalVincularBarramento(sel.numero);
      } else if (acao === "resetAnot") {
        if (sel.tipo === "poste") { const p = acharPoste(sel.numero); if (p) editor.executar("Anotação automática " + p.id, () => { p.anotacaoPos = null; p.anotacaoOriginal = false; }, editorCtx); }
      } else if (acao === "centrar") {
        if (sel.tipo === "poste") { const p = acharPoste(sel.numero); if (p) { S.view.ox = S.canvas.w / 2 - p.x * S.view.scale; S.view.oy = S.canvas.h / 2 + p.y * S.view.scale; agendarDraw(); } }
      } else if (acao === "catUsar") {
        const sv = box.querySelector("#epDetCaboCat")?.value;
        const inp = box.querySelector("#epDetCaboDesc");
        if (sv && inp) { inp.value = sv; aplicarCampoDetalhe("descricao", inp); }
      } else if (acao === "restaurarOriginal") {
        const inpCond = box.querySelector("#epDetCaboCond");
        const inp = box.querySelector("#epDetCaboDesc");
        if (inpCond && inp) { inp.value = String(inpCond.value || "").trim(); aplicarCampoDetalhe("descricao", inp); }
      } else if (acao === "centrarCabo") {
        if (sel.tipo === "trecho") {
          const t = acharTrecho(sel.idx); const pts = t ? pontosTrecho(t) : null;
          if (pts) { const cx = (pts[0][0] + pts[1][0]) / 2, cy = (pts[0][1] + pts[1][1]) / 2; S.view.ox = S.canvas.w / 2 - cx * S.view.scale; S.view.oy = S.canvas.h / 2 + cy * S.view.scale; agendarDraw(); }
        }
      }
    });
  });
}

let textoTransacaoAberta = false;
function inicializarPainelTexto() {
  const selEst = $("#epTxtPropEstilo");
  if (selEst && !selEst.options.length) {
    selEst.innerHTML = ESTILOS_TEXTO.map((e) => `<option value="${e.id}">${escapeHtml(e.nome)}</option>`).join("");
  }
  const box = $("#epTextoProps");
  if (box && !box._ligado) {
    box._ligado = true;
    $("#epTxtPropCor")?.addEventListener("click", (ev) => {
      const tx = textoSelAtual(); const btn = ev.currentTarget;
      if (!tx || !btn) return;
      abrirColorPicker(btn, { aci: tx.cor, rgb: tx.rgb, trueColor: tx.trueColor }, (corSel) => {
        const c = normalizarCor(corSel);
        editor.executar("Cor do texto", () => { tx.cor = c.aci; tx.rgb = c.rgb; tx.trueColor = c.trueColor; }, editorCtx);
        atualizarBotaoCor(btn, c);
        sincronizarPainelTexto(true);
      });
    });
    $("#epTxtPropEstilo")?.addEventListener("change", (ev) => aplicarPropTexto("estilo", ev.target.value, "Estilo do texto"));
    const campoNum = (id, campo, min, desc, inteiro) => {
      const el = $(id); if (!el) return;
      el.addEventListener("focus", () => abrirTransacaoTexto());
      el.addEventListener("input", () => {
        abrirTransacaoTexto();
        const tx = textoSelAtual(); if (!tx) return;
        let v = parseFloat(String(el.value || "").replace(",", "."));
        if (!Number.isFinite(v)) return;
        if (inteiro) v = Math.round(v);
        if (min != null) v = Math.max(min, v);
        if (campo === "largura") v = Math.max(0, v);
        if (campo === "h" && v < 0.05) return;
        tx[campo] = v;
        agendarDraw();
        atualizarBarraTextoTemporaria();
      });
      const fechar = () => fecharTransacaoTexto(desc);
      el.addEventListener("change", fechar);
      el.addEventListener("blur", fechar);
    };
    campoNum("#epTxtPropTam", "h", 0.05, "Tamanho do texto");
    campoNum("#epTxtPropRot", "rot", null, "Rotação do texto");
    campoNum("#epTxtPropLarg", "largura", 0, "Largura da caixa do texto");
    $$("#epTxtPropAlign button").forEach((b) => {
      b.addEventListener("click", () => {
        const tx = textoSelAtual(); if (!tx) return;
        editor.executar("Alinhamento do texto", () => {
          tx.halign = b.dataset.h || "center";
          tx.valign = b.dataset.v || "middle";
        }, editorCtx);
        sincronizarPainelTexto(true);
      });
    });
    $("#epTextoPropsFechar")?.addEventListener("click", () => {
      S.editor.textoSelecionado = null;
      sincronizarPainelTexto(true);
      renderSelectionBar(); draw();
    });
    const head = $("#epTextoPropsHead");
    if (head) {
      head.addEventListener("mousedown", (ev) => {
        if (ev.target.closest("button")) return;
        ev.preventDefault();
        const r = box.getBoundingClientRect();
        const wrap = box.parentElement.getBoundingClientRect();
        const ox = ev.clientX - r.left, oy = ev.clientY - r.top;
        const mover = (e2) => {
          const x = Math.max(4, Math.min(wrap.width - r.width - 4, e2.clientX - wrap.left - ox));
          const y = Math.max(4, Math.min(wrap.height - r.height - 4, e2.clientY - wrap.top - oy));
          box.style.left = x + "px"; box.style.top = y + "px";
          box.style.right = "auto";
        };
        const soltar = () => { window.removeEventListener("mousemove", mover); window.removeEventListener("mouseup", soltar); };
        window.addEventListener("mousemove", mover); window.addEventListener("mouseup", soltar);
      });
    }
  }
}
function textoSelAtual() {
  const idx = S.editor.textoSelecionado;
  if (idx == null || !S.projeto || !Array.isArray(S.projeto.textos)) return null;
  return S.projeto.textos[idx] || null;
}
function abrirTransacaoTexto() {
  if (textoTransacaoAberta || !textoSelAtual()) return;
  editor.iniciarTransacao();
  textoTransacaoAberta = true;
}
function fecharTransacaoTexto(desc) {
  if (!textoTransacaoAberta) return;
  textoTransacaoAberta = false;
  editor.finalizarTransacao(desc || "Editar texto MTEXT", editorCtx);
}
function aplicarPropTexto(campo, valor, desc) {
  const tx = textoSelAtual(); if (!tx) return;
  editor.executar(desc, () => { tx[campo] = valor; }, editorCtx);
  sincronizarPainelTexto(true);
}
function atualizarBarraTextoTemporaria() {
  const tx = textoSelAtual();
  const bar = $("#epSelectionBar");
  if (!tx || !bar) return;
  const box = caixaTexto(tx);
  bar.innerHTML = `<span class="ep-tag">MTEXT</span><strong>${escapeHtml(String(tx.texto || "").slice(0, 40))}</strong> · caixa ${box.w.toFixed(2)} m · altura ${box.h.toFixed(2)} m · estilo ${escapeHtml(estiloTexto(tx.estilo).nome)} · arraste a régua para redimensionar`;
}
function sincronizarPainelTexto(forcar) {
  const box = $("#epTextoProps");
  if (!box) return;
  const tx = textoSelAtual();
  if (!tx) { box.classList.add("hidden"); return; }
  box.classList.remove("hidden");
  const setVal = (id, val) => {
    const el = $(id); if (!el) return;
    if (!forcar && document.activeElement === el) return;
    el.value = String(val);
  };
  atualizarBotaoCor($("#epTxtPropCor"), { aci: tx.cor, rgb: tx.rgb, trueColor: tx.trueColor });
  setVal("#epTxtPropTam", Number(tx.h) || 2.5);
  setVal("#epTxtPropEstilo", estiloTexto(tx.estilo).id);
  setVal("#epTxtPropRot", Number(tx.rot) || 0);
  setVal("#epTxtPropLarg", Number(tx.largura) > 0 ? Number(tx.largura) : 0);
  const ha = tx.halign === "left" || tx.halign === "right" ? tx.halign : "center";
  const va = tx.valign === "top" || tx.valign === "bottom" ? tx.valign : "middle";
  $$("#epTxtPropAlign button").forEach((b) => b.classList.toggle("active", b.dataset.h === ha && b.dataset.v === va));
  const title = $("#epTextoPropsHead")?.querySelector("span");
  if (title) title.textContent = `MTEXT · ${String(tx.texto || "").slice(0, 18) || "texto"}`;
}
function fechaTextoSemSelecao() {
  if (textoTransacaoAberta) fecharTransacaoTexto("Editar texto MTEXT");
}

function renderSelectionBar() {
  const bar = $("#epSelectionBar");
  if (!bar) return;
  const sel = S.selecionado;
  const f = S.editor.ferramenta;
  sincronizarPainelTexto();
  const laySel = layoutAtivo();
  if (laySel && !S.editor.dxfSel && S.editor.textoSelecionado == null) {
    bar.textContent = `Layout ${laySel.nome}: clique em um bloco/entidade para selecionar · arraste grips para ajustar · Ctrl+C copia · selecione a aba Modelo e Ctrl+V para colar no desenho`;
    if ($("#epHud")) $("#epHud").textContent = `Layout ${laySel.nome}`;
    return;
  }
  const dicas = {
    select: "Selecione: clique ou arraste uma caixa no vazio (Ctrl+clique adiciona) · arraste um poste para mover · botão do meio/espaço arrasta o mapa · roda do mouse = zoom · duplo clique edita · Ctrl+E gira poste",
    mover: "Mover: arraste qualquer poste selecionado (snap/orto ativos) · Esc cancela",
    poste: "Criar poste: clique no desenho (snap/grade) · Esc volta a selecionar",
    "cabo-mt": "Criar cabo MT: clique no poste de origem e depois no destino · Esc cancela",
    "cabo-bt": "Criar cabo BT: clique no poste de origem e depois no destino · Esc cancela",
    dividir: "Dividir: clique em um cabo para inserir um poste no ponto",
    aparar: "Aparar: clique perto da ponta do cabo para cortar até a interseção mais próxima",
    estender: "Estender: clique perto da ponta do cabo para estender até o próximo poste/cabo",
    anotacao: "Mover anotação: arraste a bolha/texto do poste no desenho (só a posição visual; não é o Realocar estrutura do CadSuite) · Esc volta a selecionar · no Selecionar, arraste a anotação diretamente",
    texto: "Texto (MTEXT): clique no desenho para criar · duplo clique em um texto existente edita (texto, altura, cor e rotação)",
    linha: "Linha: clique no ponto inicial e no final (continua encadeando) · Esc encerra · snap/orto ativos",
    polilinha: "Polilinha: clique nos vértices · Enter ou duplo clique conclui · Esc cancela",
    retangulo: "Retângulo: clique em um canto e no canto oposto · Esc cancela",
    circulo: "Círculo: clique no centro e depois na borda (raio) · Esc cancela",
    arco: "Arco: clique no centro, no início e no fim (sentido anti-horário) · Esc cancela",
  };
  if (f && f !== "select" && dicas[f]) {
    bar.textContent = dicas[f];
    if ($("#epHud")) $("#epHud").textContent = dicas[f];
    return;
  }
  if (S.editor.textoSelecionado != null && S.projeto && S.projeto.textos && S.projeto.textos[S.editor.textoSelecionado]) {
    const tx = S.projeto.textos[S.editor.textoSelecionado];
    const bx = caixaTexto(tx);
    bar.innerHTML = `<span class="ep-tag">MTEXT</span><strong>${escapeHtml(String(tx.texto || "").slice(0, 60))}</strong> · caixa ${bx.w.toFixed(2)} m${bx.largura > 0 ? "" : " (auto)"} · altura ${escapeHtml(tx.h)} · cor ${escapeHtml(tx.cor)} · ${escapeHtml(estiloTexto(tx.estilo).nome)} · ${escapeHtml(bx.ha)}/${escapeHtml(bx.va)} · rotação ${escapeHtml(tx.rot)}° · régua acima da caixa redimensiona · duplo clique edita · Del exclui — Ctrl+E gira`;    return;
  }
  if (S.editor.dxfSel && S.projeto) {
    const ent = (listaDesenhoAtiva() || [])[S.editor.dxfSel.entIdx];
    if (ent) {
      const ehBloco = ent.tipo === "INSERT" && ent.bloco;
      const temTxt = (ent.prims || []).some((p) => p.t === "text");
      const qtd = (ent.prims || []).length;
      const titulo = ehBloco ? ("BLOCO " + ent.bloco) : (ent.usuario ? ("DESENHO " + (ent.tipo || "")) : (ent.tipo || "DXF"));
      const detalhe = ehBloco
        ? `camada ${escapeHtml(ent.camada || "0")} — arraste para mover — Ctrl+E gira — Del exclui`
        : `${ent.usuario ? "criado no editor" : "camada " + escapeHtml(ent.camada || "0")} — ${qtd} primitiva(s)${temTxt ? " — contém texto" : ""} — clique nos pontos (grips) para editar — arraste para mover — Ctrl+E gira${temTxt ? " — duplo clique edita o texto" : ""} — Del exclui`;
      bar.innerHTML = `<span class="ep-tag">${escapeHtml(titulo)}</span><strong>${detalhe}</strong>`;
      return;
    }
  }
  if (!sel || !S.projeto) {
    bar.textContent = dicas.select;
    if ($("#epHud")) $("#epHud").textContent = S.projeto ? "Prévia do projeto" : "Abra ou crie um projeto";
    return;
  }
  if (S.editor.selecionados.size > 1) {
    bar.innerHTML = `<strong>${S.editor.selecionados.size} itens selecionados</strong> · arraste um poste para mover o grupo · Del exclui · Ctrl+C/Ctrl+V · Esc limpa`;
    return;
  }
  if (sel.tipo === "poste") {
    const p = acharPoste(sel.numero);
    if (!p) return;
    const extra = p.estruturaSugerida
      ? ` · sugestão ${p.estruturaSugerida}` + (p.anguloExterno != null ? ` (${p.anguloExterno.toFixed(1)}° ${p.situacaoEstrutura})` : "")
      : "";
    bar.innerHTML = `<span class="ep-tag">${escapeHtml(p.id)}</span><strong>${escapeHtml(p.operacao + " " + p.codigoDescricao)}</strong> · ${escapeHtml(`${p.tipo} ${p.altura} m · ${p.esforcoTxt} daN`)} ·
      anotação: ${escapeHtml(linhasAnotacaoPoste(p).join(" / "))} ·
      rotação: <b>${Math.round((Number(p.rotacao) || 0) * 10) / 10}°</b> · escala da anotação: <b>${(Math.max(0.25, Math.min(4, Number(p.escalaAnotacao) || 1))).toFixed(2)}x</b> — estruturas: ${escapeHtml(p.resumoEstruturas() || "—")}${escapeHtml(extra)} · Ctrl+E girar · duplo clique para editar`;
  } else {
    const t = acharTrecho(sel.idx);
    if (!t) return;
    bar.innerHTML = `<span class="ep-tag">${escapeHtml(t.id)}</span><strong>${escapeHtml(t.descricao || t.condutor || "sem condutor")}</strong> · ${escapeHtml(t.operacao)} · ${t.metragem || "—"} m ·
      condutor ${escapeHtml(t.condutor || "—")} · ${escapeHtml(t.mapeamento || "")} — escala da anotação: <b>${(Math.max(0.25, Math.min(4, Number(t.escalaAnotacao) || 1))).toFixed(2)}x</b>${t.textoOriginal ? " · original: " + escapeHtml(t.textoOriginal) : ""} · duplo clique para editar`;
  }
}

/* ------------------------------------------------------- calculo (Rust) -- */
function payloadCalculo() {
  if (!S.projeto) return null;
  return {
    area: S.calculo.area === "rural" ? "rural" : "urbana",
    postes: S.projeto.postes.map((p) => ({
      id: "P" + p.numero, numero: p.numero, x: p.x, y: p.y, rotacao: p.rotacao || 0,
      altura: p.altura, esforco: p.esforcoTxt, tipo: p.tipo,
      operacao: p.operacao, codigoDescricao: p.codigoDescricao,
      estruturasManter: p.estruturasManter || [], estruturasInstalar: p.estruturasInstalar || [],
      estruturasRemover: p.estruturasRemover || [],
    })),
    trechos: S.projeto.trechos.map((t) => ({
      rede: t.rede, origem: t.origem, destino: t.destino, operacao: t.operacao,
      descricao: t.descricao || t.condutor || "", condutor: t.condutor || "",
      metragem: t.metragem || 0,
    })),
  };
}
function salvarPreferenciasCalculo() {
  try {
    localStorage.setItem(LS.calculo, JSON.stringify({
      area: S.calculo.area, mostrarVisual: !!S.calculo.mostrarVisual, mostrarAngulos: !!S.calculo.mostrarAngulos,
    }));
  } catch (e) { /* */ }
}
async function rodarCalculo() {
  if (!S.projeto) { toast.warning("Cálculo", "Analise o projeto antes de calcular."); return; }
  if (S.calculo.carregando) return;
  if (!window.desktop?.eprojectCalcular) {
    toast.warning("Cálculo", "Disponível apenas no app desktop (Tauri).");
    return;
  }
  S.calculo.carregando = true;
  S.calculo.erro = null;
  renderCalculo();
  try {
    await new Promise((r) => setTimeout(r, 10));
    const payload = payloadCalculo();
    const r = await window.desktop.eprojectCalcular(JSON.stringify(payload));
    if (!r || r.ok === false) throw new Error((r && r.error) || "Falha ao calcular");
    S.calculo.resultado = r;
    S.calculo.desatualizado = false;
    if (S.calculo.selecionado && !(r.postes || []).some((p) => p.id === S.calculo.selecionado)) S.calculo.selecionado = null;
    const rs = r.resumo || {};
    toast.success("Cálculo de esforço",
      `${rs.postes || 0} poste(s) · ${rs.amaracoes || 0} amarração(ões) · ${rs.tramos || 0} tramo(s) · ${rs.divergencias || 0} divergência(s)`);
  } catch (e) {
    S.calculo.erro = (e && e.message) ? e.message : String(e);
    S.calculo.resultado = null;
    toast.error("Cálculo de esforço", S.calculo.erro);
  } finally {
    S.calculo.carregando = false;
    renderCalculo();
    draw();
  }
}
function limparCalculo() {
  S.calculo.resultado = null;
  S.calculo.erro = null;
  S.calculo.selecionado = null;
  S.calculo.desatualizado = false;
  renderCalculo();
  draw();
}
async function exportarCalculoJson() {
  const r = S.calculo.resultado;
  if (!r || !r.documento) { toast.info("Cálculo", "Calcule a rede antes de exportar o JSON."); return { ok: false }; }
  try {
    const base = nomeBaseSaida();
    const out = await salvarTexto({
      titulo: "Salvar cálculo de esforço (JSON)",
      nomePadrao: baseName(base) + "_CALCULO_DE_ESFORCO.json",
      filtros: [{ name: "JSON", extensions: ["json"] }],
      conteudo: JSON.stringify(r.documento, null, 2),
    });
    if (out.salvo) {
      toast.success("Cálculo salvo", out.caminho || "");
      return { ok: true, caminho: out.caminho };
    }
    return { ok: false, cancelado: true };
  } catch (e) {
    toast.error("Falha ao salvar cálculo", e.message || String(e));
    return { ok: false, erro: e.message };
  }
}
function fmtCalc(v, dec) {
  const n = Number(v);
  if (!Number.isFinite(n)) return "—";
  return dec ? n.toFixed(dec) : String(Math.round(n));
}
function renderCalculo() {
  const badge = $("#epBadgeCalc");
  const resumoBox = $("#epCalcResumo");
  const lista = $("#epListCalc");
  const r = S.calculo.resultado;
  const btn = $("#epBtnCalcRodar");
  if (btn) { btn.disabled = !!S.calculo.carregando; btn.innerHTML = S.calculo.carregando
    ? '<svg class="icon icon-sm"><use href="#i-refresh"/></svg>Calculando...'
    : '<svg class="icon icon-sm"><use href="#i-bolt"/></svg>Calcular'; }
  if (badge) {
    badge.textContent = r && r.resumo ? String(r.resumo.postes || 0) : "0";
    badge.classList.toggle("alert", !!(r && r.resumo && r.resumo.divergencias > 0));
  }
  if (resumoBox) {
    if (S.calculo.carregando) {
      resumoBox.innerHTML = '<div class="ep-summary-empty">Calculando em Rust…</div>';
    } else if (S.calculo.erro) {
      resumoBox.innerHTML = `<div class="ep-summary-empty" style="color:#fca5a5">${escapeHtml(S.calculo.erro)}</div>`;
    } else if (!r) {
      resumoBox.innerHTML = '<div class="ep-summary-empty">Clique em <b>Calcular</b> para rodar o cálculo de esforço da rede.<br>Camadas temporárias: <b>CS_CALCULO_VISUAL</b> e <b>CS_POSTE_EDITANDO</b> (não plotáveis; não vão para o DXF).</div>';
    } else {
      const rs = r.resumo || {};
      resumoBox.innerHTML = `
        <div class="ep-stat-grid">
          <div class="ep-stat ok"><div class="num">${rs.postes || 0}</div><div class="lbl">Postes</div></div>
          <div class="ep-stat"><div class="num">${rs.amaracoes || 0}</div><div class="lbl">Amarrações</div></div>
          <div class="ep-stat info"><div class="num">${rs.tramos || 0}</div><div class="lbl">Tramos</div></div>
          <div class="ep-stat ${rs.divergencias ? "err" : "ok"}"><div class="num">${rs.divergencias || 0}</div><div class="lbl">Divergências</div></div>
        </div>
        <div class="ep-summary-line">MT <b>${rs.arestasMt || 0}</b> · calculados <b>${rs.calculados || 0}</b> ·
          passagens <b>${rs.passagens || 0}</b> · fins <b>${rs.fins || 0}</b> · deriv. <b>${rs.derivacoes || 0}</b>
          ${S.calculo.desatualizado ? ' · <span style="color:#fcd34d">desatualizado: recalcule</span>' : ""}</div>
        <div class="ep-summary-line">${escapeHtml(r.mensagem || "")}${rs.avisos && rs.avisos.length ? " · " + rs.avisos.slice(0, 2).map(escapeHtml).join(" · ") : ""}</div>`;
    }
  }
  if (!lista) return;
  if (!r || !r.postes) { lista.innerHTML = ''; return; }
  const filtro = S.calculo.filtro || "todos";
  const itens = r.postes.filter((p) => {
    if (filtro === "divergencias") return (p.divergencias || []).length > 0;
    if (filtro === "amarracao") return p.papel === "Amarracao";
    if (filtro === "passagem") return p.papel === "Passagem" || p.papel === "BT";
    if (filtro === "pendente") return p.visual && p.visual.cor === 1;
    return true;
  });
  lista.innerHTML = "";
  if (!itens.length) {
    const vazio = document.createElement("div");
    vazio.className = "ep-empty-list";
    vazio.textContent = "Nenhum poste neste filtro.";
    lista.appendChild(vazio);
    return;
  }
  for (const p of itens) {
    const row = document.createElement("div");
    row.className = "ep-row ep-row-calc" + (S.calculo.selecionado === p.id ? " selected" : "");
    row.dataset.calcId = p.id;
    const viz = p.visual || {};
    const corCls = viz.cor === 1 ? "c1" : viz.cor === 3 ? "c3" : viz.cor === 6 ? "c6" : "c2";
    const est = p.normaEstrutura || p.estruturaRecomendada || p.estruturaSugerida || "—";
    const normaTxt = p.resultadoTipo === "NORMA" ? (p.normaFonte || "NORMA") + (p.normaPoste ? " · " + p.normaPoste : "")
      : (p.resultadoTipo === "NORMA_SEM_SOLUCAO" ? "norma sem solução" : "cálculo");
    const badgeCls = p.resultadoTipo === "NORMA" ? "ok" : (p.resultadoTipo === "NORMA_SEM_SOLUCAO" ? "warn" : "");
    row.innerHTML = `<span class="ep-calc-status ${corCls}"></span>
      <div class="ep-col-main">
        <div class="ep-col-title">${escapeHtml(p.id)} · ${escapeHtml(p.papel || "")}${p.familia ? " · " + escapeHtml(p.familia) : ""}
          <span class="ep-calc-badge ${badgeCls}">${escapeHtml(normaTxt)}</span></div>
        <div class="ep-col-sub">${escapeHtml(est)} · R ${escapeHtml(fmtCalc(p.r))} daN · Deq ${escapeHtml(fmtCalc(p.deq))} daN${p.tramos && p.tramos.length ? " · T " + escapeHtml(p.tramos.join("/")) + " VR5 " + escapeHtml((p.vr5s || []).map((x) => fmtCalc(x)).join("/")) + "m" : ""}</div>
      </div>
      <div class="ep-col-side">${p.calculado ? "calculado" : escapeHtml(String(p.papel || "").toLowerCase())}${(p.divergencias || []).length ? " · " + p.divergencias.length + " div." : ""}</div>`;
    row.addEventListener("click", () => {
      S.calculo.selecionado = p.id;
      const num = parseInt(String(p.id).replace(/\D+/g, ""), 10);
      if (num && acharPoste(num)) selecionarPoste(num, true);
      else { renderCalculo(); draw(); }
    });
    row.addEventListener("dblclick", () => {
      const num = parseInt(String(p.id).replace(/\D+/g, ""), 10);
      if (num && acharPoste(num)) abrirDetalhesLateral("poste", num);
    });
    lista.appendChild(row);
  }
}

/* ------------------------------------------------------------- selecao ---- */
function atualizarSelecaoListas() {
  $$("#epListPostes .ep-row").forEach((el) => el.classList.toggle("selected",
    estaSelecionadoPoste(Number(el.dataset.poste))));
  $$("#epListCabos .ep-row").forEach((el) => el.classList.toggle("selected",
    estaSelecionadoTrecho(Number(el.dataset.trecho))));
  const sel = document.querySelector(".ep-row.selected");
  if (sel) { try { sel.scrollIntoView({ block: "nearest" }); } catch (e) { /* */ } }
}
function focarNoItem(tipo, key) {
  const c = S.canvas;
  if (!c.w) return;
  let x, y;
  if (tipo === "poste") { const p = acharPoste(key); if (!p) return; x = p.x; y = p.y; }
  else { const t = acharTrecho(key); if (!t) return; const pts = pontosTrecho(t); if (!pts) return; x = (pts[0][0] + pts[1][0]) / 2; y = (pts[0][1] + pts[1][1]) / 2; }
  S.view.ox = c.w / 2 - x * S.view.scale;
  S.view.oy = c.h / 2 + y * S.view.scale;
  if (S.view.scale < 0.05) {
    S.view.scale = 0.35;
    S.view.ox = c.w / 2 - x * S.view.scale;
    S.view.oy = c.h / 2 + y * S.view.scale;
  }
}
function selecionarPoste(numero, focar, ev) {
  if (layoutAtivo()) trocarEspacoLayout("modelo");
  const aditivo = !!(ev && (ev.ctrlKey || ev.metaKey || ev.shiftKey));
  S.editor.dxfSel = null;
  const key = editor.chavePoste(numero);
  if (aditivo) {
    if (S.editor.selecionados.has(key)) S.editor.selecionados.delete(key);
    else S.editor.selecionados.add(key);
    S.selecionado = { tipo: "poste", numero };
  } else {
    S.editor.selecionados = new Set([key]);
    S.selecionado = { tipo: "poste", numero };
  }
  if (S.calculo && S.calculo.resultado) {
    S.calculo.selecionado = "P" + numero;
    renderCalculo();
  }
  selecionarAbaSidebar("detalhes");
  atualizarSelecaoListas(); renderSelectionBar(); atualizarToolbarEditor();
  renderDetalhes();
  if (focar) focarNoItem("poste", numero);
  draw();
  if ($("#epHud")) $("#epHud").textContent = "Poste P" + numero;
}
function selecionarTrecho(idx, focar, ev) {
  if (layoutAtivo()) trocarEspacoLayout("modelo");
  const aditivo = !!(ev && (ev.ctrlKey || ev.metaKey || ev.shiftKey));
  S.editor.dxfSel = null;
  const key = editor.chaveTrecho(idx);
  if (aditivo) {
    if (S.editor.selecionados.has(key)) S.editor.selecionados.delete(key);
    else S.editor.selecionados.add(key);
    S.selecionado = { tipo: "trecho", idx };
  } else {
    S.editor.selecionados = new Set([key]);
    S.selecionado = { tipo: "trecho", idx };
  }
  selecionarAbaSidebar("detalhes");
  atualizarSelecaoListas(); renderSelectionBar(); atualizarToolbarEditor();
  renderDetalhes();
  if (focar) focarNoItem("trecho", idx);
  draw();
  const t = acharTrecho(idx);
  if (t && $("#epHud")) $("#epHud").textContent = "Cabo " + t.id;
}

/* ------------------------------------------------------------- canvas ----- */
function pontosTrecho(t) {
  const a = acharPoste(t.origem), b = acharPoste(t.destino);
  const ini = t.inicio || (a ? [a.x, a.y] : null);
  const fim = t.fim || (b ? [b.x, b.y] : null);
  return ini && fim ? [ini, fim] : null;
}
function w2s(x, y) { return [S.view.ox + x * S.view.scale, S.view.oy - y * S.view.scale]; }
function s2w(sx, sy) { return [(sx - S.view.ox) / S.view.scale, (S.view.oy - sy) / S.view.scale]; }

function resizeCanvas() {
  const wrap = $("#epCanvasWrap");
  const cv = $("#epCanvas");
  if (!wrap || !cv) return;
  const w = wrap.clientWidth, h = wrap.clientHeight;
  if (w < 10 || h < 10) return;
  const dpr = window.devicePixelRatio || 1;
  S.canvas = { w, h, dpr };
  cv.width = Math.round(w * dpr);
  cv.height = Math.round(h * dpr);
  cv.style.width = w + "px";
  cv.style.height = h + "px";
  if (S.projeto && !S.view.fitted) fitView();
  draw();
}

function boundsProjeto() {
  if (!S.projeto) return null;
  let minx = Infinity, maxx = -Infinity, miny = Infinity, maxy = -Infinity;
  const add = (x, y) => {
    if (x < minx) minx = x; if (x > maxx) maxx = x;
    if (y < miny) miny = y; if (y > maxy) maxy = y;
  };
  for (const p of S.projeto.postes) add(p.x, p.y);
  for (const t of S.projeto.trechos) {
    const pts = pontosTrecho(t);
    if (pts) { add(pts[0][0], pts[0][1]); add(pts[1][0], pts[1][1]); }
  }
  if (!Number.isFinite(minx)) return null;
  return { minx, maxx, miny, maxy };
}

function fitView() {
  const layAtual = layoutAtivo();
  if (layAtual) {
    S.view = viewParaLista(layAtual.desenho || [], S.canvas);
    S.editor.viewsPorEspaco = S.editor.viewsPorEspaco || {};
    S.editor.viewsPorEspaco[layAtual.id] = { ...S.view };
    return;
  }
  const b = boundsProjeto();
  const c = S.canvas;
  if (!b || !c.w) { S.view = { scale: 1, ox: (c.w || 10) / 2, oy: (c.h || 10) / 2, fitted: true }; return; }
  const pad = 70;
  const larg = Math.max(1e-6, b.maxx - b.minx);
  const alt = Math.max(1e-6, b.maxy - b.miny);
  let sc = Math.min((c.w - pad * 2) / larg, (c.h - pad * 2) / alt);
  if (!Number.isFinite(sc) || sc <= 0) sc = 1;
  sc = Math.max(sc, 1e-4);
  const cx = (b.minx + b.maxx) / 2, cy = (b.miny + b.maxy) / 2;
  S.view = { scale: sc, ox: c.w / 2 - cx * sc, oy: c.h / 2 + cy * sc, fitted: true };
}

function zoomEm(fator, mx, my) {
  if (!S.canvas.w) return;
  const w = s2w(mx, my);
  const sc = Math.max(1e-5, Math.min(200, S.view.scale * fator));
  S.view.scale = sc;
  S.view.ox = mx - w[0] * sc;
  S.view.oy = my + w[1] * sc;
  agendarDraw();
}

function niceStep(bruto) {
  const pow = Math.pow(10, Math.floor(Math.log10(Math.max(bruto, 1e-9))));
  const f = bruto / pow;
  if (f < 1.5) return pow;
  if (f < 3.5) return 2 * pow;
  if (f < 7.5) return 5 * pow;
  return 10 * pow;
}

function fundoClaro() { return !!S.mapa.fundoClaro; }
function corAdaptativa(aci) { return corAciAdaptativa(aci, fundoClaro()); }
function corPrim(pr, corHl) {
  if (corHl) return corHl;
  if (pr && pr.aci != null && pr.aci !== 256) return corAdaptativa(pr.aci);
  const hex = String((pr && pr.color) || "").toLowerCase();
  if (!hex || hex === "#e6edf5" || hex === "#ffffff") return corAdaptativa(7);
  return hex;
}
const LT_FALLBACK = {
  CERCA: { pattern: [1.20, -0.13, 0, -0.13], complex: true, marker: "X", markerScale: 0.25 },
  DASHED: { pattern: [12.7, -6.35], complex: false },
  DASHED2: { pattern: [6.35, -3.175], complex: false },
  HIDDEN: { pattern: [6.35, -3.175], complex: false },
  DASHDOT: { pattern: [12.7, -6.35, 0, -6.35], complex: false },
  CENTER: { pattern: [31.75, -6.35, 6.35, -6.35], complex: false },
  BORDER2: { pattern: [6.35, -3.175, 6.35, -3.175, 0, -3.175], complex: false },
  ACAD_ISO02W100: { pattern: [12, -3], complex: false },
  ACAD_ISO10W100: { pattern: [12, -3, 0.5, -3], complex: false },
  "E-RURAL": { pattern: [5, -2.5], complex: false },
  "ABNT_02W018": { pattern: [2.16, -0.54], complex: false },
};
function ltDefinicao(lt) {
  const n = String(lt || "").trim().toUpperCase();
  if (!n || n === "CONTINUOUS" || n === "BYLAYER" || n === "BYBLOCK") return null;
  const fromProj = S.projeto && S.projeto.ltDefs && S.projeto.ltDefs[n];
  return fromProj || LT_FALLBACK[n] || null;
}
function padraoLinetypePx(pr) {
  const def = ltDefinicao(pr && pr.lt);
  if (!def || !def.pattern || !def.pattern.length) return null;
  const fator = (Number(pr.ltS) || 1) * S.view.scale;
  let toks = [];
  for (const v of def.pattern) {
    if (Math.abs(v) < 1e-9) { if (def.complex) toks.push({ k: "mark", len: 0 }); continue; }
    const len = Math.abs(v) * fator;
    if (len <= 0) continue;
    toks.push({ k: v > 0 ? "on" : "off", len });
  }
  if (!toks.length) return null;
  let total = toks.reduce((acc, t) => acc + t.len, 0);
  if (total < 2.2) {
    // muito afastado: mantem a leitura do tracejado sem os marcadores
    return { toks: [{ k: "on", len: 4 }, { k: "off", len: 3 }], marker: null, markerPx: 0 };
  }
  return {
    toks,
    marker: def.complex ? (def.marker || "X") : null,
    markerPx: (def.markerScale || 0.25) * (Number(pr.ltS) || 1) * S.view.scale,
  };
}
function desenharPolilinhaComPadrao(ctx, pts, closed, pat, cor, lw) {
  if (!pts || pts.length < 2) return;
  const poly = closed && pts.length > 2 ? pts.concat([pts[0]]) : pts;
  const cum = [0];
  for (let i = 1; i < poly.length; i++) cum.push(cum[i - 1] + Math.hypot(poly[i][0] - poly[i - 1][0], poly[i][1] - poly[i - 1][1]));
  const total = cum[cum.length - 1];
  if (!(total > 0.5)) return;
  ctx.save();
  ctx.strokeStyle = cor;
  ctx.lineWidth = lw;
  ctx.lineCap = "butt";
  ctx.lineJoin = "round";
  const sub = (d0, d1) => {
    if (d1 <= d0) return;
    let i = 0;
    while (i < poly.length - 2 && cum[i + 1] <= d0) i++;
    while (i < poly.length - 1 && cum[i] < d1) {
      const s0 = cum[i], s1 = cum[i + 1];
      const from = Math.max(d0, s0), to = Math.min(d1, s1);
      if (to > from && s1 > s0) {
        const t0 = (from - s0) / (s1 - s0), t1 = (to - s0) / (s1 - s0);
        const a = [poly[i][0] + (poly[i + 1][0] - poly[i][0]) * t0, poly[i][1] + (poly[i + 1][1] - poly[i][1]) * t0];
        const b = [poly[i][0] + (poly[i + 1][0] - poly[i][0]) * t1, poly[i][1] + (poly[i + 1][1] - poly[i][1]) * t1];
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      }
      i++;
    }
  };
  const pointAt = (d) => {
    let i = 0;
    while (i < poly.length - 2 && cum[i + 1] <= d) i++;
    const s0 = cum[i], s1 = cum[i + 1] || s0;
    const t = s1 > s0 ? (d - s0) / (s1 - s0) : 0;
    return [poly[i][0] + (poly[i + 1][0] - poly[i][0]) * t, poly[i][1] + (poly[i + 1][1] - poly[i][1]) * t];
  };
  const marca = (p) => {
    if (!pat.marker || pat.markerPx < 0.45) return;
    const r = Math.max(1.6, pat.markerPx / 2);
    ctx.beginPath();
    ctx.moveTo(p[0] - r, p[1] - r); ctx.lineTo(p[0] + r, p[1] + r);
    ctx.moveTo(p[0] + r, p[1] - r); ctx.lineTo(p[0] - r, p[1] + r);
    ctx.stroke();
  };
  let d = 0, ti = 0, guard = 0;
  const n = pat.toks.length;
  while (d < total - 0.01 && guard++ < 60000) {
    const tok = pat.toks[ti];
    if (tok.k === "mark") { marca(pointAt(Math.min(d, total))); ti = (ti + 1) % n; continue; }
    if (tok.len <= 0) { ti = (ti + 1) % n; continue; }
    if (tok.k === "on") sub(d, Math.min(total, d + tok.len));
    d += tok.len;
    ti = (ti + 1) % n;
  }
  ctx.restore();
}
function tracejarPrim(ctx, spPts, closed, pr, cor, lw) {
  const pat = padraoLinetypePx(pr);
  if (!pat) {
    ctx.beginPath();
    ctx.moveTo(spPts[0][0], spPts[0][1]);
    for (let i = 1; i < spPts.length; i++) ctx.lineTo(spPts[i][0], spPts[i][1]);
    if (closed) ctx.closePath();
    ctx.strokeStyle = cor;
    ctx.lineWidth = lw;
    ctx.stroke();
    return;
  }
  desenharPolilinhaComPadrao(ctx, spPts, closed, pat, cor, lw);
}
function pontoEmPoligonos(px, py, loops) {
  let dentro = false;
  for (const loop of loops || []) {
    for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
      const xi = loop[i][0], yi = loop[i][1], xj = loop[j][0], yj = loop[j][1];
      if (((yi > py) !== (yj > py)) && (px < ((xj - xi) * (py - yi)) / ((yj - yi) || 1e-12) + xi)) dentro = !dentro;
    }
  }
  return dentro;
}
function desenharHatchPrim(ctx, pr, cor, lw) {
  const loops = pr.loops || [];
  if (!loops.length) return;
  ctx.save();
  ctx.beginPath();
  for (const loop of loops) {
    if (!loop.length) continue;
    const p0 = w2s(loop[0][0], loop[0][1]);
    ctx.moveTo(p0[0], p0[1]);
    for (let i = 1; i < loop.length; i++) {
      const p = w2s(loop[i][0], loop[i][1]);
      ctx.lineTo(p[0], p[1]);
    }
    ctx.closePath();
  }
  if (pr.solid) {
    ctx.fillStyle = cor;
    ctx.globalAlpha = 0.92;
    ctx.fill("evenodd");
    ctx.restore();
    return;
  }
  if (!pr.lines || !pr.lines.length) { ctx.restore(); return; }
  ctx.clip("evenodd");
  let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
  for (const loop of loops) for (const q of loop) {
    if (q[0] < minx) minx = q[0]; if (q[0] > maxx) maxx = q[0];
    if (q[1] < miny) miny = q[1]; if (q[1] > maxy) maxy = q[1];
  }
  const diag = Math.hypot(maxx - minx, maxy - miny) + 2;
  ctx.strokeStyle = cor;
  ctx.lineWidth = Math.max(0.55, Math.min(1.1, (lw || 1.1) * 0.8));
  ctx.globalAlpha = 0.88;
  ctx.lineCap = "butt";
  const corners = [[minx, miny], [maxx, miny], [maxx, maxy], [minx, maxy]];
  for (const pl of pr.lines) {
    const ang = ((Number(pl.angle) || 0) * Math.PI) / 180;
    const dx = Math.cos(ang), dy = Math.sin(ang);
    const nx = -dy, ny = dx;
    const ox = Number(pl.offset && pl.offset[0]) || 0;
    const oy = Number(pl.offset && pl.offset[1]) || 0;
    const on = nx * ox + ny * oy;
    const bx = Number(pl.base && pl.base[0]) || 0;
    const by = Number(pl.base && pl.base[1]) || 0;
    const baseN = nx * bx + ny * by;
    let ks = [0];
    if (Math.abs(on) > 1e-9) {
      let minN = Infinity, maxN = -Infinity;
      for (const c of corners) { const v = nx * c[0] + ny * c[1]; if (v < minN) minN = v; if (v > maxN) maxN = v; }
      let k0 = (minN - baseN) / on, k1 = (maxN - baseN) / on;
      if (k0 > k1) { const tmp = k0; k0 = k1; k1 = tmp; }
      const start = Math.floor(k0) - 1, end = Math.ceil(k1) + 1;
      if (end - start > 1500) continue;
      ks = [];
      for (let k = start; k <= end; k++) ks.push(k);
    }
    ctx.beginPath();
    for (const k of ks) {
      const px = bx + k * ox, py = by + k * oy;
      const a = w2s(px - dx * diag, py - dy * diag);
      const b = w2s(px + dx * diag, py + dy * diag);
      ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function geometriaBlocoPoste(p) {
  if (!S.projeto) return null;
  const nome = p.blocoCadsuite || "";
  return (S.projeto.blocosCadsuite || {})[nome] || null;
}
function fatorKBloco(bloco, sx, sy, minSize) {
  const bb = bloco && bloco.bbox;
  if (!bb) return 1;
  const bw = Math.max(0.01, Math.abs(bb[2] - bb[0]));
  const bh = Math.max(0.01, Math.abs(bb[3] - bb[1]));
  const disp = Math.max(bw * S.view.scale * Math.abs(sx || 1), bh * S.view.scale * Math.abs(sy || 1));
  if (disp <= 0) return 1;
  return disp < minSize ? Math.min(35, minSize / disp) : 1;
}

function desenharBloco(ctx, bloco, px, py, rotDeg, sx, sy, opts = {}) {
  if (!bloco || !bloco.prims || !bloco.prims.length) return;
  const s = S.view.scale;
  const k = opts.k || 1;
  const [cx, cy] = w2s(px, py);
  const rot = ((rotDeg || 0) * Math.PI) / 180;
  const corHl = opts.highlight || null;
  const escala = Math.max(1e-9, s * k * Math.max(Math.abs(sx || 1), Math.abs(sy || 1)));
  const largura = 1.35 / escala;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, -s);
  ctx.rotate(rot);
  ctx.scale((sx || 1) * k, (sy || 1) * k);
  ctx.lineJoin = "round"; ctx.lineCap = "round";
  if (opts.shadow) { ctx.shadowColor = opts.shadowColor || "#ffe066"; ctx.shadowBlur = opts.shadowBlur || 12; }
  const textos = [];
  for (const pr of bloco.prims) {
    const cor = corPrim(pr, corHl);
    if (pr.t === "circle") {
      ctx.beginPath();
      ctx.arc(pr.c[0], pr.c[1], Math.max(0.001, pr.r || 0.1), 0, Math.PI * 2);
      if (pr.fill) { ctx.globalAlpha = 0.85; ctx.fillStyle = cor; ctx.fill(); ctx.globalAlpha = 1; }
      ctx.strokeStyle = cor; ctx.lineWidth = largura; ctx.stroke();
    } else if (pr.t === "poly") {
      const pts = pr.pts || [];
      if (pts.length < 2) continue;
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      if (pr.closed) ctx.closePath();
      if (pr.fill) { ctx.globalAlpha = 0.85; ctx.fillStyle = cor; ctx.fill(); ctx.globalAlpha = 1; }
      ctx.strokeStyle = cor; ctx.lineWidth = largura; ctx.stroke();
    } else if (pr.t === "text") {
      textos.push(pr);
    }
  }
  ctx.restore();
  for (const tx of textos) {
    const lx = tx.p[0] * (sx || 1) * k, ly = tx.p[1] * (sy || 1) * k;
    const wx = lx * Math.cos(rot) - ly * Math.sin(rot);
    const wy = lx * Math.sin(rot) + ly * Math.cos(rot);
    const pxS = cx + wx * s, pyS = cy - wy * s;
    const altPx = Math.max(5, (tx.h || 0.5) * s * k * Math.abs(sy || 1));
    if (altPx < 5 || altPx > 400) continue;
    ctx.save();
    ctx.translate(pxS, pyS);
    ctx.rotate(-(rot + ((tx.rot || 0) * Math.PI) / 180));
    ctx.font = "600 " + altPx.toFixed(1) + "px " + FONT_UI;
    ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    ctx.fillStyle = corPrim(tx, corHl);
    ctx.fillText(tx.txt || "", 0, 0);
    ctx.restore();
  }
}

function desenharPoste(ctx, p) {
  const [sx, sy] = w2s(p.x, p.y);
  const sel = estaSelecionadoPoste(p.numero);
  const hov = S.hover && S.hover.tipo === "poste" && S.hover.numero === p.numero;
  if (S.view.scale < 0.05 && !sel && !hov) {
    const r = S.view.scale < 0.02 ? 1.2 : 2.2;
    ctx.save();
    ctx.fillStyle = p.operacao === "Remover" ? "#ff8a8a" : corAdaptativa(7);
    ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    S.picks.postes.push({ numero: p.numero, x: sx, y: sy, r: Math.max(5, r + 3) });
    return;
  }
  const escX = Number(p.escalaX) || 1, escY = Number(p.escalaY) || 1;
  // Sempre o bloco oficial CadSuite (POSTE_*), com a cor original (7 adaptativa + X vermelho).
  const bloco = geometriaBlocoPoste(p);
  const bb = (bloco && bloco.bbox) || [-2, -1.75, 2, 1.75];
  const temBloco = !!(bloco && bloco.prims && bloco.prims.length);
  let k = 1;
  if (temBloco) {
    k = fatorKBloco(bloco, escX, escY, 11);
    desenharBloco(ctx, bloco, p.x, p.y, p.rotacao || 0, escX, escY, {
      k, highlight: sel ? "#ffe066" : (hov ? "#cfe9ff" : null),
      shadow: sel || hov, shadowColor: sel ? "#ffe066" : "#8fd3ff", shadowBlur: sel ? 14 : 8,
    });
  }
  if (temBloco) {
    const dotR = Math.max(1.1, 0.3346 * S.view.scale * k * Math.max(Math.abs(escX), Math.abs(escY)));
    ctx.save();
    ctx.fillStyle = sel ? "#ffe066" : corAdaptativa(7);
    ctx.beginPath();
    ctx.arc(sx, sy, Math.min(6, dotR), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  if (p.operacao === "Substituir" && p.blocoRemovidoCadsuite) {
    const br = (S.projeto.blocosCadsuite || {})[p.blocoRemovidoCadsuite];
    if (br && br.prims && br.prims.length) {
      const ang = ((p.rotacao || 0) + 90) * Math.PI / 180;
      const remPos = Array.isArray(p.blocoRemovidoPos) && p.blocoRemovidoPos.length === 2
        ? p.blocoRemovidoPos
        : [p.x + 1.2 * Math.cos(ang), p.y + 1.2 * Math.sin(ang)];
      const selRem = (S.editor.arrastandoRemovido && S.editor.arrastandoRemovido.numero === p.numero)
        || (S.hover && S.hover.tipo === "posteRemovido" && S.hover.numero === p.numero);
      const kRem = fatorKBloco(br, escX, escY, 11);
      desenharBloco(ctx, br, remPos[0], remPos[1], p.rotacao || 0, escX, escY, {
        k: kRem, highlight: selRem ? "#ffe066" : null, shadow: selRem, shadowColor: "#ffe066", shadowBlur: 12,
      });
      const [sxRem, syRem] = w2s(remPos[0], remPos[1]);
      const rb = (br.bbox || [-2, -1.75, 2, 1.75]);
      const rRem = Math.max(5, Math.max(Math.abs(rb[0]), Math.abs(rb[1]), Math.abs(rb[2]), Math.abs(rb[3]))
        * S.view.scale * kRem * Math.max(Math.abs(escX), Math.abs(escY)));
      if (S.picks && S.picks.removidos) S.picks.removidos.push({
        numero: p.numero, x: sxRem, y: syRem, r: Math.min(22, Math.max(10, rRem + 3)),
      });
    }
  }
  if (!temBloco) {
    const r = sel ? 7 : 5;
    ctx.save();
    if (sel || hov) { ctx.shadowColor = sel ? "#ffe066" : "#8fd3ff"; ctx.shadowBlur = 12; }
    ctx.strokeStyle = sel ? "#ffe066" : corAdaptativa(7);
    ctx.lineWidth = 1.6;
    ctx.setLineDash([2.5, 2]);
    ctx.beginPath(); ctx.arc(sx, sy, r + 2.5, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
  if (p.semDados) {
    ctx.save();
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = "rgba(255, 179, 71, 0.9)";
    ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.arc(sx, sy, 10.5, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
  const raioPx = Math.max(5, Math.max(Math.abs(bb[0]), Math.abs(bb[1]), Math.abs(bb[2]), Math.abs(bb[3]))
    * S.view.scale * k * Math.max(Math.abs(escX), Math.abs(escY)));
  S.picks.postes.push({ numero: p.numero, x: sx, y: sy, r: Math.min(22, Math.max(10, raioPx + 3)) });
  if (!p.anotacaoOriginal) desenharAnotacaoPostePadrao(ctx, p, bloco, sel, hov);
}

function desenharBaseFundo(ctx) {
  if (!S.mapa.baseOn || !S.base) return;
  const c = S.canvas;
  const alpha = Math.max(0, Math.min(1, (S.mapa.baseOpacidade ?? 55) / 100));
  const drawRede = (linhas, cor) => {
    if (!linhas || !linhas.length) return;
    ctx.strokeStyle = cor;
    ctx.lineWidth = 1.4;
    for (const pts of linhas) {
      if (!pts || pts.length < 2) continue;
      ctx.beginPath();
      let started = false;
      for (const [x, y] of pts) {
        const sp = w2s(x, y);
        if (!started) { ctx.moveTo(sp[0], sp[1]); started = true; }
        else ctx.lineTo(sp[0], sp[1]);
      }
      ctx.stroke();
    }
  };
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.lineCap = "round";
  drawRede(S.base.mt, "#fb7185");
  drawRede(S.base.bt, "#2dd4bf");
  for (const b of S.base.postes || []) {
    const [sx, sy] = w2s(b.x, b.y);
    if (sx < -12 || sx > c.w + 12 || sy < -12 || sy > c.h + 12) continue;
    ctx.fillStyle = "#fbbf24";
    ctx.beginPath();
    ctx.arc(sx, sy, 2.2, 0, Math.PI * 2);
    ctx.fill();
    if ((b.barramento || b.id) && S.view.scale >= 1.4) {
      ctx.font = "600 9px " + FONT_UI;
      ctx.textAlign = "left";
      ctx.textBaseline = "bottom";
      ctx.fillStyle = "#ffe9a8";
      ctx.fillText(b.barramento || b.id, sx + 4, sy - 4);
    }
  }
  ctx.restore();
}

function caminhoArredondado(ctx, x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function desenharTextoMundo(ctx, txt, x, y, h, cor, opts = {}) {
  const capPx = Math.abs(h) * S.view.scale;
  if (!opts.force && (capPx < 3.0 || capPx > 380)) return;
  const linhas = opts.linhas || String(txt == null ? "" : txt).split(/\r?\n/);
  if (!linhas.length || (linhas.length === 1 && !linhas[0])) return;
  const [sx, sy] = w2s(x, y);
  const fontPx = Math.max(1, capPx * FONT_EM);
  const lh = capPx * 1.35;
  const n = linhas.length;
  ctx.save();
  ctx.translate(sx, sy);
  const rot = ((opts.rot || 0) * Math.PI) / 180;
  if (rot) ctx.rotate(-rot);
  ctx.font = (opts.bold ? "700 " : "600 ") + fontPx.toFixed(1) + "px " + (opts.family || FONT_UI);
  ctx.textAlign = opts.halign === "center" ? "center" : opts.halign === "right" ? "right" : "left";
  const va = String(opts.valign || "alphabetic").toLowerCase();
  ctx.textBaseline = va === "baseline" || va === "alphabetic" ? "alphabetic" : va;
  ctx.fillStyle = cor;
  let y0 = 0;
  if (va === "top") y0 = 0;
  else if (va === "middle") y0 = -((n - 1) * lh) / 2;
  else if (va === "bottom") y0 = -(n - 1) * lh;
  for (let i = 0; i < n; i++) {
    if (linhas[i] === "") continue;
    ctx.fillText(linhas[i], 0, y0 + i * lh);
  }
  ctx.restore();
}

/* Visualizador fiel: desenha todas as entidades do DXF (arvores, cercas,
   ruas, trafos, textos do mapa, etc.) com a cor/linetype originais. */
function atualizarVinculos() {
  const postesPorGuid = new Map(), postesPorNumero = new Map(), trechosPorGuid = new Map();
  if (S.projeto) {
    for (const p of S.projeto.postes) {
      postesPorNumero.set(p.numero, p);
      if (p.guid) postesPorGuid.set(p.guid, p);
    }
    for (let i = 0; i < S.projeto.trechos.length; i++) {
      const t = S.projeto.trechos[i];
      if (t.guid) trechosPorGuid.set(t.guid, { idx: i, t });
    }
  }
  S._vinculos = { postesPorGuid, postesPorNumero, trechosPorGuid };
}
function donoDoVinculo(v) {
  const m = S._vinculos;
  if (!v || !m) return null;
  if (v.tipo === "poste") {
    const p = (v.numero != null ? m.postesPorNumero.get(v.numero) : null) || (v.guid ? m.postesPorGuid.get(v.guid) : null);
    return p ? { tipo: "poste", obj: p } : null;
  }
  if (v.tipo === "cabo") {
    let r = v.guid ? m.trechosPorGuid.get(v.guid) : null;
    if (!r && v.origem && v.destino && S.projeto) {
      for (let i = 0; i < S.projeto.trechos.length; i++) {
        const t = S.projeto.trechos[i];
        if (t.origem === v.origem && t.destino === v.destino && (!v.rede || t.rede === v.rede)) { r = { idx: i, t }; break; }
      }
    }
    return r ? { tipo: "trecho", idx: r.idx, obj: r.t } : null;
  }
  return null;
}
function alvoDoDono(d) {
  return d.tipo === "poste" ? { tipo: "poste", numero: d.obj.numero } : { tipo: "trecho", idx: d.idx };
}
function bboxTextoScreen(pr, offX, offY, escala, centro) {
  const ox = Number(offX) || 0, oy = Number(offY) || 0;
  const scl = Number(escala) > 0 ? Number(escala) : 1;
  const linhas = String(pr.txt || "").split(/\r?\n/);
  const maxLen = Math.max(1, ...linhas.map((l) => l.length));
  const w = Math.max(0.5, maxLen * (pr.h || 0.5) * 0.65 * scl);
  const hTxt = Math.max(0.3, (pr.h || 0.5) * scl);
  const hTotal = (linhas.length - 1) * hTxt * 1.35 + hTxt;
  const ha = String(pr.halign || "left").toLowerCase();
  const va = String(pr.valign || "baseline").toLowerCase();
  let x0 = 0, x1w = w;
  if (ha === "center" || ha === "middle") { x0 = -w / 2; x1w = w / 2; }
  else if (ha === "right") { x0 = -w; x1w = 0; }
  let y0 = 0, y1w = hTotal;
  if (va === "middle") { y0 = -hTotal / 2; y1w = hTotal / 2; }
  else if (va === "top") { y0 = -hTotal; y1w = 0; }
  else if (va === "bottom") { y0 = 0; y1w = hTotal; }
  else if (va === "baseline" || va === "alphabetic") { y0 = -hTxt * 0.2; y1w = hTotal - hTxt * 0.2; }
  const rot = ((pr.rot || 0) * Math.PI) / 180;
  const cos = Math.cos(rot), sin = Math.sin(rot);
  let sx1 = Infinity, sy1 = Infinity, sx2 = -Infinity, sy2 = -Infinity;
  for (const [lx, ly] of [[x0, y0], [x0, y1w], [x1w, y1w], [x1w, y0]]) {
    let wx = pr.p[0] + lx * cos - ly * sin, wy = pr.p[1] + lx * sin + ly * cos;
    if (scl !== 1 && centro) {
      wx = centro[0] + (wx - centro[0]) * scl;
      wy = centro[1] + (wy - centro[1]) * scl;
    }
    wx += ox; wy += oy;
    const sp = w2s(wx, wy);
    if (sp[0] < sx1) sx1 = sp[0]; if (sp[0] > sx2) sx2 = sp[0];
    if (sp[1] < sy1) sy1 = sp[1]; if (sp[1] > sy2) sy2 = sp[1];
  }
  return { x1: sx1 - 5, y1: sy1 - 5, x2: sx2 + 5, y2: sy2 + 5 };
}
function ancoraDoDono(dono) {
  if (!dono || !dono.obj) return null;
  if (dono.tipo === "poste") return [Number(dono.obj.x) || 0, Number(dono.obj.y) || 0];
  if (dono.tipo === "trecho") {
    const t = dono.obj;
    const pts = pontosTrecho(t);
    if (pts) return [(pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2];
    if (Array.isArray(t.inicio) && Array.isArray(t.fim)) {
      return [(t.inicio[0] + t.fim[0]) / 2, (t.inicio[1] + t.fim[1]) / 2];
    }
  }
  return null;
}
function pontoAncoradoGuia(px, py, dono) {
  const a = ancoraDoDono(dono);
  if (!a) return null;
  return Math.hypot(px - a[0], py - a[1]) <= 0.75 ? a : null;
}
function rotacionarPonto(x, y, pivot, graus) {
  const r = (graus * Math.PI) / 180;
  const c = Math.cos(r), sn = Math.sin(r);
  const dx = x - pivot[0], dy = y - pivot[1];
  return [Math.round((pivot[0] + dx * c - dy * sn) * 10000) / 10000,
          Math.round((pivot[1] + dx * sn + dy * c) * 10000) / 10000];
}
function rotacionarEntidade(ent, pivot, graus) {
  for (const pr of ent.prims || []) {
    if (pr.t === "poly") pr.pts = (pr.pts || []).map(([x, y]) => rotacionarPonto(x, y, pivot, graus));
    else if (pr.t === "circle") pr.c = rotacionarPonto(pr.c[0], pr.c[1], pivot, graus);
    else if (pr.t === "point") pr.p = rotacionarPonto(pr.p[0], pr.p[1], pivot, graus);
    else if (pr.t === "hatch") {
      pr.loops = (pr.loops || []).map((loop) => loop.map((q) => rotacionarPonto(q[0], q[1], pivot, graus)));
      const ar = (graus * Math.PI) / 180, ca = Math.cos(ar), sa = Math.sin(ar);
      for (const pl of pr.lines || []) {
        pl.base = rotacionarPonto(pl.base[0], pl.base[1], pivot, graus);
        pl.angle = (Number(pl.angle) || 0) + graus;
        const ox = Number(pl.offset[0]) || 0, oy = Number(pl.offset[1]) || 0;
        pl.offset = [ox * ca - oy * sa, ox * sa + oy * ca];
      }
    }
    else if (pr.t === "text") {
      pr.p = rotacionarPonto(pr.p[0], pr.p[1], pivot, graus);
      let r = ((Number(pr.rot) || 0) + graus) % 360;
      if (r < 0) r += 360;
      pr.rot = Math.round(r * 100) / 100;
    }
  }
  if (Array.isArray(ent.insercao)) ent.insercao = rotacionarPonto(ent.insercao[0], ent.insercao[1], pivot, graus);
  return ent;
}
const BBOX_ENT = new WeakMap();
function centroAnotacaoDono(dono) {
  if (!dono || !dono.obj) return null;
  const o = dono.obj;
  if (Array.isArray(o.anotacaoBBox) && o.anotacaoBBox.length === 4) {
    return [(o.anotacaoBBox[0] + o.anotacaoBBox[2]) / 2, (o.anotacaoBBox[1] + o.anotacaoBBox[3]) / 2];
  }
  if (Array.isArray(o.anotacaoPos) && o.anotacaoPos.length === 2) return [Number(o.anotacaoPos[0]) || 0, Number(o.anotacaoPos[1]) || 0];
  if (dono.tipo === "poste") return [Number(o.x) || 0, Number(o.y) || 0];
  const pts = pontosTrecho(o);
  return pts ? [(pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2] : null;
}
function bboxEntidadeMundo(ent) {
  if (!ent) return null;
  let b = BBOX_ENT.get(ent);
  if (b) return b;
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  const add = (x, y) => { if (x < x1) x1 = x; if (x > x2) x2 = x; if (y < y1) y1 = y; if (y > y2) y2 = y; };
  for (const pr of ent.prims || []) {
    if (pr.t === "poly") for (const q of pr.pts || []) add(q[0], q[1]);
    else if (pr.t === "circle") { add(pr.c[0] - pr.r, pr.c[1] - pr.r); add(pr.c[0] + pr.r, pr.c[1] + pr.r); }
    else if (pr.t === "point") add(pr.p[0], pr.p[1]);
    else if (pr.t === "hatch") for (const loop of pr.loops || []) for (const q of loop) add(q[0], q[1]);
    else if (pr.t === "text") {
      const w = Math.max(0.5, String(pr.txt || "").length * (pr.h || 0.5) * 0.62);
      add(pr.p[0], pr.p[1]); add(pr.p[0] + w, pr.p[1] + (pr.h || 0.5));
    }
  }
  if (!Number.isFinite(x1)) return null;
  b = { x1, y1, x2, y2 };
  BBOX_ENT.set(ent, b);
  return b;
}
function centroEntidadeMundo(ent) {
  const b = bboxEntidadeMundo(ent);
  return b ? [(b.x1 + b.x2) / 2, (b.y1 + b.y2) / 2] : null;
}
function pontoPivoEntidade(ent) {
  if (!ent) return [0, 0];
  if (ent.tipo === "INSERT" && Array.isArray(ent.insercao)) return [Number(ent.insercao[0]) || 0, Number(ent.insercao[1]) || 0];
  const prims = ent.prims || [];
  const txt = prims.find((pr) => pr.t === "text");
  if (txt) return [txt.p[0], txt.p[1]];
  if (prims.length === 1 && prims[0].t === "circle") return [prims[0].c[0], prims[0].c[1]];
  return centroEntidadeMundo(ent) || [0, 0];
}

function corDePrim(pr, cl) {
  if (!pr) return corAciAdaptativa(7, cl);
  const c = normalizarCor({ aci: pr.aci != null ? pr.aci : 7, rgb: pr.rgb, trueColor: pr.trueColor });
  if (c.rgb) return c.rgb;
  return corAciAdaptativa(pr.aci != null ? pr.aci : 7, cl);
}
function corDeTexto(t, cl) {
  if (!t) return corAciAdaptativa(7, cl);
  const c = normalizarCor({ aci: t.cor, rgb: t.rgb, trueColor: t.trueColor });
  if (c.rgb) return c.rgb;
  return corAciAdaptativa(Number(t.cor) || 7, cl);
}
function desenharEntidadesDxf(ctx, entidades, editavel, modo = "all") {
  const cl = fundoClaro();
  const lodLonge = S.view.scale < 0.05;
  ctx.save();
  ctx.lineJoin = "round"; ctx.lineCap = "round";
  const lista = entidades || [];
  for (let ei = 0; ei < lista.length; ei++) {
    const ent = lista[ei];
    if (!editor.entidadeVisivel(ent)) continue;
    const vinc = ent.vinculoProjeto || null;
    if (modo === "fundo" && vinc) continue;
    if (modo === "overlay" && !vinc) continue;
    const dono = vinc ? donoDoVinculo(vinc) : null;
    if (vinc && !dono) continue;
    if (vinc && dono && dono.obj.anotacaoOriginal === false) continue;
    let wbEnt = null;
    if (!vinc) {
      const wb = bboxEntidadeMundo(ent);
      wbEnt = wb;
      if (wb) {
        const pa = w2s(wb.x1, wb.y1), pb = w2s(wb.x2, wb.y2);
        const minx = Math.min(pa[0], pb[0]), maxx = Math.max(pa[0], pb[0]);
        const miny = Math.min(pa[1], pb[1]), maxy = Math.max(pa[1], pb[1]);
        if (maxx < 0 || minx > S.canvas.w || maxy < 0 || miny > S.canvas.h) continue;
      }
    }
    const selEnt = !!(editavel && S.editor.dxfSel && S.editor.dxfSel.escopo === "desenho" && S.editor.dxfSel.entIdx === ei);
    if (lodLonge && !vinc && !selEnt && wbEnt) {
      const dxPx = (wbEnt.x2 - wbEnt.x1) * S.view.scale;
      const dyPx = (wbEnt.y2 - wbEnt.y1) * S.view.scale;
      if (dxPx < 1.2 && dyPx < 1.2) continue;
    }
    const donoSel = !!(vinc && dono && (
      (dono.tipo === "poste" && estaSelecionadoPoste(dono.obj.numero)) ||
      (dono.tipo === "trecho" && estaSelecionadoTrecho(dono.idx))
    ));
    const usaAnot = !!(vinc && dono && dono.obj.anotacaoOriginal !== false);
    const offX = usaAnot && Array.isArray(dono.obj.anotacaoOffset) ? (Number(dono.obj.anotacaoOffset[0]) || 0) : 0;
    const offY = usaAnot && Array.isArray(dono.obj.anotacaoOffset) ? (Number(dono.obj.anotacaoOffset[1]) || 0) : 0;
    const escalaAnot = usaAnot ? Math.max(0.25, Math.min(4, Number(dono.obj.escalaAnotacao) || 1)) : 1;
    const centroAnot = usaAnot && escalaAnot !== 1 ? centroAnotacaoDono(dono) : null;
    const temTransformAnot = !!(usaAnot && (offX !== 0 || offY !== 0 || escalaAnot !== 1));
    const papelAnot = String(ent.papel || "").toUpperCase();
    const elemAnot = String(ent.elemento || "").toUpperCase();
    const ehGuiaAnot = !!(temTransformAnot && (papelAnot === "GUIA" || papelAnot === "LINHA" || papelAnot === "GUIA_ANOT" || elemAnot === "GUIA_ANOT"));
    const ehBlocoEnt = ent.tipo === "INSERT";
    const ehHatchEnt = (ent.prims || []).some((pr0) => pr0.t === "hatch");
    const destacarPrims = selEnt && !ehBlocoEnt && !ehHatchEnt;
    let totalPtsEnt = 0;
    if (selEnt) for (const pr0 of ent.prims || []) if (pr0.t === "poly") totalPtsEnt += (pr0.pts || []).length;
    let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
    const expand = (x, y) => {
      if (x < minx) minx = x; if (x > maxx) maxx = x;
      if (y < miny) miny = y; if (y > maxy) maxy = y;
    };
    const transformarPontoAnot = (x, y, ehGuia) => {
      if (ehGuia && ehGuiaAnot) {
        const anc = pontoAncoradoGuia(x, y, dono);
        if (anc) return anc;
      }
      let px = x, py = y;
      if (centroAnot && escalaAnot !== 1) {
        px = centroAnot[0] + (px - centroAnot[0]) * escalaAnot;
        py = centroAnot[1] + (py - centroAnot[1]) * escalaAnot;
      }
      return [px + offX, py + offY];
    };
    for (let pi = 0; pi < (ent.prims || []).length; pi++) {
      const pr = ent.prims[pi];
      if (lodLonge && !vinc && !selEnt && !donoSel) {
        if (pr.t === "text" || pr.t === "hatch") continue;
        if (pr.t === "point") continue;
        if (pr.t === "circle" && (pr.r || 0) * S.view.scale < 0.4) continue;
      }
      const cor = destacarPrims ? "#ffe066" : corDePrim(pr, cl);
      const lw = destacarPrims ? 2.4 : (donoSel ? 1.9 : 1.15);
      if (pr.t === "poly") {
        const pts = pr.pts || [];
        if (pts.length < 2) continue;
        const spPts = [];
        for (let k = 0; k < pts.length; k++) {
          const trp = transformarPontoAnot(pts[k][0], pts[k][1], true);
          const sp = w2s(trp[0], trp[1]);
          expand(sp[0], sp[1]);
          spPts.push(sp);
        }
        if (vinc) {
          for (let k = 1; k < spPts.length; k++) S.picks.anotDxf.push({ dono: alvoDoDono(dono), tipo: "seg", x1: spPts[k - 1][0], y1: spPts[k - 1][1], x2: spPts[k][0], y2: spPts[k][1] });
          if (pr.closed && spPts.length > 2) S.picks.anotDxf.push({ dono: alvoDoDono(dono), tipo: "seg", x1: spPts[spPts.length - 1][0], y1: spPts[spPts.length - 1][1], x2: spPts[0][0], y2: spPts[0][1] });
        }
        if (pr.fill) {
          ctx.beginPath();
          ctx.moveTo(spPts[0][0], spPts[0][1]);
          for (let k = 1; k < spPts.length; k++) ctx.lineTo(spPts[k][0], spPts[k][1]);
          if (pr.closed) ctx.closePath();
          ctx.fillStyle = cor;
          ctx.globalAlpha = 0.9;
          ctx.fill();
          ctx.globalAlpha = 1;
        } else {
          if (destacarPrims || donoSel) {
            ctx.save();
            ctx.shadowColor = "#ffe066";
            ctx.shadowBlur = destacarPrims ? 12 : 8;
            tracejarPrim(ctx, spPts, pr.closed, pr, cor, lw);
            ctx.restore();
          } else {
            tracejarPrim(ctx, spPts, pr.closed, pr, cor, lw);
          }
        }
      } else if (pr.t === "hatch") {
        let prH = pr;
        if (temTransformAnot) {
          prH = Object.assign({}, pr, {
            loops: (pr.loops || []).map((loop) => loop.map((q) => transformarPontoAnot(q[0], q[1], false))),
            lines: (pr.lines || []).map((pl) => {
              const nb = transformarPontoAnot(pl.base[0], pl.base[1], false);
              const off = pl.offset || [0, 0];
              return Object.assign({}, pl, { base: nb, offset: [off[0] * escalaAnot, off[1] * escalaAnot] });
            }),
          });
        }
        const loops = prH.loops || [];
        for (const loop of loops) for (const q of loop) {
          const sp = w2s(q[0], q[1]);
          expand(sp[0], sp[1]);
        }
        desenharHatchPrim(ctx, prH, cor, lw);
      } else if (pr.t === "circle") {
        const trc = transformarPontoAnot(pr.c[0], pr.c[1], false);
        const [cx, cy] = w2s(trc[0], trc[1]);
        const rad = pr.r * (vinc && dono ? escalaAnot : 1);
        const rp = Math.max(0.3, rad * S.view.scale);
        ctx.beginPath();
        ctx.arc(cx, cy, rp, 0, Math.PI * 2);
        expand(cx - rp, cy - rp); expand(cx + rp, cy + rp);
        if (vinc) S.picks.anotDxf.push({ dono: alvoDoDono(dono), tipo: "circle", cx, cy, r: Math.max(5, rp), fill: !!pr.fill });
        if (pr.fill) { ctx.fillStyle = cor; ctx.fill(); }
        ctx.strokeStyle = cor;
        ctx.lineWidth = lw;
        const patC = padraoLinetypePx(pr);
        ctx.setLineDash(patC ? patC.toks.filter((t) => t.k !== "mark").map((t) => t.len) : []);
        if (destacarPrims || donoSel) { ctx.save(); ctx.shadowColor = "#ffe066"; ctx.shadowBlur = destacarPrims ? 12 : 8; }
        ctx.stroke();
        if (destacarPrims || donoSel) ctx.restore();
        ctx.setLineDash([]);
      } else if (pr.t === "point") {
        const trp = transformarPontoAnot(pr.p[0], pr.p[1], false);
        const [cx, cy] = w2s(trp[0], trp[1]);
        expand(cx, cy);
        if (vinc) S.picks.anotDxf.push({ dono: alvoDoDono(dono), tipo: "rect", x1: cx - 7, y1: cy - 7, x2: cx + 7, y2: cy + 7 });
        ctx.fillStyle = cor;
        ctx.fillRect(cx - 1, cy - 1, 2, 2);
      } else if (pr.t === "text") {
        const trt = transformarPontoAnot(pr.p[0], pr.p[1], false);
        const hAn = pr.h * (vinc && dono ? escalaAnot : 1);
        const box = bboxTextoScreen({ txt: pr.txt, h: hAn, rot: pr.rot || 0, halign: pr.halign, valign: pr.valign, p: [trt[0], trt[1]] });
        expand(box.x1, box.y1); expand(box.x2, box.y2);
        if (vinc) S.picks.anotDxf.push({ dono: alvoDoDono(dono), tipo: "rect", x1: box.x1, y1: box.y1, x2: box.x2, y2: box.y2 });
        desenharTextoMundo(ctx, pr.txt, trt[0], trt[1], hAn, cor, {
          rot: pr.rot, halign: pr.halign, valign: pr.valign,
          family: estiloTexto(pr.style || "STANDARD").css,
        });
      }
    }
    if (editavel && !vinc && Number.isFinite(minx)) {
      S.picks.entidades.push({ escopo: "desenho", entIdx: ei, x1: minx - 5, y1: miny - 5, x2: maxx + 5, y2: maxy + 5 });
    }
    if (selEnt && (ehBlocoEnt || ehHatchEnt) && Number.isFinite(minx)) {
      ctx.save();
      ctx.strokeStyle = "#ffe066";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(minx - 4, miny - 4, (maxx - minx) + 8, (maxy - miny) + 8);
      ctx.restore();
    }
    if (selEnt) {
      const gripUnico = ehBlocoEnt || ehHatchEnt || totalPtsEnt > 80;
      if (gripUnico) {
        const gp = (ehBlocoEnt && Array.isArray(ent.insercao))
          ? [ent.insercao[0], ent.insercao[1]]
          : (centroEntidadeMundo(ent) || [0, 0]);
        const sp = w2s(gp[0], gp[1]);
        S.picks.grips.push({
          escopo: "desenho", entIdx: ei, primIdx: -1, ptIdx: -1,
          kind: ehBlocoEnt ? "block" : "mid", x: sp[0], y: sp[1], wx: gp[0], wy: gp[1],
        });
      } else {
        for (let pi = 0; pi < (ent.prims || []).length; pi++) {
          const pr = ent.prims[pi];
          if (pr.t === "poly") {
            const pts = pr.pts || [];
            const idxs = pts.length <= 30 ? pts.map((_, k) => k) : [0, Math.floor(pts.length / 2), pts.length - 1];
            for (const k of idxs) {
              const sp = w2s(pts[k][0], pts[k][1]);
              S.picks.grips.push({ escopo: "desenho", entIdx: ei, primIdx: pi, ptIdx: k, kind: "vert", x: sp[0], y: sp[1], wx: pts[k][0], wy: pts[k][1] });
            }
            if (pts.length === 2) {
              const mxw = (pts[0][0] + pts[1][0]) / 2, myw = (pts[0][1] + pts[1][1]) / 2;
              const sp = w2s(mxw, myw);
              S.picks.grips.push({ escopo: "desenho", entIdx: ei, primIdx: pi, ptIdx: -1, kind: "mid", x: sp[0], y: sp[1], wx: mxw, wy: myw });
            }
          } else if (pr.t === "circle") {
            const sp = w2s(pr.c[0], pr.c[1]);
            S.picks.grips.push({ escopo: "desenho", entIdx: ei, primIdx: pi, ptIdx: -1, kind: "center", x: sp[0], y: sp[1], wx: pr.c[0], wy: pr.c[1] });
            const sp2 = w2s(pr.c[0] + pr.r, pr.c[1]);
            S.picks.grips.push({ escopo: "desenho", entIdx: ei, primIdx: pi, ptIdx: -1, kind: "radius", x: sp2[0], y: sp2[1], wx: pr.c[0] + pr.r, wy: pr.c[1] });
          } else if (pr.t === "point") {
            const sp = w2s(pr.p[0], pr.p[1]);
            S.picks.grips.push({ escopo: "desenho", entIdx: ei, primIdx: pi, ptIdx: -1, kind: "point", x: sp[0], y: sp[1], wx: pr.p[0], wy: pr.p[1] });
          } else if (pr.t === "text") {
            const sp = w2s(pr.p[0], pr.p[1]);
            S.picks.grips.push({ escopo: "desenho", entIdx: ei, primIdx: pi, ptIdx: -1, kind: "text", x: sp[0], y: sp[1], wx: pr.p[0], wy: pr.p[1] });
          }
        }
      }
    }
  }
  ctx.restore();
}

function desenharArruamento(ctx) {
  const arr = S.projeto && S.projeto.arruamento;
  if (!arr || (S.editor.filtros && S.editor.filtros.arruamento)) return;
  const cl = fundoClaro();
  const cor = corAciAdaptativa(7, cl);
  const corNome = corAciAdaptativa(8, cl);
  ctx.save();
  ctx.strokeStyle = cor;
  ctx.lineWidth = 1.15;
  for (const pts of arr.polylines || []) {
    if (!pts || pts.length < 2) continue;
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const sp = w2s(pts[i][0], pts[i][1]);
      if (i === 0) ctx.moveTo(sp[0], sp[1]); else ctx.lineTo(sp[0], sp[1]);
    }
    ctx.closePath();
    ctx.stroke();
  }
  for (const nm of arr.nomes || []) {
    desenharTextoMundo(ctx, nm.texto, nm.x, nm.y, nm.h || 2.5, corNome, { rot: nm.rot || 0, halign: "center", valign: "middle" });
  }
  ctx.restore();
}

function desenharDesenhoDxf(ctx) {
  if (S.editor.mostrarDesenho !== false) {
    desenharEntidadesDxf(ctx, listaDesenhoAtiva(), true);
  }
  for (const bg of S.editor.desenhoExtra || []) desenharEntidadesDxf(ctx, bg.desenho || [], false);
  if (!layoutAtivo()) desenharArruamento(ctx);
}

function desenharAnotacaoPostePadrao(ctx, p, bloco, sel, hov) {
  if (p.anotacaoOriginal) return;
  const bb = (bloco && bloco.bbox) || [-2, -1.75, 2, 1.75];
  const escalaAnot = Number(p.escalaAnotacao) > 0 ? Math.max(0.25, Math.min(4, Number(p.escalaAnotacao))) : 1;
  const an = anotacaoPoste(p, {
    x: p.x, y: p.y, rotacao: p.rotacao || 0,
    semiLargura: (bb[2] - bb[0]) / 2, semiAltura: (bb[3] - bb[1]) / 2,
    pos: p.anotacaoPos || null, escala: escalaAnot,
  });
  const box = bboxAnotacao(an);
  if (box && S.picks && S.picks.anotacoes) {
    const s1 = w2s(box.x1, box.y2), s2 = w2s(box.x2, box.y1);
    const c = w2s((an.centro ? an.centro[0] : p.x), (an.centro ? an.centro[1] : p.y));
    S.picks.anotacoes.push({
      numero: p.numero, cx: c[0], cy: c[1],
      x1: Math.min(s1[0], s2[0]) - 3, y1: Math.min(s1[1], s2[1]) - 3,
      x2: Math.max(s1[0], s2[0]) + 3, y2: Math.max(s1[1], s2[1]) + 3,
    });
  }
  const arrastandoEsta = !!(S.editor.arrastandoAnot && S.editor.arrastandoAnot.numero === p.numero);
  const capPx = ANOT.alturaTexto * escalaAnot * S.view.scale;
  if (!sel && !hov && !arrastandoEsta && capPx < 3.2) return;
  const cl = fundoClaro();
  const cor7 = corAciAdaptativa(7, cl);
  const cor5 = corAciAdaptativa(5, cl);
  const cor1 = corAciAdaptativa(1, cl);
  const altPx = Math.min(180, Math.max(capPx * FONT_EM, (sel || hov || arrastandoEsta) ? 8 : 0));
  if (an.bolha) {
    const bl = an.bolha;
    const [sl, st] = w2s(bl.esquerda, bl.topo);
    const [sr, sb] = w2s(bl.direita, bl.base);
    caminhoArredondado(ctx, sl, st, sr - sl, sb - st, Math.max(1, bl.raio * S.view.scale));
    ctx.save();
    ctx.strokeStyle = cor7;
    ctx.lineWidth = 1.35;
    ctx.stroke();
    ctx.restore();
  }
  const linha = (x1, y1, x2, y2, cor, lw) => {
    const a = w2s(x1, y1), b = w2s(x2, y2);
    ctx.save();
    ctx.strokeStyle = cor;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.stroke();
    ctx.restore();
  };
  if (an.guia) linha(an.guia.x1, an.guia.y1, an.guia.x2, an.guia.y2, cor7, 1.25);
  if (an.divisor) linha(an.divisor.x1, an.divisor.y1, an.divisor.x2, an.divisor.y2, cor7, 1.25);
  if (an.sublinhado) linha(an.sublinhado.x1, an.sublinhado.y1, an.sublinhado.x2, an.sublinhado.y2, cor7, 1.1);
  for (const rk of an.riscos) linha(rk.x1, rk.y1, rk.x2, rk.y2, cor1, 1.3);
  ctx.save();
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  for (const ln of an.linhas) {
    const [sx, sy] = w2s(ln.x, ln.y);
    ctx.font = (ln.riscado ? "600 " : "600 ") + altPx.toFixed(1) + "px " + FONT_UI;
    ctx.fillStyle = ln.cor === 5 ? cor5 : (ln.cor === 3 ? corAciAdaptativa(3, cl) : cor7);
    ctx.fillText(ln.texto, sx, sy);
  }
  if (an.rotulo) {
    const [sx, sy] = w2s(an.rotulo.x, an.rotulo.y);
    ctx.font = "700 " + altPx.toFixed(1) + "px " + FONT_UI;
    ctx.textBaseline = "bottom";
    ctx.fillStyle = an.rotulo.cor === 5 ? cor5 : cor7;
    ctx.fillText(an.rotulo.texto, sx, sy);
  }
  ctx.restore();
}

function desenharAnotacaoCabo(ctx, t, ini, fim, sel, hov, info, idxTrecho) {
  if (!sel && !hov && S.view.scale < 0.05) return;
  const escalaAnot = Number(t.escalaAnotacao) > 0 ? Math.max(0.25, Math.min(4, Number(t.escalaAnotacao))) : 1;
  const an = anotacaoCabo(t, Object.assign({ ini, fim }, info || {}, { pos: t.anotacaoPos || null, escala: escalaAnot }));
  if (!an) return;
  const idx = idxTrecho != null ? idxTrecho : S.projeto.trechos.indexOf(t);
  if (S.picks && S.picks.anotCabo) {
    for (const el of an.elementos || []) {
      const sp = w2s(el.x, el.y);
      const hpx = Math.max(8, (el.h || ANOT_CABO.alturaTexto) * FONT_EM * S.view.scale);
      const wpx = Math.max(8, (el.largura || String(el.texto || "").length * (el.h || ANOT_CABO.alturaTexto) * 0.62) * S.view.scale);
      S.picks.anotCabo.push({ idx, x1: sp[0] - wpx / 2 - 4, y1: sp[1] - hpx / 2 - 4, x2: sp[0] + wpx / 2 + 4, y2: sp[1] + hpx / 2 + 4 });
    }
    if (an.bolha) {
      const p1 = w2s(an.bolha.x1, an.bolha.y2), p2 = w2s(an.bolha.x2, an.bolha.y1);
      S.picks.anotCabo.push({ idx, x1: Math.min(p1[0], p2[0]) - 4, y1: Math.min(p1[1], p2[1]) - 4, x2: Math.max(p1[0], p2[0]) + 4, y2: Math.max(p1[1], p2[1]) + 4 });
    }
  }
  const capPx = (an.alturaTexto || ANOT_CABO.alturaTexto) * S.view.scale;
  if (!sel && !hov && capPx < 3.2) return;
  const altPx = Math.min(180, Math.max(capPx * FONT_EM, sel || hov ? 8 : 0));
  const cl = fundoClaro();
  const cor7 = corAciAdaptativa(7, cl);
  const cor1 = corAciAdaptativa(1, cl);
  const destaque = sel ? (cl ? "#9a6700" : "#fff3b0") : hov ? (cl ? "#075985" : "#cfe9ff") : null;
  const linha = (x1, y1, x2, y2, cor, lw) => {
    const a = w2s(x1, y1), b = w2s(x2, y2);
    ctx.save();
    ctx.strokeStyle = cor;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
    ctx.stroke();
    ctx.restore();
  };
  if (an.guia) linha(an.guia.x1, an.guia.y1, an.guia.x2, an.guia.y2, cor7, 1.1);
  if (an.bolha) {
    const bl = an.bolha;
    const [sl, st] = w2s(bl.x1, bl.y2);
    const [sr, sb] = w2s(bl.x2, bl.y1);
    caminhoArredondado(ctx, sl, st, sr - sl, sb - st, Math.max(1, bl.raio * S.view.scale));
    ctx.save();
    ctx.strokeStyle = destaque || cor7;
    ctx.lineWidth = 1.25;
    ctx.stroke();
    ctx.restore();
  }
  for (const rk of an.riscos || []) linha(rk.x1, rk.y1, rk.x2, rk.y2, cor1, 1.35);
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = (sel ? "700 " : "600 ") + altPx.toFixed(1) + "px " + FONT_UI;
  ctx.fillStyle = destaque || cor7;
  for (const el of an.elementos) {
    const sp = w2s(el.x, el.y);
    ctx.fillText(el.texto, sp[0], sp[1]);
  }
  ctx.restore();
}

function desenharGrips(ctx) {
  const grips = (S.picks && S.picks.grips) || [];
  if (!grips.length) return;
  ctx.save();
  ctx.lineWidth = 1.2;
  for (const g of grips) {
    ctx.fillStyle = g.kind === "mid" ? "#38bdf8" : (g.kind === "radius" || g.kind === "center" ? "#4ade80" : "#ffe066");
    ctx.strokeStyle = "#0b1220";
    ctx.beginPath();
    ctx.rect(g.x - 4.5, g.y - 4.5, 9, 9);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function desenharCaixaTextoLivre(ctx, idx, t, box) {
  const corners = [[box.x0, box.y0], [box.x1, box.y0], [box.x1, box.y1], [box.x0, box.y1]]
    .map(([lx, ly]) => { const w = localParaMundo(t, lx, ly); return w2s(w[0], w[1]); });
  ctx.save();
  ctx.strokeStyle = "#38bdf8"; ctx.lineWidth = 1.2; ctx.setLineDash([5, 3]);
  ctx.beginPath();
  corners.forEach((p, k) => { if (k === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]); });
  ctx.closePath(); ctx.stroke();
  ctx.setLineDash([]);
  const off = 18 / Math.max(1e-6, S.view.scale);
  const yr = box.y1 + off;
  const wL = localParaMundo(t, box.x0, yr), wR = localParaMundo(t, box.x1, yr);
  const pL = w2s(wL[0], wL[1]), pR = w2s(wR[0], wR[1]);
  ctx.strokeStyle = "#7dd3fc"; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(pL[0], pL[1]); ctx.lineTo(pR[0], pR[1]); ctx.stroke();
  for (let k = 0; k <= 4; k++) {
    const lx = box.x0 + (box.x1 - box.x0) * (k / 4);
    const w = localParaMundo(t, lx, yr);
    const p = w2s(w[0], w[1]);
    const w2 = localParaMundo(t, lx, yr - (k % 2 === 0 ? off * 0.45 : off * 0.25));
    const p2 = w2s(w2[0], w2[1]);
    ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(p2[0], p2[1]); ctx.stroke();
  }
  const addHandle = (edge, lx) => {
    const wpt = localParaMundo(t, lx, yr);
    const scr = w2s(wpt[0], wpt[1]);
    const active = edge === "left" ? box.ha !== "left" : box.ha !== "right";
    ctx.fillStyle = active ? "#38bdf8" : "#64748b";
    ctx.strokeStyle = "#0b1220"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.rect(scr[0] - 4.5, scr[1] - 4.5, 9, 9); ctx.fill(); ctx.stroke();
    if (S.picks && S.picks.textoHandles) S.picks.textoHandles.push({ idx, edge, x: scr[0], y: scr[1] });
  };
  addHandle("left", box.x0);
  addHandle("right", box.x1);
  const label = `${box.w.toFixed(2)} m${box.largura > 0 ? "" : " · auto"}`;
  const wMid = localParaMundo(t, (box.x0 + box.x1) / 2, yr + off * 0.55);
  const mid = w2s(wMid[0], wMid[1]);
  ctx.font = '600 10px "Consolas", monospace';
  const tw = ctx.measureText(label).width;
  ctx.fillStyle = "rgba(8,13,20,.86)";
  ctx.strokeStyle = "rgba(56,189,248,.6)"; ctx.lineWidth = 1;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(mid[0] - tw / 2 - 6, mid[1] - 9, tw + 12, 17, 4);
  else ctx.rect(mid[0] - tw / 2 - 6, mid[1] - 9, tw + 12, 17);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#dff3ff"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(label, mid[0], mid[1]);
  ctx.restore();
}

function desenharTextosLivres(ctx) {
  const textos = (S.projeto && S.projeto.textos) || [];
  const cl = fundoClaro();
  for (let i = 0; i < textos.length; i++) {
    const t = textos[i];
    const box = caixaTexto(t);
    const altPx = box.h * S.view.scale;
    const sel = S.editor.textoSelecionado === i;
    if (S.picks && S.picks.textos) S.picks.textos.push({ idx: i });
    if (altPx >= 3 || sel) {
      const est = estiloTexto(t.estilo);
      const cor = corDeTexto(t, cl);
      desenharTextoMundo(ctx, t.texto, t.x, t.y, box.h, cor, {
        rot: t.rot, halign: box.ha, valign: box.va, family: est.css, linhas: box.linhas, force: sel,
      });
    }
    if (sel) desenharCaixaTextoLivre(ctx, i, t, box);
  }
}

function assinaturaFundo() {
  const e = S.editor;
  const sel = e.dxfSel ? (e.dxfSel.escopo + ":" + e.dxfSel.entIdx) : "";
  const layers = Array.from(e.layersOcultas || []).sort().join("|");
  const filtros = JSON.stringify(e.filtros || {});
  return [
    S.view.scale, S.view.ox, S.view.oy, fundoClaro(),
    S.mapa.on, S.mapa.fonte, S.mapa.opacidade,
    S.mapa.baseOn, S.mapa.baseOpacidade, S.mapa.baseRevisao || "",
    e.mostrarDesenho, layers, filtros, sel,
    e.desenhoExtra ? e.desenhoExtra.length : 0,
    S._projToken || 0, S.projeto ? (S.projeto._desenhoRev || 0) : 0,
    e.espacoAtivo || "modelo", S.projeto ? (S.projeto.layouts || []).length : 0,
    S.tiles ? (S.tiles.rev || 0) : 0,
  ].join("\u0001");
}

function desenharFundo(bctx, cl) {
  const c = S.canvas;
  const layout = layoutAtivo();
  bctx.fillStyle = cl ? "#f3f4f2" : "#080d14";
  bctx.fillRect(0, 0, c.w, c.h);
  if (S.projeto && !layout) desenharMapa(bctx, S.projeto, S.view, c.w, c.h, S.mapa, S.tiles);
  if (!layout) desenharBaseFundo(bctx);

  const w0 = s2w(0, c.h), w1 = s2w(c.w, 0);
  const passo = niceStep(110 / S.view.scale);
  bctx.lineWidth = 1;
  bctx.strokeStyle = S.mapa.on
    ? (cl ? "rgba(15,23,42,0.05)" : "rgba(148,163,184,0.03)")
    : (cl ? "rgba(15,23,42,0.07)" : "rgba(148,163,184,0.055)");
  bctx.beginPath();
  const startX = Math.floor(Math.min(w0[0], w1[0]) / passo) * passo;
  const endX = Math.max(w0[0], w1[0]);
  const startY = Math.floor(Math.min(w0[1], w1[1]) / passo) * passo;
  const endY = Math.max(w0[1], w1[1]);
  let guard = 0;
  for (let x = startX; x <= endX && guard < 400; x += passo, guard++) {
    const sx = w2s(x, 0)[0];
    bctx.moveTo(Math.round(sx) + 0.5, 0); bctx.lineTo(Math.round(sx) + 0.5, c.h);
  }
  guard = 0;
  for (let y = startY; y <= endY && guard < 400; y += passo, guard++) {
    const sy = w2s(0, y)[1];
    bctx.moveTo(0, Math.round(sy) + 0.5); bctx.lineTo(c.w, Math.round(sy) + 0.5);
  }
  bctx.stroke();

  if (!S.projeto) return;
  S.picks.entidades = [];
  if (layout) {
    if (S.editor.mostrarDesenho !== false) desenharEntidadesDxf(bctx, layout.desenho || [], true, "fundo");
    return;
  }
  if (S.editor.mostrarDesenho !== false) {
    desenharEntidadesDxf(bctx, S.projeto.desenho, true, "fundo");
  }
  for (const bg of S.editor.desenhoExtra || []) {
    desenharEntidadesDxf(bctx, bg.desenho || [], false, "fundo");
  }
  desenharArruamento(bctx);
}

/* ------------------------------------------- visualizacao do calculo ------ */
function calcCorAci(aci, cl) {
  if (aci === 8) return cl ? "#64748b" : "#94a3b8";
  if (aci === 7) return corAciAdaptativa(7, cl);
  return corAciAdaptativa(aci, cl);
}
function calcNum(v, dec) {
  const n = Number(v);
  if (!Number.isFinite(n)) return "—";
  const s = dec ? n.toFixed(dec) : String(Math.round(n));
  return s.replace(".", ",");
}
function desenharCalculoOverlay(ctx, cl) {
  const calc = S.calculo;
  const r = calc && calc.resultado;
  if (!r || !Array.isArray(r.postes) || !r.postes.length || !S.projeto) return;
  const porId = new Map();
  for (const p of S.projeto.postes) porId.set("P" + p.numero, p);
  const posDe = (id) => {
    const p = porId.get(String(id || "").toUpperCase());
    if (p) return [p.x, p.y];
    const pc = r.postes.find((x) => String(x.id).toUpperCase() === String(id || "").toUpperCase());
    if (pc) return [pc.x, pc.y];
    return null;
  };
  const resolveId = (id) => {
    const s = String(id || "").toUpperCase();
    if (porId.has(s)) return s;
    const m = s.match(/^P(\d+)$/);
    if (m && s === "P" + m[1]) return s;
    return s;
  };
  let somaVaos = 0, qtdVaos = 0;
  for (const pc of r.postes) {
    for (const d of pc.dirs || []) {
      const temMt = (d.cabos || []).some((c) => c.nivel !== "bt" && c.nivel !== "ilum");
      const v = Number(d.vaoOriginal) > 0 ? Number(d.vaoOriginal) : (Number(d.vao) || 0);
      if (temMt && v > 0) { somaVaos += v; qtdVaos++; }
    }
  }
  const mediaVao = qtdVaos > 0 ? somaVaos / qtdVaos : 0;
  const escala = Math.max(0.25, mediaVao > 0 ? mediaVao / 40 : 1);
  const coresTramo = [5, 3, 6, 4, 30, 40, 210, 140, 8];
  const tramoIdx = new Map();
  (r.tramos || []).forEach((t, i) => tramoIdx.set(t.id, i));
  const tramoPorId = new Map((r.tramos || []).map((t) => [t.id, t]));

  if (calc.mostrarVisual !== false) {
    // Linhas dos vaos (CS_CALCULO_VISUAL)
    const vistos = new Set();
    const rotulados = new Set();
    ctx.save();
    for (const pc of r.postes) {
      const a = posDe(pc.id);
      if (!a) continue;
      for (const d of pc.dirs || []) {
        const viz = d.vizinho ? resolveId(d.vizinho) : "";
        if (!viz) continue;
        const temMt = (d.cabos || []).some((c) => c.nivel !== "bt" && c.nivel !== "ilum");
        if (!temMt) continue;
        const b = posDe(viz);
        if (!b) continue;
        const key = [String(pc.id).toUpperCase(), viz].sort().join("|");
        if (vistos.has(key)) continue;
        vistos.add(key);
        let corAci = 8;
        let rotulo = "sem tramo";
        if (d.tramo) {
          const idx = tramoIdx.has(d.tramo) ? tramoIdx.get(d.tramo) : 0;
          corAci = coresTramo[idx % coresTramo.length];
          const tr = tramoPorId.get(d.tramo);
          rotulo = d.tramo + " " + calcNum(tr ? tr.vr5 : 0) + "m";
          if (!rotulados.has(d.tramo)) {
            rotulados.add(d.tramo);
            const cab = (d.cabos || []).find((c) => c.nivel !== "bt" && c.nivel !== "ilum");
            if (cab && (cab.caboNome || cab.cabo)) rotulo += " | " + String(cab.caboNome || cab.cabo).replace(/^mt:/i, "");
          }
        }
        const cor = calcCorAci(corAci, cl);
        const sa = w2s(a[0], a[1]), sb = w2s(b[0], b[1]);
        ctx.strokeStyle = cor;
        ctx.lineWidth = Math.max(1.3, Math.min(4.5, Math.min(0.04 * escala, 0.08) * S.view.scale + 0.8));
        ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(sa[0], sa[1]); ctx.lineTo(sb[0], sb[1]); ctx.stroke();
        const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2 + Math.min(0.4 * escala, 0.8);
        desenharTextoMundo(ctx, rotulo, mx, my, Math.min(0.7 * escala, 1.5), cor, { halign: "center", valign: "bottom" });
      }
    }
    // Circulos/textos dos postes (CS_CALCULO_VISUAL)
    const raio = Math.min(0.7 * escala, 2.0);
    const altPoste = Math.min(0.9 * escala, 2.0);
    const altDet = Math.min(0.7 * escala, 1.5);
    const gapAc = Math.min(0.4 * escala, 0.8);
    const gapAb = Math.min(0.2 * escala, 0.5);
    for (const pc of r.postes) {
      const p = posDe(pc.id);
      if (!p) continue;
      const viz = pc.visual || {};
      const corAci = Number(viz.cor) || 2;
      const cor = calcCorAci(corAci, cl);
      const arc = w2s(p[0], p[1]);
      const rp = Math.max(3.5, raio * S.view.scale);
      ctx.strokeStyle = cor;
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(arc[0], arc[1], rp, 0, Math.PI * 2); ctx.stroke();
      if (calc.selecionado && String(calc.selecionado).toUpperCase() === String(pc.id).toUpperCase()) {
        ctx.strokeStyle = calcCorAci(7, cl);
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.arc(arc[0], arc[1], rp * 1.7, 0, Math.PI * 2); ctx.stroke();
      }
      if (viz.texto) desenharTextoMundo(ctx, viz.texto, p[0], p[1] + raio + gapAc, altPoste, cor, { halign: "center", valign: "bottom" });
      if (viz.detalhe) desenharTextoMundo(ctx, viz.detalhe, p[0], p[1] - raio - gapAb, altDet, calcCorAci(Number(viz.corDetalhe) || corAci, cl), { halign: "center", valign: "top" });
    }
    ctx.restore();
  }

  // Marca do poste selecionado / angulos (CS_POSTE_EDITANDO)
  if (calc.mostrarAngulos !== false) {
    let selId = calc.selecionado ? String(calc.selecionado).toUpperCase() : "";
    if (!selId && S.selecionado && S.selecionado.tipo === "poste") selId = "P" + S.selecionado.numero;
    if (!selId) return;
    const pc = r.postes.find((x) => String(x.id).toUpperCase() === selId);
    if (!pc) return;
    const centro = posDe(selId);
    if (!centro) return;
    const pp = porId.get(selId);
    let raioPoste = 2.0;
    if (pp) {
      const bl = geometriaBlocoPoste(pp);
      const bb = bl && bl.bbox;
      if (bb) raioPoste = Math.max(1.2, Math.min(4.0, Math.max(bb[2] - bb[0], bb[3] - bb[1]) / 2));
    }
    const cMag = corAciAdaptativa(6, cl);
    const sc = w2s(centro[0], centro[1]);
    ctx.save();
    ctx.strokeStyle = cMag;
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(sc[0], sc[1], Math.max(5, raioPoste * S.view.scale), 0, Math.PI * 2); ctx.stroke();
    const hEdit = Math.max(1.2, Math.min(raioPoste * 0.35, 2.2));
    desenharTextoMundo(ctx, "EDITANDO " + selId, centro[0], centro[1] + raioPoste * 1.15, hEdit, cMag, { halign: "center", valign: "bottom" });
    const hDir = Math.max(1.0, Math.min(raioPoste * 0.22, 1.4));
    const dirsAtivas = (pc.dirs || []).filter((d) => d.vizinho && (d.cabos || []).length > 0);
    for (let i = 0; i < dirsAtivas.length; i++) {
      const d = dirsAtivas[i];
      const vizId = resolveId(d.vizinho);
      const b = posDe(vizId);
      if (!b) continue;
      const dist = Math.hypot(b[0] - centro[0], b[1] - centro[1]);
      if (dist < 1e-6) continue;
      const rad = (Number(d.ang) || 0) * Math.PI / 180;
      const dx = Math.cos(rad), dy = Math.sin(rad);
      const corAci = d.tramo ? 3 : 8;
      const cor = calcCorAci(corAci, cl);
      const a = w2s(centro[0] + dx * raioPoste, centro[1] + dy * raioPoste);
      const sb = w2s(b[0], b[1]);
      ctx.strokeStyle = cor;
      ctx.lineWidth = d.tramo ? 1.7 : 1.1;
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(sb[0], sb[1]); ctx.stroke();
      const distLab = dist * 0.62;
      const desloc = hDir * 0.75;
      const lx = centro[0] + dx * distLab - dy * desloc;
      const ly = centro[1] + dy * distLab + dx * desloc;
      const rot = "F" + (i + 1) + " -> " + vizId + " -> " + calcNum(d.ang, 1) + "° -> " + calcNum(Number(d.vaoOriginal) > 0 ? d.vaoOriginal : d.vao) + " m";
      desenharTextoMundo(ctx, rot, lx, ly, hDir, cor, { halign: "left", valign: "middle" });
    }
    if (dirsAtivas.length >= 2) {
      const a1 = ((Number(dirsAtivas[0].ang) || 0) % 360 + 360) % 360;
      const a2 = ((Number(dirsAtivas[1].ang) || 0) % 360 + 360) % 360;
      let start = a1, end = a2;
      let diff = end - start;
      while (diff < 0) diff += 360;
      let interno = diff;
      if (diff > 180) { start = a2; end = a1; interno = 360 - diff; }
      if (interno > 0.5) {
        const rArc = Math.max(raioPoste * 2.2, 6.0);
        const cAmarelo = corAciAdaptativa(2, cl);
        ctx.strokeStyle = cAmarelo;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        const passos = 28;
        for (let k = 0; k <= passos; k++) {
          const ang = (start + interno * (k / passos)) * Math.PI / 180;
          const pt = w2s(centro[0] + Math.cos(ang) * rArc, centro[1] + Math.sin(ang) * rArc);
          if (k === 0) ctx.moveTo(pt[0], pt[1]); else ctx.lineTo(pt[0], pt[1]);
        }
        ctx.stroke();
        const mid = (start + interno / 2) * Math.PI / 180;
        const lx = centro[0] + Math.cos(mid) * (rArc + hDir * 1.1);
        const ly = centro[1] + Math.sin(mid) * (rArc + hDir * 1.1);
        const texto = "ângulo " + calcNum(interno, 1) + "° · deflexão " + calcNum(180 - interno, 1) + "°";
        desenharTextoMundo(ctx, texto, lx, ly, hDir, cAmarelo, { halign: "center", valign: "middle" });
      }
    }
    ctx.restore();
  }
}

const FERRAMENTAS_DESENHO = new Set(["linha", "polilinha", "retangulo", "circulo", "arco"]);
function ehFerramentaDesenho(f) { return FERRAMENTAS_DESENHO.has(f); }

function pontoSnapDesenho(mundo) {
  const sp = editor.snapMundo(mundo);
  let p = [sp.x, sp.y];
  const pd = S.editor.pendenteDesenho;
  if (pd && pd.pontos && pd.pontos.length && (pd.tipo === "linha" || pd.tipo === "polilinha")) {
    const base = pd.pontos[pd.pontos.length - 1];
    if (S.editor.orto) {
      const dx = p[0] - base[0], dy = p[1] - base[1];
      if (Math.abs(dx) >= Math.abs(dy)) p = [p[0], base[1]];
      else p = [base[0], p[1]];
    }
  }
  return p;
}

function finalizarPolilinhaDesenho() {
  const ed = S.editor;
  const pd = ed.pendenteDesenho;
  if (!pd || pd.tipo !== "polilinha") return false;
  const pts = (pd.pontos || []).slice();
  ed.pendenteDesenho = null;
  if (pts.length < 2) { draw(); return false; }
  editor.executar("Desenhar polilinha", () => editor.adicionarEntidadeDesenho(
    editor.criarEntidadePolilinha(pts, false, ed.corDesenho || 7)
  ), editorCtx);
  draw();
  return true;
}

function desenharPreviaDesenho(ctx, cl) {
  const ed = S.editor;
  const f = ed.ferramenta;
  const mouse = ed.mouseMundo;
  const scr = ed.mouseScreen;
  if (!mouse || !scr) return;
  const ativa = ehFerramentaDesenho(f) || f === "poste" || f === "cabo-mt" || f === "cabo-bt";
  if (!ativa) return;
  const [mx, my] = scr;
  ctx.save();
  ctx.strokeStyle = cl ? "rgba(15,23,42,.22)" : "rgba(148,197,255,.25)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, Math.round(my) + 0.5); ctx.lineTo(S.canvas.w, Math.round(my) + 0.5);
  ctx.moveTo(Math.round(mx) + 0.5, 0); ctx.lineTo(Math.round(mx) + 0.5, S.canvas.h);
  ctx.stroke();
  ctx.restore();

  const pd = ed.pendenteDesenho;
  if (!pd || pd.tipo !== f) return;
  const pts = pd.pontos || [];
  if (!pts.length) return;
  const pt = pontoSnapDesenho(mouse);
  const sp = (p) => w2s(p[0], p[1]);
  let info = "";
  ctx.save();
  ctx.strokeStyle = "#38bdf8";
  ctx.lineWidth = 1.6;
  ctx.setLineDash([6, 4]);
  ctx.beginPath();
  if (f === "linha" || f === "polilinha") {
    const base = f === "polilinha" ? pts[pts.length - 1] : pts[0];
    if (f === "polilinha") {
      const seq = pts.concat([pt]);
      for (let i = 0; i < seq.length; i++) { const q = sp(seq[i]); if (i === 0) ctx.moveTo(q[0], q[1]); else ctx.lineTo(q[0], q[1]); }
    } else {
      const q = sp(base), q2 = sp(pt); ctx.moveTo(q[0], q[1]); ctx.lineTo(q2[0], q2[1]);
    }
    const d = Math.hypot(pt[0] - base[0], pt[1] - base[1]);
    const ang = ((Math.atan2(pt[1] - base[1], pt[0] - base[0]) * 180 / Math.PI) + 360) % 360;
    info = `${d.toFixed(2)} m  ${ang.toFixed(1)}°`;
  } else if (f === "retangulo") {
    const a = pts[0];
    const corners = [[a[0], a[1]], [pt[0], a[1]], [pt[0], pt[1]], [a[0], pt[1]]];
    for (let i = 0; i < corners.length; i++) { const q = sp(corners[i]); if (i === 0) ctx.moveTo(q[0], q[1]); else ctx.lineTo(q[0], q[1]); }
    ctx.closePath();
    info = `${Math.abs(pt[0] - a[0]).toFixed(2)} x ${Math.abs(pt[1] - a[1]).toFixed(2)} m`;
  } else if (f === "circulo") {
    const c = sp(pts[0]);
    const raio = Math.hypot(pt[0] - pts[0][0], pt[1] - pts[0][1]);
    ctx.arc(c[0], c[1], Math.max(0.5, raio * S.view.scale), 0, Math.PI * 2);
    info = `R ${raio.toFixed(2)} m`;
  } else if (f === "arco") {
    const centro = pts[0];
    const cp = sp(centro);
    if (pts.length === 1) {
      const q = sp(pt);
      ctx.moveTo(cp[0], cp[1]); ctx.lineTo(q[0], q[1]);
      info = `R ${Math.hypot(pt[0] - centro[0], pt[1] - centro[1]).toFixed(2)} m`;
    } else {
      const raio = pd.raio || Math.hypot(pts[1][0] - centro[0], pts[1][1] - centro[1]);
      const a1 = Math.atan2(pt[1] - centro[1], pt[0] - centro[0]) * 180 / Math.PI;
      const arcPts = editor.pontosArco(centro, raio, pd.a0 || 0, a1);
      for (let i = 0; i < arcPts.length; i++) { const q = sp(arcPts[i]); if (i === 0) ctx.moveTo(q[0], q[1]); else ctx.lineTo(q[0], q[1]); }
      const a0r = (pd.a0 || 0) * Math.PI / 180;
      const p0 = sp([centro[0] + Math.cos(a0r) * raio, centro[1] + Math.sin(a0r) * raio]);
      const p1 = sp([centro[0] + Math.cos(a1 * Math.PI / 180) * raio, centro[1] + Math.sin(a1 * Math.PI / 180) * raio]);
      ctx.moveTo(cp[0], cp[1]); ctx.lineTo(p0[0], p0[1]);
      ctx.moveTo(cp[0], cp[1]); ctx.lineTo(p1[0], p1[1]);
      let sweep = (((a1 % 360) + 360) % 360 - (((pd.a0 || 0) % 360) + 360) % 360 + 360) % 360;
      if (sweep < 0.001) sweep = 360;
      info = `R ${raio.toFixed(2)} m  ${sweep.toFixed(1)}°`;
    }
  }
  ctx.stroke();
  if (f === "retangulo" || f === "circulo") { ctx.fillStyle = "rgba(56,189,248,.10)"; ctx.fill(); }
  ctx.setLineDash([]);
  if (info) {
    ctx.font = '600 11px "Consolas", monospace';
    const tw = ctx.measureText(info).width + 12;
    const bx = Math.min(S.canvas.w - tw - 4, mx + 16);
    const by = Math.max(4, my - 30);
    ctx.fillStyle = "rgba(8,13,20,.88)";
    ctx.strokeStyle = "rgba(56,189,248,.6)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(bx, by, tw, 20, 5); else ctx.rect(bx, by, tw, 20);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#cfe8ff";
    ctx.fillText(info, bx + 6, by + 14);
  }
  ctx.restore();
}

function atualizarStatusCoord(mundo) {
  const el = $("#epCoord");
  if (!el) return;
  if (!mundo) { el.textContent = "X —  Y —"; return; }
  el.textContent = `X ${Number(mundo[0] || 0).toFixed(2)}   Y ${Number(mundo[1] || 0).toFixed(2)}`;
}

function desenharDANOverlay(ctx, cl) {
  if (!S.editor.mostrarAngulacao || !S.projeto) return;
  ctx.save();
  for (const p of S.projeto.postes || []) {
    const [sx, sy] = w2s(p.x, p.y);
    if (sx < -90 || sx > S.canvas.w + 20 || sy < -30 || sy > S.canvas.h + 30) continue;
    let label = "";
    if (p.situacaoEstrutura === "Fim") label = `${p.id} Fim`;
    else if (p.situacaoEstrutura === "Derivacao") label = `${p.id} Derivação`;
    else if (p.anguloExterno != null) label = `${p.id} ∠ ${Number(p.anguloExterno).toFixed(1)}°${p.situacaoEstrutura ? " " + p.situacaoEstrutura : ""}`;
    else if (Number(p.rotacao)) label = `${p.id} rot ${Math.round(Number(p.rotacao))}°`;
    if (!label) continue;
    ctx.font = '600 10px "Consolas", monospace';
    const tw = ctx.measureText(label).width;
    const bx = sx + 8, by = sy - 20;
    ctx.fillStyle = "rgba(8,13,20,.86)";
    ctx.strokeStyle = "rgba(250,204,21,.7)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(bx, by, tw + 8, 15, 4); else ctx.rect(bx, by, tw + 8, 15);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = cl ? "#7c5a00" : "#fde68a";
    ctx.textAlign = "left"; ctx.textBaseline = "middle";
    ctx.fillText(label, bx + 4, by + 8);
  }
  ctx.restore();
}

function desenharAncorasBlocos(ctx, cl) {
  if (!S.projeto || S.editor.mostrarAncoras === false) return;
  const arr = listaDesenhoAtiva() || [];
  ctx.save();
  for (let i = 0; i < arr.length; i++) {
    const ent = arr[i];
    if (!ent || ent.tipo !== "INSERT" || ent.vinculoProjeto) continue;
    if (!editor.entidadeVisivel(ent)) continue;
    if (!Array.isArray(ent.insercao) || !Number.isFinite(ent.insercao[0])) continue;
    const [sx, sy] = w2s(ent.insercao[0], ent.insercao[1]);
    if (sx < -20 || sx > S.canvas.w + 20 || sy < -20 || sy > S.canvas.h + 20) continue;
    ctx.strokeStyle = "#22d3ee";
    ctx.fillStyle = cl ? "#ffffff" : "#0b1220";
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(sx, sy, 4.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(sx - 8, sy); ctx.lineTo(sx + 8, sy);
    ctx.moveTo(sx, sy - 8); ctx.lineTo(sx, sy + 8);
    ctx.stroke();
    ctx.fillStyle = "#22d3ee";
    ctx.beginPath(); ctx.arc(sx, sy, 1.6, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function desenharOverlay(ctx, cl) {
  if (!S.projeto) return;
  S.picks.postes = [];
  S.picks.removidos = [];
  S.picks.cabos = [];
  S.picks.anotacoes = [];
  S.picks.anotCabo = [];
  S.picks.anotDxf = [];
  S.picks.grips = [];
  S.picks.textos = [];
  S.picks.textoHandles = [];
  atualizarVinculos();

  if (layoutAtivo()) {
    desenharAncorasBlocos(ctx, cl);
    desenharGrips(ctx);
    const mqL = S.editor.marquee;
    if (mqL) {
      const x = Math.min(mqL.x1, mqL.x2), y = Math.min(mqL.y1, mqL.y2);
      const w = Math.abs(mqL.x2 - mqL.x1), h = Math.abs(mqL.y2 - mqL.y1);
      ctx.save();
      ctx.fillStyle = "rgba(56,189,248,0.12)"; ctx.strokeStyle = "#38bdf8"; ctx.lineWidth = 1;
      ctx.fillRect(x, y, w, h); ctx.strokeRect(x + 0.5, y + 0.5, w, h);
      ctx.restore();
    }
    return;
  }

  if (S.editor.mostrarDesenho !== false) {
    desenharEntidadesDxf(ctx, S.projeto.desenho, true, "overlay");
  }

  const infoCabos = contextoAnotacoesCabos(S.projeto.trechos);
  for (let ti = 0; ti < S.projeto.trechos.length; ti++) {
    const t = S.projeto.trechos[ti];
    const pts = pontosTrecho(t);
    if (!pts) continue;
    const infoCabo = infoCabos.get(t) || { indice: 0, totalMt: 0, totalBt: 0, mostrarMetragem: true };
    const dxw = pts[1][0] - pts[0][0], dyw = pts[1][1] - pts[0][1];
    const compw = Math.hypot(dxw, dyw) || 1;
    const idxLinha = Number(infoCabo.indice) || 0;
    const desloc = idxLinha * 0.35;
    const nxw = t.rede === "MT" ? -dyw / compw : dyw / compw;
    const nyw = t.rede === "MT" ? dxw / compw : -dxw / compw;
    const wA = [pts[0][0] + nxw * desloc, pts[0][1] + nyw * desloc];
    const wB = [pts[1][0] + nxw * desloc, pts[1][1] + nyw * desloc];
    const a = w2s(wA[0], wA[1]), b = w2s(wB[0], wB[1]);
    const sel = estaSelecionadoTrecho(ti);
    const hov = S.hover && S.hover.tipo === "trecho" && S.hover.idx === ti;
    let cor = t.rede === "MT" ? corAciAdaptativa(1, cl) : corAciAdaptativa(3, cl);
    if (sel) cor = "#ffe066";
    const instalando = t.operacao === "Instalando" || t.operacao === "Substituindo";
    ctx.save();
    ctx.lineCap = "round";
    ctx.strokeStyle = cor;
    ctx.lineWidth = sel ? 4.4 : (hov ? 3.2 : 2.2);
    if (sel || hov) { ctx.shadowColor = cor; ctx.shadowBlur = sel ? 16 : 8; }
    ctx.setLineDash(instalando ? [7, 5] : []);
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    ctx.restore();
    S.picks.cabos.push({ idx: ti, x1: a[0], y1: a[1], x2: b[0], y2: b[1] });
    if (!t.anotacaoOriginal) {
      desenharAnotacaoCabo(ctx, t, pts[0], pts[1], sel, hov, infoCabo, ti);
    }
  }

  for (const p of S.projeto.postes) {
    if (!estaSelecionadoPoste(p.numero)) desenharPoste(ctx, p);
  }
  for (const p of S.projeto.postes) {
    if (estaSelecionadoPoste(p.numero)) desenharPoste(ctx, p);
  }

  desenharTextosLivres(ctx);

  desenharAncorasBlocos(ctx, cl);
  desenharDANOverlay(ctx, cl);

  const pend = S.editor.pendenteCabo;
  if (pend && S.editor.mouseMundo) {
    const p0 = acharPoste(pend.numero);
    const pp = p0 ? w2s(p0.x, p0.y) : null;
    const pm = w2s(S.editor.mouseMundo[0], S.editor.mouseMundo[1]);
    if (pp) {
      ctx.save();
      ctx.strokeStyle = pend.rede === "MT" ? "#ff6b6b" : "#4ade80";
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(pp[0], pp[1]);
      if (S.editor.orto) {
        if (Math.abs(pm[0] - pp[0]) >= Math.abs(pm[1] - pp[1])) ctx.lineTo(pm[0], pp[1]);
        else ctx.lineTo(pp[0], pm[1]);
      } else ctx.lineTo(pm[0], pm[1]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#ffe066";
      ctx.beginPath(); ctx.arc(pp[0], pp[1], 5, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }

  desenharCalculoOverlay(ctx, cl);

  desenharGrips(ctx);

  desenharPreviaDesenho(ctx, cl);

  const mq = S.editor.marquee;
  if (mq) {
    const x = Math.min(mq.x1, mq.x2), y = Math.min(mq.y1, mq.y2);
    const w = Math.abs(mq.x2 - mq.x1), h = Math.abs(mq.y2 - mq.y1);
    ctx.save();
    ctx.fillStyle = mq.x2 >= mq.x1 ? "rgba(56,189,248,0.12)" : "rgba(74,222,128,0.12)";
    ctx.strokeStyle = mq.x2 >= mq.x1 ? "#38bdf8" : "#4ade80";
    ctx.lineWidth = 1;
    ctx.setLineDash(mq.x2 >= mq.x1 ? [] : [5, 4]);
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x + 0.5, y + 0.5, w, h);
    ctx.restore();
  }
}

function draw() {
  const cv = $("#epCanvas");
  const c = S.canvas;
  if (!cv || !c.w || !c.h) return;
  const ctx = cv.getContext("2d");
  const cl = fundoClaro();

  const key = assinaturaFundo();
  const bw = Math.round(c.w * c.dpr), bh = Math.round(c.h * c.dpr);
  if (!S.bgCanvas || S._bgKey !== key || S.bgCanvas.width !== bw || S.bgCanvas.height !== bh) {
    if (!S.bgCanvas) S.bgCanvas = document.createElement("canvas");
    S.bgCanvas.width = bw;
    S.bgCanvas.height = bh;
    const bctx = S.bgCanvas.getContext("2d");
    bctx.setTransform(c.dpr, 0, 0, c.dpr, 0, 0);
    bctx.clearRect(0, 0, c.w, c.h);
    desenharFundo(bctx, cl);
    S._bgKey = key;
  }

  ctx.setTransform(c.dpr, 0, 0, c.dpr, 0, 0);
  ctx.clearRect(0, 0, c.w, c.h);
  ctx.drawImage(S.bgCanvas, 0, 0, c.w, c.h);
  desenharOverlay(ctx, cl);
  const zl = $("#epZoom");
  if (zl) zl.textContent = `1 m = ${Number(S.view.scale || 0).toFixed(2)} px`;
}

/* ------------------------------------------------------------- interacao -- */
function distPontoSegmento(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1;
  const l2 = dx * dx + dy * dy;
  if (l2 < 1e-9) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}
function pickTextoAt(sx, sy) {
  const textos = (S.projeto && S.projeto.textos) || [];
  const lista = (S.picks && S.picks.textos) || [];
  const mundo = s2w(sx, sy);
  for (let i = lista.length - 1; i >= 0; i--) {
    const idx = lista[i].idx;
    const t = textos[idx];
    if (!t) continue;
    const box = caixaTexto(t);
    const loc = mundoParaLocal(t, mundo[0], mundo[1]);
    const pad = 4 / Math.max(1e-6, S.view.scale);
    if (loc[0] >= box.x0 - pad && loc[0] <= box.x1 + pad && loc[1] >= box.y0 - pad && loc[1] <= box.y1 + pad) return { idx };
  }
  return null;
}
function pickAnotacaoDireta(sx, sy) {
  const lista = (S.picks && S.picks.anotacoes) || [];
  for (let i = lista.length - 1; i >= 0; i--) {
    const a = lista[i];
    if (sx >= a.x1 && sx <= a.x2 && sy >= a.y1 && sy <= a.y2) return a;
  }
  return null;
}
function pickBlocoPosteAt(sx, sy) {
  let melhor = null, melhorD = Infinity;
  for (const p of S.picks.postes || []) {
    const d = Math.hypot(p.x - sx, p.y - sy);
    if (d <= (p.r || 11) && d < melhorD) { melhorD = d; melhor = p; }
  }
  return melhor;
}
function pickAnotacaoDxfAt(sx, sy) {
  const lista = (S.picks && S.picks.anotDxf) || [];
  for (let i = lista.length - 1; i >= 0; i--) {
    const h = lista[i];
    if (h.tipo === "rect") {
      if (sx >= h.x1 && sx <= h.x2 && sy >= h.y1 && sy <= h.y2) return h.dono;
    } else if (h.tipo === "seg") {
      if (distPontoSegmento(sx, sy, h.x1, h.y1, h.x2, h.y2) <= 5) return h.dono;
    } else if (h.tipo === "circle") {
      const d = Math.hypot(sx - h.cx, sy - h.cy);
      if (d <= h.r + 4 && (h.fill || Math.abs(d - h.r) <= 5)) return h.dono;
    }
  }
  return null;
}
function pickAnotCaboAt(sx, sy) {
  const lista = (S.picks && S.picks.anotCabo) || [];
  for (let i = lista.length - 1; i >= 0; i--) {
    const r = lista[i];
    if (sx >= r.x1 && sx <= r.x2 && sy >= r.y1 && sy <= r.y2) return { tipo: "trecho", idx: r.idx };
  }
  return null;
}
function pickGripAt(sx, sy) {
  const lista = (S.picks && S.picks.grips) || [];
  let melhor = null, melhorD = 9;
  for (const g of lista) {
    const d = Math.hypot(g.x - sx, g.y - sy);
    if (d <= melhorD) { melhorD = d; melhor = g; }
  }
  return melhor;
}
function pontoEmPoligonoTela(sx, sy, poly) {
  let dentro = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
    if (((yi > sy) !== (yj > sy)) &&
      (sx < ((xj - xi) * (sy - yi)) / ((yj - yi) || 1e-9) + xi)) dentro = !dentro;
  }
  return dentro;
}
export function primAcertaPonto(pr, sx, sy, tol, interior) {
  if (pr.t === "poly") {
    const pts = pr.pts || [];
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = w2s(pts[i][0], pts[i][1]), b = w2s(pts[i + 1][0], pts[i + 1][1]);
      if (distPontoSegmento(sx, sy, a[0], a[1], b[0], b[1]) <= tol) return true;
    }
    if (pr.closed && pts.length > 2) {
      const a = w2s(pts[pts.length - 1][0], pts[pts.length - 1][1]), b = w2s(pts[0][0], pts[0][1]);
      if (distPontoSegmento(sx, sy, a[0], a[1], b[0], b[1]) <= tol) return true;
    }
    if ((pr.fill || interior) && pr.closed && pts.length > 2) {
      const scr = pts.map((q) => w2s(q[0], q[1]));
      if (pontoEmPoligonoTela(sx, sy, scr)) return true;
    }
    return false;
  }
  if (pr.t === "hatch") {
    let dentro = false;
    for (const loop of pr.loops || []) {
      if (loop.length < 3) continue;
      const scr = loop.map((q) => w2s(q[0], q[1]));
      if (pontoEmPoligonoTela(sx, sy, scr)) dentro = !dentro;
    }
    return dentro;
  }
  if (pr.t === "circle") {
    const c = w2s(pr.c[0], pr.c[1]);
    const r = pr.r * S.view.scale;
    const d = Math.hypot(sx - c[0], sy - c[1]);
    if ((pr.fill || interior) && d <= r + tol) return true;
    return Math.abs(d - r) <= tol;
  }
  if (pr.t === "point") {
    const p = w2s(pr.p[0], pr.p[1]);
    return Math.hypot(sx - p[0], sy - p[1]) <= tol + 2;
  }
  if (pr.t === "text") {
    const box = bboxTextoScreen(pr);
    return sx >= box.x1 && sx <= box.x2 && sy >= box.y1 && sy <= box.y2;
  }
  return false;
}
export function pickEntidadeDxfAt(sx, sy) {
  if (!S.projeto || S.editor.mostrarDesenho === false) return null;
  const lista = (S.picks && S.picks.entidades) || [];
  const arr = listaDesenhoAtiva() || [];
  for (let pass = 0; pass < 2; pass++) {
    for (let i = lista.length - 1; i >= 0; i--) {
      const r = lista[i];
      if (sx < r.x1 || sx > r.x2 || sy < r.y1 || sy > r.y2) continue;
      const ent = arr[r.entIdx];
      if (!ent || ent.vinculoProjeto) continue;
      const temTexto = (ent.prims || []).some((pr) => pr.t === "text");
      if ((pass === 0) !== temTexto) continue;
      const interior = ent.tipo === "INSERT";
      for (const pr of ent.prims || []) {
        if (pass === 0 && pr.t !== "text") continue;
        if (primAcertaPonto(pr, sx, sy, 6, interior)) return { tipo: "dxf", escopo: "desenho", entIdx: r.entIdx };
      }
    }
  }
  return null;
}
function clonarEntidade(ent) { return typeof structuredClone === "function" ? structuredClone(ent) : JSON.parse(JSON.stringify(ent)); }
function transladarEntidade(ent, dx, dy) {
  for (const pr of ent.prims || []) {
    if (pr.t === "poly") for (const q of pr.pts || []) { q[0] += dx; q[1] += dy; }
    else if (pr.t === "circle") { pr.c[0] += dx; pr.c[1] += dy; }
    else if (pr.t === "point" || pr.t === "text") { pr.p[0] += dx; pr.p[1] += dy; }
    else if (pr.t === "hatch") {
      for (const loop of pr.loops || []) for (const q of loop) { q[0] += dx; q[1] += dy; }
      for (const pl of pr.lines || []) { pl.base[0] += dx; pl.base[1] += dy; }
    }
  }
  if (Array.isArray(ent.insercao)) { ent.insercao[0] += dx; ent.insercao[1] += dy; }
  return ent;
}
function substituirEntidadeDxf(escopo, entIdx, novo) {
  if (escopo !== "desenho" || !S.projeto) return false;
  const arr = listaDesenhoAtiva() || [];
  if (entIdx < 0 || entIdx >= arr.length) return false;
  arr[entIdx] = novo;
  S.projeto._desenhoRev = (S.projeto._desenhoRev || 0) + 1;
  return true;
}
function aplicarGripEntidade(orig, grip, alvo) {
  const novo = clonarEntidade(orig);
  const pr = (novo.prims || [])[grip.primIdx];
  if (!pr) return transladarEntidade(novo, alvo[0] - grip.wx, alvo[1] - grip.wy);
  if (grip.kind === "vert" && pr.t === "poly" && pr.pts && pr.pts[grip.ptIdx]) {
    pr.pts[grip.ptIdx] = [Math.round(alvo[0] * 100) / 100, Math.round(alvo[1] * 100) / 100];
  } else if (grip.kind === "center" && pr.t === "circle") {
    pr.c = [Math.round(alvo[0] * 100) / 100, Math.round(alvo[1] * 100) / 100];
  } else if (grip.kind === "radius" && pr.t === "circle") {
    pr.r = Math.max(0.01, Math.round(Math.hypot(alvo[0] - pr.c[0], alvo[1] - pr.c[1]) * 100) / 100);
  } else if ((grip.kind === "text" || grip.kind === "point") && (pr.t === "text" || pr.t === "point")) {
    pr.p = [Math.round(alvo[0] * 100) / 100, Math.round(alvo[1] * 100) / 100];
  } else {
    return transladarEntidade(novo, alvo[0] - grip.wx, alvo[1] - grip.wy);
  }
  return novo;
}

function pick(sx, sy) {
  const txt = pickTextoAt(sx, sy);
  if (txt) return { tipo: "texto", idx: txt.idx };
  const anDxf = pickAnotacaoDxfAt(sx, sy);
  if (anDxf) return anDxf;
  let melhor = null, melhorD = Infinity;
  for (const p of S.picks.postes) {
    const d = Math.hypot(p.x - sx, p.y - sy);
    const lim = p.r || 11;
    if (d <= lim && d < melhorD) { melhorD = d; melhor = { tipo: "poste", numero: p.numero }; }
  }
  for (const r of S.picks.removidos || []) {
    const d = Math.hypot(r.x - sx, r.y - sy);
    if (d <= (r.r || 11) && d < melhorD) { melhorD = d; melhor = { tipo: "posteRemovido", numero: r.numero }; }
  }
  if (melhor) return melhor;
  for (const a of S.picks.anotacoes || []) {
    if (sx >= a.x1 && sx <= a.x2 && sy >= a.y1 && sy <= a.y2) return { tipo: "poste", numero: a.numero };
  }
  const anCabo = pickAnotCaboAt(sx, sy);
  if (anCabo) return anCabo;
  melhorD = 7.5;
  for (const c of S.picks.cabos) {
    const d = distPontoSegmento(sx, sy, c.x1, c.y1, c.x2, c.y2);
    if (d < melhorD) { melhorD = d; melhor = { tipo: "trecho", idx: c.idx }; }
  }
  if (melhor) return melhor;
  return pickEntidadeDxfAt(sx, sy);
}
function pickAnotacao(sx, sy) {
  const lista = S.picks.anotacoes || [];
  for (let i = lista.length - 1; i >= 0; i--) {
    const a = lista[i];
    if (sx >= a.x1 && sx <= a.x2 && sy >= a.y1 && sy <= a.y2) return a;
  }
  let melhor = null, melhorD = 30;
  for (const p of S.picks.postes || []) {
    const d = Math.hypot(p.x - sx, p.y - sy);
    if (d < melhorD) { melhorD = d; melhor = p; }
  }
  return melhor ? { numero: melhor.numero, cx: melhor.x, cy: melhor.y, fallback: true } : null;
}
function posMouse(ev) {
  const rect = $("#epCanvas").getBoundingClientRect();
  return [ev.clientX - rect.left, ev.clientY - rect.top];
}
function agendarDraw() {
  if (S.raf) return;
  S.raf = requestAnimationFrame(() => { S.raf = null; draw(); });
}

function cursorFerramenta() {
  const f = S.editor.ferramenta;
  if (f === "poste" || f === "cabo-mt" || f === "cabo-bt" || f === "dividir" || f === "aparar" || f === "estender" || FERRAMENTAS_DESENHO.has(f)) return "crosshair";
  if (f === "texto") return "text";
  if (f === "mover" || f === "anotacao") return "move";
  return "grab";
}
function pontoEmRect(x, y, r) {
  return x >= Math.min(r.x1, r.x2) && x <= Math.max(r.x1, r.x2) && y >= Math.min(r.y1, r.y2) && y <= Math.max(r.y1, r.y2);
}
function segInterceptaRect(x1, y1, x2, y2, r) {
  if (pontoEmRect(x1, y1, r) || pontoEmRect(x2, y2, r)) return true;
  const X1 = Math.min(r.x1, r.x2), X2 = Math.max(r.x1, r.x2);
  const Y1 = Math.min(r.y1, r.y2), Y2 = Math.max(r.y1, r.y2);
  const segs = [[X1, Y1, X2, Y1], [X2, Y1, X2, Y2], [X2, Y2, X1, Y2], [X1, Y2, X1, Y1]];
  for (const [sx1, sy1, sx2, sy2] of segs) {
    if (segInterceptaSeg(x1, y1, x2, y2, sx1, sy1, sx2, sy2)) return true;
  }
  return false;
}
function segInterceptaSeg(x1, y1, x2, y2, x3, y3, x4, y4) {
  const d = (x2 - x1) * (y4 - y3) - (y2 - y1) * (x4 - x3);
  if (Math.abs(d) < 1e-9) return false;
  const t = ((x3 - x1) * (y4 - y3) - (y3 - y1) * (x4 - x3)) / d;
  const u = ((x3 - x1) * (y2 - y1) - (y3 - y1) * (x2 - x1)) / d;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}
function selecionarPorArea(m) {
  if (!S.projeto) return;
  const contencao = m.x2 >= m.x1;
  const itens = m.aditivo ? new Map(itensSelecionados().map((it) => [chaveItem(it), it])) : new Map();
  for (const p of S.projeto.postes) {
    const sp = w2s(p.x, p.y);
    if (pontoEmRect(sp[0], sp[1], m)) itens.set(editor.chavePoste(p.numero), { tipo: "poste", numero: p.numero });
  }
  for (let i = 0; i < S.projeto.trechos.length; i++) {
    const pts = pontosTrecho(S.projeto.trechos[i]);
    if (!pts) continue;
    const a = w2s(pts[0][0], pts[0][1]), b = w2s(pts[1][0], pts[1][1]);
    const dentro = pontoEmRect(a[0], a[1], m) && pontoEmRect(b[0], b[1], m);
    const pega = contencao ? dentro : segInterceptaRect(a[0], a[1], b[0], b[1], m);
    if (pega) itens.set(editor.chaveTrecho(i), { tipo: "trecho", idx: i });
  }
  definirSelecao(Array.from(itens.values()), null);
}

function iniciarArrastoAnotacaoPoste(pp, mundo) {
  if (!pp) return;
  const ed = S.editor;
  editor.iniciarTransacao();
  let centro = null, offset0 = null;
  if (pp.anotacaoOriginal) {
    // Preserva o desenho original da anotacao: apenas translada por anotacaoOffset.
    if (!Array.isArray(pp.anotacaoPos) || pp.anotacaoPos.length !== 2) {
      if (!Array.isArray(pp.anotacaoPos) || !Number.isFinite(Number(pp.anotacaoPos[0]))) pp.anotacaoPos = [pp.x, pp.y];
    }
    if (!Array.isArray(pp.anotacaoOffset) || pp.anotacaoOffset.length !== 2) pp.anotacaoOffset = [0, 0];
    centro = [Number(pp.anotacaoPos[0]), Number(pp.anotacaoPos[1])];
    offset0 = [Number(pp.anotacaoOffset[0]) || 0, Number(pp.anotacaoOffset[1]) || 0];
  } else {
    const bl = geometriaBlocoPoste(pp);
    const bb = (bl && bl.bbox) || [-2, -1.75, 2, 1.75];
    const an = anotacaoPoste(pp, {
      x: pp.x, y: pp.y, rotacao: pp.rotacao || 0,
      semiLargura: (bb[2] - bb[0]) / 2, semiAltura: (bb[3] - bb[1]) / 2,
      pos: pp.anotacaoPos || null, escala: pp.escalaAnotacao || 1,
    });
    centro = an.centro || pp.anotacaoPos || [pp.x, pp.y];
  }
  ed.arrastandoAnot = {
    numero: pp.numero, snapBase: ed.transacao.antes,
    centro0: [centro[0], centro[1]], offset0, inicioMundo: mundo, moveu: false,
  };
  ed.selecionados = new Set([editor.chavePoste(pp.numero)]);
  ed.dxfSel = null;
  S.selecionado = { tipo: "poste", numero: pp.numero };
  atualizarSelecaoListas(); renderSelectionBar();
  const cv = $("#epCanvas"); if (cv) cv.style.cursor = "move";
  draw();
}
function iniciarArrastoAnotacaoCabo(idx, mundo) {
  const t = acharTrecho(idx);
  if (!t) return;
  const ed = S.editor;
  editor.iniciarTransacao();
  let ancora = Array.isArray(t.anotacaoPos) && Number.isFinite(Number(t.anotacaoPos[0]))
    ? [Number(t.anotacaoPos[0]), Number(t.anotacaoPos[1])] : null;
  let offset0 = null;
  if (t.anotacaoOriginal) {
    if (!ancora) {
      const pts = pontosTrecho(t);
      const info = contextoAnotacoesCabos(S.projeto.trechos).get(t) || { indice: 0, totalMt: 0, totalBt: 0, mostrarMetragem: true };
      const an = pts ? anotacaoCabo(t, { ini: pts[0], fim: pts[1], indice: info.indice, totalMt: info.totalMt, totalBt: info.totalBt, mostrarMetragem: info.mostrarMetragem, escala: t.escalaAnotacao || 1 }) : null;
      if (an && an.ancora) ancora = [an.ancora[0], an.ancora[1]];
      else if (pts) ancora = [(pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2];
    }
    if (!Array.isArray(t.anotacaoOffset) || t.anotacaoOffset.length !== 2) t.anotacaoOffset = [0, 0];
    offset0 = [Number(t.anotacaoOffset[0]) || 0, Number(t.anotacaoOffset[1]) || 0];
  } else if (!ancora) {
    const pts = pontosTrecho(t);
    const info = contextoAnotacoesCabos(S.projeto.trechos).get(t) || { indice: 0, totalMt: 0, totalBt: 0, mostrarMetragem: true };
    const an = pts ? anotacaoCabo(t, { ini: pts[0], fim: pts[1], indice: info.indice, totalMt: info.totalMt, totalBt: info.totalBt, mostrarMetragem: info.mostrarMetragem, escala: t.escalaAnotacao || 1 }) : null;
    if (an && an.ancora) ancora = [an.ancora[0], an.ancora[1]];
    else if (pts) ancora = [(pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2];
  }
  if (ancora) t.anotacaoPos = ancora;
  ed.arrastandoAnotCabo = {
    idx, snapBase: ed.transacao.antes, ancora0: ancora ? [ancora[0], ancora[1]] : [0, 0],
    offset0, inicioMundo: mundo, moveu: false,
  };
  ed.selecionados = new Set([editor.chaveTrecho(idx)]);
  ed.dxfSel = null;
  S.selecionado = { tipo: "trecho", idx };
  atualizarSelecaoListas(); renderSelectionBar();
  const cv = $("#epCanvas"); if (cv) cv.style.cursor = "move";
  draw();
}

function ligarCanvas() {
  const cv = $("#epCanvas");
  cv.addEventListener("mousedown", (ev) => {
    const [mx, my] = posMouse(ev);
    if (ev.button === 1 || (ev.button === 0 && S.editor.espaco)) {
      ev.preventDefault();
      S.editor.arrastandoView = { mx, my, ox: S.view.ox, oy: S.view.oy, moved: false };
      cv.classList.add("grabbing");
      return;
    }
    if (ev.button !== 0) return;
    if (S.rot.ativo) { ev.preventDefault(); confirmarRotacao(); return; }
    if (!S.projeto) return;
    const ed = S.editor;
    const mundo = s2w(mx, my);
    if (ed.dxfSel) {
      const grip = pickGripAt(mx, my);
      if (grip) {
        const ent = (listaDesenhoAtiva() || [])[grip.entIdx];
        if (ent) {
          editor.iniciarTransacao();
          ed.arrastandoDxf = { escopo: grip.escopo, entIdx: grip.entIdx, orig: clonarEntidade(ent), inicioMundo: mundo, grip, moveu: false };
          ed.dxfSel = { escopo: grip.escopo, entIdx: grip.entIdx };
          ed.selecionados = new Set(); ed.textoSelecionado = null; S.selecionado = null;
          atualizarSelecaoListas(); renderSelectionBar();
          cv.style.cursor = "move"; draw(); return;
        }
      }
    }
    const hit = pick(mx, my);
    const f = ed.ferramenta;

    if (f === "texto") {
      const sp = editor.snapMundo(mundo);
      modaisApi?.abrirModalTexto(null, [sp.x, sp.y]);
      return;
    }
    if (ehFerramentaDesenho(f)) {
      const pt = pontoSnapDesenho(mundo);
      const pd = ed.pendenteDesenho;
      const cor = ed.corDesenho || 7;
      if (!pd || pd.tipo !== f) {
        ed.pendenteDesenho = { tipo: f, pontos: [pt] };
        ed.dxfSel = null; ed.textoSelecionado = null;
        renderSelectionBar(); draw();
        return;
      }
      const pts = pd.pontos || [];
      if (f === "linha") {
        const a = pts[0];
        if (Math.hypot(pt[0] - a[0], pt[1] - a[1]) < 1e-6) { ed.pendenteDesenho = null; draw(); return; }
        ed.pendenteDesenho = { tipo: "linha", pontos: [pt] };
        editor.executar("Desenhar linha", () => editor.adicionarEntidadeDesenho(
          editor.criarEntidadeLinha(a, pt, cor)
        ), editorCtx);
        draw();
        return;
      }
      if (f === "polilinha") {
        const ult = pts[pts.length - 1];
        if (Math.hypot(pt[0] - ult[0], pt[1] - ult[1]) <= 1e-6) { finalizarPolilinhaDesenho(); return; }
        pts.push(pt);
        draw();
        return;
      }
      if (f === "retangulo") {
        const a = pts[0];
        if (Math.abs(pt[0] - a[0]) < 0.01 || Math.abs(pt[1] - a[1]) < 0.01) {
          toast.info("Retângulo", "Defina largura e altura diferentes de zero.");
          return;
        }
        ed.pendenteDesenho = null;
        editor.executar("Desenhar retângulo", () => editor.adicionarEntidadeDesenho(
          editor.criarEntidadeRetangulo(a, pt, cor)
        ), editorCtx);
        draw();
        return;
      }
      if (f === "circulo") {
        const centro = pts[0];
        const raio = Math.hypot(pt[0] - centro[0], pt[1] - centro[1]);
        if (raio < 0.01) { toast.info("Círculo", "Afastar o cursor para definir o raio."); return; }
        ed.pendenteDesenho = null;
        editor.executar("Desenhar círculo", () => editor.adicionarEntidadeDesenho(
          editor.criarEntidadeCirculo(centro, raio, cor)
        ), editorCtx);
        draw();
        return;
      }
      if (f === "arco") {
        const centro = pts[0];
        if (pts.length === 1) {
          const raio = Math.hypot(pt[0] - centro[0], pt[1] - centro[1]);
          if (raio < 0.01) { toast.info("Arco", "Afastar o cursor para definir o raio."); return; }
          pd.raio = raio;
          pd.a0 = Math.atan2(pt[1] - centro[1], pt[0] - centro[0]) * 180 / Math.PI;
          pd.pontos.push(pt);
          draw();
          return;
        }
        const raio = pd.raio || Math.hypot(pts[1][0] - centro[0], pts[1][1] - centro[1]);
        const a1 = Math.atan2(pt[1] - centro[1], pt[0] - centro[0]) * 180 / Math.PI;
        ed.pendenteDesenho = null;
        editor.executar("Desenhar arco", () => editor.adicionarEntidadeDesenho(
          editor.criarEntidadeArco(centro, raio, pd.a0 || 0, a1, cor)
        ), editorCtx);
        draw();
        return;
      }
    }
    if ((f === "select" || f === "mover") && !ev.ctrlKey && !ev.metaKey) {
      if (ed.textoSelecionado != null) {
        const handles = (S.picks && S.picks.textoHandles) || [];
        let hitH = null;
        for (const h of handles) {
          if (h.idx === ed.textoSelecionado && Math.hypot(h.x - mx, h.y - my) <= 10) { hitH = h; break; }
        }
        if (hitH) {
          const txh = S.projeto.textos[ed.textoSelecionado];
          if (txh) {
            ed.dxfSel = null; ed.selecionados = new Set(); S.selecionado = null;
            editor.iniciarTransacao();
            ed.textoDrag = {
              mode: "largura", idx: ed.textoSelecionado, edge: hitH.edge,
              snapBase: ed.transacao.antes, inicioMundo: mundo, moveu: false,
            };
            atualizarSelecaoListas(); renderSelectionBar();
            const cvh = $("#epCanvas"); if (cvh) cvh.style.cursor = "ew-resize";
            draw();
            return;
          }
        }
      }
      const txtHit = pickTextoAt(mx, my);
      if (txtHit) {
        const tx = S.projeto.textos[txtHit.idx];
        if (tx) {
          ed.dxfSel = null;
          ed.selecionados = new Set();
          S.selecionado = null;
          ed.textoSelecionado = txtHit.idx;
          selecionarAbaSidebar("detalhes");
          editor.iniciarTransacao();
          ed.textoDrag = { mode: "mover", idx: txtHit.idx, snapBase: ed.transacao.antes, x0: tx.x, y0: tx.y, inicioMundo: mundo, moveu: false };
          atualizarSelecaoListas(); renderSelectionBar(); renderDetalhes();
          draw();
          return;
        }
      }
    }
    const dxfAn = pickAnotacaoDxfAt(mx, my);
    const blocoHit = (dxfAn && dxfAn.tipo === "trecho") ? null : pickBlocoPosteAt(mx, my);
    const anDirectHit = (f === "select" || f === "mover") && !ev.ctrlKey && !ev.metaKey && pickAnotacaoDireta(mx, my) && !blocoHit;
    const anDxfHit = (f === "select" || f === "mover") && !ev.ctrlKey && !ev.metaKey && dxfAn && !blocoHit;
    if (f === "anotacao" || ((f === "select" || f === "mover") && ev.altKey && dxfAn) || anDxfHit || anDirectHit) {
      if (dxfAn && (f === "anotacao" || ev.altKey || anDxfHit)) {
        if (dxfAn.tipo === "trecho") { iniciarArrastoAnotacaoCabo(dxfAn.idx, mundo); return; }
        if (dxfAn.tipo === "poste") { iniciarArrastoAnotacaoPoste(acharPoste(dxfAn.numero), mundo); return; }
      }
      const hitAn = f === "anotacao" ? pickAnotacao(mx, my) : (anDirectHit || pickAnotacao(mx, my));
      if (!hitAn) { toast.info("Anotação", "Clique na bolha/texto ou perto do poste para mover a anotação."); return; }
      iniciarArrastoAnotacaoPoste(acharPoste(hitAn.numero), mundo);
      return;
    }
    if (f === "poste") {
      const sp = editor.snapMundo(mundo);
      editor.executar("Criar poste", () => {
        const p = editor.criarPosteEditor(sp.x, sp.y);
        if (p) { ed.selecionados = new Set([editor.chavePoste(p.numero)]); S.selecionado = { tipo: "poste", numero: p.numero }; }
      }, editorCtx);
      toast.success("Poste criado", "P" + (S.selecionado ? S.selecionado.numero : "?" ) + " · duplo clique para editar");
      return;
    }
    if (f === "cabo-mt" || f === "cabo-bt") {
      if (!hit || hit.tipo !== "poste") { toast.info("Cabo", "Clique em um poste para iniciar."); return; }
      const rede = f === "cabo-mt" ? "MT" : "BT";
      if (!ed.pendenteCabo) {
        ed.pendenteCabo = { rede, numero: hit.numero };
        if ($("#epHud")) $("#epHud").textContent = `Cabo ${rede}: P${hit.numero} → clique no poste de destino (Esc cancela)`;
        draw();
        return;
      }
      const prim = ed.pendenteCabo.numero;
      ed.pendenteCabo = null;
      if (prim === hit.numero) { toast.info("Cabo", "Escolha outro poste."); draw(); return; }
      editor.executar(`Criar cabo ${rede} P${prim}-P${hit.numero}`, () => {
        const t = editor.criarCaboEditor(rede, prim, hit.numero);
        if (t) {
          const idx = S.projeto.trechos.length - 1;
          ed.selecionados = new Set([editor.chaveTrecho(idx)]);
          S.selecionado = { tipo: "trecho", idx };
        }
      }, editorCtx);
      if (S.selecionado && S.selecionado.tipo === "trecho") abrirDetalhesLateral("trecho", S.selecionado.idx);
      return;
    }
    if (f === "dividir") {
      if (!hit || hit.tipo !== "trecho") { toast.info("Dividir", "Clique em um cabo."); return; }
      const idx = hit.idx;
      const idAntes = acharTrecho(idx)?.id || "";
      const r = editor.executar("Dividir cabo " + idAntes, () => editor.dividirTrecho(idx, mundo), editorCtx);
      if (r && r.poste) { ed.selecionados = new Set([editor.chavePoste(r.poste.numero)]); S.selecionado = { tipo: "poste", numero: r.poste.numero }; afterEditor(); toast.success("Cabo dividido", "Novo poste " + r.poste.id); }
      return;
    }
    if (f === "aparar" || f === "estender") {
      if (!hit || hit.tipo !== "trecho") { toast.info(f === "aparar" ? "Aparar" : "Estender", "Clique em um cabo."); return; }
      const idx = hit.idx;
      const id = acharTrecho(idx)?.id || "";
      const ok = editor.executar((f === "aparar" ? "Aparar cabo " : "Estender cabo ") + id, () => (
        f === "aparar" ? editor.apararTrecho(idx, mundo) : editor.estenderTrecho(idx, mundo)
      ), editorCtx);
      if (ok) toast.success(f === "aparar" ? "Cabo aparado" : "Cabo estendido", id);
      else toast.warning(f === "aparar" ? "Aparar" : "Estender", "Não encontrei interseção ou poste à frente desse cabo.");
      return;
    }

    // ferramenta selecionar / mover
    if (hit && hit.tipo === "posteRemovido" && !(ev.ctrlKey || ev.metaKey)) {
      const pp = acharPoste(hit.numero);
      if (!pp) return;
      const ang = ((pp.rotacao || 0) + 90) * Math.PI / 180;
      const pos0 = Array.isArray(pp.blocoRemovidoPos) ? [pp.blocoRemovidoPos[0], pp.blocoRemovidoPos[1]]
        : [pp.x + 1.2 * Math.cos(ang), pp.y + 1.2 * Math.sin(ang)];
      editor.iniciarTransacao();
      ed.arrastandoRemovido = { numero: pp.numero, snapBase: ed.transacao.antes, pos0, inicioMundo: mundo, moveu: false };
      ed.textoSelecionado = null;
      cv.style.cursor = "move";
      draw();
      return;
    }
    if (hit && hit.tipo === "poste" && !(ev.ctrlKey || ev.metaKey)) {
      const key = editor.chavePoste(hit.numero);
      if (!ed.selecionados.has(key) || ed.selecionados.size === 0) {
        ed.selecionados = new Set([key]);
      }
      S.selecionado = { tipo: "poste", numero: hit.numero };
      atualizarSelecaoListas(); renderSelectionBar();
      const numeros = [];
      for (const k of ed.selecionados) if (k.startsWith("poste:")) numeros.push(Number(k.slice(6)));
      if (!numeros.includes(hit.numero)) numeros.push(hit.numero);
      editor.iniciarTransacao();
      S.selecionado = { tipo: "poste", numero: hit.numero };
      ed.arrastando = {
        numeros, snapBase: ed.transacao.antes, pos0: [0, 0], inicioMundo: mundo, moveu: false,
      };
      const prim = acharPoste(hit.numero);
      if (prim) ed.arrastando.pos0 = [prim.x, prim.y];
      cv.style.cursor = "move";
      draw();
      return;
    }
    if (ev.ctrlKey || ev.metaKey) {
      if (hit && hit.tipo === "poste") selecionarPoste(hit.numero, false, ev);
      else if (hit && hit.tipo === "trecho") selecionarTrecho(hit.idx, false, ev);
      return;
    }
    if (hit && hit.tipo === "dxf") {
      const ent = (listaDesenhoAtiva() || [])[hit.entIdx];
      if (!ent) return;
      ed.selecionados = new Set(); ed.textoSelecionado = null; ed.marquee = null;
      ed.dxfSel = { escopo: "desenho", entIdx: hit.entIdx };
      S.selecionado = null; S.hover = null;
      selecionarAbaSidebar("detalhes");
      atualizarSelecaoListas(); renderSelectionBar(); renderDetalhes(); atualizarToolbarEditor();
      editor.iniciarTransacao();
      ed.arrastandoDxf = { escopo: "desenho", entIdx: hit.entIdx, orig: clonarEntidade(ent), inicioMundo: mundo, grip: null, moveu: false };
      draw();
      return;
    }
    if (hit && hit.tipo === "trecho") {
      selecionarTrecho(hit.idx, false, ev);
      return;
    }
    // area vazia: caixa de selecao
    ed.dxfSel = null;
    ed.marquee = { x1: mx, y1: my, x2: mx, y2: my, aditivo: ev.ctrlKey || ev.metaKey || ev.shiftKey, moveu: false };
  });

  cv.addEventListener("mousemove", (ev) => {
    const [mx, my] = posMouse(ev);
    const mundo = s2w(mx, my);
    S.editor.mouseMundo = [mundo[0], mundo[1]];
    S.editor.mouseScreen = [mx, my];
    atualizarStatusCoord(mundo);
    if (S.editor.arrastandoView) {
      const d = S.editor.arrastandoView;
      const dx = mx - d.mx, dy = my - d.my;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) d.moved = true;
      S.view.ox = d.ox + dx; S.view.oy = d.oy + dy;
      agendarDraw();
      return;
    }
    if (S.editor.arrastandoDxf) {
      const a = S.editor.arrastandoDxf;
      const sp = ev.altKey ? { x: mundo[0], y: mundo[1] } : editor.snapMundo(mundo);
      const dx = sp.x - a.inicioMundo[0], dy = sp.y - a.inicioMundo[1];
      let novo;
      if (a.grip) novo = aplicarGripEntidade(a.orig, a.grip, [a.grip.wx + dx, a.grip.wy + dy]);
      else novo = transladarEntidade(clonarEntidade(a.orig), dx, dy);
      substituirEntidadeDxf(a.escopo, a.entIdx, novo);
      if (Math.hypot(dx, dy) > 1e-6) a.moveu = true;
      if ($("#epHud")) $("#epHud").textContent = `${a.grip ? "Editar" : "Mover"} ${novo.tipo || "elemento"} (${novo.camada || "0"}) — Δ ${dx.toFixed(2)}, ${dy.toFixed(2)} m`;
      agendarDraw();
      return;
    }
    if (S.rot.ativo) {
      if (S.rot.modo === "poste") {
        const p = acharPoste(S.rot.numero);
        if (p) {
          const dx = mundo[0] - p.x, dy = mundo[1] - p.y;
          if (Math.hypot(dx, dy) > 1e-6) {
            const ang = (Math.atan2(dy, dx) * 180) / Math.PI;
            if (S.rot.offset === null) S.rot.offset = S.rot.original - ang;
            definirRotacaoPoste(ang + S.rot.offset);
          }
        }
      } else if (S.rot.pivot) {
        const dx = mundo[0] - S.rot.pivot[0], dy = mundo[1] - S.rot.pivot[1];
        if (Math.hypot(dx, dy) > 1e-6) {
          const ang = (Math.atan2(dy, dx) * 180) / Math.PI;
          if (S.rot.ang0 == null) S.rot.ang0 = ang;
          S.rot.deltaMouse = ang - S.rot.ang0;
          aplicarDeltaRotacao(S.rot.deltaMouse + (S.rot.ajuste || 0));
        }
      }
      return;
    }
    if (S.editor.textoDrag) {
      const a = S.editor.textoDrag;
      const tx = (S.projeto.textos || [])[a.idx];
      if (!tx) return;
      if (a.mode === "largura") {
        const loc = mundoParaLocal(tx, mundo[0], mundo[1]);
        const box = caixaTexto(tx);
        let nova = box.ha === "center" ? Math.abs(loc[0]) * 2 : box.ha === "right" ? -loc[0] : loc[0];
        nova = Math.max(0.2, Math.round(nova * 100) / 100);
        tx.largura = nova;
        a.moveu = true;
        sincronizarPainelTexto(true);
        if ($("#epHud")) $("#epHud").textContent = `Caixa do texto: ${nova.toFixed(2)} m`;
        agendarDraw();
        return;
      }
      const dx = mundo[0] - a.inicioMundo[0], dy = mundo[1] - a.inicioMundo[1];
      tx.x = Math.round((a.x0 + dx) * 100) / 100;
      tx.y = Math.round((a.y0 + dy) * 100) / 100;
      if (Math.hypot(dx, dy) > 1e-6) a.moveu = true;
      if ($("#epHud")) $("#epHud").textContent = `Mover texto · Δ ${dx.toFixed(2)}, ${dy.toFixed(2)} m`;
      agendarDraw();
      return;
    }
    if (S.editor.arrastandoRemovido) {
      const a = S.editor.arrastandoRemovido;
      const pp = acharPoste(a.numero);
      if (!pp) return;
      const dx = mundo[0] - a.inicioMundo[0], dy = mundo[1] - a.inicioMundo[1];
      pp.blocoRemovidoPos = [Math.round((a.pos0[0] + dx) * 100) / 100, Math.round((a.pos0[1] + dy) * 100) / 100];
      if (Math.hypot(dx, dy) > 1e-6) a.moveu = true;
      if ($("#epHud")) $("#epHud").textContent = `Mover bloco removido P${a.numero} · Δ ${dx.toFixed(2)}, ${dy.toFixed(2)} m`;
      agendarDraw();
      return;
    }
    if (S.editor.arrastandoAnotCabo) {
      const a = S.editor.arrastandoAnotCabo;
      const t = acharTrecho(a.idx);
      if (!t) return;
      const dx = mundo[0] - a.inicioMundo[0], dy = mundo[1] - a.inicioMundo[1];
      t.anotacaoPos = [Math.round((a.ancora0[0] + dx) * 100) / 100, Math.round((a.ancora0[1] + dy) * 100) / 100];
      if (a.offset0) t.anotacaoOffset = [Math.round((a.offset0[0] + dx) * 100) / 100, Math.round((a.offset0[1] + dy) * 100) / 100];
      if (Math.hypot(dx, dy) > 1e-6) a.moveu = true;
      if ($("#epHud")) $("#epHud").textContent = `Mover anotação do cabo ${t.id} — Δ ${dx.toFixed(2)}, ${dy.toFixed(2)} m`;
      agendarDraw();
      return;
    }
    if (S.editor.arrastandoAnot) {
      const a = S.editor.arrastandoAnot;
      const pp = acharPoste(a.numero);
      if (!pp) return;
      const dx = mundo[0] - a.inicioMundo[0], dy = mundo[1] - a.inicioMundo[1];
      pp.anotacaoPos = [Math.round((a.centro0[0] + dx) * 100) / 100, Math.round((a.centro0[1] + dy) * 100) / 100];
      if (a.offset0) pp.anotacaoOffset = [Math.round((a.offset0[0] + dx) * 100) / 100, Math.round((a.offset0[1] + dy) * 100) / 100];
      if (Math.hypot(dx, dy) > 1e-6) a.moveu = true;
      if ($("#epHud")) $("#epHud").textContent = `Mover anotação P${a.numero} · Δ ${dx.toFixed(2)}, ${dy.toFixed(2)} m`;
      agendarDraw();
      return;
    }
    if (S.editor.arrastando) {
      const a = S.editor.arrastando;
      let dx = mundo[0] - a.inicioMundo[0], dy = mundo[1] - a.inicioMundo[1];
      if (S.editor.orto) {
        if (Math.abs(dx) >= Math.abs(dy)) dy = 0; else dx = 0;
      }
      const alvo = [a.pos0[0] + dx, a.pos0[1] + dy];
      const sp = editor.snapMundo(alvo, {
        excluirPostes: new Set(a.numeros), semSnap: ev.altKey, usarGrade: !ev.altKey,
      });
      const fdx = sp.x - a.pos0[0], fdy = sp.y - a.pos0[1];
      if (Math.hypot(fdx, fdy) > 1e-6) a.moveu = true;
      editor.moverPostesComBase(a.snapBase, a.numeros, fdx, fdy);
      a.delta = [fdx, fdy];
      if ($("#epHud")) {
        $("#epHud").textContent = `Mover ${a.numeros.length} poste(s) · Δ ${fdx.toFixed(2)}, ${fdy.toFixed(2)} m` + (sp.tipo ? ` · snap ${sp.tipo}` : "");
      }
      agendarDraw();
      return;
    }
    if (S.editor.marquee) {
      const m = S.editor.marquee;
      m.x2 = mx; m.y2 = my;
      if (Math.hypot(m.x2 - m.x1, m.y2 - m.y1) > 3) m.moveu = true;
      agendarDraw();
      return;
    }
    if (!S.projeto) return;
    const fAtual = S.editor.ferramenta;
    if (ehFerramentaDesenho(fAtual)) { agendarDraw(); return; }
    if (fAtual !== "select" && fAtual !== "mover") {
      if (fAtual === "poste" || fAtual === "cabo-mt" || fAtual === "cabo-bt") agendarDraw();
      return;
    }
    const h = pick(mx, my);
    const mudou = (h && (!S.hover || h.tipo !== S.hover.tipo || h.numero !== S.hover.numero || h.idx !== S.hover.idx)) || (!h && S.hover);
    // hover em texto livre
    const txtHover = !h ? pickTextoAt(mx, my) : null;
    if (txtHover) {
      S.hover = null;
      cv.style.cursor = "move";
      if ($("#epHud")) {
        const tx = S.projeto.textos[txtHover.idx];
        if (tx) $("#epHud").textContent = `Texto: ${String(tx.texto || "").slice(0, 40)} · arraste para mover · duplo clique edita`;
      }
      if (mudou || true) agendarDraw();
      return;
    }
    S.hover = h;
    if (h) {
      if (h.tipo === "posteRemovido") {
        if ($("#epHud")) $("#epHud").textContent = `Bloco removido P${h.numero} (substituição) · arraste para mover separadamente`;
        cv.style.cursor = "move";
      } else if (h.tipo === "poste") {
        const p = acharPoste(h.numero);
        if (p && $("#epHud")) {
          $("#epHud").textContent = `${p.id} · bloco CadSuite: ${p.blocoCadsuite || "—"} · ${p.operacao} ${p.codigoDescricao}`;
        }
      } else if (h.tipo === "dxf") {
        const ent = (listaDesenhoAtiva() || [])[h.entIdx];
        if (ent && $("#epHud")) {
          const ehB = ent.tipo === "INSERT" && ent.bloco;
          $("#epHud").textContent = ehB
            ? `Bloco ${ent.bloco} — camada ${ent.camada || "0"} — arraste para mover — Ctrl+E gira`
            : `${ent.tipo || "DXF"} — camada ${ent.camada || "0"} — arraste para mover — grips editam — Ctrl+E gira — duplo clique edita texto`;
        }
      } else {
        const t = acharTrecho(h.idx);
        if (t && $("#epHud")) $("#epHud").textContent = `${t.id} · ${t.rede} ${t.operacao} · ${t.descricao || t.condutor || "sem condutor"}`;
      }
    } else if ($("#epHud")) {
      $("#epHud").textContent = S.projeto ? "Prévia do projeto" : "Abra ou crie um projeto";
    }
    cv.style.cursor = S.editor.ferramenta === "select" ? (h ? (h.tipo === "dxf" ? "move" : "pointer") : cursorFerramenta()) : cursorFerramenta();
    if (mudou || S.editor.pendenteCabo) agendarDraw();
  });

  cv.addEventListener("mouseup", (ev) => {
    cv.classList.remove("grabbing");
    if (S.editor.arrastandoView) {
      S.editor.arrastandoView = null;
      cv.style.cursor = cursorFerramenta();
      return;
    }
    if (S.editor.arrastandoDxf) {
      const a = S.editor.arrastandoDxf;
      S.editor.arrastandoDxf = null;
      cv.style.cursor = cursorFerramenta();
      if (a.moveu) {
        editor.finalizarTransacao(a.grip ? "Editar elemento do desenho" : "Mover elemento do desenho", editorCtx);
        toast.success("Elemento atualizado", a.grip ? "Vértice/ponto editado" : "Posição alterada");
      } else {
        editor.cancelarTransacao(editorCtx);
        draw();
      }
      return;
    }
    if (S.rot.ativo) return;
    if (S.editor.textoDrag) {
      const a = S.editor.textoDrag;
      S.editor.textoDrag = null;
      cv.style.cursor = cursorFerramenta();
      if (a.moveu) {
        editor.finalizarTransacao(a.mode === "largura" ? "Redimensionar caixa do texto" : "Mover texto", editorCtx);
        toast.success(a.mode === "largura" ? "Caixa do texto ajustada" : "Texto movido", "");
      } else {
        editor.cancelarTransacao(editorCtx);
        S.editor.textoSelecionado = a.idx;
        draw();
      }
      return;
    }
    if (S.editor.arrastandoRemovido) {
      const a = S.editor.arrastandoRemovido;
      S.editor.arrastandoRemovido = null;
      cv.style.cursor = cursorFerramenta();
      if (a.moveu) {
        editor.finalizarTransacao(`Mover bloco removido P${a.numero}`, editorCtx);
        toast.success("Bloco removido movido", `P${a.numero}`);
      } else {
        editor.cancelarTransacao(editorCtx);
      }
      return;
    }
    if (S.editor.arrastandoAnotCabo) {
      const a = S.editor.arrastandoAnotCabo;
      S.editor.arrastandoAnotCabo = null;
      cv.style.cursor = cursorFerramenta();
      if (a.moveu) {
        editor.finalizarTransacao("Mover anotação do cabo", editorCtx);
        toast.success("Anotação do cabo movida", "");
      } else {
        editor.cancelarTransacao(editorCtx);
      }
      return;
    }
    if (S.editor.arrastandoAnot) {
      const a = S.editor.arrastandoAnot;
      S.editor.arrastandoAnot = null;
      cv.style.cursor = cursorFerramenta();
      if (a.moveu) {
        editor.finalizarTransacao(`Mover anotação P${a.numero}`, editorCtx);
        toast.success("Anotação movida", `P${a.numero}`);
      } else {
        editor.cancelarTransacao(editorCtx);
      }
      return;
    }
    if (S.editor.arrastando) {
      const a = S.editor.arrastando;
      S.editor.arrastando = null;
      cv.style.cursor = cursorFerramenta();
      if (a.moveu) {
        editor.finalizarTransacao(`Mover ${a.numeros.length} poste(s)`, editorCtx);
        toast.success("Postes movidos", `${a.numeros.length} poste(s) · Δ ${(a.delta ? a.delta[0] : 0).toFixed(2)}, ${(a.delta ? a.delta[1] : 0).toFixed(2)} m`);
      } else {
        editor.cancelarTransacao(editorCtx);
      }
      return;
    }
    if (S.editor.marquee) {
      const m = S.editor.marquee;
      S.editor.marquee = null;
      if (m.moveu) {
        selecionarPorArea(m);
        toast.info("Seleção", `${S.editor.selecionados.size} item(ns)`);
      } else if (!m.aditivo) {
        definirSelecao([], null);
      } else {
        draw();
      }
      return;
    }
  });

  cv.addEventListener("mouseleave", () => {
    S.editor.mouseScreen = null;
    atualizarStatusCoord(null);
    if (S.editor.arrastandoView) S.editor.arrastandoView = null;
    if (S.editor.arrastando) {
      S.editor.arrastando = null;
      editor.cancelarTransacao(editorCtx);
    }
    if (S.editor.arrastandoAnot) {
      S.editor.arrastandoAnot = null;
      editor.cancelarTransacao(editorCtx);
    }
    if (S.editor.arrastandoAnotCabo) {
      S.editor.arrastandoAnotCabo = null;
      editor.cancelarTransacao(editorCtx);
    }
    if (S.editor.arrastandoDxf) {
      S.editor.arrastandoDxf = null;
      editor.cancelarTransacao(editorCtx);
    }
    if (S.editor.arrastandoRemovido) {
      S.editor.arrastandoRemovido = null;
      editor.cancelarTransacao(editorCtx);
    }
    if (S.editor.textoDrag) {
      S.editor.textoDrag = null;
      editor.cancelarTransacao(editorCtx);
    }
    S.editor.marquee = null;
    if (!S.rot.ativo) cv.style.cursor = cursorFerramenta();
    S.hover = null;
    draw();
  });

  cv.addEventListener("wheel", (ev) => {
    ev.preventDefault();
    if (S.rot.ativo) {
      const passo = ev.shiftKey ? 1 : 5;
      const inc = ev.deltaY > 0 ? -passo : passo;
      if (S.rot.modo === "poste") {
        const p = acharPoste(S.rot.numero);
        if (p) definirRotacaoPoste((Number(p.rotacao) || 0) + inc);
      } else if (S.rot.modo === "dxf" || S.rot.modo === "texto") {
        S.rot.ajuste = (Number(S.rot.ajuste) || 0) + inc;
        aplicarDeltaRotacao((Number(S.rot.deltaMouse) || 0) + S.rot.ajuste);
      }
      return;
    }
    const [mx, my] = posMouse(ev);
    zoomEm(Math.exp(-ev.deltaY * 0.0014), mx, my);
  }, { passive: false });

  cv.addEventListener("dblclick", (ev) => {
    if (S.rot.ativo || !S.projeto) return;
    const [mx, my] = posMouse(ev);
    if (S.editor.ferramenta === "texto") return;
    if (ehFerramentaDesenho(S.editor.ferramenta)) {
      if (S.editor.ferramenta === "polilinha" && S.editor.pendenteDesenho) finalizarPolilinhaDesenho();
      else if (S.editor.ferramenta === "linha") { S.editor.pendenteDesenho = null; draw(); }
      return;
    }
    const txtHit = pickTextoAt(mx, my);
    if (txtHit) { S.editor.textoSelecionado = txtHit.idx; draw(); modaisApi?.abrirModalTexto(txtHit.idx); return; }
    const item = pick(mx, my);
    if (!item) return;
    if (item.tipo === "poste") { selecionarPoste(item.numero, false); abrirDetalhesLateral("poste", item.numero); }
    else if (item.tipo === "trecho") { selecionarTrecho(item.idx, false); abrirDetalhesLateral("trecho", item.idx); }
    else if (item.tipo === "dxf") {
      const ent = (listaDesenhoAtiva() || [])[item.entIdx];
      if (!ent) return;
      if (!(ent.prims || []).some((p) => p.t === "text")) { toast.info("Elemento", "Este elemento não possui texto editável."); return; }
      modaisApi?.abrirModalTextoDxf(ent, (novoTexto) => {
        const atual = (listaDesenhoAtiva() || [])[item.entIdx];
        if (!atual) return;
        const novo = clonarEntidade(atual);
        let primeiro = true;
        novo.prims = (novo.prims || []).map((pr) => {
          if (pr.t !== "text") return pr;
          if (primeiro) { primeiro = false; return { ...pr, txt: novoTexto }; }
          return null;
        }).filter(Boolean);
        editor.executar("Editar texto do desenho", () => { substituirEntidadeDxf("desenho", item.entIdx, novo); }, editorCtx);
        toast.success("Texto atualizado", "");
      });
    }
  });
}

/* ------------------------------------------------------------ rotacao ----- */
function limparEstadoRotacao() {
  S.rot = { ativo: false, modo: null, numero: null, original: 0, offset: null,
    escopo: null, entIdx: null, idx: null, origem: null, pivot: null, delta: 0, deltaMouse: 0, ajuste: 0, ang0: null };
}
function alvoParaRotacao() {
  const ed = S.editor;
  if (ed.dxfSel) {
    const ent = (listaDesenhoAtiva() || [])[ed.dxfSel.entIdx];
    if (ent) return { modo: "dxf", escopo: ed.dxfSel.escopo || "desenho", entIdx: ed.dxfSel.entIdx, obj: ent };
  }
  if (ed.textoSelecionado != null && S.projeto.textos && S.projeto.textos[ed.textoSelecionado]) {
    return { modo: "texto", idx: ed.textoSelecionado, obj: S.projeto.textos[ed.textoSelecionado] };
  }
  if (S.selecionado && S.selecionado.tipo === "poste") {
    const p = acharPoste(S.selecionado.numero);
    if (p) return { modo: "poste", numero: p.numero, obj: p };
  }
  return null;
}
function aplicarDeltaRotacao(delta) {
  if (!S.rot.ativo) return;
  const d = Number(delta) || 0;
  if (S.rot.modo === "dxf") {
    const novo = rotacionarEntidade(clonarEntidade(S.rot.origem), S.rot.pivot, d);
    substituirEntidadeDxf(S.rot.escopo || "desenho", S.rot.entIdx, novo);
    S.rot.delta = d;
  } else if (S.rot.modo === "texto") {
    const tx = (S.projeto.textos || [])[S.rot.idx];
    if (tx) {
      let r = ((S.rot.original || 0) + d) % 360;
      if (r < 0) r += 360;
      tx.rot = Math.round(r * 100) / 100;
    }
    S.rot.delta = d;
  }
  atualizarHudRotacao();
  renderSelectionBar();
  agendarDraw();
}
function iniciarRotacao() {
  if (!S.projeto) { toast.warning("Girar", "Analise o projeto antes de girar elementos."); return; }
  if (S.rot.ativo) return;
  const alvo = alvoParaRotacao();
  if (!alvo) {
    toast.warning("Girar", "Selecione um poste, um elemento do desenho ou um texto e pressione Ctrl+E.");
    return;
  }
  editor.iniciarTransacao();
  if (alvo.modo === "poste") {
    S.rot = { ativo: true, modo: "poste", numero: alvo.numero, original: Number(alvo.obj.rotacao) || 0, offset: null,
      delta: 0, deltaMouse: 0, ajuste: 0, ang0: null, pivot: null, origem: null, escopo: null, entIdx: null, idx: null };
  } else if (alvo.modo === "dxf") {
    S.rot = { ativo: true, modo: "dxf", escopo: alvo.escopo, entIdx: alvo.entIdx, origem: clonarEntidade(alvo.obj),
      pivot: pontoPivoEntidade(alvo.obj), delta: 0, deltaMouse: 0, ajuste: 0, ang0: null, numero: null, idx: null };
  } else {
    S.rot = { ativo: true, modo: "texto", idx: alvo.idx, original: Number(alvo.obj.rot) || 0,
      pivot: [Number(alvo.obj.x) || 0, Number(alvo.obj.y) || 0], delta: 0, deltaMouse: 0, ajuste: 0, ang0: null, numero: null, escopo: null, entIdx: null, origem: null };
  }
  $("#epRotateHud")?.classList.remove("hidden");
  $("#epCanvas").style.cursor = "crosshair";
  atualizarHudRotacao();
  draw();
}
function atualizarHudRotacao() {
  if (!S.rot.ativo) return;
  let nome = "", ang = 0;
  if (S.rot.modo === "poste") {
    const p = acharPoste(S.rot.numero);
    if (!p) return;
    nome = p.id; ang = Number(p.rotacao) || 0;
  } else if (S.rot.modo === "dxf") {
    const ent = (listaDesenhoAtiva() || [])[S.rot.entIdx];
    nome = ent && ent.tipo === "INSERT" && ent.bloco ? ("bloco " + ent.bloco) : ((ent && ent.tipo) || "elemento");
    ang = Number(S.rot.delta) || 0;
  } else if (S.rot.modo === "texto") {
    const tx = (S.projeto.textos || [])[S.rot.idx];
    nome = "texto"; ang = tx ? (Number(tx.rot) || 0) : 0;
  }
  if ($("#epRotateTitle")) $("#epRotateTitle").textContent = `Girando ${nome} — ${Math.round(ang * 10) / 10}°`;
  if ($("#epRotateText")) $("#epRotateText").textContent = "Mova o mouse para girar — roda do mouse ±5° (Shift ±1°) — Enter confirmar — Esc cancelar";
}
function definirRotacaoPoste(graus) {
  if (!S.rot.ativo) return;
  const p = acharPoste(S.rot.numero);
  if (!p) return;
  let r = graus % 360;
  if (r < 0) r += 360;
  p.rotacao = Math.round(r * 100) / 100;
  atualizarHudRotacao();
  renderSelectionBar();
  agendarDraw();
}
function cancelarRotacao() {
  if (!S.rot.ativo) return;
  if (S.rot.modo === "poste") {
    const p = acharPoste(S.rot.numero);
    if (p) p.rotacao = S.rot.original;
  }
  limparEstadoRotacao();
  $("#epRotateHud")?.classList.add("hidden");
  $("#epCanvas").style.cursor = cursorFerramenta();
  editor.cancelarTransacao(editorCtx);
}
function confirmarRotacao() {
  if (!S.rot.ativo) return;
  const info = Object.assign({}, S.rot);
  limparEstadoRotacao();
  $("#epRotateHud")?.classList.add("hidden");
  $("#epCanvas").style.cursor = cursorFerramenta();
  if (info.modo === "poste") {
    const p = acharPoste(info.numero);
    const rot = p ? Number(p.rotacao) || 0 : 0;
    revalidarEstruturas(S.projeto);
    editor.finalizarTransacao(`Girar poste P${info.numero}`, editorCtx);
    toast.success("Poste girado", `P${info.numero} — ${Math.round(rot * 10) / 10}°`);
  } else if (info.modo === "dxf") {
    if (Math.abs(Number(info.delta) || 0) < 0.001) { editor.cancelarTransacao(editorCtx); return; }
    const ent = (listaDesenhoAtiva() || [])[info.entIdx];
    const nome = ent && ent.tipo === "INSERT" && ent.bloco ? ("bloco " + ent.bloco) : ((ent && ent.tipo) || "elemento");
    editor.finalizarTransacao(`Girar ${nome}`, editorCtx);
    toast.success("Elemento girado", `${nome} — ${Math.round((Number(info.delta) || 0) * 10) / 10}°`);
  } else {
    if (Math.abs(Number(info.delta) || 0) < 0.001) { editor.cancelarTransacao(editorCtx); return; }
    const tx = (S.projeto.textos || [])[info.idx];
    editor.finalizarTransacao("Girar texto", editorCtx);
    toast.success("Texto girado", tx ? `${Math.round((Number(tx.rot) || 0) * 10) / 10}°` : "");
  }
}

/* ------------------------------------------------------------- editor ---- */
function mudarFerramenta(f) {
  const ed = S.editor;
  if (layoutAtivo() && f !== "select" && f !== "mover") {
    toast.info("Layout", "Selecione a aba Modelo para usar ferramentas de desenho/rede.");
    f = "select";
  }
  const abaFerramenta = { select: "desenho", mover: "desenho", poste: "desenho", "cabo-mt": "desenho", "cabo-bt": "desenho", linha: "desenho", polilinha: "desenho", retangulo: "desenho", circulo: "desenho", arco: "desenho", texto: "desenho", dividir: "editar", aparar: "editar", estender: "editar", anotacao: "editar" };
  if (abaFerramenta[f]) selecionarAbaRibbon(abaFerramenta[f]);
  if (ed.arrastando) { ed.arrastando = null; editor.cancelarTransacao(editorCtx); }
  ed.ferramenta = f;
  ed.pendenteCabo = null;
  ed.pendenteDesenho = null;
  ed.marquee = null;
  if (ehFerramentaDesenho(f) || f === "texto") { ed.dxfSel = null; ed.textoSelecionado = null; }
  S.hover = null;
  const cv = $("#epCanvas");
  if (cv) cv.style.cursor = cursorFerramenta();
  atualizarToolbarEditor();
  renderSelectionBar();
  draw();
}
function excluirSelecao() {
  if (!S.projeto) return;
  const ed = S.editor;
  if (ed.dxfSel && !ed.selecionados.size && ed.textoSelecionado == null) {
    const alvo = ed.dxfSel;
    const ent = (listaDesenhoAtiva() || [])[alvo.entIdx];
    if (!ent) { ed.dxfSel = null; draw(); return; }
    const arrAtiva = listaDesenhoAtiva() || [];
    if (layoutAtivo()) {
      arrAtiva.splice(alvo.entIdx, 1);
      ed.dxfSel = null;
      S.projeto._desenhoRev = (S.projeto._desenhoRev || 0) + 1;
      renderTudo();
      draw();
    } else {
      editor.executar("Excluir elemento do desenho", () => {
        ed.dxfSel = null;
        arrAtiva.splice(alvo.entIdx, 1);
        S.projeto._desenhoRev = (S.projeto._desenhoRev || 0) + 1;
      }, editorCtx);
    }
    toast.success("Elemento excluído", `${ent.tipo || "DXF"} (${ent.camada || "0"})`);
    return;
  }
  if (!ed.selecionados.size) {
    toast.info("Excluir", "Selecione postes/cabos/elementos no desenho ou nas listas.");
    return;
  }
  const qtd = ed.selecionados.size;
  S.modal && modaisApi?.fecharModal();
  editor.executar("Excluir seleção", () => editor.removerSelecionados(), editorCtx);
  definirSelecao([], null);
  toast.success("Itens excluídos", `${qtd} item(ns) removido(s).`);
}
async function lerDesenhoExterno() {
  const r = await lerArquivoEscolhidoProjeto("dxf");
  if (!r || r.canceled) return { canceled: true };
  if (r.error) throw new Error(r.error);
  let nome = r.name || baseName(r.path || "") || "desenho.dxf";
  let buffer = r.buffer instanceof ArrayBuffer ? r.buffer : new Uint8Array(b64ParaBuffer(r.base64 || "")).buffer;
  if (/\.dwg$/i.test(nome)) {
    if (!window.desktop?.eprojectConvertDwg) throw new Error("Abrir DWG requer o app desktop (conversão nativa acadrust).");
    mostrarLoading("Convertendo DWG para DXF…");
    const conv = await window.desktop.eprojectConvertDwg(r.path || nome);
    if (!conv || !conv.ok) throw new Error((conv && conv.error) || "Falha ao converter DWG.");
    buffer = b64ParaBuffer(conv.base64);
    nome = conv.name || nome.replace(/\.dwg$/i, ".dxf");
  }
  return { ok: true, nome, texto: new TextDecoder("utf-8").decode(buffer) };
}
function bboxListaEntidades(ents) {
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const ent of ents || []) {
    const b = bboxEntidadeMundo(ent);
    if (!b) continue;
    if (b.x1 < x1) x1 = b.x1; if (b.y1 < y1) y1 = b.y1;
    if (b.x2 > x2) x2 = b.x2; if (b.y2 > y2) y2 = b.y2;
  }
  return Number.isFinite(x1) ? { x1, y1, x2, y2 } : null;
}
function inserirLayoutNoProjeto(layout, arquivo) {
  if (!S.projeto) return;
  const ents = (layout && layout.desenho) || [];
  if (!ents.length) { toast.info("Layout", "Este layout não tem entidades."); return; }
  const lista = layoutsProjeto();
  const baseNome = String(layout.nome || "Layout").trim() || "Layout";
  const usados = new Set(lista.map((l) => l.nome));
  let nome = baseNome, n = 2;
  while (usados.has(nome)) nome = `${baseNome} (${n++})`;
  const id = "lay" + (++seqLayout);
  const novoLayout = {
    id, nome, arquivo: arquivo || "", bloco: layout.bloco || "",
    desenho: ents.map((e) => { const c = clonarEntidade(e); c.espacoLayout = true; return c; }),
  };
  lista.push(novoLayout);
  S.projeto._desenhoRev = (S.projeto._desenhoRev || 0) + 1;
  trocarEspacoLayout(id);
  toast.success("Layout adicionado", `${nome} · ${novoLayout.desenho.length} entidade(s). Clique em um bloco e use Ctrl+C; depois selecione a aba Modelo e Ctrl+V para colar no desenho.`);
}
async function inserirLayoutExterno() {
  if (!S.projeto) { toast.warning("Layout", "Abra ou crie um projeto antes de inserir um layout."); return; }
  try {
    mostrarLoading("Abrindo DWG/DXF externo…");
    const res = await lerDesenhoExterno();
    if (!res || res.canceled) return;
    const parsed = lerDxf(res.texto, { toleranciaPoste: S.opcoes.toleranciaPoste });
    const layouts = (parsed.layouts || []).filter((l) => l && (l.desenho || []).length);
    if (!layouts.length) { toast.info("Layout", "Nenhum layout com entidades encontrado nesse arquivo."); return; }
    ocultarLoading();
    modaisApi?.abrirModalLayouts(layouts, res.nome, (layout) => inserirLayoutNoProjeto(layout, res.nome));
  } catch (e) {
    toast.error("Inserir layout", e.message || String(e));
  } finally {
    ocultarLoading();
  }
}

function copiarSelecaoUI() {
  if (S.projeto && S.editor.dxfSel && !S.editor.selecionados.size) {
    const ent = (listaDesenhoAtiva() || [])[S.editor.dxfSel.entIdx];
    if (ent) {
      S.editor.clipboardDesenho = clonarEntidade(ent);
      S.editor.clipboard = null;
      const tipo = ent.tipo === "INSERT" && ent.bloco ? "bloco " + ent.bloco : (ent.tipo || "elemento");
      toast.success("Copiado", `${tipo} na área de transferência.`);
      return;
    }
  }
  const n = editor.copiarSelecao();
  if (!n) { toast.info("Copiar", "Selecione ao menos um poste (ou um elemento do desenho criado no editor)."); return; }
  S.editor.clipboardDesenho = null;
  toast.success("Copiado", `${n} poste(s) na área de transferência.`);
}
function colarSelecaoUI() {
  if (!S.projeto) return;
  if (layoutAtivo()) { toast.info("Colar", "Volte para a aba Modelo para colar no desenho."); return; }
  if (S.editor.clipboardDesenho) {
    const c = S.canvas;
    let mundo = S.editor.mouseMundo || (c.w ? s2w(c.w / 2, c.h / 2) : [0, 0]);
    const sp = editor.snapMundo(mundo);
    const novo = clonarEntidade(S.editor.clipboardDesenho);
    novo.uid = "U" + Date.now().toString(36) + "-" + Math.floor(Math.random() * 10000);
    if (!novo.usuario || novo.layoutRef) {
      novo.usuario = true;
      novo.origemUsuario = "copia";
      novo.camada = "DESENHO";
      delete novo.layoutRef;
      delete novo.espacoLayout;
      delete novo.vinculoProjeto;
      delete novo.papel;
      delete novo.elemento;
      delete novo.guid;
      delete novo.idXdata;
    }
    const b = bboxEntidadeMundo(novo);
    if (b) transladarEntidade(novo, sp.x - (b.x1 + b.x2) / 2, sp.y - (b.y1 + b.y2) / 2);
    editor.executar("Colar desenho", () => editor.adicionarEntidadeDesenho(novo), editorCtx);
    const idx = (S.projeto.desenho || []).length - 1;
    S.editor.dxfSel = { escopo: "desenho", entIdx: idx };
    S.editor.selecionados = new Set(); S.editor.textoSelecionado = null; S.selecionado = null;
    renderSelectionBar(); draw();
    toast.success("Colado", `${novo.tipo} do desenho.`);
    return;
  }
  if (!S.editor.clipboard) { toast.info("Colar", "Nada copiado ainda."); return; }
  const c = S.canvas;
  let mundo = S.editor.mouseMundo;
  if (!mundo && c.w) mundo = s2w(c.w / 2, c.h / 2);
  if (!mundo) mundo = [0, 0];
  const sp = editor.snapMundo(mundo);
  let res = null;
  editor.executar("Colar", () => {
    res = editor.colarNaPosicao([sp.x, sp.y]);
    if (res) {
      S.editor.selecionados = new Set(res.postes.map((p) => editor.chavePoste(p.numero)));
      for (const t of res.trechos) {
        const idx = S.projeto.trechos.indexOf(t);
        if (idx >= 0) S.editor.selecionados.add(editor.chaveTrecho(idx));
      }
      S.selecionado = res.postes.length ? { tipo: "poste", numero: res.postes[res.postes.length - 1].numero } : null;
    }
  }, editorCtx);
  if (res) toast.success("Colado", `${res.postes.length} poste(s), ${res.trechos.length} cabo(s).`);
}
function selecionarTudo() {
  if (!S.projeto) return;
  const itens = [];
  for (const p of S.projeto.postes) itens.push({ tipo: "poste", numero: p.numero });
  for (let i = 0; i < S.projeto.trechos.length; i++) itens.push({ tipo: "trecho", idx: i });
  definirSelecao(itens, null);
}
async function executarComando(res, api) {
  const log = api.log;
  const args = res.args || [];
  const numPoste = (tok) => { const n = Number(String(tok || "").replace(/^P/i, "")); return Number.isInteger(n) && n > 0 ? n : 0; };
  const agirCabo = (rede, nums) => {
    if (!S.projeto) { log("Analise o projeto antes.", "err"); return; }
    if (nums.length < 2) {
      mudarFerramenta(rede === "MT" ? "cabo-mt" : "cabo-bt");
      log(`Criar cabo ${rede}: clique no poste de origem e depois no destino.`, "info");
      return;
    }
    const a = numPoste(nums[0]), b = numPoste(nums[1]);
    if (!a || !b) { log("Informe numeros de poste validos (ex.: CABOMT 1 2 ou CABOMT P1 P2).", "err"); return; }
    const t = editor.executar(`Criar cabo ${rede} P${a}-P${b}`, () => editor.criarCaboEditor(rede, a, b), editorCtx);
    if (t) log(`Cabo ${rede} P${a}-P${b} criado (${t.metragem} m).`, "ok");
    else log("Nao foi possivel criar o cabo (postes invalidos ou iguais).", "err");
  };
  const toggle = (key, nome) => {
    S.editor[key] = !S.editor[key];
    atualizarToolbarEditor();
    log(`${nome}: ${S.editor[key] ? "ligado" : "desligado"}`, "ok");
  };
  switch (res.acao) {
    case "poste": {
      if (!args.length) { mudarFerramenta("poste"); log("Criar poste: clique no desenho.", "info"); return; }
      if (!S.projeto) { log("Analise o projeto antes.", "err"); return; }
      const c = cmdlineApi.parseCoordenada(args.join(" "));
      if (!c) { log("Coordenada invalida. Use POSTE x,y (ex.: POSTE 770123.4,9005678.9).", "err"); return; }
      editor.executar("Criar poste", () => {
        const p = editor.criarPosteEditor(c[0], c[1]);
        if (p) { S.editor.selecionados = new Set([editor.chavePoste(p.numero)]); S.selecionado = { tipo: "poste", numero: p.numero }; }
      }, editorCtx);
      log(`Poste P${S.selecionado ? S.selecionado.numero : "?"} criado em ${c[0].toFixed(2)}, ${c[1].toFixed(2)}.`, "ok");
      return;
    }
    case "cabo-mt": agirCabo("MT", args); return;
    case "cabo-bt": agirCabo("BT", args); return;
    case "cabo": {
      if (!args.length) { mudarFerramenta("cabo-mt"); log("CABO: use CABO MT P1 P2 ou CABO BT P1 P2.", "info"); return; }
      const rede = String(args[0]).toUpperCase().includes("BT") ? "BT" : "MT";
      agirCabo(rede, args.slice(1)); return;
    }
    case "selecionar": {
      const sub = String(args[0] || "").toUpperCase();
      if (sub === "TUDO" || sub === "ALL") { selecionarTudo(); log(`${S.editor.selecionados.size} item(ns) selecionado(s).`, "ok"); return; }
      if (sub === "NENHUM" || sub === "NONE") { definirSelecao([], null); log("Selecao limpa.", "ok"); return; }
      mudarFerramenta("select"); log("Selecionar: clique ou arraste uma caixa.", "info"); return;
    }
    case "mover": mudarFerramenta("mover"); log("Mover: arraste um poste selecionado.", "info"); return;
    case "dividir": mudarFerramenta("dividir"); log("Dividir: clique no cabo.", "info"); return;
    case "aparar": mudarFerramenta("aparar"); log("Aparar: clique perto da ponta do cabo.", "info"); return;
    case "estender": mudarFerramenta("estender"); log("Estender: clique perto da ponta do cabo.", "info"); return;
    case "anotacao": mudarFerramenta("anotacao"); log("Mover anotacao: arraste a bolha/texto do poste.", "info"); return;
    case "texto": {
      if (!S.projeto) { log("Analise o projeto antes.", "err"); return; }
      const texto = res.resto || "";
      if (!texto) { mudarFerramenta("texto"); log("TEXTO: clique no ponto de insercao (ou digite TEXTO <texto livre>).", "info"); return; }
      const c = S.editor.mouseMundo || s2w((S.canvas.w || 0) / 2, (S.canvas.h || 0) / 2);
      editor.executar("Inserir texto MTEXT", () => {
        editor.adicionarTextoEditor({ x: c[0], y: c[1], rot: 0, h: 2.5, cor: 7, texto });
        if (Array.isArray(S.projeto.textos)) S.editor.textoSelecionado = S.projeto.textos.length - 1;
      }, editorCtx);
      log("Texto MTEXT inserido.", "ok");
      return;
    }
    case "linha": case "polilinha": case "retangulo": case "circulo": case "arco": {
      if (!S.projeto) { log("Analise o projeto antes.", "err"); return; }
      const pts = [];
      for (const a of args) { const p = cmdlineApi?.parseCoordenada(a); if (p) pts.push(p); }
      const cor = S.editor.corDesenho || 7;
      const ferramenta = res.acao;
      const precisa = ferramenta === "linha" || ferramenta === "retangulo" || ferramenta === "circulo" ? 2 : (ferramenta === "arco" ? 3 : 2);
      if (pts.length < precisa) {
        mudarFerramenta(ferramenta);
        const nomes = { linha: "LINHA", polilinha: "POLILINHA", retangulo: "RETANGULO", circulo: "CIRCULO", arco: "ARCO" };
        const dicas = ferramenta === "polilinha"
          ? "clique nos vertices; Enter/duplo clique conclui; Esc cancela"
          : ferramenta === "arco" ? "clique no centro, inicio e fim" : "clique nos pontos no desenho";
        log(`${nomes[ferramenta]}: ${dicas}.`, "info");
        return;
      }
      let criada = null;
      if (ferramenta === "linha") {
        criada = editor.criarEntidadeLinha(pts[0], pts[1], cor);
        editor.executar("Desenhar linha", () => editor.adicionarEntidadeDesenho(criada), editorCtx);
      } else if (ferramenta === "polilinha") {
        criada = editor.criarEntidadePolilinha(pts, false, cor);
        editor.executar("Desenhar polilinha", () => editor.adicionarEntidadeDesenho(criada), editorCtx);
      } else if (ferramenta === "retangulo") {
        criada = editor.criarEntidadeRetangulo(pts[0], pts[1], cor);
        editor.executar("Desenhar retângulo", () => editor.adicionarEntidadeDesenho(criada), editorCtx);
      } else if (ferramenta === "circulo") {
        const r = Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]);
        if (r < 0.01) { log("Raio invalido.", "err"); return; }
        criada = editor.criarEntidadeCirculo(pts[0], r, cor);
        editor.executar("Desenhar círculo", () => editor.adicionarEntidadeDesenho(criada), editorCtx);
      } else if (ferramenta === "arco") {
        const r = Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]);
        if (r < 0.01) { log("Raio invalido.", "err"); return; }
        const a0 = Math.atan2(pts[1][1] - pts[0][1], pts[1][0] - pts[0][0]) * 180 / Math.PI;
        const a1 = Math.atan2(pts[2][1] - pts[0][1], pts[2][0] - pts[0][0]) * 180 / Math.PI;
        criada = editor.criarEntidadeArco(pts[0], r, a0, a1, cor);
        editor.executar("Desenhar arco", () => editor.adicionarEntidadeDesenho(criada), editorCtx);
      }
      if (criada) log(`${criada.tipo} criado no desenho.`, "ok");
      return;
    }
    case "ajuda": modaisApi?.abrirModalAjuda(); log("Guia rapido aberto.", "info"); return;
    case "diagnostico": modaisApi?.abrirModalDiagnostico(); log("Diagnostico de compatibilidade aberto.", "info"); return;
    case "desfazer": if (editor.desfazer(editorCtx)) log("Desfeito.", "ok"); else log("Nada para desfazer.", "err"); return;
    case "refazer": if (editor.refazer(editorCtx)) log("Refeito.", "ok"); else log("Nada para refazer.", "err"); return;
    case "copiar": { const n = editor.copiarSelecao(); log(n ? `${n} poste(s) copiado(s).` : "Selecione ao menos um poste.", n ? "ok" : "err"); return; }
    case "colar": colarSelecaoUI(); log("Colar executado.", "ok"); return;
    case "excluir":
      if (S.editor.textoSelecionado != null) {
        const idx = S.editor.textoSelecionado; S.editor.textoSelecionado = null;
        editor.executar("Excluir texto", () => editor.removerTextoEditor(idx), editorCtx);
        log("Texto excluido.", "ok");
      } else { excluirSelecao(); log("Exclusao executada.", "ok"); }
      return;
    case "organizar": {
      if (!S.projeto) { log("Analise o projeto antes.", "err"); return; }
      const n = editor.executar("Organizar anotações", () => editor.organizarAnotacoes(), editorCtx);
      log(`${n || 0} anotacao(oes) reposicionada(s).`, "ok");
      return;
    }
    case "anotMais": { const n = ajustarEscalaAnotacao(0.1); log(n ? "Escala da anotacao aumentada." : "Nenhuma anotacao ajustada.", n ? "ok" : "info"); return; }
    case "anotMenos": { const n = ajustarEscalaAnotacao(-0.1); log(n ? "Escala da anotacao diminuida." : "Nenhuma anotacao ajustada.", n ? "ok" : "info"); return; }
    case "calcular": await rodarCalculo(); log("Calculo de esforco executado.", "ok"); return;
    case "offset": modaisApi?.abrirModalOffset(); log("Offset: defina a distancia no modal.", "info"); return;
    case "find": modaisApi?.abrirModalFind(); log("Localizar e substituir aberto.", "info"); return;
    case "camadas": modaisApi?.abrirModalCamadas(); log("Camadas e filtros abertos.", "info"); return;
    case "alteracoes": modaisApi?.abrirModalAlteracoes(); log("Relatorio de alteracoes aberto.", "info"); return;
    case "atalhos": modaisApi?.abrirModalAtalhos(); log("Atalhos de teclado abertos.", "info"); return;
    case "arruamento": modaisApi?.abrirModalArruamento(); log("Arruamento OSM aberto.", "info"); return;
    case "ponte": modaisApi?.abrirModalPonte(); log("Ponte nanoCAD aberta.", "info"); return;
    case "fundo": await abrirArquivo("fundo"); log("Importacao de fundo DXF concluida (se escolhido).", "ok"); return;
    case "novo": novoDesenhoVazio(); log("Novo desenho vazio criado.", "ok"); return;
    case "dan": {
      S.editor.mostrarAngulacao = !S.editor.mostrarAngulacao;
      atualizarToolbarEditor();
      draw();
      const qtd = S.projeto ? S.projeto.postes.filter((p) => p.anguloExterno != null || p.situacaoEstrutura || p.rotacao).length : 0;
      log(`DAN: angulacao ${S.editor.mostrarAngulacao ? "ligada" : "desligada"} (${qtd} poste(s)).`, "ok");
      return;
    }
    case "geo": modaisApi?.abrirModalGeo(); log("Georreferenciamento aberto.", "info"); return;
    case "layout": await inserirLayoutExterno(); return;
    case "analisar": await analisarProjeto(); return;
    case "dxf": { const r = await exportarDxf(null); log(r && r.ok ? "DXF final gerado." : "DXF nao gerado.", r && r.ok ? "ok" : "info"); return; }
    case "json": { const r = await salvarJson(null); log(r && r.ok ? "JSON salvo." : "JSON nao salvo.", r && r.ok ? "ok" : "info"); return; }
    case "sidebar": alternarSidebar(); log("Painel lateral alternado.", "ok"); return;
    case "enquadrar": if (S.projeto) { fitView(); draw(); log("Desenho enquadrado.", "ok"); } else log("Analise o projeto antes.", "err"); return;
    case "snap": toggle("snapOn", "Snap"); return;
    case "grade": toggle("gridOn", "Grade"); return;
    case "orto": toggle("orto", "Orto"); return;
    default: log("Comando sem acao.", "err");
  }
}

async function gerarArruamento(opcoes) {
  if (!S.projeto) { toast.warning("Arruamento", "Analise o projeto primeiro."); return null; }
  try {
    mostrarLoading("Baixando ruas do OpenStreetMap…");
    const r = await extrairArruamento(opcoes || {});
    toast.success("Arruamento gerado", `${r.vias} via(s) · ${r.extensaoKm} km · ${r.nomesCount} nome(s)`);
    draw();
    return r;
  } catch (e) {
    toast.error("Arruamento", e.message || String(e));
    return null;
  } finally {
    ocultarLoading();
  }
}
function focarResultado(item) {
  if (!item) return;
  if (item.tipo === "poste") {
    S.editor.selecionados = new Set([editor.chavePoste(item.numero)]);
    S.selecionado = { tipo: "poste", numero: item.numero };
    atualizarSelecaoListas(); renderSelectionBar();
    focarNoItem("poste", item.numero);
  } else {
    S.editor.selecionados = new Set([editor.chaveTrecho(item.idx)]);
    S.selecionado = { tipo: "trecho", idx: item.idx };
    atualizarSelecaoListas(); renderSelectionBar();
    focarNoItem("trecho", item.idx);
  }
  draw();
}
function ponteStatus() {
  return { ativo: !!S.editor.ponte.ativo, caminho: S.editor.ponte.caminho || "" };
}
function ponteParar(silencioso) {
  const st = S.editor.ponte;
  if (st.timer) { clearTimeout(st.timer); st.timer = 0; }
  st.ativo = false;
  atualizarToolbarEditor();
  if (!silencioso) toast.info("Ponte nanoCAD", "Monitoramento parado.");
}
function ponteIniciar(caminho) {
  if (!window.desktop?.eprojectReadPath) {
    toast.warning("Ponte nanoCAD", "Disponível apenas no app desktop (Tauri).");
    return;
  }
  ponteParar(true);
  const st = S.editor.ponte;
  st.ativo = true; st.caminho = caminho; st.ultimoMtime = 0; st.ultimoTexto = "";
  atualizarToolbarEditor();
  toast.info("Ponte nanoCAD", "Monitorando " + caminho);
  const tick = async () => {
    if (!st.ativo) return;
    try {
      const r = await window.desktop.eprojectReadPath(caminho);
      if (r && r.ok) {
        if (r.mtime && r.mtime !== st.ultimoMtime) {
          const texto = new TextDecoder("utf-8").decode(b64ParaBuffer(r.base64 || ""));
          if (st.ultimoMtime !== 0 && texto !== st.ultimoTexto) {
            st.ultimoMtime = r.mtime; st.ultimoTexto = texto;
            S.dxf = { name: baseName(caminho), path: caminho, text: texto };
            atualizarArquivosUI();
            await analisarProjeto();
            toast.success("Ponte nanoCAD", "Desenho atualizado e reanalisado.");
          } else {
            st.ultimoMtime = r.mtime; st.ultimoTexto = texto;
          }
        }
      }
    } catch (e) { /* tenta de novo no proximo ciclo */ }
    if (st.ativo) st.timer = setTimeout(tick, 1500);
  };
  tick();
}

/* ---------------------------------------------------- escala da anotacao -- */
function alvosEscalaAnotacao() {
  const out = [];
  if (!S.projeto) return out;
  const vistos = new Set();
  const addPoste = (n) => { if (!vistos.has("p" + n)) { const p = acharPoste(n); if (p) { vistos.add("p" + n); out.push({ tipo: "poste", obj: p }); } } };
  const addTrecho = (i) => { if (!vistos.has("t" + i)) { const t = acharTrecho(i); if (t) { vistos.add("t" + i); out.push({ tipo: "trecho", obj: t }); } } };
  for (const k of S.editor.selecionados || []) {
    if (k.startsWith("poste:")) addPoste(Number(k.slice(6)));
    else if (k.startsWith("trecho:")) addTrecho(Number(k.slice(7)));
  }
  if (!out.length && S.selecionado) {
    if (S.selecionado.tipo === "poste") addPoste(S.selecionado.numero);
    else if (S.selecionado.tipo === "trecho") addTrecho(S.selecionado.idx);
  }
  return out;
}
function ajustarEscalaAnotacao(delta) {
  const alvos = alvosEscalaAnotacao();
  if (!alvos.length) {
    toast.info("Anotação", "Selecione um poste ou cabo para ajustar a escala da anotação.");
    return 0;
  }
  let mudou = false;
  for (const a of alvos) {
    const atual = Math.max(0.25, Math.min(4, Number(a.obj.escalaAnotacao) || 1));
    const novo = Math.round(Math.max(0.25, Math.min(4, atual + delta)) * 100) / 100;
    if (Math.abs(novo - atual) > 1e-6) { mudou = true; break; }
  }
  if (!mudou) {
    toast.info("Escala da anotação", "Limite de escala atingido (0,25x a 4,00x).");
    return 0;
  }
  let alterados = 0, ultimo = "";
  editor.executar(delta > 0 ? "Aumentar anotação" : "Diminuir anotação", () => {
    for (const a of alvos) {
      const atual = Math.max(0.25, Math.min(4, Number(a.obj.escalaAnotacao) || 1));
      const novo = Math.round(Math.max(0.25, Math.min(4, atual + delta)) * 100) / 100;
      if (Math.abs(novo - atual) > 1e-6) { a.obj.escalaAnotacao = novo; alterados++; ultimo = (a.obj.id || "") + ": " + novo.toFixed(2) + "x"; }
    }
  }, editorCtx);
  if (alterados) {
    toast.success("Escala da anotação", alterados === 1 ? ultimo : alterados + " elemento(s) ajustado(s)");
  }
  return alterados;
}

/* ------------------------------------------------------------- sidebar -- */
function aplicarSidebarLargura() {
  const side = $(".ep-side");
  if (!side) return;
  const max = Math.min(900, Math.max(360, (window.innerWidth || 1400) - 520));
  const w = Math.max(280, Math.min(Number(S.sidebarLargura) || 470, max));
  S.sidebarLargura = w;
  side.style.flex = `0 0 ${w}px`;
  side.style.width = w + "px";
  side.style.maxWidth = "none";
  side.style.minWidth = "280px";
}
function aplicarSidebarUI() {
  const main = $(".ep-main");
  if (main) main.classList.toggle("side-oculta", !!S.sidebarOculta);
  const abrir = $("#epBtnSideAbrir");
  if (abrir) abrir.classList.toggle("hidden", !S.sidebarOculta);
  aplicarSidebarLargura();
}
function alternarSidebar() {
  S.sidebarOculta = !S.sidebarOculta;
  try { localStorage.setItem(LS.sidebar, S.sidebarOculta ? "1" : "0"); } catch (e) { /* */ }
  aplicarSidebarUI();
  requestAnimationFrame(() => { resizeCanvas(); });
  toast.info("Painel lateral", S.sidebarOculta ? "Recolhido" : "Mostrado");
}

/* --------------------------------------------------------------- eventos -- */
const ABAS_RIBBON = ["projeto", "desenho", "editar", "visualizar", "ferramentas"];
function selecionarAbaRibbon(nome) {
  const alvo = ABAS_RIBBON.includes(nome) ? nome : "desenho";
  $$("#epRibbonTabs .ep-ribbon-tab").forEach((b) => {
    const on = b.dataset.ribbon === alvo;
    b.classList.toggle("active", on);
    b.setAttribute("aria-selected", on ? "true" : "false");
  });
  $$("#epEditBar .ep-ribbon-panel").forEach((p) => p.classList.toggle("active", p.dataset.ribbonPanel === alvo));
  try { localStorage.setItem("neogrid_eproject_ribbon", alvo); } catch (e) { /* */ }
}

function ligarEventos() {
  const abrirModalNovo = () => {
    S.importPendente = { dxf: null, xlsx: null };
    modaisApi?.abrirModalNovoProjeto();
  };
  $$("#epRibbonTabs .ep-ribbon-tab").forEach((btn) => {
    btn.addEventListener("click", () => selecionarAbaRibbon(btn.dataset.ribbon));
  });
  let ribbonSalva = "";
  try { ribbonSalva = localStorage.getItem("neogrid_eproject_ribbon") || ""; } catch (e) { /* */ }
  selecionarAbaRibbon(ribbonSalva || "desenho");
  $("#epBtnNovoProj")?.addEventListener("click", abrirModalNovo);
  $("#epBtnAbrirProj")?.addEventListener("click", abrirModalNovo);
  $("#epBtnEnquadrar")?.addEventListener("click", () => { if (S.projeto) { fitView(); draw(); } });
  $("#epEmptyAbrirDxf")?.addEventListener("click", (ev) => { ev.stopPropagation(); abrirModalNovo(); });
  $("#epEmptyAbrirXlsx")?.addEventListener("click", (ev) => { ev.stopPropagation(); abrirModalNovo(); });
  $("#epEmptyNovo")?.addEventListener("click", (ev) => { ev.stopPropagation(); novoDesenhoVazio(); });
  $("#epEmptyGuia")?.addEventListener("click", (ev) => { ev.stopPropagation(); modaisApi?.abrirModalAjuda(); });
  $("#epBtnGerar")?.addEventListener("click", () => exportarDxf(null));
  $("#epBtnJson")?.addEventListener("click", () => salvarJson(null));

  // ---- barra do editor de rede ----
  $$("#epEditBar [data-ep-tool]").forEach((btn) => {
    btn.addEventListener("click", () => mudarFerramenta(btn.dataset.epTool));
  });
  $("#epTglSnap")?.addEventListener("click", () => {
    S.editor.snapOn = !S.editor.snapOn; atualizarToolbarEditor();
    toast.info("Snap", S.editor.snapOn ? "Ligado (postes/cabos)" : "Desligado");
  });
  $("#epTglGrade")?.addEventListener("click", () => {
    S.editor.gridOn = !S.editor.gridOn; atualizarToolbarEditor();
    toast.info("Grade", S.editor.gridOn ? `Snap na grade (${S.editor.gridPasso} m)` : "Desligado");
  });
  $("#epTglOrto")?.addEventListener("click", () => {
    S.editor.orto = !S.editor.orto; atualizarToolbarEditor();
    toast.info("Orto", S.editor.orto ? "Ligado (horizontal/vertical)" : "Desligado");
  });
  $("#epBtnDan")?.addEventListener("click", () => {
    S.editor.mostrarAngulacao = !S.editor.mostrarAngulacao;
    atualizarToolbarEditor();
    draw();
    const qtd = S.projeto ? S.projeto.postes.filter((p) => p.anguloExterno != null || p.situacaoEstrutura || p.rotacao).length : 0;
    toast.info("DAN", S.editor.mostrarAngulacao ? `Angulação ligada (${qtd} poste(s))` : "Angulação desligada");
  });
  $("#epBtnGeo")?.addEventListener("click", () => modaisApi?.abrirModalGeo());
  $("#epBtnLayout")?.addEventListener("click", () => inserirLayoutExterno());
  $("#epBtnOffset")?.addEventListener("click", () => modaisApi?.abrirModalOffset());
  $("#epBtnUndo")?.addEventListener("click", () => editor.desfazer(editorCtx));
  $("#epBtnRedo")?.addEventListener("click", () => editor.refazer(editorCtx));
  $("#epBtnCopiar")?.addEventListener("click", copiarSelecaoUI);
  $("#epBtnColar")?.addEventListener("click", colarSelecaoUI);
  $("#epBtnExcluir")?.addEventListener("click", excluirSelecao);
  $("#epBtnCamadas")?.addEventListener("click", () => modaisApi?.abrirModalCamadas());
  $("#epBtnAlteracoes")?.addEventListener("click", () => modaisApi?.abrirModalAlteracoes());
  $("#epBtnFundoDxf")?.addEventListener("click", () => abrirArquivo("fundo"));
  $("#epBtnPonte")?.addEventListener("click", () => modaisApi?.abrirModalPonte());
  $("#epBtnOrganizar")?.addEventListener("click", () => {
    if (!S.projeto) return;
    const n = editor.executar("Organizar anotações", () => editor.organizarAnotacoes(), editorCtx);
    toast.success("Anotações organizadas", `${n || 0} anotação(ões) reposicionada(s).`);
  });
  $("#epBtnCalcRodar")?.addEventListener("click", () => rodarCalculo());
  $("#epBtnCalcExportar")?.addEventListener("click", () => exportarCalculoJson());
  $("#epBtnCalcLimpar")?.addEventListener("click", limparCalculo);
  $("#epCalcArea")?.addEventListener("change", (ev) => {
    S.calculo.area = ev.target.value === "rural" ? "rural" : "urbana";
    salvarPreferenciasCalculo();
    if (S.calculo.resultado) { S.calculo.desatualizado = true; renderCalculo(); toast.info("Cálculo", "Área alterada — clique em Calcular para recalcular."); }
  });
  $("#epCalcVisual")?.addEventListener("change", (ev) => {
    S.calculo.mostrarVisual = !!ev.target.checked; salvarPreferenciasCalculo(); draw();
  });
  $("#epCalcAngulos")?.addEventListener("change", (ev) => {
    S.calculo.mostrarAngulos = !!ev.target.checked; salvarPreferenciasCalculo(); draw();
  });
  $$("#epChipsCalc .ep-chip").forEach((ch) => {
    ch.addEventListener("click", () => {
      S.calculo.filtro = ch.dataset.fcalc || "todos";
      $$("#epChipsCalc .ep-chip").forEach((c) => c.classList.toggle("active", c === ch));
      renderCalculo();
    });
  });
  $("#epBtnSideFechar")?.addEventListener("click", alternarSidebar);
  $("#epBtnSideAbrir")?.addEventListener("click", alternarSidebar);
  const resizer = $("#epSideResizer");
  if (resizer) {
    resizer.addEventListener("mousedown", (ev) => {
      ev.preventDefault();
      const side = $(".ep-side"); if (!side) return;
      const largura0 = side.getBoundingClientRect().width;
      const x0 = ev.clientX;
      document.body.classList.add("ep-resizing");
      const mover = (e) => {
        const max = Math.min(900, Math.max(360, (window.innerWidth || 1400) - 520));
        S.sidebarLargura = Math.max(280, Math.min(max, largura0 - (e.clientX - x0)));
        aplicarSidebarLargura();
      };
      const soltar = () => {
        document.removeEventListener("mousemove", mover);
        document.removeEventListener("mouseup", soltar);
        document.body.classList.remove("ep-resizing");
        try { localStorage.setItem("neogrid_eproject_sidebar_w", String(Math.round(S.sidebarLargura))); } catch (e) { /* */ }
        requestAnimationFrame(() => resizeCanvas());
      };
      document.addEventListener("mousemove", mover);
      document.addEventListener("mouseup", soltar);
    });
    resizer.addEventListener("dblclick", () => {
      S.sidebarLargura = 470;
      aplicarSidebarLargura();
      try { localStorage.setItem("neogrid_eproject_sidebar_w", "470"); } catch (e) { /* */ }
      requestAnimationFrame(() => resizeCanvas());
    });
  }
  $("#epBtnAnotMenos")?.addEventListener("click", () => ajustarEscalaAnotacao(-0.1));
  $("#epBtnAnotMais")?.addEventListener("click", () => ajustarEscalaAnotacao(0.1));
  $("#epBtnFind")?.addEventListener("click", () => modaisApi?.abrirModalFind());
  $("#epBtnAtalhos")?.addEventListener("click", () => modaisApi?.abrirModalAtalhos());
  $("#epBtnCmdline")?.addEventListener("click", () => cmdlineApi?.focar());
  $("#epBtnArruamento")?.addEventListener("click", () => modaisApi?.abrirModalArruamento());
  $("#epBtnAjuda")?.addEventListener("click", () => modaisApi?.abrirModalAjuda());
  $("#epBtnDiag")?.addEventListener("click", () => modaisApi?.abrirModalDiagnostico());
  const drawCor = $("#epDrawCor");
  if (drawCor) {
    atualizarBotaoCor(drawCor, S.editor.corDesenho || 7);
    drawCor.addEventListener("click", () => abrirColorPicker(drawCor, S.editor.corDesenho || 7, (cor) => {
      S.editor.corDesenho = cor;
      atualizarBotaoCor(drawCor, cor);
    }));
  }
  const stToggle = (id, key) => {
    $(id)?.addEventListener("click", () => {
      S.editor[key] = !S.editor[key];
      atualizarToolbarEditor();
      toast.info(key === "snapOn" ? "Snap" : key === "gridOn" ? "Grade" : "Orto", S.editor[key] ? "Ligado" : "Desligado");
    });
  };
  stToggle("#epStSnap", "snapOn");
  stToggle("#epStGrade", "gridOn");
  stToggle("#epStOrto", "orto");

  $$("#epTabs .ep-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      selecionarAbaSidebar(btn.dataset.epTab);
      if (S.tab === "detalhes") renderDetalhes();
      if (S.tab === "calculo") renderCalculo();
    });
  });
  $$("#epChipsProb .ep-chip").forEach((ch) => {
    ch.addEventListener("click", () => {
      S.filtroProb = ch.dataset.sev;
      $$("#epChipsProb .ep-chip").forEach((c) => c.classList.toggle("active", c === ch));
      renderProblemas();
    });
  });
  $$("#epChipsCabos .ep-chip").forEach((ch) => {
    ch.addEventListener("click", () => {
      S.filtroCabo = ch.dataset.fcabo;
      $$("#epChipsCabos .ep-chip").forEach((c) => c.classList.toggle("active", c === ch));
      renderCabos();
    });
  });
  $("#epBtnPostEditar")?.addEventListener("click", () => {
    if (!S.selecionado || S.selecionado.tipo !== "poste") { toast.warning("Postes", "Selecione um poste na lista ou no desenho."); return; }
    abrirDetalhesLateral("poste", S.selecionado.numero);
  });
  $("#epBtnPostAplicar")?.addEventListener("click", () => {
    if (!S.selecionado || S.selecionado.tipo !== "poste") { toast.warning("Estruturas", "Selecione um poste para aplicar a sugestão."); return; }
    aplicarEstruturas([S.selecionado.numero]);
  });
  $("#epBtnPostTodos")?.addEventListener("click", () => aplicarEstruturas(null));
  $("#epBtnPostBarramento")?.addEventListener("click", () => {
    if (!S.selecionado || S.selecionado.tipo !== "poste") { toast.warning("Barramento", "Selecione um poste na lista ou no desenho."); return; }
    modaisApi?.abrirModalVincularBarramento(S.selecionado.numero);
  });
  $("#epBtnPostVincularTodos")?.addEventListener("click", () => {
    if (!S.projeto) { toast.warning("Barramento", "Analise o projeto antes de vincular."); return; }
    modaisApi?.abrirModalVincularTodos();
  });
  $("#epBtnCaboEditar")?.addEventListener("click", () => {
    if (!S.selecionado || S.selecionado.tipo !== "trecho") { toast.warning("Cabos", "Selecione um cabo na lista ou no desenho."); return; }
    abrirDetalhesLateral("trecho", S.selecionado.idx);
  });
  $("#epBtnCabosLoteSel")?.addEventListener("click", () => {
    const ids = S.selecaoCabos ? Array.from(S.selecaoCabos) : [];
    if (!ids.length) { toast.warning("Editar em lote", "Marque ao menos um cabo na lista (caixa à esquerda)."); return; }
    modaisApi?.abrirModalCabosLote(ids);
  });
  $("#epBtnCabosLoteFiltro")?.addEventListener("click", () => {
    const ids = cabosFiltrados().map((x) => x.idx);
    if (!ids.length) { toast.warning("Editar em lote", "Nenhum cabo no filtro atual."); return; }
    modaisApi?.abrirModalCabosLote(ids);
  });

  $("#epMapOn")?.addEventListener("change", () => {
    const marcar = $("#epMapOn").checked;
    if (marcar && (!S.projeto || !temGeo(S.projeto))) {
      toast.warning("Mapa", "Georreferencie o desenho (zona UTM e ponto de referência) para ativar o mapa.");
      $("#epMapOn").checked = false;
      S.mapa.on = false;
      setTimeout(() => modaisApi?.abrirModalGeo(), 0);
      return;
    }
    S.mapa.on = marcar;
    try { localStorage.setItem(LS.mapa, JSON.stringify(S.mapa)); } catch (e) { /* */ }
    draw();
  });
  $("#epMapSource")?.addEventListener("change", () => {
    S.mapa.fonte = $("#epMapSource").value === "osm" ? "osm" : "esri";
    S.mapa.fundoClaro = S.mapa.fonte === "osm";
    sincronizarPreferenciasUI();
    try { localStorage.setItem(LS.mapa, JSON.stringify(S.mapa)); } catch (e) { /* */ }
    draw();
  });
  $("#epBtnFundo")?.addEventListener("click", () => {
    S.mapa.fundoClaro = !S.mapa.fundoClaro;
    sincronizarPreferenciasUI();
    try { localStorage.setItem(LS.mapa, JSON.stringify(S.mapa)); } catch (e) { /* */ }
    draw();
  });
  $("#epMapOpacity")?.addEventListener("input", () => {
    S.mapa.opacidade = Math.max(0, Math.min(100, Number($("#epMapOpacity").value) || 0));
    $("#epMapOpacityVal").textContent = Math.round(S.mapa.opacidade) + "%";
    try { localStorage.setItem(LS.mapa, JSON.stringify(S.mapa)); } catch (e) { /* */ }
    draw();
  });

  $("#epBaseOn")?.addEventListener("change", async () => {
    const marcar = $("#epBaseOn").checked;
    if (marcar && !S.projeto) {
      toast.warning("Base de fundo", "Analise o projeto antes de ligar a base operacional.");
      $("#epBaseOn").checked = false; S.mapa.baseOn = false; return;
    }
    S.mapa.baseOn = marcar;
    if (marcar) {
      try {
        mostrarLoading("Carregando base operacional (postes e redes)…");
        await carregarBaseFundo(false);
      } catch (e) {
        S.mapa.baseOn = false; $("#epBaseOn").checked = false;
        toast.warning("Base de fundo", e.message || String(e));
      } finally { ocultarLoading(); }
    }
    try { localStorage.setItem(LS.mapa, JSON.stringify(S.mapa)); } catch (e) { /* */ }
    draw();
  });
  $("#epBaseOpacity")?.addEventListener("input", () => {
    S.mapa.baseOpacidade = Math.max(0, Math.min(100, Number($("#epBaseOpacity").value) || 0));
    $("#epBaseOpacityVal").textContent = Math.round(S.mapa.baseOpacidade) + "%";
    try { localStorage.setItem(LS.mapa, JSON.stringify(S.mapa)); } catch (e) { /* */ }
    draw();
  });

  let timerBuscaCabos = 0;
  $("#epBuscaCabos")?.addEventListener("input", () => {
    S.filtroCaboTexto = String($("#epBuscaCabos").value || "");
    clearTimeout(timerBuscaCabos);
    timerBuscaCabos = setTimeout(renderCabos, 80);
  });

  $("#epBtnFit")?.addEventListener("click", () => { fitView(); draw(); });
  $("#epBtnZoomIn")?.addEventListener("click", () => zoomEm(1.25, S.canvas.w / 2, S.canvas.h / 2));
  $("#epBtnZoomOut")?.addEventListener("click", () => zoomEm(0.8, S.canvas.w / 2, S.canvas.h / 2));

  document.addEventListener("keydown", (ev) => {
    if (S.rot.ativo) {
      if (ev.key === "Enter") { ev.preventDefault(); confirmarRotacao(); return; }
      if (ev.key === "Escape") { ev.preventDefault(); cancelarRotacao(); return; }
    }
    if (S.modal) {
      if (ev.key === "Escape") { ev.preventDefault(); modaisApi?.fecharModal(); }
      return;
    }
    if (document.querySelector('.view[data-view="eproject"]')?.classList.contains("is-active") !== true) return;
    const tag = (document.activeElement && document.activeElement.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea" || tag === "select") return;
    const k = ev.key;
    if (k === " " || ev.code === "Space") { ev.preventDefault(); S.editor.espaco = true; return; }
    if (k === "Enter" && S.editor.pendenteDesenho && S.editor.pendenteDesenho.tipo === "polilinha") {
      ev.preventDefault();
      finalizarPolilinhaDesenho();
      return;
    }
    if (k === "Escape") {
      ev.preventDefault();
      const ed = S.editor;
      if (ed.arrastando) { ed.arrastando = null; editor.cancelarTransacao(editorCtx); return; }
      if (ed.arrastandoAnot) { ed.arrastandoAnot = null; editor.cancelarTransacao(editorCtx); return; }
      if (ed.arrastandoRemovido) { ed.arrastandoRemovido = null; editor.cancelarTransacao(editorCtx); return; }
      if (ed.textoDrag) { ed.textoDrag = null; editor.cancelarTransacao(editorCtx); return; }
      if (ed.arrastandoAnotCabo) { ed.arrastandoAnotCabo = null; editor.cancelarTransacao(editorCtx); return; }
      if (ed.arrastandoDxf) { ed.arrastandoDxf = null; editor.cancelarTransacao(editorCtx); return; }
      if (ed.pendenteDesenho) { ed.pendenteDesenho = null; draw(); return; }
      if (ed.pendenteCabo) { ed.pendenteCabo = null; draw(); return; }
      if (ed.ferramenta !== "select") { mudarFerramenta("select"); return; }
      ed.textoSelecionado = null;
      definirSelecao([], null);
      return;
    }
    const acao = acaoDoEvento(ev);
    if (!acao) return;
    ev.preventDefault();
    switch (acao) {
      case "selecionar": mudarFerramenta("select"); break;
      case "mover": mudarFerramenta("mover"); break;
      case "poste": mudarFerramenta("poste"); break;
      case "cabo-mt": mudarFerramenta("cabo-mt"); break;
      case "cabo-bt": mudarFerramenta("cabo-bt"); break;
      case "dividir": mudarFerramenta("dividir"); break;
      case "aparar": mudarFerramenta("aparar"); break;
      case "estender": mudarFerramenta("estender"); break;
      case "anotacao": mudarFerramenta("anotacao"); break;
      case "texto": mudarFerramenta("texto"); break;
      case "linha": mudarFerramenta("linha"); break;
      case "polilinha": mudarFerramenta("polilinha"); break;
      case "retangulo": mudarFerramenta("retangulo"); break;
      case "circulo": mudarFerramenta("circulo"); break;
      case "arco": mudarFerramenta("arco"); break;
      case "ajuda": modaisApi?.abrirModalAjuda(); break;
      case "desfazer": editor.desfazer(editorCtx); break;
      case "refazer": editor.refazer(editorCtx); break;
      case "copiar": copiarSelecaoUI(); break;
      case "colar": colarSelecaoUI(); break;
      case "selecionarTudo": selecionarTudo(); break;
      case "excluir":
        if (S.editor.textoSelecionado != null) {
          const idx = S.editor.textoSelecionado;
          S.editor.textoSelecionado = null;
          editor.executar("Excluir texto", () => editor.removerTextoEditor(idx), editorCtx);
          toast.success("Texto excluído", "");
        } else excluirSelecao();
        break;
      case "rotacionar": if (!S.modal) iniciarRotacao(); break;
      case "anotMais": if (!S.modal) ajustarEscalaAnotacao(0.1); break;
      case "anotMenos": if (!S.modal) ajustarEscalaAnotacao(-0.1); break;
      case "localizar": modaisApi?.abrirModalFind(); break;
      case "comando": cmdlineApi?.focar(); break;
      case "sidebar": alternarSidebar(); break;
      case "enquadrar": if (S.projeto) { fitView(); draw(); } break;
      case "snap":
        S.editor.snapOn = !S.editor.snapOn; atualizarToolbarEditor();
        toast.info("Snap", S.editor.snapOn ? "Ligado" : "Desligado");
        break;
      case "grade":
        S.editor.gridOn = !S.editor.gridOn; atualizarToolbarEditor();
        toast.info("Grade", S.editor.gridOn ? "Ligado" : "Desligado");
        break;
      case "orto":
        S.editor.orto = !S.editor.orto; atualizarToolbarEditor();
        toast.info("Orto", S.editor.orto ? "Ligado" : "Desligado");
        break;
    }
  });
  document.addEventListener("keyup", (ev) => {
    if (ev.key === " " || ev.code === "Space") S.editor.espaco = false;
  });
  window.addEventListener("resize", () => { if (isVisible()) { aplicarSidebarLargura(); resizeCanvas(); } });
  if (window.ResizeObserver) {
    try { new ResizeObserver(() => { if (isVisible()) resizeCanvas(); }).observe($("#epCanvasWrap")); } catch (e) { /* */ }
  }
}

function isVisible() {
  const view = document.querySelector('.view[data-view="eproject"]');
  return !!(view && view.classList.contains("is-active"));
}

function aplicarEstruturas(numeros) {
  if (!S.projeto) return;
  let alvos;
  if (numeros === null) alvos = S.projeto.postes.filter((p) => p.estruturaSugerida);
  else {
    const filtro = new Set(numeros);
    alvos = S.projeto.postes.filter((p) => filtro.has(p.numero) && p.estruturaSugerida);
  }
  if (!alvos.length) { toast.info("Estruturas", "Nenhum poste com sugestão de estrutura."); return; }
  editor.executar(numeros === null ? "Aplicar sugestão em todos os postes" : "Aplicar sugestão de estrutura", () => {
    for (const p of alvos) {
      const sug = p.estruturaSugerida;
      p.anotacaoOriginal = false;
      p.estruturasManter = []; p.estruturasInstalar = []; p.estruturasRemover = [];
      if (p.operacao === "Instalar" || p.operacao === "Substituir") p.estruturasInstalar = [sug];
      else if (p.operacao === "Manter") p.estruturasManter = [sug];
      else p.estruturasRemover = [sug];
    }
    revalidarEstruturas(S.projeto);
  }, editorCtx);
  toast.success("Estruturas aplicadas", `${alvos.length} poste(s) com a sugestão da angulação.`);
}

/* --------------------------------------------------------------- init ----- */
export function initEProject() {
  if (S.iniciado) return;
  if (!$("#epCanvas")) return;
  S.iniciado = true;
  S.tiles = new CacheTiles(agendarDraw);
  modaisApi = criarModais({
    renderTudo, draw: () => draw(), salvarTexto,
    executarEdicao: (desc, fn) => editor.executar(desc, fn, editorCtx),
    escolherArquivoProjeto, finalizarImportacao, novoDesenhoVazio, mudarFerramenta,
    abrirPropriedades: () => { selecionarAbaSidebar("detalhes"); renderDetalhes(); },
    ponteIniciar, ponteParar, ponteStatus,
    gerarArruamento, focarResultado,
    redefinirAnotacao: (numero) => {
      const p = acharPoste(numero);
      if (!p) return;
      editor.executar("Redefinir anotação " + p.id, () => { p.anotacaoPos = null; p.anotacaoOriginal = false; }, editorCtx);
      toast.success("Anotação", "Posição automática restaurada para " + p.id);
    },
    realocarAnotacao: (numero) => {
      const p = acharPoste(numero);
      if (!p) return;
      mudarFerramenta("anotacao");
      S.editor.selecionados = new Set([editor.chavePoste(numero)]);
      S.selecionado = { tipo: "poste", numero };
      atualizarSelecaoListas(); renderSelectionBar(); draw();
      toast.info("Mover anotação", "Arraste a bolha/texto de " + p.id + " no desenho. Para o campo Realocar estrutura, use o diálogo do poste.");
    },
  });
  iaApi = criarIA({
    analisarProjeto, exportarDxf, salvarJson, renderTudo,
    draw: () => draw(), nomeBaseSaida,
  });
  carregarPreferencias();
  carregarAtalhos();
  inicializarPainelTexto();
  editor.resetarEditor();
  cmdlineApi = iniciarCommandLine(executarComando);
  ligarEventos();
  aplicarSidebarUI();
  ligarCanvas();
  iaApi.iniciarIA();
  atualizarArquivosUI();
  renderProjTabs();
  renderTudo();
  atualizarToolbarEditor();
  bus.on("ui:view", (view) => {
    if (view === "eproject") {
      requestAnimationFrame(() => { resizeCanvas(); if (S.projeto && !S.view.fitted) { fitView(); draw(); } });
    }
  });
  bus.on("data:changed", () => {
    S.base = null;
    if (S.mapa.baseOn && S.projeto) {
      carregarBaseFundo(true).then(() => draw()).catch(() => {});
    }
  });
  requestAnimationFrame(() => { if (isVisible()) resizeCanvas(); });
  // gancho util para testes/E2E (nao interfere no uso normal)
  window.__eproject = {
    state: S,
    carregarDxf(nome, texto) {
      S.importPendente = S.importPendente || { dxf: null, xlsx: null };
      S.importPendente.dxf = { name: nome, path: "", text: texto, dwgInfo: null };
    },
    async carregarXlsx(nome, buffer) {
      S.importPendente = S.importPendente || { dxf: null, xlsx: null };
      S.importPendente.xlsx = { name: nome, path: "", buffer };
    },
    analisar: finalizarImportacao,
    novoDesenho: novoDesenhoVazio,
    projetos: () => S.projetos,
    ativarProjeto,
    fecharProjeto,
    exportarTexto: () => (S.projeto ? escreverDxf(S.projeto) : ""),
    editor,
    executarEdicao: (desc, fn) => editor.executar(desc, fn, editorCtx),
    cmdline: cmdlineApi,
    desfazer: () => editor.desfazer(editorCtx),
    refazer: () => editor.refazer(editorCtx),
    mudarFerramenta,
    calcular: rodarCalculo,
    limparCalculo,
    draw: () => draw(),
    abrirNovoProjeto: () => { S.importPendente = { dxf: null, xlsx: null }; modaisApi?.abrirModalNovoProjeto(); },
    abrirGeo: () => modaisApi?.abrirModalGeo(),
    inserirLayoutExterno,
    inserirLayoutNoProjeto,
  };
}
