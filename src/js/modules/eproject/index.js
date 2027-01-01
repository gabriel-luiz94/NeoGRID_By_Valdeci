/* Modulo Pre-processador eProject -> CadSuite (NeoGrid).
   Nova entrada da sidebar: importa DXF+XLSX do eProject, resolve blocos,
   cabos e estruturas, visualiza no canvas (com mapa e blocos CAD reais),
   permite editar e exporta o DXF final pronto para o CAD. */

import { $, $$ } from "../../core/dom.js";
import { bus } from "../../core/bus.js";
import { copyText } from "../../core/format.js";
import { toast } from "../../ui/toast.js";
import { escreverDxf, corAciAdaptativa, auditarTextoDxf, auditarProjetoDxf } from "./dxf.js";
import { lerDxfAsync } from "./dxf-async.js";
import { lerXlsx } from "./xlsx.js";
import { analisar, revalidarEstruturas, resumo, resumoStatusProjeto, projetoParaJson, projetoDeJson } from "./analise.js";
import { desenharMapa, CacheTiles } from "./mapa.js";
import {
  S, LS, escapeHtml, baseName, mostrarLoading, ocultarLoading, b64ParaBuffer, criarEditorEstado,
  acharPoste, acharTrecho, carregarPreferencias, salvarOpcoes, sincronizarPreferenciasUI,
} from "./estado.js";
import { criarModais } from "./modais.js";
import { desenharPreviewBloco } from "./blocos-preview.js";
import { criarIA } from "./ia.js";
import { carregarBaseFundo } from "./base.js";
import {
  criarBaseCapturada, transformInicialParaProjeto, calcularTransformDePares,
  aplicarTransformBase, transformBase, vistaMundoBaseCapturada, bboxMundoBaseCapturada,
  normalizarRotulosBase, linhasRotuloPosteBase, linhasRotuloInstBase, BASE_ROTULOS_PADRAO,
} from "./base-capturada.js";
import { sincronizarAncoragensBT, pontosTrechoProjeto, ancorasMundoPoste, blocoEfetivoPoste, ancoraMaisProxima, posicaoPosteRemovido, posicaoPosteInstalado, coordenadaPosteRemovida, definirPosicaoBlocoLivre } from "./ancoragem.js";
import { linhasAnotacaoPoste, anotacaoPoste, ANOT, bboxAnotacao, anotacaoCabo, contextoAnotacoesCabos, ANOT_CABO, medirAnguloEntreSegmentos, adicionarRamalPoste, removerRamalPoste } from "./anotacao.js";
import { htmlRamaisControles, ligarControlesRamais, normalizarQuantidadeRamal } from "./ramais-ui.js";
import { extrairArruamento } from "./arruamento.js";
import { carregarAtalhos, acaoDoEvento, atalhoDe, ACOES_ATALHO } from "./atalhos.js";
import { iniciarCommandLine, parseDistanciaMover } from "./cmdline.js";
import * as editor from "./editor.js";
import { descricaoFinal } from "./catalogo.js";
import { ESTRUTURAS, buscarEstruturas } from "./estruturas-catalogo.js";
import { estiloTexto, caixaTexto, mundoParaLocal, localParaMundo, ESTILOS_TEXTO, normalizarEstilo, normalizarHalign, normalizarValign, layoutTextoMundo, layoutTextoMundoCache, bboxTextoPrim, parseMtextDxf, quebrarMtextRuns, FATOR_CAP_ARIAL, larguraMtextTexto } from "./texto.js";
import { geoConfig, temGeo, definirGeo, detectarGeo, utmDeDesenho, desenhoDeUtm, bboxDesenho } from "./geo.js";
import { abrirColorPicker, atualizarBotaoCor, htmlBotaoCor, normalizarCor, cssDaCor, rotuloCor } from "./cores.js";
import { obterDisplayListDxf } from "./display-list.js";
import { padronizarProjeto, OPCOES_PADRONIZACAO_PADRAO } from "./padronizacao.js";
import { perfilAtivo, registrarOuvintePerfil, atualizarPerfil, exportarCodigoPerfil, perfilEmbutido } from "./perfil.js";
import { ACOES_BARRA, barraAcoesIds, carregarBarraAcoes, salvarBarraAcoes, restaurarBarraAcoesPadrao, carregarPosicaoBarra, posicaoBarraAtual } from "./barra-acoes.js";
import {
  resolverBlocoPoste, blocosEstruturaPoste, normalizarEscalaBloco, formatarFatorEscala,
  transformEstruturaPoste, transformEstruturaMundo, definirTransformEstruturaPoste, chaveEstrutura,
  carregarBlocosUsuario, registrarOuvinteBlocos, mapaBlocosEfetivo, codigosEstruturasUsuario,
  listarBibliotecaBlocos,
} from "./blocos-usuario.js";
import { listarBlocosDoProjeto, instanciarBlocoDoProjeto } from "./blocos-projeto.js";
import {
  quantidadePostesDe, posicoesPostes, normalizarPostesExtras, normalizarQuantidadePostes,
  codigoAnotacaoPoste, offsetPrincipalDe, definirOffsetPrincipalPoste,
  centralizarPostesNoPonto, MAX_POSTES_POR_PONTO,
} from "./postes.js";
import { detectarAmarracoesPoste, redesDoPoste } from "./vao-regulador.js";
import {
  CERCA, CERCA_CFG_PADRAO, limparPontosCerca, comprimentoCaminho,
  entidadeCercaConvertevel, desenharPadraoCerca, converterSelecaoEmCercaPadrao,
  converterEntidadesSimplesParaCerca, criarEntidadeCercaPolilinha,
  grupoAnotacaoCerca, moverAnotacaoCerca,
} from "./cerca.js";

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
    else if (S.selecionado.tipo === "estrutura") {
      const pe = acharPoste(S.selecionado.numero);
      const ok = pe && blocosEstruturaPoste(pe).some((it) => it.chave === S.selecionado.chave);
      if (!ok) S.selecionado = null;
    }
  }
  if (ed.selecionados.size) {
    const k = Array.from(ed.selecionados)[ed.selecionados.size - 1];
    if (!S.selecionado) {
      if (k.startsWith("poste:")) S.selecionado = { tipo: "poste", numero: Number(k.slice(6)) };
      else S.selecionado = { tipo: "trecho", idx: Number(k.slice(7)) };
    }
  } else if (!(S.selecionado && S.selecionado.tipo === "estrutura")) {
    S.selecionado = null;
  }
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
  if (itens && itens.length && S.calculo && S.calculo.porPoste) cancelarCalculoPorPoste();
  S.editor.textoSelecionado = null;
  S.editor.dxfSel = null;
  const uniq = new Map();
  for (const it of itens || []) if (it) uniq.set(chaveItem(it), it);
  S.editor.selecionados = new Set(uniq.keys());
  S.selecionado = primario || (uniq.size ? Array.from(uniq.values())[uniq.size - 1] : null);
  if (uniq.size) S.sidebarManual = false;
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
    dividir: "Dividir", aparar: "Aparar", estender: "Estender", trim: "TRIM", dan: "DAN", texto: "Texto",
    linha: "Linha", polilinha: "Polilinha", retangulo: "Retângulo", circulo: "Círculo", arco: "Arco", viewport: "Viewport",
    cerca: "Cerca", "cerca-padrao": "Cerca padrão", "cerca-converter": "Converter cerca", "cerca-converter-padrao": "Converter cerca padrão" };
  const stTool = $("#epStatusTool");
  if (stTool) {
    stTool.textContent = ed.movendoBase ? "Mover base" : ed.atribuindoPoste ? "Atribuir poste"
      : (nomes[ed.ferramenta] || ed.ferramenta);
  }
  $("#epBtnMoverBase")?.classList.toggle("active", !!ed.movendoBase);
  $("#epBtnAtribuirPoste")?.classList.toggle("active", !!ed.atribuindoPoste);
}

const FONT_UI = '"Inter Variable", "Inter", "Segoe UI", system-ui, sans-serif';
const FONT_ANOT = 'Arial, Helvetica, sans-serif';

/* ------------------------------------------------- projetos em abas ------- */
let seqProjeto = 0;
function estadoCalculoInicial() {
  const atual = S.calculo || {};
  return {
    resultado: null, carregando: false, erro: null,
    mostrarVisual: atual.mostrarVisual !== false,
    mostrarAngulos: atual.mostrarAngulos !== false,
    mostrarVetor: atual.mostrarVetor !== false,
    area: atual.area === "rural" ? "rural" : "urbana",
    filtro: "todos", selecionado: null, desatualizado: false, porPoste: null, offsets: {},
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
  let tab = nome || "detalhes";
  // Abas Pendências/Postes/Cabos foram retiradas; qualquer chamada antiga
  // redireciona para o card contextual em Detalhes.
  if (tab === "pendencias" || tab === "postes" || tab === "cabos" || tab === "calculo") tab = "detalhes";
  S.tab = tab;
  $$("#epTabs .ep-tab").forEach((b) => b.classList.toggle("active", b.dataset.epTab === S.tab));
  $$(".ep-panel").forEach((p) => p.classList.toggle("active", p.id === "epPanel" + S.tab[0].toUpperCase() + S.tab.slice(1)));
  aplicarSidebarUI();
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
  S.editor.mouseMundo = null;
  S.editor.mouseScreen = null;
  S.editor.dxfSel = null;
  S.editor.selecionados = new Set();
  S.editor.textoSelecionado = null;
  S.editor.marquee = null;
  S.editor.arrastandoDxf = null;
  S.editor.pendenteDesenho = null;
  S.editor.pendenteCabo = null;
  S.editor.pendenteViewport = null;
  S.editor.cercaDesenho = null;
  S.editor.cercaMarquee = null;
  S.editor.cercaSel = [];
  S.editor.blocoInserir = null;
  S.editor.viewportAtivo = null;
  S.editor.arrastandoVp = null;
  S.editor.arrastandoMulti = null;
  S.editor.arrastando = null;
  S.editor.deslocandoPoste = null;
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
  S._bgStale = false;
  S._vistaInterageAte = 0;
  S._projToken = (S._projToken || 0) + 1;
  renderLayoutTabs();
  atualizarSelecaoListas();
  renderSelectionBar();
  renderDetalhes();
  atualizarToolbarEditor();
  draw();
  if ($("#epHud")) $("#epHud").textContent = layoutAtivo() ? ("Layout " + layoutAtivo().nome) : "Modelo";
  agendarAutosaveProjeto();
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
    S.editor.pendenteViewport = null;
    const salvo = (S.editor.viewsPorEspaco || {})["modelo"];
    if (salvo && salvo.scale > 0) S.view = { ...salvo };
    else fitView();
    S._bgKey = null;
    S._bgStale = false;
    S._vistaInterageAte = 0;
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
  if (S.editor && S.editor.deslocandoPoste) finalizarDeslocamentoPoste();
  if (S.editor && S.editor.movendoBase) finalizarMoverBase(true);
  if (S.editor && S.editor.atribuindoPoste) finalizarAtribuicaoPoste();
  finalizarMoverCAD();
  const atalhos = S.editor ? S.editor.atalhos : {};
  S.projetoAtivoId = tab.id;
  S.projeto = tab.projeto || null;
  S.dxf = tab.dxf || null; S.xlsx = tab.xlsx || null; S.xlsRes = tab.xlsRes || null;
  S.dxfRes = tab.dxfRes || null; S.dwgInfo = tab.dwgInfo || null;
  S.view = tab.view || { scale: 1, ox: 0, oy: 0, fitted: false };
  S.editor = tab.editor || criarEditorEstado();
  if (S.editor.ferramenta === "mover") S.editor.ferramenta = "select";
  S.editor.moverCAD = null;
  if (!S.editor.atalhos || !Object.keys(S.editor.atalhos).length) S.editor.atalhos = atalhos || {};
  S.calculo = tab.calculo || estadoCalculoInicial();
  S.selecionado = tab.selecionado || null;
  S.sidebarManual = false;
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
    if (S.editor && S.editor.deslocandoPoste) finalizarDeslocamentoPoste();
    if (S.editor && S.editor.movendoBase) finalizarMoverBase(true);
    if (S.editor && S.editor.atribuindoPoste) finalizarAtribuicaoPoste();
    S.projetoAtivoId = null; S.projeto = null; S.dxf = null; S.xlsx = null; S.xlsRes = null;
    S.dxfRes = null; S.dwgInfo = null; S.selecionado = null; S.base = null; S.baseRevisao = null;
    finalizarMoverCAD();
    S.editor = criarEditorEstado(); S.calculo = estadoCalculoInicial(); S.selecaoCabos = new Set();
    S.sidebarManual = false;
    S._projToken = (S._projToken || 0) + 1; S._bgKey = null;
    renderProjTabs(); atualizarArquivosUI(); renderTudo(); atualizarToolbarEditor(); draw();
    if (epAutosavePronto) { epAutosaveSujo = true; void salvarAutosaveAgora(); }
    return;
  }
  if (eraAtivo) {
    const prox = S.projetos[Math.min(idx, S.projetos.length - 1)];
    S.projetoAtivoId = null;
    carregarProjetoNaTela(prox);
  } else {
    renderProjTabs();
    agendarAutosaveProjeto();
  }
}
function nomeProjetoSugerido(dxf, xlsx) {
  const bruto = (dxf && (dxf.name || dxf.path)) || (xlsx && (xlsx.name || xlsx.path)) || "";
  let nome = baseName(bruto).replace(/\.(dxf|dwg|xlsx|json)$/i, "").replace(/_DXF$/i, "").replace(/_PROJETO$/i, "");
  if (!nome) nome = "Projeto " + (seqProjeto + 1);
  const usados = new Set((S.projetos || []).map((t) => t.nome));
  let final = nome, n = 2;
  while (usados.has(final)) final = `${nome} (${n++})`;
  return final;
}
function criarAbaProjeto(opts) {
  if (S.editor && S.editor.deslocandoPoste) finalizarDeslocamentoPoste();
  if (S.editor && S.editor.movendoBase) finalizarMoverBase(true);
  if (S.editor && S.editor.atribuindoPoste) finalizarAtribuicaoPoste();
  finalizarMoverCAD();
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
  S.sidebarManual = false; S.sidebarOculta = false;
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
    inp.accept = kind === "xlsx" ? ".xlsx" : (kind === "json" ? ".json,application/json" : ".dxf,.dwg");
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

/* Le um JSON de biblioteca de blocos escolhido pelo usuario. */
async function lerArquivoBlocosJson() {
  try {
    const r = await lerArquivoEscolhidoProjeto("json");
    if (!r || r.canceled) return { canceled: true };
    if (r.error) throw new Error(r.error);
    const buffer = r.buffer instanceof ArrayBuffer ? r.buffer
      : new Uint8Array(b64ParaBuffer(r.base64 || "")).buffer;
    return {
      ok: true,
      canceled: false,
      name: r.name || baseName(r.path || "") || "blocos.json",
      text: new TextDecoder("utf-8").decode(buffer),
    };
  } catch (e) {
    toast.error("Leitura do JSON", e && e.message ? e.message : String(e));
    return { canceled: false, error: e && e.message ? e.message : String(e) };
  }
}
/* Le um DXF/DWG escolhido para a biblioteca de blocos (sem alterar o projeto). */
async function lerArquivoBlocosDxf() {
  try {
    const r = await lerArquivoEscolhidoProjeto("dxf");
    if (!r || r.canceled) return { canceled: true };
    if (r.error) throw new Error(r.error);
    let nome = r.name || baseName(r.path || "") || "blocos.dxf";
    let buffer = r.buffer instanceof ArrayBuffer ? r.buffer : new Uint8Array(b64ParaBuffer(r.base64 || "")).buffer;
    if (/\.dwg$/i.test(nome)) {
      if (!window.desktop?.eprojectConvertDwg) throw new Error("Abrir DWG requer o app desktop (conversão nativa acadrust) ou salve como DXF no nanoCAD.");
      mostrarLoading("Convertendo DWG para DXF…");
      const conv = await window.desktop.eprojectConvertDwg(r.path || nome);
      if (!conv || !conv.ok) throw new Error((conv && conv.error) || "Falha ao converter DWG.");
      buffer = b64ParaBuffer(conv.base64 || "");
      nome = conv.name || nome.replace(/\.dwg$/i, ".dxf");
    }
    const text = new TextDecoder("utf-8").decode(buffer);
    return { ok: true, name: nome, text };
  } catch (e) {
    return { ok: false, error: e.message || String(e) };
  } finally {
    ocultarLoading();
  }
}

async function escolherArquivoProjeto(kind) {
  if (!S.importPendente) S.importPendente = { dxf: null, xlsx: null, json: null };
  try {
    const r = await lerArquivoEscolhidoProjeto(kind);
    if (!r || r.canceled) return { canceled: true };
    if (r.error) throw new Error(r.error);
    if (kind === "json") {
      const buffer = r.buffer instanceof ArrayBuffer ? r.buffer : new Uint8Array(r.base64 ? b64ParaBuffer(r.base64) : []).buffer;
      const texto = new TextDecoder("utf-8").decode(buffer);
      S.importPendente.json = { name: r.name || "projeto.json", path: r.path || "", texto };
      S.importPendente.dxf = null;
      S.importPendente.xlsx = null;
      toast.success("JSON selecionado", S.importPendente.json.name);
      return { ok: true, name: S.importPendente.json.name };
    }
    S.importPendente.json = null;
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
  if (!pend || !(pend.dxf || pend.xlsx || pend.json)) throw new Error("Escolha ao menos um JSON, DXF/DWG ou XLSX.");
  mostrarLoading("Pré-processando o projeto…");
  try {
    if (pend.json) {
      await new Promise((r) => setTimeout(r, 20));
      const projeto = projetoDeJson(pend.json.texto);
      const tab = criarAbaProjeto({
        nome: nomeProjetoSugerido({ name: pend.json.name, path: pend.json.path }, null),
        projeto, dxf: null, xlsx: null, xlsRes: null, dxfRes: null, dwgInfo: null,
      });
      S.importPendente = { dxf: null, xlsx: null, json: null };
      const r = resumo(projeto);
      toast.success("Projeto reconstruído do JSON", `${tab.nome} · ${r.postes} postes · ${r.trechos} trechos · ${(projeto.desenho || []).length} elemento(s) de desenho`);
      return tab;
    }
    await new Promise((r) => setTimeout(r, 20));
    const dxfRes = pend.dxf ? await lerDxfAsync(pend.dxf.text, { toleranciaPoste: S.opcoes.toleranciaPoste }) : null;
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
    S.importPendente = { dxf: null, xlsx: null, json: null };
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
      const res = await lerDxfAsync(texto, { toleranciaPoste: S.opcoes.toleranciaPoste });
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

function enquadrarComBaseCapturada() {
  const bc = baseCapturadaAtual();
  const bb = bc ? bboxMundoBaseCapturada(bc) : null;
  const c = S.canvas;
  if (!bb || !c.w || !c.h) { fitView(); return; }
  let minx = bb.minx, maxx = bb.maxx, miny = bb.miny, maxy = bb.maxy;
  const temProjeto = S.projeto && ((S.projeto.postes || []).length || (S.projeto.trechos || []).length
    || (S.projeto.desenho || []).length || (S.projeto.textos || []).length);
  if (temProjeto) {
    const proj = boundsConteudoModelo();
    if (proj) {
      minx = Math.min(minx, proj.x1); maxx = Math.max(maxx, proj.x2);
      miny = Math.min(miny, proj.y1); maxy = Math.max(maxy, proj.y2);
    }
  }
  const pad = 70;
  const larg = Math.max(1e-6, maxx - minx);
  const alt = Math.max(1e-6, maxy - miny);
  let sc = Math.min((c.w - pad * 2) / larg, (c.h - pad * 2) / alt);
  if (!Number.isFinite(sc) || sc <= 0) sc = 1;
  sc = Math.max(sc, 1e-4);
  const cx = (minx + maxx) / 2, cy = (miny + maxy) / 2;
  S.view = { scale: sc, ox: c.w / 2 - cx * sc, oy: c.h / 2 + cy * sc, fitted: true };
}

/* Recebe a area capturada no mapa operacional e a coloca como base de fundo
   manipulavel do projeto ativo (ou de um novo desenho, se nenhum estiver aberto). */
async function receberAreaDoMapa(dados) {
  if (!dados || typeof dados !== "object") {
    toast.warning("Base do mapa", "Dados da área inválidos.");
    return false;
  }
  const total = (Array.isArray(dados.postes) ? dados.postes.length : 0)
    + (Array.isArray(dados.inst) ? dados.inst.length : 0)
    + (Array.isArray(dados.bt) ? dados.bt.length : 0)
    + (Array.isArray(dados.mt) ? dados.mt.length : 0);
  if (!total) {
    toast.warning("Base do mapa", "A área selecionada não tem postes, equipamentos ou redes.");
    return false;
  }
  let criouProjeto = false;
  if (!S.projeto) { novoDesenhoVazio(); criouProjeto = true; }
  const substituindo = !!baseCapturadaAtual();
  if (S.editor.movendoBase) finalizarMoverBase(true);
  if (S.editor.atribuindoPoste) finalizarAtribuicaoPoste();
  const bc = criarBaseCapturada(dados);
  if (!bc.resumo.elementos) {
    toast.warning("Base do mapa", "A área selecionada não contém elementos válidos.");
    return false;
  }
  const c = S.canvas;
  const centro = s2w((c.w || 800) / 2, (c.h || 600) / 2);
  bc.transform = transformInicialParaProjeto(bc, S.projeto, centro);
  editor.executar("Receber base do mapa", () => { S.projeto.baseCapturada = bc; }, editorCtx);
  if (criouProjeto && dados.nome) {
    const t = abaAtiva();
    if (t) { t.nome = String(dados.nome); renderProjTabs(); }
  }
  S.mapa.baseCapOn = true;
  if ($("#epBaseCapOn")) $("#epBaseCapOn").checked = true;
  try { localStorage.setItem(LS.mapa, JSON.stringify(S.mapa)); } catch (e) { /* */ }
  S.baseHover = null; S.hover = null;
  enquadrarComBaseCapturada();
  draw();
  const r = bc.resumo;
  toast.success(substituindo ? "Base do mapa substituída" : "Base do mapa recebida", `${r.postes} poste(s), ${r.inst} equipamento(s), ${r.bt} trecho(s) BT e ${r.mt} MT — use "Mover base" e "Atribuir poste" para ajustar.`);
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

/* Captura a tela atual do canvas e os metadados da viewport para a IA.
   A imagem resultante e anexada como mensagem multimodal; a transformacao
   mundo<->tela permite ao modelo relacionar pixels e coordenadas. */
function capturarTelaIA() {
  if (!S.projeto) return { ok: false, erro: "Nenhum projeto analisado para capturar a tela." };
  const cv = $("#epCanvas");
  if (!cv || !S.canvas || !S.canvas.w || !S.canvas.h) return { ok: false, erro: "Canvas indisponível." };
  try { draw(); } catch (e) { /* usa o ultimo frame */ }
  let dataUrl = "";
  let mime = "image/png";
  try {
    dataUrl = cv.toDataURL("image/png");
    // Canvas muito grande/denso pode passar do limite de anexo: reduz para JPEG.
    if (dataUrl.length > 7_000_000) {
      const maxLado = 1800;
      const fator = Math.min(1, maxLado / Math.max(cv.width, cv.height));
      const off = document.createElement("canvas");
      off.width = Math.max(1, Math.round(cv.width * fator));
      off.height = Math.max(1, Math.round(cv.height * fator));
      const octx = off.getContext("2d");
      octx.fillStyle = fundoClaro() ? "#ffffff" : "#0b0d12";
      octx.fillRect(0, 0, off.width, off.height);
      octx.drawImage(cv, 0, 0, off.width, off.height);
      dataUrl = off.toDataURL("image/jpeg", 0.86);
      mime = "image/jpeg";
    }
  } catch (e) {
    return { ok: false, erro: e.message || String(e) };
  }
  if (!dataUrl) return { ok: false, erro: "Não foi possível capturar o canvas." };
  const c = S.canvas, view = S.view || {};
  const escala = Number(view.scale) || 1;
  const ox = Number(view.ox) || 0, oy = Number(view.oy) || 0;
  const r4 = (v) => Math.round(Number(v) * 10000) / 10000;
  const centro = s2w(c.w / 2, c.h / 2);
  const ed = S.editor || {};
  const selPostes = Array.from(ed.selecionados || []).filter((k) => String(k).startsWith("poste:")).map((k) => Number(String(k).slice(6)));
  const selCabos = Array.from(ed.selecionados || []).filter((k) => String(k).startsWith("trecho:")).map((k) => Number(String(k).slice(7)));
  const tela = {
    origem: "captura_do_canvas",
    espaco: ed.espacoAtivo || "modelo",
    viewport: {
      escala: r4(escala),
      ox: r4(ox), oy: r4(oy),
      largura_px: c.w, altura_px: c.h, dpr: c.dpr || 1,
      centro_mundo: [r4(centro[0]), r4(centro[1])],
      mundo_para_tela: "sx = ox + x*escala; sy = oy - y*escala",
      tela_para_mundo: "x = (sx - ox)/escala; y = (oy - sy)/escala",
    },
    selecao: {
      postes: selPostes.map((n) => "P" + n),
      cabos: selCabos.map((i) => {
        const t = S.projeto.trechos && S.projeto.trechos[i];
        return t ? (t.id || `${t.rede || ""}:P${t.origem ?? "?"}-P${t.destino ?? "?"}`) : ("#" + i);
      }),
      texto: ed.textoSelecionado != null ? ed.textoSelecionado : null,
      entidade: ed.dxfSel && ed.dxfSel.entIdx != null ? ed.dxfSel.entIdx : null,
    },
    ferramenta: ed.ferramenta || "",
    contagens: {
      postes: (S.projeto.postes || []).length, trechos: (S.projeto.trechos || []).length,
      textos: (S.projeto.textos || []).length, desenho: (S.projeto.desenho || []).length,
    },
  };
  return { ok: true, dataUrl, mime, tela };
}

async function exportarDxf(caminhoDireto) {
  if (!S.projeto) { toast.warning("Exportar", "Analise o projeto antes de gerar o DXF."); return { ok: false }; }
  try {
    mostrarLoading("Gerando DXF no padrão CadSuite…");
    await new Promise((r) => setTimeout(r, 20));
    const conteudo = escreverDxf(S.projeto);
    const auditoria = auditarTextoDxf(conteudo);
    if (!auditoria.ok) throw new Error("Validação DXF: " + (auditoria.erros[0] || "erro desconhecido"));
    if (auditoria.avisos.length) console.warn("Auditoria DXF (avisos):", auditoria.avisos);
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

async function exportarDwg() {
  if (!S.projeto) { toast.warning("Exportar", "Analise o projeto antes de gerar o DWG."); return { ok: false }; }
  if (!window.desktop?.eprojectExportDwg) {
    toast.warning("Exportar DWG", "DWG só no app desktop. Gere o DXF final e converta no CAD.");
    return { ok: false, erro: "indisponivel" };
  }
  try {
    mostrarLoading("Gerando DWG (R2000)…");
    await new Promise((r) => setTimeout(r, 20));
    const conteudo = escreverDxf(S.projeto);
    const auditoria = auditarTextoDxf(conteudo);
    if (!auditoria.ok) throw new Error("Validação DXF: " + (auditoria.erros[0] || "erro desconhecido"));
    if (auditoria.avisos.length) console.warn("Auditoria DXF (avisos):", auditoria.avisos);
    const r = await window.desktop.eprojectExportDwg(conteudo);
    if (r && r.ok) {
      toast.success("DWG gerado", r.path || "", {
        actionLabel: "Revelar",
        action: () => window.desktop?.revealFile?.(r.path),
      });
      return { ok: true, caminho: r.path };
    }
    if (r && r.canceled) return { ok: false, cancelado: true };
    toast.error("Falha ao gerar DWG", (r && r.error) || "erro desconhecido");
    return { ok: false, erro: r && r.error };
  } catch (e) {
    toast.error("Falha ao gerar DWG", e.message || String(e));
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

/* ------------------------------------------ autosave / recuperacao -------- */
// O frontend usa porta fixa em producao, mas o progresso do NeoCAD precisa
// sobreviver a fechamento inesperado. O snapshot completo das abas fica em
// app_data/eproject/autosave.json (escrita atomica no processo Rust).
const EP_AUTOSAVE_SCHEMA = "neogrid-eproject-autosave-v1";
const EP_AUTOSAVE_LOCAL_KEY = "neogrid_eproject_autosave_v1";
const EP_AUTOSAVE_DEBOUNCE_MS = 700;
let epAutosavePronto = false;
let epAutosaveTimer = 0;
let epAutosaveSujo = false;
let epAutosaveSalvando = false;
let epAutosaveUltimoJson = "";

export function serializarProjetoAutosave(projeto) {
  if (!projeto) return null;
  const dados = projetoParaJson(projeto);
  return {
    dados,
    extras: {
      layouts: clonarEntidade(projeto.layouts || []),
      arruamento: clonarEntidade(projeto.arruamento || null),
      blocosOriginais: clonarEntidade(projeto.blocosOriginais || {}),
      temXdataCadsuite: !!projeto.temXdataCadsuite,
      desenhoVinculado: clonarEntidade((projeto.desenho || []).filter((e) => e && e.vinculoProjeto)),
    },
  };
}
export function restaurarProjetoAutosave(saved) {
  if (!saved || typeof saved !== "object") return null;
  const dados = saved.dados || saved;
  const projeto = projetoDeJson(clonarEntidade(dados));
  const extras = saved.extras || {};
  if (Array.isArray(extras.layouts)) projeto.layouts = clonarEntidade(extras.layouts);
  if (extras.arruamento) projeto.arruamento = clonarEntidade(extras.arruamento);
  if (extras.blocosOriginais && typeof extras.blocosOriginais === "object") {
    projeto.blocosOriginais = clonarEntidade(extras.blocosOriginais);
  }
  projeto.temXdataCadsuite = !!extras.temXdataCadsuite;
  if (Array.isArray(extras.desenhoVinculado) && extras.desenhoVinculado.length) {
    const existentes = Array.isArray(projeto.desenho) ? projeto.desenho : [];
    projeto.desenho = existentes.concat(clonarEntidade(extras.desenhoVinculado));
  }
  projeto._desenhoRev = 1;
  return projeto;
}
function serializarEditorAutosave(ed) {
  const e = ed || {};
  const filtros = {};
  if (e.filtros && typeof e.filtros === "object") {
    for (const k of Object.keys(e.filtros)) filtros[k] = !!e.filtros[k];
  }
  return {
    snapOn: e.snapOn !== false,
    gridOn: e.gridOn !== false,
    gridPasso: Number(e.gridPasso) || 1,
    orto: !!e.orto,
    layersOcultas: e.layersOcultas ? Array.from(e.layersOcultas) : [],
    mostrarDesenho: e.mostrarDesenho !== false,
    mostrarAngulacao: !!e.mostrarAngulacao,
    mostrarAncoras: e.mostrarAncoras !== false,
    filtros,
    corDesenho: Number(e.corDesenho) || 7,
    espacoAtivo: e.espacoAtivo || "modelo",
    viewsPorEspaco: clonarEntidade(e.viewsPorEspaco || {}),
    desenhoExtra: clonarEntidade(e.desenhoExtra || []),
  };
}
function criarEditorDeAutosave(data, atalhos) {
  const ed = criarEditorEstado();
  ed.atalhos = atalhos || {};
  if (!data || typeof data !== "object") return ed;
  ed.snapOn = data.snapOn !== false;
  ed.gridOn = data.gridOn !== false;
  if (Number(data.gridPasso) > 0) ed.gridPasso = Number(data.gridPasso);
  ed.orto = !!data.orto;
  ed.layersOcultas = new Set(Array.isArray(data.layersOcultas) ? data.layersOcultas : []);
  ed.mostrarDesenho = data.mostrarDesenho !== false;
  ed.mostrarAngulacao = !!data.mostrarAngulacao;
  ed.mostrarAncoras = data.mostrarAncoras !== false;
  if (data.filtros && typeof data.filtros === "object") ed.filtros = Object.assign(ed.filtros, data.filtros);
  if (Number(data.corDesenho)) ed.corDesenho = Number(data.corDesenho);
  ed.espacoAtivo = data.espacoAtivo || "modelo";
  ed.viewsPorEspaco = data.viewsPorEspaco && typeof data.viewsPorEspaco === "object" ? data.viewsPorEspaco : {};
  ed.desenhoExtra = Array.isArray(data.desenhoExtra) ? data.desenhoExtra : [];
  return ed;
}
export function serializarEstadoProjetoAutosave() {
  if (S.projetoAtivoId) salvarEstadoProjetoAtivo();
  return {
    schema: EP_AUTOSAVE_SCHEMA,
    savedAt: Date.now(),
    activeId: S.projetoAtivoId,
    seqProjeto,
    tabs: (S.projetos || []).map((tab) => ({
      id: tab.id,
      nome: tab.nome || "",
      arquivoSalvo: tab.arquivoSalvo || "",
      projeto: serializarProjetoAutosave(tab.projeto),
      dxf: tab.dxf ? { name: tab.dxf.name || "", path: tab.dxf.path || "" } : null,
      dwgInfo: tab.dwgInfo || null,
      xlsx: tab.xlsx ? { name: tab.xlsx.name || "", path: tab.xlsx.path || "" } : null,
      view: tab.view ? {
        scale: Number(tab.view.scale) || 1,
        ox: Number(tab.view.ox) || 0,
        oy: Number(tab.view.oy) || 0,
        fitted: !!tab.view.fitted,
      } : null,
      editor: serializarEditorAutosave(tab.editor),
      calculo: tab.calculo ? {
        area: tab.calculo.area === "rural" ? "rural" : "urbana",
        mostrarVisual: tab.calculo.mostrarVisual !== false,
        mostrarAngulos: tab.calculo.mostrarAngulos !== false,
        mostrarVetor: tab.calculo.mostrarVetor !== false,
      } : null,
      selecionado: tab.selecionado ? clonarEntidade(tab.selecionado) : null,
      tab: tab.tab || "detalhes",
      filtroProb: tab.filtroProb || "todos",
      filtroCabo: tab.filtroCabo || "todos",
      filtroCaboTexto: tab.filtroCaboTexto || "",
      selecaoCabos: tab.selecaoCabos ? Array.from(tab.selecaoCabos) : [],
    })),
  };
}
export function restaurarEstadoProjetoAutosave(estado) {
  if (!estado || estado.schema !== EP_AUTOSAVE_SCHEMA || !Array.isArray(estado.tabs) || !estado.tabs.length) return false;
  const atalhos = S.editor ? S.editor.atalhos : {};
  const tabs = [];
  for (const item of estado.tabs) {
    let projeto = null;
    try { projeto = restaurarProjetoAutosave(item.projeto); } catch (e) { projeto = null; }
    if (!projeto) continue;
    const id = item.id || ("proj" + (++seqProjeto));
    const tab = {
      id,
      nome: item.nome || id,
      projeto,
      arquivoSalvo: item.arquivoSalvo || "",
      dxf: item.dxf ? { name: item.dxf.name || "", path: item.dxf.path || "", text: "", dwgInfo: item.dwgInfo || null } : null,
      xlsx: item.xlsx ? { name: item.xlsx.name || "", path: item.xlsx.path || "" } : null,
      xlsRes: null, dxfRes: null, dwgInfo: item.dwgInfo || null,
      view: item.view ? {
        scale: Number(item.view.scale) || 1,
        ox: Number(item.view.ox) || 0,
        oy: Number(item.view.oy) || 0,
        fitted: !!item.view.fitted,
      } : null,
      editor: criarEditorDeAutosave(item.editor, atalhos),
      calculo: Object.assign(estadoCalculoInicial(), item.calculo || {}),
      selecionado: item.selecionado ? clonarEntidade(item.selecionado) : null,
      base: null, baseRevisao: null,
      filtroProb: item.filtroProb || "todos",
      filtroCabo: item.filtroCabo || "todos",
      filtroCaboTexto: item.filtroCaboTexto || "",
      selecaoCabos: new Set(Array.isArray(item.selecaoCabos) ? item.selecaoCabos : []),
      tab: item.tab || "detalhes",
    };
    if (tab.selecionado && tab.selecionado.tipo === "poste" && !acharPosteEm(projeto, tab.selecionado.numero)) tab.selecionado = null;
    if (tab.selecionado && tab.selecionado.tipo === "trecho" && !(projeto.trechos || [])[tab.selecionado.idx]) tab.selecionado = null;
    const mid = /^proj(\d+)$/.exec(id);
    if (mid) seqProjeto = Math.max(seqProjeto, Number(mid[1]) || 0);
    tabs.push(tab);
  }
  if (!tabs.length) return false;
  S.projetos = tabs;
  if (Number.isFinite(Number(estado.seqProjeto))) seqProjeto = Math.max(seqProjeto, Number(estado.seqProjeto));
  S.projetoAtivoId = null;
  const ativo = tabs.find((t) => t.id === estado.activeId) || tabs[0];
  carregarProjetoNaTela(ativo);
  return true;
}
function acharPosteEm(projeto, numero) {
  return !!(projeto && Array.isArray(projeto.postes) && projeto.postes.some((p) => p && p.numero === Number(numero)));
}
async function lerAutosaveProjeto() {
  const d = typeof window !== "undefined" ? window.desktop : null;
  if (d && typeof d.eprojectAutosaveRead === "function") {
    const r = await d.eprojectAutosaveRead();
    if (r && r.found && typeof r.json === "string" && r.json) return { found: true, json: r.json, path: r.path || "" };
    return { found: false };
  }
  try {
    const json = localStorage.getItem(EP_AUTOSAVE_LOCAL_KEY);
    return json ? { found: true, json, path: "localStorage" } : { found: false };
  } catch (e) { return { found: false }; }
}
async function gravarAutosaveProjeto(json) {
  const d = typeof window !== "undefined" ? window.desktop : null;
  if (d && typeof d.eprojectAutosaveWrite === "function") {
    const r = await d.eprojectAutosaveWrite(json);
    if (r && r.ok) return { ok: true, path: r.path || "" };
    return { ok: false, erro: (r && r.error) || "falha ao gravar autosave" };
  }
  try {
    localStorage.setItem(EP_AUTOSAVE_LOCAL_KEY, json);
    return { ok: true, path: "localStorage" };
  } catch (e) {
    return { ok: false, erro: e && e.message ? e.message : String(e) };
  }
}
async function limparAutosaveProjeto() {
  const d = typeof window !== "undefined" ? window.desktop : null;
  try {
    if (d && typeof d.eprojectAutosaveClear === "function") await d.eprojectAutosaveClear();
    else localStorage.removeItem(EP_AUTOSAVE_LOCAL_KEY);
  } catch (e) { /* */ }
}
export async function salvarAutosaveAgora(opcoes) {
  const opt = opcoes || {};
  const manual = !!opt.manual;
  clearTimeout(epAutosaveTimer);
  epAutosaveTimer = 0;
  if (!epAutosavePronto) {
    if (manual) toast.info("Salvar", "Aguarde a restauração inicial do projeto.");
    return { ok: false, msg: "autosave ainda inicializando" };
  }
  if (!S.projetos || !S.projetos.length) {
    epAutosaveSujo = false;
    epAutosaveUltimoJson = "";
    await limparAutosaveProjeto();
    if (manual) toast.info("Salvar", "Nenhum projeto aberto para salvar.");
    return { ok: true, vazio: true };
  }
  if (epAutosaveSalvando) {
    epAutosaveSujo = true;
    return { ok: false, msg: "salvamento em andamento" };
  }
  epAutosaveSalvando = true;
  let sucesso = false;
  try {
    const estado = serializarEstadoProjetoAutosave();
    const json = JSON.stringify(estado);
    if (!manual && json === epAutosaveUltimoJson) {
      epAutosaveSujo = false;
      sucesso = true;
      return { ok: true, semMudanca: true };
    }
    const r = await gravarAutosaveProjeto(json);
    if (!r.ok) throw new Error(r.erro || "falha ao gravar autosave");
    epAutosaveUltimoJson = json;
    epAutosaveSujo = false;
    sucesso = true;
    const hora = new Date(estado.savedAt).toLocaleTimeString("pt-BR", { hour12: false });
    if (manual) {
      toast.success("Projeto salvo", `${S.projetos.length} aba(s) · ${hora} · recuperação automática atualizada`);
    }
    return { ok: true, savedAt: estado.savedAt, path: r.path || "", bytes: json.length };
  } catch (e) {
    if (manual) toast.error("Falha ao salvar", e && e.message ? e.message : String(e));
    return { ok: false, erro: e && e.message ? e.message : String(e) };
  } finally {
    epAutosaveSalvando = false;
    // Em falha nao entra em laco curto: o heartbeat de 15 s tenta novamente.
    if (epAutosaveSujo && sucesso) ensureAutosaveTimer();
  }
}
function ensureAutosaveTimer() {
  if (!epAutosavePronto || epAutosaveTimer) return;
  epAutosaveTimer = setTimeout(() => {
    epAutosaveTimer = 0;
    if (epAutosavePronto && epAutosaveSujo) void salvarAutosaveAgora();
  }, EP_AUTOSAVE_DEBOUNCE_MS);
}
export function agendarAutosaveProjeto() {
  if (!epAutosavePronto) return;
  epAutosaveSujo = true;
  clearTimeout(epAutosaveTimer);
  epAutosaveTimer = setTimeout(() => {
    epAutosaveTimer = 0;
    if (epAutosavePronto && epAutosaveSujo) void salvarAutosaveAgora();
  }, EP_AUTOSAVE_DEBOUNCE_MS);
}
async function restaurarAutosaveInicial() {
  let restaurou = false;
  try {
    const r = await lerAutosaveProjeto();
    if (!r || !r.found) return;
    let estado = null;
    try { estado = JSON.parse(r.json); } catch (e) { estado = null; }
    if (!estado || estado.schema !== EP_AUTOSAVE_SCHEMA) {
      console.warn("[eproject] autosave ignorado: formato desconhecido");
      return;
    }
    if (!Array.isArray(estado.tabs) || !estado.tabs.length) return;
    restaurou = restaurarEstadoProjetoAutosave(estado);
    if (restaurou) {
      const quando = Number(estado.savedAt) > 0 ? new Date(Number(estado.savedAt)).toLocaleString("pt-BR") : "";
      toast.info("Projeto restaurado", `${S.projetos.length} aba(s) recuperada(s)${quando ? " · salvo em " + quando : ""}`);
    }
  } catch (e) {
    console.warn("[eproject] falha ao restaurar autosave", e);
  } finally {
    epAutosavePronto = true;
    if (restaurou) {
      epAutosaveSujo = false;
      epAutosaveUltimoJson = "";
    }
    try { renderProjTabs(); } catch (e) { /* */ }
    if (restaurou) {
      // Abre o NeoCAD para o usuario ver o projeto recuperado.
      setTimeout(() => {
        try {
          if (document.body?.dataset?.view !== "eproject") {
            document.querySelector('.sidebar-nav .nav-item[data-view="eproject"]')?.click();
          }
        } catch (e) { /* */ }
      }, 180);
    }
  }
}
function salvarAutosaveAntesDeFechar() {
  if (!epAutosavePronto || !epAutosaveSujo) return;
  void salvarAutosaveAgora();
}

/* ---------------------------------------- painel lateral: Inserir bloco -- */
let epInserirFiltro = "todos";
let epInserirBusca = "";
function normalizarBuscaBloco(s) {
  return String(s || "").toUpperCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
}
function listarBlocosParaInserir() {
  const out = [];
  if (S.projeto) {
    for (const b of listarBlocosDoProjeto(S.projeto)) {
      const key = String(b.nome || "").toUpperCase();
      out.push({
        chave: "projeto:" + key,
        fonte: "projeto",
        badge: "Projeto",
        badgeCls: "proj",
        nome: b.nome,
        codigo: b.origem || "projeto",
        detalhe: `${(b.prims || []).length} prim. · ${b.usos || 0} uso(s) · ${b.origem || "projeto"}`,
        prims: b.prims,
        bbox: b.bbox,
        escalaPadrao: 1,
      });
    }
  }
  for (const b of listarBibliotecaBlocos()) {
    const ehCs = b.origem === "cadSuite";
    const variante = b.generico ? "" : (b.variante ? "_" + b.variante : "");
    out.push({
      chave: "bib:" + (b.id || b.nome),
      fonte: "biblioteca",
      badge: ehCs ? "CadSuite" : "Biblioteca",
      badgeCls: ehCs ? "cs" : "user",
      nome: b.nome,
      codigo: (b.codigo || "") + variante,
      detalhe: `escala ${formatarFatorEscala(b.escalaPadrao)}x · ${b.generico ? "símbolo solto" : ((b.codigo || "") + variante)}`,
      prims: b.prims,
      bbox: b.bbox,
      escalaPadrao: b.escalaPadrao || 1,
    });
  }
  return out;
}
function renderInserirBlocos() {
  const grid = $("#epInserirLista");
  if (!grid) return;
  const todos = listarBlocosParaInserir();
  const q = normalizarBuscaBloco(epInserirBusca);
  const filtrados = todos.filter((b) => {
    if (epInserirFiltro === "projeto" && b.fonte !== "projeto") return false;
    if (epInserirFiltro === "biblioteca" && b.fonte !== "biblioteca") return false;
    if (!q) return true;
    const texto = normalizarBuscaBloco(`${b.nome} ${b.badge} ${b.codigo} ${b.detalhe}`);
    return texto.includes(q);
  });
  const count = $("#epInserirCount");
  if (count) count.textContent = `${filtrados.length} de ${todos.length} bloco(s)` + (q ? ` · busca "${epInserirBusca}"` : "");
  if (!filtrados.length) {
    grid.innerHTML = `<div class="ep-ins-empty">${todos.length ? "Nenhum bloco encontrado para a busca/filtro." : "Nenhum bloco no projeto ou na biblioteca."}</div>`;
    return;
  }
  grid.innerHTML = filtrados.map((b, i) => `<div class="ep-ins-card" data-ins-idx="${i}">
    <canvas class="ep-bloc-canvas" data-ins-preview="${i}"></canvas>
    <div class="ep-ins-name" title="${escapeHtml(b.nome)}">${escapeHtml(b.nome)}</div>
    <div class="ep-ins-meta"><span class="ep-bloc-badge ${b.badgeCls}">${escapeHtml(b.badge)}</span><span title="${escapeHtml(b.detalhe)}">${escapeHtml(b.detalhe)}</span></div>
    <div class="ep-ins-actions">
      <label class="ep-ins-scale" title="Escala de inserção: fator numérico (ex.: 0.7) ou razão (1:2)">Escala <input type="text" value="${escapeHtml(formatarFatorEscala(b.escalaPadrao))}" aria-label="Escala de inserção de ${escapeHtml(b.nome)}"></label>
      <button type="button" class="ep-btn small primary ep-ins-add" data-ins-add="${i}" title="Inserir ${escapeHtml(b.nome)} no desenho (clique depois no ponto desejado)">Inserir</button>
    </div>
  </div>`).join("");
  grid.querySelectorAll("[data-ins-preview]").forEach((cv) => {
    const b = filtrados[Number(cv.dataset.insPreview)];
    if (b) desenharPreviewBloco(cv, b);
  });
  grid.querySelectorAll("[data-ins-add]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.insAdd);
      const b = filtrados[idx];
      if (!b) return;
      const card = btn.closest(".ep-ins-card");
      const escala = normalizarEscalaBloco(card?.querySelector(".ep-ins-scale input")?.value || "1");
      const ok = iniciarInsercaoBlocoProjeto({ nome: b.nome, prims: b.prims, bbox: b.bbox }, escala);
      if (!ok) toast.warning("Inserir bloco", "Não foi possível iniciar a inserção.");
    });
  });
}
function abrirPainelInserirBlocos(termo) {
  if (!S.projeto) { toast.warning("Inserir bloco", "Abra ou crie um projeto antes de inserir blocos."); return false; }
  S.sidebarOculta = false;
  S.sidebarManual = true;
  if (termo != null) {
    epInserirBusca = String(termo || "");
    const inp = $("#epInserirBusca");
    if (inp) inp.value = epInserirBusca;
  }
  epInserirFiltro = "todos";
  $$("#epInserirFiltros .ep-chip").forEach((b) => b.classList.toggle("active", b.dataset.insFiltro === "todos"));
  selecionarAbaSidebar("inserir");
  renderInserirBlocos();
  setTimeout(() => {
    try {
      if (S.tab !== "inserir") return;
      const inp = $("#epInserirBusca");
      if (inp) { inp.focus(); if (epInserirBusca) inp.select(); }
    } catch (e) { /* */ }
  }, 0);
  return true;
}

/* ------------------------------------------------------ render lateral ---- */
function renderResumoRodapeProjeto() {
  const temProjeto = !!S.projeto;
  if (typeof document !== "undefined") document.body.classList.toggle("ep-project-open", temProjeto);
  const box = $("#epSidebarSummary");
  if (!box || !temProjeto) return;
  const r = resumoStatusProjeto(S.projeto);
  const extTxt = r.extensaoM >= 1000 ? `${fmtProp(r.extensaoM / 1000, 2)} km` : `${fmtProp(r.extensaoM, 1)} m`;
  const ext = $("#epSideExtensao");
  if (ext) {
    ext.textContent = extTxt;
    ext.title = `Extensão total do projeto: ${fmtProp(r.extensaoM, 2)} m`;
  }
  const proj = $("#epSideProjetados"); if (proj) proj.textContent = String(r.postesProjetados);
  const alt = $("#epSideAlterados"); if (alt) alt.textContent = String(r.postesAlterados);
  const sem = $("#epSideSemAlteracao"); if (sem) sem.textContent = String(r.postesSemAlteracao);
}

function renderTudo() {
  if (S.projeto) sincronizarAncoragensBT(S.projeto);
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
  renderResumoRodapeProjeto();
  atualizarEstadoMapaMenu();
  if (S.tab === "inserir") { try { renderInserirBlocos(); renderImagensGeoUI(); } catch (e) { /* */ } }
  agendarAutosaveProjeto();
}
function detalhesTemFoco() {
  const box = $("#epDetalhesBox");
  const at = document.activeElement;
  if (!box || !at || !box.contains(at)) return false;
  const tag = String(at.tagName || "").toLowerCase();
  return tag === "input" || tag === "textarea" || tag === "select";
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
    const qtdPostes = quantidadePostesDe(p);
    const sub = [`Estruturas: ${p.resumoEstruturas() || "—"}`];
    if (qtdPostes > 1) sub.unshift(`${qtdPostes} postes · mesma anotação`);
    if (p.baterramento) sub.push(`Barramento: ${p.baterramento}`);
    if (p.estruturaSugerida) {
      const ang = p.anguloExterno != null ? ` · ${p.anguloExterno.toFixed(1)}° ${p.situacaoEstrutura || ""}` : "";
      sub.push(`Sugestão: ${p.estruturaSugerida}${ang}`);
    }
    row.innerHTML = `<div class="ep-post-id${p.semDados ? " warn" : ""}">${escapeHtml(p.id)}</div>
      <div class="ep-col-main"><div class="ep-col-title">${escapeHtml(`${p.operacao} · ${qtdPostes > 1 ? qtdPostes + "× " : ""}${p.codigoDescricao} · ${p.tipo} ${p.altura} m`)}</div>
      <div class="ep-col-sub">${escapeHtml(sub.join("  |  "))}</div></div>
      <div class="ep-col-side ep-mono" title="Bloco CadSuite: ${escapeHtml(p.blocoCadsuite)}">${escapeHtml(p.encontradoNoDxf ? (p.blocoDxf || "bloco") : "fora do DXF")}</div>`;
    row.addEventListener("click", (ev) => selecionarPoste(p.numero, false, ev, true));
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
    const desc = t.descricao || t.condutor || "sem condutor";
    const met = t.metragem != null && Number.isFinite(Number(t.metragem))
      ? `${Math.round(Number(t.metragem))} m` : "—";
    const meta = [];
    if (t.condutor) meta.push(`<span>condutor ${escapeHtml(t.condutor)}</span>`);
    if (t.fases) meta.push(`<span>fases ${escapeHtml(t.fases)}</span>`);
    if (t.fonte) meta.push(`<span>${escapeHtml(t.fonte)}</span>`);
    const retira = t.descricaoRemover ? `<div class="ep-cabo-retira">retira ${escapeHtml(t.descricaoRemover)}</div>` : "";
    row.innerHTML = `<input class="ep-chk" type="checkbox"${marcado ? " checked" : ""} title="Marcar para edição em lote">
      <div class="ep-col-main ep-cabo-main">
        <div class="ep-cabo-head">
          <span class="ep-cabo-trecho">P${t.origem}–P${t.destino}</span>
          <span class="ep-pill ${String(t.rede).toLowerCase()}">${escapeHtml(t.rede)}</span>
          <span class="ep-pill op ${String(t.operacao).toLowerCase()}">${escapeHtml(t.operacao)}</span>
          ${lado}
          <span class="ep-cabo-metragem">${met}</span>
        </div>
        <div class="ep-cabo-desc" title="${escapeHtml(desc)}">${escapeHtml(desc)}</div>
        ${meta.length ? `<div class="ep-cabo-meta">${meta.join("")}</div>` : ""}
        ${retira}
      </div>`;
    const chk = row.querySelector(".ep-chk");
    chk.addEventListener("click", (ev) => ev.stopPropagation());
    chk.addEventListener("change", () => {
      if (chk.checked) S.selecaoCabos.add(idx); else S.selecaoCabos.delete(idx);
      atualizarBotoesLoteCabos();
    });
    row.addEventListener("click", (ev) => selecionarTrecho(idx, false, ev, true));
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
    const attrs = Array.isArray(ent.atributos) ? ent.atributos : [];
    const escX = Number(ent.escalaX) || 1;
    const escY = Number(ent.escalaY) || 1;
    secoes += `<div class="ep-prop-sec"><div class="ep-sec-head"><div class="ep-prop-title">Bloco</div><span class="ep-sec-hint">INSERT</span></div>
      <div class="ep-form-grid ep-det-grid">
        <div class="ep-field"><span>Nome do bloco</span><div class="ep-prop-val">${escapeHtml(ent.bloco || "—")}</div></div>
        <div class="ep-field"><span>Inserções</span><div class="ep-prop-val">${prims.length} primitiva(s)</div></div>
        <label class="ep-field"><span>Âncora X</span><input type="number" step="0.01" data-prop-ent="ancoraX" value="${fmtIn(ins[0], 2)}"></label>
        <label class="ep-field"><span>Âncora Y</span><input type="number" step="0.01" data-prop-ent="ancoraY" value="${fmtIn(ins[1], 2)}"></label>
        <label class="ep-field"><span>Escala X</span><input type="number" step="0.01" data-prop-ent="escalaX" title="Fator de escala do bloco no eixo X (negativo espelha)" value="${fmtIn(escX, 4)}"></label>
        <label class="ep-field"><span>Escala Y</span><input type="number" step="0.01" data-prop-ent="escalaY" title="Fator de escala do bloco no eixo Y (negativo espelha)" value="${fmtIn(escY, 4)}"></label>
      </div>
      <div class="ep-det-actions">
        <button type="button" class="ep-btn small" data-prop-acao="explodir" title="Explodir o bloco em elementos independentes (comando EXPLODIR)">Explodir bloco</button>
      </div>
    </div>`;
    if (attrs.length) {
      secoes += `<div class="ep-prop-sec"><div class="ep-sec-head"><div class="ep-prop-title">Atributos do bloco</div><span class="ep-sec-hint">edite os valores (ATTRIB)</span></div>
        <div class="ep-form-grid ep-det-grid">
          ${attrs.map((a, i) => `<label class="ep-field"><span>${escapeHtml(a.tag || "ATRIBUTO")}${a.invisivel ? " (oculto)" : ""}</span><input type="text" data-prop-attr="${i}" value="${escapeHtml(a.valor || "")}"></label>`).join("")}
        </div></div>`;
    }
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
        </div>
        <div class="ep-det-actions">
          <button type="button" class="ep-btn small" data-prop-acao="explodir" title="Explodir a polilinha em segmentos de reta independentes (comando EXPLODIR)">Explodir polilinha</button>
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
  } else if (pr0 && pr0.t === "hatch") {
    const loops = (pr0.loops || []).filter((l) => Array.isArray(l) && l.length >= 3).length;
    secoes += `<div class="ep-prop-sec"><div class="ep-prop-title">Geometria — hachura</div>
      <div class="ep-prop-rows">${propRow("Contornos", String(loops))}${propRow("Padrão", pr0.solid ? "Sólido" : (pr0.patternName || "—"))}</div>
      <div class="ep-det-actions">
        <button type="button" class="ep-btn small" data-prop-acao="explodir" title="Explodir a hachura em contornos independentes (comando EXPLODIR)">Explodir hachura</button>
      </div></div>`;
  } else if (!ehBloco && !(pr0 && pr0.t === "viewport")) {
    const geos = prims.filter((p) => p.t === "poly").map((p) => geometriaPoly(p.pts || [], p.closed));
    const len = geos.reduce((s, g) => s + g.len, 0);
    secoes += `<div class="ep-prop-sec"><div class="ep-prop-title">Geometria</div>
      <div class="ep-prop-rows">${propRow("Comprimento total", len ? fmtProp(len, 2) + " m" : "—")}${bbox ? propRow("Dimensões", `${fmtProp(bbox.x2 - bbox.x1, 2)} × ${fmtProp(bbox.y2 - bbox.y1, 2)} m`) : ""}</div></div>`;
  }
  if (pr0 && pr0.t === "viewport") {
    const escVp = pr0.alturaModelo > 0 ? pr0.h / pr0.alturaModelo : 1;
    const denomVp = escVp > 0 ? 1 / escVp : 1;
    secoes += `<div class="ep-prop-sec"><div class="ep-prop-title">Viewport — janela do Model</div>
      <div class="ep-form-grid ep-det-grid">
        <label class="ep-field"><span>Centro X (papel)</span><input type="number" step="0.01" data-prop-ent="vpX" value="${fmtIn(pr0.x, 2)}"></label>
        <label class="ep-field"><span>Centro Y (papel)</span><input type="number" step="0.01" data-prop-ent="vpY" value="${fmtIn(pr0.y, 2)}"></label>
        <label class="ep-field"><span>Largura</span><input type="number" min="0.01" step="0.01" data-prop-ent="vpW" value="${fmtIn(pr0.w, 2)}"></label>
        <label class="ep-field"><span>Altura</span><input type="number" min="0.01" step="0.01" data-prop-ent="vpH" value="${fmtIn(pr0.h, 2)}"></label>
        <label class="ep-field"><span>Vista X (Model)</span><input type="number" step="0.01" data-prop-ent="vistaX" value="${fmtIn(pr0.cx, 2)}"></label>
        <label class="ep-field"><span>Vista Y (Model)</span><input type="number" step="0.01" data-prop-ent="vistaY" value="${fmtIn(pr0.cy, 2)}"></label>
        <label class="ep-field"><span>Escala 1:N</span><input type="number" min="0.0001" step="1" data-prop-ent="vpEscala" value="${fmtIn(denomVp, 3)}" title="N = tamanho no Model dividido pelo tamanho no papel (ex.: 100 = 1:100)"></label>
      </div>
      <div class="ep-prop-rows">
        ${propRow("Escala papel/Model", fmtProp(escVp, 4))}
        ${propRow("Altura da vista no Model", fmtProp(pr0.alturaModelo, 2))}
        ${propRow("Estado", pr0.ligado === false ? "desligado" : "ligado")}
      </div>
      <div class="ep-det-actions">
        <button type="button" class="ep-btn small" data-prop-vp="enquadrar" title="Ajustar a vista para mostrar todo o Model dentro do viewport">Enquadrar Model no viewport</button>
        <button type="button" class="ep-btn small" data-prop-vp="escala1" title="Escala 1:1 (1 unidade do Model = 1 unidade do papel)">Escala 1:1</button>
      </div>
    </div>`;
  }
  if (ent.guid || ent.idXdata) {
    secoes += `<div class="ep-prop-sec"><div class="ep-prop-title">Identificação</div><div class="ep-prop-rows">${ent.idXdata ? propRow("ID XDATA", ent.idXdata) : ""}${ent.guid ? propRow("GUID", ent.guid) : ""}</div></div>`;
  }
  if (lay) secoes += `<div class="ep-info-box">Elemento do layout <b>${escapeHtml(lay.nome)}</b>: alterações ficam no layout do projeto e são exportadas no DXF gerado (viewports incluídos). Use Ctrl+C e cole na aba Modelo para copiar para o desenho.</div>`;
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
  box.querySelectorAll("[data-prop-vp]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const acao = btn.dataset.propVp;
      editarEntidadeAtiva(acao === "enquadrar" ? "Enquadrar Model no viewport" : "Escala 1:1 do viewport", (novo) => {
        for (const pr of novo.prims || []) {
          if (pr.t !== "viewport") continue;
          if (acao === "enquadrar") enquadrarViewportNoModelo(pr);
          else pr.alturaModelo = pr.h;
        }
      });
      setTimeout(() => renderDetalhes(), 0);
    });
  });
  box.querySelectorAll("[data-prop-acao]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.dataset.propAcao === "explodir") explodirSelecaoAtual();
    });
  });
  box.querySelectorAll("[data-prop-attr]").forEach((el) => {
    el.addEventListener("change", () => {
      if (!el.isConnected) return;
      const idx = Number(el.dataset.propAttr);
      const valor = String(el.value ?? "");
      editarEntidadeAtiva("Editar atributo do bloco", (novo) => {
        const a = (novo.atributos || [])[idx];
        if (!a) return;
        a.valor = valor;
        let pr = (novo.prims || [])[a.primIdx];
        if (!pr || pr.t !== "text") pr = (novo.prims || []).find((p) => p && p.t === "text" && p.atributoTag === a.tag);
        if (pr) pr.txt = valor;
      });
      setTimeout(() => { if (S.editor.dxfSel) renderDetalhes(); }, 0);
    });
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
    if (pr0 && pr0.t === "viewport" && (campo === "vpX" || campo === "vpY" || campo === "vpW" || campo === "vpH" || campo === "vistaX" || campo === "vistaY" || campo === "vpEscala")) {
      const v = num(valor); if (v == null) return;
      if (campo === "vpX") pr0.x = v;
      else if (campo === "vpY") pr0.y = v;
      else if (campo === "vpW") pr0.w = Math.max(0.01, v);
      else if (campo === "vpH") pr0.h = Math.max(0.01, v);
      else if (campo === "vistaX") pr0.cx = v;
      else if (campo === "vistaY") pr0.cy = v;
      else if (campo === "vpEscala" && v > 0) pr0.alturaModelo = Math.max(0.01, pr0.h * v);
      return;
    }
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
    if ((campo === "escalaX" || campo === "escalaY") && novo.tipo === "INSERT") {
      const v = num(valor);
      if (v == null || Math.abs(v) < 1e-9) return;
      const atualX = Number(novo.escalaX) || 1;
      const atualY = Number(novo.escalaY) || 1;
      escalarBlocoEntidade(novo, campo === "escalaX" ? v : atualX, campo === "escalaY" ? v : atualY);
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

const POSTE_OPS = [
  ["Instalar", "Estrutura nova ou nova posição no projeto"],
  ["Manter", "Estrutura existente que permanece no local"],
  ["Remover", "Estrutura existente a retirar"],
  ["Substituir", "Troca a estrutura existente por uma nova"],
];
const POSTE_OP_DESC = {
  Instalar: "Instalar: bloco de poste novo (POSTE_*_I) e estruturas novas na anotação.",
  Manter: "Manter: poste existente (POSTE_*_E); as estruturas listadas permanecem.",
  Remover: "Remover: bloco riscado (POSTE_*_R) e estruturas retiradas com X.",
  Substituir: "Substituir: saem o bloco/estrutura antigos (R) e entra o novo (I).",
};
const POSTE_TIPOS = [
  ["DT", "Poste dupla T (convencional)"],
  ["Circular", "Poste circular"],
  ["Fibra", "Poste de fibra óptica"],
];
const POSTE_TIPO_DESC = {
  DT: "Dupla T (convencional) — código D.",
  Circular: "Circular — código R.",
  Fibra: "Fibra óptica — código FV.",
};
const CABO_OPS = ["Instalando", "Removendo", "Existente", "Realocando", "Substituindo"];
const CABO_OP_DESC = {
  Instalando: "Cabo novo: linha tracejada e anotação com bolha.",
  Removendo: "Cabo a retirar: anotação com X vermelho.",
  Existente: "Cabo existente que permanece na rede.",
  Realocando: "Cabo realocado: trecho novo tracejado e retirada do trecho antigo.",
  Substituindo: "Substituição: instala o novo condutor e retira o antigo.",
};
const ESTRUTURA_GRUPOS = [
  { campo: "estruturasManter", classe: "manter", titulo: "Estrutura mantendo", dica: "existentes", addId: "epDetPostManterAdd", suggId: "epDetPostManterAddSugg", placeholder: "Adicionar estrutura mantendo (ex.: N3)…" },
  { campo: "estruturasInstalar", classe: "instalar", titulo: "Estrutura instalando", dica: "novas", addId: "epDetPostInstalarAdd", suggId: "epDetPostInstalarAddSugg", placeholder: "Adicionar estrutura instalando (ex.: N3, N4)…" },
  { campo: "estruturasRemover", classe: "remover", titulo: "Estrutura removendo", dica: "retiradas", addId: "epDetPostRemoverAdd", suggId: "epDetPostRemoverAddSugg", placeholder: "Adicionar estrutura removendo (ex.: N3)…" },
  { campo: "estruturasRealoca", classe: "realoca", titulo: "Realocar estrutura", dica: "recebidas", flag: "realocar", flagTitulo: "Realocar estrutura neste poste", addId: "epDetPostRealocaAdd", suggId: "epDetPostRealocaAddSugg", placeholder: "Adicionar estrutura realocando (ex.: N3)…" },
  { campo: "estruturasRealocarRemover", classe: "realoca-rem", titulo: "Realocar a retirar", dica: "retiradas", flag: "realocarRemover", flagTitulo: "Realocar a retirar neste poste", addId: "epDetPostRealocaRemAdd", suggId: "epDetPostRealocaRemAddSugg", placeholder: "Adicionar estrutura realocando a retirar…" },
];
let _mapaEstruturasInfo = null;
function infoEstruturaCodigo(codigo) {
  if (!_mapaEstruturasInfo) {
    _mapaEstruturasInfo = new Map();
    for (const item of ESTRUTURAS || []) {
      if (item && item[0]) _mapaEstruturasInfo.set(String(item[0]).toUpperCase(), { codigo: item[0], nome: item[1] || "", familia: item[2] || "" });
    }
  }
  return _mapaEstruturasInfo.get(String(codigo || "").trim().toUpperCase()) || null;
}
const GRUPOS_ESTRUTURA_POR_OP = {
  Instalar: ["estruturasInstalar", "estruturasRealoca"],
  Manter: ["estruturasManter", "estruturasInstalar", "estruturasRemover", "estruturasRealoca", "estruturasRealocarRemover"],
  Remover: ["estruturasRemover", "estruturasRealoca"],
  Substituir: ["estruturasInstalar", "estruturasRemover", "estruturasRealoca", "estruturasRealocarRemover"],
};
function renderEstruturasPoste(p) {
  const op = POSTE_OPS.some(([o]) => o === p.operacao) ? p.operacao : "Instalar";
  const permitidos = GRUPOS_ESTRUTURA_POR_OP[op] || GRUPOS_ESTRUTURA_POR_OP.Instalar;
  const grupos = ESTRUTURA_GRUPOS.filter((g) => permitidos.includes(g.campo));
  const presentes = new Set(grupos.map((g) => g.campo));
  const porCampo = new Map(grupos.map((g) => [g.campo, g]));
  const paiRealoca = presentes.has("estruturasRealoca")
    ? (presentes.has("estruturasInstalar") ? "estruturasInstalar"
      : presentes.has("estruturasRemover") ? "estruturasRemover"
      : presentes.has("estruturasManter") ? "estruturasManter" : null)
    : null;
  // "Realocar a retirar" pertence ao grupo de estruturas removendo.
  const paiRealocarRemover = presentes.has("estruturasRealocarRemover") && presentes.has("estruturasRemover")
    ? "estruturasRemover" : null;
  const filhos = new Map();
  if (paiRealoca) filhos.set(paiRealoca, ["estruturasRealoca"]);
  if (paiRealocarRemover) {
    const arr = filhos.get(paiRealocarRemover) || [];
    arr.push("estruturasRealocarRemover");
    filhos.set(paiRealocarRemover, arr);
  }
  const ehFilho = (campo) => {
    if (campo === "estruturasRealoca" && paiRealoca) return true;
    if (campo === "estruturasRealocarRemover" && paiRealocarRemover) return true;
    return false;
  };
  const renderGrupo = (g, nivel) => {
    if (!g) return "";
    const lista = Array.isArray(p[g.campo]) ? p[g.campo] : [];
    const ligado = !g.flag || !!p[g.flag] || lista.length > 0;
    const titulo = g.titulo;
    const chips = lista.map((cod) => {
      const info = infoEstruturaCodigo(cod);
      const title = info ? `${info.codigo} — ${info.nome}${info.familia ? " · " + info.familia : ""}` : String(cod);
      return `<span class="ep-struct-chip" title="${escapeHtml(title)}"><span class="ep-struct-cod">${escapeHtml(cod)}</span><button type="button" class="ep-struct-x" data-struct-remove="${g.campo}" data-cod="${escapeHtml(cod)}" aria-label="Remover ${escapeHtml(cod)}" title="Remover ${escapeHtml(cod)}">×</button></span>`;
    }).join("");
    const sub = (filhos.get(g.campo) || []).map((campoFilho) => renderGrupo(porCampo.get(campoFilho), nivel + 1)).join("");
    return `<div class="ep-struct ${g.classe}${ligado ? "" : " off"}${nivel > 0 ? " ep-struct-sub" : ""}" data-struct-group="${g.campo}">
      <div class="ep-struct-head">
        <span class="ep-struct-dot"></span>
        <span class="ep-struct-name">${escapeHtml(titulo)}</span>
        <span class="ep-struct-desc" title="${escapeHtml(g.placeholder || titulo)}">${escapeHtml(g.dica || "")}</span>
        <span class="ep-struct-count${lista.length ? " has" : ""}">${lista.length}</span>
        ${g.flag ? `<label class="ep-switch" title="${escapeHtml(g.flagTitulo)}"><input type="checkbox" data-struct-flag="${g.flag}" ${ligado ? "checked" : ""} aria-label="${escapeHtml(g.flagTitulo)}"><span></span></label>` : ""}
      </div>
      <div class="ep-struct-body">
        ${lista.length ? `<div class="ep-struct-chips">${chips}</div>` : ""}
        <div class="ep-struct-add">
          <div class="ep-struct-addrow">
            <input type="text" id="${g.addId}" data-struct-add="${g.campo}" autocomplete="off" spellcheck="false" placeholder="${escapeHtml(g.placeholder || "Adicionar estrutura…")}" aria-label="Adicionar em ${escapeHtml(titulo)}">
            <button type="button" class="ep-struct-addbtn" data-struct-addbtn="${g.campo}" title="Adicionar ${escapeHtml(titulo)}" aria-label="Adicionar em ${escapeHtml(titulo)}">+</button>
          </div>
          <div class="ep-struct-sugg" id="${g.suggId}" role="listbox" aria-label="Sugestões de estruturas"></div>
        </div>
        ${sub}
      </div>
    </div>`;
  };
  return grupos.filter((g) => !ehFilho(g.campo)).map((g) => renderGrupo(g, 0)).join("");
}
function aplicarCampoDetalhe(campo, el, valorForcado) {
  if (!S.projeto || !S.selecionado) return;
  const sel = S.selecionado;
  const valor = valorForcado !== undefined
    ? valorForcado
    : (el && el.type === "checkbox" ? el.checked : (el ? el.value : ""));
  if (sel.tipo === "poste") {
    const p = acharPoste(sel.numero); if (!p) return;
    editor.executar("Editar poste " + p.id, () => {
      if (campo === "operacao") {
        const nova = String(valor);
        const antiga = p.operacao;
        if (nova !== antiga) {
          const pegarPrincipal = (op) => op === "Manter" ? (p.estruturasManter || []) : op === "Remover" ? (p.estruturasRemover || []) : (p.estruturasInstalar || []);
          const arr = pegarPrincipal(antiga).slice();
          p.estruturasManter = []; p.estruturasInstalar = []; p.estruturasRemover = [];
          if (nova === "Manter") p.estruturasManter = arr;
          else if (nova === "Remover") p.estruturasRemover = arr;
          else p.estruturasInstalar = arr;
          if (nova === "Instalar") { p.baterramento = ""; p.ramais = ""; p.realocarRemover = false; p.estruturasRealocarRemover = []; }
          else if (nova === "Remover") { p.realocarRemover = false; p.estruturasRealocarRemover = []; }
        }
        p.operacao = nova;
      }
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
      else if (campo === "quantidadePostes") {
        normalizarPostesExtras(p, normalizarQuantidadePostes(valor));
      }
      else if (campo === "postePrincipalDx" || campo === "postePrincipalDy") {
        const v = parseFloat(String(valor).replace(",", "."));
        if (!Number.isFinite(v)) return;
        const off = offsetPrincipalDe(p);
        definirOffsetPrincipalPoste(p, campo === "postePrincipalDx" ? v : off.dx, campo === "postePrincipalDy" ? v : off.dy);
      }
      else if (campo === "posteExtraRot" || campo === "posteExtraDx" || campo === "posteExtraDy") {
        const idx = Number(el && el.dataset ? el.dataset.idx : -1);
        if (!Number.isInteger(idx) || idx < 0) return;
        normalizarPostesExtras(p, Math.max(quantidadePostesDe(p), idx + 2));
        const ex = p.postesExtras && p.postesExtras[idx];
        if (!ex) return;
        if (campo === "posteExtraRot") {
          const v = parseFloat(String(valor).replace(",", "."));
          if (Number.isFinite(v)) ex.rot = ((v % 360) + 360) % 360;
        } else {
          const v = parseFloat(String(valor).replace(",", "."));
          if (Number.isFinite(v)) ex[campo === "posteExtraDx" ? "dx" : "dy"] = v;
        }
      }
      else if (campo.indexOf("extra:") === 0) {
        const chave = campo.slice(6);
        if (!p.extras || typeof p.extras !== "object") p.extras = {};
        p.extras[chave] = valor;
        return;
      }
      else return;
      p.semDados = false;
      if (campo !== "escalaAnotacao" && campo !== "baterramento" && campo !== "ramais"
        && campo !== "posteExtraRot" && campo !== "posteExtraDx" && campo !== "posteExtraDy"
        && campo !== "postePrincipalDx" && campo !== "postePrincipalDy") p.anotacaoOriginal = false;
      revalidarEstruturas(S.projeto);
    }, editorCtx);
  } else if (sel.tipo === "trecho") {
    const t = acharTrecho(sel.idx); if (!t) return;
    editor.executar("Editar cabo " + t.id, () => {
      if (campo === "operacao") t.operacao = String(valor);
      else if (campo === "metragem") { const raw = String(valor ?? "").trim(); const v = raw === "" ? null : Number(raw); t.metragem = Number.isFinite(v) ? v : null; }
      else if (campo === "metragemRemover") { const raw = String(valor ?? "").trim(); const v = raw === "" ? null : Number(raw); t.metragemRemover = Number.isFinite(v) ? v : null; }
      else if (campo === "condutor") t.condutor = String(valor || "").trim();
      else if (campo === "fases") t.fases = String(valor || "").trim();
      else if (campo === "escalaAnotacao") { const v = parseFloat(String(valor).replace(",", ".")); if (Number.isFinite(v)) t.escalaAnotacao = Math.max(0.25, Math.min(4, v)); }
      else if (campo === "descricao") t.descricao = String(valor || "").trim() || t.condutor || "";
      else if (campo === "descricaoRemover") t.descricaoRemover = String(valor || "").trim();
      else if (campo.indexOf("extra:") === 0) {
        const chave = campo.slice(6);
        if (!t.extras || typeof t.extras !== "object") t.extras = {};
        t.extras[chave] = valor;
        return;
      }
      else return;
      if (campo === "operacao" || campo === "metragem" || campo === "metragemRemover") t.anotacaoOriginal = false;
      if (campo === "condutor" || campo === "fases" || campo === "descricao") {
        const auto = descricaoFinal(t.condutor, t.rede, t.fases);
        if (auto.descricao === t.descricao && auto.mapeamento === "exato") t.mapeamento = "exato";
        else if (t.descricao === String(t.condutor || "").trim() && auto.mapeamento === "original") t.mapeamento = "original";
        else t.mapeamento = "manual";
        t.anotacaoOriginal = false;
      }
    }, editorCtx);
  } else if (sel.tipo === "estrutura") {
    const p = acharPoste(sel.numero); if (!p) return;
    const chave = sel.chave;
    const num = (raw) => {
      const v = parseFloat(String(raw ?? "").replace(",", "."));
      return Number.isFinite(v) ? v : null;
    };
    editor.executar("Editar estrutura " + chave + " " + p.id, () => {
      if (campo === "estRot") {
        const v = num(valor);
        if (v !== null) definirTransformEstruturaPoste(p, chave, { rot: v });
      } else if (campo === "estDx") {
        const v = num(valor);
        if (v !== null) definirTransformEstruturaPoste(p, chave, { dx: v });
      } else if (campo === "estDy") {
        const v = num(valor);
        if (v !== null) definirTransformEstruturaPoste(p, chave, { dy: v });
      }
    }, editorCtx);
    if (S.tab === "detalhes" && S.selecionado && S.selecionado.tipo === "estrutura") renderDetalhes();
  }
}
function normalizarCodigoEstrutura(v) {
  return String(v || "").trim().replace(/\s+/g, " ").toUpperCase();
}
function adicionarCodigosEstrutura(lista, texto) {
  const out = Array.isArray(lista) ? lista.slice() : [];
  for (const parte of String(texto || "").split(/[,;\n]+/)) {
    const cod = normalizarCodigoEstrutura(parte);
    if (!cod) continue;
    const info = infoEstruturaCodigo(cod);
    const canon = info ? String(info.codigo) : cod;
    if (!out.some((x) => String(x).trim().toUpperCase() === canon.toUpperCase())) out.push(canon);
  }
  return out;
}
function removerCodigoEstrutura(lista, cod) {
  const alvo = String(cod || "").trim().toUpperCase();
  return (lista || []).filter((x) => String(x || "").trim().toUpperCase() !== alvo);
}
function editarEstruturasPoste(p, campo, novaLista, focoId) {
  const arr = [];
  const vistos = new Set();
  for (const item of novaLista || []) {
    const t = String(item || "").trim();
    if (!t || vistos.has(t.toUpperCase())) continue;
    vistos.add(t.toUpperCase()); arr.push(t);
  }
  editor.executar("Editar estruturas " + p.id, () => {
    p[campo] = arr;
    if (campo === "estruturasRealoca") p.realocar = arr.length > 0 || !!p.realocar;
    if (campo === "estruturasRealocarRemover") p.realocarRemover = arr.length > 0 || !!p.realocarRemover;
    p.semDados = false;
    p.anotacaoOriginal = false;
    revalidarEstruturas(S.projeto);
  }, editorCtx);
  if (S.tab === "detalhes" && S.selecionado && S.selecionado.tipo === "poste" && S.selecionado.numero === p.numero) renderDetalhes(focoId);
}
function editarFlagRealocaPoste(p, campo, valor) {
  const campoLista = campo === "realocar" ? "estruturasRealoca" : "estruturasRealocarRemover";
  editor.executar("Editar " + p.id, () => {
    p[campo] = !!valor;
    if (!valor) p[campoLista] = [];
    p.semDados = false;
    p.anotacaoOriginal = false;
    revalidarEstruturas(S.projeto);
  }, editorCtx);
  if (S.tab === "detalhes" && S.selecionado && S.selecionado.tipo === "poste" && S.selecionado.numero === p.numero) {
    renderDetalhes(valor ? (campo === "realocar" ? "epDetPostRealocaAdd" : "epDetPostRealocaRemAdd") : undefined);
  }
}
function ligarEstruturasPoste(box) {
  const p = S.selecionado && S.selecionado.tipo === "poste" ? acharPoste(S.selecionado.numero) : null;
  if (!p) return;
  box.querySelectorAll("[data-struct-remove]").forEach((btn) => {
    btn.addEventListener("click", (ev) => {
      ev.preventDefault();
      const campo = btn.dataset.structRemove;
      const info = ESTRUTURA_GRUPOS.find((g) => g.campo === campo);
      editarEstruturasPoste(p, campo, removerCodigoEstrutura(p[campo], btn.dataset.cod), info ? info.addId : undefined);
    });
  });
  box.querySelectorAll("[data-struct-flag]").forEach((chk) => {
    chk.addEventListener("change", () => {
      if (!chk.isConnected) return;
      editarFlagRealocaPoste(p, chk.dataset.structFlag, chk.checked);
    });
  });
  box.querySelectorAll("[data-struct-add]").forEach((inp) => {
    const campo = inp.dataset.structAdd;
    const sugBox = inp.closest(".ep-struct") ? inp.closest(".ep-struct").querySelector(".ep-struct-sugg") : null;
    let itens = [], ativo = -1;
    const fechar = () => { if (sugBox) { sugBox.classList.remove("open"); sugBox.innerHTML = ""; } itens = []; ativo = -1; };
    const pintar = () => {
      if (!sugBox) return;
      const opts = Array.from(sugBox.querySelectorAll(".ep-struct-opt"));
      opts.forEach((el, i) => el.classList.toggle("sel", i === ativo));
      if (opts[ativo]) opts[ativo].scrollIntoView({ block: "nearest" });
    };
    const abrir = () => {
      if (!sugBox) return;
      const termo = inp.value.trim();
      if (!termo) { fechar(); return; }
      const atuais = new Set((p[campo] || []).map((x) => String(x).trim().toUpperCase()));
      const normTxt = (s) => String(s || "").toUpperCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
      const qt = normTxt(termo);
      const comb = [];
      const vistos = new Set();
      for (const it of codigosEstruturasUsuario()) {
        const cod = normTxt(it[0]), nom = normTxt(it[1]), fam = normTxt(it[2]);
        if (!cod.startsWith(qt) && !cod.includes(qt) && !nom.includes(qt) && !fam.includes(qt)) continue;
        const up = String(it[0]).toUpperCase();
        if (atuais.has(up) || vistos.has(up)) continue;
        vistos.add(up);
        comb.push(it);
      }
      for (const it of buscarEstruturas(termo, 30)) {
        const up = String(it[0]).toUpperCase();
        if (atuais.has(up) || vistos.has(up)) continue;
        vistos.add(up);
        comb.push(it);
      }
      itens = comb.slice(0, 8);
      ativo = -1;
      if (!itens.length) {
        sugBox.innerHTML = `<div class="ep-struct-no">${termo ? "Nenhuma estrutura encontrada — pressione Enter para usar o código digitado" : "Comece a digitar o código ou o nome…"}</div>`;
        sugBox.classList.add("open");
        return;
      }
      sugBox.innerHTML = itens.map(([codigo, nome, familia], idx) =>
        `<button type="button" class="ep-struct-opt" data-idx="${idx}" role="option"><b>${escapeHtml(codigo)}</b><span>${escapeHtml(nome || "")}</span><em>${escapeHtml(familia || "")}</em></button>`
      ).join("");
      sugBox.classList.add("open");
      sugBox.querySelectorAll(".ep-struct-opt").forEach((btn) => {
        btn.addEventListener("mousedown", (ev) => ev.preventDefault());
        btn.addEventListener("click", () => {
          const item = itens[Number(btn.dataset.idx)];
          if (!item) return;
          editarEstruturasPoste(p, campo, adicionarCodigosEstrutura(p[campo], item[0]), inp.id);
        });
      });
    };
    const adicionarTexto = () => {
      const txt = inp.value.trim();
      if (!txt) return;
      const atual = p[campo] || [];
      const nova = adicionarCodigosEstrutura(atual, txt);
      if (nova.length === atual.length) { inp.value = ""; abrir(); return; }
      editarEstruturasPoste(p, campo, nova, inp.id);
    };
    inp.addEventListener("focus", abrir);
    inp.addEventListener("input", () => { ativo = -1; abrir(); });
    inp.addEventListener("keydown", (ev) => {
      if (ev.key === "ArrowDown") {
        ev.preventDefault();
        if (!itens.length) abrir();
        if (itens.length) { ativo = (ativo + 1) % itens.length; pintar(); }
      } else if (ev.key === "ArrowUp") {
        ev.preventDefault();
        if (itens.length) { ativo = (ativo - 1 + itens.length) % itens.length; pintar(); }
      } else if (ev.key === "Enter") {
        ev.preventDefault();
        if (ativo >= 0 && itens[ativo]) editarEstruturasPoste(p, campo, adicionarCodigosEstrutura(p[campo], itens[ativo][0]), inp.id);
        else adicionarTexto();
      } else if (ev.key === "," || ev.key === ";") {
        ev.preventDefault(); adicionarTexto();
      } else if (ev.key === "Escape") {
        ev.stopPropagation(); inp.value = ""; fechar();
      } else if (ev.key === "Backspace" && !inp.value && (p[campo] || []).length) {
        const atual = p[campo] || [];
        editarEstruturasPoste(p, campo, atual.slice(0, -1), inp.id);
      }
    });
    inp.addEventListener("blur", () => setTimeout(() => { if (sugBox && sugBox.isConnected && !sugBox.contains(document.activeElement)) fechar(); }, 160));
    const btnAdd = box.querySelector(`[data-struct-addbtn="${campo}"]`);
    btnAdd?.addEventListener("click", adicionarTexto);
  });
}
function renderDiagramaEsforcoSvg(pc) {
  if (!pc) return "";
  const R = Number(pc.r) || 0;
  const cx = 180, cy = 105;
  const forcas = Array.isArray(pc.forcas) ? pc.forcas.filter((f) => f && Number(f.forca) > 0) : [];
  if (!(R > 0) && !forcas.length) {
    return `<div class="ep-calc-vazio">Sem resultante para desenhar. Confira direções, cabos e vãos.</div>`;
  }
  const maxF = Math.max(1, ...forcas.map((f) => Number(f.forca) || 0));
  const circ = /circular|circ/i.test(String(pc.tipoPoste || ""));
  const eixo = Number(pc.eixoMaior) || 0;
  const rumo = Number(pc.rumo) || 0;
  const arrow = (angDeg, len, cor, marker) => {
    const a = (Number(angDeg) || 0) * Math.PI / 180;
    const dx = Math.cos(a), dy = -Math.sin(a);
    const x1 = cx + dx * 20, y1 = cy + dy * 20, x2 = cx + dx * len, y2 = cy + dy * len;
    return { x1, y1, x2, y2, dx, dy, cor, marker };
  };
  const arrowsF = forcas.map((f, i) => {
    const len = 24 + 42 * ((Number(f.forca) || 0) / maxF);
    return Object.assign({ nome: f.nome || ("F" + (i + 1)), desc: f.descricao || "", forca: Number(f.forca) || 0 }, arrow(f.angulo, len, "#2563eb", "epArrowAzul"));
  });
  const arrowsR = R > 0 ? [arrow(rumo, 44 + 28 * Math.min(1, R / Math.max(1, maxF)), "#dc2626", "epArrowVermelho")] : [];
  const svgForcas = arrowsF.map((a) => `<g><line x1="${a.x1.toFixed(1)}" y1="${a.y1.toFixed(1)}" x2="${a.x2.toFixed(1)}" y2="${a.y2.toFixed(1)}" stroke="${a.cor}" stroke-width="1.8" marker-end="url(#${a.marker})"><title>${escapeHtml(a.nome)} · ${escapeHtml(fmtCalc(a.forca))} daN${a.desc ? " · " + escapeHtml(a.desc) : ""}</title></line><text x="${(a.x2 + a.dx * 10).toFixed(1)}" y="${(a.y2 + a.dy * 10 + 3).toFixed(1)}" text-anchor="middle" font-size="9" fill="${a.cor}">${escapeHtml(a.nome)}</text></g>`).join("");
  const svgR = arrowsR.map((a) => `<g><line x1="${a.x1.toFixed(1)}" y1="${a.y1.toFixed(1)}" x2="${a.x2.toFixed(1)}" y2="${a.y2.toFixed(1)}" stroke="${a.cor}" stroke-width="2.6" marker-end="url(#${a.marker})"><title>R ${escapeHtml(fmtCalc(R))} daN · rumo ${escapeHtml(fmtCalc(rumo, 1))}°</title></line><text x="${(a.x2 + a.dx * 14).toFixed(1)}" y="${(a.y2 + a.dy * 14 + 3).toFixed(1)}" text-anchor="middle" font-size="10" font-weight="700" fill="${a.cor}">R</text></g>`).join("");
  const simbolo = circ
    ? `<circle cx="${cx}" cy="${cy}" r="18" fill="rgba(100,116,139,.12)" stroke="#475569" stroke-width="1.8"/><circle cx="${cx}" cy="${cy}" r="2" fill="#475569"/>`
    : `<g transform="rotate(${-eixo} ${cx} ${cy})">
        <line x1="${cx - 56}" y1="${cy}" x2="${cx + 56}" y2="${cy}" stroke="#94a3b8" stroke-width="1" stroke-dasharray="4 3"/>
        <line x1="${cx}" y1="${cy - 46}" x2="${cx}" y2="${cy + 46}" stroke="#94a3b8" stroke-width="1" stroke-dasharray="4 3"/>
        <rect x="${cx - 30}" y="${cy - 27}" width="7" height="54" rx="1" fill="rgba(100,116,139,.18)" stroke="#475569" stroke-width="1.5"/>
        <rect x="${cx - 23}" y="${cy - 6}" width="46" height="12" fill="rgba(100,116,139,.12)" stroke="#475569" stroke-width="1.5"/>
        <rect x="${cx + 23}" y="${cy - 27}" width="7" height="54" rx="1" fill="rgba(100,116,139,.18)" stroke="#475569" stroke-width="1.5"/>
      </g>`;
  const legendaForcas = forcas.slice(0, 4).map((f, i) => `<span><i style="background:#2563eb"></i>${escapeHtml(f.nome || ("F" + (i + 1)))} ${escapeHtml(fmtCalc(f.forca))} daN${f.angulo != null ? " · " + escapeHtml(fmtCalc(f.angulo, 1)) + "°" : ""}</span>`).join("");
  return `<div class="ep-calc-diagram-wrap">
    <svg class="ep-calc-svg" viewBox="0 0 360 210" role="img" aria-label="Diagrama vetorial do esforço no poste">
      <defs>
        <marker id="epArrowAzul" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#2563eb"/></marker>
        <marker id="epArrowVermelho" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#dc2626"/></marker>
      </defs>
      ${simbolo}
      ${svgForcas}
      ${svgR}
    </svg>
    <div class="ep-calc-legenda">
      ${R > 0 ? `<span><i style="background:#dc2626"></i>R ${escapeHtml(fmtCalc(R))} daN · rumo ${escapeHtml(fmtCalc(rumo, 1))}°</span>` : ""}
      ${pc.deq != null ? `<span>Deq ${escapeHtml(fmtCalc(pc.deq))} daN</span>` : ""}
      ${pc.phi != null ? `<span>φ ${escapeHtml(fmtCalc(pc.phi, 1))}°</span>` : ""}
      ${pc.zona ? `<span>Zona ${escapeHtml(pc.zona)}</span>` : ""}
      ${legendaForcas}
    </div>
  </div>`;
}

function renderCalculoPosteSecao(p) {
  const idPoste = "P" + p.numero;
  const calc = S.calculo || {};
  const r = calc.resultado;
  const pc = r && Array.isArray(r.postes) ? r.postes.find((x) => String(x.id || "").toUpperCase() === idPoste) : null;
  const pp = calc.porPoste;
  const ppNeste = !!(pp && pp.alvo === p.numero);
  const redesAlvo = S.projeto ? redesDoPoste(S.projeto, p.numero) : { mt: false, bt: false };
  const area = calc.area === "rural" ? "rural" : "urbana";
  const trs = r && Array.isArray(r.tramos) ? r.tramos : [];
  const trsPoste = [];
  const idsTramos = pc && Array.isArray(pc.tramos) ? pc.tramos : [];
  for (const id of idsTramos) {
    const t = trs.find((x) => x.id === id);
    if (t && !trsPoste.includes(t)) trsPoste.push(t);
  }
  if (!trsPoste.length && trs[0] && trs[0].tipo === "PorPoste") trsPoste.push(trs[0]);
  const estadoCarregando = !!calc.carregando;
  let resHtml = "";
  if (calc.erro) resHtml += `<div class="ep-info-box warn">${escapeHtml(calc.erro)}</div>`;
  if (pc) {
    const normaTxt = pc.resultadoTipo === "NORMA"
      ? [pc.normaFonte || "NORMA", pc.normaEstrutura || "", pc.normaPoste || ""].filter(Boolean).join(" · ")
      : (pc.resultadoTipo === "NORMA_SEM_SOLUCAO" ? "sem solução na norma" : "cálculo");
    const estTxt = pc.normaEstrutura || pc.estruturaRecomendada || pc.estruturaSugerida || "—";
    const vr5Txt = trsPoste.length
      ? trsPoste.map((t) => `${t.rede || "MT"} ${fmtCalc(t.vr5)} m`).join(" · ")
      : (Array.isArray(pc.vr5s) && pc.vr5s.length ? pc.vr5s.map((v) => fmtCalc(v)).join(" / ") + " m" : "—");
    const tramoTxt = trsPoste.length
      ? trsPoste.map((t) => t.nome || `${t.rede || "MT"} ${t.id}`).join(" | ")
      : (Array.isArray(pc.tramos) && pc.tramos.length ? pc.tramos.join(", ") : "—");
    const divs = Array.isArray(pc.divergencias) ? pc.divergencias : [];
    const avisos = Array.isArray(pc.avisos) ? pc.avisos : [];
    resHtml += renderDiagramaEsforcoSvg(pc);
    resHtml += `<div class="ep-calc-mini">
      <div><span>R</span><b>${escapeHtml(fmtCalc(pc.r))} daN</b></div>
      <div><span>Deq</span><b>${escapeHtml(fmtCalc(pc.deq))} daN</b></div>
      <div><span>Rumo</span><b>${escapeHtml(fmtCalc(pc.rumo, 1))}°</b></div>
      <div><span>Norma / estrutura</span><b>${escapeHtml(normaTxt)}${estTxt ? " · " + escapeHtml(estTxt) : ""}</b></div>
      <div><span>Vão regulador (VR5)</span><b>${escapeHtml(vr5Txt)}</b></div>
      <div><span>Tramo</span><b>${escapeHtml(tramoTxt)}</b></div>
    </div>`;
    if (divs.length) resHtml += `<div class="ep-calc-poste-div">${divs.slice(0, 4).map((d) => "• " + escapeHtml(d)).join("<br>")}</div>`;
    if (avisos.length) resHtml += `<div class="ep-calc-poste-aviso">${avisos.slice(0, 2).map((a) => "• " + escapeHtml(a)).join("<br>")}</div>`;
  } else if (r) {
    resHtml += '<div class="ep-calc-info">O resultado atual não inclui este poste. Use <b>Calcular esforço do poste</b> ou <b>Automático</b>.</div>';
  } else if (!ppNeste) {
    resHtml += '<div class="ep-calc-info">Clique em <b>Calcular esforço do poste</b> para marcar as amarrações (onde acaba o vão regulador) — ou em <b>Automático</b> para detectar e calcular sem cliques.</div>';
  }
  const uv = calc.ultimoVao;
  const uvHtml = (!ppNeste && uv && uv.alvo === p.numero)
    ? `<div class="ep-calc-info">Últimas amarrações (${uv.auto ? "automático" : "manual"}): <b>MT</b> ${escapeHtml(fmtListaPostes(uv.mt))} · <b>BT</b> ${escapeHtml(fmtListaPostes(uv.bt))}</div>`
    : "";
  const ppHtml = ppNeste
    ? `<div class="ep-info-box"><b>Vão regulador · P${p.numero}</b>` +
      ((redesAlvo.mt || redesAlvo.bt) ? ` <small>(${[redesAlvo.mt ? "MT" : "", redesAlvo.bt ? "BT" : ""].filter(Boolean).join(" + ")})</small>` : "") +
      `<br>Clique no desenho nos postes onde acaba o vão regulador (<b>amarrações</b>).` +
      ((redesAlvo.mt && redesAlvo.bt) ? " Postes com <b>MT e BT</b> perguntam para qual vão é a marcação." : "") +
      `<br><b>Amarrações MT:</b> ${(pp.amarracoesMT || []).length ? escapeHtml(fmtListaPostes(pp.amarracoesMT)) : "<i>clique nos postes</i>"}` +
      `<br><b>Amarrações BT:</b> ${(pp.amarracoesBT || []).length ? escapeHtml(fmtListaPostes(pp.amarracoesBT)) : "<i>clique nos postes</i>"}` +
      `<br><small>Enter calcula · Esc cancela · Backspace desfaz a última</small></div>`
    : "";
  return `<section class="ep-prop-sec ep-calc-poste ep-min" id="epDetCalcSec">
    <div class="ep-sec-head"><div class="ep-prop-title">Cálculo de esforço</div><span class="ep-sec-hint">${estadoCarregando ? "calculando…" : "Rust · CadSuite"}</span></div>
    <div class="ep-calc-fluxo">
      <button type="button" class="ep-btn small primary${ppNeste ? " active" : ""}" data-det-acao="calcPorPoste" ${estadoCarregando ? "disabled" : ""} title="Clique nos postes onde acaba o vão regulador (amarrações), de MT e BT">${ppNeste ? "Cancelar marcação" : "Calcular esforço do poste"}</button>
      <button type="button" class="ep-btn small" data-det-acao="calcAuto" ${estadoCarregando ? "disabled" : ""} title="Detecta automaticamente as amarrações MT/BT e calcula o vão regulador">${estadoCarregando ? "Calculando…" : "Automático"}</button>
    </div>
    ${ppNeste ? `<div class="ep-det-actions"><button type="button" class="ep-btn small primary" data-det-acao="calcConcluir" ${estadoCarregando ? "disabled" : ""}>Calcular vão regulador</button></div>` : ""}
    ${ppHtml}
    ${uvHtml}
    ${resHtml}
    <div class="ep-calc-dica">Arraste os rótulos da camada de cálculo no desenho para afastá-los das anotações; ela é temporária e não vai para o DXF.</div>
    <details class="ep-calc-avancado" ${ppNeste ? "open" : ""}>
      <summary>Opções e ações avançadas</summary>
      <div class="ep-calc-poste-opts">
        <label>Área <select data-calc-area><option value="urbana"${area === "urbana" ? " selected" : ""}>Urbana</option><option value="rural"${area === "rural" ? " selected" : ""}>Rural</option></select></label>
        <label><input type="checkbox" data-calc-visual ${calc.mostrarVisual !== false ? "checked" : ""}> Visualização</label>
        <label><input type="checkbox" data-calc-angulos ${calc.mostrarAngulos !== false ? "checked" : ""}> Ângulos</label>
        <label><input type="checkbox" data-calc-vetor ${calc.mostrarVetor !== false ? "checked" : ""}> Vetor no desenho</label>
      </div>
      <div class="ep-det-actions">
        <button type="button" class="ep-btn small" data-det-acao="calcRodar" ${estadoCarregando ? "disabled" : ""}>Calcular rede toda</button>
        <button type="button" class="ep-btn small" data-det-acao="calcExportar" title="Exportar JSON do cálculo">JSON</button>
        <button type="button" class="ep-btn small" data-det-acao="calcLimpar" title="Limpar resultado e visualização">Limpar</button>
      </div>
    </details>
  </section>`;
}
function cardPerfilCfg(tipo) {
  const p = perfilAtivo();
  const base = { minimalista: true, campos: [], acoes: [], ocultarCampos: [] };
  const c = p && p.cards && p.cards[tipo] ? p.cards[tipo] : null;
  if (!c) return base;
  return {
    minimalista: c.minimalista !== false,
    campos: Array.isArray(c.campos) ? c.campos : [],
    acoes: Array.isArray(c.acoes) ? c.acoes : [],
    ocultarCampos: Array.isArray(c.ocultarCampos) ? c.ocultarCampos : [],
  };
}
function opsCardInclui(lista, opAtual) {
  if (!Array.isArray(lista) || !lista.length) return true;
  const norm = (s) => String(s == null ? "" : s).toUpperCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").trim();
  const alvo = norm(opAtual);
  return lista.some((o) => norm(o) === alvo);
}
function renderPerfilCardExtras(tipo, alvo, opAtual) {
  const cfg = cardPerfilCfg(tipo);
  const campos = cfg.campos.filter((f) => f && f.chave && opsCardInclui(f.operacoes, opAtual));
  const acoes = cfg.acoes.filter((a) => a && opsCardInclui(a.operacoes, opAtual));
  if (!campos.length && !acoes.length) return "";
  const ex = alvo && alvo.extras && typeof alvo.extras === "object" ? alvo.extras : {};
  let html = "";
  if (campos.length) {
    const itens = campos.map((f) => {
      const chave = String(f.chave || "").trim();
      const rotulo = escapeHtml(f.rotulo || chave);
      const temVal = Object.prototype.hasOwnProperty.call(ex, chave);
      const valor = temVal ? ex[chave] : (f.padrao != null ? f.padrao : "");
      const tipoCampo = String(f.tipo || "texto").toLowerCase();
      const attrs = `data-det-campo="extra:${escapeHtml(chave)}" id="epDetExtra_${escapeHtml(tipo)}_${escapeHtml(chave)}"`;
      if (tipoCampo === "checkbox") {
        const marcado = valor === true || valor === "true" || valor === 1 || valor === "1";
        return `<label class="ep-field ep-check-line"><input type="checkbox" ${attrs} ${marcado ? "checked" : ""}> ${rotulo}</label>`;
      }
      if (tipoCampo === "select") {
        const opts = (Array.isArray(f.opcoes) ? f.opcoes : []).map((o) => {
          const v = String(o);
          return `<option value="${escapeHtml(v)}"${v === String(valor) ? " selected" : ""}>${escapeHtml(v)}</option>`;
        }).join("");
        return `<label class="ep-field"><span>${rotulo}</span><select ${attrs}>${opts}</select></label>`;
      }
      if (tipoCampo === "numero") {
        return `<label class="ep-field"><span>${rotulo}</span><input type="number" step="any" ${attrs} value="${escapeHtml(valor == null ? "" : String(valor))}"></label>`;
      }
      return `<label class="ep-field"><span>${rotulo}</span><input type="text" ${attrs} value="${escapeHtml(valor == null ? "" : String(valor))}"></label>`;
    }).join("");
    html += `<div class="ep-prop-sec ep-perfil-card-extra"><div class="ep-sec-head"><div class="ep-prop-title">Campos do perfil</div><span class="ep-sec-hint">${escapeHtml((perfilAtivo().nome || "Perfil"))}</span></div><div class="ep-form-grid ep-det-grid">${itens}</div></div>`;
  }
  if (acoes.length) {
    const botoes = acoes.map((a) => {
      const rot = escapeHtml(a.rotulo || a.acao || a.id || "Ação");
      return `<button type="button" class="ep-btn small" data-perfil-acao="${escapeHtml(a.id || "")}" title="Ação do perfil ${escapeHtml(perfilAtivo().nome || "")}">${rot}</button>`;
    }).join("");
    html += `<div class="ep-det-actions ep-perfil-card-acoes">${botoes}</div>`;
  }
  return html;
}
function aplicarOcultarCamposCard(box, tipo, cfg) {
  const lista = (cfg.ocultarCampos || []).map((s) => String(s || "").trim().toLowerCase()).filter(Boolean);
  if (!lista.length) return;
  const esconder = (el) => { if (el) { el.style.display = "none"; el.classList.add("ep-campo-oculto"); } };
  const acharCampo = (campo) => {
    const el = box.querySelector(`[data-det-campo="${campo}"]`);
    if (!el) return null;
    return el.closest(".ep-field") || el.closest("label") || el;
  };
  for (const campo of lista) {
    if (tipo === "poste") {
      if (campo === "operacao") esconder(box.querySelector("[data-post-op]")?.closest(".ep-prop-sec"));
      else if (campo === "tipo") esconder(acharCampo("tipo") || box.querySelector("[data-post-tipo]")?.closest(".ep-field"));
      else if (campo === "sugestao") esconder(box.querySelector(".ep-sug-card"));
      else if (campo === "estruturas") esconder(box.querySelector(".ep-struct-body")?.closest(".ep-prop-sec"));
      else if (campo === "anotacao") esconder(box.querySelector("[data-anot-acoes]"));
      else if (campo === "baterramento") esconder(box.querySelector(".ep-barr-top"));
      else if (campo === "ramais") esconder(box.querySelector("[data-ramais-sec]"));
      else if (campo === "calculo") esconder(box.querySelector("#epDetCalcSec"));
      else if (campo === "meta" || campo === "coordenadas") esconder(box.querySelector(".ep-det-meta"));
      else esconder(acharCampo(campo));
    } else {
      if (campo === "detalhes") esconder(box.querySelector(".ep-cabo-detalhes"));
      else if (campo === "retirada") esconder(box.querySelector('[data-det-campo="metragemRemover"]')?.closest(".ep-prop-sec"));
      else if (campo === "meta") esconder(box.querySelector(".ep-det-meta"));
      else esconder(acharCampo(campo));
    }
  }
}
function enxugarCardMinimalista(box, tipo) {
  box.classList.toggle("ep-card-min", tipo === "poste" || tipo === "cabo");
}

function renderDetalhes(focoId) {
  const box = $("#epDetalhesBox");
  if (!box) return;
  box.classList.remove("ep-card-min");
  const ed = S.editor;
  if (temSelecaoParaCard()) S.sidebarManual = false;
  aplicarSidebarUI();
  if (S.projeto && ed && ed.dxfSel) { renderPropriedadesEntidade(box); return; }
  if (S.projeto && ed && ed.textoSelecionado != null && Array.isArray(S.projeto.textos) && S.projeto.textos[ed.textoSelecionado]) {
    renderPropriedadesTexto(box);
    return;
  }
  const sel = S.selecionado;
  if (!S.projeto || !sel) {
    box.dataset.selKey = "";
    box.innerHTML = '<div class="ep-empty-list">Selecione um poste, cabo, texto ou elemento do desenho para ver o card.</div>';
    return;
  }
  const chaveSel = sel.tipo === "poste" ? "poste:" + sel.numero
    : sel.tipo === "trecho" ? "trecho:" + sel.idx
    : sel.tipo === "estrutura" ? "estrutura:" + sel.numero + ":" + sel.chave
    : String(sel.tipo || "");
  const mesmaSelecao = box.dataset.selKey === chaveSel;
  const scrollAnterior = mesmaSelecao ? box.scrollTop : 0;
  if (!mesmaSelecao) delete box.dataset.ramalQtd;
  const ramalQtd = mesmaSelecao ? normalizarQuantidadeRamal(box.dataset.ramalQtd) : 1;
  if (sel.tipo === "poste") {
    const p = acharPoste(sel.numero);
    if (!p) { box.innerHTML = '<div class="ep-empty-list">Poste não encontrado.</div>'; return; }
    const rot = Math.round((Number(p.rotacao) || 0) * 100) / 100;
    const qtdPostes = quantidadePostesDe(p);
    const posPostes = posicoesPostes(p);
    const codigoAnot = codigoAnotacaoPoste(p);
    const opAtual = POSTE_OPS.some(([o]) => o === p.operacao) ? p.operacao : "Instalar";
    const tipoAtual = POSTE_TIPOS.some(([t]) => t === p.tipo) ? p.tipo : "DT";
    const aplicarEm = opAtual === "Manter" ? "Manter" : opAtual === "Remover" ? "Remover" : "Instalar";
    const sugInfo = p.estruturaSugerida ? infoEstruturaCodigo(p.estruturaSugerida) : null;
    const sug = p.estruturaSugerida
      ? `<div class="ep-sug-card">
          <div class="ep-sug-head">Sugestão pela angulação</div>
          <div class="ep-sug-main">
            <span class="ep-sug-code">${escapeHtml(p.estruturaSugerida)}</span>
            ${sugInfo && sugInfo.nome ? `<span class="ep-sug-desc">${escapeHtml(sugInfo.nome)}</span>` : ""}
          </div>
          ${(p.situacaoEstrutura || p.anguloExterno != null) ? `<div class="ep-sug-meta">${p.situacaoEstrutura ? `<span>${escapeHtml(p.situacaoEstrutura)}</span>` : ""}${p.anguloExterno != null ? `<span>deflexão ${Number(p.anguloExterno).toFixed(1)}°</span>` : ""}</div>` : ""}
          <div class="ep-sug-actions"><button type="button" class="ep-btn small" data-det-acao="aplicarSugestao">Usar em ${escapeHtml(aplicarEm)}</button></div>
        </div>`
      : "";
    box.innerHTML = `
      <div class="ep-det-head">
        <div><span class="ep-det-eyebrow">Poste${qtdPostes > 1 ? ` · ${qtdPostes} postes` : ""}</span><div class="ep-det-title-row"><h3>${escapeHtml(p.id)}</h3><button type="button" class="ep-btn small ep-det-edit-btn" data-det-acao="renumerar" title="Editar o número deste ponto" aria-label="Editar número do poste">Editar</button></div></div>
        <span class="ep-det-badge ${escapeHtml(String(p.operacao).toLowerCase())}">${escapeHtml(p.operacao)}</span>
      </div>
      ${opAtual !== "Instalar" ? `<section class="ep-prop-sec ep-barr-top">
        <div class="ep-field"><span>Barramento</span>
          <div class="ep-inline-action">
            <input id="epDetPostBarr" type="text" value="${escapeHtml(p.baterramento || "")}" data-det-campo="baterramento" placeholder="Ex.: H044357">
            <button type="button" class="ep-btn small" data-det-acao="vincular" title="Buscar barramento na base">Vincular</button>
          </div>
        </div>
      </section>` : ""}
      <section class="ep-prop-sec ep-op-min">
        <div class="ep-sec-head"><div class="ep-prop-title">Operação</div></div>
        <div class="ep-seg" role="group" aria-label="Operação do poste">
          ${POSTE_OPS.map(([o, d]) => `<button type="button" class="ep-seg-btn${o === opAtual ? " active" : ""}" data-post-op="${escapeHtml(o)}" aria-pressed="${o === opAtual ? "true" : "false"}" title="${escapeHtml(d)}"><i class="ep-seg-dot ${o.toLowerCase()}"></i>${escapeHtml(o)}</button>`).join("")}
        </div>
      </section>
      ${sug}
      <section class="ep-prop-sec">
        <div class="ep-sec-head"><div class="ep-prop-title">Dimensionamento</div><span class="ep-sec-hint">Código ${escapeHtml(codigoAnot)}</span></div>
        <div class="ep-form-grid ep-det-grid">
          <label class="ep-field"><span>Altura (m)</span><input id="epDetPostAlt" type="number" min="4" max="30" step="1" value="${p.altura}" data-det-campo="altura"></label>
          <label class="ep-field"><span>Esforço (daN)</span><input id="epDetPostEsf" type="text" inputmode="numeric" value="${escapeHtml(p.esforcoTxt)}" data-det-campo="esforco"></label>
          <label class="ep-field"><span>Quantidade de postes <small>mesma anotação</small></span>
            <input id="epDetPostQtd" type="number" min="1" max="${MAX_POSTES_POR_PONTO}" step="1" value="${qtdPostes}" data-det-campo="quantidadePostes" title="Ex.: 2 para estrutura HTE — a anotação exibe 2 ${escapeHtml(p.codigoDescricao)}">
          </label>
          <div class="ep-field"><span>Tipo de poste</span>
            <div class="ep-seg ep-seg-mini" role="group" aria-label="Tipo de poste">
              ${POSTE_TIPOS.map(([t, d]) => `<button type="button" class="ep-seg-btn${t === tipoAtual ? " active" : ""}" data-post-tipo="${escapeHtml(t)}" aria-pressed="${t === tipoAtual ? "true" : "false"}" title="${escapeHtml(d)}">${escapeHtml(t)}</button>`).join("")}
            </div>
          </div>
          <div class="ep-field full ep-rot-field ep-rot-postes">
            <span>${qtdPostes > 1 ? "Posição e rotação dos postes" : "Posição e rotação do poste"} <small>${qtdPostes > 1 ? "cada poste gira independente · mesma anotação" : "graus · X/Y movem o bloco sem mover o ponto"}</small></span>
            <div class="ep-post-rot-list">
              ${qtdPostes > 1 ? `<div class="ep-post-rot-row ep-post-pos-row">
                <span class="ep-post-rot-tag">Centrar</span>
                <button type="button" class="ep-btn small" data-postes-alinhar="horizontal" title="Colocar os postes lado a lado com o ponto de coordenada no meio">Horizontal</button>
                <button type="button" class="ep-btn small" data-postes-alinhar="vertical" title="Colocar os postes um acima do outro com o ponto de coordenada no meio">Vertical</button>
              </div>` : ""}
              <div class="ep-post-rot-row ep-post-rot-principal">
                <span class="ep-post-rot-tag">${qtdPostes > 1 ? "Poste 1" : "Bloco"}</span>
                <div class="ep-rot-control ep-rot-compact">
                  <button type="button" class="ep-btn small" data-det-rot="-15" title="Girar 15° no sentido horário">−15°</button>
                  <input type="number" id="epDetPostRot" step="1" value="${rot}" data-det-campo="rotacao" aria-label="Rotação em graus">
                  <button type="button" class="ep-btn small" data-det-rot="15" title="Girar 15° no sentido anti-horário">+15°</button>
                </div>
                <div class="ep-post-rot-pos">
                  <label title="Deslocamento X do poste em relação ao ponto de coordenada (m)"><span>X</span><input type="number" step="0.1" value="${Math.round((Number(posPostes[0].dx) || 0) * 1000) / 1000}" data-det-campo="postePrincipalDx" aria-label="Deslocamento X do poste 1 em metros"></label>
                  <label title="Deslocamento Y do poste em relação ao ponto de coordenada (m)"><span>Y</span><input type="number" step="0.1" value="${Math.round((Number(posPostes[0].dy) || 0) * 1000) / 1000}" data-det-campo="postePrincipalDy" aria-label="Deslocamento Y do poste 1 em metros"></label>
                </div>
              </div>
              ${posPostes.slice(1).map((pos, idx) => `
                <div class="ep-post-rot-row ep-post-rot-extra" data-extra-idx="${idx}">
                  <span class="ep-post-rot-tag">Poste ${idx + 2}</span>
                  <div class="ep-rot-control ep-rot-compact">
                    <button type="button" class="ep-btn small" data-extra-rot="-15" data-idx="${idx}" title="Girar 15° no sentido horário">−15°</button>
                    <input type="number" step="1" value="${Math.round((Number(pos.rot) || 0) * 100) / 100}" data-det-campo="posteExtraRot" data-idx="${idx}" aria-label="Rotação do poste ${idx + 2} em graus">
                    <button type="button" class="ep-btn small" data-extra-rot="15" data-idx="${idx}" title="Girar 15° no sentido anti-horário">+15°</button>
                  </div>
                  <div class="ep-post-rot-pos">
                    <label title="Deslocamento X do poste ${idx + 2} em metros"><span>X</span><input type="number" step="0.1" value="${Math.round((Number(pos.dx) || 0) * 1000) / 1000}" data-det-campo="posteExtraDx" data-idx="${idx}" aria-label="Deslocamento X do poste ${idx + 2} em metros"></label>
                    <label title="Deslocamento Y do poste ${idx + 2} em metros"><span>Y</span><input type="number" step="0.1" value="${Math.round((Number(pos.dy) || 0) * 1000) / 1000}" data-det-campo="posteExtraDy" data-idx="${idx}" aria-label="Deslocamento Y do poste ${idx + 2} em metros"></label>
                  </div>
                </div>`).join("")}
            </div>
          </div>
        </div>
      </section>
      <section class="ep-prop-sec ep-struct-sec">
        <div class="ep-sec-head"><div class="ep-prop-title">Estruturas</div></div>
        ${renderEstruturasPoste(p)}
      </section>
      ${opAtual !== "Instalar" ? `<section class="ep-prop-sec ep-ramais-sec" data-ramais-sec>
        <div class="ep-sec-head"><div class="ep-prop-title">Ramais</div><span class="ep-sec-hint">quantidade e tipo</span></div>
        ${htmlRamaisControles(p.ramais || "", "epDetPostRamal", ramalQtd)}
      </section>` : ""}
      <div class="ep-det-actions ep-anot-acoes" data-anot-acoes>
        <button type="button" class="ep-btn small" data-det-acao="resetAnot" title="Voltar a anotação para a posição automática">Anotação automática</button>
        <button type="button" class="ep-btn small" data-det-acao="centrar" title="Centralizar este poste no desenho">Centralizar no desenho</button>
      </div>
      ${renderPerfilCardExtras("poste", p, opAtual)}
      ${renderCalculoPosteSecao(p)}`;
  } else if (sel.tipo === "trecho") {
    const t = acharTrecho(sel.idx);
    if (!t) { box.innerHTML = '<div class="ep-empty-list">Cabo não encontrado.</div>'; return; }
    const lista = t.rede === "MT" ? CABOS_MT_LISTA : CABOS_BT_LISTA;
    const opCaboAtual = CABO_OPS.includes(t.operacao) ? t.operacao : "Instalando";
    const retira = opCaboAtual === "Realocando" || opCaboAtual === "Substituindo";
    const mapa = String(t.mapeamento || "").toLowerCase();
    const mapaTxt = mapa ? mapa.charAt(0).toUpperCase() + mapa.slice(1) : "—";
    const pts = pontosTrecho(t);
    const dist = pts ? Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]) : 0;
    const distArred = dist > 0 ? Math.max(1, Math.round(dist)) : null;
    const aviso = t.avisoCondutor ? `<div class="ep-info-box warn">${escapeHtml(t.avisoCondutor)}</div>` : "";
    const optsOp = CABO_OPS.map((o) => `<option value="${escapeHtml(o)}"${o === opCaboAtual ? " selected" : ""}>${escapeHtml(o)}</option>`).join("");
    const optsCabo = lista.map((x) => `<option value="${escapeHtml(x)}"></option>`).join("");
    box.innerHTML = `
      <div class="ep-det-head">
        <div><span class="ep-det-eyebrow">Cabo ${escapeHtml(t.rede)}</span><h3>${escapeHtml(t.id)}</h3></div>
        <span class="ep-det-badge ${escapeHtml(opCaboAtual.toLowerCase())}">${escapeHtml(t.operacao)}</span>
      </div>
      <div class="ep-det-meta">
        <span class="ep-meta-pill">P${t.origem} → P${t.destino}</span>
        <span class="ep-meta-pill">${t.metragem != null ? fmtProp(t.metragem, 0) + " m" : "sem metragem"}</span>
        <span class="ep-meta-pill">${escapeHtml(t.fonte || "sem fonte")}</span>
      </div>
      <section class="ep-prop-sec ep-cabo-card">
        <div class="ep-sec-head"><div class="ep-prop-title">Cabo do vão</div><span class="ep-sec-hint">rede · cabo · operação · remover</span></div>
        <div class="ep-cabo-grid">
          <div class="ep-field"><span>Rede</span><div class="ep-cabo-rede"><span class="tag">${escapeHtml(t.rede)}</span>${escapeHtml(t.rede === "MT" ? "Média tensão" : "Baixa tensão")}</div></div>
          <label class="ep-field"><span>Operação</span><select id="epDetCaboOp" data-det-campo="operacao">${optsOp}</select></label>
          <label class="ep-field full"><span>Cabo</span><input id="epDetCaboDesc" type="text" list="epDetCaboList" autocomplete="off" value="${escapeHtml(t.descricao || "")}" data-det-campo="descricao" placeholder="Escolha ou digite o cabo (ex.: 3xS04-13,8kV)"><datalist id="epDetCaboList">${optsCabo}</datalist></label>
          ${retira ? `<label class="ep-field"><span>Remover</span><input id="epDetCaboDescRem" type="text" list="epDetCaboList" autocomplete="off" value="${escapeHtml(t.descricaoRemover || "")}" data-det-campo="descricaoRemover" placeholder="Cabo a retirar"></label>` : ""}
          <label class="ep-field"><span>Metragem (m)</span><input id="epDetCaboMet" type="number" min="0" step="1" value="${t.metragem ?? ""}" data-det-campo="metragem" placeholder="${distArred != null ? distArred : ""}"></label>
          <label class="ep-field"><span>Escala da anotação</span><input id="epDetCaboEscala" type="number" min="0.25" max="4" step="0.05" value="${Math.max(0.25, Math.min(4, Number(t.escalaAnotacao) || 1))}" data-det-campo="escalaAnotacao"></label>
        </div>
        <div class="ep-det-actions-inline">
          <button type="button" class="ep-btn small" data-det-acao="metDist" ${distArred ? "" : "disabled"}>Usar distância${distArred ? ` (${fmtProp(distArred, 0)} m)` : ""}</button>
          <button type="button" class="ep-btn small" data-det-acao="restaurarOriginal" title="Usar o condutor informado no eProject como cabo">Usar condutor original</button>
          <button type="button" class="ep-btn small" data-det-acao="centrarCabo">Centralizar</button>
        </div>
        ${aviso}
      </section>
      ${retira ? `<section class="ep-prop-sec"><div class="ep-sec-head"><div class="ep-prop-title">Retirada</div></div>
        <div class="ep-cabo-grid">
          <label class="ep-field"><span>Metragem a retirar (m)</span><input id="epDetCaboMetRem" type="number" min="0" step="1" value="${t.metragemRemover ?? ""}" data-det-campo="metragemRemover" placeholder="usa a metragem"></label>
        </div></section>` : ""}
      <details class="ep-cabo-detalhes">
        <summary>Detalhes do eProject</summary>
        <div class="ep-cabo-grid">
          <label class="ep-field"><span>Condutor (eProject)</span><input id="epDetCaboCond" type="text" value="${escapeHtml(t.condutor || "")}" data-det-campo="condutor"></label>
          <label class="ep-field"><span>Fases</span><input id="epDetCaboFases" type="text" value="${escapeHtml(t.fases || "")}" data-det-campo="fases"></label>
        </div>
        <div class="ep-cabo-meta">Mapeamento: <b>${escapeHtml(mapaTxt)}</b>${t.textoOriginal ? `<br>Anotação original: <span class="ep-mono">${escapeHtml(t.textoOriginal)}</span>` : ""}</div>
      </details>
      ${renderPerfilCardExtras("cabo", t, opCaboAtual)}`;
  } else if (sel.tipo === "estrutura") {
    const p = acharPoste(sel.numero);
    const item = p ? blocosEstruturaPoste(p).find((it) => it.chave === sel.chave) : null;
    if (!p || !item) { box.innerHTML = '<div class="ep-empty-list">Estrutura não encontrada.</div>'; return; }
    const tr = transformEstruturaPoste(p, item);
    const rotP = ((Number(p.rotacao) || 0) % 360 + 360) % 360;
    const total = ((rotP + tr.rot) % 360 + 360) % 360;
    const nomeBloco = item.bloco && item.bloco.nome ? item.bloco.nome : "—";
    const temCustom = tr.rot !== 0 || tr.dx !== 0 || tr.dy !== 0;
    box.innerHTML = `
      <div class="ep-det-head">
        <div><span class="ep-det-eyebrow">Estrutura · ${escapeHtml(p.id)}</span><h3>${escapeHtml(item.codigo)}</h3></div>
        <span class="ep-det-badge">${escapeHtml(nomeBloco)}</span>
      </div>
      <div class="ep-det-meta">
        <span class="ep-meta-pill">Poste ${escapeHtml(p.id)}</span>
        <span class="ep-meta-pill">${escapeHtml(p.operacao)}</span>
        ${item.operacao ? `<span class="ep-meta-pill">${escapeHtml(item.operacao)}</span>` : ""}
        <span class="ep-meta-pill">${escapeHtml(p.tipo)}</span>
      </div>
      <section class="ep-prop-sec">
        <div class="ep-sec-head"><div class="ep-prop-title">Rotação e posição da estrutura</div><span class="ep-sec-hint">poste ${fmtProp(rotP, 1)}° · total ${fmtProp(total, 1)}°</span></div>
        <div class="ep-form-grid">
          <div class="ep-field full"><span>Rotação própria <small>graus (soma à rotação do poste)</small></span>
            <div class="ep-rot-control ep-rot-compact">
              <button type="button" class="ep-btn small" data-est-rot="-15" title="Girar 15° no sentido horário">−15°</button>
              <input type="number" id="epDetEstRot" step="1" value="${Math.round(tr.rot * 100) / 100}" data-det-campo="estRot" aria-label="Rotação própria da estrutura em graus">
              <button type="button" class="ep-btn small" data-est-rot="15" title="Girar 15° no sentido anti-horário">+15°</button>
            </div>
          </div>
          <label class="ep-field"><span>Deslocamento local X (m)</span><input type="number" step="0.1" value="${Math.round(tr.dx * 1000) / 1000}" data-det-campo="estDx"></label>
          <label class="ep-field"><span>Deslocamento local Y (m)</span><input type="number" step="0.1" value="${Math.round(tr.dy * 1000) / 1000}" data-det-campo="estDy"></label>
        </div>
        <div class="ep-det-actions-inline">
          <button type="button" class="ep-btn small" data-est-acao="reset" ${temCustom ? "" : "disabled"} title="Voltar a estrutura à posição e rotação padrão do poste">Restaurar padrão</button>
          <button type="button" class="ep-btn small" data-est-acao="selecionarPoste" title="Selecionar o poste para girar tudo junto">Selecionar poste</button>
        </div>
        <div class="ep-info-box">Clique na estrutura no desenho para selecioná-la: <b>arraste</b> para mover, <b>Ctrl+E</b> para girar no mouse/roda e <b>botão direito</b> para ±15°. Girar o poste gira todas as estruturas juntas.</div>
      </section>`;
  }
  if (S.projeto && (sel.tipo === "poste" || sel.tipo === "trecho")) {
    const cfgCard = cardPerfilCfg(sel.tipo === "poste" ? "poste" : "cabo");
    aplicarOcultarCamposCard(box, sel.tipo === "poste" ? "poste" : "cabo", cfgCard);
    if (cfgCard.minimalista !== false) enxugarCardMinimalista(box, sel.tipo === "poste" ? "poste" : "cabo");
  }
  box.dataset.selKey = chaveSel;
  if (mesmaSelecao) box.scrollTop = scrollAnterior;
  ligarEventosDetalhes(box, sel);
  if (focoId) {
    const el = box.querySelector("#" + focoId);
    if (el) setTimeout(() => { try { el.focus(); if (el.select && el.tagName === "INPUT") el.select(); } catch (e) { /* */ } }, 0);
  }
}
const CABOS_MT_LISTA = ["1xS1/0-7,9kV", "1xS04-7,9kV", "1xC16-7,9kV", "1xC95-13,8kV", "(S04)", "3xS04-13,8kV", "3xS1/0-13,8kV", "3xS2/0-13,8kV", "3xA4/0-13,8kV", "3xS4/0-13,8kV", "3xS336,4-13,8kV", "3xC16-13,8kV", "3xC25-13,8kV", "3xC35-13,8kV", "3xC70-13,8kV", "3xC120-13,8kV", "3xW2,25", "3xA35P(7,94)-13,8kV", "3xA70P(7,94)-13,8kV", "3xA185P(7,94)-13,8kV", "3xA35P-13,8kV", "3xA70P-13,8kV", "3xA185P-13,8kV", "C 3x1x50(50)-20kV", "C 3x1x70(70)-20kV", "C 3x1x120(120)-20kV", "C 3x1x300(300)-20kV"];
const CABOS_BT_LISTA = ["RAMA25", "PB35", "PB70", "PB120", "1xA04(04)", "2xA04(04)", "3xA04(04)", "1xA02(02)", "2xA02(02)", "3xA02(02)", "3xA1/0(1/0)", "3xA2/0(2/0)", "3xA4/0(4/0)", "1xC16(16)", "1xC25(25)", "1xC35(35)", "1xC70(70)", "1xC120(120)", "2xC16(16)", "2xC25(25)", "2xC35(35)", "2xC70(70)", "2xC120(120)", "3xC16(16)", "3xC25(25)", "3xC35(35)", "3xC70(70)", "3xC120(120)", "1xS25P(25)", "3xS25P(25)", "3xS50P(35)", "3xS95P(50)", "16", "(C16)", "(C25)", "(C35)", "(C70)", "(C120)", "C 3x1x95(95)"];

function ligarRamaisPoste(box, sel) {
  if (!sel || sel.tipo !== "poste" || !S.projeto) return;
  const root = box.querySelector("[data-ramais-sec]");
  if (!root) return;
  const alterarRamais = (desc, fn) => {
    const p = acharPoste(sel.numero);
    if (!p) return;
    editor.executar(desc + " " + p.id, () => {
      fn(p);
      p.semDados = false;
      p.anotacaoOriginal = false;
    }, editorCtx);
  };
  ligarControlesRamais(root, "epDetPostRamal", {
    aoAlterarQtd: (qtd) => { box.dataset.ramalQtd = String(qtd); },
    aoAdicionar: (tipo, qtd, fase) => {
      const p = acharPoste(sel.numero);
      if (!p) return;
      box.dataset.ramalQtd = String(qtd);
      const atual = String(p.ramais || "").replace(/\r/g, "").trim();
      const novo = adicionarRamalPoste(atual, tipo, qtd, fase);
      if (novo === atual) return;
      alterarRamais("Adicionar ramal", (poste) => { poste.ramais = novo; });
    },
    aoRemover: (indice) => {
      const p = acharPoste(sel.numero);
      if (!p) return;
      const atual = String(p.ramais || "").replace(/\r/g, "").trim();
      const novo = removerRamalPoste(atual, indice);
      if (novo === atual) return;
      alterarRamais("Remover ramal", (poste) => { poste.ramais = novo; });
    },
  });
}

function ligarEventosDetalhes(box, sel) {
  box.querySelectorAll("[data-det-campo]").forEach((el) => {
    el.addEventListener("change", () => {
      if (!el.isConnected) return;
      const campo = el.dataset.detCampo;
      aplicarCampoDetalhe(campo, el);
      if ((campo === "operacao" || campo === "quantidadePostes") && S.tab === "detalhes" && S.selecionado) renderDetalhes();
    });
  });
  box.querySelectorAll("[data-extra-rot]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!btn.isConnected || !sel || sel.tipo !== "poste") return;
      const idx = Number(btn.dataset.idx);
      const inp = box.querySelector(`[data-det-campo="posteExtraRot"][data-idx="${idx}"]`);
      if (!inp) return;
      const atual = parseFloat(String(inp.value || "0").replace(",", ".")) || 0;
      const delta = Number(btn.dataset.extraRot) || 0;
      inp.value = String(Math.round(((((atual + delta) % 360) + 360) % 360) * 100) / 100);
      aplicarCampoDetalhe("posteExtraRot", inp);
    });
  });
  box.querySelectorAll("[data-postes-alinhar]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!btn.isConnected || !sel || sel.tipo !== "poste") return;
      const p = acharPoste(sel.numero);
      if (!p) return;
      const eixo = btn.dataset.postesAlinhar === "horizontal" ? "horizontal" : "vertical";
      editor.executar(`Centralizar postes (${eixo}) ${p.id}`, () => {
        centralizarPostesNoPonto(p, eixo);
      }, editorCtx);
      if (S.tab === "detalhes" && S.selecionado && S.selecionado.tipo === "poste") renderDetalhes();
      renderSelectionBar();
    });
  });
  box.querySelectorAll("[data-post-op]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!btn.isConnected) return;
      aplicarCampoDetalhe("operacao", null, btn.dataset.postOp);
      if (S.tab === "detalhes") renderDetalhes();
    });
  });
  box.querySelectorAll("[data-post-tipo]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!btn.isConnected) return;
      aplicarCampoDetalhe("tipo", null, btn.dataset.postTipo);
      if (S.tab === "detalhes") renderDetalhes();
    });
  });
  box.querySelectorAll("[data-cabo-op]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!btn.isConnected) return;
      aplicarCampoDetalhe("operacao", null, btn.dataset.caboOp);
      if (S.tab === "detalhes") renderDetalhes();
    });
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
  box.querySelectorAll("[data-est-rot]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!btn.isConnected || !sel || sel.tipo !== "estrutura") return;
      const p = acharPoste(sel.numero);
      if (!p) return;
      const delta = Number(btn.dataset.estRot) || 0;
      editor.executar(`Girar estrutura ${sel.chave} ${p.id}`, () => {
        const tr = transformEstruturaPoste(p, sel.chave);
        definirTransformEstruturaPoste(p, sel.chave, { rot: tr.rot + delta });
      }, editorCtx);
      if (S.tab === "detalhes") renderDetalhes();
      renderSelectionBar(); draw();
    });
  });
  box.querySelectorAll("[data-est-acao]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!btn.isConnected || !sel || sel.tipo !== "estrutura") return;
      const p = acharPoste(sel.numero);
      if (!p) return;
      const acao = btn.dataset.estAcao;
      if (acao === "reset") {
        editor.executar("Restaurar estrutura " + sel.chave + " " + p.id, () => {
          definirTransformEstruturaPoste(p, sel.chave, { rot: 0, dx: 0, dy: 0 });
        }, editorCtx);
        if (S.tab === "detalhes") renderDetalhes();
        toast.info("Estrutura restaurada", `${sel.chave} · ${p.id}`);
      } else if (acao === "selecionarPoste") {
        selecionarPoste(p.numero, false);
      }
    });
  });
  box.querySelectorAll("[data-perfil-acao]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!btn.isConnected || !S.selecionado) return;
      const s = S.selecionado;
      const tipoAlvo = s.tipo === "poste" ? "poste" : "trecho";
      const refAlvo = s.tipo === "poste" ? s.numero : s.idx;
      executarAcaoCardPerfil(btn.dataset.perfilAcao, tipoAlvo, refAlvo);
    });
  });
  box.querySelectorAll("[data-det-acao]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const acao = btn.dataset.detAcao;
      if (acao === "aplicarSugestao") {
        if (sel.tipo === "poste") { const p = acharPoste(sel.numero); if (p && p.estruturaSugerida) { aplicarEstruturas([p.numero]); if (S.selecionado) renderDetalhes(); } }
      } else if (acao === "vincular") {
        if (sel.tipo === "poste") modaisApi?.abrirModalVincularBarramento(sel.numero);
      } else if (acao === "resetAnot") {
        if (sel.tipo === "poste") { const p = acharPoste(sel.numero); if (p) editor.executar("Anotação automática " + p.id, () => { p.anotacaoPos = null; p.anotacaoOriginal = false; }, editorCtx); }
      } else if (acao === "centrar") {
        if (sel.tipo === "poste") { const p = acharPoste(sel.numero); if (p) { S.view.ox = S.canvas.w / 2 - p.x * S.view.scale; S.view.oy = S.canvas.h / 2 + p.y * S.view.scale; agendarDraw(); } }
      } else if (acao === "catUsar") {
        const sv = box.querySelector("#epDetCaboCat")?.value;
        const inp = box.querySelector("#epDetCaboDesc");
        if (sv && inp) { inp.value = sv; aplicarCampoDetalhe("descricao", inp); if (S.selecionado) renderDetalhes(); }
      } else if (acao === "restaurarOriginal") {
        const inpCond = box.querySelector("#epDetCaboCond");
        const inp = box.querySelector("#epDetCaboDesc");
        if (inpCond && inp) { inp.value = String(inpCond.value || "").trim(); aplicarCampoDetalhe("descricao", inp); if (S.selecionado) renderDetalhes(); }
      } else if (acao === "metDist") {
        if (sel.tipo === "trecho") {
          const t = acharTrecho(sel.idx); const pts = t ? pontosTrecho(t) : null;
          if (t && pts) {
            const d = Math.max(1, Math.round(Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1])));
            editor.executar("Metragem pela distância " + t.id, () => { t.metragem = d; }, editorCtx);
            if (S.selecionado) renderDetalhes();
          }
        }
      } else if (acao === "renumerar") {
        if (sel.tipo === "poste") modaisApi?.abrirModalRenumerarPoste(sel.numero);
      } else if (acao === "calcAuto") {
        if (sel.tipo === "poste") autoCalcularPoste(sel.numero);
        else autoCalcularPoste();
      } else if (acao === "calcRodar") {
        rodarCalculo();
      } else if (acao === "calcPorPoste") {
        if (sel.tipo === "poste") {
          if (S.calculo.porPoste && S.calculo.porPoste.alvo === sel.numero) cancelarCalculoPorPoste();
          else iniciarCalculoPorPoste(sel.numero);
        }
      } else if (acao === "calcConcluir") {
        finalizarCalculoPorPoste();
      } else if (acao === "calcExportar") {
        exportarCalculoJson();
      } else if (acao === "calcLimpar") {
        limparCalculo();
      } else if (acao === "centrarCabo") {
        if (sel.tipo === "trecho") {
          const t = acharTrecho(sel.idx); const pts = t ? pontosTrecho(t) : null;
          if (pts) { const cx = (pts[0][0] + pts[1][0]) / 2, cy = (pts[0][1] + pts[1][1]) / 2; S.view.ox = S.canvas.w / 2 - cx * S.view.scale; S.view.oy = S.canvas.h / 2 + cy * S.view.scale; agendarDraw(); }
        }
      }
    });
  });
  if (sel.tipo === "poste") {
    box.querySelector("[data-calc-area]")?.addEventListener("change", (ev) => {
      S.calculo.area = ev.target.value === "rural" ? "rural" : "urbana";
      salvarPreferenciasCalculo();
      if (S.calculo.resultado) { S.calculo.desatualizado = true; renderCalculo(); renderDetalhes(); draw(); toast.info("Cálculo", "Área alterada — recalcule para atualizar."); }
    });
    box.querySelector("[data-calc-visual]")?.addEventListener("change", (ev) => {
      S.calculo.mostrarVisual = !!ev.target.checked; salvarPreferenciasCalculo(); draw();
    });
    box.querySelector("[data-calc-angulos]")?.addEventListener("change", (ev) => {
      S.calculo.mostrarAngulos = !!ev.target.checked; salvarPreferenciasCalculo(); draw();
    });
    box.querySelector("[data-calc-vetor]")?.addEventListener("change", (ev) => {
      S.calculo.mostrarVetor = !!ev.target.checked; salvarPreferenciasCalculo(); draw();
    });
    ligarEstruturasPoste(box);
    ligarRamaisPoste(box, sel);
  }
}

let textoTransacaoAberta = false;
/* Editor inline de MTEXT: {tipo:'livre',idx,original} ou
   {tipo:'dxf',escopo,entIdx,primIdx,ent,originalPrim}. */
let textoInlineEditando = null;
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
      if (!textoInlineEditando) S.editor.dxfSel = null;
      sincronizarPainelTexto(true);
      renderSelectionBar(); draw();
    });
    $("#epTxtPropCorSel")?.addEventListener("click", () => {
      const sel = $("#epTxtPropCorParcial");
      const v = sel ? parseInt(sel.value, 10) : 256;
      aplicarCorParcialInline(Number.isFinite(v) && v !== 256 ? v : null);
    });
    try {
      const wSalva = Number(localStorage.getItem("neogrid_eproject_textprops_width"));
      if (Number.isFinite(wSalva) && wSalva >= 280 && wSalva <= 760) box.style.width = wSalva + "px";
    } catch (e) { /* */ }
    const alcaResize = $("#epTextoPropsResize");
    if (alcaResize) {
      alcaResize.addEventListener("mousedown", (ev) => {
        ev.preventDefault(); ev.stopPropagation();
        const r = box.getBoundingClientRect();
        const wrap = box.parentElement.getBoundingClientRect();
        box.style.left = (r.left - wrap.left) + "px";
        box.style.right = "auto";
        const mover = (e2) => {
          const maxW = Math.min(760, wrap.width - 24);
          const w = Math.max(280, Math.min(Math.max(280, maxW), e2.clientX - r.left));
          box.style.width = w + "px";
          try { localStorage.setItem("neogrid_eproject_textprops_width", String(Math.round(w))); } catch (e) { /* */ }
        };
        const soltar = () => { window.removeEventListener("mousemove", mover); window.removeEventListener("mouseup", soltar); };
        window.addEventListener("mousemove", mover); window.addEventListener("mouseup", soltar);
      });
    }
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
function primTextoDeEnt(ent) {
  const prims = (ent && ent.prims) || [];
  for (let i = 0; i < prims.length; i++) if (prims[i] && prims[i].t === "text") return { pr: prims[i], primIdx: i };
  return null;
}
/* Alvo do painel de propriedades: texto livre selecionado ou, na ausencia,
   o primeiro prim de texto da entidade DXF selecionada/editando. */
function alvoTextoProps() {
  const idx = S.editor.textoSelecionado;
  if (idx != null && S.projeto && Array.isArray(S.projeto.textos) && S.projeto.textos[idx]) {
    return { tipo: "livre", idx, obj: S.projeto.textos[idx] };
  }
  if (textoInlineEditando && textoInlineEditando.tipo === "dxf") {
    return { tipo: "dxf", escopo: textoInlineEditando.escopo || "desenho", entIdx: textoInlineEditando.entIdx, primIdx: textoInlineEditando.primIdx };
  }
  if (S.editor.dxfSel && S.projeto) {
    const ent = (listaDesenhoAtiva() || [])[S.editor.dxfSel.entIdx];
    // Blocos editam textos/atributos no card de propriedades, nao no painel flutuante.
    if (ent && ent.tipo === "INSERT") return null;
    const hit = ent ? primTextoDeEnt(ent) : null;
    if (hit) return { tipo: "dxf", escopo: S.editor.dxfSel.escopo || "desenho", entIdx: S.editor.dxfSel.entIdx, primIdx: hit.primIdx, ent };
  }
  return null;
}
/* Objeto unico para o painel: o proprio texto livre ou um adaptador sobre
   o prim de texto do desenho (pr.aci/style/boxW/txt <-> cor/estilo/largura/texto). */
function objetoPropsTexto(alvo) {
  const a = alvo || alvoTextoProps();
  if (!a) return null;
  if (a.tipo === "livre") return a.obj;
  const resolverPr = () => {
    const ent = (listaDesenhoAtiva() || [])[a.entIdx];
    return ent && ent.prims ? ent.prims[a.primIdx] || null : null;
  };
  if (!resolverPr()) return null;
  // Setters clonam a entidade e substituem (padrao dos grips/undo do editor):
  // nunca mutam o prim no lugar, senao o historico (slice raso) nao desfaz.
  const definir = (campo, v) => {
    const arr = listaDesenhoAtiva() || [];
    const ent = arr[a.entIdx];
    if (!ent || !ent.prims || !ent.prims[a.primIdx]) return;
    const novo = clonarEntidade(ent);
    novo.prims[a.primIdx][campo] = v;
    substituirEntidadeDxf(a.escopo || "desenho", a.entIdx, novo);
  };
  const o = {};
  Object.defineProperties(o, {
    h: { get: () => { const p = resolverPr(); return p && p.h; }, set: (v) => definir("h", v), enumerable: true },
    rot: { get: () => { const p = resolverPr(); return p && p.rot; }, set: (v) => definir("rot", v), enumerable: true },
    estilo: { get: () => { const p = resolverPr(); return p && p.style; }, set: (v) => definir("style", v), enumerable: true },
    style: { get: () => { const p = resolverPr(); return p && p.style; }, set: (v) => definir("style", v), enumerable: true },
    largura: { get: () => { const p = resolverPr(); return (p && p.boxW) || 0; }, set: (v) => definir("boxW", v), enumerable: true },
    boxW: { get: () => { const p = resolverPr(); return (p && p.boxW) || 0; }, set: (v) => definir("boxW", v), enumerable: true },
    cor: { get: () => { const p = resolverPr(); return p && p.aci != null ? p.aci : 7; }, set: (v) => definir("aci", v), enumerable: true },
    rgb: { get: () => { const p = resolverPr(); return (p && p.rgb) || null; }, set: (v) => definir("rgb", v), enumerable: true },
    trueColor: { get: () => { const p = resolverPr(); return p && p.trueColor != null ? p.trueColor : null; }, set: (v) => definir("trueColor", v), enumerable: true },
    halign: { get: () => { const p = resolverPr(); return p && p.halign; }, set: (v) => definir("halign", v), enumerable: true },
    valign: { get: () => { const p = resolverPr(); return p && p.valign; }, set: (v) => definir("valign", v), enumerable: true },
    texto: { get: () => { const p = resolverPr(); return p && p.txt; }, set: (v) => definir("txt", v), enumerable: true },
    txt: { get: () => { const p = resolverPr(); return p && p.txt; }, set: (v) => definir("txt", v), enumerable: true },
    runs: { get: () => { const p = resolverPr(); return p && p.runs; }, set: (v) => definir("runs", v), enumerable: true },
  });
  return o;
}
function textoSelAtual() {
  return objetoPropsTexto();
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
  if (!tx || !bar || !alvoTextoProps() || alvoTextoProps().tipo !== "livre") return;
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
  const btnParcial = $("#epTxtPropCorSel");
  const selParcial = $("#epTxtPropCorParcial");
  const editando = !!textoInlineEditando;
  if (btnParcial) btnParcial.disabled = !editando;
  if (selParcial) selParcial.disabled = !editando;
}
function fechaTextoSemSelecao() {
  if (textoTransacaoAberta) fecharTransacaoTexto("Editar texto MTEXT");
}

/* ------------------------------------------------ editor inline MTEXT --- */
/* Overlay contenteditable sobre o canvas: posicao/rotacao sincronizadas com
   a caixa do texto, runs ACI como spans coloridos. Ctrl+Enter ou clique fora
   confirma; Esc cancela (restaura o original). */
function clonarValor(v) {
  return typeof structuredClone === "function" ? structuredClone(v) : JSON.parse(JSON.stringify(v));
}
function estadoAlvoTexto(alvo) {
  if (!alvo) return null;
  if (alvo.tipo === "livre") return clonarValor((S.projeto.textos || [])[alvo.idx] || null);
  const ent = (listaDesenhoAtiva() || [])[alvo.entIdx];
  return ent ? clonarValor(ent) : null;
}
function restaurarEstadoTexto(alvo, estado) {
  if (!alvo || !estado || !S.projeto) return;
  if (alvo.tipo === "livre") {
    if (Array.isArray(S.projeto.textos) && S.projeto.textos[alvo.idx]) S.projeto.textos[alvo.idx] = clonarValor(estado);
  } else {
    substituirEntidadeDxf(alvo.escopo || "desenho", alvo.entIdx, clonarValor(estado));
  }
}
function alvoAtualInline() {
  if (!textoInlineEditando) return null;
  const t = textoInlineEditando;
  return t.tipo === "livre" ? { tipo: "livre", idx: t.idx } : { tipo: "dxf", escopo: t.escopo || "desenho", entIdx: t.entIdx, primIdx: t.primIdx };
}
function primDoAlvoInline(alvo) {
  const ent = (listaDesenhoAtiva() || [])[alvo.entIdx];
  return ent && ent.prims ? ent.prims[alvo.primIdx] || null : null;
}
function runsDoAlvoTexto(alvo) {
  if (alvo.tipo === "livre") {
    const tx = (S.projeto.textos || [])[alvo.idx];
    if (!tx) return [];
    return Array.isArray(tx.runs) && tx.runs.length ? tx.runs.map((r) => ({ t: String(r.t || ""), aci: r.aci != null ? r.aci : null })) : [{ t: String(tx.texto || ""), aci: null }];
  }
  const pr = primDoAlvoInline(alvo);
  if (!pr) return [];
  return Array.isArray(pr.runs) && pr.runs.length ? pr.runs.map((r) => ({ t: String(r.t || ""), aci: r.aci != null ? r.aci : null })) : [{ t: String(pr.txt || ""), aci: null }];
}
function aplicarRunsDireto(alvo, runs, texto) {
  const txt = texto != null ? String(texto) : runs.map((r) => r.t).join("");
  const norm = editor.normalizarRunsTexto(runs);
  if (alvo.tipo === "livre") {
    const tx = (S.projeto.textos || [])[alvo.idx];
    if (!tx) return;
    tx.texto = txt;
    if (norm) tx.runs = norm;
    else delete tx.runs;
    return;
  }
  // Troca a entidade por uma copia: o historico guarda referencias aos objetos
  // do desenho, entao mutar no lugar faria o desfazer restaurar texto editado.
  const ent = (listaDesenhoAtiva() || [])[alvo.entIdx];
  if (!ent || !ent.prims || !ent.prims[alvo.primIdx]) return;
  const novo = clonarEntidade(ent);
  novo.prims[alvo.primIdx].txt = txt;
  if (norm) novo.prims[alvo.primIdx].runs = norm;
  else delete novo.prims[alvo.primIdx].runs;
  substituirEntidadeDxf(alvo.escopo || "desenho", alvo.entIdx, novo);
}
function lerRunsDoEditorInline(el) {
  const runs = [];
  const push = (t, aci) => {
    if (!t) return;
    const last = runs[runs.length - 1];
    if (last && last.aci === aci) last.t += t;
    else runs.push({ t, aci });
  };
  const walk = (node, aci) => {
    if (node.nodeType === 3) { push(node.nodeValue || "", aci); return; }
    if (node.nodeType !== 1) return;
    if (node.tagName === "BR") { push("\n", null); return; }
    let atual = aci;
    const dai = node.getAttribute("data-aci");
    if (dai != null) { const n = parseInt(dai, 10); atual = Number.isFinite(n) ? n : null; }
    if (node.tagName === "DIV" || node.tagName === "P") {
      const textoAntes = runs.map((r) => r.t).join("");
      if (textoAntes && !textoAntes.endsWith("\n")) push("\n", null);
    }
    for (const filho of node.childNodes) walk(filho, atual);
  };
  for (const filho of el.childNodes) walk(filho, null);
  // O contenteditable usa uma <br> de placeholder no fim: uma quebra final so
  // vale quando ha linha vazia visivel, por isso remove apenas uma.
  const ult = runs[runs.length - 1];
  if (ult && ult.t.endsWith("\n")) {
    ult.t = ult.t.slice(0, -1);
    if (!ult.t) runs.pop();
  }
  return runs.filter((r) => r.t);
}
function montarHtmlRunsInline(el, runs) {
  el.innerHTML = "";
  const cl = fundoClaro();
  const adicionar = (texto, aci) => {
    if (!texto) return;
    if (aci == null) { el.appendChild(document.createTextNode(texto)); return; }
    const span = document.createElement("span");
    span.setAttribute("data-aci", String(aci));
    span.style.color = corAciAdaptativa(aci, cl);
    span.textContent = texto;
    el.appendChild(span);
  };
  for (const r of runs) {
    String(r.t || "").split("\n").forEach((parte, i) => {
      if (i > 0) el.appendChild(document.createElement("br"));
      adicionar(parte, r.aci);
    });
  }
  const texto = runs.map((r) => r.t).join("");
  if (!texto || texto.endsWith("\n")) el.appendChild(document.createElement("br"));
}
function geomInline(alvo) {
  if (alvo.tipo === "livre") {
    const tx = (S.projeto.textos || [])[alvo.idx];
    if (!tx) return null;
    const box = caixaTexto(tx);
    const cantos = [[box.x0, box.y0], [box.x1, box.y0], [box.x1, box.y1], [box.x0, box.y1]]
      .map(([lx, ly]) => { const w = localParaMundo(tx, lx, ly); return w2s(w[0], w[1]); });
    const anc = w2s(tx.x, tx.y);
    return { cantos, anc, rot: Number(tx.rot) || 0, h: box.h, lh: box.lh, ha: box.ha };
  }
  const pr = primDoAlvoInline(alvo);
  if (!pr) return null;
  const bb = bboxTextoPrim(pr);
  const cantos = [[bb.x1, bb.y1], [bb.x2, bb.y1], [bb.x2, bb.y2], [bb.x1, bb.y2]].map(([x, y]) => w2s(x, y));
  const anc = w2s(pr.p[0], pr.p[1]);
  const lay = layoutTextoMundo(pr);
  return { cantos, anc, rot: Number(pr.rot) || 0, h: lay.capH, lh: lay.lh, ha: lay.halign };
}
function posicionarEditorInline() {
  const el = $("#epTextoInline");
  if (!el || !textoInlineEditando) return;
  const alvo = alvoAtualInline();
  const g = alvo ? geomInline(alvo) : null;
  if (!g) { el.style.display = "none"; return; }
  el.style.display = "block";
  const minx = Math.min(...g.cantos.map((p) => p[0])), maxx = Math.max(...g.cantos.map((p) => p[0]));
  const miny = Math.min(...g.cantos.map((p) => p[1])), maxy = Math.max(...g.cantos.map((p) => p[1]));
  const wrap = $("#epCanvasWrap");
  const wr = wrap ? wrap.getBoundingClientRect() : null;
  const cr = $("#epCanvas") ? $("#epCanvas").getBoundingClientRect() : null;
  const offX = wr && cr ? cr.left - wr.left : 0, offY = wr && cr ? cr.top - wr.top : 0;
  const left = Math.max(0, minx + offX), top = Math.max(0, miny + offY);
  const larg = Math.max(90, (maxx - minx) + 8);
  const alt = Math.max(28, (maxy - miny) + 8);
  const fontPx = Math.max(10, (g.h * S.view.scale) / FATOR_CAP_ARIAL);
  el.style.left = left + "px";
  el.style.top = top + "px";
  el.style.width = larg + "px";
  el.style.minHeight = alt + "px";
  el.style.fontSize = fontPx.toFixed(1) + "px";
  el.style.lineHeight = Math.max(1, (g.lh * S.view.scale) / fontPx || 1.35).toFixed(2);
  const txLivre = alvo.tipo === "livre" ? ((S.projeto.textos || [])[alvo.idx] || null) : null;
  const prTxt = alvo.tipo === "livre" ? null : primDoAlvoInline(alvo);
  const familia = txLivre ? estiloTexto(txLivre.estilo || "CADSUITE").css
    : (prTxt ? estiloTexto(prTxt.style || "STANDARD").css : FONT_ANOT);
  el.style.fontFamily = familia;
  el.style.fontWeight = "600";
  el.style.transformOrigin = (g.anc[0] + offX - left) + "px " + (g.anc[1] + offY - top) + "px";
  el.style.transform = g.rot ? `rotate(${-g.rot}deg)` : "";
  el.style.textAlign = g.ha === "center" || g.ha === "middle" ? "center" : g.ha === "right" ? "right" : "left";
}
function elementoEditorInline() {
  let el = $("#epTextoInline");
  if (el) return el;
  const wrap = $("#epCanvasWrap");
  if (!wrap) return null;
  el = document.createElement("div");
  el.id = "epTextoInline";
  el.className = "ep-texto-inline";
  el.contentEditable = "true";
  el.spellcheck = false;
  el.setAttribute("role", "textbox");
  el.setAttribute("aria-label", "Editar texto MTEXT inline");
  wrap.appendChild(el);
  const hint = document.createElement("div");
  hint.className = "ep-texto-inline-hint";
  hint.id = "epTextoInlineHint";
  hint.textContent = "Ctrl+Enter confirma · Esc cancela · selecione um trecho e use “Aplicar à seleção” p/ cor parcial";
  wrap.appendChild(hint);
  el.addEventListener("input", () => {
    const alvo = alvoAtualInline();
    if (!alvo) return;
    const runs = lerRunsDoEditorInline(el);
    aplicarRunsDireto(alvo, runs);
    agendarDraw();
  });
  el.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); fecharEditorInline(false); }
    else if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); fecharEditorInline(true); }
    ev.stopPropagation();
  });
  document.addEventListener("pointerdown", (ev) => {
    if (!textoInlineEditando) return;
    const alvoEl = ev.target;
    if (alvoEl === el || el.contains(alvoEl)) return;
    if (alvoEl.closest && alvoEl.closest("#epTextoProps")) return;
    fecharEditorInline(true);
  }, true);
  el.addEventListener("paste", (ev) => {
    ev.preventDefault();
    const txt = (ev.clipboardData || window.clipboardData).getData("text/plain").replace(/\r/g, "");
    document.execCommand("insertText", false, txt);
  });
  return el;
}
function fecharEditorInline(confirmar) {
  const t = textoInlineEditando;
  if (!t) return;
  const el = $("#epTextoInline");
  const hint = $("#epTextoInlineHint");
  const alvo = alvoAtualInline();
  textoInlineEditando = null;
  if (el) el.style.display = "none";
  if (hint) hint.style.display = "none";
  if (confirmar && alvo) {
    const runs = el ? lerRunsDoEditorInline(el) : runsDoAlvoTexto(alvo);
    const textoFinal = runs.map((r) => r.t).join("");
    if (!textoFinal.trim()) {
      restaurarEstadoTexto(alvo, t.original);
      toast.warning("Texto", "Texto vazio descartado.");
    } else {
      aplicarRunsDireto(alvo, runs, textoFinal);
      const depois = estadoAlvoTexto(alvo);
      restaurarEstadoTexto(alvo, t.original);
      if (depois && JSON.stringify(depois) !== JSON.stringify(t.original)) {
        // O historico parte do original restaurado: desfazer volta ao texto anterior.
        editor.executar(t.tipo === "dxf" ? "Editar texto do desenho" : "Editar texto MTEXT", () => {
          restaurarEstadoTexto(alvo, depois);
        }, editorCtx);
      }
    }
  } else if (alvo) {
    restaurarEstadoTexto(alvo, t.original);
  }
  sincronizarPainelTexto(true);
  renderSelectionBar();
  draw();
}
function abrirEditorInlineTexto(alvo) {
  if (!S.projeto || !alvo) return false;
  if (textoInlineEditando) fecharEditorInline(true);
  const el = elementoEditorInline();
  if (!el) return false;
  const hint = $("#epTextoInlineHint");
  const original = estadoAlvoTexto(alvo);
  if (!original) return false;
  textoInlineEditando = alvo.tipo === "livre"
    ? { tipo: "livre", idx: alvo.idx, original }
    : { tipo: "dxf", escopo: alvo.escopo || "desenho", entIdx: alvo.entIdx, primIdx: alvo.primIdx, original };
  if (alvo.tipo === "livre") S.editor.textoSelecionado = alvo.idx;
  else S.editor.dxfSel = { escopo: alvo.escopo || "desenho", entIdx: alvo.entIdx };
  montarHtmlRunsInline(el, runsDoAlvoTexto(alvo));
  el.style.display = "block";
  if (hint) hint.style.display = "block";
  posicionarEditorInline();
  if (hint) {
    const r = el.getBoundingClientRect();
    const wr = $("#epCanvasWrap") ? $("#epCanvasWrap").getBoundingClientRect() : r;
    hint.style.left = Math.max(4, r.left - wr.left) + "px";
    hint.style.top = (r.bottom - wr.top + 3) + "px";
  }
  sincronizarPainelTexto(true);
  draw();
  posicionarEditorInline();
  el.focus();
  const sel = window.getSelection();
  if (sel) {
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    sel.removeAllRanges();
    sel.addRange(range);
  }
  return true;
}
function aplicarCorParcialInline(aci) {
  const el = $("#epTextoInline");
  if (!el || !textoInlineEditando) { toast.info("Cor parcial", "Abra o editor inline (duplo clique no texto) e selecione um trecho."); return; }
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount) { toast.info("Cor parcial", "Selecione um trecho do texto no editor inline."); return; }
  const range = sel.getRangeAt(0);
  if (!el.contains(range.startContainer) || !el.contains(range.endContainer)) { toast.info("Cor parcial", "A seleção está fora do editor de texto."); return; }
  try {
    const frag = range.extractContents();
    const span = document.createElement("span");
    if (aci != null) { span.setAttribute("data-aci", String(aci)); span.style.color = corAciAdaptativa(aci, fundoClaro()); }
    span.appendChild(frag);
    range.insertNode(span);
    sel.removeAllRanges();
    const r2 = document.createRange();
    r2.selectNodeContents(span);
    sel.addRange(r2);
  } catch (e) {
    toast.warning("Cor parcial", "Não foi possível aplicar a cor a esse trecho.");
    return;
  }
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.focus();
}

function atualizarBadgeEditando() {
  const el = $("#epEditandoBadge");
  if (!el) return;
  let num = null;
  if (!layoutAtivo()) {
    if (S.selecionado && S.selecionado.tipo === "poste" && acharPoste(S.selecionado.numero)) {
      num = S.selecionado.numero;
    } else if (S.calculo && S.calculo.selecionado) {
      const m = /^P(\d+)$/i.exec(String(S.calculo.selecionado));
      const n = m ? Number(m[1]) : 0;
      if (n && acharPoste(n)) num = n;
    }
  }
  if (!num) { el.classList.add("hidden"); return; }
  const txt = $("#epEditandoTexto");
  if (txt) txt.textContent = "Editando P" + num;
  el.classList.remove("hidden");
}

function renderSelectionBar() {
  atualizarBadgeEditando();
  const bar = $("#epSelectionBar");
  if (!bar) return;
  const sel = S.selecionado;
  const f = S.editor.ferramenta;
  sincronizarPainelTexto();
  const laySel = layoutAtivo();
  const ppCalc = S.calculo && S.calculo.porPoste;
  if (ppCalc) {
    const alvo = ppCalc.alvo ? `P${ppCalc.alvo}` : null;
    const mt = (ppCalc.amarracoesMT || []).map((n) => "P" + n);
    const bt = (ppCalc.amarracoesBT || []).map((n) => "P" + n);
    const partes = [];
    if (mt.length) partes.push("MT: " + mt.join(", "));
    if (bt.length) partes.push("BT: " + bt.join(", "));
    const txt = !alvo
      ? "Cálculo por poste (vão regulador): clique no poste que deseja calcular · Esc cancela"
      : `Vão regulador ${alvo}: clique nos postes onde acaba o vão (amarrações)` +
        (partes.length ? ` — ${partes.join(" · ")}` : "") +
        " · postes com MT e BT perguntam a rede · Enter calcula · Esc cancela";
    bar.textContent = txt;
    if ($("#epHud")) $("#epHud").textContent = txt;
    return;
  }
  const deslocP = S.editor.deslocandoPoste;
  if (deslocP) {
    const p = acharPoste(deslocP.numero);
    const bloco = deslocP.papel === "instalado" ? "instalando" : "removendo";
    const txt = `Deslocar poste ${p ? p.id : "P" + deslocP.numero} (${bloco}): clique no desenho o ponto/direção de destino — cada clique move o bloco e cria seta + MTEXT vermelho — ${deslocP.passos} direção(ões) aplicada(s) — Enter/duplo clique/botão direito conclui — Esc sai`;
    bar.textContent = txt;
    if ($("#epHud")) $("#epHud").textContent = txt;
    return;
  }
  if (S.editor.movendoBase) {
    const txt = S.editor.movendoBase.arrastando
      ? "Mover base: arraste para deslocar a base capturada — solte para aplicar — Enter/Esc encerra"
      : "Mover base: arraste no desenho para deslocar a base capturada — Enter, duplo clique ou botão direito conclui — Esc sai";
    bar.textContent = txt;
    if ($("#epHud")) $("#epHud").textContent = txt;
    return;
  }
  const atribP = S.editor.atribuindoPoste;
  if (atribP) {
    const bcA = baseCapturadaAtual();
    const nPares = bcA && Array.isArray(bcA.pares) ? bcA.pares.length : 0;
    let txt;
    if (atribP.etapa === "base") {
      const hov = atribP.hoverBase ? ` — ${nomePosteBaseCapturada(atribP.hoverBase.item)}` : "";
      txt = `Atribuir poste: clique em um poste da base capturada${hov} e depois no poste do desenho correspondente — ${nPares} par(es) atribuído(s) — 1 par desloca, 2+ giram/escalam a base — Enter/duplo clique/botão direito conclui — Esc sai`;
    } else {
      const de = atribP.basePick ? nomePosteBaseCapturada(atribP.basePick.item) : "poste da base";
      const alvo = atribP.hoverPoste ? ` → P${atribP.hoverPoste}` : "";
      txt = `Atribuir poste: base ${de}${alvo} — clique no poste do desenho correspondente — Esc cancela`;
    }
    bar.textContent = txt;
    if ($("#epHud")) $("#epHud").textContent = txt;
    return;
  }
  const rean = S.editor.reancorarCabo;
  if (rean && S.projeto && S.projeto.trechos[rean.idx]) {
    const tr = S.projeto.trechos[rean.idx];
    const ponta = rean.lado === "inicio" ? "P" + tr.origem : "P" + tr.destino;
    const alvo = tr.rede === "BT" ? "outro poste (o cabo ancora no ponto do meio)" : "outro poste";
    const txt = `Desancorar rede ${tr.id}: clique em ${alvo} para reancorar a ponta ${ponta} · Esc cancela`;
    bar.textContent = txt;
    if ($("#epHud")) $("#epHud").textContent = txt;
    return;
  }
  if (S.editor.viewportAtivo) {
    bar.innerHTML = `<span class="ep-tag">VIEWPORT</span><strong>Viewport ativo: arraste para mover a vista do Model · roda do mouse dá zoom no ponto · duplo clique ou Esc sai (para redimensionar, saia e arraste os grips).</strong>`;
    if ($("#epHud")) $("#epHud").textContent = "Viewport ativo: arraste move a vista · roda = zoom · duplo clique/Esc sai";
    return;
  }
  const cdCerca = S.editor.cercaDesenho;
  if (cdCerca) {
    const comp = comprimentoCaminho(cdCerca.pontos);
    const rot = cdCerca.modo === "padrao" ? `Cerca padrão ${(cdCerca.cfg && cdCerca.cfg.tipo) || ""}` : "Cerca";
    bar.textContent = `${rot}: ${cdCerca.pontos.length} ponto(s), ${comp.toFixed(2)} m — clique no próximo ponto · Enter finaliza aberta · F fecha · U desfaz o último · Esc cancela`;
    if ($("#epHud")) $("#epHud").textContent = `${rot} — ${cdCerca.pontos.length} ponto(s)`;
    return;
  }
  if (S.editor.ferramenta === "cerca-converter" || S.editor.ferramenta === "cerca-converter-padrao") {
    const qtd = (S.editor.cercaSel || []).length;
    const rot = S.editor.ferramenta === "cerca-converter-padrao" ? "Cerca padrão" : "Converter cerca";
    bar.textContent = qtd
      ? `${rot}: ${qtd} linha(s) selecionada(s) — Enter ${S.editor.ferramenta === "cerca-converter-padrao" ? "aplica o padrão" : "converte para " + CERCA.camada + " / " + CERCA.linetype} · clique adiciona/remove · arraste caixa · Esc cancela`
      : `${rot}: clique nas linhas/polilinhas/arcos (Ctrl+clique adiciona; arraste caixa) e pressione Enter · Esc cancela`;
    if ($("#epHud")) $("#epHud").textContent = qtd ? `Cerca: ${qtd} linha(s) selecionada(s)` : rot;
    return;
  }
  if (S.editor.ferramenta === "trim") {
    const qtd = (S.editor.cercaSel || []).length;
    bar.textContent = qtd
      ? `TRIM: ${qtd} contorno(s) selecionado(s) — clique nas linhas que passam por dentro para cortar · clique de novo no contorno remove · Enter/Esc termina`
      : "TRIM: clique em um contorno fechado (retângulo, polilinha fechada ou círculo) e depois nas linhas que cruzam por dentro — só a parte interna é removida · Esc cancela";
    if ($("#epHud")) $("#epHud").textContent = qtd ? `TRIM: ${qtd} contorno(s)` : "TRIM";
    return;
  }
  if (S.editor.ferramenta === "dan") {
    const q = (S.editor.danPick || []).length;
    bar.textContent = q
      ? "DAN: primeira linha selecionada — clique na segunda linha para ver o arco e o ângulo · Esc sai"
      : "DAN: clique em duas linhas ou cabos para ver o arco com o ângulo entre elas · Esc sai";
    if ($("#epHud")) $("#epHud").textContent = q ? "DAN: escolha a segunda linha" : "DAN: escolha duas linhas";
    return;
  }
  if (laySel && !S.editor.dxfSel && S.editor.textoSelecionado == null) {
    bar.textContent = `Layout ${laySel.nome}: clique em um bloco/entidade ou viewport para selecionar · viewport mostra o Model · use a ferramenta Viewport (Visualizar) para criar uma janela · arraste grips para ajustar · Ctrl+C copia e Ctrl+V cola blocos no Model`;
    if ($("#epHud")) $("#epHud").textContent = `Layout ${laySel.nome}`;
    return;
  }
  if (f === "mover" && S.editor.moverCAD && S.editor.moverCAD.ativo) {
    const ed = S.editor;
    if (ed.moverCAD.definindoBase) {
      const txt = "Mover (CAD): clique no ponto base no desenho — Esc cancela";
      bar.textContent = txt;
      if ($("#epHud")) $("#epHud").textContent = txt;
      return;
    }
    const info = infoSelecaoMulti();
    const qtd = info.numeros.length + info.dxf.length + info.textos.length;
    const alvoL = !qtd ? alvoLivreMoverCAD() : null;
    const alvoTxt = qtd ? `${qtd} item(ns)` : (alvoL ? `bloco livre P${alvoL.numero} (${alvoL.papel === "instalado" ? "instalando" : "removendo"})` : "");
    const coordTxt = S.projeto && temGeo(S.projeto) ? "x,y (UTM)" : "x,y no desenho";
    const txt = `Mover (CAD)${alvoTxt ? " · " + alvoTxt : ""}: digite a distância em metros (ex.: 10) para mover na direção do mouse, ou ${coordTxt} para posicionar o ponto base — arraste para mover livremente — BASE define ponto base — Esc sai`;
    bar.textContent = txt;
    if ($("#epHud")) $("#epHud").textContent = txt;
    return;
  }
  const dicas = {
    select: "Selecione: clique ou arraste uma caixa no vazio (Ctrl+clique adiciona) · arraste postes, anotações, textos e elementos para mover · botão do meio/espaço arrasta o mapa · roda do mouse = zoom · duplo clique edita · Ctrl+E gira",
    mover: "Mover (Ctrl+D): arraste postes, anotações, textos e elementos do desenho · Esc cancela",
    poste: "Criar poste: clique no desenho (snap/grade) · Esc volta a selecionar",
    "cabo-mt": `Criar cabo MT (${resumoCaboConfig("MT")}): clique no poste de origem e depois no destino · clique de novo em Cabo MT para trocar · Esc cancela`,
    "cabo-bt": `Criar cabo BT (${resumoCaboConfig("BT")}): clique no poste de origem e depois no destino (ancoragem no ponto do meio do poste) · clique de novo em Cabo BT para trocar · Esc cancela`,
    dividir: "Dividir: clique em um cabo para inserir um poste no ponto",
    aparar: "Aparar: clique perto da ponta do cabo para cortar até a interseção mais próxima",
    estender: "Estender: clique perto da ponta do cabo para estender até o próximo poste/cabo",
    texto: "Texto (MTEXT): clique no desenho para criar · duplo clique em um texto existente edita (texto, altura, cor e rotação)",
    linha: "Linha: clique no ponto inicial e no final (continua encadeando) · Esc encerra · snap/orto ativos",
    polilinha: "Polilinha: clique nos vértices · Enter ou duplo clique conclui · Esc cancela",
    retangulo: "Retângulo: clique em um canto e no canto oposto · Esc cancela",
    circulo: "Círculo: clique no centro e depois na borda (raio) · Esc cancela",
    arco: "Arco: clique no centro, no início e no fim (sentido anti-horário) · Esc cancela",
    viewport: "Viewport: no layout, clique no primeiro canto e depois no canto oposto — a janela mostra o Model; Esc cancela",
    cerca: "Cerca: clique os pontos da cerca (camada 06- CERCADO / CERCA) · Enter finaliza aberta · F fecha · U desfaz o último ponto · Esc cancela",
    "cerca-padrao": "Cerca padrão: clique os pontos · Enter finaliza e gera seccionamentos/aterramentos · F fecha · U desfaz · Esc cancela",
    "cerca-converter": "Converter cerca: clique nas linhas/polilinhas/arcos e pressione Enter · clique de novo remove · Esc cancela",
    "cerca-converter-padrao": "Cerca padrão (converter): selecione linhas/polilinhas/arcos e pressione Enter · Esc cancela",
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
        ? `camada ${escapeHtml(ent.camada || "0")} — arraste para mover — Ctrl+E gira — Del exclui — use Explodir no card/comando EXPLODIR (blocos, polylines, hachuras)`
        : `${ent.usuario ? "criado no editor" : "camada " + escapeHtml(ent.camada || "0")} — ${qtd} primitiva(s)${temTxt ? " — contém texto" : ""} — clique nos pontos (grips) para editar — arraste para mover — Ctrl+E gira${temTxt ? " — duplo clique edita o texto — MTEXT: arraste a régua para mudar a largura" : ""} — Del exclui`;
      bar.innerHTML = `<span class="ep-tag">${escapeHtml(titulo)}</span><strong>${detalhe}</strong>`;
      return;
    }
  }
  if (!S.editor.selecionados.size && (S.editor.cercaSel || []).length) {
    bar.innerHTML = `<span class="ep-tag">DESENHO</span><strong>${S.editor.cercaSel.length} elemento(s) selecionado(s) no desenho — Del exclui · Ctrl+C copia um · Esc limpa</strong>`;
    return;
  }
  if (!sel || !S.projeto) {
    bar.textContent = dicas.select;
    if ($("#epHud")) $("#epHud").textContent = S.projeto ? "Prévia do projeto" : "Abra ou crie um projeto";
    return;
  }
  if (totalItensSelecionados() > 1) {
    bar.innerHTML = `<strong>${totalItensSelecionados()} itens selecionados</strong> · arraste qualquer item selecionado para mover todos juntos (postes, cabos, blocos, textos e desenho) · Del exclui · Ctrl+C/Ctrl+V · Esc limpa`;
    return;
  }
  if (sel.tipo === "poste") {
    const p = acharPoste(sel.numero);
    if (!p) return;
    const extra = p.estruturaSugerida
      ? ` · sugestão ${p.estruturaSugerida}` + (p.anguloExterno != null ? ` (${p.anguloExterno.toFixed(1)}° ${p.situacaoEstrutura})` : "")
      : "";
    const qtdP = quantidadePostesDe(p);
    const extraPostes = qtdP > 1
      ? ` · <b>${qtdP} postes</b> (rotação independente · mesma anotação) · ${posicoesPostes(p).map((pos, i) => `P${i + 1} ${Math.round((Number(pos.rot) || 0) * 10) / 10}°`).join(" / ")}`
      : ` · rotação: <b>${Math.round((Number(p.rotacao) || 0) * 10) / 10}°</b>`;
    bar.innerHTML = `<span class="ep-tag">${escapeHtml(p.id)}</span><strong>${escapeHtml(p.operacao + " " + codigoAnotacaoPoste(p))}</strong> · ${escapeHtml(`${p.tipo} ${p.altura} m · ${p.esforcoTxt} daN`)} ·
      anotação: ${escapeHtml(linhasAnotacaoPoste(p).join(" / "))}${extraPostes} · escala da anotação: <b>${(Math.max(0.25, Math.min(4, Number(p.escalaAnotacao) || 1))).toFixed(2)}x</b> — estruturas: ${escapeHtml(p.resumoEstruturas() || "—")}${escapeHtml(extra)} · Ctrl+E girar · duplo clique para editar`;
  } else if (sel.tipo === "estrutura") {
    const p = acharPoste(sel.numero);
    const item = p ? blocosEstruturaPoste(p).find((it) => it.chave === sel.chave) : null;
    if (!p || !item) return;
    const tr = transformEstruturaPoste(p, item);
    const rotP = ((Number(p.rotacao) || 0) % 360 + 360) % 360;
    const total = ((rotP + tr.rot) % 360 + 360) % 360;
    bar.innerHTML = `<span class="ep-tag">ESTRUTURA</span><strong>${escapeHtml(item.codigo)}</strong> · ${escapeHtml(p.id)} · bloco ${escapeHtml((item.bloco && item.bloco.nome) || "—")} · rotação própria <b>${fmtProp(tr.rot, 1)}°</b> · total <b>${fmtProp(total, 1)}°</b> (poste ${fmtProp(rotP, 1)}°) · deslocamento ${fmtProp(tr.dx, 2)}, ${fmtProp(tr.dy, 2)} m — arraste para mover · Ctrl+E girar · botão direito ±15° · Esc limpa`;
  } else {
    const t = acharTrecho(sel.idx);
    if (!t) return;
    bar.innerHTML = `<span class="ep-tag">${escapeHtml(t.id)}</span><strong>${escapeHtml(t.descricao || t.condutor || "sem condutor")}</strong> · ${escapeHtml(t.operacao)} · ${t.metragem || "—"} m ·
      condutor ${escapeHtml(t.condutor || "—")} · ${escapeHtml(t.mapeamento || "")} — escala da anotação: <b>${(Math.max(0.25, Math.min(4, Number(t.escalaAnotacao) || 1))).toFixed(2)}x</b>${t.textoOriginal ? " · original: " + escapeHtml(t.textoOriginal) : ""} · duplo clique para editar`;
  }
}

/* ------------------------------------------------------- calculo (Rust) -- */
function payloadCalculo(extra) {
  if (!S.projeto) return null;
  const payload = {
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
  if (extra && extra.porPoste) payload.porPoste = extra.porPoste;
  return payload;
}
function salvarPreferenciasCalculo() {
  try {
    localStorage.setItem(LS.calculo, JSON.stringify({
      area: S.calculo.area, mostrarVisual: !!S.calculo.mostrarVisual, mostrarAngulos: !!S.calculo.mostrarAngulos,
      mostrarVetor: S.calculo.mostrarVetor !== false,
    }));
  } catch (e) { /* */ }
}
let seqCalculoPorPoste = 0;
function fmtListaPostes(nums) {
  const arr = Array.from(new Set((nums || []).map(Number).filter((n) => Number.isInteger(n) && acharPoste(n))));
  return arr.length ? arr.map((n) => "P" + n).join(", ") : "—";
}
function atualizarUICalculoPorPoste() {
  renderCalculo();
  renderSelectionBar();
  if (S.tab === "detalhes" && !detalhesTemFoco()) renderDetalhes();
  draw();
}
function iniciarCalculoPorPoste(alvoInicial) {
  if (!S.projeto) { toast.warning("Cálculo por poste", "Abra ou analise um projeto antes."); return; }
  if (layoutAtivo()) { toast.info("Cálculo por poste", "Selecione a aba Modelo para calcular."); return; }
  if (!window.desktop?.eprojectCalcular) {
    toast.warning("Cálculo por poste", "Disponível apenas no app desktop (Tauri).");
    return;
  }
  if (S.calculo.carregando) return;
  mudarFerramenta("select");
  const alvoNum = Number(alvoInicial);
  const alvo = Number.isInteger(alvoNum) && alvoNum > 0 && acharPoste(alvoNum) ? alvoNum : null;
  S.calculo.porPoste = { alvo, amarracoesMT: [], amarracoesBT: [], ultima: null };
  S.calculo.erro = null;
  if (alvo) {
    S.calculo.selecionado = "P" + alvo;
    S.selecionado = { tipo: "poste", numero: alvo };
    S.editor.selecionados = new Set([editor.chavePoste(alvo)]);
    S.editor.dxfSel = null; S.editor.textoSelecionado = null; S.editor.cercaSel = [];
    selecionarAbaSidebar("detalhes");
    renderDetalhes();
  }
  const cv = $("#epCanvas"); if (cv) cv.style.cursor = "crosshair";
  atualizarUICalculoPorPoste();
  if (alvo) {
    const redes = redesDoPoste(S.projeto, alvo);
    const nomes = [redes.mt ? "MT" : "", redes.bt ? "BT" : ""].filter(Boolean).join(" e ");
    toast.info("Vão regulador", nomes
      ? `P${alvo} (${nomes}): clique nos postes onde acaba o vão regulador (amarrações). Postes com MT e BT perguntam a rede.`
      : `P${alvo} não tem cabos MT/BT conectados para definir o vão regulador.`);
  } else {
    toast.info("Vão regulador", "Clique no poste que deseja calcular e depois nos postes onde acaba o vão regulador (amarrações) de MT e BT.");
  }
}
function alternarAmarracao(pp, numero, rede) {
  if (!pp) return;
  const campo = rede === "BT" ? "amarracoesBT" : "amarracoesMT";
  if (!Array.isArray(pp[campo])) pp[campo] = [];
  const lista = pp[campo];
  const i = lista.indexOf(numero);
  if (i >= 0) {
    lista.splice(i, 1);
    if (pp.ultima && pp.ultima.numero === numero && pp.ultima.rede === rede) pp.ultima = null;
  } else {
    lista.push(numero);
    pp.ultima = { numero, rede };
  }
  atualizarUICalculoPorPoste();
}
function removerUltimaAmarracao(pp) {
  if (!pp) return false;
  let rem = null;
  if (pp.ultima) {
    const campo = pp.ultima.rede === "BT" ? "amarracoesBT" : "amarracoesMT";
    const i = (pp[campo] || []).indexOf(pp.ultima.numero);
    if (i >= 0) { pp[campo].splice(i, 1); rem = pp.ultima; }
  }
  if (!rem) {
    for (const rede of ["BT", "MT"]) {
      const campo = rede === "BT" ? "amarracoesBT" : "amarracoesMT";
      if ((pp[campo] || []).length) { const n = pp[campo].pop(); rem = { numero: n, rede }; break; }
    }
  }
  pp.ultima = null;
  if (rem) atualizarUICalculoPorPoste();
  return !!rem;
}
function aplicarEscolhaAmarracao(numero, acao) {
  const pp = S.calculo && S.calculo.porPoste;
  if (!pp) return;
  const sem = (campo) => { pp[campo] = (pp[campo] || []).filter((n) => n !== numero); };
  const com = (campo) => { if (!Array.isArray(pp[campo])) pp[campo] = []; if (!pp[campo].includes(numero)) pp[campo].push(numero); };
  if (acao === "remover_ambos") { sem("amarracoesMT"); sem("amarracoesBT"); pp.ultima = null; atualizarUICalculoPorPoste(); return; }
  if (acao === "mt") { alternarAmarracao(pp, numero, "MT"); return; }
  if (acao === "bt") { alternarAmarracao(pp, numero, "BT"); return; }
  if (acao === "trocar_mt") { sem("amarracoesBT"); com("amarracoesMT"); pp.ultima = { numero, rede: "MT" }; atualizarUICalculoPorPoste(); return; }
  if (acao === "trocar_bt") { sem("amarracoesMT"); com("amarracoesBT"); pp.ultima = { numero, rede: "BT" }; atualizarUICalculoPorPoste(); return; }
  if (acao === "ambos") { com("amarracoesMT"); com("amarracoesBT"); pp.ultima = null; atualizarUICalculoPorPoste(); return; }
  if (acao === "remover_mt") { sem("amarracoesMT"); pp.ultima = null; atualizarUICalculoPorPoste(); return; }
  if (acao === "remover_bt") { sem("amarracoesBT"); pp.ultima = null; atualizarUICalculoPorPoste(); return; }
}
function cancelarCalculoPorPoste() {
  if (!S.calculo || !S.calculo.porPoste) return;
  seqCalculoPorPoste++;
  S.calculo.porPoste = null;
  S.calculo.carregando = false;
  const cv = $("#epCanvas"); if (cv) cv.style.cursor = cursorFerramenta();
  renderCalculo();
  renderSelectionBar();
  if (S.tab === "detalhes" && !detalhesTemFoco()) renderDetalhes();
  draw();
}
function alternarCalculoPorPoste() {
  if (S.calculo && S.calculo.porPoste) { cancelarCalculoPorPoste(); return; }
  iniciarCalculoPorPoste();
}
async function executarCalculoPoste(alvo, amarracoesMT, amarracoesBT, origem = "manual") {
  if (!S.projeto || !alvo || !acharPoste(alvo)) return false;
  if (!window.desktop?.eprojectCalcular) {
    toast.warning("Cálculo por poste", "Disponível apenas no app desktop (Tauri).");
    return false;
  }
  if (S.calculo.carregando) return false;
  const mt = Array.from(new Set((amarracoesMT || []).map(Number).filter((n) => acharPoste(n))));
  const bt = Array.from(new Set((amarracoesBT || []).map(Number).filter((n) => acharPoste(n))));
  const seq = ++seqCalculoPorPoste;
  S.calculo.carregando = true;
  S.calculo.erro = null;
  S.calculo.selecionado = "P" + alvo;
  S.selecionado = { tipo: "poste", numero: alvo };
  S.editor.selecionados = new Set([editor.chavePoste(alvo)]);
  S.editor.dxfSel = null; S.editor.textoSelecionado = null; S.editor.cercaSel = [];
  S.sidebarManual = false;
  if (S.calculo.porPoste) {
    S.calculo.porPoste.alvo = alvo;
    S.calculo.porPoste.amarracoesMT = mt.slice();
    S.calculo.porPoste.amarracoesBT = bt.slice();
  }
  atualizarSelecaoListas();
  renderCalculo();
  renderSelectionBar();
  if (S.tab === "detalhes" && !detalhesTemFoco()) renderDetalhes();
  draw();
  try {
    const payload = payloadCalculo({
      porPoste: {
        alvo: "P" + alvo,
        amarracoesMt: mt.map((n) => "P" + n),
        amarracoesBt: bt.map((n) => "P" + n),
      },
    });
    const r = await window.desktop.eprojectCalcular(JSON.stringify(payload));
    if (seq !== seqCalculoPorPoste) return false;
    if (!r || r.ok === false) throw new Error((r && r.error) || "Falha ao calcular");
    S.calculo.resultado = r;
    S.calculo.desatualizado = false;
    S.calculo.selecionado = "P" + alvo;
    const pc = Array.isArray(r.postes)
      ? (r.postes.find((x) => String(x.id || "").toUpperCase() === "P" + alvo) || r.postes[0]) : null;
    const partes = [`P${alvo}`];
    if (mt.length) partes.push(`amarrações MT ${mt.map((n) => "P" + n).join(", ")}`);
    if (bt.length) partes.push(`amarrações BT ${bt.map((n) => "P" + n).join(", ")}`);
    const trs = (r.tramos || []).filter((t) => t.tipo === "PorPoste");
    if (trs.length) partes.push(trs.map((t) => `VR5 ${t.rede || "MT"} ${fmtCalc(t.vr5)} m`).join(" / "));
    if (pc && Number.isFinite(Number(pc.r))) partes.push(`R ${fmtCalc(pc.r)} daN`);
    else if (pc && (pc.estruturaRecomendada || pc.estruturaSugerida)) partes.push(String(pc.estruturaRecomendada || pc.estruturaSugerida));
    toast.success(origem === "auto" ? "Cálculo automático" : "Cálculo do poste", partes.join(" · "));
    if (pc && pc.precisaRotacionar && pc.anguloSugerido != null) {
      toast.info("Rotação sugerida", `P${alvo}: girar ${fmtCalc(pc.anguloSugerido, 1)}°${pc.rotacaoAproveita ? " (aproveita o poste)" : ""}`);
    }
    return true;
  } catch (e) {
    if (seq !== seqCalculoPorPoste) return false;
    S.calculo.erro = (e && e.message) ? e.message : String(e);
    S.calculo.resultado = null;
    toast.error(origem === "auto" ? "Cálculo automático" : "Cálculo do poste", S.calculo.erro);
    return false;
  } finally {
    if (seq === seqCalculoPorPoste) {
      S.calculo.carregando = false;
      renderCalculo();
      renderSelectionBar();
      if (S.tab === "detalhes" && !detalhesTemFoco()) renderDetalhes();
      draw();
    }
  }
}
async function finalizarCalculoPorPoste() {
  const pp = S.calculo && S.calculo.porPoste;
  if (!pp) return;
  if (!pp.alvo) { toast.info("Cálculo por poste", "Clique no poste que deseja calcular."); return; }
  const redes = redesDoPoste(S.projeto, pp.alvo);
  const mt = Array.from(new Set((pp.amarracoesMT || []).map(Number).filter((n) => acharPoste(n))));
  const bt = Array.from(new Set((pp.amarracoesBT || []).map(Number).filter((n) => acharPoste(n))));
  if (redes.mt && !mt.length) {
    toast.warning("Vão regulador", `Clique nos postes onde acaba o vão regulador de MT do P${pp.alvo} (amarrações).`);
    return;
  }
  if (redes.bt && !bt.length) {
    toast.warning("Vão regulador", `Clique nos postes onde acaba o vão regulador de BT do P${pp.alvo} (amarrações).`);
    return;
  }
  if (!mt.length && !bt.length) {
    toast.warning("Vão regulador", "Clique ao menos em uma amarração (poste onde acaba o vão regulador).");
    return;
  }
  const alvo = pp.alvo;
  const ok = await executarCalculoPoste(alvo, mt, bt, "manual");
  if (ok) {
    S.calculo.ultimoVao = { alvo, mt: mt.slice(), bt: bt.slice(), auto: false };
    if (S.calculo.porPoste) cancelarCalculoPorPoste();
  }
}
function clicarPosteCalculoPorPoste(numero) {
  const pp = S.calculo && S.calculo.porPoste;
  if (!pp || !acharPoste(numero)) return;
  if (!pp.alvo) {
    pp.alvo = numero;
    pp.amarracoesMT = [];
    pp.amarracoesBT = [];
    pp.ultima = null;
    S.calculo.selecionado = "P" + numero;
    S.selecionado = { tipo: "poste", numero };
    S.editor.selecionados = new Set([editor.chavePoste(numero)]);
    S.editor.dxfSel = null; S.editor.textoSelecionado = null; S.editor.cercaSel = [];
    S.sidebarManual = false;
    atualizarSelecaoListas();
    selecionarAbaSidebar("detalhes");
    atualizarUICalculoPorPoste();
    const redes = redesDoPoste(S.projeto, numero);
    const nomes = [redes.mt ? "MT" : "", redes.bt ? "BT" : ""].filter(Boolean).join(" e ");
    if (nomes) toast.info("Vão regulador", `P${numero} (${nomes}): clique nos postes onde acaba o vão regulador (amarrações).`);
    return;
  }
  if (numero === pp.alvo) {
    toast.info("Vão regulador", `P${pp.alvo} é o poste alvo; clique nos postes onde acaba o vão regulador (amarrações) e depois em Calcular vão regulador (ou Enter).`);
    return;
  }
  const redes = redesDoPoste(S.projeto, numero);
  if (!redes.mt && !redes.bt) {
    toast.info("Vão regulador", `O poste P${numero} não tem cabos MT/BT conectados.`);
    return;
  }
  if (!(redes.mt && redes.bt)) {
    alternarAmarracao(pp, numero, redes.bt ? "BT" : "MT");
    return;
  }
  const mtMarcado = (pp.amarracoesMT || []).includes(numero);
  const btMarcado = (pp.amarracoesBT || []).includes(numero);
  const opcoes = [];
  if (!mtMarcado && !btMarcado) {
    opcoes.push({ valor: "mt", label: "Vão regulador MT", primario: true });
    opcoes.push({ valor: "bt", label: "Vão regulador BT", primario: true });
    opcoes.push({ valor: "ambos", label: "Ambos (MT e BT)" });
  } else if (mtMarcado && !btMarcado) {
    opcoes.push({ valor: "remover_mt", label: "Remover marcação MT" });
    opcoes.push({ valor: "bt", label: "Marcar também BT" });
    opcoes.push({ valor: "trocar_bt", label: "Trocar para BT" });
  } else if (!mtMarcado && btMarcado) {
    opcoes.push({ valor: "remover_bt", label: "Remover marcação BT" });
    opcoes.push({ valor: "mt", label: "Marcar também MT" });
    opcoes.push({ valor: "trocar_mt", label: "Trocar para MT" });
  } else {
    opcoes.push({ valor: "remover_mt", label: "Remover marcação MT" });
    opcoes.push({ valor: "remover_bt", label: "Remover marcação BT" });
    opcoes.push({ valor: "remover_ambos", label: "Remover ambas as marcações" });
  }
  if (modaisApi?.abrirModalEscolhaAmarracao) {
    modaisApi.abrirModalEscolhaAmarracao(numero, opcoes, (acao) => aplicarEscolhaAmarracao(numero, acao));
  } else {
    alternarAmarracao(pp, numero, "MT");
  }
}
/* Calculo automatico: detecta as amarracoes (limites do vao regulador) de
   MT e BT a partir da rede/estruturas e calcula sem exigir cliques no desenho. */
async function autoCalcularPoste(alvoInicial) {
  if (!S.projeto) { toast.warning("Cálculo automático", "Analise o projeto antes de calcular."); return; }
  if (layoutAtivo()) { toast.info("Cálculo automático", "Selecione a aba Modelo para calcular."); return; }
  if (S.calculo.carregando) return;
  if (!window.desktop?.eprojectCalcular) {
    toast.warning("Cálculo automático", "Disponível apenas no app desktop (Tauri).");
    return;
  }
  if (S.calculo.porPoste) cancelarCalculoPorPoste();
  const selPoste = S.selecionado && S.selecionado.tipo === "poste" ? S.selecionado.numero : null;
  let alvo = Number(alvoInicial);
  if (!Number.isInteger(alvo) || alvo <= 0 || !acharPoste(alvo)) {
    alvo = selPoste && acharPoste(selPoste) ? selPoste : (S.projeto.postes && S.projeto.postes.length ? S.projeto.postes[0].numero : null);
  }
  if (!alvo) { toast.info("Cálculo automático", "Nenhum poste encontrado no projeto."); return; }
  const redes = redesDoPoste(S.projeto, alvo);
  const amar = detectarAmarracoesPoste(S.projeto, alvo);
  const mt = Array.from(new Set((amar.mt || []).map(Number).filter((n) => acharPoste(n))));
  const bt = Array.from(new Set((amar.bt || []).map(Number).filter((n) => acharPoste(n))));
  if (!mt.length && !bt.length) {
    toast.warning("Cálculo automático", `Não encontrei amarrações automáticas para P${alvo}. Use "Calcular esforço do poste" para marcar os postes onde acaba o vão regulador.`);
    return;
  }
  const faltam = [];
  if (redes.mt && !mt.length) faltam.push("MT");
  if (redes.bt && !bt.length) faltam.push("BT");
  const ok = await executarCalculoPoste(alvo, mt, bt, "auto");
  if (ok) {
    S.calculo.ultimoVao = { alvo, mt: mt.slice(), bt: bt.slice(), auto: true };
    if (faltam.length) toast.info("Cálculo automático", `Sem amarração detectada para ${faltam.join(" e ")}; o vão dessa rede manteve os vãos atuais.`);
    if (S.tab === "detalhes" && !detalhesTemFoco()) renderDetalhes();
  }
}

async function rodarCalculo() {
  if (!S.projeto) { toast.warning("Cálculo", "Analise o projeto antes de calcular."); return; }
  if (S.calculo.porPoste) cancelarCalculoPorPoste();
  if (S.calculo.carregando) return;
  if (!window.desktop?.eprojectCalcular) {
    toast.warning("Cálculo", "Disponível apenas no app desktop (Tauri).");
    return;
  }
  S.calculo.carregando = true;
  S.calculo.erro = null;
  renderCalculo();
  if (S.tab === "detalhes") renderDetalhes();
  try {
    await new Promise((r) => setTimeout(r, 10));
    const payload = payloadCalculo();
    const r = await window.desktop.eprojectCalcular(JSON.stringify(payload));
    if (!r || r.ok === false) throw new Error((r && r.error) || "Falha ao calcular");
    S.calculo.resultado = r;
    S.calculo.desatualizado = false;
    S.calculo.ultimoVao = null;
    if (S.selecionado && S.selecionado.tipo === "poste") S.calculo.selecionado = "P" + S.selecionado.numero;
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
    if (S.tab === "detalhes" && !detalhesTemFoco()) renderDetalhes();
    draw();
  }
}
function limparCalculo() {
  if (S.calculo.porPoste) cancelarCalculoPorPoste();
  seqCalculoPorPoste++;
  S.calculo.resultado = null;
  S.calculo.erro = null;
  S.calculo.selecionado = null;
  S.calculo.desatualizado = false;
  S.calculo.porPoste = null;
  S.calculo.ultimoVao = null;
  S.calculo.carregando = false;
  S.calculo.offsets = {};
  renderCalculo();
  renderSelectionBar();
  if (S.tab === "detalhes") renderDetalhes();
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
  atualizarBadgeEditando();
  const badge = $("#epBadgeCalc");
  const resumoBox = $("#epCalcResumo");
  const lista = $("#epListCalc");
  const r = S.calculo.resultado;
  const btn = $("#epBtnCalcRodar");
  if (btn) { btn.disabled = !!S.calculo.carregando && !S.calculo.porPoste; btn.innerHTML = S.calculo.carregando
    ? '<svg class="icon icon-sm"><use href="#i-refresh"/></svg>Calculando...'
    : '<svg class="icon icon-sm"><use href="#i-bolt"/></svg>Calcular'; }
  const btnPP = $("#epBtnCalcPorPoste");
  if (btnPP) {
    const ativo = !!S.calculo.porPoste;
    btnPP.classList.toggle("active", ativo);
    btnPP.setAttribute("aria-pressed", ativo ? "true" : "false");
    btnPP.title = ativo
      ? "Cancelar cálculo por poste (Esc)"
      : "Cálculo por poste: clique no poste alvo e nas amarrações (fim do vão regulador) de MT e BT";
  }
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
      const pp = S.calculo.porPoste;
      if (pp) {
        const alvo = pp.alvo ? `P${pp.alvo}` : "—";
        resumoBox.innerHTML = `<div class="ep-summary-empty"><b>Cálculo por poste (vão regulador)</b><br>` +
          `Alvo: <b>${escapeHtml(alvo)}</b> · Amarrações MT: <b>${escapeHtml(fmtListaPostes(pp.amarracoesMT))}</b> · BT: <b>${escapeHtml(fmtListaPostes(pp.amarracoesBT))}</b><br>` +
          (pp.alvo
            ? `Clique nos postes onde acaba o vão regulador (amarrações). Postes com MT e BT perguntam a rede. `
            : `Clique no poste que deseja calcular. `) +
          `<b>Enter</b> calcula e <b>Esc</b> cancela.</div>`;
      } else {
        resumoBox.innerHTML = '<div class="ep-summary-empty">Clique em <b>Calcular</b> para rodar o cálculo de esforço da rede.<br>Use <b>Por poste</b> para calcular um poste marcando as amarrações (fim do vão regulador) de MT e BT.<br>Camadas temporárias: <b>CS_CALCULO_VISUAL</b> e <b>CS_POSTE_EDITANDO</b> (não plotáveis; não vão para o DXF).</div>';
      }
    } else {
      const rs = r.resumo || {};
      const pp = S.calculo.porPoste;
      const trsPP = (r.tramos || []).filter((t) => t.tipo === "PorPoste");
      const vrPP = trsPP.length ? " · VR5 " + trsPP.map((t) => `${t.rede || "MT"} ${fmtCalc(t.vr5)} m`).join(" / ") : "";
      const ppLinha = pp ? `<div class="ep-summary-line"><b>Por poste</b> · alvo <b>${escapeHtml(pp.alvo ? "P" + pp.alvo : "—")}</b> · amarrações MT <b>${escapeHtml(fmtListaPostes(pp.amarracoesMT))}</b> · BT <b>${escapeHtml(fmtListaPostes(pp.amarracoesBT))}</b>${vrPP} · Enter calcula · Esc cancela</div>` : "";
      resumoBox.innerHTML = `
        <div class="ep-stat-grid">
          <div class="ep-stat ok"><div class="num">${rs.postes || 0}</div><div class="lbl">${pp ? "Poste calculado" : "Postes"}</div></div>
          <div class="ep-stat"><div class="num">${rs.amaracoes || 0}</div><div class="lbl">Amarrações</div></div>
          <div class="ep-stat info"><div class="num">${rs.tramos || 0}</div><div class="lbl">Tramos</div></div>
          <div class="ep-stat ${rs.divergencias ? "err" : "ok"}"><div class="num">${rs.divergencias || 0}</div><div class="lbl">Divergências</div></div>
        </div>
        ${ppLinha}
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
/* --------------------------------------------- busca global no desenho --- */
let buscaProjItens = [];
let buscaProjAtivo = -1;
function normBuscaProjeto(s) {
  return String(s == null ? "" : s).toUpperCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").trim();
}
function buscarNoProjeto(termo) {
  if (!S.projeto) return [];
  const q = normBuscaProjeto(termo);
  if (!q) return [];
  const qDig = q.replace(/^P/, "");
  const ehDig = /^\d+$/.test(qDig);
  const out = [];
  for (const p of S.projeto.postes || []) {
    const idN = normBuscaProjeto("P" + p.numero);
    let score = 0, motivo = "";
    if (idN === q) { score = 100; motivo = "Poste"; }
    else if (idN.startsWith(q)) { score = 88; motivo = "Poste"; }
    else if (ehDig && String(p.numero).startsWith(qDig)) { score = 82; motivo = "Poste"; }
    else if (p.baterramento && normBuscaProjeto(p.baterramento).includes(q)) {
      score = normBuscaProjeto(p.baterramento).startsWith(q) ? 78 : 64; motivo = "Barramento";
    }
    else if (normBuscaProjeto(p.codigoDescricao).includes(q)) { score = 54; motivo = "Código"; }
    else if (normBuscaProjeto(p.resumoEstruturas ? p.resumoEstruturas() : "").includes(q)) { score = 46; motivo = "Estrutura"; }
    else if (normBuscaProjeto(`${p.operacao || ""} ${p.tipo || ""}`).includes(q)) { score = 38; motivo = "Poste"; }
    if (!score) continue;
    const sub = [motivo, p.baterramento ? "Barramento " + p.baterramento : "", p.operacao, p.codigoDescricao].filter(Boolean).join(" · ");
    out.push({ tipo: "poste", numero: p.numero, score, titulo: "P" + p.numero, sub, tag: "Poste" });
  }
  (S.projeto.trechos || []).forEach((t, idx) => {
    const idTxt = t.id || `${t.rede}:P${t.origem}-P${t.destino}`;
    const idN = normBuscaProjeto(idTxt);
    const parN = normBuscaProjeto(`P${t.origem}-P${t.destino}`);
    const descN = normBuscaProjeto(t.descricao || t.condutor || "");
    const extraN = normBuscaProjeto(`${t.condutor || ""} ${t.fases || ""} ${t.textoOriginal || ""} ${t.operacao || ""} ${t.rede || ""}`);
    let score = 0, motivo = "";
    if (idN === q || parN === q) { score = 96; motivo = "Cabo"; }
    else if (idN.includes(q) || parN.includes(q)) { score = 72; motivo = "Cabo"; }
    else if (descN && descN.includes(q)) { score = 66; motivo = "Cabo"; }
    else if (extraN.includes(q)) { score = 42; motivo = "Cabo"; }
    if (!score) return;
    const sub = [motivo, t.descricao || t.condutor || "sem descrição", t.metragem != null ? t.metragem + " m" : "", t.operacao].filter(Boolean).join(" · ");
    out.push({ tipo: "trecho", idx, score, titulo: idTxt, sub, tag: "Cabo" });
  });
  out.sort((a, b) => b.score - a.score || a.titulo.localeCompare(b.titulo, undefined, { numeric: true, sensitivity: "base" }));
  return out.slice(0, 20);
}
function fecharBuscaProjeto() {
  const box = $("#epBuscaGlobalList");
  if (box) { box.classList.remove("open"); box.innerHTML = ""; }
  buscaProjItens = []; buscaProjAtivo = -1;
}
function renderBuscaProjeto() {
  const inp = $("#epBuscaGlobal"), box = $("#epBuscaGlobalList");
  if (!inp || !box) return;
  const termo = String(inp.value || "").trim();
  if (!termo) { fecharBuscaProjeto(); return; }
  if (!S.projeto) {
    buscaProjItens = []; buscaProjAtivo = -1;
    box.innerHTML = '<div class="ep-busca-vazio">Abra ou crie um projeto para buscar no desenho.</div>';
    box.classList.add("open");
    return;
  }
  buscaProjItens = buscarNoProjeto(termo);
  buscaProjAtivo = buscaProjItens.length ? 0 : -1;
  if (!buscaProjItens.length) {
    box.innerHTML = `<div class="ep-busca-vazio">Nenhuma recomendação para "${escapeHtml(termo)}".</div>`;
    box.classList.add("open");
    return;
  }
  box.innerHTML = buscaProjItens.map((it, i) =>
    `<button type="button" class="ep-busca-item${i === buscaProjAtivo ? " active" : ""}" data-busca-idx="${i}" role="option">` +
    `<span class="ep-busca-tag${it.tipo === "trecho" ? " cabo" : ""}">${escapeHtml(it.tag)}</span>` +
    `<span class="txt"><span class="t">${escapeHtml(it.titulo)}</span><span class="s">${escapeHtml(it.sub)}</span></span></button>`
  ).join("");
  box.classList.add("open");
  box.querySelectorAll("[data-busca-idx]").forEach((btn) => {
    btn.addEventListener("mousedown", (ev) => ev.preventDefault());
    btn.addEventListener("click", () => escolherBuscaProjeto(Number(btn.dataset.buscaIdx)));
  });
}
function marcarBuscaProjeto() {
  const box = $("#epBuscaGlobalList");
  if (!box) return;
  box.querySelectorAll(".ep-busca-item").forEach((el, i) => el.classList.toggle("active", i === buscaProjAtivo));
  const ativo = box.querySelector(".ep-busca-item.active");
  if (ativo) ativo.scrollIntoView({ block: "nearest" });
}
function zoomParaAlvoBusca(x, y, escalaMin) {
  const c = S.canvas;
  if (!c.w || !c.h) return;
  const alvo = Math.max(Number(S.view.scale) || 1, escalaMin || 8);
  S.view.scale = Math.min(alvo, 80);
  S.view.ox = c.w / 2 - x * S.view.scale;
  S.view.oy = c.h / 2 + y * S.view.scale;
  S.view.fitted = true;
  draw();
}
function escolherBuscaProjeto(idx) {
  const it = buscaProjItens[idx];
  if (!it) return;
  const inp = $("#epBuscaGlobal");
  if (inp) inp.value = it.titulo;
  fecharBuscaProjeto();
  if (it.tipo === "poste") {
    const p = acharPoste(it.numero);
    selecionarPoste(it.numero, false);
    if (p) zoomParaAlvoBusca(p.x, p.y, 10);
  } else if (it.tipo === "trecho") {
    const t = acharTrecho(it.idx);
    selecionarTrecho(it.idx, false);
    const pts = t ? pontosTrecho(t) : null;
    if (pts) zoomParaAlvoBusca((pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2, 8);
  }
  if (inp) inp.blur();
}

function selecionarPoste(numero, focar, ev, semDetalhes) {
  if (layoutAtivo()) trocarEspacoLayout("modelo");
  if (S.calculo && S.calculo.porPoste) cancelarCalculoPorPoste();
  S.sidebarManual = false;
  const aditivo = !!(ev && (ev.ctrlKey || ev.metaKey || ev.shiftKey));
  S.editor.dxfSel = null;
  S.editor.textoSelecionado = null;
  S.editor.cercaSel = [];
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
  if (!semDetalhes) selecionarAbaSidebar("detalhes");
  atualizarSelecaoListas(); renderSelectionBar(); atualizarToolbarEditor();
  renderDetalhes();
  if (focar) focarNoItem("poste", numero);
  draw();
  if ($("#epHud")) $("#epHud").textContent = "Poste P" + numero;
}
function selecionarEstrutura(numero, chave) {
  const p = acharPoste(numero);
  if (!p || !S.projeto) return;
  const k = chaveEstrutura(chave);
  const item = blocosEstruturaPoste(p).find((it) => it.chave === k);
  if (!item) return;
  if (layoutAtivo()) trocarEspacoLayout("modelo");
  if (S.calculo && S.calculo.porPoste) cancelarCalculoPorPoste();
  S.sidebarManual = false;
  S.editor.selecionados = new Set();
  S.editor.dxfSel = null;
  S.editor.textoSelecionado = null;
  S.editor.cercaSel = [];
  S.selecionado = { tipo: "estrutura", numero: p.numero, chave: item.chave };
  selecionarAbaSidebar("detalhes");
  atualizarSelecaoListas(); renderSelectionBar(); atualizarToolbarEditor();
  renderDetalhes();
  draw();
  if ($("#epHud")) $("#epHud").textContent = `Estrutura ${item.codigo} · ${p.id} — arraste para mover · Ctrl+E girar`;
}
function selecionarTrecho(idx, focar, ev, semDetalhes) {
  if (layoutAtivo()) trocarEspacoLayout("modelo");
  if (S.calculo && S.calculo.porPoste) cancelarCalculoPorPoste();
  S.sidebarManual = false;
  const aditivo = !!(ev && (ev.ctrlKey || ev.metaKey || ev.shiftKey));
  S.editor.dxfSel = null;
  S.editor.textoSelecionado = null;
  S.editor.cercaSel = [];
  const key = editor.chaveTrecho(idx);
  if (aditivo) {
    if (S.editor.selecionados.has(key)) S.editor.selecionados.delete(key);
    else S.editor.selecionados.add(key);
    S.selecionado = { tipo: "trecho", idx };
  } else {
    S.editor.selecionados = new Set([key]);
    S.selecionado = { tipo: "trecho", idx };
  }
  if (!semDetalhes) selecionarAbaSidebar("detalhes");
  atualizarSelecaoListas(); renderSelectionBar(); atualizarToolbarEditor();
  renderDetalhes();
  if (focar) focarNoItem("trecho", idx);
  draw();
  const t = acharTrecho(idx);
  if (t && $("#epHud")) $("#epHud").textContent = "Cabo " + t.id;
}

/* ------------------------------------------------------------- canvas ----- */
function pontosTrecho(t) {
  return pontosTrechoProjeto(t, S.projeto);
}
function w2s(x, y) { return [S.view.ox + x * S.view.scale, S.view.oy - y * S.view.scale]; }
function s2w(sx, sy) { return [(sx - S.view.ox) / S.view.scale, (S.view.oy - sy) / S.view.scale]; }

/* ------------------------------------- imagens georreferenciadas (overlay) ----- */
const IMG_GEO_CACHE = new Map();
function imagensGeoLista() { return (S.projeto && Array.isArray(S.projeto.imagensGeo)) ? S.projeto.imagensGeo : []; }
function imagemGeoPorId(id) { return imagensGeoLista().find((im) => im && im.id === id) || null; }
function imagemGeoElemento(rec) {
  if (!rec || !rec.dataUrl) return null;
  let c = IMG_GEO_CACHE.get(rec.id);
  if (!c || c.src !== rec.dataUrl) {
    const el = new Image();
    c = { src: rec.dataUrl, el, ok: false };
    IMG_GEO_CACHE.set(rec.id, c);
    el.onload = () => { c.ok = true; S._imgGeoRev = (S._imgGeoRev || 0) + 1; agendarDraw(); };
    el.onerror = () => { c.erro = true; };
    el.src = rec.dataUrl;
  }
  return c.ok ? c.el : null;
}
function imagemGeoMatriz(rec) {
  const t = rec && rec.transform;
  if (!t) return null;
  const a = Number(t.a), b = Number(t.b), c = Number(t.c), d = Number(t.d), tx = Number(t.tx), ty = Number(t.ty);
  if (![a, b, c, d, tx, ty].every(Number.isFinite)) return null;
  const s = Number(S.view.scale) || 1, ox = Number(S.view.ox) || 0, oy = Number(S.view.oy) || 0;
  return { m11: s * a, m12: -s * b, m21: s * c, m22: -s * d, dx: ox + s * tx, dy: oy - s * ty };
}
function desenharImagensGeo(ctx) {
  if (!S.projeto || layoutAtivo()) return;
  const lista = imagensGeoLista();
  if (!lista.length) return;
  for (const rec of lista) {
    if (!rec || rec.visible === false) continue;
    const el = imagemGeoElemento(rec);
    const m = imagemGeoMatriz(rec);
    if (!el || !m) continue;
    const alpha = Math.max(0, Math.min(1, rec.opacidade == null ? 0.55 : Number(rec.opacidade)));
    if (alpha <= 0.001) continue;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.transform(m.m11, m.m12, m.m21, m.m22, m.dx, m.dy);
    try { ctx.drawImage(el, 0, 0, Number(rec.width) || el.naturalWidth || el.width, Number(rec.height) || el.naturalHeight || el.height); } catch (e) { /* */ }
    ctx.restore();
  }
}
function imagemGeoPxDeTela(rec, sx, sy) {
  const t = rec && rec.transform;
  if (!t) return null;
  const w = s2w(sx, sy);
  const a = Number(t.a), b = Number(t.b), c = Number(t.c), d = Number(t.d), tx = Number(t.tx), ty = Number(t.ty);
  const det = a * d - b * c;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-15) return null;
  const dx = w[0] - tx, dy = w[1] - ty;
  return [(d * dx - c * dy) / det, (-b * dx + a * dy) / det];
}
function imagemGeoTransformPadrao(rec) {
  const w = Math.max(1, Number(rec && rec.width) || 1), h = Math.max(1, Number(rec && rec.height) || 1);
  const c = S.canvas || { w: 1000, h: 700 };
  const s = Number(S.view.scale) || 1;
  const vw = c.w / s, vh = c.h / s;
  const k = Math.min((vw * 0.6) / w, (vh * 0.6) / h) || 1;
  const centroid = s2w(c.w / 2, c.h / 2);
  const cx = centroid[0], cy = centroid[1];
  return { a: k, b: 0, c: 0, d: -k, tx: cx - k * w / 2, ty: cy + k * h / 2 };
}
export function imagemGeoTransformSimilaridade(pares) {
  if (!Array.isArray(pares) || pares.length < 2) return null;
  const [p1, p2] = pares;
  const px1 = Number(p1.img[0]), py1 = Number(p1.img[1]), px2 = Number(p2.img[0]), py2 = Number(p2.img[1]);
  const wx1 = Number(p1.world[0]), wy1 = Number(p1.world[1]), wx2 = Number(p2.world[0]), wy2 = Number(p2.world[1]);
  if (![px1, py1, px2, py2, wx1, wy1, wx2, wy2].every(Number.isFinite)) return null;
  // q = (px, -py) para alinhar o eixo Y da imagem (para baixo) ao mundo (para cima).
  const qx1 = px1, qy1 = -py1, qx2 = px2, qy2 = -py2;
  const dqx = qx2 - qx1, dqy = qy2 - qy1;
  const dwx = wx2 - wx1, dwy = wy2 - wy1;
  const den = dqx * dqx + dqy * dqy;
  if (den < 1e-12) return null;
  const a = (dwx * dqx + dwy * dqy) / den;
  const b = (dwy * dqx - dwx * dqy) / den;
  const tx = wx1 - a * px1 - b * py1;
  const ty = wy1 - b * px1 + a * py1;
  return { a, b, c: b, d: -a, tx, ty };
}
function lerImagemGeoDataUrl(file) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result || ""));
    fr.onerror = () => reject(fr.error || new Error("falha ao ler imagem"));
    fr.readAsDataURL(file);
  });
}
function carregarDimensoesImagem(src) {
  return new Promise((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve({ width: el.naturalWidth || el.width || 1, height: el.naturalHeight || el.height || 1 });
    el.onerror = () => reject(new Error("imagem inválida"));
    el.src = src;
  });
}
async function adicionarImagemGeoArquivo(file) {
  if (!S.projeto || !file) return;
  if (Number(file.size) > 15 * 1024 * 1024) { toast.warning("Imagem georreferenciada", "Use uma imagem de até 15 MB."); return; }
  try {
    const dataUrl = await lerImagemGeoDataUrl(file);
    const dim = await carregarDimensoesImagem(dataUrl);
    const rec = {
      id: "imggeo-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7),
      nome: file.name || "imagem", mime: file.type || "image/png", dataUrl,
      width: dim.width, height: dim.height, opacidade: 0.5, visible: true, transform: null,
    };
    rec.transform = imagemGeoTransformPadrao(rec);
    editor.executar("Adicionar imagem georreferenciada", () => {
      if (!Array.isArray(S.projeto.imagensGeo)) S.projeto.imagensGeo = [];
      S.projeto.imagensGeo.push(rec);
    }, editorCtx);
    renderImagensGeoUI();
    draw();
    toast.info("Imagem adicionada", "Ajuste a opacidade e clique em Calibrar para marcar dois pares de pontos.");
  } catch (e) {
    toast.error("Imagem georreferenciada", e.message || String(e));
  }
}
function cancelarCalibracaoImagemGeo(silencioso) {
  S.imgGeoCalib = null;
  const cv = $("#epCanvas");
  if (cv) cv.style.cursor = (typeof cursorFerramenta === "function") ? cursorFerramenta() : "";
  renderImagensGeoUI();
  if (!silencioso) toast.info("Calibração", "Calibração da imagem cancelada.");
}
function iniciarCalibracaoImagemGeo(id) {
  const rec = imagemGeoPorId(id);
  if (!rec) return;
  if (layoutAtivo()) { toast.warning("Imagem georreferenciada", "Volte à aba Modelo para calibrar a imagem."); return; }
  rec.visible = true;
  S.imgGeoCalib = { id, pares: [], etapa: "imagem", imgPx: null };
  const cv = $("#epCanvas"); if (cv) cv.style.cursor = "crosshair";
  agendarDraw();
  renderImagensGeoUI();
  toast.info("Calibrar imagem", "Clique em um ponto conhecido da IMAGEM; depois clique no ponto correspondente do DESENHO. Repita para o segundo par. Esc cancela.");
}
function aoClicarCalibracaoImagemGeo(ev) {
  const st = S.imgGeoCalib;
  if (!st) return false;
  const rec = imagemGeoPorId(st.id);
  const cv = $("#epCanvas");
  if (!rec || !cv) { cancelarCalibracaoImagemGeo(true); return false; }
  const rect = cv.getBoundingClientRect();
  const sx = (ev.clientX - rect.left) * (S.canvas.w / Math.max(1, rect.width));
  const sy = (ev.clientY - rect.top) * (S.canvas.h / Math.max(1, rect.height));
  if (st.etapa === "imagem") {
    const p = imagemGeoPxDeTela(rec, sx, sy);
    if (!p || p[0] < -1 || p[1] < -1 || p[0] > rec.width + 1 || p[1] > rec.height + 1) {
      toast.warning("Calibração", "Clique dentro da área da imagem.");
      return true;
    }
    st.imgPx = p;
    st.etapa = "mundo";
    renderImagensGeoUI();
    toast.info("Calibração", `Par ${st.pares.length + 1}/2: agora clique no ponto correspondente no desenho.`);
    return true;
  }
  const w = s2w(sx, sy);
  st.pares.push({ img: st.imgPx, world: w });
  if (st.pares.length >= 2) {
    const t = imagemGeoTransformSimilaridade(st.pares);
    if (!t) { toast.error("Calibração", "Os pontos escolhidos são coincidentes ou inválidos. Recomece."); cancelarCalibracaoImagemGeo(true); return true; }
    editor.executar("Calibrar imagem georreferenciada", () => { rec.transform = t; }, editorCtx);
    S.imgGeoCalib = null;
    const cv2 = $("#epCanvas"); if (cv2) cv2.style.cursor = cursorFerramenta();
    renderImagensGeoUI();
    draw();
    toast.success("Imagem calibrada", "Transformação aplicada com dois pares de pontos.");
    return true;
  }
  st.imgPx = null;
  st.etapa = "imagem";
  renderImagensGeoUI();
  toast.info("Calibração", `Par 1/2 registrado. Clique no ponto da imagem para o par 2/2.`);
  return true;
}
function renderImagensGeoUI() {
  const listaBox = $("#epImgGeoList");
  const status = $("#epImgGeoStatus");
  if (!listaBox) return;
  if (S.imgGeoCalib && !imagemGeoPorId(S.imgGeoCalib.id)) S.imgGeoCalib = null;
  const lista = imagensGeoLista();
  listaBox.innerHTML = "";
  if (status) {
    if (S.imgGeoCalib) {
      const st = S.imgGeoCalib;
      const n = st.pares.length + 1;
      status.textContent = st.etapa === "imagem"
        ? `Calibração: par ${Math.min(2, n)}/2 — clique no ponto da IMAGEM (Esc cancela).`
        : `Calibração: par ${Math.min(2, n)}/2 — clique no ponto correspondente no DESENHO (Esc cancela).`;
    } else {
      status.textContent = lista.length ? (lista.length + " imagem(ns) sobreposta(s). Use Calibrar para definir a georreferência.") : "Nenhuma imagem sobreposta.";
    }
  }
  for (const rec of lista) {
    const row = document.createElement("div");
    row.className = "ep-imggeo-row";
    const top = document.createElement("div"); top.className = "ep-imggeo-row-top";
    const chk = document.createElement("input"); chk.type = "checkbox"; chk.checked = rec.visible !== false; chk.title = "Mostrar/ocultar imagem";
    chk.addEventListener("change", () => { rec.visible = chk.checked; S._imgGeoRev = (S._imgGeoRev || 0) + 1; agendarDraw(); });
    const nome = document.createElement("span"); nome.className = "ep-imggeo-nome"; nome.textContent = rec.nome || rec.id; nome.title = rec.nome || rec.id;
    const btnCal = document.createElement("button"); btnCal.type = "button"; btnCal.className = "ep-btn small"; btnCal.textContent = "Calibrar";
    btnCal.disabled = !!S.imgGeoCalib;
    btnCal.addEventListener("click", () => iniciarCalibracaoImagemGeo(rec.id));
    const btnRem = document.createElement("button"); btnRem.type = "button"; btnRem.className = "ep-btn small"; btnRem.textContent = "Remover";
    btnRem.addEventListener("click", () => {
      editor.executar("Remover imagem georreferenciada", () => {
        S.projeto.imagensGeo = imagensGeoLista().filter((x) => x.id !== rec.id);
      }, editorCtx);
      IMG_GEO_CACHE.delete(rec.id);
      if (S.imgGeoCalib && S.imgGeoCalib.id === rec.id) cancelarCalibracaoImagemGeo(true);
      renderImagensGeoUI(); draw();
    });
    top.append(chk, nome, btnCal, btnRem);
    const ctrl = document.createElement("div"); ctrl.className = "ep-imggeo-row-ctrl";
    const lbl = document.createElement("span"); lbl.textContent = "Opacidade";
    const range = document.createElement("input"); range.type = "range"; range.min = "0"; range.max = "100"; range.step = "1";
    range.value = String(Math.round((rec.opacidade == null ? 0.55 : Number(rec.opacidade)) * 100));
    const val = document.createElement("span"); val.textContent = range.value + "%";
    range.addEventListener("input", () => {
      rec.opacidade = Math.max(0, Math.min(1, Number(range.value) / 100));
      val.textContent = range.value + "%";
      S._imgGeoRev = (S._imgGeoRev || 0) + 1;
      agendarDraw();
    });
    ctrl.append(lbl, range, val);
    row.append(top, ctrl);
    listaBox.appendChild(row);
  }
}
function ligarEventosImagemGeo() {
  $("#epImgGeoAdd")?.addEventListener("click", () => { $("#epImgGeoFile")?.click(); });
  $("#epImgGeoFile")?.addEventListener("change", async (ev) => {
    const inp = ev.target; const f = inp.files && inp.files[0]; inp.value = "";
    if (f) await adicionarImagemGeoArquivo(f);
  });
  const cv = $("#epCanvas");
  if (cv) {
    cv.addEventListener("pointerdown", (ev) => {
      if (!S.imgGeoCalib) return;
      const tratado = aoClicarCalibracaoImagemGeo(ev);
      if (tratado) { ev.preventDefault(); ev.stopPropagation(); ev.stopImmediatePropagation(); }
    }, true);
  }
  window.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && S.imgGeoCalib) { ev.preventDefault(); cancelarCalibracaoImagemGeo(false); }
  }, true);
}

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
  for (const p of S.projeto.postes) for (const pos of posicoesPostes(p)) add(pos.x, pos.y);
  for (const t of S.projeto.trechos) {
    const pts = pontosTrecho(t);
    if (pts) { add(pts[0][0], pts[0][1]); add(pts[1][0], pts[1][1]); }
  }
  if (!Number.isFinite(minx)) return null;
  return { minx, maxx, miny, maxy };
}

function fitView() {
  S._vistaInterageAte = 0;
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

function arredondar(v, casas) {
  const k = Math.pow(10, casas || 2);
  const r = Math.round((Number(v) || 0) * k) / k;
  return Number.isFinite(r) ? r : 0;
}
function boundsConteudoModelo() {
  if (!S.projeto) return null;
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  const add = (x, y) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (x < x1) x1 = x; if (x > x2) x2 = x;
    if (y < y1) y1 = y; if (y > y2) y2 = y;
  };
  const bp = boundsProjeto();
  if (bp) { add(bp.minx, bp.miny); add(bp.maxx, bp.maxy); }
  for (const p of S.projeto.postes || []) for (const pos of posicoesPostes(p)) add(pos.x, pos.y);
  for (const ent of S.projeto.desenho || []) {
    const b = bboxEntidadeMundo(ent);
    if (b) { add(b.x1, b.y1); add(b.x2, b.y2); }
  }
  for (const tx of S.projeto.textos || []) {
    const bx = caixaTexto(tx);
    for (const q of [[bx.x0, bx.y0], [bx.x1, bx.y0], [bx.x1, bx.y1], [bx.x0, bx.y1]]) {
      const w = localParaMundo(tx, q[0], q[1]);
      add(w[0], w[1]);
    }
  }
  if (!Number.isFinite(x1)) return null;
  return { x1, y1, x2, y2 };
}
function vistaEnquadradaModelo(larguraPapel, alturaPapel, margem) {
  const marg = Number(margem) > 0 ? Number(margem) : 1.1;
  const w = Number(larguraPapel), h = Number(alturaPapel);
  const aspect = w > 1e-9 && h > 1e-9 ? w / h : 1;
  const b = boundsConteudoModelo();
  if (!b) return { cx: 0, cy: 0, alturaModelo: Math.max(0.01, arredondar(h || 1, 4)) };
  const bw = Math.max(1e-3, b.x2 - b.x1), bh = Math.max(1e-3, b.y2 - b.y1);
  const alt = Math.max(bh, bw / Math.max(1e-6, aspect)) * marg;
  return {
    cx: arredondar((b.x1 + b.x2) / 2, 4),
    cy: arredondar((b.y1 + b.y2) / 2, 4),
    alturaModelo: Math.max(0.01, arredondar(alt, 4)),
  };
}
function enquadrarViewportNoModelo(pr) {
  if (!pr || pr.t !== "viewport") return;
  const v = vistaEnquadradaModelo(pr.w, pr.h, 1.1);
  pr.cx = v.cx; pr.cy = v.cy; pr.alturaModelo = v.alturaModelo;
}
function criarEntidadeViewport(x1, y1, x2, y2) {
  const minx = Math.min(x1, x2), maxx = Math.max(x1, x2);
  const miny = Math.min(y1, y2), maxy = Math.max(y1, y2);
  const w = Math.max(0.01, arredondar(maxx - minx, 3));
  const h = Math.max(0.01, arredondar(maxy - miny, 3));
  const v = vistaEnquadradaModelo(w, h, 1.1);
  return {
    tipo: "VIEWPORT", camada: "VIEWPORTS", bloco: "", insercao: null,
    papel: "VIEWPORT", elemento: "VIEWPORT", guid: "", idXdata: "",
    prims: [{
      t: "viewport", x: arredondar((minx + maxx) / 2, 3), y: arredondar((miny + maxy) / 2, 3),
      w, h, cx: v.cx, cy: v.cy, alturaModelo: v.alturaModelo, vpId: 1, ligado: true, aci: 7,
    }],
  };
}
function entidadeTemViewport(ent) {
  return !!(ent && (ent.prims || []).some((p) => p && p.t === "viewport"));
}
function retanguloViewportTela(pr) {
  const a = w2s(pr.x - pr.w / 2, pr.y + pr.h / 2);
  const b = w2s(pr.x + pr.w / 2, pr.y - pr.h / 2);
  return {
    x1: Math.min(a[0], b[0]), y1: Math.min(a[1], b[1]),
    x2: Math.max(a[0], b[0]), y2: Math.max(a[1], b[1]),
  };
}
function viewportAtivoInfo() {
  const ed = S.editor;
  const va = ed && ed.viewportAtivo;
  if (!va) return null;
  const arr = listaDesenhoAtiva() || [];
  const ent = arr[va.entIdx];
  if (!ent) { ed.viewportAtivo = null; return null; }
  let primIdx = Number.isInteger(va.primIdx) ? va.primIdx : -1;
  let pr = primIdx >= 0 ? ent.prims && ent.prims[primIdx] : null;
  if (!pr || pr.t !== "viewport") {
    pr = (ent.prims || []).find((p) => p && p.t === "viewport") || null;
    primIdx = pr ? ent.prims.indexOf(pr) : -1;
  }
  if (!pr) { ed.viewportAtivo = null; return null; }
  return { ed, va, ent, pr, entIdx: va.entIdx, primIdx };
}
function viewportAtivoEm(mx, my) {
  const info = viewportAtivoInfo();
  if (!info) return null;
  const r = retanguloViewportTela(info.pr);
  return mx >= r.x1 && mx <= r.x2 && my >= r.y1 && my <= r.y2 ? info : null;
}
function sairViewportAtivo() {
  const ed = S.editor;
  if (!ed) return;
  ed.viewportAtivo = null;
  ed.arrastandoVp = null;
  const cv = $("#epCanvas");
  if (cv && !S.rot.ativo) cv.style.cursor = cursorFerramenta();
  renderSelectionBar();
  draw();
}
function ativarViewport(entIdx, primIdx) {
  const ed = S.editor;
  const atual = ed.viewportAtivo && ed.viewportAtivo.entIdx === entIdx;
  if (atual) { sairViewportAtivo(); return; }
  ed.viewportAtivo = { entIdx, primIdx };
  ed.arrastandoVp = null;
  ed.selecionados = new Set();
  ed.textoSelecionado = null;
  ed.cercaSel = [entIdx];
  ed.dxfSel = { escopo: "desenho", entIdx };
  S.selecionado = null;
  selecionarAbaSidebar("detalhes");
  atualizarSelecaoListas(); renderDetalhes();
  const cv = $("#epCanvas"); if (cv) cv.style.cursor = "grab";
  renderSelectionBar();
  draw();
}
function zoomViewportEm(info, fator, mx, my) {
  if (!info || !info.pr) return;
  const vp = info.pr;
  const w = Number(vp.w), h = Number(vp.h);
  const altura0 = Number(vp.alturaModelo) > 1e-9 ? Number(vp.alturaModelo) : h;
  if (!(w > 1e-9) || !(h > 1e-9) || !(altura0 > 1e-9)) return;
  const centro = w2s(vp.x, vp.y);
  const esc = S.view.scale * (h / altura0);
  if (!(esc > 1e-12)) return;
  const modelX = (mx - centro[0]) / esc + (Number(vp.cx) || 0);
  const modelY = (centro[1] - my) / esc + (Number(vp.cy) || 0);
  const novaAltura = Math.max(0.01, Math.min(1e8, altura0 / Math.max(1e-6, Number(fator) || 1)));
  const esc2 = S.view.scale * (h / novaAltura);
  vp.alturaModelo = Math.round(novaAltura * 10000) / 10000;
  vp.cx = Math.round((modelX - (mx - centro[0]) / esc2) * 10000) / 10000;
  vp.cy = Math.round((modelY - (centro[1] - my) / esc2) * 10000) / 10000;
  if (S.projeto) S.projeto._desenhoRev = (S.projeto._desenhoRev || 0) + 1;
  if ($("#epHud")) {
    const den = Math.round((1 / (h / vp.alturaModelo)) * 1000) / 1000;
    $("#epHud").textContent = `Viewport ativo: zoom 1:${den} — arraste para mover a vista — duplo clique/Esc sai`;
  }
  agendarDraw();
}

function zoomEm(fator, mx, my, interativo) {
  if (!S.canvas.w) return;
  const w = s2w(mx, my);
  const sc = Math.max(1e-5, Math.min(200, S.view.scale * fator));
  S.view.scale = sc;
  S.view.ox = mx - w[0] * sc;
  S.view.oy = my + w[1] * sc;
  S._vistaInterageAte = interativo ? (Date.now() + 180) : 0;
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
/* Paleta de destaque do NeoCAD alinhada ao tema neutro do NeoGrid. */
function corDestaqueCanvas() { return fundoClaro() ? "#1f1f23" : "#d9d9de"; }
function corFundoCanvas(cl) { return (cl != null ? cl : fundoClaro()) ? "#f3f3f4" : "#0b0b0d"; }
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
const LT_PAT_CACHE = new WeakMap();
function padraoLinetypePx(pr) {
  const def = ltDefinicao(pr && pr.lt);
  if (!def || !def.pattern || !def.pattern.length) return null;
  const ltS = Number(pr.ltS) || 1;
  const cacheKey = ltS + "|" + S.view.scale;
  let mapa = LT_PAT_CACHE.get(def);
  if (!mapa) { mapa = new Map(); LT_PAT_CACHE.set(def, mapa); }
  if (mapa.has(cacheKey)) return mapa.get(cacheKey);
  const fator = ltS * S.view.scale;
  let toks = [];
  for (const v of def.pattern) {
    if (Math.abs(v) < 1e-9) { if (def.complex) toks.push({ k: "mark", len: 0 }); continue; }
    const len = Math.abs(v) * fator;
    if (len <= 0) continue;
    toks.push({ k: v > 0 ? "on" : "off", len });
  }
  if (!toks.length) { mapa.set(cacheKey, null); return null; }
  let total = toks.reduce((acc, t) => acc + t.len, 0);
  let res;
  if (total < 2.2) {
    // muito afastado: mantem a leitura do tracejado sem os marcadores
    res = { toks: [{ k: "on", len: 4 }, { k: "off", len: 3 }], dash: [4, 3], marker: null, markerPx: 0 };
  } else {
    res = {
      toks,
      dash: toks.filter((t) => t.k !== "mark").map((t) => t.len),
      marker: def.complex ? (def.marker || "X") : null,
      markerPx: (def.markerScale || 0.25) * ltS * S.view.scale,
    };
  }
  if (mapa.size > 64) mapa.clear();
  mapa.set(cacheKey, res);
  return res;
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
function desenharHatchPrim(ctx, pr, cor, lw, proj) {
  const loops = pr.loops || [];
  if (!loops.length) return;
  if (!proj && pr.solid) {
    const sc = S.view.scale, ox = S.view.ox, oy = S.view.oy;
    ctx.beginPath();
    for (const loop of loops) {
      if (!loop.length) continue;
      ctx.moveTo(ox + loop[0][0] * sc, oy - loop[0][1] * sc);
      for (let i = 1; i < loop.length; i++) ctx.lineTo(ox + loop[i][0] * sc, oy - loop[i][1] * sc);
      ctx.closePath();
    }
    ctx.fillStyle = cor;
    ctx.globalAlpha = 0.92;
    ctx.fill("evenodd");
    ctx.globalAlpha = 1;
    return;
  }
  const mapa = proj || w2s;
  ctx.save();
  ctx.beginPath();
  for (const loop of loops) {
    if (!loop.length) continue;
    const p0 = mapa(loop[0][0], loop[0][1]);
    ctx.moveTo(p0[0], p0[1]);
    for (let i = 1; i < loop.length; i++) {
      const p = mapa(loop[i][0], loop[i][1]);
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
      const a = mapa(px - dx * diag, py - dy * diag);
      const b = mapa(px + dx * diag, py + dy * diag);
      ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function geometriaBlocoPoste(p) {
  if (!S.projeto) return null;
  const resolvido = resolverBlocoPoste(p, p && p.operacao);
  if (resolvido && resolvido.prims && resolvido.prims.length) return resolvido;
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

/* Caixa (em pixels de tela) que cobre todo o simbolo do bloco do poste,
   inclusive rotacao e o fator k de tamanho minimo. Usada para que qualquer
   parte do bloco seja clicavel, nao apenas o centro. */
function caixaTelaBloco(bloco, p, k, escX, escY) {
  const bb = (bloco && bloco.bbox) || [-2, -1.75, 2, 1.75];
  const rot = ((p.rotacao || 0) * Math.PI) / 180;
  const cos = Math.cos(rot), sin = Math.sin(rot);
  const sx = (Number(escX) || 1) * (Number(k) || 1);
  const sy = (Number(escY) || 1) * (Number(k) || 1);
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const [bx, by] of [[bb[0], bb[1]], [bb[0], bb[3]], [bb[2], bb[1]], [bb[2], bb[3]]]) {
    const lx = bx * sx, ly = by * sy;
    const wx = p.x + lx * cos - ly * sin;
    const wy = p.y + lx * sin + ly * cos;
    const sp = w2s(wx, wy);
    if (sp[0] < x1) x1 = sp[0];
    if (sp[1] < y1) y1 = sp[1];
    if (sp[0] > x2) x2 = sp[0];
    if (sp[1] > y2) y2 = sp[1];
  }
  return { x1, y1, x2, y2 };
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
    } else if (pr.t === "hatch") {
      desenharHatchPrim(ctx, pr, cor, largura, (x, y) => [x, y]);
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
  const picksExtras = [];
  const posicoes = posicoesPostes(p);
  if (S.view.scale < 0.05 && !sel && !hov) {
    const r = S.view.scale < 0.02 ? 1.2 : 2.2;
    ctx.save();
    ctx.fillStyle = p.operacao === "Remover" ? "#ff8a8a" : corAdaptativa(7);
    for (const pos of posicoes) {
      const [px, py] = w2s(pos.x, pos.y);
      ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill();
      S.picks.postes.push({ numero: p.numero, x: px, y: py, r: Math.max(5, r + 3) });
    }
    ctx.beginPath(); ctx.arc(sx, sy, Math.max(1, r * 0.55), 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    S.picks.postes.push({ numero: p.numero, x: sx, y: sy, r: Math.max(5, r + 3) });
    return;
  }
  const coordRem = coordenadaPosteRemovida(p);
  const livreHover = (papel) => !!(S.hover && S.hover.tipo === "posteLivre"
    && S.hover.numero === p.numero && (S.hover.papel || "removido") === papel);
  const livreDrag = (papel) => !!(S.editor.arrastandoRemovido && S.editor.arrastandoRemovido.numero === p.numero
    && (S.editor.arrastandoRemovido.papel || "removido") === papel);
  // Sempre o bloco oficial (CadSuite ou o do usuario que o substitui).
  const bloco = geometriaBlocoPoste(p);
  const escBloco = bloco && bloco.escalaPadrao ? normalizarEscalaBloco(bloco.escalaPadrao) : 1;
  const escBaseX = Number(p.escalaX) || 1, escBaseY = Number(p.escalaY) || 1;
  const escX = escBaseX * escBloco, escY = escBaseY * escBloco;
  const bb = (bloco && bloco.bbox) || [-2, -1.75, 2, 1.75];
  const temBloco = !!(bloco && bloco.prims && bloco.prims.length);
  const posInstBase = posicaoPosteInstalado(p) || [p.x, p.y];
  const deltaLivre = [posInstBase[0] - p.x, posInstBase[1] - p.y];
  const posPrincipal = {
    x: posicoes[0].x + deltaLivre[0], y: posicoes[0].y + deltaLivre[1],
    rot: p.rotacao || 0, indice: 0,
  };
  let k = 1;
  if (temBloco) {
    k = fatorKBloco(bloco, escX, escY, 11);
    const [sxI, syI] = w2s(posPrincipal.x, posPrincipal.y);
    const instLivre = coordRem;
    const hovL = instLivre && livreHover("instalado");
    const dragL = instLivre && livreDrag("instalado");
    const hl = instLivre ? (dragL ? "#ffe066" : (hovL ? "#cfe9ff" : null))
      : (sel ? "#ffe066" : (hov ? "#cfe9ff" : null));
    const sh = instLivre ? (dragL || hovL) : (sel || hov);
    desenharBloco(ctx, bloco, posPrincipal.x, posPrincipal.y, posPrincipal.rot, escX, escY, {
      k, highlight: hl, shadow: sh,
      shadowColor: instLivre ? (dragL ? "#ffe066" : "#8fd3ff") : (sel ? "#ffe066" : "#8fd3ff"),
      shadowBlur: instLivre ? (dragL ? 14 : 8) : (sel ? 14 : 8),
    });
    if (instLivre) {
      const rInst = Math.max(5, Math.max(Math.abs(bb[0]), Math.abs(bb[1]), Math.abs(bb[2]), Math.abs(bb[3]))
        * S.view.scale * k * Math.max(Math.abs(escX), Math.abs(escY)));
      if (S.picks && S.picks.removidos) S.picks.removidos.push({
        numero: p.numero, papel: "instalado", x: sxI, y: syI,
        r: Math.min(22, Math.max(10, rInst + 3)),
        hit: caixaTelaBloco(bloco, { x: posPrincipal.x, y: posPrincipal.y, rotacao: posPrincipal.rot }, k, escX, escY),
      });
    }
    // Postes adicionais do mesmo ponto: cada um com posicao e rotacao proprias.
    const posExtras = posicoes.slice(1);
    const rE = Math.max(5, Math.max(Math.abs(bb[0]), Math.abs(bb[1]), Math.abs(bb[2]), Math.abs(bb[3]))
      * S.view.scale * k * Math.max(Math.abs(escX), Math.abs(escY)));
    for (const pos of posExtras) {
      const ex = { x: pos.x + deltaLivre[0], y: pos.y + deltaLivre[1], rot: pos.rot };
      const [sxE, syE] = w2s(ex.x, ex.y);
      desenharBloco(ctx, bloco, ex.x, ex.y, ex.rot, escX, escY, {
        k, highlight: sel ? "#ffe066" : (hov ? "#cfe9ff" : null), shadow: sel || hov,
        shadowColor: sel ? "#ffe066" : "#8fd3ff", shadowBlur: sel ? 14 : 8,
      });
      picksExtras.push({
        numero: p.numero, x: sxE, y: syE,
        r: Math.min(22, Math.max(10, rE + 3)),
        hit: caixaTelaBloco(bloco, { x: ex.x, y: ex.y, rotacao: ex.rot }, k, escX, escY),
      });
    }
  }
  // Automacao por codigo de estrutura: familia + sufixo por operacao
  // (PR_I / PR_E / PR_R) ou simbolo solto, com os blocos do usuario.
  const blocosEstr = blocosEstruturaPoste(p);
  for (const item of blocosEstr) {
    const sb = item && item.bloco;
    if (!sb || !sb.prims || !sb.prims.length) continue;
    const escE = normalizarEscalaBloco(sb.escalaPadrao);
    const tw = transformEstruturaMundo(p, item);
    const selEst = !!(S.selecionado && S.selecionado.tipo === "estrutura"
      && S.selecionado.numero === p.numero && S.selecionado.chave === item.chave);
    const hovEst = !!(S.hover && S.hover.tipo === "estrutura"
      && S.hover.numero === p.numero && S.hover.chave === item.chave);
    desenharBloco(ctx, sb, tw.x, tw.y, tw.rot, escE, escE, {
      highlight: selEst ? "#ffe066" : (hovEst ? "#cfe9ff" : (sel ? "#ffe066" : (hov ? "#cfe9ff" : null))),
      shadow: selEst || hovEst || sel || hov,
      shadowColor: selEst ? "#ffe066" : (hovEst ? "#8fd3ff" : (sel ? "#ffe066" : "#8fd3ff")),
      shadowBlur: selEst || sel ? 14 : 8,
    });
    const [sxE, syE] = w2s(tw.x, tw.y);
    if (S.picks && S.picks.estruturas) S.picks.estruturas.push({
      numero: p.numero, chave: item.chave, codigo: item.codigo,
      x: sxE, y: syE, bloco: sb, wx: tw.x, wy: tw.y, rot: tw.rot, escX: escE, escY: escE,
    });
  }
  let br = null, temRemovido = false, escXRem = escX, escYRem = escY, kRem = k;
  if (p.operacao === "Substituir" && p.blocoRemovidoCadsuite) {
    br = resolverBlocoPoste(p, "Remover") || (S.projeto.blocosCadsuite || {})[p.blocoRemovidoCadsuite];
    if (br && br.prims && br.prims.length) {
      temRemovido = true;
      const escRem = br.escalaPadrao ? normalizarEscalaBloco(br.escalaPadrao) : 1;
      escXRem = escBaseX * escRem; escYRem = escBaseY * escRem;
      const remPos = posicaoPosteRemovido(p) || [p.x, p.y];
      const remLivre = !coordRem;
      const hovR = remLivre && livreHover("removido");
      const dragR = remLivre && livreDrag("removido");
      kRem = fatorKBloco(br, escXRem, escYRem, 11);
      const hl = remLivre ? (dragR ? "#ffe066" : (hovR ? "#cfe9ff" : null))
        : (sel ? "#ffe066" : (hov ? "#cfe9ff" : null));
      const sh = remLivre ? (dragR || hovR) : (sel || hov);
      desenharBloco(ctx, br, remPos[0], remPos[1], p.rotacao || 0, escXRem, escYRem, {
        k: kRem, highlight: hl, shadow: sh,
        shadowColor: remLivre ? (dragR ? "#ffe066" : "#8fd3ff") : (sel ? "#ffe066" : "#8fd3ff"),
        shadowBlur: remLivre ? (dragR ? 14 : 8) : (sel ? 14 : 8),
      });
      if (remLivre && S.picks && S.picks.removidos) {
        const [sxRem, syRem] = w2s(remPos[0], remPos[1]);
        const rb = (br.bbox || [-2, -1.75, 2, 1.75]);
        const rRem = Math.max(5, Math.max(Math.abs(rb[0]), Math.abs(rb[1]), Math.abs(rb[2]), Math.abs(rb[3]))
          * S.view.scale * kRem * Math.max(Math.abs(escXRem), Math.abs(escYRem)));
        S.picks.removidos.push({
          numero: p.numero, papel: "removido", x: sxRem, y: syRem,
          r: Math.min(22, Math.max(10, rRem + 3)),
          hit: caixaTelaBloco(br, { x: remPos[0], y: remPos[1], rotacao: p.rotacao || 0 }, kRem, escXRem, escYRem),
        });
      }
    }
  }
  // Ponto de coordenada (ponto preto) sempre no centro do bloco que ocupa a
  // coordenada: instalando por padrao, removendo depois de trocar.
  const coordBloco = coordRem && temRemovido ? br : bloco;
  const coordTemBloco = coordRem ? temRemovido : temBloco;
  if (coordTemBloco) {
    const dk = coordRem ? kRem : k;
    const dxs = coordRem ? escXRem : escX, dys = coordRem ? escYRem : escY;
    const dotR = Math.max(1.1, 0.3346 * S.view.scale * dk * Math.max(Math.abs(dxs), Math.abs(dys)));
    ctx.save();
    ctx.fillStyle = sel ? "#ffe066" : corAdaptativa(7);
    ctx.beginPath();
    ctx.arc(sx, sy, Math.min(6, dotR), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  if (!temBloco) {
    const r = sel ? 7 : 5;
    ctx.save();
    if (sel || hov) { ctx.shadowColor = sel ? "#ffe066" : "#8fd3ff"; ctx.shadowBlur = 12; }
    ctx.strokeStyle = sel ? "#ffe066" : corAdaptativa(7);
    ctx.lineWidth = 1.6;
    ctx.setLineDash([2.5, 2]);
    for (const pos of posicoes) {
      const [px, py] = w2s(pos.x + deltaLivre[0], pos.y + deltaLivre[1]);
      ctx.beginPath(); ctx.arc(px, py, r + 2.5, 0, Math.PI * 2); ctx.stroke();
      if (!pos.principal) picksExtras.push({ numero: p.numero, x: px, y: py, r: Math.max(5, r + 3) });
    }
    const [pcx, pcy] = w2s(posPrincipal.x, posPrincipal.y);
    if (Math.hypot(pcx - sx, pcy - sy) > 1) picksExtras.push({ numero: p.numero, x: pcx, y: pcy, r: Math.max(5, r + 3) });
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
  const coordBb = (coordBloco && coordBloco.bbox) || bb;
  const coordK = coordRem ? kRem : k;
  const coordEscX = coordRem ? escXRem : escX;
  const coordEscY = coordRem ? escYRem : escY;
  const raioPx = Math.max(5, Math.max(Math.abs(coordBb[0]), Math.abs(coordBb[1]), Math.abs(coordBb[2]), Math.abs(coordBb[3]))
    * S.view.scale * coordK * Math.max(Math.abs(coordEscX), Math.abs(coordEscY)));
  const pickPoste = { numero: p.numero, x: sx, y: sy, r: Math.min(22, Math.max(10, raioPx + 3)) };
  if (coordTemBloco) {
    const hitPos = coordRem ? (posicaoPosteRemovido(p) || [p.x, p.y]) : [posPrincipal.x, posPrincipal.y];
    pickPoste.hit = caixaTelaBloco(coordBloco, { x: hitPos[0], y: hitPos[1], rotacao: coordRem ? (p.rotacao || 0) : posPrincipal.rot }, coordK, coordEscX, coordEscY);
  }
  S.picks.postes.push(pickPoste);
  for (const pk of picksExtras) S.picks.postes.push(pk);
  if (!p.anotacaoOriginal) desenharAnotacaoPostePadrao(ctx, p, bloco, sel, hov);
}

function _baseNorm(s) {
  return String(s || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
}
function _baseBlocoPoste(mapa, tipo) {
  const t = _baseNorm(tipo);
  const nome = /CIRC|RETANG|^R(\b|$)/.test(t)
    ? "POSTE_R_E"
    : /FIB|FV/.test(t) ? "POSTE_FV_E" : "POSTE_DT_E";
  const pegar = (n) => {
    if (!mapa) return null;
    if (mapa[n]) return mapa[n];
    const key = Object.keys(mapa).find((k) => String(k).toUpperCase() === n);
    return key ? mapa[key] : null;
  };
  return pegar(nome) || pegar("POSTE_DT_E") || pegar("POSTE_DT_I");
}
function _baseLinhasPoste(b, cfg) {
  return linhasRotuloPosteBase(b, cfg || normalizarRotulosBase(S.mapa.baseCampos));
}
function _baseLinhasInst(e, cfg) {
  return linhasRotuloInstBase(e, cfg || normalizarRotulosBase(S.mapa.baseCampos));
}
function camposRotulosBaseDoDOM() {
  const cfg = { postes: [], inst: [] };
  $$("#epBaseRotulosPop [data-base-campo]").forEach((cb) => {
    if (!cb.checked) return;
    const grupo = cb.dataset.baseCampo;
    if ((grupo === "postes" || grupo === "inst") && !cfg[grupo].includes(cb.value)) cfg[grupo].push(cb.value);
  });
  return normalizarRotulosBase(cfg);
}
function atualizarRotulosBaseUI() {
  const cfg = normalizarRotulosBase(S.mapa.baseCampos);
  $$("#epBaseRotulosPop [data-base-campo]").forEach((cb) => {
    const grupo = cb.dataset.baseCampo;
    cb.checked = !!(cfg[grupo] && cfg[grupo].includes(cb.value));
  });
  const master = $("#epBaseRotulos");
  if (master) master.checked = S.mapa.baseRotulos !== false;
  const btn = $("#epBtnBaseRotulos");
  if (btn) btn.classList.toggle("is-off", S.mapa.baseRotulos === false);
  const pop = $("#epBaseRotulosPop");
  if (btn) btn.setAttribute("aria-expanded", pop && !pop.hidden ? "true" : "false");
}
function salvarMapaPreferencias() {
  try { localStorage.setItem(LS.mapa, JSON.stringify(S.mapa)); } catch (e) { /* */ }
}
function atualizarEstadoMapaMenu() {
  const dot = $("#epMapStateDot");
  if (!dot) return;
  const temBaseCapturada = !!(S.projeto && S.projeto.baseCapturada);
  const ativo = !!(S.mapa.on || S.mapa.baseOn || (temBaseCapturada && S.mapa.baseCapOn !== false));
  dot.classList.toggle("on", ativo);
}
function fecharMenuMapa() {
  const pop = $("#epMapControls");
  const btn = $("#epBtnMapMenu");
  if (pop) pop.hidden = true;
  if (btn) btn.setAttribute("aria-expanded", "false");
  const rot = $("#epBaseRotulosPop");
  if (rot) rot.hidden = true;
  try { atualizarRotulosBaseUI(); } catch (e) { /* */ }
}
function _baseIconeEquipamento(ctx, sx, sy, kind, angulo, cor, contorno) {
  ctx.save();
  ctx.translate(sx, sy);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.fillStyle = cor;
  ctx.strokeStyle = contorno;
  const k = kind || "pt";
  if (k === "rel") {
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-6.5, -6.5, 13, 13, 2.5); else ctx.rect(-6.5, -6.5, 13, 13);
    ctx.fill(); ctx.stroke();
    ctx.strokeStyle = "#1e1b3a"; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(-3, 0); ctx.lineTo(3, 0); ctx.moveTo(0, -3); ctx.lineTo(0, 3); ctx.stroke();
  } else if (k === "trafo") {
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(8, 7); ctx.lineTo(-8, 7); ctx.closePath();
    ctx.fill(); ctx.stroke();
  } else if (k === "chave") {
    ctx.rotate(-((Number(angulo) || 0) * Math.PI) / 180);
    ctx.lineWidth = 5.4; ctx.strokeStyle = contorno;
    ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(8, 0); ctx.stroke();
    ctx.lineWidth = 2.8; ctx.strokeStyle = cor;
    ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(8, 0); ctx.stroke();
  } else {
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(0, 0, 5.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}
function _baseDesenharRotulo(ctx, linhas, sx, sy, cor, corHalo, anchor, ocupados, c) {
  const lines = (linhas || []).filter(Boolean);
  if (!lines.length) return null;
  const lineH = 12.5, pad = 1;
  ctx.save();
  ctx.font = "600 11px " + FONT_UI;
  let wMax = 0;
  for (const l of lines) wMax = Math.max(wMax, ctx.measureText(l).width);
  const w = Math.ceil(wMax) + pad * 2;
  const h = Math.ceil(lines.length * lineH) + pad * 2;
  const gap = 8;
  const cands = anchor === "left"
    ? [
      [sx - gap - w, sy - h / 2],
      [sx - gap - w, sy - h * 1.5 - 5],
      [sx - gap - w, sy + h * 0.5 + 5],
      [sx - gap - w, sy - h * 2.5 - 10],
      [sx - gap - w, sy + h * 1.5 + 10],
      [sx + gap, sy - h / 2],
      [sx - w / 2, sy - h - 9],
      [sx - w / 2, sy + 9],
    ]
    : [
      [sx + gap, sy - h / 2],
      [sx + gap, sy - h * 1.5 - 5],
      [sx + gap, sy + h * 0.5 + 5],
      [sx - gap - w, sy - h / 2],
      [sx - w / 2, sy - h - 11],
      [sx - w / 2, sy + 11],
    ];
  let chosen = null;
  for (const [rawX, rawY] of cands) {
    const x = Math.max(2, Math.min(c.w - w - 2, rawX));
    const y = Math.max(2, Math.min(c.h - h - 2, rawY));
    const box = { x1: x, y1: y, x2: x + w, y2: y + h };
    if (!ocupados.some((o) => box.x1 < o.x2 && box.x2 > o.x1 && box.y1 < o.y2 && box.y2 > o.y1)) {
      chosen = { x, y, box };
      break;
    }
  }
  if (!chosen) { ctx.restore(); return null; }
  ocupados.push(chosen.box);
  ctx.globalAlpha = 1;
  ctx.font = "600 11px " + FONT_UI;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  const tx = chosen.x + pad;
  for (let i = 0; i < lines.length; i++) {
    const ty = chosen.y + pad + lineH * (i + 0.5);
    ctx.lineWidth = 3;
    ctx.strokeStyle = corHalo;
    ctx.strokeText(lines[i], tx, ty);
    ctx.fillStyle = cor;
    ctx.fillText(lines[i], tx, ty);
  }
  ctx.restore();
  return chosen.box;
}
function baseOperacionalVisivel() {
  return !!(S.mapa.baseOn && S.base && !layoutAtivo());
}
function baseCapturadaVisivel() {
  const bc = S.projeto && S.projeto.baseCapturada;
  return !!(bc && bc.dados && S.mapa.baseCapOn !== false && !layoutAtivo());
}
function baseVisivelNoMapa() {
  return baseOperacionalVisivel() || baseCapturadaVisivel();
}
function _desenharVistaBaseFundo(ctx, vista, alpha, c, cl) {
  const drawRede = (linhas, cor, lw) => {
    if (!linhas || !linhas.length) return;
    ctx.strokeStyle = cor;
    ctx.lineWidth = lw || 1.4;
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
  const strokeAlpha = Math.min(1, alpha + 0.25);
  ctx.save();
  ctx.globalAlpha = strokeAlpha;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  drawRede(vista.mt, "#fb7185", 1.6);
  drawRede(vista.bt, "#2dd4bf", 1.35);
  const mapaBlocos = (S.projeto && S.projeto.blocosCadsuite) || mapaBlocosEfetivo();
  const postesVisiveis = [], instVisiveis = [];
  for (const ent of vista.postes || []) {
    const b = ent.item;
    const [sx, sy] = w2s(ent.x, ent.y);
    if (sx < -24 || sx > c.w + 24 || sy < -24 || sy > c.h + 24) continue;
    const bloco = _baseBlocoPoste(mapaBlocos, b.tipo);
    const angulo = Number(ent.angulo) || 0;
    let box = null;
    if (bloco && bloco.prims && bloco.prims.length) {
      const esc = bloco.escalaPadrao ? normalizarEscalaBloco(bloco.escalaPadrao) : 1;
      const k = fatorKBloco(bloco, esc, esc, 12);
      ctx.save();
      ctx.globalAlpha = strokeAlpha;
      desenharBloco(ctx, bloco, ent.x, ent.y, angulo, esc, esc, {
        k, highlight: cl ? "#b45309" : "#fbbf24",
      });
      ctx.restore();
      box = caixaTelaBloco(bloco, { x: ent.x, y: ent.y, rotacao: angulo }, k, esc, esc);
    } else {
      ctx.save();
      ctx.globalAlpha = strokeAlpha;
      ctx.translate(sx, sy);
      ctx.rotate(-(angulo * Math.PI) / 180);
      ctx.fillStyle = cl ? "#b45309" : "#fbbf24";
      ctx.strokeStyle = cl ? "rgba(0,0,0,.55)" : "rgba(8,20,28,.85)";
      ctx.lineWidth = 1;
      ctx.fillRect(-3.5, -2, 7, 4);
      ctx.strokeRect(-3.5, -2, 7, 4);
      ctx.restore();
      box = { x1: sx - 9, y1: sy - 9, x2: sx + 9, y2: sy + 9 };
    }
    const pick = {
      item: b, sx, sy, wx: ent.x, wy: ent.y, box, labelBox: null,
      origem: ent.origem, indice: ent.indice,
    };
    S._basePicks.postes.push(pick);
    postesVisiveis.push({ b, sx, sy, pick });
  }
  for (const ent of vista.inst || []) {
    const e = ent.item;
    const [sx, sy] = w2s(ent.x, ent.y);
    if (sx < -24 || sx > c.w + 24 || sy < -24 || sy > c.h + 24) continue;
    const cor = cl ? "#6d28d9" : "#a78bfa";
    const contorno = cl ? "rgba(255,255,255,.95)" : "rgba(8,20,28,.9)";
    ctx.save();
    ctx.globalAlpha = Math.min(1, alpha + 0.35);
    _baseIconeEquipamento(ctx, sx, sy, e.kind || "pt", ent.angulo, cor, contorno);
    ctx.restore();
    const pick = {
      item: e, sx, sy, wx: ent.x, wy: ent.y, r: 14, labelBox: null,
      origem: ent.origem, indice: ent.indice,
    };
    S._basePicks.inst.push(pick);
    instVisiveis.push({ e, sx, sy, pick });
  }
  if (S.mapa.baseRotulos !== false && S.view.scale >= 0.65) {
    ctx.save();
    ctx.globalAlpha = 1;
    const ocupados = [];
    let rotulos = 0;
    const maxRotulos = 450;
    const camposRot = normalizarRotulosBase(S.mapa.baseCampos);
    const corInst = cl ? "#4c1d95" : "#f1f5f9";
    const haloInst = cl ? "rgba(255,255,255,.92)" : "rgba(3,8,12,.92)";
    const corPoste = cl ? "#92400e" : "#ffe08a";
    const haloPoste = cl ? "rgba(255,255,255,.92)" : "rgba(3,8,12,.92)";
    for (const { e, sx, sy, pick } of instVisiveis) {
      if (rotulos >= maxRotulos) break;
      const box = _baseDesenharRotulo(ctx, _baseLinhasInst(e, camposRot), sx, sy, corInst, haloInst, "left", ocupados, c);
      if (box) { pick.labelBox = box; rotulos++; }
    }
    for (const { b, sx, sy, pick } of postesVisiveis) {
      if (rotulos >= maxRotulos) break;
      const box = _baseDesenharRotulo(ctx, _baseLinhasPoste(b, camposRot), sx, sy, corPoste, haloPoste, "right", ocupados, c);
      if (box) { pick.labelBox = box; rotulos++; }
    }
    ctx.restore();
  }
  ctx.restore();
}
function desenharBaseFundo(ctx) {
  S._basePicks = { postes: [], inst: [] };
  if (layoutAtivo()) return;
  const c = S.canvas;
  const alpha = Math.max(0, Math.min(1, (S.mapa.baseOpacidade ?? 55) / 100));
  if (alpha <= 0.01) return;
  const cl = fundoClaro();
  if (baseOperacionalVisivel()) {
    const vista = {
      postes: (S.base.postes || []).map((b, i) => ({
        item: b, x: b.x, y: b.y, angulo: Number(b.angulo) || 0, indice: i, origem: "operacional",
      })),
      inst: (S.base.inst || []).map((e, i) => ({
        item: e, x: e.x, y: e.y, angulo: Number(e.angulo) || 0, indice: i, origem: "operacional",
      })),
      bt: S.base.bt || [],
      mt: S.base.mt || [],
    };
    _desenharVistaBaseFundo(ctx, vista, alpha, c, cl);
  }
  if (baseCapturadaVisivel()) {
    const vista = vistaMundoBaseCapturada(S.projeto.baseCapturada);
    if (vista) _desenharVistaBaseFundo(ctx, vista, alpha, c, cl);
  }
}

function itensBaseNoPonto(sx, sy) {
  if (layoutAtivo()) return [];
  const picks = S._basePicks || { postes: [], inst: [] };
  const dentro = (box) => !!box && sx >= box.x1 && sx <= box.x2 && sy >= box.y1 && sy <= box.y2;
  const acerta = (p, raio) => {
    if (dentro(p.labelBox)) return true;
    if (dentro(p.box)) return true;
    return Math.hypot((p.sx || 0) - sx, (p.sy || 0) - sy) <= raio;
  };
  const out = [];
  let melhorInst = null, melhorDI = Infinity;
  for (const p of picks.inst || []) {
    if (!acerta(p, 15)) continue;
    const d = Math.hypot((p.sx || 0) - sx, (p.sy || 0) - sy);
    if (d < melhorDI) { melhorDI = d; melhorInst = p; }
  }
  let melhorPoste = null, melhorDP = Infinity;
  for (const p of picks.postes || []) {
    if (!acerta(p, 18)) continue;
    const d = Math.hypot((p.sx || 0) - sx, (p.sy || 0) - sy);
    if (d < melhorDP) { melhorDP = d; melhorPoste = p; }
  }
  if (melhorInst) out.push({
    tipo: "baseInst", item: melhorInst.item, sx: melhorInst.sx, sy: melhorInst.sy,
    wx: melhorInst.wx, wy: melhorInst.wy, labelBox: melhorInst.labelBox,
    origem: melhorInst.origem, indice: melhorInst.indice,
  });
  if (melhorPoste) out.push({
    tipo: "basePoste", item: melhorPoste.item, sx: melhorPoste.sx, sy: melhorPoste.sy,
    wx: melhorPoste.wx, wy: melhorPoste.wy, labelBox: melhorPoste.labelBox,
    origem: melhorPoste.origem, indice: melhorPoste.indice,
  });
  return out;
}
async function copiarTextoBase(valor, descricao) {
  const texto = String(valor == null ? "" : valor).trim();
  if (!texto) { toast.info("Base de fundo", `${descricao} não informado.`); return; }
  const ok = await copyText(texto);
  if (ok) toast.success("Copiado", `${descricao}: ${texto}`);
  else toast.error("Copiar", "Não foi possível copiar para a área de transferência.");
}
function desenharBaseHoverOverlay(ctx, cl) {
  if (!baseVisivelNoMapa() || layoutAtivo() || !S.baseHover) return;
  const item = S.baseHover.item;
  if (!item) return;
  let sx, sy;
  if (Number.isFinite(S.baseHover.wx) && Number.isFinite(S.baseHover.wy)) {
    [sx, sy] = w2s(S.baseHover.wx, S.baseHover.wy);
  } else {
    [sx, sy] = w2s(item.x, item.y);
  }
  const ehInst = S.baseHover.tipo === "baseInst";
  const cor = ehInst ? (cl ? "#6d28d9" : "#d8b4fe") : (cl ? "#b45309" : "#fde68a");
  ctx.save();
  ctx.strokeStyle = cor;
  ctx.lineWidth = 2;
  ctx.setLineDash([5, 3]);
  ctx.fillStyle = ehInst ? "rgba(124,58,237,.16)" : "rgba(251,191,36,.15)";
  ctx.beginPath();
  ctx.arc(sx, sy, ehInst ? 17 : 20, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.setLineDash([]);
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
  // A altura do DXF (h) e a altura de maiuscula: compensa a razao cap/em da
  // fonte para o baseline ficar no lugar exato do nanoCAD/CadSuite.
  const fontPx = Math.max(1, capPx / FATOR_CAP_ARIAL);
  const lh = opts.lhPx != null ? opts.lhPx : capPx * 1.35;
  const n = linhas.length;
  ctx.save();
  ctx.translate(sx, sy);
  const rot = ((opts.rot || 0) * Math.PI) / 180;
  if (rot) ctx.rotate(-rot);
  const peso = opts.weight || (opts.bold ? "700" : "600");
  ctx.font = peso + " " + fontPx.toFixed(1) + "px " + (opts.family || FONT_UI);
  const haRaw = String(opts.halign || "left").toLowerCase();
  const ha = haRaw === "center" || haRaw === "middle" ? "center" : haRaw === "right" ? "right" : "left";
  const va = String(opts.valign || "alphabetic").toLowerCase();
  const vaN = va === "top" ? "top" : (va === "middle" || va === "center") ? "middle" :
    va === "bottom" ? "bottom" : "alphabetic";
  const capAlt = capPx;
  const altBloco = (n - 1) * lh + capAlt;
  let baseY0 = 0;
  if (vaN === "top") baseY0 = capAlt;
  else if (vaN === "middle") baseY0 = -altBloco / 2 + capAlt;
  else if (vaN === "bottom") baseY0 = -(n - 1) * lh;
  else baseY0 = 0;
  ctx.textBaseline = "alphabetic";
  const linhasRuns = opts.linhasRuns || null;
  for (let i = 0; i < n; i++) {
    const yBase = baseY0 + i * lh;
    const runs = linhasRuns ? linhasRuns[i] : null;
    if (runs && runs.length) {
      const larguras = runs.map((r) => ctx.measureText(String(r.t || "")).width);
      let total = 0;
      for (const w of larguras) total += w;
      let cur = ha === "center" ? -total / 2 : ha === "right" ? -total : 0;
      ctx.textAlign = "left";
      ctx.fillStyle = cor;
      for (let k = 0; k < runs.length; k++) {
        const r = runs[k];
        ctx.fillStyle = r.aci != null && typeof opts.corDeAci === "function" ? opts.corDeAci(r.aci) : cor;
        if (r.t) ctx.fillText(r.t, cur, yBase);
        cur += larguras[k];
      }
      continue;
    }
    const linha = linhas[i];
    if (linha === "" || linha == null) continue;
    ctx.textAlign = ha;
    ctx.fillStyle = cor;
    ctx.fillText(linha, 0, yBase);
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
  const wb = bboxTextoPrim(pr, layoutTextoMundoCache(pr));
  let sx1 = Infinity, sy1 = Infinity, sx2 = -Infinity, sy2 = -Infinity;
  for (const [bx, by] of [[wb.x1, wb.y1], [wb.x1, wb.y2], [wb.x2, wb.y2], [wb.x2, wb.y1]]) {
    let wx = bx, wy = by;
    if (scl !== 1 && centro) {
      wx = centro[0] + (wx - centro[0]) * scl;
      wy = centro[1] + (wy - centro[1]) * scl;
    }
    wx += ox; wy += oy;
    const sp = w2s(wx, wy);
    if (sp[0] < sx1) sx1 = sp[0]; if (sp[0] > sx2) sx2 = sp[0];
    if (sp[1] < sy1) sy1 = sp[1]; if (sp[1] > sy2) sy2 = sp[1];
  }
  const pad = 5;
  return { x1: sx1 - pad, y1: sy1 - pad, x2: sx2 + pad, y2: sy2 + pad };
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
export function rotacionarEntidade(ent, pivot, graus) {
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
  if (ent.tipo === "INSERT") {
    // Mantem a rotacao do INSERT coerente com as primitivas giradas (usada na
    // propriedade e na exportacao DXF/DWG sem explodir o bloco).
    let r = ((Number(ent.rotacao) || 0) + graus) % 360;
    if (r < 0) r += 360;
    ent.rotacao = Math.round(r * 10000) / 10000;
  }
  invalidarCacheGeometriaEntidade(ent);
  return ent;
}
const BBOX_ENT = new WeakMap();
function invalidarCacheGeometriaEntidade(ent) {
  if (!ent) return;
  BBOX_ENT.delete(ent);
  for (const pr of ent.prims || []) BBOX_PRIM.delete(pr);
}

// Indice espacial por array de entidades: o desenho de fundo passa a percorrer
// apenas o que cabe no viewport, sem recriar o indice a cada frame/zoom.
const CELULA_DXF = 64;
const INDICE_DXF = new WeakMap();
function chaveDisplayListDxf() {
  const ed = S.editor || {};
  return [
    S.projeto ? (S.projeto._desenhoRev || 0) : 0,
    Array.from(ed.layersOcultas || []).sort().join("|"),
    JSON.stringify(ed.filtros || {}),
    ed.espacoAtivo || "modelo",
    S.projeto && S.projeto.temXdataCadsuite ? 1 : 0,
  ].join("~");
}
function construirIndiceDxf(lista, chave, baseIndices) {
  const cells = new Map();
  const grandes = [];
  const base = baseIndices || null;
  const total = base ? base.length : lista.length;
  for (let pos = 0; pos < total; pos++) {
    const i = base ? base[pos] : pos;
    const b = bboxEntidadeMundo(lista[i]);
    if (!b) { grandes.push(i); continue; }
    const x0 = Math.floor(b.x1 / CELULA_DXF), x1 = Math.floor(b.x2 / CELULA_DXF);
    const y0 = Math.floor(b.y1 / CELULA_DXF), y1 = Math.floor(b.y2 / CELULA_DXF);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > 512) { grandes.push(i); continue; }
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const key = cx + ":" + cy;
        let arr = cells.get(key);
        if (!arr) { arr = []; cells.set(key, arr); }
        arr.push(i);
      }
    }
  }
  return { chave, baseLen: total, cells, grandes };
}
export function sequenciaDxf(lista, modo) {
  const n = lista ? lista.length : 0;
  if (!n) return [];
  const chave = chaveDisplayListDxf();
  const dl = obterDisplayListDxf(lista, chave, (ent) => editor.entidadeVisivel(ent));
  if (modo === "overlay") return dl.overlay;
  if (modo === "ancoras") return dl.ancoras;
  if (modo !== "fundo") return dl.todos;
  const base = dl.fundo;
  if (base.length === 0) return [];
  if (base.length < 80 || !S.canvas || !S.canvas.w || !S.canvas.h) return base;
  let ind = INDICE_DXF.get(lista);
  if (!ind || ind.chave !== chave || ind.baseLen !== base.length) {
    ind = construirIndiceDxf(lista, chave, base);
    INDICE_DXF.set(lista, ind);
  }
  const a = s2w(0, S.canvas.h), b = s2w(S.canvas.w, 0);
  const minX = Math.min(a[0], b[0]) - 16, maxX = Math.max(a[0], b[0]) + 16;
  const minY = Math.min(a[1], b[1]) - 16, maxY = Math.max(a[1], b[1]) + 16;
  const cx0 = Math.floor(minX / CELULA_DXF), cx1 = Math.floor(maxX / CELULA_DXF);
  const cy0 = Math.floor(minY / CELULA_DXF), cy1 = Math.floor(maxY / CELULA_DXF);
  // Zoom muito afastado: praticamente tudo esta visivel; nao vale percorrer
  // milhares de celulas so para descobrir isso.
  if ((cx1 - cx0 + 1) * (cy1 - cy0 + 1) > 100000) return base;
  const vis = new Set(ind.grandes);
  for (let cx = cx0; cx <= cx1; cx++) {
    for (let cy = cy0; cy <= cy1; cy++) {
      const arr = ind.cells.get(cx + ":" + cy);
      if (arr) for (const i of arr) vis.add(i);
    }
  }
  const out = Array.from(vis);
  out.sort((a, b) => a - b); // preserva a ordem de desenho do DXF
  return out;
}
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
    else if (pr.t === "viewport") { add(pr.x - pr.w / 2, pr.y - pr.h / 2); add(pr.x + pr.w / 2, pr.y + pr.h / 2); }
    else if (pr.t === "point") add(pr.p[0], pr.p[1]);
    else if (pr.t === "hatch") for (const loop of pr.loops || []) for (const q of loop) add(q[0], q[1]);
    else if (pr.t === "text") {
      const bb = bboxTextoPrim(pr, layoutTextoMundoCache(pr));
      add(bb.x1, bb.y1); add(bb.x2, bb.y2);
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
// Bbox em mundo por primitiva, para culling fino de entidades grandes (ex.:
// uma prancha inteira inserida como um unico bloco com milhares de prims).
const BBOX_PRIM = new WeakMap();
function bboxPrimMundo(pr) {
  if (!pr) return null;
  let b = BBOX_PRIM.get(pr);
  if (b) return b;
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  const add = (x, y) => { if (x < x1) x1 = x; if (x > x2) x2 = x; if (y < y1) y1 = y; if (y > y2) y2 = y; };
  if (pr.t === "poly") for (const q of pr.pts || []) add(q[0], q[1]);
  else if (pr.t === "circle") { add(pr.c[0] - pr.r, pr.c[1] - pr.r); add(pr.c[0] + pr.r, pr.c[1] + pr.r); }
  else if (pr.t === "hatch") for (const loop of pr.loops || []) for (const q of loop) add(q[0], q[1]);
  else if (pr.t === "text") { const bb = bboxTextoPrim(pr, layoutTextoMundoCache(pr)); add(bb.x1, bb.y1); add(bb.x2, bb.y2); }
  else if (pr.t === "point") add(pr.p[0], pr.p[1]);
  else if (pr.t === "viewport") { add(pr.x - pr.w / 2, pr.y - pr.h / 2); add(pr.x + pr.w / 2, pr.y + pr.h / 2); }
  if (!Number.isFinite(x1)) return null;
  b = { x1, y1, x2, y2 };
  BBOX_PRIM.set(pr, b);
  return b;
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

const COR_PRIM_CACHE = new WeakMap();
function corDePrim(pr, cl) {
  if (!pr) return corAciAdaptativa(7, cl);
  const cache = COR_PRIM_CACHE.get(pr);
  if (cache && cache.cl === cl) return cache.css;
  const c = normalizarCor({ aci: pr.aci != null ? pr.aci : 7, rgb: pr.rgb, trueColor: pr.trueColor });
  const css = c.rgb || corAciAdaptativa(pr.aci != null ? pr.aci : 7, cl);
  COR_PRIM_CACHE.set(pr, { cl, css });
  return css;
}
function corDeTexto(t, cl) {
  if (!t) return corAciAdaptativa(7, cl);
  const c = normalizarCor({ aci: t.cor, rgb: t.rgb, trueColor: t.trueColor });
  if (c.rgb) return c.rgb;
  return corAciAdaptativa(Number(t.cor) || 7, cl);
}
/* Desenha um prim t:"text" (TEXT/MTEXT/ATTRIB) com layout fiel: altura de
   maiuscula, quebra por 41, entrelinha 44, alinhamento 71 e runs ACI. */
function desenharTextoPrimMundo(ctx, pr, cor, opts = {}) {
  const lay = opts.lay || layoutTextoMundoCache(pr);
  const capPx = lay.capH * S.view.scale;
  if (!opts.force && (capPx < 3.0 || capPx > 380)) return;
  const [sx, sy] = w2s(pr.p[0], pr.p[1]);
  if (!Number.isFinite(sx) || !Number.isFinite(sy)) return;
  ctx.save();
  ctx.translate(sx, sy);
  const rot = ((Number(pr.rot) || 0) * Math.PI) / 180;
  if (rot) ctx.rotate(-rot);
  const fontPx = Math.max(1, capPx / FATOR_CAP_ARIAL);
  ctx.font = (opts.weight || "600") + " " + fontPx.toFixed(1) + "px " + (opts.family || FONT_UI);
  ctx.textBaseline = "alphabetic";
  const cl = opts.cl != null ? opts.cl : fundoClaro();
  for (const ln of lay.linhas) {
    if (!ln.texto) continue;
    const runs = ln.runs && ln.runs.length ? ln.runs : [{ t: ln.texto, aci: null }];
    const larguras = [];
    let totalPx = 0;
    for (const r of runs) {
      const wpx = ctx.measureText(String(r.t || "")).width;
      larguras.push(wpx); totalPx += wpx;
    }
    let cur = 0;
    if (lay.halign === "center" || lay.halign === "middle") cur = -totalPx / 2;
    else if (lay.halign === "right") cur = -totalPx;
    const yPx = -ln.baselineY * S.view.scale;
    for (let k = 0; k < runs.length; k++) {
      const r = runs[k];
      if (r.t) {
        ctx.fillStyle = opts.mono ? cor : (r.aci != null ? corAciAdaptativa(r.aci, cl) : cor);
        ctx.fillText(r.t, cur, yPx);
      }
      cur += larguras[k];
    }
  }
  ctx.restore();
}
function desenharEntidadesDxf(ctx, entidades, editavel, modo = "all", realcarSelecao = true, selEntidades = null, indicesEntidades = null) {
  const cl = fundoClaro();
  const lodLonge = S.view.scale < 0.05;
  ctx.save();
  ctx.lineJoin = "round"; ctx.lineCap = "round";
  const lista = entidades || [];
  const seq = sequenciaDxf(lista, modo);
  // Lotes de tracos continuos por cor (Path2D): um layout com milhares de
  // blocos deixa de fazer um stroke() por primitiva. Operacoes que dependem
  // da ordem exata (texto, hatch, preenchimento, selecao, tracejado e
  // anotacoes vinculadas) despejam os lotes antes de desenhar.
  const lotes = typeof Path2D !== "undefined" ? new Map() : null;
  const flushLotes = () => {
    if (!lotes || !lotes.size) return;
    ctx.save();
    ctx.lineWidth = 1.15;
    ctx.setLineDash([]);
    for (const [corLote, caminho] of lotes) {
      ctx.strokeStyle = corLote;
      ctx.stroke(caminho);
    }
    ctx.restore();
    lotes.clear();
  };
  const caminhoDoLote = (cor) => {
    let p = lotes.get(cor);
    if (!p) { p = new Path2D(); lotes.set(cor, p); }
    return p;
  };
  for (const ei of seq) {
    const ent = lista[ei];
    const entIdxReal = indicesEntidades ? indicesEntidades[ei] : ei;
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
    const selCerca = !!(realcarSelecao && S.editor.cercaSel && S.editor.cercaSel.includes(ei));
    const selEnt = realcarSelecao && (!!(editavel && S.editor.dxfSel && S.editor.dxfSel.escopo === "desenho" && S.editor.dxfSel.entIdx === entIdxReal) || selCerca || !!(selEntidades && selEntidades.has(ent)));
    if (vinc || selEnt) flushLotes();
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
    const primsEnt = ent.prims || [];
    const cullPrims = !vinc && !selEnt && primsEnt.length >= 24 && !!wbEnt
      && (((wbEnt.x2 - wbEnt.x1) * S.view.scale > S.canvas.w * 1.1) || ((wbEnt.y2 - wbEnt.y1) * S.view.scale > S.canvas.h * 1.1));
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
    for (let pi = 0; pi < primsEnt.length; pi++) {
      const pr = primsEnt[pi];
      if (lodLonge && !vinc && !selEnt && !donoSel) {
        if (pr.t === "text" || pr.t === "hatch") continue;
        if (pr.t === "point") continue;
        if (pr.t === "circle" && (pr.r || 0) * S.view.scale < 0.4) continue;
      }
      if (cullPrims) {
        const pb = bboxPrimMundo(pr);
        if (pb) {
          const scC = S.view.scale;
          const sx1 = S.view.ox + pb.x1 * scC, sx2 = S.view.ox + pb.x2 * scC;
          const sy1 = S.view.oy - pb.y2 * scC, sy2 = S.view.oy - pb.y1 * scC;
          if (sx2 < -12 || sx1 > S.canvas.w + 12 || sy2 < -12 || sy1 > S.canvas.h + 12) continue;
        }
      }
      const cor = destacarPrims ? "#ffe066" : corDePrim(pr, cl);
      const lw = destacarPrims ? 2.4 : (donoSel ? 1.9 : 1.15);
      if (pr.t === "poly") {
        const pts = pr.pts || [];
        if (pts.length < 2) continue;
        const patP = padraoLinetypePx(pr);
        if (lotes && !vinc && !selEnt && !pr.fill && !patP) {
          const sc = S.view.scale, ox = S.view.ox, oy = S.view.oy;
          const caminho = caminhoDoLote(cor);
          let x = ox + pts[0][0] * sc, y = oy - pts[0][1] * sc;
          caminho.moveTo(x, y); expand(x, y);
          for (let k = 1; k < pts.length; k++) {
            x = ox + pts[k][0] * sc; y = oy - pts[k][1] * sc;
            caminho.lineTo(x, y); expand(x, y);
          }
          if (pr.closed) caminho.closePath();
          continue;
        }
        const spPts = [];
        for (let k = 0; k < pts.length; k++) {
          const q = pts[k];
          const trp = (!vinc && !temTransformAnot) ? q : transformarPontoAnot(q[0], q[1], true);
          const sx = S.view.ox + trp[0] * S.view.scale, sy = S.view.oy - trp[1] * S.view.scale;
          expand(sx, sy);
          spPts.push([sx, sy]);
        }
        if (vinc) {
          for (let k = 1; k < spPts.length; k++) S.picks.anotDxf.push({ dono: alvoDoDono(dono), tipo: "seg", x1: spPts[k - 1][0], y1: spPts[k - 1][1], x2: spPts[k][0], y2: spPts[k][1] });
          if (pr.closed && spPts.length > 2) {
            S.picks.anotDxf.push({ dono: alvoDoDono(dono), tipo: "seg", x1: spPts[spPts.length - 1][0], y1: spPts[spPts.length - 1][1], x2: spPts[0][0], y2: spPts[0][1] });
            // Bolha/caixa fechada: clicar dentro tambem seleciona a anotacao.
            let bx1 = Infinity, by1 = Infinity, bx2 = -Infinity, by2 = -Infinity;
            for (const q of spPts) { if (q[0] < bx1) bx1 = q[0]; if (q[0] > bx2) bx2 = q[0]; if (q[1] < by1) by1 = q[1]; if (q[1] > by2) by2 = q[1]; }
            S.picks.anotDxf.push({ dono: alvoDoDono(dono), tipo: "rect", x1: bx1, y1: by1, x2: bx2, y2: by2 });
          }
        }
        if (pr.fill) {
          flushLotes();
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
            flushLotes();
            ctx.save();
            ctx.shadowColor = "#ffe066";
            ctx.shadowBlur = destacarPrims ? 12 : 8;
            tracejarPrim(ctx, spPts, pr.closed, pr, cor, lw);
            ctx.restore();
          } else {
            if (patP) flushLotes();
            tracejarPrim(ctx, spPts, pr.closed, pr, cor, lw);
          }
        }
      } else if (pr.t === "hatch") {
        flushLotes();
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
        const scH = S.view.scale, oxH = S.view.ox, oyH = S.view.oy;
        for (const loop of loops) for (const q of loop) {
          const sx = oxH + q[0] * scH, sy = oyH - q[1] * scH;
          expand(sx, sy);
        }
        desenharHatchPrim(ctx, prH, cor, lw);
      } else if (pr.t === "circle") {
        const patC = padraoLinetypePx(pr);
        if (lotes && !vinc && !selEnt && !pr.fill && !patC) {
          const sc = S.view.scale;
          const cx = S.view.ox + pr.c[0] * sc, cy = S.view.oy - pr.c[1] * sc;
          const rp = Math.max(0.3, (pr.r || 0) * sc);
          const caminho = caminhoDoLote(cor);
          caminho.moveTo(cx + rp, cy);
          caminho.arc(cx, cy, rp, 0, Math.PI * 2);
          expand(cx - rp, cy - rp); expand(cx + rp, cy + rp);
          continue;
        }
        flushLotes();
        const trc = (!vinc && !temTransformAnot) ? pr.c : transformarPontoAnot(pr.c[0], pr.c[1], false);
        const cx = S.view.ox + trc[0] * S.view.scale, cy = S.view.oy - trc[1] * S.view.scale;
        const rad = pr.r * (vinc && dono ? escalaAnot : 1);
        const rp = Math.max(0.3, rad * S.view.scale);
        ctx.beginPath();
        ctx.arc(cx, cy, rp, 0, Math.PI * 2);
        expand(cx - rp, cy - rp); expand(cx + rp, cy + rp);
        if (vinc) S.picks.anotDxf.push({ dono: alvoDoDono(dono), tipo: "circle", cx, cy, r: Math.max(5, rp), fill: !!pr.fill });
        if (pr.fill) { ctx.fillStyle = cor; ctx.fill(); }
        ctx.strokeStyle = cor;
        ctx.lineWidth = lw;
        ctx.setLineDash(patC ? patC.dash : []);
        if (destacarPrims || donoSel) { ctx.save(); ctx.shadowColor = "#ffe066"; ctx.shadowBlur = destacarPrims ? 12 : 8; }
        ctx.stroke();
        if (destacarPrims || donoSel) ctx.restore();
        ctx.setLineDash([]);
      } else if (pr.t === "point") {
        flushLotes();
        const trp = (!vinc && !temTransformAnot) ? pr.p : transformarPontoAnot(pr.p[0], pr.p[1], false);
        const cx = S.view.ox + trp[0] * S.view.scale, cy = S.view.oy - trp[1] * S.view.scale;
        expand(cx, cy);
        if (vinc) S.picks.anotDxf.push({ dono: alvoDoDono(dono), tipo: "rect", x1: cx - 7, y1: cy - 7, x2: cx + 7, y2: cy + 7 });
        ctx.fillStyle = cor;
        ctx.fillRect(cx - 1, cy - 1, 2, 2);
      } else if (pr.t === "viewport") {
        flushLotes();
        const vx1 = pr.x - pr.w / 2, vy1 = pr.y - pr.h / 2, vx2 = pr.x + pr.w / 2, vy2 = pr.y + pr.h / 2;
        const a = w2s(vx1, vy2), b = w2s(vx2, vy1);
        const rx = Math.min(a[0], b[0]), ry = Math.min(a[1], b[1]);
        const rw = Math.max(1, Math.abs(b[0] - a[0])), rh = Math.max(1, Math.abs(b[1] - a[1]));
        expand(rx, ry); expand(rx + rw, ry + rh);
        const ligado = pr.ligado !== false;
        const corVp = destacarPrims ? "#ffe066" : (cl ? "#1d4ed8" : "#60a5fa");
        ctx.save();
        ctx.strokeStyle = corVp;
        ctx.lineWidth = destacarPrims ? 2.4 : 1.15;
        ctx.setLineDash(ligado ? [] : [6, 4]);
        if (destacarPrims || donoSel) { ctx.shadowColor = "#ffe066"; ctx.shadowBlur = destacarPrims ? 12 : 8; }
        ctx.strokeRect(rx + 0.5, ry + 0.5, rw, rh);
        ctx.restore();
        const escVp = pr.h > 0 && pr.alturaModelo > 0 ? pr.h / pr.alturaModelo : 1;
        const rotVp = escVp > 0 ? `1:${Math.round((1 / escVp) * 1000) / 1000}` : "1:?";
        ctx.save();
        ctx.font = '600 10px "Inter", "Segoe UI", sans-serif';
        ctx.fillStyle = destacarPrims ? "#ffe066" : (cl ? "rgba(29,78,216,0.9)" : "rgba(96,165,250,0.92)");
        ctx.fillText(`VIEWPORT ${rotVp}`, rx + 6, ry + 13);
        ctx.restore();
      } else if (pr.t === "text") {
        if (pr.atributoInvisivel && !selEnt) continue;
        if (textoInlineEditando && textoInlineEditando.tipo === "dxf" && textoInlineEditando.entIdx === entIdxReal && textoInlineEditando.primIdx === pi) continue;
        const trt = (!vinc && !temTransformAnot) ? pr.p : transformarPontoAnot(pr.p[0], pr.p[1], false);
        const escT = vinc && dono ? escalaAnot : 1;
        const hAn = pr.h * escT;
        const prT = (escT !== 1 || trt[0] !== pr.p[0] || trt[1] !== pr.p[1])
          ? Object.assign({}, pr, { h: hAn, p: [trt[0], trt[1]], boxW: pr.boxW ? pr.boxW * escT : pr.boxW })
          : pr;
        const box = bboxTextoScreen(prT);
        expand(box.x1, box.y1); expand(box.x2, box.y2);
        if (vinc) S.picks.anotDxf.push({ dono: alvoDoDono(dono), tipo: "rect", x1: box.x1, y1: box.y1, x2: box.x2, y2: box.y2 });
        const layT = layoutTextoMundoCache(prT);
        const capPxT = layT.capH * S.view.scale;
        const forceT = !!selEnt && !vinc;
        if (forceT || (capPxT >= 3.0 && capPxT <= 380)) {
          flushLotes();
          desenharTextoPrimMundo(ctx, prT, cor, {
            lay: layT,
            family: estiloTexto(pr.style || "STANDARD").css,
            mono: destacarPrims, cl,
            force: forceT,
          });
        }
        if (selEnt && !vinc && (pr.mtext || pr.boxW != null)) {
          desenharReguaTextoDxf(ctx, entIdxReal, pi, prT);
        }
      }
    }
    if (editavel && !vinc && Number.isFinite(minx)) {
      S.picks.entidades.push({ escopo: "desenho", entIdx: entIdxReal, x1: minx - 5, y1: miny - 5, x2: maxx + 5, y2: maxy + 5 });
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
          escopo: "desenho", entIdx: entIdxReal, primIdx: -1, ptIdx: -1,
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
              S.picks.grips.push({ escopo: "desenho", entIdx: entIdxReal, primIdx: pi, ptIdx: k, kind: "vert", x: sp[0], y: sp[1], wx: pts[k][0], wy: pts[k][1] });
            }
            if (pts.length === 2) {
              const mxw = (pts[0][0] + pts[1][0]) / 2, myw = (pts[0][1] + pts[1][1]) / 2;
              const sp = w2s(mxw, myw);
              S.picks.grips.push({ escopo: "desenho", entIdx: entIdxReal, primIdx: pi, ptIdx: -1, kind: "mid", x: sp[0], y: sp[1], wx: mxw, wy: myw });
            }
          } else if (pr.t === "circle") {
            const sp = w2s(pr.c[0], pr.c[1]);
            S.picks.grips.push({ escopo: "desenho", entIdx: entIdxReal, primIdx: pi, ptIdx: -1, kind: "center", x: sp[0], y: sp[1], wx: pr.c[0], wy: pr.c[1] });
            const sp2 = w2s(pr.c[0] + pr.r, pr.c[1]);
            S.picks.grips.push({ escopo: "desenho", entIdx: entIdxReal, primIdx: pi, ptIdx: -1, kind: "radius", x: sp2[0], y: sp2[1], wx: pr.c[0] + pr.r, wy: pr.c[1] });
          } else if (pr.t === "viewport") {
            for (const [csx, csy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
              const gx = pr.x + csx * pr.w / 2, gy = pr.y + csy * pr.h / 2;
              const sp = w2s(gx, gy);
              S.picks.grips.push({ escopo: "desenho", entIdx: entIdxReal, primIdx: pi, ptIdx: -1, kind: "vpCorner", canto: [csx, csy], x: sp[0], y: sp[1], wx: gx, wy: gy });
            }
            const spc = w2s(pr.x, pr.y);
            S.picks.grips.push({ escopo: "desenho", entIdx: entIdxReal, primIdx: pi, ptIdx: -1, kind: "vpCenter", x: spc[0], y: spc[1], wx: pr.x, wy: pr.y });
          } else if (pr.t === "point") {
            const sp = w2s(pr.p[0], pr.p[1]);
            S.picks.grips.push({ escopo: "desenho", entIdx: entIdxReal, primIdx: pi, ptIdx: -1, kind: "point", x: sp[0], y: sp[1], wx: pr.p[0], wy: pr.p[1] });
          } else if (pr.t === "text") {
            const sp = w2s(pr.p[0], pr.p[1]);
            S.picks.grips.push({ escopo: "desenho", entIdx: entIdxReal, primIdx: pi, ptIdx: -1, kind: "text", x: sp[0], y: sp[1], wx: pr.p[0], wy: pr.p[1] });
          }
        }
      }
    }
  }
  flushLotes();
  ctx.restore();
}

function desenharArruamento(ctx) {
  const arr = S.projeto && S.projeto.arruamento;
  if (!arr || (S.editor.filtros && S.editor.filtros.arruamento)) return;
  // Arruamento novo e desenhado como entidades editaveis na camada ARRUAMENTO.
  if ((S.projeto.desenho || []).some((e) => e && e.origemUsuario === "arruamento")) return;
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
  const bolhas = [];
  if (an.bolha) bolhas.push(an.bolha);
  for (const bl of an.bolhasExtras || []) bolhas.push(bl);
  for (const bl of bolhas) {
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
  for (const seg of an.guiaConexoes || []) linha(seg.x1, seg.y1, seg.x2, seg.y2, cor7, 1.25);
  if (an.divisor) linha(an.divisor.x1, an.divisor.y1, an.divisor.x2, an.divisor.y2, cor7, 1.25);
  for (const bl of an.bolhasExtras || []) {
    if (bl.divisor) linha(bl.divisor.x1, bl.divisor.y1, bl.divisor.x2, bl.divisor.y2, cor7, 1.25);
  }
  if (an.sublinhado) linha(an.sublinhado.x1, an.sublinhado.y1, an.sublinhado.x2, an.sublinhado.y2, cor7, 1.1);
  for (const rk of an.riscos) linha(rk.x1, rk.y1, rk.x2, rk.y2, cor1, 1.3);
  ctx.save();
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  for (const ln of an.linhas) {
    const [sx, sy] = w2s(ln.x, ln.y);
    ctx.font = "400 " + altPx.toFixed(1) + "px " + FONT_ANOT;
    ctx.fillStyle = ln.cor === 5 ? cor5 : (ln.cor === 3 ? corAciAdaptativa(3, cl) : cor7);
    ctx.fillText(ln.texto, sx, sy);
  }
  if (an.rotulo) {
    const [sx, sy] = w2s(an.rotulo.x, an.rotulo.y);
    ctx.font = "400 " + altPx.toFixed(1) + "px " + FONT_ANOT;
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
    if (an.guiaH) {
      const p1 = w2s(Math.min(an.guiaH.x1, an.guiaH.x2), Math.max(an.guiaH.y1, an.guiaH.y2));
      const p2 = w2s(Math.max(an.guiaH.x1, an.guiaH.x2), Math.min(an.guiaH.y1, an.guiaH.y2));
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
  if (an.guiaH) linha(an.guiaH.x1, an.guiaH.y1, an.guiaH.x2, an.guiaH.y2, destaque || cor7, 1.1);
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
  if (an.divisor) linha(an.divisor.x1, an.divisor.y1, an.divisor.x2, an.divisor.y2, destaque || cor7, 1.1);
  for (const rk of an.riscos || []) linha(rk.x1, rk.y1, rk.x2, rk.y2, cor1, 1.35);
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "400 " + altPx.toFixed(1) + "px " + FONT_ANOT;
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
    ctx.fillStyle = g.kind === "mid" ? corDestaqueCanvas() : (g.kind === "radius" || g.kind === "center" ? "#34d399" : "#fbbf24");
    ctx.strokeStyle = corFundoCanvas(fundoClaro());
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
  ctx.strokeStyle = corDestaqueCanvas(); ctx.lineWidth = 1.2; ctx.setLineDash([5, 3]);
  ctx.beginPath();
  corners.forEach((p, k) => { if (k === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]); });
  ctx.closePath(); ctx.stroke();
  ctx.setLineDash([]);
  const off = 18 / Math.max(1e-6, S.view.scale);
  const yr = box.y1 + off;
  const wL = localParaMundo(t, box.x0, yr), wR = localParaMundo(t, box.x1, yr);
  const pL = w2s(wL[0], wL[1]), pR = w2s(wR[0], wR[1]);
  ctx.strokeStyle = corDestaqueCanvas(); ctx.lineWidth = 1.2;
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
    ctx.fillStyle = active ? corDestaqueCanvas() : "#8b8b93";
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

/* Regua de largura para MTEXT importado/selecionado (tambem funciona para
   TEXT/MTEXT de blocos explodidos). Arraste as alcas para mudar boxW. */
function desenharReguaTextoDxf(ctx, entIdx, primIdx, pr) {
  if (!pr || pr.t !== "text") return;
  const lay = layoutTextoMundo(pr);
  const wMax = Math.max(0.001, Number(lay.wMax) || Number(pr.boxW) || 0.001);
  const largura = Number(pr.boxW) > 0 ? Number(pr.boxW) : wMax;
  const ha = String(lay.halign || "left").toLowerCase();
  const x0 = ha === "right" ? -largura : (ha === "center" || ha === "middle" ? -largura / 2 : 0);
  const x1 = x0 + largura;
  let yTop = -Infinity, yBot = Infinity;
  for (const ln of lay.linhas) {
    const b = Number(ln.baselineY) || 0;
    const t = b + lay.capH;
    if (t > yTop) yTop = t;
    if (b < yBot) yBot = b;
  }
  if (!Number.isFinite(yTop)) yTop = 0;
  if (!Number.isFinite(yBot)) yBot = -lay.capH;
  const scale = Math.max(1e-6, S.view.scale || 1);
  const off = 16 / scale;
  const offTick = 4 / scale;
  const offLabel = 8 / scale;
  const rot = ((Number(pr.rot) || 0) * Math.PI) / 180;
  const cr = Math.cos(rot), sr = Math.sin(rot);
  const px = Number(pr.p && pr.p[0]) || 0, py = Number(pr.p && pr.p[1]) || 0;
  const pw = (lx, ly) => w2s(px + lx * cr - ly * sr, py + lx * sr + ly * cr);
  const corner = [pw(x0, yBot), pw(x1, yBot), pw(x1, yTop), pw(x0, yTop)];
  ctx.save();
  ctx.strokeStyle = "rgba(56,189,248,.55)";
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  corner.forEach((q, k) => { if (k === 0) ctx.moveTo(q[0], q[1]); else ctx.lineTo(q[0], q[1]); });
  ctx.closePath(); ctx.stroke();
  ctx.setLineDash([]);
  const yR = yTop + off;
  const pL = pw(x0, yR), pR = pw(x1, yR);
  ctx.strokeStyle = corDestaqueCanvas(); ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(pL[0], pL[1]); ctx.lineTo(pR[0], pR[1]); ctx.stroke();
  for (let k = 0; k <= 4; k++) {
    const lx = x0 + (x1 - x0) * (k / 4);
    const a = pw(lx, yR), b = pw(lx, yR + (k % 2 === 0 ? offTick : offTick * 0.55));
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
  }
  const add = (edge, p) => {
    ctx.fillStyle = corDestaqueCanvas(); ctx.strokeStyle = corFundoCanvas(fundoClaro()); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.rect(p[0] - 4.5, p[1] - 4.5, 9, 9); ctx.fill(); ctx.stroke();
    if (S.picks && S.picks.textoHandles) {
      S.picks.textoHandles.push({ escopo: "dxf", entIdx, primIdx, edge, x: p[0], y: p[1] });
    }
  };
  add("left", pL);
  add("right", pR);
  const midL = pw((x0 + x1) / 2, yR + offLabel);
  const label = `${largura.toFixed(2)} m${Number(pr.boxW) > 0 ? "" : " · auto"}`;
  ctx.font = '600 10px "Consolas", monospace';
  const tw = ctx.measureText(label).width;
  const bx = midL[0] - tw / 2 - 6, by = midL[1] - 9;
  ctx.fillStyle = "rgba(8,13,20,.86)";
  ctx.strokeStyle = "rgba(56,189,248,.6)"; ctx.lineWidth = 1;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(bx, by, tw + 12, 17, 4); else ctx.rect(bx, by, tw + 12, 17);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#dff3ff"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(label, midL[0], midL[1]);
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
    const editandoEste = !!(textoInlineEditando && textoInlineEditando.tipo === "livre" && textoInlineEditando.idx === i);
    if ((altPx >= 3 || sel) && !editandoEste) {
      const est = estiloTexto(t.estilo);
      const cor = corDeTexto(t, cl);
      const linhasRuns = Array.isArray(t.runs) && t.runs.some((r) => r && r.aci != null)
        ? quebrarMtextRuns(t.runs, Number(t.largura) > 0 ? Number(t.largura) : 0, box.h)
        : null;
      const linhas = linhasRuns ? linhasRuns.map((rs) => rs.map((r) => r.t).join("")) : box.linhas;
      desenharTextoMundo(ctx, t.texto, t.x, t.y, box.h, cor, {
        rot: t.rot, halign: box.ha, valign: box.va, family: est.css, linhas, linhasRuns,
        corDeAci: linhasRuns ? (aci) => corAciAdaptativa(aci, cl) : null, force: sel,
      });
    }
    if (sel) desenharCaixaTextoLivre(ctx, i, t, box);
  }
}

function chaveConteudoFundo() {
  const e = S.editor;
  const layers = Array.from(e.layersOcultas || []).sort().join("|");
  const filtros = JSON.stringify(e.filtros || {});
  return [
    fundoClaro(),
    S.mapa.on, S.mapa.fonte, S.mapa.opacidade,
    S.mapa.baseOn, S.mapa.baseCapOn !== false ? 1 : 0, S.mapa.baseOpacidade,
    S.mapa.baseRotulos !== false ? 1 : 0,
    S.mapa.baseCampos ? JSON.stringify(normalizarRotulosBase(S.mapa.baseCampos)) : "",
    S.base ? (S.base.rev || 0) : 0,
    S.projeto && S.projeto.baseCapturada ? (S.projeto.baseCapturada.rev || 0) : 0,
    S.projeto && S.projeto.baseCapturada ? (S.projeto.baseCapturada.id || "") : "",
    S.projeto ? (S.projeto.imagensGeo || []).map((im) => [
      im && im.id, im && im.visible !== false ? 1 : 0, im && im.opacidade,
      im && im.transform ? [im.transform.a, im.transform.b, im.transform.c, im.transform.d, im.transform.tx, im.transform.ty].join(",") : "",
    ].join(":")).join("|") : "",
    S._imgGeoRev || 0,
    e.mostrarDesenho, layers, filtros,
    e.desenhoExtra ? e.desenhoExtra.length : 0,
    S._projToken || 0, S.projeto ? (S.projeto._desenhoRev || 0) : 0,
    e.espacoAtivo || "modelo", S.projeto ? (S.projeto.layouts || []).length : 0,
    S.tiles ? (S.tiles.rev || 0) : 0,
  ].join("\u0001");
}
function assinaturaFundo() {
  return [chaveConteudoFundo(), S.view.scale, S.view.ox, S.view.oy].join("\u0001");
}

function desenharFundo(bctx, cl) {
  const c = S.canvas;
  const layout = layoutAtivo();
  bctx.fillStyle = corFundoCanvas(cl);
  bctx.fillRect(0, 0, c.w, c.h);
  if (S.projeto && !layout) desenharMapa(bctx, S.projeto, S.view, c.w, c.h, S.mapa, S.tiles);
  if (S.projeto && !layout) desenharImagensGeo(bctx);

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
    if (S.editor.mostrarDesenho !== false) {
      for (const ent of layout.desenho || []) {
        for (const pr of ent.prims || []) {
          if (pr && pr.t === "viewport") desenharConteudoModeloEmViewport(bctx, pr, cl);
        }
      }
      desenharEntidadesDxf(bctx, layout.desenho || [], true, "fundo", false);
    }
    return;
  }
  desenharBaseFundo(bctx);
  if (S.editor.mostrarDesenho !== false) {
    desenharEntidadesDxf(bctx, S.projeto.desenho, true, "fundo", false);
  }
  for (const bg of S.editor.desenhoExtra || []) {
    desenharEntidadesDxf(bctx, bg.desenho || [], false, "fundo", false);
  }
  desenharArruamento(bctx);
}

/* Cache offscreen por viewport: evita redesenhar o Model inteiro para cada
   viewport a cada frame. Layouts com varios viewports reutilizam o bitmap
   enquanto viewport/modelo/escala nao mudam. */
const VP_CACHE = new Map();
const VP_CACHE_MAX = 18;
function chaveCacheViewport(vp, rw, rh, cl) {
  const ed = S.editor || {};
  return [
    S._projToken || 0, S.projeto ? (S.projeto._desenhoRev || 0) : 0,
    S.projeto ? (S.projeto._blocosRev || 0) : 0,
    ed ? (ed.histIdx || 0) : 0, ed && ed.historico ? ed.historico.length : 0,
    S.calculo && S.calculo.resultado ? 1 : 0,
    S.calculo && S.calculo.mostrarVetor !== false ? 1 : 0,
    S.calculo && S.calculo.offsets ? JSON.stringify(S.calculo.offsets) : "",
    Math.round(rw * 100) / 100, Math.round(rh * 100) / 100,
    Math.round((Number(S.view.scale) || 0) * 100000) / 100000,
    Math.round((Number(vp.w) || 0) * 1000) / 1000, Math.round((Number(vp.h) || 0) * 1000) / 1000,
    Math.round((Number(vp.cx) || 0) * 10000) / 10000, Math.round((Number(vp.cy) || 0) * 10000) / 10000,
    Math.round((Number(vp.alturaModelo) || 0) * 10000) / 10000,
    cl ? 1 : 0, ed.mostrarDesenho !== false ? 1 : 0,
    Array.from(ed.layersOcultas || []).sort().join(","),
    JSON.stringify(ed.filtros || {}),
    (ed.desenhoExtra || []).length,
    S.canvas ? S.canvas.dpr : 1,
  ].join("|");
}
function desenharConteudoModeloEmViewport(ctx, vp, cl) {
  if (!S.projeto || !vp || vp.ligado === false) return;
  const w = Number(vp.w), h = Number(vp.h);
  const altura = Number(vp.alturaModelo) > 1e-9 ? Number(vp.alturaModelo) : h;
  if (!(w > 1e-9) || !(h > 1e-9) || !(altura > 1e-9)) return;
  const c = S.canvas;
  const p1 = w2s(vp.x - w / 2, vp.y + h / 2);
  const p2 = w2s(vp.x + w / 2, vp.y - h / 2);
  const x1 = Math.min(p1[0], p2[0]), y1 = Math.min(p1[1], p2[1]);
  const rw = Math.abs(p2[0] - p1[0]), rh = Math.abs(p2[1] - p1[1]);
  if (rw < 1 || rh < 1) return;
  if (x1 > c.w || y1 > c.h || x1 + rw < 0 || y1 + rh < 0) return;
  const dpr = Math.min(2, Number(c.dpr) || 1);
  const chave = chaveCacheViewport(vp, rw, rh, cl);
  let cache = VP_CACHE.get(chave);
  if (!cache) {
    const cv = document.createElement("canvas");
    cv.width = Math.max(1, Math.round(rw * dpr));
    cv.height = Math.max(1, Math.round(rh * dpr));
    const vctx = cv.getContext("2d");
    vctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const escala = h / altura;
    const scale = S.view.scale * escala;
    const view = { scale, ox: rw / 2 - (Number(vp.cx) || 0) * scale, oy: rh / 2 + (Number(vp.cy) || 0) * scale };
    const viewOrig = S.view;
    const picksOrig = S.picks;
    S.view = view;
    S.picks = { postes: [], estruturas: [], removidos: [], cabos: [], anotacoes: [], anotCabo: [], anotDxf: [], grips: [], textos: [], textoHandles: [], entidades: [] };
    try {
      vctx.fillStyle = corFundoCanvas(cl);
      vctx.fillRect(0, 0, rw, rh);
      if (S.editor.mostrarDesenho !== false) {
        desenharEntidadesDxf(vctx, S.projeto.desenho, false, "fundo", false);
      }
      for (const bg of S.editor.desenhoExtra || []) {
        desenharEntidadesDxf(vctx, bg.desenho || [], false, "fundo", false);
      }
      desenharArruamento(vctx);
      if (S.editor.mostrarDesenho !== false) {
        desenharEntidadesDxf(vctx, S.projeto.desenho, false, "overlay");
      }
      desenharCalculoOverlay(vctx, cl);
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
        let cor = t.rede === "MT" ? corAciAdaptativa(1, cl) : corAciAdaptativa(3, cl);
        const instalando = t.operacao === "Instalando" || t.operacao === "Substituindo" || t.operacao === "Realocando";
        vctx.save();
        vctx.lineCap = "round";
        vctx.strokeStyle = cor;
        vctx.lineWidth = 2;
        vctx.setLineDash(instalando ? [7, 5] : []);
        vctx.beginPath();
        vctx.moveTo(a[0], a[1]); vctx.lineTo(b[0], b[1]); vctx.stroke();
        vctx.restore();
        if (!t.anotacaoOriginal) {
          desenharAnotacaoCabo(vctx, t, pts[0], pts[1], false, false, infoCabo, ti);
        }
      }
      for (const p of S.projeto.postes) desenharPoste(vctx, p);
      desenharTextosLivres(vctx);
    } finally {
      S.view = viewOrig;
      S.picks = picksOrig;
    }
    cache = cv;
    VP_CACHE.set(chave, cache);
    if (VP_CACHE.size > VP_CACHE_MAX) {
      const primeira = VP_CACHE.keys().next().value;
      VP_CACHE.delete(primeira);
    }
  } else {
    // LRU simples: renova a posicao da entrada usada.
    VP_CACHE.delete(chave); VP_CACHE.set(chave, cache);
  }
  ctx.save();
  ctx.beginPath();
  ctx.rect(x1, y1, rw, rh);
  ctx.clip();
  ctx.drawImage(cache, x1, y1, rw, rh);
  ctx.restore();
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
function desenharSelecaoCalculoPorPoste(ctx, cl) {
  const pp = S.calculo && S.calculo.porPoste;
  if (!pp || !S.projeto || !Array.isArray(S.projeto.postes)) return;
  const porNum = new Map(S.projeto.postes.map((p) => [p.numero, p]));
  const mt = (pp.amarracoesMT || []).filter((n) => porNum.has(n));
  const bt = (pp.amarracoesBT || []).filter((n) => porNum.has(n));
  if (!pp.alvo && !mt.length && !bt.length) return;
  ctx.save();
  const marcar = (n, cor, rotulo, raio) => {
    const p = porNum.get(n);
    if (!p) return;
    const sp = w2s(p.x, p.y);
    ctx.strokeStyle = cor;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(sp[0], sp[1], raio || 13, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = cor;
    ctx.font = "700 11px " + FONT_UI;
    ctx.textAlign = "left";
    ctx.textBaseline = "bottom";
    ctx.fillText(rotulo, sp[0] + (raio || 13) + 2, sp[1] - (raio || 13));
  };
  if (pp.alvo) marcar(pp.alvo, cl ? "#b45309" : "#fbbf24", `Alvo P${pp.alvo}`, 18);
  const corMT = cl ? "#1d4ed8" : "#60a5fa";
  const corBT = cl ? "#15803d" : "#4ade80";
  for (const n of mt) marcar(n, corMT, `MT P${n}`, bt.includes(n) ? 18 : 13);
  for (const n of bt) marcar(n, corBT, `BT P${n}`, mt.includes(n) ? 24 : 13);
  ctx.restore();
}
function offsetRotuloCalculo(key) {
  const o = S.calculo && S.calculo.offsets && S.calculo.offsets[key];
  return Array.isArray(o) ? [Number(o[0]) || 0, Number(o[1]) || 0] : [0, 0];
}
function pickRotuloCalculo(sx, sy) {
  const lista = (S.picks && S.picks.calculoLabels) || [];
  for (let i = lista.length - 1; i >= 0; i--) {
    const r = lista[i];
    if (!r) continue;
    if (sx >= r.x1 && sx <= r.x2 && sy >= r.y1 && sy <= r.y2) return r;
  }
  return null;
}
/* Rotulos do calculo ficam abaixo das anotacoes no desenho: se o clique cair
   sobre uma anotacao/texto do projeto, ele pertence a anotacao, nao ao calculo. */
function bloqueiaRotuloCalculo(sx, sy) {
  if (pickTextoAt(sx, sy) || pickAnotacaoDxfAt(sx, sy) || pickAnotCaboAt(sx, sy)) return true;
  const anots = (S.picks && S.picks.anotacoes) || [];
  for (const a of anots) {
    if (a && sx >= a.x1 && sx <= a.x2 && sy >= a.y1 && sy <= a.y2) return true;
  }
  return false;
}

function desenharCalculoOverlay(ctx, cl) {
  const calc = S.calculo;
  const r = calc && calc.resultado;
  if (!r || !Array.isArray(r.postes) || !r.postes.length || !S.projeto) return;
  calc.offsets = calc.offsets || {};
  const rotuloCalc = (key, texto, x, y, h, cor, opts) => {
    if (texto == null || texto === "") return;
    const off = offsetRotuloCalculo(key);
    const px = x + off[0], py = y + off[1];
    desenharTextoMundo(ctx, texto, px, py, h, cor, opts);
    const capPx = Math.abs(h) * S.view.scale;
    if (!(capPx >= 3.0 && capPx <= 380) || !S.picks) return;
    const o = opts || {};
    const linhas = o.linhas || String(texto).split(/\r?\n/);
    if (!linhas.length) return;
    const fontPx = Math.max(6, capPx / FATOR_CAP_ARIAL);
    const peso = o.weight || (o.bold ? "700" : "600");
    ctx.save();
    ctx.font = peso + " " + fontPx.toFixed(1) + "px " + (o.family || FONT_UI);
    let maxW = 0;
    for (const ln of linhas) maxW = Math.max(maxW, ctx.measureText(ln).width);
    ctx.restore();
    const lh = o.lhPx != null ? o.lhPx : capPx * 1.35;
    const totalH = Math.max(capPx, (linhas.length - 1) * lh + capPx);
    const haRaw = String(o.halign || "left").toLowerCase();
    const ha = haRaw === "center" || haRaw === "middle" ? "center" : haRaw === "right" ? "right" : "left";
    const vaRaw = String(o.valign || "alphabetic").toLowerCase();
    const va = vaRaw === "top" ? "top" : (vaRaw === "middle" || vaRaw === "center") ? "middle" : vaRaw === "bottom" ? "bottom" : "alphabetic";
    const [sx, sy] = w2s(px, py);
    let x1 = sx; if (ha === "center") x1 = sx - maxW / 2; else if (ha === "right") x1 = sx - maxW;
    let y1 = sy; if (va === "top") y1 = sy; else if (va === "middle") y1 = sy - totalH / 2; else if (va === "bottom") y1 = sy - totalH; else y1 = sy - capPx;
    if (!S.picks.calculoLabels) S.picks.calculoLabels = [];
    S.picks.calculoLabels.push({ key, x1: x1 - 4, y1: y1 - 3, x2: x1 + maxW + 4, y2: y1 + totalH + 3 });
  };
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
  let selPosteId = calc.selecionado ? String(calc.selecionado).toUpperCase() : "";
  if (!selPosteId && S.selecionado && S.selecionado.tipo === "poste") selPosteId = "P" + S.selecionado.numero;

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
        const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2 + Math.min(0.25 * escala, 0.5);
        rotuloCalc("vao:" + key, rotulo, mx, my, Math.min(0.4 * escala, 0.9), cor, { halign: "center", valign: "bottom" });
      }
    }
    // Circulos/textos dos postes (CS_CALCULO_VISUAL)
    const raio = Math.min(0.55 * escala, 1.5);
    const altPoste = Math.min(0.5 * escala, 1.05);
    const altDet = Math.min(0.38 * escala, 0.8);
    const gapAc = Math.min(0.28 * escala, 0.55);
    const gapAb = Math.min(0.14 * escala, 0.35);
    for (const pc of r.postes) {
      const p = posDe(pc.id);
      if (!p) continue;
      const viz = pc.visual || {};
      const corAci = Number(viz.cor) || 2;
      const cor = calcCorAci(corAci, cl);
      const arc = w2s(p[0], p[1]);
      const rp = Math.max(3, raio * S.view.scale);
      const ehAlvo = String(pc.id || "").toUpperCase() === selPosteId;
      ctx.strokeStyle = cor;
      ctx.lineWidth = ehAlvo ? 1.7 : 1.15;
      ctx.beginPath(); ctx.arc(arc[0], arc[1], rp, 0, Math.PI * 2); ctx.stroke();
      if (ehAlvo) {
        ctx.strokeStyle = calcCorAci(7, cl);
        ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(arc[0], arc[1], rp * 1.55, 0, Math.PI * 2); ctx.stroke();
      }
      // Enquanto ha um poste selecionado, so ele mostra texto/detalhe no
      // desenho; os demais ficam compactos (anel colorido) para nao poluir.
      if (!selPosteId || ehAlvo) {
        const gapBaixo = Math.max(raio + gapAc, 18 / Math.max(1e-6, S.view.scale));
        const gapCima = Math.max(raio + gapAb, 15 / Math.max(1e-6, S.view.scale));
        if (viz.texto) rotuloCalc("poste:" + pc.id + ":texto", viz.texto, p[0], p[1] + gapBaixo, ehAlvo ? altPoste * 1.15 : altPoste, cor, { halign: "center", valign: "bottom" });
        if (viz.detalhe) rotuloCalc("poste:" + pc.id + ":detalhe", viz.detalhe, p[0], p[1] - gapCima, ehAlvo ? altDet * 1.15 : altDet, calcCorAci(Number(viz.corDetalhe) || corAci, cl), { halign: "center", valign: "top" });
      }
    }
    ctx.restore();
  }

  // Diagrama vetorial no desenho (forcas dos cabos + resultante R).
  if (calc.mostrarVetor !== false) {
    let selVetor = calc.selecionado ? String(calc.selecionado).toUpperCase() : "";
    if (!selVetor && S.selecionado && S.selecionado.tipo === "poste") selVetor = "P" + S.selecionado.numero;
    const alvosVetor = [];
    if (selVetor) {
      const pcSel = r.postes.find((x) => String(x.id || "").toUpperCase() === selVetor);
      if (pcSel && Array.isArray(pcSel.forcas) && pcSel.forcas.length) alvosVetor.push(pcSel);
    }
    if (!alvosVetor.length) {
      for (const pc of r.postes) if (Array.isArray(pc.forcas) && pc.forcas.length) alvosVetor.push(pc);
    }
    ctx.save();
    for (const pc of alvosVetor) {
      const centro = posDe(pc.id);
      if (!centro) continue;
      const sp = w2s(centro[0], centro[1]);
      const forcasV = (pc.forcas || []).filter((f) => f && Number(f.forca) > 0);
      if (!forcasV.length) continue;
      const maxF = Math.max(1, ...forcasV.map((f) => Number(f.forca) || 0));
      const basePx = Math.max(18, Math.min(30, S.view.scale * 3));
      const spanPx = Math.max(26, Math.min(54, S.view.scale * 6));
      const seta = (angDeg, lenPx, cor, largura) => {
        const rad = (Number(angDeg) || 0) * Math.PI / 180;
        const dx = Math.cos(rad), dy = -Math.sin(rad);
        const x1 = sp[0] + dx * 4, y1 = sp[1] + dy * 4;
        const x2 = sp[0] + dx * lenPx, y2 = sp[1] + dy * lenPx;
        const nx = -dy, ny = dx;
        const cab = Math.min(9, Math.max(5, largura * 3));
        ctx.strokeStyle = cor;
        ctx.fillStyle = cor;
        ctx.lineWidth = largura;
        ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x2, y2);
        ctx.lineTo(x2 - dx * cab + nx * cab * 0.45, y2 - dy * cab + ny * cab * 0.45);
        ctx.lineTo(x2 - dx * cab - nx * cab * 0.45, y2 - dy * cab - ny * cab * 0.45);
        ctx.closePath(); ctx.fill();
        return [x2, y2, dx, dy];
      };
      const corForca = cl ? "#1d4ed8" : "#38bdf8";
      const corR = cl ? "#b91c1c" : "#f87171";
      for (const f of forcasV) {
        const len = basePx + spanPx * Math.min(1.25, (Number(f.forca) || 0) / maxF);
        const tip = seta(f.angulo, len, corForca, 1.8);
        if (S.view.scale > 0.08 || selVetor) {
          ctx.font = "700 10px " + FONT_UI;
          ctx.textAlign = "center"; ctx.textBaseline = "middle";
          ctx.fillStyle = corForca;
          ctx.fillText(String(f.nome || "F"), tip[0] + tip[2] * 10, tip[1] + tip[3] * 10);
        }
      }
      if (Number(pc.r) > 0) {
        const lenR = basePx + spanPx * Math.min(1.4, (Number(pc.r) || 0) / maxF);
        const tip = seta(pc.rumo, lenR, corR, 2.5);
        if (S.view.scale > 0.08 || selVetor) {
          ctx.font = "800 11px " + FONT_UI;
          ctx.textAlign = "center"; ctx.textBaseline = "middle";
          ctx.fillStyle = corR;
          ctx.fillText("R", tip[0] + tip[2] * 11, tip[1] + tip[3] * 11);
        }
      }
    }
    ctx.restore();
  }

  // Angulos e direcoes do poste selecionado/calculado (CS_POSTE_EDITANDO).
  // O indicador "Editando Px" fica no badge do topo do canvas, nao no desenho.
  if (calc.mostrarAngulos !== false) {
    const selId = selPosteId;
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
    const hDir = Math.max(0.7, Math.min(raioPoste * 0.16, 1.0));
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
      const rot = "F" + (i + 1) + " → " + vizId + " · " + calcNum(d.ang, 1) + "° · " + calcNum(Number(d.vaoOriginal) > 0 ? d.vaoOriginal : d.vao) + " m";
      rotuloCalc("dir:" + selId + ":" + i, rot, lx, ly, hDir, cor, { halign: "left", valign: "middle" });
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
        rotuloCalc("ang:" + selId, texto, lx, ly, hDir, cAmarelo, { halign: "center", valign: "middle" });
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

function pontoSnapCerca(mundo) {
  const sp = editor.snapMundo(mundo);
  let p = [sp.x, sp.y];
  const cd = S.editor.cercaDesenho;
  if (cd && cd.pontos && cd.pontos.length && S.editor.orto) {
    const base = cd.pontos[cd.pontos.length - 1];
    const dx = p[0] - base[0], dy = p[1] - base[1];
    if (Math.abs(dx) >= Math.abs(dy)) p = [p[0], base[1]];
    else p = [base[0], p[1]];
  }
  return p;
}

function selecionarCercaPorArea(m) {
  if (!S.projeto) return;
  const arr = listaDesenhoAtiva() || [];
  const contencao = m.x2 >= m.x1;
  const box = { x1: Math.min(m.x1, m.x2), y1: Math.min(m.y1, m.y2), x2: Math.max(m.x1, m.x2), y2: Math.max(m.y1, m.y2) };
  const out = m.aditivo ? (S.editor.cercaSel || []).slice() : [];
  for (let i = 0; i < arr.length; i++) {
    const ent = arr[i];
    if (!entidadeCercaConvertevel(ent)) continue;
    const b = bboxEntidadeMundo(ent);
    if (!b) continue;
    const a = w2s(b.x1, b.y2), c = w2s(b.x2, b.y1);
    const rx1 = Math.min(a[0], c[0]), rx2 = Math.max(a[0], c[0]);
    const ry1 = Math.min(a[1], c[1]), ry2 = Math.max(a[1], c[1]);
    let pega = false;
    if (contencao) {
      pega = rx1 >= box.x1 && rx2 <= box.x2 && ry1 >= box.y1 && ry2 <= box.y2;
    } else if (!(rx2 < box.x1 || rx1 > box.x2 || ry2 < box.y1 || ry1 > box.y2)) {
      pega = true;
      let tocando = false;
      for (const pr of ent.prims || []) {
        if (!pr || pr.t !== "poly") continue;
        const pts = pr.pts || [];
        const n = pts.length;
        for (let k = 0; k + 1 < n; k++) {
          const p1 = w2s(pts[k][0], pts[k][1]), p2 = w2s(pts[k + 1][0], pts[k + 1][1]);
          if (segInterceptaRect(p1[0], p1[1], p2[0], p2[1], box)) { tocando = true; break; }
        }
        if (pr.closed && n > 2) {
          const p1 = w2s(pts[n - 1][0], pts[n - 1][1]), p2 = w2s(pts[0][0], pts[0][1]);
          if (segInterceptaRect(p1[0], p1[1], p2[0], p2[1], box)) tocando = true;
        }
        if (tocando) break;
      }
      pega = tocando;
    }
    if (pega && !out.includes(i)) out.push(i);
  }
  S.editor.cercaSel = out;
  renderSelectionBar();
  draw();
}

function finalizarCercaDesenho(fechar) {
  const ed = S.editor;
  const cd = ed.cercaDesenho;
  if (!cd) return;
  const pts = limparPontosCerca(cd.pontos);
  if (fechar && pts.length < 3) { toast.info("Cerca", "Para fechar a cerca informe pelo menos três pontos."); return; }
  if (pts.length < 2) { toast.info("Cerca", "Informe pelo menos dois pontos."); return; }
  ed.cercaDesenho = null;
  if (cd.modo === "simples") {
    const ent = criarEntidadeCercaPolilinha(pts, !!fechar);
    editor.executar("Desenhar cerca", () => { editor.adicionarEntidadeDesenho(ent); }, editorCtx);
    toast.success("Cerca criada", `${pts.length} ponto(s) na camada ${CERCA.camada} (${fechar ? "fechada" : "aberta"}) — linetype ${CERCA.linetype}.`);
  } else {
    const res = desenharPadraoCerca(pts, !!fechar, cd.cfg || S.editor.cercaCfg, false);
    if (res.erro) { toast.warning("Cerca padrão", res.erro); renderSelectionBar(); draw(); return; }
    const cfg = res.cfg || S.editor.cercaCfg;
    editor.executar(`Criar cerca padrão ${cfg.tipo}`, () => {
      for (const e of res.entidades) editor.adicionarEntidadeDesenho(e);
    }, editorCtx);
    const r = res.resultado;
    toast.success(`Cerca ${cfg.tipo} criada`, `${r.seccionamentos} seccionamento(s), ${r.aterramentos} aterramento(s), ${r.anotacoes} anotação(ões)${r.anotacao ? " · " + r.anotacao : ""}`);
    for (const av of r.avisos || []) toast.info("Cerca padrão", av);
  }
  mudarFerramenta("select");
}

function finalizarConversaoCerca(padrao) {
  if (!S.projeto) return;
  if (layoutAtivo()) { toast.info("Cerca", "Selecione a aba Modelo para converter cercas."); return; }
  const ed = S.editor;
  const idxs = Array.from(new Set(ed.cercaSel || [])).filter((i) => Number.isInteger(i) && i >= 0).sort((a, b) => a - b);
  const arr = listaDesenhoAtiva() || [];
  if (!idxs.length) { toast.info("Cerca", "Selecione ao menos uma linha, polilinha ou arco."); return; }
  if (padrao) {
    const entradas = idxs.map((i) => arr[i]).filter(Boolean);
    const res = converterSelecaoEmCercaPadrao(entradas, ed.cercaCfg || CERCA_CFG_PADRAO);
    if (res.erro) { toast.warning("Cerca padrão", res.erro); return; }
    const cfg = res.cfg || ed.cercaCfg;
    ed.cercaSel = [];
    editor.executar(`Converter cerca padrão ${cfg.tipo}`, () => {
      const rem = new Set(idxs);
      const base = S.projeto.desenho || [];
      S.projeto.desenho = base.filter((_, i) => !rem.has(i)).concat(res.entidades);
      S.projeto._desenhoRev = (S.projeto._desenhoRev || 0) + 1;
    }, editorCtx);
    const r = res.resultado;
    toast.success(`Cerca ${cfg.tipo} convertida`, `${r.seccionamentos} seccionamento(s), ${r.aterramentos} aterramento(s), ${r.anotacoes} anotação(ões)${r.anotacao ? " · " + r.anotacao : ""}`);
    for (const av of r.avisos || []) toast.info("Cerca padrão", av);
  } else {
    const prep = converterEntidadesSimplesParaCerca(arr, idxs);
    if (!prep.convertidas) { toast.info("Cerca", "Nenhuma linha/polilinha/arco válido na seleção."); return; }
    ed.cercaSel = [];
    editor.executar("Converter linhas para cerca", () => {
      S.projeto.desenho = prep.entidades;
      S.projeto._desenhoRev = (S.projeto._desenhoRev || 0) + 1;
    }, editorCtx);
    toast.success("Cerca convertida", `${prep.convertidas} entidade(s) para ${CERCA.camada} com linetype ${CERCA.linetype}` + (prep.ignoradas ? ` · ${prep.ignoradas} ignorada(s)` : ""));
  }
  mudarFerramenta("select");
}

function desenharPreviaCerca(ctx, cl) {
  const ed = S.editor;
  const f = ed.ferramenta;
  const ehDraw = f === "cerca" || f === "cerca-padrao";
  const ehConv = f === "cerca-converter" || f === "cerca-converter-padrao";
  if (!ehDraw && !ehConv) return;
  const mouse = ed.mouseMundo, scr = ed.mouseScreen;
  if (!mouse || !scr) return;
  const [mx, my] = scr;
  ctx.save();
  ctx.strokeStyle = cl ? "rgba(15,23,42,.22)" : "rgba(148,197,255,.25)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, Math.round(my) + 0.5); ctx.lineTo(S.canvas.w, Math.round(my) + 0.5);
  ctx.moveTo(Math.round(mx) + 0.5, 0); ctx.lineTo(Math.round(mx) + 0.5, S.canvas.h);
  ctx.stroke();
  ctx.restore();

  if (ehDraw && ed.cercaDesenho && ed.cercaDesenho.pontos.length) {
    const pt = pontoSnapCerca(mouse);
    const pts = ed.cercaDesenho.pontos;
    const seq = pts.concat([pt]);
    const sp = seq.map((q) => w2s(q[0], q[1]));
    ctx.save();
    ctx.strokeStyle = corDestaqueCanvas();
    ctx.lineWidth = 1.8;
    ctx.setLineDash([7, 4]);
    ctx.beginPath();
    for (let i = 0; i < sp.length; i++) { if (i === 0) ctx.moveTo(sp[i][0], sp[i][1]); else ctx.lineTo(sp[i][0], sp[i][1]); }
    ctx.stroke();
    ctx.setLineDash([]);
    for (let i = 0; i < pts.length; i++) {
      const q = sp[i];
      ctx.fillStyle = i === pts.length - 1 ? "#fbbf24" : corDestaqueCanvas();
      ctx.strokeStyle = "#0b1220"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(q[0], q[1], 3.4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    const comp = comprimentoCaminho(seq);
    const info = `${ed.cercaDesenho.modo === "padrao" ? "Cerca padrão " + (ed.cercaDesenho.cfg?.tipo || "") : "Cerca"}: ${pts.length} pt · ${comp.toFixed(2)} m · Enter finaliza · F fecha · U desfaz`;
    ctx.font = '600 11px "Consolas", monospace';
    const tw = ctx.measureText(info).width + 12;
    const bx = Math.min(S.canvas.w - tw - 4, mx + 16);
    const by = Math.max(4, my - 30);
    ctx.fillStyle = "rgba(8,13,20,.88)"; ctx.strokeStyle = "rgba(56,189,248,.6)"; ctx.lineWidth = 1;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(bx, by, tw, 22, 5); else ctx.rect(bx, by, tw, 22);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = cl ? "#7c5a00" : "#cfe9ff";
    ctx.textAlign = "left"; ctx.textBaseline = "middle";
    ctx.fillText(info, bx + 6, by + 11);
    ctx.restore();
  }

  const cm = ed.cercaMarquee;
  if (ehConv && cm && cm.moveu) {
    const x = Math.min(cm.x1, cm.x2), y = Math.min(cm.y1, cm.y2);
    const w = Math.abs(cm.x2 - cm.x1), h = Math.abs(cm.y2 - cm.y1);
    ctx.save();
    const janela = cm.x2 >= cm.x1;
    ctx.fillStyle = janela ? "rgba(56,189,248,0.10)" : "rgba(74,222,128,0.10)";
    ctx.strokeStyle = janela ? corDestaqueCanvas() : "#34d399";
    ctx.lineWidth = 1; ctx.setLineDash(janela ? [] : [5, 4]);
    ctx.fillRect(x, y, w, h); ctx.strokeRect(x + 0.5, y + 0.5, w, h);
    ctx.restore();
  }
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
  ctx.strokeStyle = corDestaqueCanvas();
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
  // Linha ja escolhida (1a do par) em destaque.
  for (const s of S.editor.danPick || []) {
    if (!s || !s.a || !s.b) continue;
    const a = w2s(s.a[0], s.a[1]), b = w2s(s.b[0], s.b[1]);
    ctx.save();
    ctx.strokeStyle = corDestaqueCanvas();
    ctx.lineWidth = 2.2;
    ctx.setLineDash([6, 4]);
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    ctx.restore();
  }
  // Arcos das medidas selecionadas no DAN interativo.
  for (const par of S.editor.danMedidas || []) {
    const m = medirAnguloEntreSegmentos(par && par.s1, par && par.s2);
    if (!m || !m.ok) continue;
    const c = w2s(m.x, m.y);
    const rPx = Math.max(18, Math.min(110, m.raio * S.view.scale * 0.25));
    const a0 = -m.ang1, sweep = -m.delta;
    const cor = cl ? "#92400e" : "#fde68a";
    ctx.save();
    ctx.strokeStyle = cor;
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    const passos = Math.max(10, Math.ceil(Math.abs(m.interno) / 4));
    for (let k = 0; k <= passos; k++) {
      const ang = a0 + sweep * (k / passos);
      const px = c[0] + Math.cos(ang) * rPx, py = c[1] + Math.sin(ang) * rPx;
      if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();
    // pequenos raios ligando o vertice ao arco
    ctx.setLineDash([3, 3]);
    ctx.lineWidth = 1;
    for (const ang of [a0, a0 + sweep]) {
      ctx.beginPath();
      ctx.moveTo(c[0], c[1]);
      ctx.lineTo(c[0] + Math.cos(ang) * rPx, c[1] + Math.sin(ang) * rPx);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    const mid = a0 + sweep / 2;
    const label = `∠ ${m.interno.toFixed(1)}° · defl. ${m.deflexao.toFixed(1)}°`;
    ctx.font = '600 11px "Consolas", monospace';
    const tw = ctx.measureText(label).width;
    const lx = c[0] + Math.cos(mid) * (rPx + 18), ly = c[1] + Math.sin(mid) * (rPx + 18);
    const bx = Math.max(2, Math.min(S.canvas.w - tw - 12, lx - tw / 2 - 5));
    const by = Math.max(2, Math.min(S.canvas.h - 20, ly - 9));
    ctx.fillStyle = "rgba(8,13,20,.9)";
    ctx.strokeStyle = "rgba(250,204,21,.7)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(bx, by, tw + 10, 17, 4); else ctx.rect(bx, by, tw + 10, 17);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = cor;
    ctx.textAlign = "left"; ctx.textBaseline = "middle";
    ctx.fillText(label, bx + 5, by + 9);
    ctx.restore();
  }
  ctx.restore();
}

function desenharAncorasBlocos(ctx, cl) {
  if (!S.projeto || S.editor.mostrarAncoras === false) return;
  const arr = listaDesenhoAtiva() || [];
  if (!arr.length) return;
  const dl = obterDisplayListDxf(arr, chaveDisplayListDxf(), (ent) => editor.entidadeVisivel(ent));
  ctx.save();
  for (let pos = 0; pos < dl.ancoras.length; pos++) {
    const ent = arr[dl.ancoras[pos]];
    if (!ent) continue;
    const [sx, sy] = w2s(ent.insercao[0], ent.insercao[1]);
    if (sx < -20 || sx > S.canvas.w + 20 || sy < -20 || sy > S.canvas.h + 20) continue;
    ctx.strokeStyle = "#22d3ee";
    ctx.fillStyle = cl ? "#f3f3f4" : "#0b0b0d";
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

/* Ponto verde no ponto do meio (centro) do poste sob o cursor, enquanto a
   ferramenta Cabo BT ou a reancoragem de um cabo BT esta ativa. */
function desenharAncorasBT(ctx, cl) {
  if (!S.projeto) return;
  const ed = S.editor;
  const reanBT = !!(ed.reancorarCabo && S.projeto.trechos[ed.reancorarCabo.idx] && S.projeto.trechos[ed.reancorarCabo.idx].rede === "BT");
  const ativa = ed.ferramenta === "cabo-bt"
    || (ed.pendenteCabo && ed.pendenteCabo.rede === "BT")
    || reanBT;
  if (!ativa) return;
  const mouse = ed.mouseScreen;
  if (!mouse) return;
  const alvo = acharPosteAncoraBT(mouse[0], mouse[1], 14);
  if (!alvo) return;
  const p = acharPoste(alvo.numero);
  if (!p) return;
  const ancoras = ancorasMundoPoste(p, blocoEfetivoPoste(p, S.projeto));
  if (!ancoras.length) return;

  let idxDestaque = -1, dMin = Infinity;
  for (let i = 0; i < ancoras.length; i++) {
    const s = w2s(ancoras[i][0], ancoras[i][1]);
    const d = Math.hypot(s[0] - mouse[0], s[1] - mouse[1]);
    if (d < dMin) { dMin = d; idxDestaque = i; }
  }

  const cor = cl ? "#00a61a" : "#2fe64b";
  ctx.save();
  for (let i = 0; i < ancoras.length; i++) {
    const [sx, sy] = w2s(ancoras[i][0], ancoras[i][1]);
    const destaque = i === idxDestaque;
    ctx.beginPath();
    ctx.arc(sx, sy, destaque ? 7 : 5.6, 0, Math.PI * 2);
    if (destaque) {
      ctx.fillStyle = cl ? "rgba(0,166,26,0.18)" : "rgba(47,230,75,0.22)";
      ctx.fill();
    }
    ctx.strokeStyle = cor;
    ctx.lineWidth = destaque ? 2.6 : 2;
    ctx.stroke();
    if (destaque) {
      ctx.beginPath();
      ctx.arc(sx, sy, 2.2, 0, Math.PI * 2);
      ctx.fillStyle = cor;
      ctx.fill();
    }
  }
  ctx.restore();
}

function desenharDestaquesDxf(ctx) {
  const arr = listaDesenhoAtiva() || [];
  const selecionadas = [];
  const indicesSelecionados = [];
  const add = (ent, idx) => {
    if (ent && !selecionadas.includes(ent)) { selecionadas.push(ent); indicesSelecionados.push(idx); }
  };
  if (S.editor.dxfSel) add(arr[S.editor.dxfSel.entIdx], S.editor.dxfSel.entIdx);
  for (const idx of S.editor.cercaSel || []) add(arr[idx], idx);
  if (!selecionadas.length) return;
  const salvos = S.picks;
  const gripsNovos = [];
  const handlesNovos = [];
  S.picks = { postes: [], estruturas: [], removidos: [], cabos: [], anotacoes: [], anotCabo: [], anotDxf: [], grips: gripsNovos, textos: [], textoHandles: handlesNovos, entidades: [] };
  try {
    desenharEntidadesDxf(ctx, selecionadas, true, "all", true, new Set(selecionadas), indicesSelecionados);
    if (salvos && Array.isArray(salvos.grips)) salvos.grips.push(...gripsNovos);
    if (salvos && Array.isArray(salvos.textoHandles)) salvos.textoHandles.push(...handlesNovos);
  } finally {
    S.picks = salvos;
  }
}

function desenharViewportAtivoOverlay(ctx) {
  const info = viewportAtivoInfo();
  if (!info) return;
  const r = retanguloViewportTela(info.pr);
  const cl = fundoClaro();
  ctx.save();
  ctx.strokeStyle = corDestaqueCanvas();
  ctx.lineWidth = 2.4;
  ctx.setLineDash([8, 4]);
  ctx.strokeRect(r.x1 + 1, r.y1 + 1, Math.max(1, r.x2 - r.x1 - 2), Math.max(1, r.y2 - r.y1 - 2));
  ctx.setLineDash([]);
  ctx.font = '600 10px "Consolas", monospace';
  const msg = "VIEWPORT ATIVO · arraste move a vista · roda = zoom · duplo clique/Esc sai";
  const tw = ctx.measureText(msg).width;
  const bx = r.x1 + 6, by = r.y1 + 6;
  ctx.fillStyle = "rgba(8,13,20,.86)";
  ctx.strokeStyle = "rgba(56,189,248,.75)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(bx, by, tw + 12, 18, 4); else ctx.rect(bx, by, tw + 12, 18);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#dff3ff";
  ctx.textAlign = "left"; ctx.textBaseline = "middle";
  ctx.fillText(msg, bx + 6, by + 9);
  ctx.restore();
}

/* ------------------------------------------- Deslocar poste interativo ---- */
function iniciarDeslocamentoPoste(numero, papel) {
  if (!S.projeto) return;
  if (layoutAtivo()) { toast.info("Deslocar poste", "Selecione a aba Modelo para deslocar o poste."); return; }
  const p = acharPoste(numero);
  if (!p || p.operacao !== "Substituir") {
    toast.warning("Deslocar poste", "Disponível apenas para poste em Substituir.");
    return;
  }
  if (S.editor.deslocandoPoste) finalizarDeslocamentoPoste();
  if (S.editor.reancorarCabo) cancelarReancoramento();
  if (S.editor.ferramenta !== "select") mudarFerramenta("select");
  const papelNorm = papel === "instalado" ? "instalado" : "removido";
  const pos = papelNorm === "instalado" ? posicaoPosteInstalado(p) : posicaoPosteRemovido(p);
  if (!pos) return;
  S.editor.deslocandoPoste = {
    numero: p.numero, papel: papelNorm,
    posAtual: [Number(pos[0]) || 0, Number(pos[1]) || 0],
    passos: 0, previewAlvo: null,
  };
  S.hover = null;
  const cv = $("#epCanvas"); if (cv) cv.style.cursor = "crosshair";
  renderSelectionBar(); draw();
  toast.info(
    "Deslocar poste",
    "Clique no desenho o ponto/direção de destino. Cada clique move o bloco e cria seta + MTEXT vermelho. Enter, duplo clique ou botão direito conclui; Esc sai."
  );
}
function finalizarDeslocamentoPoste() {
  const d = S.editor.deslocandoPoste;
  if (!d) return;
  S.editor.deslocandoPoste = null;
  S.hover = null;
  const cv = $("#epCanvas"); if (cv) cv.style.cursor = cursorFerramenta();
  renderSelectionBar(); draw();
  if (d.passos > 0) {
    const p = acharPoste(d.numero);
    toast.success("Poste deslocado", `${p ? p.id : "P" + d.numero} · ${d.passos} direção(ões) · seta(s) e MTEXT vermelho criados`);
  } else {
    toast.info("Deslocar poste", "Nenhuma direção aplicada.");
  }
}
function alvoDeslocamentoPoste(mx, my, altKey) {
  const d = S.editor.deslocandoPoste;
  if (!d) return null;
  const mundo = s2w(mx, my);
  const sp = editor.snapMundo(mundo, {
    excluirPostes: new Set([d.numero]),
    semSnap: !!altKey,
    usarGrade: !altKey,
  });
  let x = sp.x, y = sp.y;
  if (S.editor.orto) {
    const dx = x - d.posAtual[0], dy = y - d.posAtual[1];
    if (Math.abs(dx) >= Math.abs(dy)) y = d.posAtual[1];
    else x = d.posAtual[0];
  }
  return [x, y];
}
function aplicarPontoDeslocamentoPoste(mx, my, ev) {
  const d = S.editor.deslocandoPoste;
  if (!d) return;
  const alvo = alvoDeslocamentoPoste(mx, my, ev && ev.altKey);
  if (!alvo) return;
  const dx = alvo[0] - d.posAtual[0], dy = alvo[1] - d.posAtual[1];
  const dist = Math.hypot(dx, dy);
  if (!(dist >= 0.01)) return;
  const ang = ((Math.atan2(dy, dx) * 180 / Math.PI) % 360 + 360) % 360;
  const r = editor.deslocarBlocoLivrePoste(d.numero, d.papel, [{
    direcao: `${Math.round(ang * 10) / 10}°`,
    angulo: ang,
    distancia: Number(dist.toFixed(4)),
  }], {});
  if (!r) { toast.warning("Deslocar poste", "Não foi possível aplicar essa direção."); return; }
  const p = acharPoste(d.numero);
  const pos = p ? (d.papel === "instalado" ? posicaoPosteInstalado(p) : posicaoPosteRemovido(p)) : r.posFim;
  if (pos) d.posAtual = [Number(pos[0]) || 0, Number(pos[1]) || 0];
  d.passos++;
  d.previewAlvo = null;
  afterEditor();
}
function desenharPreviaDeslocamentoPoste(ctx, cl) {
  const ed = S.editor;
  const d = ed && ed.deslocandoPoste;
  if (!d || !S.projeto) return;
  const alvo = d.previewAlvo;
  if (!alvo) return;
  const dx = alvo[0] - d.posAtual[0], dy = alvo[1] - d.posAtual[1];
  const dist = Math.hypot(dx, dy);
  if (!(dist > 0.01)) return;
  const a = w2s(d.posAtual[0], d.posAtual[1]);
  const b = w2s(alvo[0], alvo[1]);
  const sdx = b[0] - a[0], sdy = b[1] - a[1], sl = Math.hypot(sdx, sdy) || 1;
  const sxu = sdx / sl, syu = sdy / sl;
  ctx.save();
  ctx.strokeStyle = cl ? "rgba(3,105,161,.95)" : "rgba(125,211,252,.95)";
  ctx.fillStyle = cl ? "#0369a1" : "#7dd3fc";
  ctx.lineWidth = 1.8;
  ctx.setLineDash([7, 4]);
  ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
  ctx.setLineDash([]);
  const wing = 10;
  ctx.beginPath();
  ctx.moveTo(b[0] - sxu * wing - syu * wing * 0.55, b[1] - syu * wing + sxu * wing * 0.55);
  ctx.lineTo(b[0], b[1]);
  ctx.lineTo(b[0] - sxu * wing + syu * wing * 0.55, b[1] - syu * wing - sxu * wing * 0.55);
  ctx.stroke();
  ctx.beginPath(); ctx.arc(b[0], b[1], 4.5, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = "#ffe066";
  ctx.strokeStyle = "#0b1220";
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(a[0], a[1], 4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  const angDeg = ((Math.atan2(dy, dx) * 180 / Math.PI) % 360 + 360) % 360;
  const info = `${fmtMover(dist)} m · ${angDeg.toFixed(1).replace(".", ",")}°`;
  ctx.font = '600 11px "Consolas", monospace';
  const tw = ctx.measureText(info).width + 12;
  const bx = Math.min(S.canvas.w - tw - 4, Math.max(4, (a[0] + b[0]) / 2 - tw / 2));
  const by = Math.min(S.canvas.h - 24, Math.max(4, (a[1] + b[1]) / 2 - 26));
  ctx.fillStyle = "rgba(8,13,20,.9)";
  ctx.strokeStyle = "rgba(56,189,248,.65)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(bx, by, tw, 19, 5); else ctx.rect(bx, by, tw, 19);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#cfe9ff";
  ctx.textAlign = "left"; ctx.textBaseline = "middle";
  ctx.fillText(info, bx + 6, by + 10);
  ctx.restore();
}

/* ------------------------------------ Base capturada do mapa operacional ---- */
function baseCapturadaAtual() {
  const bc = S.projeto && S.projeto.baseCapturada;
  return bc && bc.dados ? bc : null;
}
function nomePosteBaseCapturada(item) {
  if (!item) return "poste da base";
  const id = String(item.id || "").trim();
  if (id) return id;
  const tipo = String(item.tipo || "").trim();
  return tipo ? `${tipo} (sem nº)` : "poste da base";
}
function toastBaseSemProjeto() {
  toast.warning("Base do mapa", "Abra ou crie um projeto no NeoCAD primeiro.");
}
function iniciarMoverBase() {
  if (!S.projeto) { toastBaseSemProjeto(); return; }
  if (layoutAtivo()) { toast.info("Mover base", "Selecione a aba Modelo para mover a base capturada."); return; }
  const bc = baseCapturadaAtual();
  if (!bc) { toast.info("Mover base", "Envie uma área do mapa operacional para o projeto primeiro (Mapa > Projeto > Enviar para NeoCAD)."); return; }
  if (S.editor.movendoBase) { finalizarMoverBase(); return; }
  if (S.editor.atribuindoPoste) finalizarAtribuicaoPoste();
  if (S.editor.deslocandoPoste) finalizarDeslocamentoPoste();
  if (S.editor.reancorarCabo) cancelarReancoramento();
  if (S.editor.moverCAD) finalizarMoverCAD();
  S.editor.movendoBase = { arrastando: null };
  S.hover = null; S.baseHover = null;
  const cv = $("#epCanvas"); if (cv) cv.style.cursor = "grab";
  atualizarToolbarEditor(); renderSelectionBar(); draw();
  toast.info("Mover base", "Arraste no desenho para deslocar a base capturada. Enter, duplo clique ou botão direito conclui; Esc sai.");
}
function finalizarMoverBase(cancelarArrasto) {
  const mb = S.editor.movendoBase;
  if (!mb) return;
  let commit = false;
  if (mb.arrastando) {
    const a = mb.arrastando;
    mb.arrastando = null;
    const bc = baseCapturadaAtual();
    if (bc && a.moveu && !cancelarArrasto) commit = true;
    else if (bc) aplicarTransformBase(bc, a.tx0);
  }
  S.editor.movendoBase = null;
  const cv = $("#epCanvas"); if (cv) cv.style.cursor = cursorFerramenta();
  if (commit) editor.executar("Mover base do mapa", () => {}, editorCtx);
  atualizarToolbarEditor(); renderSelectionBar(); draw();
}
function removerBaseCapturada() {
  if (!S.projeto) { toastBaseSemProjeto(); return; }
  const bc = baseCapturadaAtual();
  if (!bc) { toast.info("Base do mapa", "Nenhuma base capturada neste projeto."); return; }
  if (S.editor.movendoBase) finalizarMoverBase(true);
  if (S.editor.atribuindoPoste) finalizarAtribuicaoPoste();
  editor.executar("Remover base do mapa", () => { S.projeto.baseCapturada = null; }, editorCtx);
  S.baseHover = null;
  toast.success("Base removida", "A base capturada foi retirada do projeto.");
}
function pickPosteProjetoEm(mx, my) {
  const hit = pick(mx, my);
  if (hit && (hit.tipo === "poste" || hit.tipo === "posteLivre")) {
    const p = acharPoste(hit.numero);
    if (p) return p;
  }
  let melhor = null, melhorD = Infinity;
  for (const pp of S.picks.postes || []) {
    const d = pickAcertaPoste(pp, mx, my, 4);
    if (d < melhorD) {
      const p = acharPoste(pp.numero);
      if (p) { melhorD = d; melhor = p; }
    }
  }
  return melhor;
}
function iniciarAtribuicaoPoste(basePre = null) {
  if (!S.projeto) { toastBaseSemProjeto(); return; }
  if (layoutAtivo()) { toast.info("Atribuir poste", "Selecione a aba Modelo para atribuir postes da base."); return; }
  const bc = baseCapturadaAtual();
  if (!bc) { toast.info("Atribuir poste", "Envie uma área do mapa operacional para o projeto primeiro (Mapa > Projeto > Enviar para NeoCAD)."); return; }
  if (!(bc.dados.postes || []).length) { toast.warning("Atribuir poste", "A base capturada não tem postes para atribuir."); return; }
  if (S.editor.atribuindoPoste && !basePre) { finalizarAtribuicaoPoste(); return; }
  if (S.editor.movendoBase) finalizarMoverBase();
  if (S.editor.deslocandoPoste) finalizarDeslocamentoPoste();
  if (S.editor.reancorarCabo) cancelarReancoramento();
  if (S.editor.moverCAD) finalizarMoverCAD();
  S.editor.atribuindoPoste = {
    etapa: basePre && basePre.indice != null ? "projeto" : "base",
    basePick: basePre && basePre.indice != null ? basePre : null,
    hoverBase: null, hoverPoste: null,
  };
  S.hover = null; S.baseHover = null;
  const cv = $("#epCanvas"); if (cv) cv.style.cursor = "crosshair";
  atualizarToolbarEditor(); renderSelectionBar(); draw();
  toast.info("Atribuir poste", "Clique em um poste da base capturada e depois no poste do desenho correspondente. A base se ajusta a cada par: 1 par desloca; 2 ou mais giram e escalam. Enter, duplo clique ou botão direito conclui; Esc sai.");
}
function finalizarAtribuicaoPoste() {
  const a = S.editor.atribuindoPoste;
  if (!a) return;
  S.editor.atribuindoPoste = null;
  S.hover = null; S.baseHover = null;
  const cv = $("#epCanvas"); if (cv) cv.style.cursor = cursorFerramenta();
  atualizarToolbarEditor(); renderSelectionBar(); draw();
  const bc = baseCapturadaAtual();
  const n = bc && Array.isArray(bc.pares) ? bc.pares.length : 0;
  if (n) toast.info("Atribuir poste", `Concluído · ${n} par(es) atribuído(s); base ajustada ao desenho.`);
}
function clicarAtribuicaoPoste(mx, my) {
  const a = S.editor.atribuindoPoste;
  if (!a) return;
  const bc = baseCapturadaAtual();
  if (!bc) { finalizarAtribuicaoPoste(); return; }
  if (a.etapa === "base") {
    const hit = itensBaseNoPonto(mx, my).find((h) => h.tipo === "basePoste" && h.origem === "capturada");
    if (!hit) { toast.info("Atribuir poste", "Clique sobre um poste da base capturada."); return; }
    a.basePick = hit;
    a.etapa = "projeto";
    a.hoverBase = null; a.hoverPoste = null;
    const cv = $("#epCanvas"); if (cv) cv.style.cursor = "crosshair";
    renderSelectionBar();
    draw();
    return;
  }
  const p = pickPosteProjetoEm(mx, my);
  if (!p) { toast.info("Atribuir poste", "Clique sobre um poste do desenho."); return; }
  const hit = a.basePick;
  const indice = Number(hit && hit.indice);
  const pBase = Number.isInteger(indice) ? bc.dados.postes[indice] : null;
  if (!pBase) { toast.warning("Atribuir poste", "Poste da base não encontrado. Clique novamente em um poste da base."); a.etapa = "base"; a.basePick = null; draw(); return; }
  const par = {
    baseIdx: indice,
    baseId: String(pBase.id || "").trim() || `Base ${indice + 1}`,
    posteNumero: Number(p.numero),
    lx: Number(pBase.x) || 0, ly: Number(pBase.y) || 0,
    wx: Number(p.x) || 0, wy: Number(p.y) || 0,
  };
  const pares = (Array.isArray(bc.pares) ? bc.pares : [])
    .filter((q) => Number(q.baseIdx) !== par.baseIdx && Number(q.posteNumero) !== par.posteNumero);
  pares.push(par);
  const nova = calcularTransformDePares(pares);
  if (!nova) { toast.warning("Atribuir poste", "Não foi possível calcular o ajuste com esse par."); return; }
  editor.executar(`Atribuir poste base ${par.baseId} → P${p.numero}`, () => {
    bc.pares = pares;
    aplicarTransformBase(bc, nova);
  }, editorCtx);
  a.etapa = "base";
  a.basePick = null;
  a.hoverBase = null; a.hoverPoste = null;
  const n = pares.length;
  toast.success("Poste atribuído", `${par.baseId} → P${p.numero} · base ajustada (${n} par${n === 1 ? "" : "es"})`);
  if ($("#epHud")) $("#epHud").textContent = "Poste atribuído. Clique em outro poste da base (Enter/botão direito conclui · Esc sai)";
  renderSelectionBar(); draw();
}
function desenharPreviaBaseCapturada(ctx, cl) {
  const ed = S.editor;
  const bc = baseCapturadaAtual();
  if (!bc) return;
  const movendo = ed.movendoBase;
  const atribuindo = ed.atribuindoPoste;
  if (!movendo && !atribuindo) return;
  ctx.save();
  if (movendo) {
    const b = bboxMundoBaseCapturada(bc);
    if (b) {
      const p1 = w2s(b.minx, b.maxy), p2 = w2s(b.maxx, b.miny);
      ctx.strokeStyle = cl ? "rgba(3,105,161,.75)" : "rgba(125,211,252,.8)";
      ctx.lineWidth = 1.2;
      ctx.setLineDash([7, 5]);
      ctx.strokeRect(p1[0], p1[1], p2[0] - p1[0], p2[1] - p1[1]);
      ctx.setLineDash([]);
    }
  }
  if (atribuindo) {
    const vista = vistaMundoBaseCapturada(bc);
    // Pares já atribuídos: marca o poste da base e o poste do desenho correspondente.
    for (const par of bc.pares || []) {
      const pBase = (bc.dados.postes || [])[Number(par.baseIdx)];
      const pp = acharPoste(Number(par.posteNumero));
      if (!pBase) continue;
      const vp = vista && vista.postes ? vista.postes[Number(par.baseIdx)] : null;
      const pa = w2s(vp ? vp.x : pBase.x, vp ? vp.y : pBase.y);
      ctx.strokeStyle = cl ? "#15803d" : "#4ade80";
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(pa[0], pa[1], 12, 0, Math.PI * 2); ctx.stroke();
      if (pp) {
        const pb = w2s(pp.x, pp.y);
        ctx.beginPath(); ctx.arc(pb[0], pb[1], 15, 0, Math.PI * 2); ctx.stroke();
        const dd = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]);
        if (dd > 2) {
          ctx.setLineDash([4, 3]);
          ctx.beginPath(); ctx.moveTo(pa[0], pa[1]); ctx.lineTo(pb[0], pb[1]); ctx.stroke();
          ctx.setLineDash([]);
        }
      }
    }
    if (atribuindo.etapa === "base" && atribuindo.hoverBase) {
      const hb = atribuindo.hoverBase;
      ctx.strokeStyle = cl ? "#b45309" : "#fbbf24";
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(hb.sx, hb.sy, 16, 0, Math.PI * 2); ctx.stroke();
    }
    if (atribuindo.etapa === "projeto") {
      const hit = atribuindo.basePick;
      if (hit) {
        const vpHit = vista && vista.postes ? vista.postes[Number(hit.indice)] : null;
        const pa = vpHit ? w2s(vpHit.x, vpHit.y) : [hit.sx, hit.sy];
        ctx.strokeStyle = cl ? "#b45309" : "#fbbf24";
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(pa[0], pa[1], 16, 0, Math.PI * 2); ctx.stroke();
        if (atribuindo.hoverPoste) {
          const pp = acharPoste(Number(atribuindo.hoverPoste));
          if (pp) {
            const pb = w2s(pp.x, pp.y);
            ctx.strokeStyle = cl ? "#0369a1" : "#7dd3fc";
            ctx.lineWidth = 2;
            ctx.beginPath(); ctx.arc(pb[0], pb[1], 17, 0, Math.PI * 2); ctx.stroke();
            ctx.setLineDash([6, 4]);
            ctx.beginPath(); ctx.moveTo(pa[0], pa[1]); ctx.lineTo(pb[0], pb[1]); ctx.stroke();
            ctx.setLineDash([]);
          }
        }
      }
    }
  }
  ctx.restore();
}

function iniciarInsercaoBlocoProjeto(bloco, escala) {
  if (!S.projeto || !bloco || !Array.isArray(bloco.prims) || !bloco.prims.length) {
    toast.warning("Inserir bloco", "Bloco sem geometria para inserir.");
    return false;
  }
  const ed = S.editor;
  if (ed.movendoBase) finalizarMoverBase(true);
  if (ed.atribuindoPoste) finalizarAtribuicaoPoste();
  if (ed.deslocandoPoste) finalizarDeslocamentoPoste();
  finalizarMoverCAD();
  ed.ferramenta = "select";
  ed.pendenteDesenho = null; ed.pendenteCabo = null; ed.pendenteViewport = null;
  ed.marquee = null; ed.dxfSel = null; ed.selecionados = new Set(); ed.cercaSel = [];
  ed.textoSelecionado = null; S.selecionado = null;
  ed.blocoInserir = {
    nome: String(bloco.nome || "BLOCO"),
    prims: clonarEntidade(bloco.prims || []),
    bbox: Array.isArray(bloco.bbox) ? bloco.bbox.slice() : null,
    escala: normalizarEscalaBloco(escala),
  };
  ed.moverCAD = null;
  const cv = $("#epCanvas"); if (cv) cv.style.cursor = "crosshair";
  if ($("#epHud")) $("#epHud").textContent = `Inserir bloco ${ed.blocoInserir.nome} (escala ${formatarFatorEscala(ed.blocoInserir.escala)}x): clique no desenho · Esc cancela`;
  try { atualizarToolbarEditor(); } catch (e) { /* */ }
  renderSelectionBar();
  draw();
  toast.info("Inserir bloco", `${ed.blocoInserir.nome} · clique no ponto de inserção (Esc cancela)`);
  return true;
}
function desenharPreviaBlocoInserir(ctx, cl) {
  const ed = S.editor;
  const b = ed && ed.blocoInserir;
  if (!b || !S.projeto) return;
  const mouse = ed.mouseMundo;
  if (!mouse) return;
  const sp = editor.snapMundo(mouse);
  desenharBloco(ctx, { prims: b.prims, bbox: b.bbox }, sp.x, sp.y, 0, b.escala, b.escala, {
    k: 1, highlight: corDestaqueCanvas(), shadow: true, shadowColor: corDestaqueCanvas(), shadowBlur: 8,
  });
  const [sx, sy] = w2s(sp.x, sp.y);
  ctx.save();
  ctx.strokeStyle = corDestaqueCanvas();
  ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.arc(sx, sy, 5, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(sx - 9, sy); ctx.lineTo(sx + 9, sy);
  ctx.moveTo(sx, sy - 9); ctx.lineTo(sx, sy + 9);
  ctx.stroke();
  ctx.restore();
}
function desenharPreviaMoverCAD(ctx, cl) {
  const ed = S.editor;
  if (!ed || ed.ferramenta !== "mover" || !ed.moverCAD || !S.projeto) return;
  if (ed.arrastando || ed.arrastandoMulti || ed.arrastandoRemovido || ed.arrastandoDxf
    || ed.textoDrag || ed.marquee || ed.arrastandoAnot || ed.arrastandoCercaAnot) return;
  const mouse = ed.mouseMundo;
  if (!mouse) return;
  if (ed.moverCAD.definindoBase) {
    const q = w2s(mouse[0], mouse[1]);
    ctx.save();
    ctx.strokeStyle = corDestaqueCanvas();
    ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.arc(q[0], q[1], 7, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(q[0] - 11, q[1]); ctx.lineTo(q[0] + 11, q[1]);
    ctx.moveTo(q[0], q[1] - 11); ctx.lineTo(q[0], q[1] + 11);
    ctx.stroke();
    ctx.restore();
    return;
  }
  const base = baseSelecaoMoverCAD();
  if (!base) return;
  const dx = mouse[0] - base[0], dy = mouse[1] - base[1];
  const d = Math.hypot(dx, dy);
  if (!(d > 1e-6)) return;
  let ux = dx / d, uy = dy / d;
  if (ed.orto) {
    if (Math.abs(ux) >= Math.abs(uy)) { ux = ux >= 0 ? 1 : -1; uy = 0; }
    else { uy = uy >= 0 ? 1 : -1; ux = 0; }
  }
  const fim = [base[0] + ux * d, base[1] + uy * d];
  const a = w2s(base[0], base[1]), b = w2s(fim[0], fim[1]);
  const ang = Math.atan2(uy, ux);
  const sdx = b[0] - a[0], sdy = b[1] - a[1], sl = Math.hypot(sdx, sdy) || 1;
  const sxu = sdx / sl, syu = sdy / sl;
  ctx.save();
  ctx.strokeStyle = cl ? "rgba(3,105,161,.9)" : "rgba(125,211,252,.9)";
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 4]);
  ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
  ctx.setLineDash([]);
  const wing = 9;
  ctx.beginPath();
  ctx.moveTo(b[0] - sxu * wing - syu * wing * 0.55, b[1] - syu * wing + sxu * wing * 0.55);
  ctx.lineTo(b[0], b[1]);
  ctx.lineTo(b[0] - sxu * wing + syu * wing * 0.55, b[1] - syu * wing - sxu * wing * 0.55);
  ctx.stroke();
  ctx.fillStyle = "#ffe066";
  ctx.strokeStyle = "#0b1220";
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(a[0], a[1], 4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  const dist = d.toFixed(2).replace(".", ",");
  const angDeg = ((ang * 180 / Math.PI) % 360 + 360) % 360;
  const info = `${dist} m · ${angDeg.toFixed(1).replace(".", ",")}°`;
  ctx.font = '600 11px "Consolas", monospace';
  const tw = ctx.measureText(info).width + 12;
  const bx = Math.min(S.canvas.w - tw - 4, Math.max(4, (a[0] + b[0]) / 2 - tw / 2));
  const by = Math.min(S.canvas.h - 24, Math.max(4, (a[1] + b[1]) / 2 - 26));
  ctx.fillStyle = "rgba(8,13,20,.88)";
  ctx.strokeStyle = "rgba(56,189,248,.6)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(bx, by, tw, 19, 5); else ctx.rect(bx, by, tw, 19);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#cfe9ff";
  ctx.textAlign = "left"; ctx.textBaseline = "middle";
  ctx.fillText(info, bx + 6, by + 10);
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
  S.picks.calculoLabels = [];
  if (S._picksFundo) {
    S.picks.entidades = (S._picksFundo.entidades || []).slice();
    S.picks.grips = (S._picksFundo.grips || []).slice();
  }

  if (layoutAtivo()) {
    // Layouts de blocos/catalogos podem ter milhares de INSERTs: marcar a
    // ancora de cada bloco aqui virava milhares de arcos/tracos a cada frame
    // de overlay (hover, zoom, selecao). O ponto de insercao ja e o grip do
    // bloco quando selecionado.
    const pv = S.editor.pendenteViewport;
    if (pv && S.editor.mouseMundo) {
      const mw = S.editor.mouseMundo;
      const a = w2s(Math.min(pv.x1, mw[0]), Math.max(pv.y1, mw[1]));
      const b = w2s(Math.max(pv.x1, mw[0]), Math.min(pv.y1, mw[1]));
      const rx = Math.min(a[0], b[0]), ry = Math.min(a[1], b[1]);
      const rw = Math.abs(b[0] - a[0]), rh = Math.abs(b[1] - a[1]);
      ctx.save();
      ctx.fillStyle = "rgba(56,189,248,0.10)"; ctx.strokeStyle = corDestaqueCanvas(); ctx.lineWidth = 1.2;
      ctx.setLineDash([6, 4]);
      ctx.fillRect(rx, ry, rw, rh); ctx.strokeRect(rx + 0.5, ry + 0.5, rw, rh);
      ctx.restore();
    }
    desenharDestaquesDxf(ctx);
    desenharGrips(ctx);
    desenharViewportAtivoOverlay(ctx);
    const mqL = S.editor.marquee;
    if (mqL) {
      const x = Math.min(mqL.x1, mqL.x2), y = Math.min(mqL.y1, mqL.y2);
      const w = Math.abs(mqL.x2 - mqL.x1), h = Math.abs(mqL.y2 - mqL.y1);
      ctx.save();
      ctx.fillStyle = "rgba(56,189,248,0.12)"; ctx.strokeStyle = corDestaqueCanvas(); ctx.lineWidth = 1;
      ctx.fillRect(x, y, w, h); ctx.strokeRect(x + 0.5, y + 0.5, w, h);
      ctx.restore();
    }
    return;
  }

  atualizarVinculos();
  if (S.editor.mostrarDesenho !== false) {
    desenharEntidadesDxf(ctx, S.projeto.desenho, true, "overlay");
  }

  // Camada temporaria do calculo abaixo das anotacoes/postes do projeto:
  // evita cobrir textos e mantem os rotulos arrastaveis (fora do DXF).
  desenharCalculoOverlay(ctx, cl);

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
    const hovAnot = S.hover && S.hover.tipo === "anotCabo" && S.hover.idx === ti;
    let cor = t.rede === "MT" ? corAciAdaptativa(1, cl) : corAciAdaptativa(3, cl);
    const realceHover = hov || hovAnot;
    if (realceHover) cor = cl ? "#0284c7" : "#7dd3fc";
    else if (sel) cor = "#ffe066";
    const instalando = t.operacao === "Instalando" || t.operacao === "Substituindo" || t.operacao === "Realocando";
    ctx.save();
    ctx.lineCap = "round";
    ctx.strokeStyle = cor;
    ctx.lineWidth = realceHover ? (sel ? 4.4 : 3.4) : (sel ? 4.4 : 2.2);
    if (sel || realceHover) { ctx.shadowColor = cor; ctx.shadowBlur = sel || realceHover ? 16 : 8; }
    ctx.setLineDash(instalando ? [7, 5] : []);
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    ctx.restore();
    S.picks.cabos.push({ idx: ti, x1: a[0], y1: a[1], x2: b[0], y2: b[1] });
    if (!t.anotacaoOriginal) {
      desenharAnotacaoCabo(ctx, t, pts[0], pts[1], sel, hov || hovAnot, infoCabo, ti);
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
    let inicioPend = p0 ? [p0.x, p0.y] : null;
    if (p0 && pend.rede === "BT") {
      const ancorasP0 = ancorasMundoPoste(p0, blocoEfetivoPoste(p0, S.projeto));
      inicioPend = ancoraMaisProxima(ancorasP0, pend.ponto || [p0.x, p0.y]) || inicioPend;
    }
    const pp = inicioPend ? w2s(inicioPend[0], inicioPend[1]) : null;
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
  const reanDraw = S.editor.reancorarCabo;
  if (reanDraw && S.editor.mouseMundo) {
    const trR = S.projeto.trechos[reanDraw.idx];
    if (trR) {
      const ptsR = pontosTrecho(trR);
      if (ptsR) {
        const fixo = reanDraw.lado === "inicio" ? ptsR[1] : ptsR[0];
        let alvoPonto = S.editor.mouseMundo;
        if (S.editor.mouseScreen) {
          const cand = acharAlvoReancoramento(S.editor.mouseScreen[0], S.editor.mouseScreen[1], trR.rede);
          if (cand && cand.ponto) alvoPonto = cand.ponto;
        }
        const pa = w2s(fixo[0], fixo[1]);
        const pb = w2s(alvoPonto[0], alvoPonto[1]);
        ctx.save();
        ctx.strokeStyle = trR.rede === "MT" ? "#ff6b6b" : "#4ade80";
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(pa[0], pa[1]);
        ctx.lineTo(pb[0], pb[1]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = "#ffe066";
        ctx.beginPath(); ctx.arc(pa[0], pa[1], 5, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = "#ffe066";
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(pb[0], pb[1], 7, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      }
    }
  }
  desenharAncorasBT(ctx, cl);

  desenharSelecaoCalculoPorPoste(ctx, cl);

  desenharDestaquesDxf(ctx);
  desenharGrips(ctx);
  desenharBaseHoverOverlay(ctx, cl);

  desenharPreviaDesenho(ctx, cl);
  desenharPreviaCerca(ctx, cl);
  desenharPreviaMoverCAD(ctx, cl);
  desenharPreviaBlocoInserir(ctx, cl);
  desenharPreviaDeslocamentoPoste(ctx, cl);
  desenharPreviaBaseCapturada(ctx, cl);

  const mq = S.editor.marquee;
  if (mq) {
    const x = Math.min(mq.x1, mq.x2), y = Math.min(mq.y1, mq.y2);
    const w = Math.abs(mq.x2 - mq.x1), h = Math.abs(mq.y2 - mq.y1);
    ctx.save();
    ctx.fillStyle = mq.x2 >= mq.x1 ? "rgba(56,189,248,0.12)" : "rgba(74,222,128,0.12)";
    ctx.strokeStyle = mq.x2 >= mq.x1 ? corDestaqueCanvas() : "#34d399";
    ctx.lineWidth = 1;
    ctx.setLineDash(mq.x2 >= mq.x1 ? [] : [5, 4]);
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x + 0.5, y + 0.5, w, h);
    ctx.restore();
  }
}

function agendarRefreshFundo() {
  if (S._bgTimer) clearTimeout(S._bgTimer);
  const restante = Math.max(0, (S._vistaInterageAte || 0) - Date.now());
  S._bgTimer = setTimeout(() => {
    S._bgTimer = null;
    if (Date.now() < (S._vistaInterageAte || 0)) { agendarRefreshFundo(); return; }
    agendarDraw(true);
  }, restante + 30);
}

function draw(forcarFundo) {
  const cv = $("#epCanvas");
  const c = S.canvas;
  if (!cv || !c.w || !c.h) return;
  const ctx = cv.getContext("2d");
  const cl = fundoClaro();

  const key = assinaturaFundo();
  const conteudo = chaveConteudoFundo();
  const bw = Math.round(c.w * c.dpr), bh = Math.round(c.h * c.dpr);
  const sizeKey = bw + "x" + bh;
  const bgPronto = !!S.bgCanvas && S._bgSizeKey === sizeKey && S._bgConteudoKey === conteudo;
  const keyMudou = S._bgKey !== key;
  // Durante pan/roda em desenhos pesados (ex.: layout BLOCOS com milhares de
  // blocos/textos) reaproveita o bitmap da vista anterior transformado, em vez
  // de redesenhar todo o vetor a cada evento. A vista final e refeita nítida
  // assim que o gesto termina.
  const interagindo = !forcarFundo && bgPronto && keyMudou
    && (!!(S.editor && S.editor.arrastandoView) || Date.now() < (S._vistaInterageAte || 0));
  if (!bgPronto || (keyMudou && !interagindo)) {
    if (!S.bgCanvas) S.bgCanvas = document.createElement("canvas");
    if (S.bgCanvas.width !== bw) S.bgCanvas.width = bw;
    if (S.bgCanvas.height !== bh) S.bgCanvas.height = bh;
    const bctx = S.bgCanvas.getContext("2d");
    bctx.setTransform(c.dpr, 0, 0, c.dpr, 0, 0);
    bctx.clearRect(0, 0, c.w, c.h);
    S.picks.entidades = [];
    S.picks.grips = [];
    desenharFundo(bctx, cl);
    S._picksFundo = {
      entidades: (S.picks.entidades || []).slice(),
      grips: (S.picks.grips || []).slice(),
    };
    S._bgKey = key;
    S._bgConteudoKey = conteudo;
    S._bgSizeKey = sizeKey;
    S._bgView = { scale: S.view.scale, ox: S.view.ox, oy: S.view.oy };
    S._bgStale = false;
    if (S._bgTimer) { clearTimeout(S._bgTimer); S._bgTimer = null; }
  } else if (interagindo) {
    S._bgStale = true;
    if (!(S.editor && S.editor.arrastandoView)) agendarRefreshFundo();
  } else {
    S._bgStale = false;
  }

  ctx.setTransform(c.dpr, 0, 0, c.dpr, 0, 0);
  ctx.clearRect(0, 0, c.w, c.h);
  if (S._bgStale && S._bgView && S._bgView.scale > 0) {
    ctx.fillStyle = corFundoCanvas(cl);
    ctx.fillRect(0, 0, c.w, c.h);
    const v = S._bgView;
    const k = S.view.scale / v.scale;
    const tx = S.view.ox - v.ox * k;
    const ty = S.view.oy - v.oy * k;
    ctx.drawImage(S.bgCanvas, tx, ty, c.w * k, c.h * k);
  } else {
    ctx.drawImage(S.bgCanvas, 0, 0, c.w, c.h);
  }
  desenharOverlay(ctx, cl);
  if (textoInlineEditando) posicionarEditorInline();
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
function pickAcertaPoste(p, sx, sy, tol = 0) {
  if (p && p.hit) {
    const h = p.hit;
    if (sx >= h.x1 - tol && sx <= h.x2 + tol && sy >= h.y1 - tol && sy <= h.y2 + tol) {
      const dx = sx < h.x1 ? h.x1 - sx : sx > h.x2 ? sx - h.x2 : 0;
      const dy = sy < h.y1 ? h.y1 - sy : sy > h.y2 ? sy - h.y2 : 0;
      return Math.hypot(dx, dy) + Math.hypot(p.x - sx, p.y - sy) * 1e-6;
    }
  }
  const d = Math.hypot(p.x - sx, p.y - sy);
  return d <= (p.r || 11) + tol ? d : Infinity;
}
function pickBlocoPosteAt(sx, sy) {
  let melhor = null, melhorD = Infinity;
  for (const p of S.picks.postes || []) {
    const d = pickAcertaPoste(p, sx, sy);
    if (d < melhorD) { melhorD = d; melhor = p; }
  }
  return melhor;
}
/* Distancia (px) do cursor aos tracos reais do bloco da estrutura. */
function distanciaPrimsBlocoTela(bloco, px, py, rotDeg, escX, escY, mx, my) {
  if (!bloco || !Array.isArray(bloco.prims)) return Infinity;
  const rot = ((Number(rotDeg) || 0) * Math.PI) / 180;
  const c = Math.cos(rot), s = Math.sin(rot);
  const sx = Number(escX) || 1, sy = Number(escY) || 1;
  const tp = (lx, ly) => {
    const ax = Number(lx || 0) * sx, ay = Number(ly || 0) * sy;
    return w2s(px + ax * c - ay * s, py + ax * s + ay * c);
  };
  let melhor = Infinity;
  for (const pr of bloco.prims) {
    if (!pr) continue;
    if (pr.t === "poly") {
      const pts = pr.pts || [];
      const n = pts.length;
      const total = pr.closed && n > 2 ? n : n - 1;
      for (let i = 0; i < total; i++) {
        const a = tp(pts[i][0], pts[i][1]);
        const b = tp(pts[(i + 1) % n][0], pts[(i + 1) % n][1]);
        const d = distPontoSegmento(mx, my, a[0], a[1], b[0], b[1]);
        if (d < melhor) melhor = d;
      }
    } else if (pr.t === "circle") {
      const cx = pr.c && pr.c[0], cy = pr.c && pr.c[1];
      const ctr = tp(cx, cy);
      const edge = tp((Number(cx) || 0) + Math.abs(Number(pr.r) || 0), cy);
      const raioPx = Math.hypot(edge[0] - ctr[0], edge[1] - ctr[1]);
      const distC = Math.hypot(mx - ctr[0], my - ctr[1]);
      const d = distC <= raioPx ? 0 : distC - raioPx;
      if (d < melhor) melhor = d;
    } else if (pr.t === "point" || pr.t === "text") {
      const q = tp(pr.p && pr.p[0], pr.p && pr.p[1]);
      const d = Math.hypot(mx - q[0], my - q[1]);
      if (d < melhor) melhor = d;
    }
  }
  return melhor;
}
function pickEstruturaAt(sx, sy) {
  let melhor = null, melhorD = 8;
  for (const e of (S.picks && S.picks.estruturas) || []) {
    if (!e || !e.bloco) continue;
    const d = distanciaPrimsBlocoTela(e.bloco, e.wx, e.wy, e.rot, e.escX, e.escY, sx, sy);
    if (d <= melhorD) { melhorD = d; melhor = e; }
  }
  return melhor ? { tipo: "estrutura", numero: melhor.numero, chave: melhor.chave } : null;
}

/* Procura o poste sob o cursor para ancorar o cabo BT sempre no ponto do meio
   (centro) do poste. Devolve { numero, ancora } com o ponto central. */
function acharPosteAncoraBT(sx, sy, tolPx = 14) {
  if (!S.projeto || !Array.isArray(S.projeto.postes)) return null;
  let melhorAncora = null, melhorDAncora = tolPx;
  for (const p of S.projeto.postes) {
    const ancoras = ancorasMundoPoste(p, blocoEfetivoPoste(p, S.projeto));
    for (const a of ancoras) {
      const s = w2s(a[0], a[1]);
      const d = Math.hypot(s[0] - sx, s[1] - sy);
      if (d < melhorDAncora) { melhorDAncora = d; melhorAncora = { numero: p.numero, ancora: a.slice() }; }
    }
  }
  if (melhorAncora) return melhorAncora;
  // Cursor sobre o simbolo do poste (usa a caixa do pick do desenho): ancora
  // no ponto do meio, mesmo clicando nas hastes/cruzeta.
  let melhorPick = null, melhorDPick = Infinity;
  for (const pk of (S.picks && S.picks.postes) || []) {
    const d = pickAcertaPoste(pk, sx, sy, tolPx);
    if (d < melhorDPick) { melhorDPick = d; melhorPick = pk; }
  }
  if (melhorPick) {
    const p = acharPoste(melhorPick.numero);
    const ancoras = p ? ancorasMundoPoste(p, blocoEfetivoPoste(p, S.projeto)) : [];
    if (ancoras.length) return { numero: p.numero, ancora: ancoras[0].slice() };
  }
  // Fallback para quando os picks ainda nao foram atualizados (ex.: primeiro frame).
  let fallback = null, fallbackD = tolPx + 18;
  for (const p of S.projeto.postes) {
    const [pxs, pys] = w2s(p.x, p.y);
    const d = Math.hypot(pxs - sx, pys - sy);
    if (d < fallbackD) { fallbackD = d; fallback = p; }
  }
  if (fallback) return { numero: fallback.numero, ancora: [Number(fallback.x) || 0, Number(fallback.y) || 0] };
  return null;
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
  if (pr.t === "viewport") {
    const a = w2s(pr.x - pr.w / 2, pr.y + pr.h / 2), b = w2s(pr.x + pr.w / 2, pr.y - pr.h / 2);
    const x1 = Math.min(a[0], b[0]), x2 = Math.max(a[0], b[0]);
    const y1 = Math.min(a[1], b[1]), y2 = Math.max(a[1], b[1]);
    return sx >= x1 - tol && sx <= x2 + tol && sy >= y1 - tol && sy <= y2 + tol;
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
  // 0) textos por cima; 1) demais entidades; 2) viewport (janela grande, menor prioridade).
  for (let pass = 0; pass < 3; pass++) {
    for (let i = lista.length - 1; i >= 0; i--) {
      const r = lista[i];
      if (sx < r.x1 || sx > r.x2 || sy < r.y1 || sy > r.y2) continue;
      const ent = arr[r.entIdx];
      if (!ent || ent.vinculoProjeto) continue;
      const temTexto = (ent.prims || []).some((pr) => pr.t === "text");
      const ehVp = entidadeTemViewport(ent);
      if (pass === 0 && !temTexto) continue;
      if (pass === 2 && !ehVp) continue;
      const interior = ent.tipo === "INSERT" || ehVp;
      for (const pr of ent.prims || []) {
        if (pr.atributoInvisivel) continue;
        if (pass === 0 && pr.t !== "text") continue;
        if (pass === 1 && (pr.t === "text" || (pr.t === "viewport" && ehVp))) continue;
        if (pass === 2 && pr.t !== "viewport") continue;
        if (primAcertaPonto(pr, sx, sy, 6, interior)) return { tipo: "dxf", escopo: "desenho", entIdx: r.entIdx };
      }
    }
  }
  return null;
}
function clonarEntidade(ent) { return typeof structuredClone === "function" ? structuredClone(ent) : JSON.parse(JSON.stringify(ent)); }
/* Altera a escala de um bloco (INSERT) em torno do ponto de insercao. As
   primitivas ja ficam em coordenadas de mundo, por isso sao redimensionadas
   pelo fator relativo a escala atual; escalaX/escalaY guardam a escala
   resultante (preservada na exportacao DXF). */
export function escalarBlocoEntidade(ent, novoEscX, novoEscY) {
  if (!ent) return ent;
  const ax0 = Number(novoEscX), ay0 = Number(novoEscY);
  if (!Number.isFinite(ax0) || !Number.isFinite(ay0) || Math.abs(ax0) < 1e-9 || Math.abs(ay0) < 1e-9) return ent;
  let ax, ay;
  if (Array.isArray(ent.insercao) && Number.isFinite(Number(ent.insercao[0])) && Number.isFinite(Number(ent.insercao[1]))) {
    ax = Number(ent.insercao[0]); ay = Number(ent.insercao[1]);
  } else {
    const b = bboxEntidadeMundo(ent);
    ax = b ? (b.x1 + b.x2) / 2 : 0;
    ay = b ? (b.y1 + b.y2) / 2 : 0;
    ent.insercao = [ax, ay];
  }
  const atualX = Number(ent.escalaX) || 1;
  const atualY = Number(ent.escalaY) || 1;
  const fx = ax0 / atualX;
  const fy = ay0 / atualY;
  const sx = (x) => ax + (x - ax) * fx;
  const sy = (y) => ay + (y - ay) * fy;
  const fArea = Math.sqrt(Math.abs(fx * fy));
  for (const pr of ent.prims || []) {
    if (!pr) continue;
    if (pr.t === "poly") {
      pr.pts = (pr.pts || []).map((q) => [sx(q[0]), sy(q[1])]);
    } else if (pr.t === "circle") {
      pr.c = [sx(pr.c[0]), sy(pr.c[1])];
      pr.r = Math.max(0.001, (Number(pr.r) || 0) * fArea);
    } else if (pr.t === "point" || pr.t === "text") {
      pr.p = [sx(pr.p[0]), sy(pr.p[1])];
      if (pr.t === "text") {
        if (Number(pr.h) > 0) pr.h = pr.h * Math.abs(fy);
        if (Number(pr.boxW) > 0) pr.boxW = pr.boxW * Math.abs(fx);
      }
    } else if (pr.t === "hatch") {
      pr.loops = (pr.loops || []).map((loop) => (loop || []).map((q) => [sx(q[0]), sy(q[1])]));
      for (const pl of pr.lines || []) {
        if (pl && Array.isArray(pl.base)) pl.base = [sx(pl.base[0]), sy(pl.base[1])];
        if (pl && Array.isArray(pl.offset)) pl.offset = [pl.offset[0] * Math.abs(fx), pl.offset[1] * Math.abs(fy)];
      }
      if (Number(pr.scale) > 0) pr.scale *= fArea;
    } else if (pr.t === "viewport") {
      pr.x = sx(pr.x); pr.y = sy(pr.y);
      pr.w = Math.max(0.01, (Number(pr.w) || 0) * Math.abs(fx));
      pr.h = Math.max(0.01, (Number(pr.h) || 0) * Math.abs(fy));
    }
  }
  ent.escalaX = ax0;
  ent.escalaY = ay0;
  invalidarCacheGeometriaEntidade(ent);
  return ent;
}

export function transladarEntidade(ent, dx, dy) {
  for (const pr of ent.prims || []) {
    if (pr.t === "poly") for (const q of pr.pts || []) { q[0] += dx; q[1] += dy; }
    else if (pr.t === "circle") { pr.c[0] += dx; pr.c[1] += dy; }
    else if (pr.t === "viewport") { pr.x += dx; pr.y += dy; }
    else if (pr.t === "point" || pr.t === "text") { pr.p[0] += dx; pr.p[1] += dy; }
    else if (pr.t === "hatch") {
      for (const loop of pr.loops || []) for (const q of loop) { q[0] += dx; q[1] += dy; }
      for (const pl of pr.lines || []) { pl.base[0] += dx; pl.base[1] += dy; }
    }
  }
  if (Array.isArray(ent.insercao)) { ent.insercao[0] += dx; ent.insercao[1] += dy; }
  invalidarCacheGeometriaEntidade(ent);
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
  } else if (grip.kind === "vpCorner" && pr.t === "viewport") {
    const csx = Array.isArray(grip.canto) ? grip.canto[0] : 1;
    const csy = Array.isArray(grip.canto) ? grip.canto[1] : 1;
    const opx = pr.x - csx * pr.w / 2, opy = pr.y - csy * pr.h / 2;
    const nx = alvo[0], ny = alvo[1];
    const x1 = Math.min(opx, nx), x2 = Math.max(opx, nx);
    const y1 = Math.min(opy, ny), y2 = Math.max(opy, ny);
    pr.w = Math.max(0.05, Math.round((x2 - x1) * 100) / 100);
    pr.h = Math.max(0.05, Math.round((y2 - y1) * 100) / 100);
    pr.x = Math.round(((x1 + x2) / 2) * 100) / 100;
    pr.y = Math.round(((y1 + y2) / 2) * 100) / 100;
  } else if (grip.kind === "vpCenter" && pr.t === "viewport") {
    pr.x = Math.round(alvo[0] * 100) / 100;
    pr.y = Math.round(alvo[1] * 100) / 100;
  } else if (grip.kind === "radius" && pr.t === "circle") {
    pr.r = Math.max(0.01, Math.round(Math.hypot(alvo[0] - pr.c[0], alvo[1] - pr.c[1]) * 100) / 100);
  } else if ((grip.kind === "text" || grip.kind === "point") && (pr.t === "text" || pr.t === "point")) {
    pr.p = [Math.round(alvo[0] * 100) / 100, Math.round(alvo[1] * 100) / 100];
  } else {
    return transladarEntidade(novo, alvo[0] - grip.wx, alvo[1] - grip.wy);
  }
  return novo;
}

function tipoEntidadeDePrim(pr) {
  if (!pr) return "DESENHO";
  if (pr.t === "poly") return (pr.closed && (pr.pts || []).length > 2) ? "LWPOLYLINE" : "LINE";
  if (pr.t === "circle") return "CIRCLE";
  if (pr.t === "point") return "POINT";
  if (pr.t === "text") return pr.mtext ? "MTEXT" : "TEXT";
  if (pr.t === "hatch") return "HATCH";
  if (pr.t === "viewport") return "VIEWPORT";
  return "DESENHO";
}
function entidadeDePrimExplodido(ent, pr, lote) {
  const nova = {
    tipo: tipoEntidadeDePrim(pr),
    camada: pr.camada || ent.camada || "0",
    bloco: "", insercao: null, papel: "", elemento: "", guid: "", idXdata: "",
    usuario: true, origemUsuario: "explodir", explodirLote: lote,
    prims: [clonarEntidade(pr)],
  };
  if (ent.espacoLayout) nova.espacoLayout = true;
  if (ent.layoutRef) nova.layoutRef = ent.layoutRef;
  return nova;
}
/* Como EXPLODE do CAD: blocos viram suas primitivas; polylines (abertas ou
   fechadas) viram segmentos LINE independentes; hachuras viram seus contornos
   como polylines fechadas. */
export function entidadesExplodidasDe(ent) {
  if (!ent || ent.vinculoProjeto) return [];
  const prims = ent.prims || [];
  const tipo = String(ent.tipo || "").toUpperCase();
  if (tipo === "INSERT") {
    return prims.filter(Boolean).map((pr) => entidadeDePrimExplodido(ent, pr, ""));
  }
  if (tipo === "LWPOLYLINE" || tipo === "POLYLINE") {
    const out = [];
    for (const pr of prims) {
      if (!pr) continue;
      if (pr.t !== "poly") {
        out.push(entidadeDePrimExplodido(ent, pr, ""));
        continue;
      }
      const pts = Array.isArray(pr.pts) ? pr.pts : [];
      if (pts.length < 2) continue;
      const total = pr.closed ? pts.length : pts.length - 1;
      for (let i = 0; i < total; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        if (!a || !b) continue;
        const x1 = Number(a[0]) || 0, y1 = Number(a[1]) || 0;
        const x2 = Number(b[0]) || 0, y2 = Number(b[1]) || 0;
        if (Math.hypot(x2 - x1, y2 - y1) < 1e-9) continue;
        const prNovo = clonarEntidade(pr);
        prNovo.pts = [[x1, y1], [x2, y2]];
        prNovo.closed = false;
        prNovo.fill = false;
        delete prNovo.bulge;
        out.push(entidadeDePrimExplodido(ent, prNovo, ""));
      }
    }
    return out;
  }
  if (tipo === "HATCH") {
    const out = [];
    for (const pr of prims) {
      if (!pr) continue;
      if (pr.t !== "hatch") {
        out.push(entidadeDePrimExplodido(ent, pr, ""));
        continue;
      }
      for (const loop of pr.loops || []) {
        const pts = (loop || []).map((q) => [Number(q[0]) || 0, Number(q[1]) || 0]);
        if (pts.length < 3) continue;
        const prNovo = {
          t: "poly", pts, closed: true, fill: false,
          aci: pr.aci, color: pr.color, rgb: pr.rgb, trueColor: pr.trueColor,
          corModo: pr.corModo, lt: pr.lt, ltModo: pr.ltModo, ltS: pr.ltS,
          lw: pr.lw, layer: pr.layer,
        };
        out.push(entidadeDePrimExplodido(ent, prNovo, ""));
      }
    }
    return out;
  }
  return [];
}
export function explodirSelecaoAtual() {
  if (!S.projeto) return 0;
  const ed = S.editor;
  const arrAtual = listaDesenhoAtiva() || [];
  const idxSet = new Set();
  if (ed.dxfSel && (ed.dxfSel.escopo || "desenho") === "desenho") idxSet.add(ed.dxfSel.entIdx);
  for (const i of ed.cercaSel || []) if (Number.isInteger(i)) idxSet.add(i);
  const alvos = Array.from(idxSet).filter((i) => {
    const ent = arrAtual[i];
    if (!ent || ent.vinculoProjeto) return false;
    const tipo = String(ent.tipo || "").toUpperCase();
    return tipo === "INSERT" || tipo === "LWPOLYLINE" || tipo === "POLYLINE" || tipo === "HATCH";
  });
  if (!alvos.length) {
    toast.warning("Explodir", "Selecione um bloco, polilinha ou hachura para explodir.");
    return 0;
  }
  const plan = alvos.slice().sort((a, b) => b - a).map((idx) => ({
    idx,
    novas: entidadesExplodidasDe(arrAtual[idx]),
  }));
  if (!plan.some((p) => p.novas.length)) {
    toast.warning("Explodir", "O elemento selecionado não possui geometria para explodir.");
    return 0;
  }
  const lote = "ex" + Date.now().toString(36) + "_" + Math.floor(Math.random() * 10000).toString(36);
  for (const p of plan) for (const n of p.novas) n.explodirLote = lote;
  const lay = layoutAtivo();
  let total = 0;
  const aplicar = () => {
    const lista = listaDesenhoAtiva() || [];
    for (const p of plan) {
      if (!lista[p.idx]) continue;
      lista.splice(p.idx, 1, ...p.novas.map(clonarEntidade));
      total += p.novas.length;
    }
    const novos = [];
    for (let i = 0; i < lista.length; i++) if (lista[i] && lista[i].explodirLote === lote) novos.push(i);
    ed.selecionados = new Set();
    ed.textoSelecionado = null;
    ed.cercaSel = novos;
    ed.dxfSel = novos.length ? { escopo: "desenho", entIdx: novos[0] } : null;
    S.selecionado = null;
    S.projeto._desenhoRev = (S.projeto._desenhoRev || 0) + 1;
    return novos.length;
  };
  if (lay) {
    aplicar();
    renderTudo();
  } else {
    total = editor.executar("Explodir elementos", aplicar, editorCtx) || 0;
  }
  const qtd = lay ? (ed.cercaSel || []).length : total;
  if (qtd) {
    toast.success("Explodido", `${qtd} elemento(s) gerado(s) e selecionado(s).`);
    selecionarAbaSidebar("detalhes");
    atualizarSelecaoListas(); renderSelectionBar(); renderDetalhes(); draw();
  }
  return qtd;
}
function infoSelecaoMulti() {
  const ed = S.editor;
  const numeros = [];
  const trechos = [];
  const addNum = (n) => { if (!numeros.includes(n) && acharPoste(n)) numeros.push(n); };
  for (const k of ed.selecionados || []) {
    if (String(k).startsWith("poste:")) addNum(Number(String(k).slice(6)));
    else if (String(k).startsWith("trecho:")) {
      const idx = Number(String(k).slice(7));
      const t = acharTrecho(idx);
      if (t) {
        trechos.push(idx);
        // Um cabo selecionado so existe preso aos postes: move os dois juntos.
        addNum(t.origem); addNum(t.destino);
      }
    }
  }
  const dxfSet = new Set();
  const arr = listaDesenhoAtiva() || [];
  if (ed.dxfSel && (ed.dxfSel.escopo || "desenho") === "desenho" && arr[ed.dxfSel.entIdx]) dxfSet.add(ed.dxfSel.entIdx);
  for (const i of ed.cercaSel || []) if (Number.isInteger(i) && arr[i]) dxfSet.add(i);
  const textos = [];
  if (ed.textoSelecionado != null && S.projeto && Array.isArray(S.projeto.textos) && S.projeto.textos[ed.textoSelecionado]) textos.push(ed.textoSelecionado);
  return { numeros, trechos, dxf: Array.from(dxfSet), textos };
}
function totalItensSelecionados() {
  const info = infoSelecaoMulti();
  return Math.max(info.numeros.length, info.dxf.length) + info.trechos.length + info.textos.length;
}
function iniciarArrastoMulti(hit, mundo) {
  const ed = S.editor;
  const info = infoSelecaoMulti();
  if (!info.numeros.length && !info.dxf.length && !info.textos.length) return false;
  editor.iniciarTransacao();
  const prim = hit && hit.tipo === "poste" ? acharPoste(hit.numero) : (info.numeros.length ? acharPoste(info.numeros[0]) : null);
  const origem = prim ? [Number(prim.x) || 0, Number(prim.y) || 0] : [mundo[0], mundo[1]];
  const arr = listaDesenhoAtiva() || [];
  const originaisDxf = info.dxf.map((idx) => ({ idx, ent: clonarEntidade(arr[idx]) }));
  const originaisTextos = info.textos.map((idx) => {
    const tx = (S.projeto.textos || [])[idx];
    return tx ? { idx, x: Number(tx.x) || 0, y: Number(tx.y) || 0 } : null;
  }).filter(Boolean);
  ed.arrastando = null;
  ed.arrastandoMulti = {
    snapBase: ed.transacao.antes, inicioMundo: [mundo[0], mundo[1]], origem,
    numeros: info.numeros, trechos: info.trechos, dxf: originaisDxf, textos: originaisTextos,
    moveu: false, delta: [0, 0],
  };
  atualizarSelecaoListas(); renderSelectionBar();
  const cv = $("#epCanvas"); if (cv) cv.style.cursor = "move";
  draw();
  return true;
}

/* --------------------------------------------------- Mover estilo CAD ----- */
function fmtMover(v) {
  const n = Math.round((Number(v) || 0) * 100) / 100;
  return n.toFixed(2).replace(".", ",");
}
function baseSelecaoMoverCAD() {
  const ed = S.editor;
  if (!ed || !ed.moverCAD) return null;
  const custom = ed.moverCAD.base;
  if (Array.isArray(custom) && custom.length >= 2
    && Number.isFinite(Number(custom[0])) && Number.isFinite(Number(custom[1]))) {
    return [Number(custom[0]), Number(custom[1])];
  }
  const info = infoSelecaoMulti();
  const temSelecao = info.numeros.length || info.dxf.length || info.textos.length;
  const alvoLivre = ed.moverCAD.alvoLivre;
  if (!temSelecao && alvoLivre) {
    const p = acharPoste(alvoLivre.numero);
    if (p) {
      const pos = alvoLivre.papel === "instalado" ? posicaoPosteInstalado(p) : posicaoPosteRemovido(p);
      if (Array.isArray(pos) && pos.length >= 2
        && Number.isFinite(Number(pos[0])) && Number.isFinite(Number(pos[1]))) {
        return [Number(pos[0]), Number(pos[1])];
      }
    }
  }
  const pontos = [];
  for (const num of info.numeros || []) {
    const p = acharPoste(num);
    if (p && Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y))) pontos.push([Number(p.x), Number(p.y)]);
  }
  const arr = listaDesenhoAtiva() || [];
  for (const idx of info.dxf || []) {
    const ent = arr[idx];
    if (!ent) continue;
    const b = bboxEntidadeMundo(ent);
    if (b && [b.x1, b.x2, b.y1, b.y2].every(Number.isFinite)) {
      pontos.push([(b.x1 + b.x2) / 2, (b.y1 + b.y2) / 2]);
    }
  }
  const textos = (S.projeto && S.projeto.textos) || [];
  for (const idx of info.textos || []) {
    const tx = textos[idx];
    if (tx && Number.isFinite(Number(tx.x)) && Number.isFinite(Number(tx.y))) pontos.push([Number(tx.x), Number(tx.y)]);
  }
  if (!pontos.length) return null;
  if (pontos.length === 1) return pontos[0];
  let sx = 0, sy = 0;
  for (const q of pontos) { sx += q[0]; sy += q[1]; }
  return [sx / pontos.length, sy / pontos.length];
}
function alvoLivreMoverCAD() {
  const ed = S.editor;
  if (!ed || !ed.moverCAD || !ed.moverCAD.alvoLivre) return null;
  const a = ed.moverCAD.alvoLivre;
  const p = acharPoste(a.numero);
  if (!p) return null;
  const papel = a.papel === "instalado" ? "instalado" : "removido";
  return { numero: p.numero, papel };
}
function aplicarMoverSelecaoDelta(dx, dy, desc) {
  if (!S.projeto) return { ok: false, msg: "Analise o projeto antes." };
  const ddx = Number(dx), ddy = Number(dy);
  if (!Number.isFinite(ddx) || !Number.isFinite(ddy) || Math.hypot(ddx, ddy) < 1e-9) {
    return { ok: false, msg: "Deslocamento nulo." };
  }
  const ed = S.editor;
  const info = infoSelecaoMulti();
  const temSel = info.numeros.length || info.dxf.length || info.textos.length;
  const alvoLivre = !temSel ? alvoLivreMoverCAD() : null;
  if (!temSel && !alvoLivre) {
    return { ok: false, msg: "Selecione um poste, cabo, texto, elemento do desenho ou bloco livre." };
  }
  let aplicou = false, qtd = 0;
  editor.executar(desc || "Mover seleção", () => {
    if (info.numeros.length) {
      if (editor.moverPostesDelta(info.numeros, ddx, ddy)) aplicou = true;
    }
    if (info.dxf.length) {
      const arr = listaDesenhoAtiva() || [];
      let dxfMoveu = false;
      for (const idx of info.dxf) {
        const ent = arr[idx];
        if (!ent) continue;
        arr[idx] = transladarEntidade(clonarEntidade(ent), ddx, ddy);
        dxfMoveu = true;
      }
      if (dxfMoveu) {
        S.projeto._desenhoRev = (S.projeto._desenhoRev || 0) + 1;
        aplicou = true;
      }
    }
    if (info.textos.length) {
      const textos = S.projeto.textos || [];
      let txtMoveu = false;
      for (const idx of info.textos) {
        const tx = textos[idx];
        if (!tx) continue;
        tx.x = Math.round((Number(tx.x) + ddx) * 100) / 100;
        tx.y = Math.round((Number(tx.y) + ddy) * 100) / 100;
        txtMoveu = true;
      }
      if (txtMoveu) aplicou = true;
    }
    if (alvoLivre) {
      const p = acharPoste(alvoLivre.numero);
      if (p) {
        const pos = alvoLivre.papel === "instalado" ? posicaoPosteInstalado(p) : posicaoPosteRemovido(p);
        if (pos && definirPosicaoBlocoLivre(p, alvoLivre.papel, pos[0] + ddx, pos[1] + ddy)) {
          aplicou = true;
        }
      }
    }
    qtd = alvoLivre ? 1 : (info.numeros.length + info.dxf.length + info.textos.length);
  }, editorCtx);
  if (!aplicou) return { ok: false, msg: "Nada foi movido." };
  if (ed.moverCAD) {
    if (Array.isArray(ed.moverCAD.base) && ed.moverCAD.baseManual) {
      ed.moverCAD.base = [Number(ed.moverCAD.base[0]) + ddx, Number(ed.moverCAD.base[1]) + ddy];
    } else if (!ed.moverCAD.baseManual) {
      ed.moverCAD.base = null;
    }
  }
  renderSelectionBar();
  draw();
  return { ok: true, qtd, dx: ddx, dy: ddy };
}
function executarEntradaMoverCAD(texto, api) {
  const ed = S.editor;
  if (!S.projeto || !ed || ed.ferramenta !== "mover" || !ed.moverCAD) return false;
  const raw = String(texto == null ? "" : texto).trim();
  if (!raw) return false;
  const log = api && typeof api.log === "function" ? api.log : () => {};
  const semAcento = raw.toUpperCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  const compacto = semAcento.replace(/\s+/g, "");
  if (compacto === "BASE" || compacto === "PB" || compacto === "PONTOBASE") {
    ed.moverCAD.definindoBase = true;
    const cv = $("#epCanvas"); if (cv) cv.style.cursor = "crosshair";
    log("Mover: clique no ponto base no desenho (Esc cancela).", "info");
    renderSelectionBar(); draw();
    return true;
  }
  if (compacto === "BASEAUTO" || semAcento.trim() === "BASE AUTO") {
    ed.moverCAD.base = null;
    ed.moverCAD.baseManual = false;
    ed.moverCAD.definindoBase = false;
    const cv = $("#epCanvas"); if (cv) cv.style.cursor = cursorFerramenta();
    log("Mover: ponto base automático (centro da seleção/bloco).", "info");
    renderSelectionBar(); draw();
    return true;
  }
  if (!ed.moverCAD.definindoBase) {
    const semUtm0 = raw.replace(/^\s*UTM\s+/i, "").trim();
    const relativo0 = semUtm0.startsWith("@");
    const semPrefixo0 = semUtm0.replace(/^@/, "").trim();
    const parVirgula = /^([+-]?\d+)\s*,\s*([+-]?\d+)$/.exec(semPrefixo0);
    const coordEmVirgula = !!parVirgula
      && (parVirgula[1].replace(/^[+-]/, "").length >= 4 || parVirgula[2].replace(/^[+-]/, "").length >= 3);
    const forcarCoordenada = relativo0 || semPrefixo0.includes(";") || /\s/.test(semPrefixo0)
      || coordEmVirgula || (semPrefixo0.includes(",") && semPrefixo0.includes("."));
    const dist = forcarCoordenada ? null : parseDistanciaMover(raw);
    if (dist != null) {
      if (!(dist > 0)) { log("Mover: informe uma distância maior que zero.", "err"); return true; }
      const base = baseSelecaoMoverCAD();
      if (!base) { log("Mover: selecione um item ou um bloco livre primeiro.", "err"); return true; }
      const mouse = ed.mouseMundo;
      if (!mouse) { log("Mover: posicione o mouse no desenho para indicar a direção.", "err"); return true; }
      let ux = Number(mouse[0]) - base[0], uy = Number(mouse[1]) - base[1];
      const comp = Math.hypot(ux, uy);
      if (!(comp > 1e-6)) { log("Mover: afaste o mouse do ponto base para indicar a direção.", "err"); return true; }
      ux /= comp; uy /= comp;
      if (ed.orto) {
        if (Math.abs(ux) >= Math.abs(uy)) { ux = ux >= 0 ? 1 : -1; uy = 0; }
        else { uy = uy >= 0 ? 1 : -1; ux = 0; }
      }
      const dx = ux * dist, dy = uy * dist;
      const ang = ((Math.atan2(dy, dx) * 180 / Math.PI) % 360 + 360) % 360;
      const r = aplicarMoverSelecaoDelta(dx, dy, `Mover ${fmtMover(dist)} m (${Math.round(ang * 10) / 10}°)`);
      if (!r.ok) { log("Mover: " + r.msg, "err"); return true; }
      const msg = `Movido ${r.qtd} item(ns) · ${fmtMover(dist)} m na direção ${Math.round(ang * 10) / 10}° · Δ ${fmtMover(dx)}, ${fmtMover(dy)} m`;
      log(msg, "ok");
      toast.success("Mover", msg);
      return true;
    }
    const semUtm = semUtm0;
    const relativo = relativo0;
    const semPrefixo = semPrefixo0;
    const coord = cmdlineApi && typeof cmdlineApi.parseCoordenada === "function"
      ? cmdlineApi.parseCoordenada(semPrefixo) : null;
    if (coord) {
      const base = baseSelecaoMoverCAD();
      if (!base) { log("Mover: selecione um item ou um bloco livre primeiro.", "err"); return true; }
      let dx, dy;
      if (relativo) {
        dx = coord[0]; dy = coord[1];
      } else {
        const alvo = temGeo(S.projeto) ? desenhoDeUtm(S.projeto, coord[0], coord[1]) : [coord[0], coord[1]];
        dx = alvo[0] - base[0]; dy = alvo[1] - base[1];
      }
      if (Math.hypot(dx, dy) < 1e-9) {
        log("Mover: a seleção já está nessa posição.", "info");
        return true;
      }
      const geo = temGeo(S.projeto);
      const desc = relativo ? `Mover (deslocamento ${fmtMover(coord[0])}, ${fmtMover(coord[1])})`
        : `Mover para ${fmtMover(coord[0])}, ${fmtMover(coord[1])}${geo ? " (UTM)" : ""}`;
      const r = aplicarMoverSelecaoDelta(dx, dy, desc);
      if (!r.ok) { log("Mover: " + r.msg, "err"); return true; }
      const msg = relativo
        ? `Movido ${r.qtd} item(ns) · Δ ${fmtMover(dx)}, ${fmtMover(dy)} m`
        : `Movido ${r.qtd} item(ns) para X ${fmtMover(coord[0])}, Y ${fmtMover(coord[1])}${geo ? " (UTM)" : ""}`;
      log(msg, "ok");
      toast.success("Mover", msg);
      return true;
    }
  }
  if (/^[-+@\d]/.test(raw) || /^\s*utm\b/i.test(raw)) {
    log("Mover: entrada inválida. Digite distância em metros (ex.: 10 ou 12,5) ou coordenada x,y (ex.: 770123.45,9005678.90).", "err");
    return true;
  }
  return false;
}
function iniciarMoverCAD() {
  const ed = S.editor;
  if (!ed) return;
  ed.moverCAD = { ativo: true, base: null, baseManual: false, definindoBase: false, alvoLivre: null };
  if (cmdlineApi && typeof cmdlineApi.definirCaptura === "function") {
    cmdlineApi.definirCaptura(
      (texto, api) => executarEntradaMoverCAD(texto, api),
      "Mover: distância em m (ex.: 10) ou x,y (UTM) · BASE = ponto base · Esc sai"
    );
  }
  setTimeout(() => {
    try {
      if (S.editor && S.editor.ferramenta === "mover" && S.editor.moverCAD && !S.modal) cmdlineApi?.focar();
    } catch (e) { /* */ }
  }, 0);
}
function finalizarMoverCAD() {
  if (cmdlineApi && typeof cmdlineApi.definirCaptura === "function") {
    try { cmdlineApi.definirCaptura(null); } catch (e) { /* */ }
  }
  if (S.editor) S.editor.moverCAD = null;
}

function pickCaboAt(sx, sy, tol = 8.5) {
  let melhor = null, melhorD = tol;
  for (const c of (S.picks && S.picks.cabos) || []) {
    const d = distPontoSegmento(sx, sy, c.x1, c.y1, c.x2, c.y2);
    if (d < melhorD) { melhorD = d; melhor = c; }
  }
  return melhor ? { tipo: "trecho", idx: melhor.idx } : null;
}
function pick(sx, sy) {
  const txt = pickTextoAt(sx, sy);
  if (txt) return { tipo: "texto", idx: txt.idx };
  const anDxf = pickAnotacaoDxfAt(sx, sy);
  if (anDxf) return anDxf;
  let melhor = null, melhorD = Infinity, melhorAlvo = null;
  for (const p of S.picks.postes) {
    const d = pickAcertaPoste(p, sx, sy);
    if (d < melhorD) { melhorD = d; melhor = { tipo: "poste", numero: p.numero }; melhorAlvo = p; }
  }
  for (const r of S.picks.removidos || []) {
    const d = pickAcertaPoste(r, sx, sy);
    if (d < melhorD) {
      melhorD = d;
      melhor = { tipo: "posteLivre", numero: r.numero, papel: r.papel || "removido" };
      melhorAlvo = r;
    }
  }
  if (melhor && melhorAlvo) {
    // Perto da borda da caixa do poste, mas sobre um cabo visivel fora do
    // simbolo, o hover/clique pertence ao cabo (o poste continua tendo
    // prioridade no miolo do simbolo).
    const cabo = pickCaboAt(sx, sy);
    if (cabo) {
      const dCentro = Math.hypot(melhorAlvo.x - sx, melhorAlvo.y - sy);
      if (dCentro > Math.max(12, Number(melhorAlvo.r) || 11) + 2) return cabo;
    }
  }
  if (!melhor) {
    const estHit = pickEstruturaAt(sx, sy);
    if (estHit) return estHit;
  }
  if (melhor) return melhor;
  for (const a of S.picks.anotacoes || []) {
    if (sx >= a.x1 && sx <= a.x2 && sy >= a.y1 && sy <= a.y2) return { tipo: "poste", numero: a.numero };
  }
  const anCabo = pickAnotCaboAt(sx, sy);
  if (anCabo) return anCabo;
  const cabo = pickCaboAt(sx, sy);
  if (cabo) return cabo;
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
function pickLinhaAnguloAt(sx, sy) {
  if (!S.projeto) return null;
  let melhor = null, melhorD = 8;
  const arr = listaDesenhoAtiva() || [];
  const considerar = (a, b, desc) => {
    const p1 = w2s(a[0], a[1]), p2 = w2s(b[0], b[1]);
    const d = distPontoSegmento(sx, sy, p1[0], p1[1], p2[0], p2[1]);
    if (d <= melhorD) { melhorD = d; melhor = Object.assign({ tipo: "dxf", a: [a[0], a[1]], b: [b[0], b[1]] }, desc); }
  };
  if (S.editor.mostrarDesenho !== false) {
    const lista = (S.picks && S.picks.entidades) || [];
    for (let i = lista.length - 1; i >= 0; i--) {
      const r = lista[i];
      if (sx < r.x1 || sx > r.x2 || sy < r.y1 || sy > r.y2) continue;
      const ent = arr[r.entIdx];
      if (!ent || ent.vinculoProjeto) continue;
      for (let pi = 0; pi < (ent.prims || []).length; pi++) {
        const pr = ent.prims[pi];
        if (!pr || pr.t !== "poly" || !Array.isArray(pr.pts)) continue;
        const n = pr.pts.length;
        if (n < 2) continue;
        const total = pr.closed && n > 2 ? n : n - 1;
        for (let k = 0; k < total; k++) {
          const a = pr.pts[k], b = pr.pts[(k + 1) % n];
          considerar(a, b, { tipo: "dxf", entIdx: r.entIdx, primIdx: pi });
        }
      }
    }
  }
  for (const c of (S.picks && S.picks.cabos) || []) {
    const a = s2w(c.x1, c.y1), b = s2w(c.x2, c.y2);
    considerar(a, b, { tipo: "trecho", idx: c.idx });
  }
  return melhor;
}
function posMouse(ev) {
  const rect = $("#epCanvas").getBoundingClientRect();
  return [ev.clientX - rect.left, ev.clientY - rect.top];
}
function agendarDraw(forcarFundo) {
  if (forcarFundo) S._rafForcarFundo = true;
  if (S.raf) return;
  S.raf = requestAnimationFrame(() => {
    S.raf = null;
    const forcar = !!S._rafForcarFundo;
    S._rafForcarFundo = false;
    draw(forcar);
  });
}

function cursorFerramenta() {
  if (S.editor && S.editor.blocoInserir) return "crosshair";
  const f = S.editor.ferramenta;
  if (f === "poste" || f === "cabo-mt" || f === "cabo-bt" || f === "dividir" || f === "aparar" || f === "estender" || f === "viewport" || f === "cerca" || f === "cerca-padrao" || f === "cerca-converter" || f === "cerca-converter-padrao" || f === "trim" || f === "dan" || FERRAMENTAS_DESENHO.has(f)) return "crosshair";
  if (f === "texto") return "text";
  if (f === "mover") return S.editor.moverCAD && S.editor.moverCAD.definindoBase ? "crosshair" : "move";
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
function primsTocamArea(ent, box) {
  for (const pr of ent.prims || []) {
    if (!pr) continue;
    if (pr.t === "poly") {
      const pts = pr.pts || [];
      const n = pts.length;
      if (n < 2) continue;
      const total = pr.closed && n > 2 ? n : n - 1;
      for (let k = 0; k < total; k++) {
        const q1 = w2s(pts[k][0], pts[k][1]), q2 = w2s(pts[(k + 1) % n][0], pts[(k + 1) % n][1]);
        if (segInterceptaRect(q1[0], q1[1], q2[0], q2[1], box)) return true;
      }
    } else if (pr.t === "circle") {
      const c = w2s(pr.c[0], pr.c[1]), r = Math.max(1, pr.r * S.view.scale);
      const bx1 = box.x1 - r, bx2 = box.x2 + r;
      if (c[0] >= bx1 && c[0] <= bx2 && c[1] >= box.y1 - r && c[1] <= box.y2 + r) return true;
    } else if (pr.t === "text") {
      const b = bboxTextoScreen(pr);
      if (b.x2 >= box.x1 && b.x1 <= box.x2 && b.y2 >= box.y1 && b.y1 <= box.y2) return true;
    } else if (pr.t === "point" || pr.t === "viewport") {
      const b = bboxEntidadeMundo({ prims: [pr] });
      if (!b) continue;
      const a = w2s(b.x1, b.y2), c = w2s(b.x2, b.y1);
      if (Math.max(a[0], c[0]) >= box.x1 && Math.min(a[0], c[0]) <= box.x2 &&
          Math.max(a[1], c[1]) >= box.y1 && Math.min(a[1], c[1]) <= box.y2) return true;
    } else if (pr.t === "hatch") {
      const b = bboxEntidadeMundo({ prims: [pr] });
      if (!b) continue;
      const a = w2s(b.x1, b.y2), c = w2s(b.x2, b.y1);
      if (Math.max(a[0], c[0]) >= box.x1 && Math.min(a[0], c[0]) <= box.x2 &&
          Math.max(a[1], c[1]) >= box.y1 && Math.min(a[1], c[1]) <= box.y2) return true;
    }
  }
  return false;
}
function entidadesNaArea(m) {
  const arr = listaDesenhoAtiva() || [];
  const contencao = m.x2 >= m.x1;
  const box = { x1: Math.min(m.x1, m.x2), y1: Math.min(m.y1, m.y2), x2: Math.max(m.x1, m.x2), y2: Math.max(m.y1, m.y2) };
  const out = [];
  for (let i = 0; i < arr.length; i++) {
    const ent = arr[i];
    if (!ent || ent.vinculoProjeto || !editor.entidadeVisivel(ent)) continue;
    const b = bboxEntidadeMundo(ent);
    if (!b) continue;
    const a = w2s(b.x1, b.y2), c = w2s(b.x2, b.y1);
    const rx1 = Math.min(a[0], c[0]), rx2 = Math.max(a[0], c[0]);
    const ry1 = Math.min(a[1], c[1]), ry2 = Math.max(a[1], c[1]);
    let pega = false;
    if (contencao) pega = rx1 >= box.x1 && rx2 <= box.x2 && ry1 >= box.y1 && ry2 <= box.y2;
    else if (!(rx2 < box.x1 || rx1 > box.x2 || ry2 < box.y1 || ry1 > box.y2)) pega = primsTocamArea(ent, box);
    if (pega) out.push(i);
  }
  return out;
}
function selecionarPorArea(m) {
  if (!S.projeto) return;
  const contencao = m.x2 >= m.x1;
  const itens = m.aditivo ? new Map(itensSelecionados().map((it) => [chaveItem(it), it])) : new Map();
  const mx1 = Math.min(m.x1, m.x2), mx2 = Math.max(m.x1, m.x2);
  const my1 = Math.min(m.y1, m.y2), my2 = Math.max(m.y1, m.y2);
  for (const p of S.projeto.postes) {
    const picksP = (S.picks.postes || []).filter((q) => q.numero === p.numero);
    let pega = false;
    for (const pickP of picksP) {
      if (pickP && pickP.hit) {
        const h = pickP.hit;
        const dentro = contencao
          ? h.x1 >= mx1 && h.x2 <= mx2 && h.y1 >= my1 && h.y2 <= my2
          : !(h.x2 < mx1 || h.x1 > mx2 || h.y2 < my1 || h.y1 > my2);
        if (dentro) { pega = true; break; }
      } else {
        const sp = w2s(p.x, p.y);
        if (pontoEmRect(sp[0], sp[1], m)) { pega = true; break; }
      }
    }
    if (!picksP.length) {
      const sp = w2s(p.x, p.y);
      if (pontoEmRect(sp[0], sp[1], m)) pega = true;
    }
    if (pega) itens.set(editor.chavePoste(p.numero), { tipo: "poste", numero: p.numero });
  }
  for (let i = 0; i < S.projeto.trechos.length; i++) {
    const pts = pontosTrecho(S.projeto.trechos[i]);
    if (!pts) continue;
    const a = w2s(pts[0][0], pts[0][1]), b = w2s(pts[1][0], pts[1][1]);
    const dentro = pontoEmRect(a[0], a[1], m) && pontoEmRect(b[0], b[1], m);
    const pega = contencao ? dentro : segInterceptaRect(a[0], a[1], b[0], b[1], m);
    if (pega) itens.set(editor.chaveTrecho(i), { tipo: "trecho", idx: i });
  }
  const entSel = entidadesNaArea(m);
  const baseEnts = m.aditivo ? new Set(S.editor.cercaSel || []) : new Set();
  for (const i of entSel) baseEnts.add(i);
  S.editor.cercaSel = Array.from(baseEnts).sort((a, b) => a - b);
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
  ed.textoSelecionado = null;
  ed.cercaSel = [];
  S.selecionado = { tipo: "poste", numero: pp.numero };
  selecionarAbaSidebar("detalhes");
  atualizarSelecaoListas(); renderSelectionBar(); renderDetalhes();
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
  ed.textoSelecionado = null;
  ed.cercaSel = [];
  S.selecionado = { tipo: "trecho", idx };
  selecionarAbaSidebar("detalhes");
  atualizarSelecaoListas(); renderSelectionBar(); renderDetalhes();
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
    if (S._bgStale) draw(true);
    if (S.rot.ativo) { ev.preventDefault(); confirmarRotacao(); return; }
    if (!S.projeto) return;
    const ed = S.editor;
    const mundo = s2w(mx, my);
    if (ed.blocoInserir) {
      ev.preventDefault();
      const spec = ed.blocoInserir;
      const sp = editor.snapMundo(mundo);
      const ent = instanciarBlocoDoProjeto({ nome: spec.nome, prims: spec.prims, bbox: spec.bbox }, sp.x, sp.y, spec.escala);
      ed.blocoInserir = null;
      const cvb = $("#epCanvas"); if (cvb) cvb.style.cursor = cursorFerramenta();
      if (ent) {
        let criado = null;
        editor.executar("Inserir bloco " + ent.bloco, () => {
          criado = editor.adicionarEntidadeDesenho(ent);
        }, editorCtx);
        const arr = listaDesenhoAtiva() || [];
        const idx = criado ? arr.indexOf(criado) : -1;
        ed.selecionados = new Set();
        ed.textoSelecionado = null;
        ed.cercaSel = idx >= 0 ? [idx] : [];
        ed.dxfSel = idx >= 0 ? { escopo: "desenho", entIdx: idx } : null;
        S.selecionado = null;
        if ($("#epHud")) $("#epHud").textContent = `Bloco ${ent.bloco} inserido em X ${fmtMover(sp.x)}, Y ${fmtMover(sp.y)} m`;
        atualizarSelecaoListas();
        renderSelectionBar();
        renderDetalhes();
        draw();
        toast.success("Bloco inserido", `${ent.bloco} · escala ${formatarFatorEscala(spec.escala)}x`);
      }
      return;
    }
    if (ed.deslocandoPoste) {
      ev.preventDefault();
      aplicarPontoDeslocamentoPoste(mx, my, ev);
      return;
    }
    if (ed.movendoBase) {
      ev.preventDefault();
      const bcM = baseCapturadaAtual();
      if (!bcM) { finalizarMoverBase(); return; }
      ed.movendoBase.arrastando = {
        mx, my, mundo0: mundo,
        tx0: transformBase(bcM.transform),
        moveu: false,
      };
      cv.classList.add("grabbing");
      renderSelectionBar();
      return;
    }
    if (ed.atribuindoPoste) {
      ev.preventDefault();
      clicarAtribuicaoPoste(mx, my);
      return;
    }
    if (ed.ferramenta === "mover" && ed.moverCAD && ed.moverCAD.definindoBase) {
      const sp = editor.snapMundo(mundo);
      ed.moverCAD.base = [sp.x, sp.y];
      ed.moverCAD.baseManual = true;
      ed.moverCAD.definindoBase = false;
      const cvh = $("#epCanvas"); if (cvh) cvh.style.cursor = cursorFerramenta();
      if ($("#epHud")) $("#epHud").textContent = `Mover: ponto base em X ${fmtMover(sp.x)}, Y ${fmtMover(sp.y)} m — digite a distância ou x,y`;
      try { cmdlineApi?.log?.(`Mover: ponto base em X ${fmtMover(sp.x)}, Y ${fmtMover(sp.y)} m.`, "info"); } catch (e) { /* */ }
      renderSelectionBar(); draw();
      ev.preventDefault();
      setTimeout(() => { try { if (!S.modal) cmdlineApi?.focar(); } catch (e) { /* */ } }, 0);
      return;
    }
    if (ed.ferramenta === "mover" && ed.moverCAD) ed.moverCAD.alvoLivre = null;
    if (ed.reancorarCabo) { concluirReancoramento(mx, my); return; }
    if (S.calculo && S.calculo.resultado && (ed.ferramenta === "select" || ed.ferramenta === "mover")) {
      const hitLab = !bloqueiaRotuloCalculo(mx, my) ? pickRotuloCalculo(mx, my) : null;
      if (hitLab) {
        ed.arrastandoCalc = { key: hitLab.key, mx, my, off0: offsetRotuloCalculo(hitLab.key), moveu: false };
        cv.style.cursor = "grabbing";
        ev.preventDefault();
        return;
      }
    }
    if (ed.viewportAtivo) {
      const vpInfo = viewportAtivoEm(mx, my);
      if (vpInfo && (ed.ferramenta === "select" || ed.ferramenta === "mover")) {
        const vp = vpInfo.pr;
        const altVp = Number(vp.alturaModelo) > 1e-9 ? Number(vp.alturaModelo) : Number(vp.h);
        ed.arrastandoVp = {
          entIdx: vpInfo.entIdx, primIdx: vpInfo.primIdx, mx, my,
          cx0: Number(vp.cx) || 0, cy0: Number(vp.cy) || 0,
          escala: Math.max(1e-12, S.view.scale * (Number(vp.h) / altVp)), moveu: false,
        };
        cv.style.cursor = "grabbing";
        ev.preventDefault();
        return;
      }
      if (!vpInfo) {
        ed.viewportAtivo = null; ed.arrastandoVp = null;
        cv.style.cursor = cursorFerramenta();
      }
    }
    if (S.geoPick && S.geoPick.ativo) {
      const hitGeo = pick(mx, my);
      if (hitGeo && hitGeo.tipo === "poste") {
        const num = hitGeo.numero;
        S.geoPick = null;
        cv.style.cursor = cursorFerramenta();
        draw();
        modaisApi?.abrirModalGeo({ poste: num });
      } else {
        toast.info("Georreferenciar", "Clique em um poste do desenho (Esc cancela).");
      }
      return;
    }
    if (S.calculo && S.calculo.porPoste) {
      const hitCalc = pick(mx, my);
      if (hitCalc && hitCalc.tipo === "poste") clicarPosteCalculoPorPoste(hitCalc.numero);
      else toast.info("Cálculo por poste", "Clique em um poste para escolher o alvo ou marcar uma amarração (Esc cancela).");
      return;
    }
    if (ed.dxfSel) {
      const grip = pickGripAt(mx, my);
      if (grip) {
        const ent = (listaDesenhoAtiva() || [])[grip.entIdx];
        if (ent) {
          editor.iniciarTransacao();
          if (ent.cercaAnot && ent.cercaAnot.grupo) {
            const lista = listaDesenhoAtiva() || [];
            const indices = grupoAnotacaoCerca(lista, grip.entIdx);
            ed.arrastandoCercaAnot = {
              indices, originais: indices.map((i) => clonarEntidade(lista[i])),
              inicioMundo: [mundo[0], mundo[1]], moveu: false,
            };
          } else {
            ed.arrastandoDxf = { escopo: grip.escopo, entIdx: grip.entIdx, orig: clonarEntidade(ent), inicioMundo: mundo, grip, moveu: false };
          }
          ed.dxfSel = { escopo: grip.escopo, entIdx: grip.entIdx };
          ed.selecionados = new Set(); ed.textoSelecionado = null; S.selecionado = null;
          atualizarSelecaoListas(); renderSelectionBar();
          cv.style.cursor = "move"; draw(); return;
        }
      }
    }
    const hit = pick(mx, my);
    const f = ed.ferramenta;

    if (f === "cerca" || f === "cerca-padrao") {
      if (layoutAtivo()) { toast.info("Cerca", "Selecione a aba Modelo para desenhar cercas."); return; }
      const pt = pontoSnapCerca(mundo);
      const cd = ed.cercaDesenho;
      if (!cd) {
        ed.cercaDesenho = {
          modo: f === "cerca-padrao" ? "padrao" : "simples",
          pontos: [pt],
          cfg: f === "cerca-padrao" ? Object.assign({}, S.editor.cercaCfg || CERCA_CFG_PADRAO) : null,
        };
        ed.dxfSel = null; ed.textoSelecionado = null; ed.selecionados = new Set(); S.selecionado = null; ed.cercaSel = [];
        if ($("#epHud")) $("#epHud").textContent = f === "cerca-padrao" ? "Cerca padrão: clique no próximo ponto (Enter finaliza, F fecha, U desfaz)" : "Cerca: clique no próximo ponto (Enter finaliza, F fecha, U desfaz)";
        renderSelectionBar(); draw();
      } else {
        const ult = cd.pontos[cd.pontos.length - 1];
        if (!ult || Math.hypot(pt[0] - ult[0], pt[1] - ult[1]) > 1e-6) cd.pontos.push(pt);
        renderSelectionBar(); draw();
      }
      return;
    }
    if (f === "cerca-converter" || f === "cerca-converter-padrao") {
      if (layoutAtivo()) { toast.info("Cerca", "Selecione a aba Modelo para converter linhas em cerca."); return; }
      const hitC = pickEntidadeDxfAt(mx, my);
      if (hitC) {
        const arr = listaDesenhoAtiva() || [];
        const ent = arr[hitC.entIdx];
        if (!entidadeCercaConvertevel(ent)) { toast.info("Cerca", "Selecione linha, polilinha ou arco."); return; }
        const pos = ed.cercaSel.indexOf(hitC.entIdx);
        if (pos >= 0) ed.cercaSel.splice(pos, 1); else ed.cercaSel.push(hitC.entIdx);
        renderSelectionBar(); draw();
        return;
      }
      ed.cercaMarquee = { x1: mx, y1: my, x2: mx, y2: my, aditivo: ev.ctrlKey || ev.metaKey || ev.shiftKey, moveu: false };
      return;
    }
    if (f === "trim") {
      if (layoutAtivo()) { toast.info("TRIM", "Volte para a aba Modelo para cortar elementos."); return; }
      const hitT = pickEntidadeDxfAt(mx, my);
      if (!hitT) {
        toast.info("TRIM", (ed.cercaSel || []).length
          ? "Clique em uma linha ou polilinha que passa pelo contorno."
          : "Clique em um contorno fechado (retângulo, polilinha fechada ou círculo).");
        return;
      }
      const arr = listaDesenhoAtiva() || [];
      const ent = arr[hitT.entIdx];
      if (!ent) return;
      const polEnt = editor.poligonosDeCorte([ent]);
      if (polEnt.length) {
        ed.cercaSel = ed.cercaSel || [];
        const pos = ed.cercaSel.indexOf(hitT.entIdx);
        if (pos >= 0) ed.cercaSel.splice(pos, 1);
        else ed.cercaSel.push(hitT.entIdx);
        renderSelectionBar(); draw();
        return;
      }
      if (!(ed.cercaSel || []).length) {
        toast.info("TRIM", "Selecione primeiro um contorno fechado (retângulo, polilinha fechada ou círculo).");
        return;
      }
      const cortes = ed.cercaSel.map((i) => arr[i]).filter(Boolean);
      const polys = editor.poligonosDeCorte(cortes);
      const res = editor.apararEntidadeComPoligonos(ent, polys);
      if (!res.alterada) {
        toast.info("TRIM", "Essa linha não cruza o interior do contorno selecionado.");
        return;
      }
      const idxAlvo = hitT.entIdx;
      const tipo = ent.tipo || "elemento";
      editor.executar("TRIM " + tipo, () => {
        const atual = listaDesenhoAtiva() || [];
        if (!atual[idxAlvo]) return;
        if (res.removida) {
          atual.splice(idxAlvo, 1);
          ed.cercaSel = (ed.cercaSel || []).map((i) => (i > idxAlvo ? i - 1 : i)).filter((i) => i !== idxAlvo);
        } else {
          atual[idxAlvo] = res.ent;
        }
        S.projeto._desenhoRev = (S.projeto._desenhoRev || 0) + 1;
      }, editorCtx);
      toast.success("TRIM", res.removida ? `${tipo} removido (todo dentro do contorno)` : `${tipo} cortado`);
      renderSelectionBar(); draw();
      return;
    }
    if (f === "dan") {
      const sel = pickLinhaAnguloAt(mx, my);
      if (!sel) { toast.info("DAN", "Clique sobre uma linha, polilinha ou cabo."); return; }
      const chaveLinha = (s) => (s.tipo === "dxf" ? `dxf:${s.entIdx}:${s.primIdx}` : `trecho:${s.idx}`);
      if (!Array.isArray(ed.danPick)) ed.danPick = [];
      if (!ed.danPick.length) {
        ed.danPick = [sel];
        if ($("#epHud")) $("#epHud").textContent = "DAN: primeira linha selecionada — clique na segunda linha";
        renderSelectionBar(); draw();
        return;
      }
      if (chaveLinha(ed.danPick[0]) === chaveLinha(sel)) {
        ed.danPick[0] = sel;
        draw();
        return;
      }
      const par = { s1: ed.danPick[0], s2: sel };
      const m = medirAnguloEntreSegmentos(par.s1, par.s2);
      if (!m.ok) {
        toast.info("DAN", m.paralelas ? "As linhas são paralelas; não há ângulo entre elas." : "Não foi possível medir o ângulo entre essas linhas.");
        ed.danPick = [sel];
        draw();
        return;
      }
      ed.danMedidas = Array.isArray(ed.danMedidas) ? ed.danMedidas : [];
      ed.danMedidas.push(par);
      ed.danPick = [];
      toast.success("DAN", `Ângulo ${m.interno.toFixed(1)}° · deflexão ${m.deflexao.toFixed(1)}°`);
      if ($("#epHud")) $("#epHud").textContent = `DAN: ângulo ${m.interno.toFixed(1)}° — clique em mais duas linhas ou Esc para sair`;
      renderSelectionBar(); draw();
      return;
    }
    if (f === "viewport") {
      if (!layoutAtivo()) {
        toast.info("Viewport", "Viewport só existe em layout. Use Projeto > Layout para abrir um layout primeiro.");
        return;
      }
      const pt = s2w(mx, my);
      const pv = ed.pendenteViewport;
      if (!pv) {
        ed.pendenteViewport = { x1: pt[0], y1: pt[1] };
        ed.dxfSel = null; ed.selecionados = new Set(); ed.textoSelecionado = null; S.selecionado = null;
        if ($("#epHud")) $("#epHud").textContent = "Viewport: clique no canto oposto (Esc cancela)";
        renderSelectionBar(); draw();
        return;
      }
      const dpx = Math.hypot((pt[0] - pv.x1) * S.view.scale, (pt[1] - pv.y1) * S.view.scale);
      ed.pendenteViewport = null;
      if (dpx < 8) {
        toast.info("Viewport", "Defina uma área maior para o viewport (dois cantos opostos).");
        draw();
        return;
      }
      const ent = criarEntidadeViewport(pv.x1, pv.y1, pt[0], pt[1]);
      const arr = listaDesenhoAtiva();
      arr.push(ent);
      S.projeto._desenhoRev = (S.projeto._desenhoRev || 0) + 1;
      ed.dxfSel = { escopo: "desenho", entIdx: arr.length - 1 };
      ed.selecionados = new Set(); ed.textoSelecionado = null; S.selecionado = null; S.hover = null;
      selecionarAbaSidebar("detalhes");
      atualizarSelecaoListas(); renderSelectionBar(); renderDetalhes(); atualizarToolbarEditor();
      draw();
      toast.success("Viewport criado", `Janela do Model ${fmtProp(ent.prims[0].w, 1)} × ${fmtProp(ent.prims[0].h, 1)} — arraste as alças para redimensionar ou edite a escala nas Propriedades.`);
      return;
    }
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
      const handles = (S.picks && S.picks.textoHandles) || [];
      let hitH = null, hitHD = 10;
      for (const h of handles) {
        const d = Math.hypot(h.x - mx, h.y - my);
        if (d > hitHD) continue;
        if (h.escopo === "dxf" && h.entIdx != null) { hitH = h; hitHD = d; }
        else if (h.idx != null && h.idx === ed.textoSelecionado) { hitH = h; hitHD = d; }
      }
      if (hitH && hitH.escopo === "dxf" && hitH.entIdx != null) {
        const arrH = listaDesenhoAtiva() || [];
        const entH = arrH[hitH.entIdx];
        const prH = entH && entH.prims ? entH.prims[hitH.primIdx] : null;
        if (entH && prH && prH.t === "text") {
          ed.selecionados = new Set(); ed.textoSelecionado = null; S.selecionado = null;
          ed.cercaSel = [hitH.entIdx]; ed.dxfSel = { escopo: "desenho", entIdx: hitH.entIdx };
          editor.iniciarTransacao();
          ed.textoDrag = {
            mode: "largura", tipo: "dxf", escopo: "desenho", entIdx: hitH.entIdx, primIdx: hitH.primIdx,
            edge: hitH.edge, original: clonarEntidade(entH), snapBase: ed.transacao.antes,
            inicioMundo: [mundo[0], mundo[1]], moveu: false,
          };
          atualizarSelecaoListas(); renderSelectionBar(); renderDetalhes();
          const cvh = $("#epCanvas"); if (cvh) cvh.style.cursor = "ew-resize";
          draw();
          return;
        }
      } else if (hitH && ed.textoSelecionado != null) {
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
          cv.style.cursor = "move";
          atualizarSelecaoListas(); renderSelectionBar(); renderDetalhes();
          draw();
          return;
        }
      }
    }
    const dxfAn = pickAnotacaoDxfAt(mx, my);
    const blocoHit = (dxfAn && dxfAn.tipo === "trecho") ? null : pickBlocoPosteAt(mx, my);
    const anCaboHit = (f === "select" || f === "mover") && !ev.ctrlKey && !ev.metaKey && !blocoHit
      ? pickAnotCaboAt(mx, my) : null;
    const anDirect = (f === "select" || f === "mover") && !ev.ctrlKey && !ev.metaKey && !blocoHit
      ? pickAnotacaoDireta(mx, my) : null;
    const anDirectHit = !!anDirect;
    const anDxfHit = (f === "select" || f === "mover") && !ev.ctrlKey && !ev.metaKey && dxfAn && !blocoHit;
    if (anDxfHit || anCaboHit || anDirectHit) {
      if (dxfAn && anDxfHit) {
        if (dxfAn.tipo === "trecho") { iniciarArrastoAnotacaoCabo(dxfAn.idx, mundo); return; }
        if (dxfAn.tipo === "poste") { iniciarArrastoAnotacaoPoste(acharPoste(dxfAn.numero), mundo); return; }
      }
      // Anotacao de cabo gerada (texto/bolha): o retangulo e mais justo que o
      // bbox da anotacao de poste, entao tem prioridade sobre ela.
      if (anCaboHit) { iniciarArrastoAnotacaoCabo(anCaboHit.idx, mundo); return; }
      const hitAn = anDirect || pickAnotacao(mx, my);
      if (!hitAn) return;
      iniciarArrastoAnotacaoPoste(acharPoste(hitAn.numero), mundo);
      return;
    }
    if (f === "poste") {
      const sp = editor.snapMundo(mundo);
      editor.executar("Criar poste", () => {
        const p = editor.criarPosteEditor(sp.x, sp.y);
        if (p) { ed.selecionados = new Set([editor.chavePoste(p.numero)]); S.selecionado = { tipo: "poste", numero: p.numero }; }
      }, editorCtx);
      if (S.selecionado && S.selecionado.tipo === "poste") abrirDetalhesLateral("poste", S.selecionado.numero);
      toast.success("Poste criado", "P" + (S.selecionado ? S.selecionado.numero : "?") + " — edite as propriedades no painel lateral");
      return;
    }
    if (f === "cabo-mt" || f === "cabo-bt") {
      const rede = f === "cabo-mt" ? "MT" : "BT";
      if (!ed.caboConfig || ed.caboConfig.rede !== rede) { abrirEscolhaCabo(rede); return; }
      let numeroPoste = (hit && hit.tipo === "poste") ? hit.numero : null;
      let pontoAncora = null;
      if (rede === "BT") {
        const alvoBT = acharPosteAncoraBT(mx, my, 14);
        if (alvoBT) {
          numeroPoste = alvoBT.numero;
          pontoAncora = alvoBT.ancora;
        } else if (numeroPoste != null) {
          const p = acharPoste(numeroPoste);
          pontoAncora = p
            ? ancoraMaisProxima(ancorasMundoPoste(p, blocoEfetivoPoste(p, S.projeto)), mundo)
            : null;
        }
      }
      if (numeroPoste == null) { toast.info("Cabo", "Clique em um poste para iniciar."); return; }
      if (!ed.pendenteCabo) {
        const ponto = rede === "BT" ? (pontoAncora || [mundo[0], mundo[1]]) : [mundo[0], mundo[1]];
        ed.pendenteCabo = { rede, numero: numeroPoste, ponto };
        const resumo = resumoCaboConfig(rede);
        if ($("#epHud")) {
          $("#epHud").textContent = rede === "BT"
            ? `Cabo BT (${resumo}) · P${numeroPoste} ancorado no ponto do meio — clique no poste de destino (Esc cancela)`
            : `Cabo ${rede} (${resumo}) · P${numeroPoste} → clique no poste de destino (Esc cancela)`;
        }
        draw();
        return;
      }
      const prim = ed.pendenteCabo.numero;
      const refIni = ed.pendenteCabo.ponto;
      ed.pendenteCabo = null;
      if (prim === numeroPoste) { toast.info("Cabo", "Escolha outro poste."); draw(); return; }
      const refFim = rede === "BT" ? (pontoAncora || [mundo[0], mundo[1]]) : [mundo[0], mundo[1]];
      let criados = [];
      editor.executar(`Criar cabo${(ed.caboConfig?.descricoes?.length || 0) > 1 ? "s" : ""} ${rede} P${prim}-P${numeroPoste}`, () => {
        criados = editor.criarCabosEditor(rede, prim, numeroPoste, { inicioRef: refIni, fimRef: refFim }, ed.caboConfig || {});
        if (criados.length) {
          const idx = S.projeto.trechos.length - 1;
          ed.selecionados = new Set([editor.chaveTrecho(idx)]);
          S.selecionado = { tipo: "trecho", idx };
        }
      }, editorCtx);
      if (criados.length > 1) {
        toast.success("Cabos criados", `${criados.length} cabos ${rede} lançados entre P${prim} e P${numeroPoste}.`);
      }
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
    if (hit && hit.tipo === "estrutura" && !(ev.ctrlKey || ev.metaKey)) {
      const pE = acharPoste(hit.numero);
      if (!pE) return;
      selecionarEstrutura(hit.numero, hit.chave);
      const trE = transformEstruturaPoste(pE, hit.chave);
      editor.iniciarTransacao();
      ed.arrastandoEstrutura = {
        numero: hit.numero, chave: hit.chave, dx0: trE.dx, dy0: trE.dy,
        inicioMundo: [mundo[0], mundo[1]], moveu: false,
      };
      cv.style.cursor = "move";
      draw();
      return;
    }
    if (hit && hit.tipo === "posteLivre" && !(ev.ctrlKey || ev.metaKey)) {
      const pp = acharPoste(hit.numero);
      if (!pp) return;
      const papel = hit.papel === "instalado" ? "instalado" : "removido";
      if (ed.moverCAD && ed.moverCAD.ativo) {
        ed.selecionados = new Set();
        ed.dxfSel = null;
        ed.textoSelecionado = null;
        ed.cercaSel = [];
        S.selecionado = null;
        ed.moverCAD.alvoLivre = { numero: pp.numero, papel };
        ed.moverCAD.definindoBase = false;
      }
      const pos0 = (papel === "instalado" ? posicaoPosteInstalado(pp) : posicaoPosteRemovido(pp)) || [pp.x, pp.y];
      editor.iniciarTransacao();
      ed.arrastandoRemovido = {
        numero: pp.numero, papel, snapBase: ed.transacao.antes, pos0, inicioMundo: mundo, moveu: false,
      };
      ed.textoSelecionado = null;
      cv.style.cursor = "move";
      draw();
      return;
    }
    if (hit && hit.tipo === "poste" && !(ev.ctrlKey || ev.metaKey)) {
      const key = editor.chavePoste(hit.numero);
      const jaSel = ed.selecionados.has(key);
      if (!jaSel) {
        ed.selecionados = new Set([key]);
        ed.cercaSel = [];
        ed.dxfSel = null;
        ed.textoSelecionado = null;
      }
      S.selecionado = { tipo: "poste", numero: hit.numero };
      selecionarAbaSidebar("detalhes");
      atualizarSelecaoListas(); renderSelectionBar(); renderDetalhes(); atualizarToolbarEditor();
      // Selecao mista (postes + cabos + elementos do desenho + textos):
      // arrasta tudo junto preservando os demais itens.
      if (totalItensSelecionados() > 1 || (ed.cercaSel || []).length || ed.textoSelecionado != null) {
        if (iniciarArrastoMulti(hit, mundo)) return;
      }
      ed.dxfSel = null; ed.textoSelecionado = null; ed.cercaSel = [];
      const numeros = [];
      for (const k of ed.selecionados) if (k.startsWith("poste:")) numeros.push(Number(k.slice(6)));
      if (!numeros.includes(hit.numero)) numeros.push(hit.numero);
      editor.iniciarTransacao();
      S.selecionado = { tipo: "poste", numero: hit.numero };
      const prim = acharPoste(hit.numero);
      ed.arrastando = {
        numeros, snapBase: ed.transacao.antes, pos0: prim ? [prim.x, prim.y] : [0, 0],
        inicioMundo: mundo, moveu: false,
        // Na substituicao o poste instalando move livremente (sem snap) e sem
        // arrastar o bloco removendo, que tem posicao propria.
        livre: !!(prim && prim.operacao === "Substituir" && numeros.length === 1),
      };
      cv.style.cursor = "move";
      draw();
      return;
    }
    if (ev.ctrlKey || ev.metaKey) {
      if (hit && hit.tipo === "poste") { selecionarPoste(hit.numero, false, ev); return; }
      if (hit && hit.tipo === "trecho") { selecionarTrecho(hit.idx, false, ev); return; }
      if (hit && hit.tipo === "dxf") {
        ed.cercaSel = ed.cercaSel || [];
        const pos = ed.cercaSel.indexOf(hit.entIdx);
        if (pos >= 0) ed.cercaSel.splice(pos, 1); else ed.cercaSel.push(hit.entIdx);
        ed.dxfSel = null; ed.textoSelecionado = null;
        renderSelectionBar(); draw();
        return;
      }
      return;
    }
    if (hit && hit.tipo === "dxf") {
      const ent = (listaDesenhoAtiva() || [])[hit.entIdx];
      if (!ent) return;
      const jaNoGrupo = (ed.cercaSel || []).includes(hit.entIdx) || !!(ed.dxfSel && ed.dxfSel.entIdx === hit.entIdx);
      const temOutros = ed.selecionados.size > 0 || ed.textoSelecionado != null ||
        (ed.cercaSel || []).some((i) => i !== hit.entIdx);
      if (jaNoGrupo && temOutros) {
        ed.cercaSel = Array.from(new Set([...(ed.cercaSel || []), hit.entIdx]));
        ed.dxfSel = { escopo: "desenho", entIdx: hit.entIdx };
        ed.textoSelecionado = null; S.selecionado = null; S.hover = null;
        atualizarSelecaoListas(); renderSelectionBar(); renderDetalhes();
        if (iniciarArrastoMulti(hit, mundo)) return;
      }
      ed.selecionados = new Set(); ed.textoSelecionado = null; ed.marquee = null;
      ed.cercaSel = [hit.entIdx];
      ed.dxfSel = { escopo: "desenho", entIdx: hit.entIdx };
      S.selecionado = null; S.hover = null;
      selecionarAbaSidebar("detalhes");
      atualizarSelecaoListas(); renderSelectionBar(); renderDetalhes(); atualizarToolbarEditor();
      editor.iniciarTransacao();
      if (ent.cercaAnot && ent.cercaAnot.grupo) {
        const lista = listaDesenhoAtiva() || [];
        const indices = grupoAnotacaoCerca(lista, hit.entIdx);
        ed.arrastandoCercaAnot = {
          indices, originais: indices.map((i) => clonarEntidade(lista[i])),
          inicioMundo: [mundo[0], mundo[1]], moveu: false,
        };
      } else {
        ed.arrastandoDxf = { escopo: "desenho", entIdx: hit.entIdx, orig: clonarEntidade(ent), inicioMundo: mundo, grip: null, moveu: false };
      }
      draw();
      return;
    }
    if (hit && hit.tipo === "trecho") {
      const keyT = editor.chaveTrecho(hit.idx);
      const jaSelT = ed.selecionados.has(keyT) && (totalItensSelecionados() > 1 || (ed.cercaSel || []).length || ed.textoSelecionado != null);
      if (jaSelT) {
        ed.dxfSel = null; S.selecionado = { tipo: "trecho", idx: hit.idx };
        selecionarAbaSidebar("detalhes");
        atualizarSelecaoListas(); renderSelectionBar(); renderDetalhes();
        if (iniciarArrastoMulti(hit, mundo)) return;
      }
      selecionarTrecho(hit.idx, false, ev);
      return;
    }
    // area vazia: caixa de selecao
    ed.dxfSel = null;
    const aditivoM = ev.ctrlKey || ev.metaKey || ev.shiftKey;
    if (!aditivoM) ed.cercaSel = [];
    ed.marquee = { x1: mx, y1: my, x2: mx, y2: my, aditivo: aditivoM, moveu: false };
  });

  cv.addEventListener("mousemove", (ev) => {
    const [mx, my] = posMouse(ev);
    const mundo = s2w(mx, my);
    S.editor.mouseMundo = [mundo[0], mundo[1]];
    S.editor.mouseScreen = [mx, my];
    atualizarStatusCoord(mundo);
    if (S.editor.ferramenta === "mover" && S.editor.moverCAD) agendarDraw();
    if (S.editor.deslocandoPoste) {
      const d = S.editor.deslocandoPoste;
      d.previewAlvo = alvoDeslocamentoPoste(mx, my, ev.altKey);
      const alvo = d.previewAlvo;
      if (alvo && $("#epHud")) {
        const dx = alvo[0] - d.posAtual[0], dy = alvo[1] - d.posAtual[1];
        const dist = Math.hypot(dx, dy);
        const ang = dist > 1e-6 ? ((Math.atan2(dy, dx) * 180 / Math.PI) % 360 + 360) % 360 : 0;
        $("#epHud").textContent = `Deslocar poste P${d.numero}: ${fmtMover(dist)} m · ${ang.toFixed(1).replace(".", ",")}° — clique para aplicar · Enter/botão direito conclui · Esc sai`;
      }
      cv.style.cursor = "crosshair";
      agendarDraw();
      return;
    }
    if (S.editor.movendoBase) {
      const mb = S.editor.movendoBase;
      const bc = baseCapturadaAtual();
      if (!bc) { finalizarMoverBase(); return; }
      if (mb.arrastando) {
        const a = mb.arrastando;
        let dx = mundo[0] - a.mundo0[0], dy = mundo[1] - a.mundo0[1];
        if (S.editor.orto) {
          if (Math.abs(dx) >= Math.abs(dy)) dy = 0; else dx = 0;
        }
        dx = Math.round(dx * 100) / 100;
        dy = Math.round(dy * 100) / 100;
        if (Math.hypot(dx, dy) > 1e-6) a.moveu = true;
        const t = transformBase(a.tx0);
        t.dx = Math.round((a.tx0.dx + dx) * 1000) / 1000;
        t.dy = Math.round((a.tx0.dy + dy) * 1000) / 1000;
        aplicarTransformBase(bc, t);
        if ($("#epHud")) $("#epHud").textContent = `Mover base: Δ X ${fmtMover(dx)} m, Y ${fmtMover(dy)} m — solte para aplicar · Enter/Esc encerra`;
        cv.style.cursor = "grabbing";
        agendarDraw();
        return;
      }
      if ($("#epHud")) $("#epHud").textContent = "Mover base: arraste para deslocar a base capturada · Enter/duplo clique/botão direito conclui · Esc sai";
      cv.style.cursor = "grab";
      return;
    }
    if (S.editor.atribuindoPoste) {
      const a = S.editor.atribuindoPoste;
      if (a.etapa === "base") {
        const hit = itensBaseNoPonto(mx, my).find((h) => h.tipo === "basePoste" && h.origem === "capturada") || null;
        const mudouHover = a.hoverBase !== hit;
        a.hoverBase = hit;
        if (mudouHover) renderSelectionBar();
      } else {
        const p = pickPosteProjetoEm(mx, my);
        const numero = p ? p.numero : null;
        const mudouHover = a.hoverPoste !== numero;
        a.hoverPoste = numero;
        if (mudouHover) renderSelectionBar();
      }
      cv.style.cursor = "crosshair";
      agendarDraw();
      return;
    }
    if (S.editor.arrastandoCalc) {
      const a = S.editor.arrastandoCalc;
      const dxPx = mx - a.mx, dyPx = my - a.my;
      if (Math.abs(dxPx) > 1 || Math.abs(dyPx) > 1) a.moveu = true;
      S.calculo.offsets = S.calculo.offsets || {};
      S.calculo.offsets[a.key] = [
        a.off0[0] + dxPx / Math.max(1e-9, S.view.scale),
        a.off0[1] - dyPx / Math.max(1e-9, S.view.scale),
      ];
      if ($("#epHud")) $("#epHud").textContent = "Rótulo do cálculo movido · camada temporária (não vai para o DXF)";
      agendarDraw();
      return;
    }
    if (S.editor.arrastandoView) {
      const d = S.editor.arrastandoView;
      const dx = mx - d.mx, dy = my - d.my;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) d.moved = true;
      S.view.ox = d.ox + dx; S.view.oy = d.oy + dy;
      agendarDraw();
      return;
    }
    if (S.editor.reancorarCabo) {
      const rc = S.editor.reancorarCabo;
      const tr = acharTrecho(rc.idx);
      if (!tr) { cancelarReancoramento(); return; }
      const alvo = acharAlvoReancoramento(mx, my, tr.rede);
      S.hover = alvo ? { tipo: "poste", numero: alvo.numero } : null;
      const cvr = $("#epCanvas"); if (cvr) cvr.style.cursor = "crosshair";
      if ($("#epHud")) {
        const ponta = rc.lado === "inicio" ? "P" + tr.origem : "P" + tr.destino;
        $("#epHud").textContent = alvo
          ? `Desancorar rede ${tr.id}: solte a ponta ${ponta} em P${alvo.numero}` + (tr.rede === "BT" ? " (ponto do meio)" : "") + " · Esc cancela"
          : `Desancorar rede ${tr.id}: clique em ${tr.rede === "BT" ? "um poste (o cabo ancora no ponto do meio)" : "outro poste"} · Esc cancela`;
      }
      agendarDraw();
      return;
    }
    if (S.editor.arrastandoVp) {
      const a = S.editor.arrastandoVp;
      const info = viewportAtivoInfo();
      if (!info || !info.pr) { S.editor.arrastandoVp = null; return; }
      const dxPx = mx - a.mx, dyPx = my - a.my;
      if (Math.abs(dxPx) > 2 || Math.abs(dyPx) > 2) a.moveu = true;
      const pr = info.pr;
      pr.cx = Math.round((a.cx0 - dxPx / Math.max(1e-12, a.escala)) * 10000) / 10000;
      pr.cy = Math.round((a.cy0 - dyPx / Math.max(1e-12, a.escala)) * 10000) / 10000;
      if (S.projeto) S.projeto._desenhoRev = (S.projeto._desenhoRev || 0) + 1;
      if ($("#epHud")) $("#epHud").textContent = "Viewport ativo: arrastando vista do Model — duplo clique/Esc sai";
      agendarDraw();
      return;
    }
    if (S.editor.arrastandoMulti) {
      const a = S.editor.arrastandoMulti;
      let dx = mundo[0] - a.inicioMundo[0], dy = mundo[1] - a.inicioMundo[1];
      if (S.editor.orto) {
        if (Math.abs(dx) >= Math.abs(dy)) dy = 0; else dx = 0;
      }
      let snapTipo = null;
      if (a.numeros.length) {
        const alvo = [a.origem[0] + dx, a.origem[1] + dy];
        const sp = editor.snapMundo(alvo, {
          excluirPostes: new Set(a.numeros), semSnap: ev.altKey, usarGrade: !ev.altKey,
        });
        dx = sp.x - a.origem[0]; dy = sp.y - a.origem[1];
        snapTipo = sp.tipo;
        editor.moverPostesComBase(a.snapBase, a.numeros, dx, dy);
      }
      if (a.dxf.length) {
        const arr = listaDesenhoAtiva() || [];
        for (const item of a.dxf) {
          if (!item.ent || !arr[item.idx]) continue;
          arr[item.idx] = transladarEntidade(clonarEntidade(item.ent), dx, dy);
        }
        if (S.projeto) S.projeto._desenhoRev = (S.projeto._desenhoRev || 0) + 1;
      }
      for (const txi of a.textos) {
        const tx = S.projeto && S.projeto.textos ? S.projeto.textos[txi.idx] : null;
        if (!tx) continue;
        tx.x = Math.round((txi.x + dx) * 100) / 100;
        tx.y = Math.round((txi.y + dy) * 100) / 100;
      }
      a.delta = [dx, dy];
      if (Math.hypot(dx, dy) > 1e-6) a.moveu = true;
      if ($("#epHud")) {
        const qtd = a.numeros.length + a.trechos.length + a.dxf.length + a.textos.length;
        $("#epHud").textContent = `Mover ${qtd} item(ns) — Δ ${dx.toFixed(2)}, ${dy.toFixed(2)} m` + (snapTipo ? ` · snap ${snapTipo}` : "");
      }
      agendarDraw();
      return;
    }
    if (S.editor.arrastandoCercaAnot) {
      const a = S.editor.arrastandoCercaAnot;
      const dx = mundo[0] - a.inicioMundo[0], dy = mundo[1] - a.inicioMundo[1];
      const clones = moverAnotacaoCerca(a.originais, dx, dy);
      for (let k = 0; k < a.indices.length; k++) substituirEntidadeDxf("desenho", a.indices[k], clones[k]);
      if (Math.hypot(dx, dy) > 1e-6) a.moveu = true;
      if ($("#epHud")) $("#epHud").textContent = `Mover anotação da cerca — Δ ${dx.toFixed(2)}, ${dy.toFixed(2)} m`;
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
      const tx = a.tipo === "dxf" ? null : (S.projeto.textos || [])[a.idx];
      if (a.tipo !== "dxf" && !tx) return;
      if (a.mode === "largura") {
        if (a.tipo === "dxf") {
          const orig = a.original;
          const pr0 = orig && orig.prims ? orig.prims[a.primIdx] : null;
          if (!pr0 || pr0.t !== "text") return;
          const novo = clonarEntidade(orig);
          const pr = (novo.prims || [])[a.primIdx];
          const rotR = ((Number(pr0.rot) || 0) * Math.PI) / 180;
          const dxm = mundo[0] - (Number(pr0.p[0]) || 0), dym = mundo[1] - (Number(pr0.p[1]) || 0);
          const lx = dxm * Math.cos(rotR) + dym * Math.sin(rotR);
          const ha = String(pr0.halign || "left").toLowerCase();
          let nova = (ha === "center" || ha === "middle") ? Math.abs(lx) * 2 : Math.abs(lx);
          nova = Math.max(0.05, Math.min(100000, Math.round(nova * 100) / 100));
          pr.boxW = nova;
          pr.mtext = true;
          substituirEntidadeDxf(a.escopo || "desenho", a.entIdx, novo);
          a.moveu = true;
          sincronizarPainelTexto(true);
          if ($("#epHud")) $("#epHud").textContent = `Largura da caixa MTEXT: ${nova.toFixed(2)} m`;
          agendarDraw();
          return;
        }
        const loc = mundoParaLocal(tx, mundo[0], mundo[1]);
        const box = caixaTexto(tx);
        let nova = box.ha === "center" ? Math.abs(loc[0]) * 2 : Math.abs(loc[0]);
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
    if (S.editor.arrastandoEstrutura) {
      const a = S.editor.arrastandoEstrutura;
      const pe = acharPoste(a.numero);
      if (!pe) return;
      let dxW = mundo[0] - a.inicioMundo[0], dyW = mundo[1] - a.inicioMundo[1];
      if (S.editor.orto) {
        if (Math.abs(dxW) >= Math.abs(dyW)) dyW = 0; else dxW = 0;
      }
      const rotP = ((Number(pe.rotacao) || 0) * Math.PI) / 180;
      const cp = Math.cos(rotP), sp = Math.sin(rotP);
      const ldx = dxW * cp + dyW * sp;
      const ldy = -dxW * sp + dyW * cp;
      definirTransformEstruturaPoste(pe, a.chave, { dx: a.dx0 + ldx, dy: a.dy0 + ldy });
      if (Math.hypot(dxW, dyW) > 1e-6) a.moveu = true;
      if ($("#epHud")) $("#epHud").textContent = `Mover estrutura ${a.chave} P${a.numero} · Δ local ${ldx.toFixed(2)}, ${ldy.toFixed(2)} m`;
      agendarDraw();
      return;
    }
    if (S.editor.arrastandoRemovido) {
      const a = S.editor.arrastandoRemovido;
      const pp = acharPoste(a.numero);
      if (!pp) return;
      const dx = mundo[0] - a.inicioMundo[0], dy = mundo[1] - a.inicioMundo[1];
      const papel = a.papel === "instalado" ? "instalado" : "removido";
      definirPosicaoBlocoLivre(pp, papel, a.pos0[0] + dx, a.pos0[1] + dy);
      if (Math.hypot(dx, dy) > 1e-6) a.moveu = true;
      if ($("#epHud")) $("#epHud").textContent = `Mover bloco ${papel === "instalado" ? "instalado" : "removido"} P${a.numero} · Δ ${dx.toFixed(2)}, ${dy.toFixed(2)} m`;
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
      let sp;
      if (a.livre) {
        // Poste em Substituir: movimento livre (sem snap), como o bloco removendo.
        sp = {
          x: Math.round((a.pos0[0] + dx) * 100) / 100,
          y: Math.round((a.pos0[1] + dy) * 100) / 100,
          tipo: null,
        };
      } else {
        sp = editor.snapMundo(alvo, {
          excluirPostes: new Set(a.numeros), semSnap: ev.altKey, usarGrade: !ev.altKey,
        });
      }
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
    if (S.editor.pendenteViewport) { agendarDraw(); return; }
    if (S.editor.cercaMarquee) {
      const cm = S.editor.cercaMarquee;
      cm.x2 = mx; cm.y2 = my;
      if (Math.hypot(cm.x2 - cm.x1, cm.y2 - cm.y1) > 3) cm.moveu = true;
      agendarDraw(); return;
    }
    if (S.editor.cercaDesenho) { agendarDraw(); return; }
    if (!S.projeto) return;
    const fAtual = S.editor.ferramenta;
    if (ehFerramentaDesenho(fAtual)) { agendarDraw(); return; }
    if (fAtual !== "select" && fAtual !== "mover") {
      if (fAtual === "cabo-bt") {
        const alvoBT = acharPosteAncoraBT(mx, my, 14);
        const novoHover = alvoBT ? { tipo: "poste", numero: alvoBT.numero } : null;
        const mudouHover = (novoHover && (!S.hover || S.hover.tipo !== "poste" || S.hover.numero !== novoHover.numero))
          || (!novoHover && !!S.hover);
        S.hover = novoHover;
        const resumoBT = resumoCaboConfig("BT");
        if ($("#epHud")) {
          if (alvoBT) {
            $("#epHud").textContent = S.editor.pendenteCabo
              ? `Cabo BT (${resumoBT}): clique no poste P${alvoBT.numero} para ancorar no ponto do meio (Esc cancela)`
              : `Cabo BT (${resumoBT}): P${alvoBT.numero} — clique para ancorar no ponto do meio (Esc cancela)`;
          } else {
            $("#epHud").textContent = `Cabo BT (${resumoBT}): passe o mouse sobre um poste (ancoragem no ponto do meio) · Esc cancela`;
          }
        }
        if (mudouHover || S.editor.pendenteCabo) agendarDraw();
        cv.style.cursor = "crosshair";
        return;
      }
      if (fAtual === "poste" || fAtual === "cabo-mt") agendarDraw();
      return;
    }
    const h = pick(mx, my);
    const baseHoverAnterior = S.baseHover || null;
    const baseHitsHover = (!h && baseVisivelNoMapa()) ? itensBaseNoPonto(mx, my) : [];
    const baseHoverNovo = baseHitsHover.length
      ? { tipo: baseHitsHover[0].tipo, item: baseHitsHover[0].item, wx: baseHitsHover[0].wx, wy: baseHitsHover[0].wy }
      : null;
    S.baseHover = baseHoverNovo;
    const baseHoverMudou = (!!baseHoverAnterior !== !!baseHoverNovo)
      || (!!baseHoverNovo && (baseHoverAnterior.tipo !== baseHoverNovo.tipo || baseHoverAnterior.item !== baseHoverNovo.item));
    if (S.calculo && S.calculo.resultado && !bloqueiaRotuloCalculo(mx, my)) {
      const hitLab = pickRotuloCalculo(mx, my);
      if (hitLab) {
        S.hover = null;
        if (S.baseHover) { S.baseHover = null; agendarDraw(); }
        cv.style.cursor = "move";
        if ($("#epHud")) $("#epHud").textContent = "Rótulo do cálculo · arraste para mover na camada temporária";
        return;
      }
    }
    const mudou = (h && (!S.hover || h.tipo !== S.hover.tipo || h.numero !== S.hover.numero || h.idx !== S.hover.idx
      || h.chave !== S.hover.chave || (h.papel || "") !== (S.hover.papel || ""))) || (!h && S.hover);
    // texto livre: pick() ja retorna tipo "texto" (pickTextoAt e o primeiro)
    const txtHover = (h && h.tipo === "texto") ? { idx: h.idx } : (!h ? pickTextoAt(mx, my) : null);
    if (txtHover) {
      if (S.baseHover) { S.baseHover = null; agendarDraw(); }
      const jaTxt = S.hover && S.hover.tipo === "texto" && S.hover.idx === txtHover.idx;
      if (!jaTxt) {
        S.hover = { tipo: "texto", idx: txtHover.idx };
        if ($("#epHud")) {
          const tx = S.projeto.textos[txtHover.idx];
          if (tx) $("#epHud").textContent = `Texto: ${String(tx.texto || "").slice(0, 40)} · arraste para mover · duplo clique edita`;
        }
        agendarDraw();
      }
      cv.style.cursor = "move";
      return;
    }
    // anotacao de cabo gerada: clique-arrasto move a anotacao (guia segue o vao)
    const anCaboHover = h && h.tipo === "trecho" ? pickAnotCaboAt(mx, my) : null;
    if (anCaboHover) {
      const jaAn = S.hover && S.hover.tipo === "anotCabo" && S.hover.idx === anCaboHover.idx;
      if (!jaAn) {
        S.hover = { tipo: "anotCabo", idx: anCaboHover.idx };
        const tc = acharTrecho(anCaboHover.idx);
        if (tc && $("#epHud")) $("#epHud").textContent = `Anotação do cabo ${tc.id} · arraste para mover`;
        agendarDraw();
      }
      cv.style.cursor = "move";
      return;
    }
    S.hover = h;
    if (!h && S.baseHover) {
      const bh = S.baseHover;
      const item = bh.item || {};
      if ($("#epHud")) {
        if (bh.tipo === "baseInst") {
          const partes = [
            `Base · ${String(item.tipo || item.sigla || "Equipamento").trim()} ${String(item.id || "").trim()}`.trim(),
            item.placa ? `Placa ${item.placa}` : "",
            item.barramento ? `Barr ${item.barramento}` : "",
          ].filter(Boolean);
          $("#epHud").textContent = partes.join(" · ") + " · botão direito copia nº/placa/barramento";
        } else {
          const partes = [
            `Base · Poste ${String(item.id || "").trim()}`.trim(),
            item.barramento ? `Barr ${item.barramento}` : "",
            item.tipo ? String(item.tipo) : "",
          ].filter(Boolean);
          $("#epHud").textContent = partes.join(" · ") + " · botão direito copia nº/barramento";
        }
      }
      cv.style.cursor = "pointer";
      if (baseHoverMudou || mudou) agendarDraw();
      return;
    }
    if (h) {
      if (h.tipo === "posteLivre") {
        const ehInst = h.papel === "instalado";
        if ($("#epHud")) {
          $("#epHud").textContent = ehInst
            ? `Bloco instalado P${h.numero} (sem ponto de coordenada) · arraste para mover livremente`
            : `Bloco removido P${h.numero} (substituição) · arraste para mover livremente`;
        }
        cv.style.cursor = "move";
      } else if (h.tipo === "estrutura") {
        const pE = acharPoste(h.numero);
        const itE = pE ? blocosEstruturaPoste(pE).find((it) => it.chave === h.chave) : null;
        if (itE && $("#epHud")) {
          const trE = transformEstruturaPoste(pE, itE);
          $("#epHud").textContent = `Estrutura ${itE.codigo} · ${pE.id} · bloco ${(itE.bloco && itE.bloco.nome) || "—"} · rotação própria ${Math.round(trE.rot * 10) / 10}° · arraste para mover · Ctrl+E girar · botão direito ±15°`;
        }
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
    cv.style.cursor = S.editor.ferramenta === "select" ? (h ? (h.tipo === "dxf" ? "move" : h.tipo === "estrutura" ? "move" : "pointer") : cursorFerramenta()) : cursorFerramenta();
    if (mudou || baseHoverMudou || S.editor.pendenteCabo) agendarDraw();
  });

  cv.addEventListener("mouseup", (ev) => {
    cv.classList.remove("grabbing");
    if (S.editor.movendoBase) {
      const mb = S.editor.movendoBase;
      if (mb.arrastando) {
        const a = mb.arrastando;
        mb.arrastando = null;
        cv.style.cursor = "grab";
        const bc = baseCapturadaAtual();
        if (bc) {
          const t = transformBase(bc.transform);
          const ddx = Math.round((t.dx - a.tx0.dx) * 100) / 100;
          const ddy = Math.round((t.dy - a.tx0.dy) * 100) / 100;
          if (a.moveu) {
            editor.executar("Mover base do mapa", () => {}, editorCtx);
            toast.success("Base movida", `Δ X ${fmtMover(ddx)} m, Y ${fmtMover(ddy)} m`);
          } else {
            aplicarTransformBase(bc, a.tx0);
            draw();
          }
        }
        renderSelectionBar();
        return;
      }
    }
    if (S.editor.arrastandoCalc) {
      const a = S.editor.arrastandoCalc;
      S.editor.arrastandoCalc = null;
      cv.style.cursor = cursorFerramenta();
      if (a.moveu) { draw(); }
      return;
    }
    if (S.editor.cercaMarquee) {
      const cm = S.editor.cercaMarquee;
      S.editor.cercaMarquee = null;
      if (cm.moveu) selecionarCercaPorArea(cm);
      else if (!cm.aditivo) { S.editor.cercaSel = []; renderSelectionBar(); }
      draw();
      return;
    }
    if (S.editor.arrastandoView) {
      const arrastou = S.editor.arrastandoView.moved;
      S.editor.arrastandoView = null;
      cv.style.cursor = cursorFerramenta();
      if (arrastou) { S._vistaInterageAte = Date.now() + 90; agendarDraw(); }
      else if (S._bgStale) agendarDraw(true);
      return;
    }
    if (S.editor.arrastandoVp) {
      const a = S.editor.arrastandoVp;
      S.editor.arrastandoVp = null;
      if (S.projeto && a.moveu) S.projeto._desenhoRev = (S.projeto._desenhoRev || 0) + 1;
      cv.style.cursor = S.editor.viewportAtivo ? "grab" : cursorFerramenta();
      draw();
      return;
    }
    if (S.editor.arrastandoMulti) {
      const a = S.editor.arrastandoMulti;
      S.editor.arrastandoMulti = null;
      cv.style.cursor = cursorFerramenta();
      if (a.moveu) {
        editor.finalizarTransacao("Mover seleção", editorCtx);
        const qtd = a.numeros.length + a.trechos.length + a.dxf.length + a.textos.length;
        toast.success("Seleção movida", `${qtd} item(ns) · Δ ${(a.delta ? a.delta[0] : 0).toFixed(2)}, ${(a.delta ? a.delta[1] : 0).toFixed(2)} m`);
      } else {
        editor.cancelarTransacao(editorCtx);
      }
      renderSelectionBar(); draw();
      return;
    }
    if (S.editor.arrastandoCercaAnot) {
      const a = S.editor.arrastandoCercaAnot;
      S.editor.arrastandoCercaAnot = null;
      cv.style.cursor = cursorFerramenta();
      if (a.moveu) {
        editor.finalizarTransacao("Mover anotação da cerca", editorCtx);
        toast.success("Anotação da cerca movida", "Linha guia recalculada");
      } else {
        editor.cancelarTransacao(editorCtx);
        draw();
      }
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
        toast.success(a.mode === "largura" ? "Caixa do texto ajustada" : "Texto movido", a.tipo === "dxf" ? "Largura do MTEXT atualizada" : "");
      } else {
        editor.cancelarTransacao(editorCtx);
        if (a.tipo === "dxf") {
          S.editor.textoSelecionado = null;
          S.editor.dxfSel = { escopo: a.escopo || "desenho", entIdx: a.entIdx };
          S.editor.cercaSel = [a.entIdx];
          renderDetalhes();
        } else {
          S.editor.textoSelecionado = a.idx;
        }
        draw();
      }
      return;
    }
    if (S.editor.arrastandoEstrutura) {
      const a = S.editor.arrastandoEstrutura;
      S.editor.arrastandoEstrutura = null;
      cv.style.cursor = cursorFerramenta();
      if (a.moveu) {
        editor.finalizarTransacao(`Mover estrutura ${a.chave} P${a.numero}`, editorCtx);
        toast.success("Estrutura movida", `${a.chave} · P${a.numero}`);
      } else {
        editor.cancelarTransacao(editorCtx);
        draw();
      }
      return;
    }
    if (S.editor.arrastandoRemovido) {
      const a = S.editor.arrastandoRemovido;
      S.editor.arrastandoRemovido = null;
      cv.style.cursor = cursorFerramenta();
      const papel = a.papel === "instalado" ? "instalado" : "removido";
      if (a.moveu) {
        editor.finalizarTransacao(`Mover bloco ${papel} P${a.numero}`, editorCtx);
        toast.success(papel === "instalado" ? "Bloco instalado movido" : "Bloco removido movido", `P${a.numero}`);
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
    if (S.editor.arrastandoView) {
      const arrastou = S.editor.arrastandoView.moved;
      S.editor.arrastandoView = null;
      if (arrastou) { S._vistaInterageAte = Date.now() + 90; agendarDraw(); }
      else if (S._bgStale) agendarDraw(true);
    }
    if (S.editor.arrastandoVp) S.editor.arrastandoVp = null;
    if (S.editor.arrastandoMulti) {
      S.editor.arrastandoMulti = null;
      editor.cancelarTransacao(editorCtx);
    }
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
    if (S.editor.arrastandoCercaAnot) {
      S.editor.arrastandoCercaAnot = null;
      editor.cancelarTransacao(editorCtx);
    }
    if (S.editor.arrastandoEstrutura) {
      S.editor.arrastandoEstrutura = null;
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
    S.editor.pendenteViewport = null;
    S.editor.cercaMarquee = null;
    if (!S.rot.ativo) cv.style.cursor = cursorFerramenta();
    S.hover = null;
    S.baseHover = null;
    draw();
  });

  cv.addEventListener("wheel", (ev) => {
    ev.preventDefault();
    fecharMenuContexto();
    if (S.rot.ativo) {
      const passo = ev.shiftKey ? 1 : 5;
      const inc = ev.deltaY > 0 ? -passo : passo;
      if (S.rot.modo === "poste") {
        const p = acharPoste(S.rot.numero);
        if (p) definirRotacaoPoste((Number(p.rotacao) || 0) + inc);
      } else if (S.rot.modo === "dxf" || S.rot.modo === "texto" || S.rot.modo === "estrutura") {
        S.rot.ajuste = (Number(S.rot.ajuste) || 0) + inc;
        aplicarDeltaRotacao((Number(S.rot.deltaMouse) || 0) + S.rot.ajuste);
      }
      return;
    }
    const [mx, my] = posMouse(ev);
    const fator = Math.exp(-ev.deltaY * 0.0014);
    if (S.editor.viewportAtivo) {
      const info = viewportAtivoEm(mx, my);
      if (info) { zoomViewportEm(info, fator, mx, my); return; }
    }
    zoomEm(fator, mx, my, true);
  }, { passive: false });

  cv.addEventListener("dblclick", (ev) => {
    if (S.rot.ativo || !S.projeto) return;
    if (S.editor.movendoBase) { ev.preventDefault(); finalizarMoverBase(); return; }
    if (S.editor.atribuindoPoste) { ev.preventDefault(); finalizarAtribuicaoPoste(); return; }
    if (S.editor.deslocandoPoste) { ev.preventDefault(); finalizarDeslocamentoPoste(); return; }
    const [mx, my] = posMouse(ev);
    if (S.editor.cercaDesenho) { finalizarCercaDesenho(false); return; }
    if (S.editor.ferramenta === "texto") return;
    if (ehFerramentaDesenho(S.editor.ferramenta)) {
      if (S.editor.ferramenta === "polilinha" && S.editor.pendenteDesenho) finalizarPolilinhaDesenho();
      else if (S.editor.ferramenta === "linha") { S.editor.pendenteDesenho = null; draw(); }
      return;
    }
    const txtHit = pickTextoAt(mx, my);
    if (txtHit) { S.editor.textoSelecionado = txtHit.idx; draw(); abrirEditorInlineTexto({ tipo: "livre", idx: txtHit.idx }); return; }
    const item = pick(mx, my);
    if (!item) return;
    if (item.tipo === "poste") { selecionarPoste(item.numero, false); abrirDetalhesLateral("poste", item.numero); }
    else if (item.tipo === "trecho") { selecionarTrecho(item.idx, false); abrirDetalhesLateral("trecho", item.idx); }
    else if (item.tipo === "estrutura") { selecionarEstrutura(item.numero, item.chave); }
    else if (item.tipo === "dxf") {
      const ent = (listaDesenhoAtiva() || [])[item.entIdx];
      if (!ent) return;
      if (entidadeTemViewport(ent)) {
        const [mxw, myw] = s2w(mx, my);
        let vpIdx = -1;
        for (let pi = 0; pi < (ent.prims || []).length; pi++) {
          const pr = ent.prims[pi];
          if (!pr || pr.t !== "viewport") continue;
          if (Math.abs(mxw - pr.x) <= pr.w / 2 && Math.abs(myw - pr.y) <= pr.h / 2) { vpIdx = pi; break; }
        }
        if (vpIdx < 0) vpIdx = (ent.prims || []).findIndex((p) => p && p.t === "viewport");
        if (vpIdx >= 0) ativarViewport(item.entIdx, vpIdx);
        return;
      }
      const hitTxt = primTextoDeEnt(ent);
      if (!hitTxt) { toast.info("Elemento", "Este elemento não possui texto editável."); return; }
      S.editor.dxfSel = { escopo: "desenho", entIdx: item.entIdx };
      abrirEditorInlineTexto({ tipo: "dxf", escopo: "desenho", entIdx: item.entIdx, primIdx: hitTxt.primIdx });
    }
  });

  cv.addEventListener("contextmenu", (ev) => {
    if (!S.projeto || S.modal) return;
    fecharMenuContexto();
    if (S.editor.movendoBase) { ev.preventDefault(); finalizarMoverBase(); return; }
    if (S.editor.atribuindoPoste) { ev.preventDefault(); finalizarAtribuicaoPoste(); return; }
    if (S.editor.deslocandoPoste) { ev.preventDefault(); finalizarDeslocamentoPoste(); return; }
    if (S.editor.reancorarCabo) { ev.preventDefault(); cancelarReancoramento(); return; }
    const [mx, my] = posMouse(ev);
    const hit = pick(mx, my);
    const itens = [];
    let titulo = "";
    if (hit && hit.tipo === "estrutura") {
      const pE = acharPoste(hit.numero);
      const itE = pE ? blocosEstruturaPoste(pE).find((it) => it.chave === hit.chave) : null;
      if (pE && itE) {
        titulo = `${itE.codigo} · ${pE.id}`;
        const trC = transformEstruturaPoste(pE, itE);
        itens.push({
          label: "Selecionar estrutura", icone: "i-crosshair",
          acao: () => selecionarEstrutura(pE.numero, itE.chave),
        });
        itens.push({
          label: "Girar +15°", detalhe: "somente esta estrutura (soma à rotação do poste)",
          icone: "i-refresh", acao: () => girarEstruturaPasso(pE.numero, itE.chave, 15),
        });
        itens.push({
          label: "Girar −15°", detalhe: "somente esta estrutura (soma à rotação do poste)",
          icone: "i-refresh", acao: () => girarEstruturaPasso(pE.numero, itE.chave, -15),
        });
        itens.push({
          label: "Rotacionar no desenho (Ctrl+E)", detalhe: "mouse/roda giram só esta estrutura",
          icone: "i-refresh", acao: () => { selecionarEstrutura(pE.numero, itE.chave); iniciarRotacao(); },
        });
        if (trC.rot || trC.dx || trC.dy) {
          itens.push({ sep: true });
          itens.push({
            label: "Restaurar posição/rotação padrão", icone: "i-undo",
            acao: () => restaurarTransformEstrutura(pE.numero, itE.chave),
          });
        }
        itens.push({ sep: true });
        itens.push({
          label: `Selecionar poste ${pE.id} (girar tudo junto)`, icone: "i-pole",
          acao: () => selecionarPoste(pE.numero, false),
        });
      }
    }
    if (hit && (hit.tipo === "poste" || hit.tipo === "posteLivre")) {
      const p = acharPoste(hit.numero);
      if (!p) return;
      titulo = `${p.id} · ${p.operacao}`;
      if (p.operacao === "Substituir") {
        if (hit.tipo === "posteLivre") {
          const papelL = hit.papel === "instalado" ? "instalado" : "removido";
          itens.push({
            label: "Deslocar poste",
            detalhe: `bloco livre ${papelL === "instalado" ? "instalando" : "removendo"} · clique a direção no desenho`,
            icone: "i-move",
            acao: () => iniciarDeslocamentoPoste(p.numero, papelL),
          });
        }
        const coordRem = coordenadaPosteRemovida(p);
        itens.push({
          label: "Trocar poste da coordenada",
          detalhe: coordRem
            ? "o instalando volta para o ponto de coordenada e o removendo fica livre"
            : "o removendo vai para o ponto de coordenada e o instalando fica livre",
          icone: "i-refresh",
          acao: () => trocarPosteCoordenadaUI(p.numero),
        });
      }
      const ends = cabosLigadosAoPoste(p.numero);
      for (const end of ends) {
        const desc = end.t.descricao || end.t.condutor || "sem condutor";
        itens.push({
          label: `Desancorar rede · ${end.t.rede} P${end.t.origem}–P${end.t.destino}`,
          detalhe: `${end.lado === "inicio" ? "ponta P" + end.t.origem : "ponta P" + end.t.destino} · ${desc}`,
          icone: "i-plug",
          realceCabo: end.idx,
          acao: () => iniciarReancoramento(end.idx, end.lado),
        });
      }
    }
    if (hit && hit.tipo === "trecho") {
      const tCab = acharTrecho(hit.idx);
      if (tCab) {
        titulo = `${tCab.id} · ${tCab.rede} ${tCab.operacao}`;
        const desc = tCab.descricao || tCab.condutor || "sem condutor";
        const pontas = [
          { lado: "inicio", numero: tCab.origem, rotulo: "inicial" },
          { lado: "fim", numero: tCab.destino, rotulo: "final" },
        ];
        for (const ponta of pontas) {
          if (!acharPoste(ponta.numero)) continue;
          itens.push({
            label: `Desancorar rede · P${ponta.numero}`,
            detalhe: `soltar a ponta ${ponta.rotulo} de P${ponta.numero} · ${desc}`,
            icone: "i-plug",
            realceCabo: hit.idx,
            acao: () => iniciarReancoramento(hit.idx, ponta.lado),
          });
        }
      }
    }
    const baseHits = baseVisivelNoMapa() ? itensBaseNoPonto(mx, my) : [];
    if (baseHits.length) {
      if (itens.length) itens.push({ sep: true });
      const barramentosVistos = new Set();
      for (const bh of baseHits) {
        const item = bh.item || {};
        if (bh.tipo === "basePoste" && bh.origem === "capturada") {
          itens.push({
            label: "Atribuir poste da base...",
            detalhe: `Base · ${String(item.id || "poste").trim()} → clique no poste do desenho`,
            icone: "i-crosshair",
            acao: () => iniciarAtribuicaoPoste({ indice: bh.indice, sx: bh.sx, sy: bh.sy, item: bh.item }),
          });
        }
        if (bh.tipo === "baseInst") {
          if (!titulo) titulo = `Base · ${String(item.tipo || item.sigla || "Equipamento").trim()} ${String(item.id || "").trim()}`.trim();
          if (item.id) {
            itens.push({
              label: "Copiar nº do equipamento",
              detalhe: `Base · ${item.id}${(item.tipo || item.sigla) ? " · " + (item.tipo || item.sigla) : ""}`,
              icone: "i-copy",
              acao: () => copiarTextoBase(item.id, "Nº do equipamento"),
            });
          }
          if (item.placa) {
            itens.push({
              label: "Copiar placa do equipamento",
              detalhe: `Base · ${item.placa}`,
              icone: "i-copy",
              acao: () => copiarTextoBase(item.placa, "Placa do equipamento"),
            });
          }
          const bar = String(item.barramento || "").trim();
          if (bar && !barramentosVistos.has(bar)) {
            barramentosVistos.add(bar);
            itens.push({
              label: "Copiar nº do barramento",
              detalhe: `Base · ${bar}${item.posteId ? " · poste " + item.posteId : ""}`,
              icone: "i-copy",
              acao: () => copiarTextoBase(bar, "Nº do barramento"),
            });
          }
        } else if (bh.tipo === "basePoste") {
          if (!titulo) titulo = `Base · Poste ${String(item.id || "").trim()}`.trim();
          if (item.id) {
            itens.push({
              label: "Copiar nº do poste",
              detalhe: `Base · ${item.id}${item.tipo ? " · " + item.tipo : ""}`,
              icone: "i-copy",
              acao: () => copiarTextoBase(item.id, "Nº do poste"),
            });
          }
          const bar = String(item.barramento || "").trim();
          if (bar && !barramentosVistos.has(bar)) {
            barramentosVistos.add(bar);
            itens.push({
              label: "Copiar nº do barramento",
              detalhe: `Base · ${bar}`,
              icone: "i-copy",
              acao: () => copiarTextoBase(bar, "Nº do barramento"),
            });
          }
        }
      }
    }
    if (!itens.length) return;
    ev.preventDefault();
    abrirMenuContexto(ev.clientX, ev.clientY, itens, titulo);
  });
  cv.addEventListener("mouseup", (ev) => {
    if (ev.button !== 0) return;
    if (S.editor.ferramenta !== "mover" || !S.editor.moverCAD || !S.editor.moverCAD.ativo) return;
    setTimeout(() => {
      try {
        if (S.editor && S.editor.ferramenta === "mover" && S.editor.moverCAD
          && S.editor.moverCAD.ativo && !S.editor.moverCAD.definindoBase && !S.modal) cmdlineApi?.focar();
      } catch (e) { /* */ }
    }, 0);
  });
  document.addEventListener("mousedown", (ev) => {
    if (!menuContextoEl) return;
    if (menuContextoEl.contains(ev.target)) return;
    fecharMenuContexto();
  }, true);
  window.addEventListener("blur", fecharMenuContexto);
}

/* ------------------------------------------------------------ rotacao ----- */
function limparEstadoRotacao() {
  S.rot = { ativo: false, modo: null, numero: null, chave: null, original: 0, offset: null,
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
  if (S.selecionado && S.selecionado.tipo === "estrutura") {
    const p = acharPoste(S.selecionado.numero);
    const item = p ? blocosEstruturaPoste(p).find((it) => it.chave === S.selecionado.chave) : null;
    if (p && item) return { modo: "estrutura", numero: p.numero, chave: item.chave, obj: p };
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
  } else if (S.rot.modo === "estrutura") {
    const p = acharPoste(S.rot.numero);
    if (p) definirTransformEstruturaPoste(p, S.rot.chave, { rot: (Number(S.rot.original) || 0) + d });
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
    toast.warning("Girar", "Selecione um poste, uma estrutura, um elemento do desenho ou um texto e pressione Ctrl+E.");
    return;
  }
  editor.iniciarTransacao();
  if (alvo.modo === "poste") {
    S.rot = { ativo: true, modo: "poste", numero: alvo.numero, chave: null, original: Number(alvo.obj.rotacao) || 0, offset: null,
      delta: 0, deltaMouse: 0, ajuste: 0, ang0: null, pivot: null, origem: null, escopo: null, entIdx: null, idx: null };
  } else if (alvo.modo === "estrutura") {
    const tr = transformEstruturaPoste(alvo.obj, alvo.chave);
    S.rot = { ativo: true, modo: "estrutura", numero: alvo.numero, chave: alvo.chave, original: tr.rot, offset: null,
      pivot: [Number(alvo.obj.x) || 0, Number(alvo.obj.y) || 0], delta: 0, deltaMouse: 0, ajuste: 0, ang0: null,
      origem: null, escopo: null, entIdx: null, idx: null };
  } else if (alvo.modo === "dxf") {
    S.rot = { ativo: true, modo: "dxf", escopo: alvo.escopo, entIdx: alvo.entIdx, origem: clonarEntidade(alvo.obj),
      pivot: pontoPivoEntidade(alvo.obj), delta: 0, deltaMouse: 0, ajuste: 0, ang0: null, numero: null, chave: null, idx: null };
  } else {
    S.rot = { ativo: true, modo: "texto", idx: alvo.idx, original: Number(alvo.obj.rot) || 0,
      pivot: [Number(alvo.obj.x) || 0, Number(alvo.obj.y) || 0], delta: 0, deltaMouse: 0, ajuste: 0, ang0: null, numero: null, chave: null, escopo: null, entIdx: null, origem: null };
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
  } else if (S.rot.modo === "estrutura") {
    const p = acharPoste(S.rot.numero);
    const tr = p ? transformEstruturaPoste(p, S.rot.chave) : { rot: 0 };
    nome = S.rot.chave + (p ? " · " + p.id : "");
    ang = ((Number(p && p.rotacao) || 0) + (Number(tr.rot) || 0));
    ang = ((ang % 360) + 360) % 360;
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
  } else if (S.rot.modo === "estrutura") {
    const p = acharPoste(S.rot.numero);
    if (p) definirTransformEstruturaPoste(p, S.rot.chave, { rot: S.rot.original });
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
  } else if (info.modo === "estrutura") {
    if (Math.abs(Number(info.delta) || 0) < 0.001) { editor.cancelarTransacao(editorCtx); return; }
    const p = acharPoste(info.numero);
    const tr = p ? transformEstruturaPoste(p, info.chave) : { rot: 0 };
    const total = ((Number(p && p.rotacao) || 0) + (Number(tr.rot) || 0)) % 360;
    editor.finalizarTransacao(`Girar estrutura ${info.chave} P${info.numero}`, editorCtx);
    toast.success("Estrutura girada", `${info.chave} · P${info.numero} — ${Math.round((total < 0 ? total + 360 : total) * 10) / 10}°`);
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

/* --------------------------------------------- menu de contexto / poste --- */
function girarEstruturaPasso(numero, chave, delta) {
  const p = acharPoste(numero);
  if (!p) return;
  const k = chaveEstrutura(chave);
  const jaSel = S.selecionado && S.selecionado.tipo === "estrutura"
    && S.selecionado.numero === numero && S.selecionado.chave === k;
  if (!jaSel) selecionarEstrutura(numero, k);
  editor.executar(`Girar estrutura ${k} P${numero}`, () => {
    const tr = transformEstruturaPoste(p, k);
    definirTransformEstruturaPoste(p, k, { rot: tr.rot + delta });
  }, editorCtx);
  if (S.tab === "detalhes") renderDetalhes();
  toast.success("Estrutura girada", `${k} · P${numero} (${delta > 0 ? "+" : ""}${delta}°)`);
}
function restaurarTransformEstrutura(numero, chave) {
  const p = acharPoste(numero);
  if (!p) return;
  const k = chaveEstrutura(chave);
  const jaSel = S.selecionado && S.selecionado.tipo === "estrutura"
    && S.selecionado.numero === numero && S.selecionado.chave === k;
  if (!jaSel) selecionarEstrutura(numero, k);
  editor.executar(`Restaurar estrutura ${k} P${numero}`, () => {
    definirTransformEstruturaPoste(p, k, { rot: 0, dx: 0, dy: 0 });
  }, editorCtx);
  if (S.tab === "detalhes") renderDetalhes();
  toast.info("Estrutura restaurada", `${k} · P${numero}`);
}
let menuContextoEl = null;
let menuContextoHoverAnterior = null;
function fecharMenuContexto() {
  const tinhaMenu = !!menuContextoEl;
  if (menuContextoEl && menuContextoEl.parentNode) menuContextoEl.parentNode.removeChild(menuContextoEl);
  menuContextoEl = null;
  if (tinhaMenu) {
    S.hover = menuContextoHoverAnterior || null;
    menuContextoHoverAnterior = null;
    try { draw(); } catch (e) { /* */ }
  }
}
function abrirMenuContexto(clientX, clientY, itens, titulo) {
  fecharMenuContexto();
  if (!itens || !itens.length) return;
  menuContextoHoverAnterior = S.hover || null;
  S.hover = null;
  try { draw(); } catch (e) { /* */ }
  const menu = document.createElement("div");
  menu.className = "ep-ctx-menu";
  menu.setAttribute("role", "menu");
  if (titulo) {
    const head = document.createElement("div");
    head.className = "ep-ctx-title";
    head.textContent = titulo;
    menu.appendChild(head);
  }
  for (const it of itens) {
    if (!it || it.sep) {
      const sep = document.createElement("div");
      sep.className = "ep-ctx-sep";
      menu.appendChild(sep);
      continue;
    }
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ep-ctx-item" + (it.danger ? " danger" : "");
    btn.setAttribute("role", "menuitem");
    btn.innerHTML = `${it.icone ? `<svg class="icon"><use href="#${escapeHtml(it.icone)}"/></svg>` : ""}<span class="ep-ctx-txt"><span>${escapeHtml(it.label)}</span>${it.detalhe ? `<small>${escapeHtml(it.detalhe)}</small>` : ""}</span>`;
    btn.addEventListener("click", (ev) => {
      ev.preventDefault(); ev.stopPropagation();
      fecharMenuContexto();
      if (typeof it.acao === "function") it.acao();
    });
    if (it.realceCabo != null) {
      const idxCabo = Number(it.realceCabo);
      const realcar = () => {
        if (!menuContextoEl) return;
        S.hover = { tipo: "trecho", idx: idxCabo };
        draw();
      };
      const sairRealce = () => {
        if (!menuContextoEl) return;
        S.hover = null;
        draw();
      };
      btn.addEventListener("mouseenter", realcar);
      btn.addEventListener("mouseleave", sairRealce);
      btn.addEventListener("focus", realcar);
      btn.addEventListener("blur", sairRealce);
    }
    menu.appendChild(btn);
  }
  document.body.appendChild(menu);
  const rect = menu.getBoundingClientRect();
  const x = Math.max(6, Math.min(clientX, window.innerWidth - rect.width - 6));
  const y = Math.max(6, Math.min(clientY, window.innerHeight - rect.height - 6));
  menu.style.left = x + "px";
  menu.style.top = y + "px";
  menuContextoEl = menu;
}
function cabosLigadosAoPoste(numero) {
  const out = [];
  for (let idx = 0; idx < ((S.projeto && S.projeto.trechos) || []).length; idx++) {
    const t = S.projeto.trechos[idx];
    if (!t) continue;
    if (t.origem === numero) out.push({ idx, lado: "inicio", t, outro: t.destino });
    if (t.destino === numero) out.push({ idx, lado: "fim", t, outro: t.origem });
  }
  return out;
}
function trocarPosteCoordenadaUI(numero) {
  const p = acharPoste(numero);
  if (!p || p.operacao !== "Substituir") return;
  const ok = editor.trocarPosteCoordenada(p.numero, editorCtx);
  if (!ok) return;
  const p2 = acharPoste(numero);
  const coordRem = coordenadaPosteRemovida(p2);
  toast.success(
    "Poste da coordenada trocado",
    coordRem
      ? `${p.id}: o bloco removendo está no ponto de coordenada; o instalando ficou livre`
      : `${p.id}: o poste instalando está no ponto de coordenada; o removendo ficou livre`,
  );
  renderSelectionBar();
  draw();
}
function cancelarReancoramento() {
  if (!S.editor.reancorarCabo) return;
  S.editor.reancorarCabo = null;
  S.hover = null;
  const cv = $("#epCanvas");
  if (cv) cv.style.cursor = cursorFerramenta();
  renderSelectionBar();
  draw();
}
function iniciarReancoramento(idx, lado) {
  const t = acharTrecho(idx);
  if (!t) return;
  if (layoutAtivo()) { toast.info("Layout", "Selecione a aba Modelo para reancorar cabos."); return; }
  if (S.editor.ferramenta !== "select") mudarFerramenta("select");
  const ladoNorm = lado === "fim" ? "fim" : "inicio";
  S.editor.reancorarCabo = { idx, lado: ladoNorm };
  S.editor.pendenteCabo = null;
  const key = editor.chaveTrecho(idx);
  S.editor.selecionados = new Set([key]);
  S.editor.dxfSel = null; S.editor.textoSelecionado = null; S.editor.cercaSel = [];
  S.selecionado = { tipo: "trecho", idx };
  selecionarAbaSidebar("detalhes");
  atualizarSelecaoListas(); renderSelectionBar(); renderDetalhes(); atualizarToolbarEditor();
  const cv = $("#epCanvas"); if (cv) cv.style.cursor = "crosshair";
  const ponta = ladoNorm === "inicio" ? t.origem : t.destino;
  const alvo = t.rede === "BT" ? "outro poste (o cabo ancora no ponto do meio)" : "outro poste";
  toast.info(`Desancorar rede · ${t.id}`, `Clique em ${alvo} para reancorar a ponta P${ponta} · Esc cancela`);
  draw();
}
function acharAlvoReancoramento(mx, my, rede) {
  if (rede === "BT") {
    const alvoBT = acharPosteAncoraBT(mx, my, 14);
    if (alvoBT) return { numero: alvoBT.numero, ponto: alvoBT.ancora.slice() };
  }
  const hit = pick(mx, my);
  if (hit && hit.tipo === "poste") {
    const p = acharPoste(hit.numero);
    if (p) return { numero: p.numero, ponto: [p.x, p.y] };
  }
  let melhor = null, melhorD = rede === "BT" ? 18 : 20;
  for (const p of S.projeto.postes) {
    const [sx, sy] = w2s(p.x, p.y);
    const d = Math.hypot(sx - mx, sy - my);
    if (d < melhorD) { melhorD = d; melhor = p; }
  }
  if (!melhor) return null;
  if (rede === "BT") {
    const anc = ancoraMaisProxima(ancorasMundoPoste(melhor, blocoEfetivoPoste(melhor, S.projeto)), s2w(mx, my));
    if (anc) return { numero: melhor.numero, ponto: anc.slice() };
  }
  return { numero: melhor.numero, ponto: [melhor.x, melhor.y] };
}
function concluirReancoramento(mx, my) {
  const rc = S.editor.reancorarCabo;
  if (!rc) return;
  const t = acharTrecho(rc.idx);
  if (!t) { cancelarReancoramento(); return; }
  const alvo = acharAlvoReancoramento(mx, my, t.rede);
  if (!alvo) {
    toast.info("Reancorar cabo", t.rede === "BT"
      ? "Clique em um poste para ancorar a ponta no ponto do meio."
      : "Clique em um poste para ancorar a ponta.");
    return;
  }
  const outroNum = rc.lado === "inicio" ? t.destino : t.origem;
  const atualNum = rc.lado === "inicio" ? t.origem : t.destino;
  if (alvo.numero === outroNum) {
    toast.warning("Reancorar cabo", `Escolha um poste diferente de P${outroNum}.`);
    return;
  }
  if (t.rede !== "BT" && alvo.numero === atualNum) {
    toast.info("Reancorar cabo", `O cabo MT já está no centro de P${atualNum}. Clique em outro poste.`);
    return;
  }
  S.editor.reancorarCabo = null;
  S.hover = null;
  editor.executar(`Reancorar cabo ${t.id}`, () => {
    editor.reancorarCaboEditor(rc.idx, rc.lado, alvo.numero, alvo.ponto);
  }, editorCtx);
  const cv = $("#epCanvas"); if (cv) cv.style.cursor = cursorFerramenta();
  S.editor.selecionados = new Set([editor.chaveTrecho(rc.idx)]);
  S.selecionado = { tipo: "trecho", idx: rc.idx };
  selecionarAbaSidebar("detalhes");
  atualizarSelecaoListas(); renderSelectionBar(); renderDetalhes(); atualizarToolbarEditor();
  draw();
  toast.success("Cabo reancorado", `${t.rede} P${t.origem}–P${t.destino} · ${t.descricao || t.condutor || "cabo"}`);
}

/* ------------------------------------------------------------- editor ---- */
function configCaboRede(rede) {
  const r = String(rede || "").toUpperCase() === "BT" ? "BT" : "MT";
  const atual = S.editor && S.editor.caboConfig;
  if (atual && atual.rede === r) return atual;
  const prefs = S.editor && S.editor.cabosCfg ? S.editor.cabosCfg[r] : null;
  return prefs || editor.configCaboPadrao(r);
}
function resumoCaboConfig(rede) {
  const cfg = configCaboRede(rede);
  const op = CABO_OPS.includes(cfg.operacao) ? cfg.operacao : "Instalando";
  const ds = Array.isArray(cfg.descricoes) ? cfg.descricoes : [];
  if (!ds.length) return op;
  if (ds.length === 1) return `${op} · ${ds[0]}`;
  return `${op} · ${ds.length} cabos (${ds.slice(0, 2).join(", ")}${ds.length > 2 ? "…" : ""})`;
}
function abrirEscolhaCabo(rede) {
  const r = String(rede || "").toUpperCase() === "BT" ? "BT" : "MT";
  if (layoutAtivo()) { toast.info("Layout", "Selecione a aba Modelo para usar ferramentas de desenho/rede."); return; }
  if (!S.projeto) { toast.warning("Criar cabo", "Abra ou crie um projeto antes."); return; }
  if (modaisApi && typeof modaisApi.abrirModalNovoCabo === "function") modaisApi.abrirModalNovoCabo(r);
}
function iniciarCaboComConfig(rede, config) {
  const r = String(rede || "").toUpperCase() === "BT" ? "BT" : "MT";
  if (layoutAtivo()) { toast.info("Layout", "Selecione a aba Modelo para usar ferramentas de desenho/rede."); return; }
  if (!S.projeto) { toast.warning("Criar cabo", "Abra ou crie um projeto antes."); return; }
  const cfg = editor.normalizarConfigCabo(r, config || {});
  if (!cfg.descricoes.length) { toast.warning("Criar cabo", "Selecione pelo menos um cabo antes de desenhar."); return; }
  S.editor.cabosCfg = S.editor.cabosCfg || { MT: null, BT: null };
  S.editor.cabosCfg[r] = Object.assign({}, cfg, { descricoes: cfg.descricoes.slice() });
  mudarFerramenta(r === "MT" ? "cabo-mt" : "cabo-bt");
  S.editor.caboConfig = Object.assign({}, cfg, { descricoes: cfg.descricoes.slice() });
  renderSelectionBar();
  draw();
  const rem = cfg.descricaoRemover ? ` (retirar ${cfg.descricaoRemover})` : "";
  const qtd = cfg.descricoes.length;
  const desc = qtd === 1 ? cfg.descricoes[0] : `${qtd} cabos`;
  toast.info(`Cabo${qtd > 1 ? "s" : ""} ${r}`, `${cfg.operacao} · ${desc}${rem} — clique no poste de origem e depois no destino.`);
}
function mudarFerramenta(f) {
  const ed = S.editor;
  if (ed && ed.deslocandoPoste) finalizarDeslocamentoPoste();
  if (ed && ed.movendoBase) finalizarMoverBase(true);
  if (ed && ed.atribuindoPoste) finalizarAtribuicaoPoste();
  if (S.baseHover) S.baseHover = null;
  if (S.calculo && S.calculo.porPoste) cancelarCalculoPorPoste();
  if (layoutAtivo() && f !== "select" && f !== "mover" && f !== "viewport") {
    toast.info("Layout", "Selecione a aba Modelo para usar ferramentas de desenho/rede.");
    f = "select";
  }
  if (f === "viewport" && !layoutAtivo()) {
    toast.info("Viewport", "Viewport só existe em layout. Use Projeto > Layout para abrir um layout e depois crie a janela do Model.");
    return;
  }
  const ehFerramentaCercaConv = f === "cerca-converter" || f === "cerca-converter-padrao";
  const ehFerramentaCerca = f === "cerca" || f === "cerca-padrao" || ehFerramentaCercaConv;
  const abaFerramenta = { select: "desenho", mover: "desenho", poste: "desenho", "cabo-mt": "desenho", "cabo-bt": "desenho", linha: "desenho", polilinha: "desenho", retangulo: "desenho", circulo: "desenho", arco: "desenho", texto: "desenho", dividir: "editar", aparar: "editar", estender: "editar", trim: "editar", dan: "visualizar", viewport: "visualizar", cerca: "cerca", "cerca-padrao": "cerca", "cerca-converter": "cerca", "cerca-converter-padrao": "cerca" };
  if (abaFerramenta[f]) selecionarAbaRibbon(abaFerramenta[f]);
  if (ed.arrastando) { ed.arrastando = null; editor.cancelarTransacao(editorCtx); }
  ed.ferramenta = f;
  if (f !== "select" && f !== "mover") { ed.viewportAtivo = null; ed.arrastandoVp = null; }
  ed.pendenteCabo = null;
  ed.reancorarCabo = null;
  ed.caboConfig = null;
  ed.pendenteDesenho = null;
  ed.pendenteViewport = null;
  ed.blocoInserir = null;
  ed.marquee = null;
  ed.cercaDesenho = null;
  ed.cercaMarquee = null;
  if (!ehFerramentaCercaConv && f !== "trim") ed.cercaSel = [];
  if (f !== "dan") ed.danPick = [];
  if (ehFerramentaDesenho(f) || f === "texto" || ehFerramentaCerca) { ed.dxfSel = null; ed.textoSelecionado = null; }
  S.hover = null;
  if (f === "mover") iniciarMoverCAD();
  else finalizarMoverCAD();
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
  const qtd = ed.selecionados.size + (ed.cercaSel || []).length;
  if (qtd === 0) {
    toast.info("Excluir", "Selecione postes/cabos/elementos no desenho ou nas listas.");
    return;
  }
  const entIdxs = Array.from(new Set(ed.cercaSel || []))
    .filter((i) => Number.isInteger(i) && i >= 0).sort((a, b) => a - b);
  S.modal && modaisApi?.fecharModal();
  editor.executar("Excluir seleção", () => {
    if (ed.selecionados.size) editor.removerSelecionados();
    if (entIdxs.length) {
      const arr = listaDesenhoAtiva() || [];
      for (let k = entIdxs.length - 1; k >= 0; k--) {
        if (entIdxs[k] < arr.length) arr.splice(entIdxs[k], 1);
      }
      S.projeto._desenhoRev = (S.projeto._desenhoRev || 0) + 1;
    }
    ed.cercaSel = []; ed.dxfSel = null;
  }, editorCtx);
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
function layoutsPapel(lista) {
  const out = [];
  for (const l of lista || []) {
    if (!l || !Array.isArray(l.desenho)) continue;
    const nome = String(l.nome || "").trim();
    const bloco = String(l.bloco || "").trim();
    if (bloco === "*Model_Space" || /^(model|modelo)$/i.test(nome)) continue;
    out.push(l);
  }
  return out;
}
async function escolherLayoutExterno() {
  if (!S.projeto) { toast.warning("Layout", "Abra ou crie um projeto antes de inserir um layout."); return; }
  try {
    mostrarLoading("Abrindo DWG/DXF externo…");
    const res = await lerDesenhoExterno();
    if (!res || res.canceled) return;
    const parsed = await lerDxfAsync(res.texto, { toleranciaPoste: S.opcoes.toleranciaPoste });
    const layouts = layoutsPapel(parsed.layouts);
    if (!layouts.length) {
      toast.info("Layout", "Nenhum layout (espaço de papel) encontrado nesse arquivo. Para importar a geometria do Model, use o comando FUNDO.");
      return;
    }
    ocultarLoading();
    modaisApi?.abrirModalLayouts(layouts, res.nome, (layout) => inserirLayoutNoProjeto(layout, res.nome));
  } catch (e) {
    toast.error("Inserir layout", e.message || String(e));
  } finally {
    ocultarLoading();
  }
}
async function inserirLayoutExterno(forcarExterno) {
  if (!S.projeto) { toast.warning("Layout", "Abra ou crie um projeto antes de inserir um layout."); return; }
  if (forcarExterno) { await escolherLayoutExterno(); return; }
  const jaAbertos = (S.projeto.layouts || []).slice();
  const nomesProjeto = new Set(jaAbertos.map((l) => String(l.nome || "").trim().toLowerCase()));
  const doDxf = layoutsPapel(S.dxfRes && S.dxfRes.layouts)
    .filter((l) => !nomesProjeto.has(String(l.nome || "").trim().toLowerCase()));
  if (jaAbertos.length || doDxf.length) {
    const itens = [];
    for (const l of doDxf) itens.push({ nome: l.nome, desenho: l.desenho, bloco: l.bloco, origem: "arquivo", ref: l });
    for (const l of jaAbertos) itens.push({ nome: l.nome, desenho: l.desenho || [], bloco: l.bloco, origem: "aba", id: l.id });
    const arquivo = (S.dxf && (S.dxf.name || S.dxf.path)) || S.projeto.origemDxf || "projeto";
    modaisApi?.abrirModalLayouts(itens, arquivo, (layout) => {
      if (!layout) return;
      if (layout.origem === "aba" && layout.id) { trocarEspacoLayout(layout.id); return; }
      inserirLayoutNoProjeto(layout.ref || layout, layout.origem === "arquivo" ? arquivo : "");
    }, () => { escolherLayoutExterno(); });
    return;
  }
  await escolherLayoutExterno();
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
    if (entidadeTemViewport(S.editor.clipboardDesenho)) {
      toast.info("Colar", "Viewport pertence ao layout e não pode ser colado no Model.");
      return;
    }
    const c = S.canvas;
    let mundo = S.editor.mouseMundo || (c.w ? s2w(c.w / 2, c.h / 2) : [0, 0]);
    const sp = editor.snapMundo(mundo);
    const novo = clonarEntidade(S.editor.clipboardDesenho);
    novo.uid = "U" + Date.now().toString(36) + "-" + Math.floor(Math.random() * 10000);
    if (!novo.usuario || novo.layoutRef) {
      novo.usuario = true;
      novo.origemUsuario = "copia";
      novo.camada = "DESENHO";
      delete novo.papel;
      delete novo.elemento;
      delete novo.guid;
      delete novo.idXdata;
    }
    // O destino e sempre o Model: remove marcas do espaco de papel e vinculos
    // antigos para a entidade ser desenhada/selecionada como desenho livre.
    delete novo.layoutRef;
    delete novo.espacoLayout;
    delete novo.vinculoProjeto;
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
  const arr = listaDesenhoAtiva() || [];
  const entIdxs = [];
  for (let i = 0; i < arr.length; i++) {
    const e = arr[i];
    if (e && !e.vinculoProjeto && editor.entidadeVisivel(e)) entIdxs.push(i);
  }
  S.editor.cercaSel = entIdxs;
  definirSelecao(itens, null);
}
async function executarComando(res, api) {
  const log = api.log;
  const args = res.args || [];
  const numPoste = (tok) => { const n = Number(String(tok || "").replace(/^P/i, "")); return Number.isInteger(n) && n > 0 ? n : 0; };
  const agirCabo = (rede, nums) => {
    if (!S.projeto) { log("Analise o projeto antes.", "err"); return; }
    if (nums.length < 2) {
      abrirEscolhaCabo(rede);
      log(`Criar cabo ${rede}: escolha o cabo antes de desenhar.`, "info");
      return;
    }
    const a = numPoste(nums[0]), b = numPoste(nums[1]);
    if (!a || !b) { log("Informe numeros de poste validos (ex.: CABOMT 1 2 ou CABOMT P1 P2).", "err"); return; }
    const cfg = (S.editor.cabosCfg && S.editor.cabosCfg[rede]) || {};
    const criados = editor.executar(`Criar cabo ${rede} P${a}-P${b}`, () => editor.criarCabosEditor(rede, a, b, {}, cfg), editorCtx);
    if (criados && criados.length) {
      const t = criados[criados.length - 1];
      log(`${criados.length > 1 ? criados.length + " cabos" : "Cabo"} ${rede} P${a}-P${b} criado(s) (${t.metragem} m).`, "ok");
    } else log("Nao foi possivel criar o cabo (postes invalidos ou iguais).", "err");
  };
  const toggle = (key, nome) => {
    S.editor[key] = !S.editor[key];
    atualizarToolbarEditor();
    log(`${nome}: ${S.editor[key] ? "ligado" : "desligado"}`, "ok");
  };
  switch (res.acao) {
    case "poste": {
      if (!args.length) {
        mudarFerramenta("poste");
        log("Criar poste: clique no desenho.", "info");
        return;
      }
      if (!S.projeto) { log("Analise o projeto antes.", "err"); return; }
      let qtdNovos = 1;
      let argsCoord = args;
      if (args.length >= 2 && /^\d{1,2}$/.test(String(args[args.length - 1]))) {
        const tentativa = cmdlineApi.parseCoordenada(args.slice(0, -1).join(" "));
        if (tentativa) {
          qtdNovos = normalizarQuantidadePostes(args[args.length - 1]);
          argsCoord = args.slice(0, -1);
        }
      }
      const c = cmdlineApi.parseCoordenada(argsCoord.join(" "));
      if (!c) { log("Coordenada invalida. Use POSTE x,y [qtd] (ex.: POSTE 770123.4,9005678.9 2).", "err"); return; }
      editor.executar("Criar poste", () => {
        const p = editor.criarPosteEditor(c[0], c[1], { quantidadePostes: qtdNovos });
        if (p) { S.editor.selecionados = new Set([editor.chavePoste(p.numero)]); S.selecionado = { tipo: "poste", numero: p.numero }; }
      }, editorCtx);
      log(`Poste P${S.selecionado ? S.selecionado.numero : "?"} criado em ${c[0].toFixed(2)}, ${c[1].toFixed(2)}${qtdNovos > 1 ? ` (${qtdNovos} postes, mesma anotação)` : ""}.`, "ok");
      return;
    }
    case "cabo-mt": agirCabo("MT", args); return;
    case "cabo-bt": agirCabo("BT", args); return;
    case "cabo": {
      if (!args.length) { abrirEscolhaCabo("MT"); log("CABO: escolha o cabo MT ou use CABO MT P1 P2 / CABO BT P1 P2.", "info"); return; }
      const rede = String(args[0]).toUpperCase().includes("BT") ? "BT" : "MT";
      agirCabo(rede, args.slice(1)); return;
    }
    case "selecionar": {
      const sub = String(args[0] || "").toUpperCase();
      if (sub === "TUDO" || sub === "ALL") { selecionarTudo(); log(`${S.editor.selecionados.size} item(ns) selecionado(s).`, "ok"); return; }
      if (sub === "NENHUM" || sub === "NONE") { definirSelecao([], null); log("Selecao limpa.", "ok"); return; }
      mudarFerramenta("select"); log("Selecionar: clique ou arraste uma caixa.", "info"); return;
    }
    case "mover": {
      mudarFerramenta("mover");
      log("Mover (CAD): digite a distância em metros na direção do mouse ou x,y (UTM) para posicionar; BASE define o ponto base; Esc sai.", "info");
      if (res.resto) executarEntradaMoverCAD(res.resto, { log });
      return;
    }
    case "dividir": mudarFerramenta("dividir"); log("Dividir: clique no cabo.", "info"); return;
    case "aparar": mudarFerramenta("aparar"); log("Aparar: clique perto da ponta do cabo.", "info"); return;
    case "estender": mudarFerramenta("estender"); log("Estender: clique perto da ponta do cabo.", "info"); return;
    case "trim": mudarFerramenta("trim"); log("TRIM: clique no contorno fechado e depois nas linhas a cortar (Esc termina).", "info"); return;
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
    case "explodir": {
      const n = explodirSelecaoAtual();
      log(n ? `${n} elemento(s) gerado(s) ao explodir.` : "Selecione um bloco, polilinha ou hachura para explodir.", n ? "ok" : "err");
      return;
    }
    case "padronizar": {
      modaisApi?.abrirModalPadronizar();
      log("Padronizacao do projeto aberta.", "info");
      return;
    }
    case "anotMais": { const n = ajustarEscalaAnotacao(0.1); log(n ? "Escala da anotacao aumentada." : "Nenhuma anotacao ajustada.", n ? "ok" : "info"); return; }
    case "anotMenos": { const n = ajustarEscalaAnotacao(-0.1); log(n ? "Escala da anotacao diminuida." : "Nenhuma anotacao ajustada.", n ? "ok" : "info"); return; }
    case "calcular": await rodarCalculo(); log("Calculo de esforco executado.", "ok"); return;
    case "calculoPoste": {
      if (!S.projeto) { log("Analise o projeto antes.", "err"); return; }
      alternarCalculoPorPoste();
      log(S.calculo.porPoste
        ? "Calculo por poste: clique no poste alvo e nas amarracoes (fim do vao regulador) de MT/BT (Enter calcula, Esc cancela)."
        : "Calculo por poste cancelado.", "info");
      return;
    }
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
      if (S.editor.mostrarAngulacao || S.editor.ferramenta === "dan") {
        S.editor.mostrarAngulacao = false;
        S.editor.danPick = []; S.editor.danMedidas = [];
        mudarFerramenta("select");
        atualizarToolbarEditor(); draw();
        log("DAN desligado.", "ok");
        return;
      }
      S.editor.mostrarAngulacao = true;
      mudarFerramenta("dan");
      atualizarToolbarEditor(); draw();
      log("DAN: clique em duas linhas ou cabos para ver o arco com o ângulo (Esc sai).", "info");
      return;
    }
    case "geo": modaisApi?.abrirModalGeo(); log("Georreferenciamento aberto.", "info"); return;
    case "moverBase": iniciarMoverBase(); log("Mover base: arraste no desenho (Enter/Esc encerra).", "info"); return;
    case "atribuirPoste": iniciarAtribuicaoPoste(); log("Atribuir poste: clique no poste da base e depois no poste do desenho (Enter/botao direito conclui, Esc sai).", "info"); return;
    case "removerBase": removerBaseCapturada(); log("Remover base capturada.", "info"); return;
    case "layout": {
      const arg = args.join(" ").trim();
      if (arg) {
        const norm = (s) => String(s || "").toUpperCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
        const up = norm(arg);
        if (up === "MODEL" || up === "MODELO") { trocarEspacoLayout("modelo"); log("Modelo aberto.", "ok"); return; }
        if (up === "ABRIR" || up === "EXTERNO" || up === "IMPORTAR" || up === "ARQUIVO") {
          await escolherLayoutExterno();
          return;
        }
        const lay = (S.projeto && S.projeto.layouts || []).find((l) => norm(l.nome).startsWith(up) || norm(l.nome).includes(up));
        if (lay) { trocarEspacoLayout(lay.id); log(`Layout ${lay.nome} aberto.`, "ok"); return; }
        log(`Layout "${arg}" nao encontrado. Use LAYOUT sem nome para listar/abrir ou LAYOUT ABRIR para escolher um DXF/DWG.`, "err");
        return;
      }
      await inserirLayoutExterno(); return;
    }
    case "viewport": {
      if (!layoutAtivo()) {
        log("Viewport so existe em layout: abra/insira um layout (comando LAYOUT) primeiro.", "err");
        return;
      }
      mudarFerramenta("viewport");
      log("Criar viewport: clique no primeiro canto e depois no canto oposto no layout (Esc cancela).", "info");
      return;
    }
    case "cerca": {
      if (layoutAtivo()) { log("Cerca: use a aba Modelo para desenhar/converter cercas.", "err"); return; }
      const sub = String(args[0] || "").trim().toUpperCase();
      if (sub === "C" || sub.startsWith("CONV")) {
        mudarFerramenta("cerca-converter");
        log("Converter cerca: clique nas linhas/polilinhas/arcos e pressione Enter (Esc cancela).", "info");
        return;
      }
      if (sub === "P" || sub.startsWith("PADRAO") || sub === "PADRÃO") {
        modaisApi?.abrirModalCerca("padrao");
        log("Cerca padrao: escolha o tipo e as opcoes no modal.", "info");
        return;
      }
      mudarFerramenta("cerca");
      log("Desenhar cerca: clique os pontos; Enter finaliza, F fecha, U desfaz, Esc cancela.", "info");
      return;
    }
    case "cercaPadrao": {
      modaisApi?.abrirModalCerca("padrao");
      log("Cerca padrao aberto.", "info");
      return;
    }
    case "cercaSelecao": {
      modaisApi?.abrirModalCerca("converter");
      log("Cerca pela selecao: escolha o padrao e converta as linhas selecionadas.", "info");
      return;
    }
    case "analisar": await analisarProjeto(); return;
    case "salvar": {
      const r = await salvarAutosaveAgora({ manual: true });
      if (r && r.ok) log("Projeto salvo (autosave atualizado).", "ok");
      else log("Nao foi possivel salvar agora.", "err");
      return;
    }
    case "insert": {
      const ok = abrirPainelInserirBlocos(res.resto || "");
      log(ok ? "Painel Inserir bloco aberto (busque pelo nome e clique em Inserir)." : "Abra um projeto antes de inserir blocos.", ok ? "ok" : "err");
      return;
    }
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
    const anteriorArru = S.projeto.arruamento || null;
    const r = await extrairArruamento(opcoes || {});
    if (S.projeto) S.projeto.arruamento = anteriorArru;
    editor.executar("Gerar arruamento", () => {
      if (!S.projeto) return;
      S.projeto.arruamento = r;
      editor.substituirEntidadesArruamento(r);
    }, editorCtx);
    toast.success("Arruamento gerado", `${r.vias} via(s) · ${r.extensaoKm} km · ${r.nomesCount} nome(s) — editável na camada ARRUAMENTO`);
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
function temSelecaoParaCard() {
  if (!S.projeto) return false;
  const ed = S.editor || {};
  if (S.selecionado) return true;
  if (ed.dxfSel) return true;
  if (ed.textoSelecionado != null) return true;
  if (ed.selecionados && ed.selecionados.size) return true;
  return false;
}
function sidebarDeveMostrar() {
  if (S.sidebarOculta) return false;
  return S.tab === "inserir" || temSelecaoParaCard() || !!S.sidebarManual;
}
function aplicarSidebarUI() {
  const main = $(".ep-main");
  const mostrar = sidebarDeveMostrar();
  if (main) main.classList.toggle("side-oculta", !mostrar);
  const abrir = $("#epBtnSideAbrir");
  if (abrir) {
    abrir.classList.toggle("hidden", mostrar);
    abrir.title = "Abrir painel lateral (pendências, postes, cabos, IA)";
  }
  aplicarSidebarLargura();
  const mudou = S._sideMostrando !== mostrar;
  S._sideMostrando = mostrar;
  if (mudou) {
    requestAnimationFrame(() => { try { resizeCanvas(); draw(); } catch (e) { /* */ } });
  }
}
function alternarSidebar() {
  if (sidebarDeveMostrar()) {
    S.sidebarOculta = true;
    S.sidebarManual = false;
  } else {
    S.sidebarOculta = false;
    S.sidebarManual = true;
    if (!temSelecaoParaCard() && S.tab === "detalhes") selecionarAbaSidebar("detalhes");
  }
  aplicarSidebarUI();
  requestAnimationFrame(() => { try { resizeCanvas(); draw(); } catch (e) { /* */ } });
  toast.info("Painel lateral", sidebarDeveMostrar() ? "Mostrado" : "Recolhido");
}

/* --------------------------------------------------------------- eventos -- */
const ABAS_RIBBON = ["projeto", "desenho", "cerca", "editar", "visualizar", "ferramentas"];
function selecionarAbaRibbon(nome) {
  if (nome === "perfil") nome = "projeto";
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
  const cv = $("#epCanvas");
  const abrirModalNovo = () => {
    S.importPendente = { dxf: null, xlsx: null, json: null };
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
  const buscaInp = $("#epBuscaGlobal");
  buscaInp?.addEventListener("input", renderBuscaProjeto);
  buscaInp?.addEventListener("focus", renderBuscaProjeto);
  buscaInp?.addEventListener("blur", () => setTimeout(() => {
    if (document.activeElement && document.activeElement.id === "epBuscaGlobal") return;
    fecharBuscaProjeto();
  }, 140));
  buscaInp?.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") { ev.preventDefault(); fecharBuscaProjeto(); buscaInp.blur(); return; }
    if (ev.key === "ArrowDown") {
      ev.preventDefault();
      if (!buscaProjItens.length) return;
      buscaProjAtivo = Math.min(buscaProjItens.length - 1, buscaProjAtivo + 1);
      marcarBuscaProjeto();
      return;
    }
    if (ev.key === "ArrowUp") {
      ev.preventDefault();
      if (!buscaProjItens.length) return;
      buscaProjAtivo = Math.max(0, buscaProjAtivo - 1);
      marcarBuscaProjeto();
      return;
    }
    if (ev.key === "Enter") {
      ev.preventDefault();
      if (buscaProjAtivo >= 0 && buscaProjItens[buscaProjAtivo]) escolherBuscaProjeto(buscaProjAtivo);
      return;
    }
  });
  document.addEventListener("mousedown", (ev) => {
    if (!ev.target || !ev.target.closest || !ev.target.closest("#epBuscaGlobalWrap")) fecharBuscaProjeto();
  });
  $("#epBtnEnquadrar")?.addEventListener("click", () => { if (S.projeto) { fitView(); draw(); } });
  $("#epEmptyAbrirDxf")?.addEventListener("click", (ev) => { ev.stopPropagation(); abrirModalNovo(); });
  $("#epEmptyAbrirXlsx")?.addEventListener("click", (ev) => { ev.stopPropagation(); abrirModalNovo(); });
  $("#epEmptyNovo")?.addEventListener("click", (ev) => { ev.stopPropagation(); novoDesenhoVazio(); });
  $("#epEmptyGuia")?.addEventListener("click", (ev) => { ev.stopPropagation(); modaisApi?.abrirModalAjuda(); });
  $("#epBtnGerar")?.addEventListener("click", () => exportarDxf(null));
  const menuGerar = $("#epGerarMenu");
  const btnMenuGerar = $("#epBtnGerarMenu");
  const fecharMenuGerar = () => { menuGerar?.classList.add("hidden"); btnMenuGerar?.setAttribute("aria-expanded", "false"); };
  btnMenuGerar?.addEventListener("click", (ev) => {
    ev.stopPropagation();
    const aberto = menuGerar?.classList.toggle("hidden") === false;
    btnMenuGerar.setAttribute("aria-expanded", aberto ? "true" : "false");
  });
  document.addEventListener("click", (ev) => { if (!ev.target.closest?.(".ep-btn-split")) fecharMenuGerar(); });
  $("#epGerarDxf")?.addEventListener("click", () => { fecharMenuGerar(); exportarDxf(null); });
  $("#epGerarDwg")?.addEventListener("click", () => { fecharMenuGerar(); exportarDwg(); });
  $("#epBtnJson")?.addEventListener("click", () => salvarJson(null));

  // ---- barra do editor de rede ----
  $$("#epEditBar [data-ep-tool]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const f = btn.dataset.epTool;
      if (f === "cabo-mt") { abrirEscolhaCabo("MT"); return; }
      if (f === "cabo-bt") { abrirEscolhaCabo("BT"); return; }
      mudarFerramenta(f);
    });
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
    if (S.editor.mostrarAngulacao || S.editor.ferramenta === "dan") {
      S.editor.mostrarAngulacao = false;
      S.editor.danPick = []; S.editor.danMedidas = [];
      mudarFerramenta("select");
      atualizarToolbarEditor(); draw();
      toast.info("DAN", "DAN desligado");
      return;
    }
    S.editor.mostrarAngulacao = true;
    mudarFerramenta("dan");
    atualizarToolbarEditor(); draw();
    toast.info("DAN", "Clique em duas linhas ou cabos para ver o arco com o ângulo");
  });
  $("#epBtnGeo")?.addEventListener("click", () => iniciarGeoPorPoste());
  $("#epBtnBlocos")?.addEventListener("click", () => modaisApi?.abrirModalBlocos());
  $("#epBtnInserirBlocos")?.addEventListener("click", () => abrirPainelInserirBlocos(""));
  $("#epInserirBusca")?.addEventListener("input", () => {
    epInserirBusca = $("#epInserirBusca")?.value || "";
    renderInserirBlocos();
  });
  $$("#epInserirFiltros .ep-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      epInserirFiltro = btn.dataset.insFiltro || "todos";
      $$("#epInserirFiltros .ep-chip").forEach((b) => b.classList.toggle("active", b === btn));
      renderInserirBlocos();
    });
  });
  $("#epBtnPadronizar")?.addEventListener("click", () => modaisApi?.abrirModalPadronizar());
  $("#epBtnSubstituirCabos")?.addEventListener("click", () => modaisApi?.abrirModalSubstituirCabosEmLote());
  $("#epBtnExplodir")?.addEventListener("click", () => explodirSelecaoAtual());
  $("#epBtnPerfilEditar")?.addEventListener("click", () => modaisApi?.abrirModalPerfil());
  $("#epBtnPerfilExportar")?.addEventListener("click", async () => {
    const cod = exportarCodigoPerfil();
    if (typeof salvarTexto !== "function") return;
    try {
      const r = await salvarTexto({ titulo: "Exportar perfil (código JS)", nomePadrao: cod.nomeArquivo, filtros: [{ name: "Módulo JS", extensions: ["js"] }], conteudo: cod.conteudo });
      if (r && r.salvo) toast.success("Perfil exportado", r.caminho || cod.nomeArquivo);
    } catch (e) { toast.error("Exportar perfil", e.message || String(e)); }
  });
  $("#epBtnLayout")?.addEventListener("click", () => inserirLayoutExterno());
  $("#epBtnCercaPadrao")?.addEventListener("click", () => modaisApi?.abrirModalCerca("padrao"));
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
  $("#epBtnCalcPorPoste")?.addEventListener("click", () => alternarCalculoPorPoste());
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
  $("#epCalcVetor")?.addEventListener("change", (ev) => {
    S.calculo.mostrarVetor = !!ev.target.checked; salvarPreferenciasCalculo(); draw();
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
      if (S.tab === "inserir") { try { renderInserirBlocos(); renderImagensGeoUI(); } catch (e) { /* */ } }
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

  $("#epBtnMapMenu")?.addEventListener("click", (ev) => {
    ev.stopPropagation();
    const pop = $("#epMapControls");
    if (!pop) return;
    pop.hidden = !pop.hidden;
    $("#epBtnMapMenu")?.setAttribute("aria-expanded", pop.hidden ? "false" : "true");
    if (pop.hidden) {
      const rot = $("#epBaseRotulosPop");
      if (rot) rot.hidden = true;
      atualizarRotulosBaseUI();
    }
  });
  document.addEventListener("mousedown", (ev) => {
    const pop = $("#epMapControls");
    if (!pop || pop.hidden) return;
    const menu = $("#epMapMenu");
    if (menu && menu.contains(ev.target)) return;
    fecharMenuMapa();
  });
  document.addEventListener("keydown", (ev) => {
    if (ev.key !== "Escape") return;
    const pop = $("#epMapControls");
    if (pop && !pop.hidden) fecharMenuMapa();
  });
  atualizarEstadoMapaMenu();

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
    atualizarEstadoMapaMenu();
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
        mostrarLoading("Carregando base operacional (postes, equipamentos e redes)…");
        await carregarBaseFundo(false);
      } catch (e) {
        S.mapa.baseOn = false; $("#epBaseOn").checked = false;
        toast.warning("Base de fundo", e.message || String(e));
      } finally { ocultarLoading(); }
    }
    try { localStorage.setItem(LS.mapa, JSON.stringify(S.mapa)); } catch (e) { /* */ }
    atualizarEstadoMapaMenu();
    draw();
  });
  $("#epBaseOpacity")?.addEventListener("input", () => {
    S.mapa.baseOpacidade = Math.max(0, Math.min(100, Number($("#epBaseOpacity").value) || 0));
    $("#epBaseOpacityVal").textContent = Math.round(S.mapa.baseOpacidade) + "%";
    try { localStorage.setItem(LS.mapa, JSON.stringify(S.mapa)); } catch (e) { /* */ }
    draw();
  });
  $("#epBaseRotulos")?.addEventListener("change", () => {
    S.mapa.baseRotulos = !!$("#epBaseRotulos").checked;
    salvarMapaPreferencias();
    atualizarRotulosBaseUI();
    draw();
  });
  $("#epBtnBaseRotulos")?.addEventListener("click", (ev) => {
    ev.stopPropagation();
    const pop = $("#epBaseRotulosPop");
    if (!pop) return;
    pop.hidden = !pop.hidden;
    atualizarRotulosBaseUI();
  });
  $("#epBaseRotulosOk")?.addEventListener("click", () => {
    const pop = $("#epBaseRotulosPop");
    if (pop) pop.hidden = true;
    atualizarRotulosBaseUI();
  });
  $("#epBaseRotulosPadrao")?.addEventListener("click", () => {
    S.mapa.baseRotulos = true;
    S.mapa.baseCampos = {
      postes: BASE_ROTULOS_PADRAO.postes.slice(),
      inst: BASE_ROTULOS_PADRAO.inst.slice(),
    };
    salvarMapaPreferencias();
    atualizarRotulosBaseUI();
    draw();
  });
  $$("#epBaseRotulosPop [data-base-campo]").forEach((cb) => {
    cb.addEventListener("change", () => {
      S.mapa.baseCampos = camposRotulosBaseDoDOM();
      salvarMapaPreferencias();
      atualizarRotulosBaseUI();
      draw();
    });
  });
  document.addEventListener("mousedown", (ev) => {
    const pop = $("#epBaseRotulosPop");
    if (!pop || pop.hidden) return;
    const wrap = $("#epBaseRotulosWrap");
    if (wrap && wrap.contains(ev.target)) return;
    pop.hidden = true;
    atualizarRotulosBaseUI();
  });
  $("#epBaseCapOn")?.addEventListener("change", () => {
    S.mapa.baseCapOn = !!$("#epBaseCapOn").checked;
    try { localStorage.setItem(LS.mapa, JSON.stringify(S.mapa)); } catch (e) { /* */ }
    atualizarEstadoMapaMenu();
    draw();
  });
  $("#epBtnMoverBase")?.addEventListener("click", () => iniciarMoverBase());
  $("#epBtnAtribuirPoste")?.addEventListener("click", () => iniciarAtribuicaoPoste());
  $("#epBtnRemoverBase")?.addEventListener("click", () => removerBaseCapturada());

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
    if (menuContextoEl) {
      if (ev.key === "Escape") { ev.preventDefault(); fecharMenuContexto(); return; }
      fecharMenuContexto();
    }
    if (S.rot.ativo) {
      if (ev.key === "Enter") { ev.preventDefault(); confirmarRotacao(); return; }
      if (ev.key === "Escape") { ev.preventDefault(); cancelarRotacao(); return; }
    }
    if (S.modal) {
      if (ev.key === "Escape") { ev.preventDefault(); modaisApi?.fecharModal(); }
      return;
    }
    if (document.querySelector('.view[data-view="eproject"]')?.classList.contains("is-active") !== true) return;
    // Ctrl+S funciona mesmo com foco na linha de comando/campos (salva o autosave).
    if (acaoDoEvento(ev) === "salvar") {
      ev.preventDefault();
      executarAcaoAtalho("salvar");
      return;
    }
    if (ev.key === "Escape") {
      const popRot = $("#epBaseRotulosPop");
      if (popRot && !popRot.hidden) { ev.preventDefault(); popRot.hidden = true; atualizarRotulosBaseUI(); return; }
    }
    if ((ev.ctrlKey || ev.metaKey) && (ev.key === "k" || ev.key === "K")) {
      ev.preventDefault();
      const bi = $("#epBuscaGlobal");
      if (bi) { bi.focus(); bi.select(); }
      return;
    }
    const tag = (document.activeElement && document.activeElement.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea" || tag === "select") return;
    const k = ev.key;
    if (k === " " || ev.code === "Space") { ev.preventDefault(); S.editor.espaco = true; return; }
    if (S.calculo && S.calculo.porPoste) {
      if (k === "Enter") { ev.preventDefault(); void finalizarCalculoPorPoste(); return; }
      if (k === "Backspace" || k === "Delete" || k === "u" || k === "U") {
        ev.preventDefault();
        const pp = S.calculo.porPoste;
        if (!removerUltimaAmarracao(pp) && pp.alvo) {
          pp.alvo = null;
          pp.amarracoesMT = [];
          pp.amarracoesBT = [];
          S.calculo.resultado = null;
          S.calculo.erro = null;
          S.calculo.carregando = false;
          atualizarUICalculoPorPoste();
        }
        return;
      }
    }
    if (k === "Enter" && S.editor.movendoBase) {
      ev.preventDefault();
      finalizarMoverBase();
      return;
    }
    if (k === "Enter" && S.editor.atribuindoPoste) {
      ev.preventDefault();
      finalizarAtribuicaoPoste();
      return;
    }
    if (k === "Enter" && S.editor.deslocandoPoste) {
      ev.preventDefault();
      finalizarDeslocamentoPoste();
      return;
    }
    if (k === "Enter" && S.editor.pendenteDesenho && S.editor.pendenteDesenho.tipo === "polilinha") {
      ev.preventDefault();
      finalizarPolilinhaDesenho();
      return;
    }
    if (k === "Enter" && S.editor.cercaDesenho) {
      ev.preventDefault();
      finalizarCercaDesenho(false);
      return;
    }
    if (k === "Enter" && (S.editor.ferramenta === "cerca-converter" || S.editor.ferramenta === "cerca-converter-padrao")) {
      ev.preventDefault();
      finalizarConversaoCerca(S.editor.ferramenta === "cerca-converter-padrao");
      return;
    }
    if (k === "Enter" && (S.editor.ferramenta === "trim" || S.editor.ferramenta === "dan")) {
      ev.preventDefault();
      mudarFerramenta("select");
      return;
    }
    if ((k === "f" || k === "F") && S.editor.cercaDesenho) {
      ev.preventDefault();
      finalizarCercaDesenho(true);
      return;
    }
    if ((k === "u" || k === "U") && S.editor.cercaDesenho) {
      ev.preventDefault();
      const cd = S.editor.cercaDesenho;
      if (cd.pontos.length > 1) cd.pontos.pop();
      renderSelectionBar(); draw();
      return;
    }
    if (k === "Escape") {
      ev.preventDefault();
      const ed = S.editor;
      if (S.geoPick && S.geoPick.ativo) { S.geoPick = null; cv.style.cursor = cursorFerramenta(); draw(); return; }
      if (S.calculo && S.calculo.porPoste) { cancelarCalculoPorPoste(); return; }
      if (ed.blocoInserir) { ed.blocoInserir = null; const cvbi = $("#epCanvas"); if (cvbi) cvbi.style.cursor = cursorFerramenta(); if ($("#epHud")) $("#epHud").textContent = "Pronto"; renderSelectionBar(); draw(); return; }
      if (ed.movendoBase) { finalizarMoverBase(true); return; }
      if (ed.atribuindoPoste) { finalizarAtribuicaoPoste(); return; }
      if (ed.deslocandoPoste) { finalizarDeslocamentoPoste(); return; }
      if (ed.reancorarCabo) { cancelarReancoramento(); return; }
      if (ed.moverCAD && ed.moverCAD.definindoBase) {
        ed.moverCAD.definindoBase = false;
        cv.style.cursor = cursorFerramenta();
        renderSelectionBar(); draw();
        return;
      }
      if (ed.arrastandoVp) { ed.arrastandoVp = null; cv.style.cursor = ed.viewportAtivo ? "grab" : cursorFerramenta(); return; }
      if (ed.arrastandoMulti) { ed.arrastandoMulti = null; editor.cancelarTransacao(editorCtx); return; }
      if (ed.arrastando) { ed.arrastando = null; editor.cancelarTransacao(editorCtx); return; }
      if (ed.arrastandoAnot) { ed.arrastandoAnot = null; editor.cancelarTransacao(editorCtx); return; }
      if (ed.arrastandoEstrutura) { ed.arrastandoEstrutura = null; editor.cancelarTransacao(editorCtx); return; }
      if (ed.arrastandoRemovido) { ed.arrastandoRemovido = null; editor.cancelarTransacao(editorCtx); return; }
      if (ed.textoDrag) { ed.textoDrag = null; editor.cancelarTransacao(editorCtx); return; }
      if (ed.arrastandoAnotCabo) { ed.arrastandoAnotCabo = null; editor.cancelarTransacao(editorCtx); return; }
      if (ed.arrastandoDxf) { ed.arrastandoDxf = null; editor.cancelarTransacao(editorCtx); return; }
      if (ed.arrastandoCercaAnot) { ed.arrastandoCercaAnot = null; editor.cancelarTransacao(editorCtx); return; }
      if (ed.cercaDesenho) { ed.cercaDesenho = null; renderSelectionBar(); draw(); return; }
      if (ed.viewportAtivo) { sairViewportAtivo(); return; }
      if (ed.cercaMarquee) { ed.cercaMarquee = null; draw(); return; }
      if (ed.pendenteViewport) { ed.pendenteViewport = null; draw(); return; }
      if (ed.pendenteDesenho) { ed.pendenteDesenho = null; draw(); return; }
      if (ed.pendenteCabo) { ed.pendenteCabo = null; draw(); return; }
      if (ed.ferramenta === "trim" && (ed.cercaSel || []).length) { ed.cercaSel = []; renderSelectionBar(); draw(); return; }
      if (ed.ferramenta === "dan" && (ed.danPick || []).length) { ed.danPick = []; renderSelectionBar(); draw(); return; }
      if (ed.ferramenta !== "select") { mudarFerramenta("select"); return; }
      ed.textoSelecionado = null;
      definirSelecao([], null);
      return;
    }
    const acao = acaoDoEvento(ev);
    if (!acao) return;
    ev.preventDefault();
    executarAcaoAtalho(acao);
  });
  document.addEventListener("keyup", (ev) => {
    if (ev.key === " " || ev.code === "Space") S.editor.espaco = false;
  });
  window.addEventListener("resize", () => { if (isVisible()) { aplicarSidebarLargura(); resizeCanvas(); } });
  if (window.ResizeObserver) {
    try { new ResizeObserver(() => { if (isVisible()) resizeCanvas(); }).observe($("#epCanvasWrap")); } catch (e) { /* */ }
  }
}

function executarAcaoAtalho(acao) {
  switch (acao) {
    case "selecionar": mudarFerramenta("select"); break;
    case "mover": mudarFerramenta("mover"); break;
    case "poste": mudarFerramenta("poste"); break;
    case "cabo-mt": abrirEscolhaCabo("MT"); break;
    case "cabo-bt": abrirEscolhaCabo("BT"); break;
    case "dividir": mudarFerramenta("dividir"); break;
    case "aparar": mudarFerramenta("aparar"); break;
    case "estender": mudarFerramenta("estender"); break;
    case "trim": mudarFerramenta("trim"); break;
    case "texto": mudarFerramenta("texto"); break;
    case "linha": mudarFerramenta("linha"); break;
    case "polilinha": mudarFerramenta("polilinha"); break;
    case "retangulo": mudarFerramenta("retangulo"); break;
    case "circulo": mudarFerramenta("circulo"); break;
    case "arco": mudarFerramenta("arco"); break;
    case "ajuda": modaisApi?.abrirModalAjuda(); break;
    case "salvar": void salvarAutosaveAgora({ manual: true }); break;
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
}

function executarAcaoBarra(id) {
  if (id === "padronizar") { modaisApi?.abrirModalPadronizar(); return; }
  if (id === "georreferenciar") { iniciarGeoPorPoste(); return; }
  if (id === "blocos") { modaisApi?.abrirModalBlocos(); return; }
  if (id === "perfil") { modaisApi?.abrirModalPerfil(); return; }
  if (id === "organizar") {
    if (!S.projeto) { toast.warning("Organizar", "Analise o projeto antes."); return; }
    const n = editor.executar("Organizar anotações", () => editor.organizarAnotacoes(), editorCtx);
    toast.success("Organizar anotações", `${n || 0} anotação(ões) reposicionada(s).`);
    return;
  }
  executarAcaoAtalho(id);
}

function renderBarraAcoesUI() {
  const cont = $("#epBarraAcoes");
  if (!cont) return;
  const pos = posicaoBarraAtual();
  cont.dataset.pos = pos;
  const wrap = cont.parentElement;
  if (wrap) wrap.dataset.barraPos = pos;
  const ids = barraAcoesIds();
  let html = "";
  for (const id of ids) {
    const meta = ACOES_BARRA.find((a) => a.id === id);
    if (!meta) continue;
    const atalho = meta.atalhoId ? atalhoDe(meta.atalhoId) : "";
    const title = meta.titulo + (atalho ? ` (${atalho})` : "");
    html += `<button type="button" class="ep-barra-btn" data-barra-acao="${escapeHtml(id)}" title="${escapeHtml(title)}" aria-label="${escapeHtml(title)}"><svg class="icon icon-sm"><use href="#${meta.icone}"/></svg></button>`;
  }
  html += `<button type="button" class="ep-barra-btn ep-barra-config" id="epBarraConfig" title="Personalizar barra de ações" aria-label="Personalizar barra de ações"><svg class="icon icon-sm"><use href="#i-settings"/></svg></button>`;
  cont.innerHTML = html;
  cont.querySelectorAll("[data-barra-acao]").forEach((btn) => {
    btn.addEventListener("click", () => executarAcaoBarra(btn.dataset.barraAcao));
  });
  cont.querySelector("#epBarraConfig")?.addEventListener("click", () => modaisApi?.abrirModalBarraAcoes?.());
}

function isVisible() {
  const view = document.querySelector('.view[data-view="eproject"]');
  return !!(view && view.classList.contains("is-active"));
}

function aplicarPadronizacao(opcoes) {
  if (!S.projeto) return null;
  const res = editor.executar("Padronizar projeto (eProject → CadSuite)", () => {
    const r = padronizarProjeto(S.projeto, opcoes || {});
    revalidarEstruturas(S.projeto);
    if (opcoes && opcoes.anotacoes) {
      const qtd = editor.organizarAnotacoes();
      r.organizadas = qtd || 0;
    }
    if (S.calculo && S.calculo.resultado) S.calculo.desatualizado = true;
    return r;
  }, editorCtx);
  if (!res) { toast.info("Padronizar", "Nada foi alterado — o projeto já está padronizado."); return res; }
  const partes = [];
  if (opcoes && opcoes.cabos) partes.push(`${res.cabos || 0} cabo(s)`);
  if (opcoes && opcoes.estruturas) partes.push(`${res.estruturas || 0} poste(s) com estruturas`);
  if (opcoes && opcoes.anotacoes) partes.push(`${res.anotacoes || 0} anotação(ões)${res.organizadas ? ` (${res.organizadas} reposicionadas)` : ""}`);
  if (opcoes && opcoes.blocos) partes.push(`${res.blocosAlterados || 0} bloco(s) pelo perfil (${res.blocosIgnorados || 0} sem mapeamento mantido(s))`);
  toast.success("Projeto padronizado", partes.join(" · ") || "Padronização aplicada.");
  return res;
}

function iniciarGeoPorPoste(numero) {
  if (!S.projeto) { toast.warning("Georreferenciamento", "Abra ou crie um projeto primeiro."); return; }
  const n = Number(numero);
  if (Number.isInteger(n) && n > 0 && acharPoste(n)) {
    S.geoPick = null;
    modaisApi?.abrirModalGeo({ poste: n });
    return;
  }
  if (layoutAtivo()) trocarEspacoLayout("modelo");
  if (S.editor.ferramenta !== "select") mudarFerramenta("select");
  S.geoPick = { ativo: true };
  const cv = $("#epCanvas"); if (cv) cv.style.cursor = "crosshair";
  renderSelectionBar();
  if ($("#epHud")) $("#epHud").textContent = "Georreferenciar: clique em um poste do desenho como âncora (Esc cancela)";
  toast.info("Georreferenciar", "Clique em um poste do desenho para usar como âncora geodésica.");
}

function atualizarPerfilUI() {
  const p = perfilAtivo();
  const cap = document.querySelector("#epPerfilRibbonCap");
  if (cap) cap.textContent = `Perfil: ${p.nome || p.id}`;
}

/* Acoes de card definidas no perfil (botoes extras/funcoes personalizadas). */
function executarAcaoCardPerfil(acao, alvoTipo, alvoRef) {
  if (!acao) return;
  const p = perfilAtivo();
  const alvo = alvoTipo === "poste" ? acharPoste(alvoRef) : acharTrecho(alvoRef);
  const cardAcao = p.cards && p.cards[alvoTipo] && Array.isArray(p.cards[alvoTipo].acoes) ? p.cards[alvoTipo].acoes : [];
  const def = cardAcao.find((a) => a && a.id === acao) || { acao: acao.startsWith("fn:") ? acao : acao };
  if (def.confirmar && typeof window !== "undefined" && !window.confirm(String(def.rotulo || "Confirmar ação?"))) return;
  const id = String(def.acao || "");
  if (id === "calcAuto") { autoCalcularPoste(alvoTipo === "poste" ? alvoRef : null); return; }
  if (id === "calcManual") { iniciarCalculoPorPoste(alvoTipo === "poste" ? alvoRef : null); return; }
  if (id === "centrar") {
    if (alvoTipo === "poste" && alvo) { S.view.ox = S.canvas.w / 2 - alvo.x * S.view.scale; S.view.oy = S.canvas.h / 2 + alvo.y * S.view.scale; draw(); }
    else if (alvoTipo === "trecho" && alvo) { const pts = pontosTrecho(alvo); if (pts) { const cx = (pts[0][0] + pts[1][0]) / 2, cy = (pts[0][1] + pts[1][1]) / 2; S.view.ox = S.canvas.w / 2 - cx * S.view.scale; S.view.oy = S.canvas.h / 2 + cy * S.view.scale; draw(); } }
    return;
  }
  if (id === "aplicarSugestao") { if (alvoTipo === "poste" && alvo && alvo.estruturaSugerida) aplicarEstruturas([alvo.numero]); return; }
  if (id === "georreferenciar") { if (alvoTipo === "poste" && alvo) iniciarGeoPorPoste(alvo.numero); else modaisApi?.abrirModalGeo(); return; }
  if (id === "padronizarPoste") { if (alvoTipo === "poste" && alvo) { aplicarPadronizacao({ cabos: false, estruturas: true, anotacoes: true, blocos: false }); } return; }
  if (id === "gerarAnotacao") { if (alvoTipo === "poste" && alvo) { editor.executar("Regerar anotação " + alvo.id, () => { alvo.anotacaoPos = null; alvo.anotacaoOriginal = false; }, editorCtx); draw(); } return; }
  if (id.startsWith("fn:")) {
    const fid = id.slice(3);
    const fn = (p.funcoes || []).find((f) => f && f.id === fid);
    if (!fn) { toast.warning("Perfil", `Função "${fid}" não encontrada no perfil.`); return; }
    const runners = {
      toast: (t, m) => toast.success(t || "Perfil", m || ""),
      info: (t, m) => toast.info(t || "Perfil", m || ""),
      executarEdicao: (desc, callback) => editor.executar(desc, callback, editorCtx),
      acharPoste, acharTrecho, desenhar: () => draw(), renderTudo,
      aplicarPadronizacao, calcularAuto: () => autoCalcularPoste(alvoTipo === "poste" && alvo ? alvo.numero : null),
    };
    try {
      // eslint-disable-next-line no-new-func
      const f = new Function("ctx", "alvo", "tipo", String(fn.codigo || ""));
      f(runners, alvo, alvoTipo);
      if (ctxSafeAfterCard()) draw();
    } catch (e) { toast.error("Função do perfil", e && e.message ? e.message : String(e)); }
  }
}
function ctxSafeAfterCard() { return true; }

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
  S.imgGeoCalib = null;
  S.tiles = new CacheTiles(agendarDraw);
  modaisApi = criarModais({
    renderTudo, draw: () => draw(), salvarTexto,
    executarEdicao: (desc, fn) => editor.executar(desc, fn, editorCtx),
    escolherArquivoProjeto, finalizarImportacao, novoDesenhoVazio, mudarFerramenta,
    iniciarCaboComConfig,
    lerArquivoBlocosDxf,
    lerArquivoBlocosJson,
    listarBlocosProjeto: () => listarBlocosDoProjeto(S.projeto),
    inserirBlocoProjeto: (bloco, escala) => iniciarInsercaoBlocoProjeto(bloco, escala),
    cercaSelecionadaQtd: () => (S.editor.cercaSel || []).length,
    iniciarCercaPadrao: (cfg) => {
      S.editor.cercaCfg = Object.assign({}, S.editor.cercaCfg || CERCA_CFG_PADRAO, cfg || {});
      if (layoutAtivo()) { toast.info("Cerca", "Selecione a aba Modelo para desenhar cercas."); return; }
      mudarFerramenta("cerca-padrao");
      const c = S.editor.cercaCfg;
      toast.info("Cerca padrão", `${CERCA.tiposNome[c.tipo] || c.tipo}: clique os pontos; Enter finaliza, F fecha, U desfaz, Esc cancela.`);
    },
    iniciarConversaoCercaPadrao: (cfg) => {
      S.editor.cercaCfg = Object.assign({}, S.editor.cercaCfg || CERCA_CFG_PADRAO, cfg || {});
      if (layoutAtivo()) { toast.info("Cerca", "Selecione a aba Modelo para converter cercas."); return; }
      S.editor.cercaSel = [];
      mudarFerramenta("cerca-converter-padrao");
      toast.info("Cerca padrão", "Clique nas linhas/polilinhas/arcos (Ctrl adiciona; arraste caixa) e pressione Enter para converter.");
    },
    converterCercaSelecao: (cfg) => {
      S.editor.cercaCfg = Object.assign({}, S.editor.cercaCfg || CERCA_CFG_PADRAO, cfg || {});
      finalizarConversaoCerca(true);
    },
    abrirPropriedades: () => { selecionarAbaSidebar("detalhes"); renderDetalhes(); },
    aplicarPadronizacao,
    abrirPadronizacaoPersonalizada: () => modaisApi?.abrirModalPadronizacaoPersonalizada(),
    iniciarGeoPorPoste,
    renderBarraAcoes: renderBarraAcoesUI,
    irParaModelo: () => { if (layoutAtivo()) trocarEspacoLayout("modelo"); },
    enquadrar: () => { if (S.projeto) { fitView(); draw(); } },
    mudarFerramenta,
    ponteIniciar, ponteParar, ponteStatus,
    gerarArruamento, focarResultado,
    redefinirAnotacao: (numero) => {
      const p = acharPoste(numero);
      if (!p) return;
      editor.executar("Redefinir anotação " + p.id, () => { p.anotacaoPos = null; p.anotacaoOriginal = false; }, editorCtx);
      toast.success("Anotação", "Posição automática restaurada para " + p.id);
    },
  });
  iaApi = criarIA({
    analisarProjeto, exportarDxf, salvarJson, renderTudo,
    draw: () => draw(), nomeBaseSaida,
    executarEdicao: (desc, fn) => editor.executar(desc, fn, editorCtx),
    iniciarLoteIA: () => editor.iniciarLoteIA(),
    finalizarLoteIA: (desc) => editor.finalizarLoteIA(desc, editorCtx),
    cancelarLoteIA: () => editor.cancelarLoteIA(editorCtx),
    capturarTelaIA,
    auditarIA: () => (S.projeto ? auditarProjetoDxf(S.projeto) : null),
    irParaModelo: () => { if (layoutAtivo()) trocarEspacoLayout("modelo"); },
    enquadrar: () => { if (S.projeto) { fitView(); draw(); } },
    mudarFerramenta,
    aplicarPadronizacao,
    limparCalculoIA: () => limparCalculo(),
    desfazer: () => editor.desfazer(editorCtx),
    refazer: () => editor.refazer(editorCtx),
    calcularIA: async (opcoes) => {
      if (!S.projeto) return { ok: false, erro: "Nenhum projeto analisado ainda." };
      if (S.calculo.carregando) return { ok: false, erro: "Cálculo em andamento." };
      if (layoutAtivo()) trocarEspacoLayout("modelo");
      const opt = opcoes || {};
      if (opt.modo === "rede") {
        await rodarCalculo();
      } else {
        let num = null;
        if (opt.poste != null) {
          const m = String(opt.poste).trim().match(/^P?(\d+)$/i);
          num = m ? Number(m[1]) : null;
          if (!num || !acharPoste(num)) return { ok: false, erro: "Poste não encontrado: " + opt.poste };
        }
        await autoCalcularPoste(num || undefined);
      }
      if (S.calculo.erro) return { ok: false, erro: S.calculo.erro, resumo: S.calculo.resultado && S.calculo.resultado.resumo };
      const r = S.calculo.resultado;
      if (!r) return { ok: false, erro: "O cálculo não retornou resultado." };
      const postes = (r.postes || []).map((pc) => ({
        id: pc.id, r: pc.r, deq: pc.deq, rumo: pc.rumo, phi: pc.phi,
        estrutura: pc.normaEstrutura || pc.estruturaRecomendada || pc.estruturaSugerida || "",
        zona: pc.zona, forcas: Array.isArray(pc.forcas) ? pc.forcas.length : 0,
      }));
      return { ok: true, resumo: r.resumo || null, postes: postes.slice(0, 60), selecionado: S.calculo.selecionado || null };
    },
    selecionarPostes: (numeros) => {
      if (!S.projeto) return false;
      const nums = Array.from(new Set((numeros || []).map(Number).filter((n) => Number.isInteger(n) && n > 0)));
      if (!nums.length) return false;
      S.editor.selecionados = new Set(nums.map((n) => editor.chavePoste(n)));
      S.editor.dxfSel = null; S.editor.textoSelecionado = null; S.editor.cercaSel = [];
      S.selecionado = { tipo: "poste", numero: nums[0] };
      selecionarAbaSidebar("detalhes");
      atualizarSelecaoListas(); renderSelectionBar(); renderDetalhes();
      if (nums.length === 1) focarNoItem("poste", nums[0]);
      draw();
      return true;
    },
    selecionarCabos: (indices) => {
      if (!S.projeto) return false;
      const idxs = Array.from(new Set((indices || []).map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n < (S.projeto.trechos || []).length)));
      if (!idxs.length) return false;
      S.editor.selecionados = new Set(idxs.map((i) => editor.chaveTrecho(i)));
      S.editor.dxfSel = null; S.editor.textoSelecionado = null; S.editor.cercaSel = [];
      S.selecionado = null;
      selecionarAbaSidebar("detalhes");
      atualizarSelecaoListas(); renderSelectionBar(); renderDetalhes();
      if (idxs.length === 1) focarNoItem("trecho", idxs[0]);
      draw();
      return true;
    },
    postesSelecionados: () => Array.from(S.editor.selecionados || []).filter((k) => k.startsWith("poste:")).map((k) => Number(k.slice(6))),
    trechosSelecionados: () => Array.from(S.editor.selecionados || []).filter((k) => k.startsWith("trecho:")).map((k) => Number(k.slice(7))),
  });
  carregarPreferencias();
  carregarAtalhos();
  carregarBarraAcoes();
  carregarPosicaoBarra();
  renderBarraAcoesUI();
  inicializarPainelTexto();
  // Biblioteca de blocos do usuario: carrega o JSON persistido e redesenha
  // os postes/estruturas quando os blocos mudarem.
  registrarOuvinteBlocos(() => {
    if (S.projeto) {
      S.projeto.blocosCadsuite = mapaBlocosEfetivo();
      S.projeto._blocosRev = (S.projeto._blocosRev || 0) + 1;
    }
    try { renderTudo(); } catch (e) { /* */ }
    try { draw(); } catch (e) { /* */ }
    if (S.tab === "inserir") { try { renderInserirBlocos(); } catch (e) { /* */ } }
  });
  carregarBlocosUsuario();
  registrarOuvintePerfil(() => {
    atualizarPerfilUI();
    if (S.projeto) {
      S.projeto.blocosCadsuite = mapaBlocosEfetivo();
      S.projeto._blocosRev = (S.projeto._blocosRev || 0) + 1;
      S.calculo.desatualizado = true;
    }
    try { renderTudo(); } catch (e) { /* */ }
    try { draw(); } catch (e) { /* */ }
  });
  atualizarPerfilUI();
  editor.resetarEditor();
  cmdlineApi = iniciarCommandLine(executarComando);
  ligarEventos();
  atualizarRotulosBaseUI();
  aplicarSidebarUI();
  ligarCanvas();
  ligarEventosImagemGeo();
  iaApi.iniciarIA();
  atualizarArquivosUI();
  renderProjTabs();
  renderTudo();
  atualizarToolbarEditor();
  // Recupera abas/projetos do autosave em disco e ativa o salvamento continuo.
  void restaurarAutosaveInicial();
  window.addEventListener("pagehide", salvarAutosaveAntesDeFechar);
  window.addEventListener("beforeunload", salvarAutosaveAntesDeFechar);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") salvarAutosaveAntesDeFechar();
  });
  setInterval(() => {
    if (epAutosavePronto && epAutosaveSujo) void salvarAutosaveAgora();
  }, 15000);
  bus.on("ui:view", (view) => {
    if (view === "eproject") {
      requestAnimationFrame(() => { resizeCanvas(); if (S.projeto && !S.view.fitted) { fitView(); draw(); } });
    }
  });
  bus.on("neocad:receber-area", (dados) => {
    try { Promise.resolve(receberAreaDoMapa(dados)).catch((e) => toast.error("Base do mapa", e && e.message ? e.message : String(e))); }
    catch (e) { toast.error("Base do mapa", e && e.message ? e.message : String(e)); }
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
    exportarDwg: () => exportarDwg(),
    cadProbe: (path) => (window.desktop?.eprojectCadProbe ? window.desktop.eprojectCadProbe(path) : Promise.resolve({ ok: false, error: "Requer app desktop (Tauri) com neogrid-cad." })),
    editor,
    executarEdicao: (desc, fn) => editor.executar(desc, fn, editorCtx),
    cmdline: cmdlineApi,
    desfazer: () => editor.desfazer(editorCtx),
    refazer: () => editor.refazer(editorCtx),
    mudarFerramenta,
    explodirSelecaoAtual,
    salvarAutosave: (opcoes) => salvarAutosaveAgora(opcoes),
    serializarAutosave: () => serializarEstadoProjetoAutosave(),
    aplicarPadronizacao,
    calcular: rodarCalculo,
    limparCalculo,
    draw: () => draw(),
    abrirNovoProjeto: () => { S.importPendente = { dxf: null, xlsx: null, json: null }; modaisApi?.abrirModalNovoProjeto(); },
    projetoDeJson: (entrada) => projetoDeJson(entrada),
    abrirGeo: () => modaisApi?.abrirModalGeo(),
    receberAreaMapa: (dados) => receberAreaDoMapa(dados),
    iniciarMoverBase: () => iniciarMoverBase(),
    iniciarAtribuicaoPoste: (pre) => iniciarAtribuicaoPoste(pre || null),
    removerBaseCapturada: () => removerBaseCapturada(),
    inserirLayoutExterno,
    inserirLayoutNoProjeto,
    listarBlocosProjeto: () => listarBlocosDoProjeto(S.projeto),
    inserirBlocoProjeto: (bloco, escala) => iniciarInsercaoBlocoProjeto(bloco, escala),
    abrirPainelInserirBlocos: (termo) => abrirPainelInserirBlocos(termo || ""),
    ia: () => iaApi,
  };
}
