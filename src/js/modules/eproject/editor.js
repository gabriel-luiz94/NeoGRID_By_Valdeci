/* Editor de rede eletrica 2D do Pre-processador:
   historico (undo/redo), snap, operacoes de poste/cabo, copiar/colar,
   dividir/aparar/estender, offset e utilitarios de camadas. */

import { S, acharPoste, acharTrecho } from "./estado.js";
import {
  snapshotEditavel, restaurarEditavel, revalidarEstruturas,
  criarPoste, criarTrecho, clonarDados, snapshotsIguais,
} from "./analise.js";
import { descricaoFinal } from "./catalogo.js";
import { anotacaoPoste, anotacaoCabo, bboxAnotacao, bboxAnotacaoCabo, contextoAnotacoesCabos, ANOT, larguraTexto, segmentoAcertaCaixa } from "./anotacao.js";
import { normalizarEstilo, normalizarHalign, normalizarValign } from "./texto.js";
import { normalizarCor, parametrosCor } from "./cores.js";
import { resolverBlocoPoste } from "./blocos-usuario.js";
import {
  pontosTrechoProjeto, sincronizarAncoragensBT, pontosCaboNovo, marcarPontaManual, pontaManual,
  posicaoPosteRemovido, posicaoPosteInstalado, definirPosicaoBlocoLivre,
  trocarPosteCoordenadaPoste, coordenadaPosteRemovida, pontaTrechoAcompanhaCoordenada,
} from "./ancoragem.js";
import {
  calcularDeslocamentoPorDirecoes, criarPrimsSetaDeslocamento, criarPrimTextoDeslocamento,
} from "./deslocamento.js";

const CAMPOS_T = ["rede", "origem", "destino", "operacao", "condutor", "fases", "condutorRemover",
  "fasesRemover", "metragem", "metragemRemover", "textoOriginal", "distanciaGps", "distanciaTrena",
  "fonte", "inicio", "fim", "descricao", "descricaoRemover", "mapeamento", "mapeamentoRemover", "avisoCondutor",
  "guid", "anotacaoOriginal", "anotacaoPos", "anotacaoOffset", "escalaAnotacao", "anotacaoBBox", "extras"];
const CAMPOS_P = ["operacao", "tipo", "material", "altura", "esforco", "observacao", "baterramento",
  "estruturasManter", "estruturasInstalar", "estruturasRemover",
  "realocar", "estruturasRealoca", "realocarRemover", "estruturasRealocarRemover",
  "equipamentos", "anguloExterno",
  "situacaoEstrutura", "familiaEstrutura", "estruturaSugerida", "estruturaDeclarada", "anotacaoPos",
  "blocoRemovidoPos", "ramais", "guid", "anotacaoOriginal", "anotacaoOffset", "escalaAnotacao", "anotacaoBBox",
  "quantidadePostes", "postesExtras", "offsetPrincipal", "extras"];

const copiar = (v) => clonarDados(v);
const horaAgora = () => new Date().toLocaleTimeString("pt-BR", { hour12: false });
const chavePoste = (n) => "poste:" + n;
const chaveTrecho = (i) => "trecho:" + i;

export function pontoTrecho(t) {
  if (!t) return null;
  return pontosTrechoProjeto(t, S.projeto);
}
export function recalcularMetragem(t) {
  if (!t) return;
  const a = acharPoste(t.origem), b = acharPoste(t.destino);
  if (a && b && String(t.rede || "").toUpperCase() === "BT" && !pontaManual(t, "inicio") && !pontaManual(t, "fim")) {
    // Metragem do vao BT entre os postes (centro a centro), como no CadSuite;
    // a linha desenhada liga nas ancoras dos blocos.
    t.metragem = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y)));
    return;
  }
  const pts = pontoTrecho(t);
  if (!pts) return;
  const d = Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]);
  t.metragem = Math.max(1, Math.round(d));
}

export function resetarEditor() {
  const ed = S.editor;
  ed.ferramenta = "select";
  ed.selecionados = new Set();
  ed.historico = [];
  ed.histIdx = -1;
  ed.alteracoes = [];
  ed.clipboard = null;
  ed.clipboardDesenho = null;
  ed.blocoInserir = null;
  ed.layersOcultas = new Set();
  ed.mostrarDesenho = true;
  ed.mostrarAngulacao = false;
  ed.mostrarAncoras = true;
  ed.danPick = [];
  ed.danMedidas = [];
  ed.filtros = {
    anotacoes0: true, pontoFoto: true, redeUm: true,
    textosMapa: false, cercas: false, simbolos: false, trafos: false, arruamento: false,
  };
  ed.marquee = null;
  ed.arrastando = null;
  ed.arrastandoMulti = null;
  ed.arrastandoVp = null;
  ed.viewportAtivo = null;
  ed.arrastandoAnot = null;
  ed.arrastandoAnotCabo = null;
  ed.arrastandoDxf = null;
  ed.arrastandoCercaAnot = null;
  ed.dxfSel = null;
  ed.arrastandoRemovido = null;
  ed.arrastandoEstrutura = null;
  ed.textoSelecionado = null;
  ed.textoDrag = null;
  ed.pendenteCabo = null;
  ed.reancorarCabo = null;
  ed.caboConfig = null;
  ed.cabosCfg = { MT: null, BT: null };
  ed.pendenteDesenho = null;
  ed.espacoAtivo = "modelo";
  ed.viewsPorEspaco = {};
  ed.transacao = null;
  ed.desenhoExtra = [];
  ed.moverCAD = null;
  ed.deslocandoPoste = null;
  ed.movendoBase = null;
  ed.atribuindoPoste = null;
  if (S.projeto) {
    ed.historico = [{ desc: "Carga inicial", snap: snapshotEditavel(S.projeto) }];
    ed.histIdx = 0;
  }
}

function registrar(desc) {
  const ed = S.editor;
  ed.alteracoes.push({ hora: horaAgora(), desc });
  if (ed.alteracoes.length > 1000) ed.alteracoes.splice(0, ed.alteracoes.length - 1000);
}
function baseHistorico() {
  const ed = S.editor;
  if (!ed.historico.length && S.projeto) {
    ed.historico = [{ desc: "Carga inicial", snap: snapshotEditavel(S.projeto) }];
    ed.histIdx = 0;
  }
}
function pushHistorico(desc, snap) {
  const ed = S.editor;
  baseHistorico();
  ed.historico = ed.historico.slice(0, ed.histIdx + 1);
  ed.historico.push({ desc, snap });
  if (ed.historico.length > 120) ed.historico.shift();
  ed.histIdx = ed.historico.length - 1;
}

export function executar(desc, fn, ctx) {
  if (!S.projeto) return undefined;
  baseHistorico();
  // O snapshot atual (estado anterior) ja esta no topo do historico; nao
  // precisamos clonar tudo de novo antes da edicao. Depois de fn(), basta um
  // snapshot novo e comparar com o anterior.
  const ed = S.editor;
  const anterior = ed.historico[ed.histIdx] ? ed.historico[ed.histIdx].snap : null;
  const emLoteIA = !!(ed.transacao && ed.transacao.loteIA);
  const r = fn();
  sincronizarAncoragensBT(S.projeto);
  const snap = snapshotEditavel(S.projeto);
  if (anterior && snapshotsIguais(anterior, snap)) return r;
  if (emLoteIA) {
    if (ctx && ctx.after) ctx.after();
    return r;
  }
  pushHistorico(desc, snap);
  registrar(desc);
  if (ctx && ctx.after) ctx.after();
  return r;
}

export function desfazer(ctx) {
  const ed = S.editor;
  if (!S.projeto || ed.histIdx <= 0) {
    ctx?.toast?.("Desfazer", "Nada para desfazer.");
    return false;
  }
  const atual = ed.historico[ed.histIdx];
  ed.histIdx--;
  restaurarEditavel(S.projeto, ed.historico[ed.histIdx].snap);
  sincronizarAncoragensBT(S.projeto);
  registrar("Desfazer: " + atual.desc);
  ed.pendenteCabo = null; ed.marquee = null; ed.arrastando = null;
  ctx?.after?.();
  return true;
}
export function refazer(ctx) {
  const ed = S.editor;
  if (!S.projeto || ed.histIdx >= ed.historico.length - 1) {
    ctx?.toast?.("Refazer", "Nada para refazer.");
    return false;
  }
  ed.histIdx++;
  const alvo = ed.historico[ed.histIdx];
  restaurarEditavel(S.projeto, alvo.snap);
  sincronizarAncoragensBT(S.projeto);
  registrar("Refazer: " + alvo.desc);
  ed.pendenteCabo = null; ed.marquee = null; ed.arrastando = null;
  ctx?.after?.();
  return true;
}

export function iniciarTransacao() {
  const ed = S.editor;
  if (!S.projeto) return;
  baseHistorico();
  // Reaproveita o snapshot do topo do historico (estado atual) como "antes";
  // a transacao so e descartada se o gesto for cancelado.
  const atual = ed.historico[ed.histIdx] ? ed.historico[ed.histIdx].snap : null;
  ed.transacao = { antes: atual || snapshotEditavel(S.projeto) };
}
export function finalizarTransacao(desc, ctx) {
  const ed = S.editor;
  if (!ed.transacao) return false;
  const t = ed.transacao;
  sincronizarAncoragensBT(S.projeto);
  const snap = snapshotEditavel(S.projeto);
  ed.transacao = null;
  if (snapshotsIguais(t.antes, snap)) return false;
  pushHistorico(desc, snap);
  registrar(desc);
  if (ctx && ctx.after) ctx.after();
  return true;
}
export function cancelarTransacao(ctx) {
  const ed = S.editor;
  if (!ed.transacao) return;
  restaurarEditavel(S.projeto, ed.transacao.antes);
  ed.transacao = null;
  if (ctx && ctx.after) ctx.after();
}

/* Lote de edicoes da IA: todas as chamadas dentro do lote usam um unico
   snapshot de historico, permitindo desfazer a resposta inteira em um passo. */
export function iniciarLoteIA() {
  if (!S.projeto) return false;
  iniciarTransacao();
  if (S.editor.transacao) S.editor.transacao.loteIA = true;
  return !!S.editor.transacao;
}
export function finalizarLoteIA(desc, ctx) {
  const ed = S.editor;
  if (!ed.transacao || !ed.transacao.loteIA) return false;
  const antes = ed.transacao.antes;
  sincronizarAncoragensBT(S.projeto);
  const snap = snapshotEditavel(S.projeto);
  ed.transacao = null;
  if (snapshotsIguais(antes, snap)) return false;
  pushHistorico(desc, snap);
  registrar(desc);
  if (ctx && ctx.after) ctx.after();
  return true;
}
export function cancelarLoteIA(ctx) {
  if (!S.editor.transacao || !S.editor.transacao.loteIA) return false;
  cancelarTransacao(ctx);
  return true;
}

export function proximoNumero() {
  let max = 0;
  for (const p of S.projeto?.postes || []) if (p.numero > max) max = p.numero;
  return max + 1;
}

export function snapMundo(mundo, opts = {}) {
  const ed = S.editor;
  const x = mundo[0], y = mundo[1];
  if (opts.semSnap) return { x, y, tipo: null };
  if (!S.projeto) return { x, y, tipo: null };
  const tol = (opts.tolPx || 10) / Math.max(1e-6, S.view.scale || 1);
  let melhor = null, melhorD = tol;
  if (ed.snapOn) {
    const excluir = opts.excluirPostes || null;
    for (const p of S.projeto.postes) {
      if (excluir && excluir.has(p.numero)) continue;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < melhorD) { melhorD = d; melhor = { x: p.x, y: p.y, tipo: "poste", numero: p.numero }; }
    }
    for (const t of S.projeto.trechos) {
      const pts = pontoTrecho(t);
      if (!pts) continue;
      if (!(excluir && excluir.has(t.origem))) {
        const d = Math.hypot(pts[0][0] - x, pts[0][1] - y);
        if (d < melhorD) { melhorD = d; melhor = { x: pts[0][0], y: pts[0][1], tipo: "cabo" }; }
      }
      if (!(excluir && excluir.has(t.destino))) {
        const d = Math.hypot(pts[1][0] - x, pts[1][1] - y);
        if (d < melhorD) { melhorD = d; melhor = { x: pts[1][0], y: pts[1][1], tipo: "cabo" }; }
      }
    }
  }
  if (melhor) return melhor;
  if (ed.gridOn && opts.usarGrade !== false) {
    const g = ed.gridPasso || 1;
    return { x: Math.round(x / g) * g, y: Math.round(y / g) * g, tipo: "grade" };
  }
  return { x, y, tipo: null };
}

export function criarPosteEditor(x, y, opts = {}) {
  if (!S.projeto) return null;
  const base = {};
  for (const k of CAMPOS_P) if (opts[k] !== undefined) base[k] = copiar(opts[k]);
  const p = criarPoste({
    numero: opts.numero != null ? opts.numero : proximoNumero(),
    x, y, rotacao: opts.rotacao || 0, operacao: opts.operacao || "Instalar",
    tipo: opts.tipo || "DT", altura: opts.altura || 12, esforco: opts.esforco || "600",
    encontradoNoDxf: false, semDados: false, blocoDxf: "", escalaX: 1, escalaY: 1,
    ...base,
  });
  S.projeto.postes.push(p);
  S.projeto.postes.sort((a, b) => a.numero - b.numero);
  revalidarEstruturas(S.projeto);
  return p;
}

export function condutorPadraoRede(rede) {
  const r = String(rede || "MT").toUpperCase() === "BT" ? "BT" : "MT";
  const freq = new Map();
  for (const t of S.projeto?.trechos || []) {
    if (t.rede !== r) continue;
    const c = String(t.condutor || "").trim();
    if (c) freq.set(c, (freq.get(c) || 0) + 1);
  }
  let melhor = "", max = 0;
  for (const [c, n] of freq) if (n > max) { max = n; melhor = c; }
  return melhor;
}

export function normalizarConfigCabo(rede, config = {}) {
  const r = String(rede || "MT").toUpperCase() === "BT" ? "BT" : "MT";
  const cfg = config && typeof config === "object" ? config : {};
  const operacoes = ["Instalando", "Removendo", "Existente", "Realocando", "Substituindo"];
  const operacao = operacoes.includes(cfg.operacao) ? cfg.operacao : "Instalando";
  let descricoes = [];
  if (Array.isArray(cfg.descricoes)) {
    descricoes = cfg.descricoes.map((d) => String(d ?? "").trim()).filter(Boolean);
  } else if (cfg.descricao != null) {
    const d = String(cfg.descricao).trim();
    if (d) descricoes = [d];
  }
  const retira = operacao === "Realocando" || operacao === "Substituindo";
  const descricaoRemover = retira ? String(cfg.descricaoRemover ?? "").trim() : "";
  const escalaRaw = parseFloat(String(cfg.escalaAnotacao ?? "1").replace(",", "."));
  const escalaAnotacao = Number.isFinite(escalaRaw) ? Math.max(0.25, Math.min(4, escalaRaw)) : 1;
  return { rede: r, operacao, descricoes, descricaoRemover, escalaAnotacao };
}

export function configCaboPadrao(rede) {
  const r = String(rede || "MT").toUpperCase() === "BT" ? "BT" : "MT";
  const cond = condutorPadraoRede(r);
  const auto = cond ? descricaoFinal(cond, r, "") : { descricao: "", mapeamento: "manual" };
  return normalizarConfigCabo(r, { descricoes: auto.descricao ? [auto.descricao] : [] });
}

export function criarCaboEditor(rede, origemNum, destinoNum, refs = {}, dados = {}) {
  if (!S.projeto) return null;
  const r = String(rede || "MT").toUpperCase() === "BT" ? "BT" : "MT";
  const a = acharPoste(origemNum), b = acharPoste(destinoNum);
  if (!a || !b || a.numero === b.numero) return null;
  const comp = Math.hypot(a.x - b.x, a.y - b.y);
  if (comp < 0.01) return null;
  const cfg = dados && typeof dados === "object" ? dados : {};
  const operacoes = ["Instalando", "Removendo", "Existente", "Realocando", "Substituindo"];
  const operacao = operacoes.includes(cfg.operacao) ? cfg.operacao : "Instalando";
  const cond = cfg.condutor !== undefined ? String(cfg.condutor || "").trim() : condutorPadraoRede(r);
  const fases = String(cfg.fases || "").trim();
  const auto = cond ? descricaoFinal(cond, r, fases) : { descricao: "", mapeamento: "manual" };
  const primeiraDesc = Array.isArray(cfg.descricoes) ? cfg.descricoes[0] : undefined;
  const descricaoCfg = String((cfg.descricao ?? primeiraDesc) ?? "").trim();
  const descricao = descricaoCfg || auto.descricao;
  let mapeamento = "manual";
  if (auto.descricao === descricao && auto.mapeamento === "exato") mapeamento = "exato";
  else if (descricao === cond && auto.mapeamento === "original") mapeamento = "original";
  else if (auto.descricao === descricao && auto.mapeamento === "original") mapeamento = "original";
  const retira = operacao === "Realocando" || operacao === "Substituindo";
  const descricaoRemover = retira ? String(cfg.descricaoRemover ?? "").trim() : "";
  const escalaRaw = parseFloat(String(cfg.escalaAnotacao ?? "").replace(",", "."));
  const escalaAnotacao = Number.isFinite(escalaRaw) ? Math.max(0.25, Math.min(4, escalaRaw)) : 1;
  const avisoCondutor = (descricaoCfg && descricao !== auto.descricao) ? "" : (auto.aviso || "");
  const pts = pontosCaboNovo(r, a, b, S.projeto, refs || {}) || [[a.x, a.y], [b.x, b.y]];
  const t = criarTrecho({
    rede: r, origem: a.numero, destino: b.numero, operacao,
    condutor: cond, fases, metragem: Math.max(1, Math.round(comp)),
    fonte: "EDITOR", inicio: pts[0], fim: pts[1],
    descricao, descricaoRemover, mapeamento, avisoCondutor,
    escalaAnotacao,
  });
  S.projeto.trechos.push(t);
  sincronizarAncoragensBT(S.projeto);
  revalidarEstruturas(S.projeto);
  return t;
}

/* Cria um cabo por descricao escolhida no modal (varias redes no mesmo vao). */
export function criarCabosEditor(rede, origemNum, destinoNum, refs = {}, config = {}) {
  if (!S.projeto) return [];
  const cfg = normalizarConfigCabo(rede, config);
  const descricoes = cfg.descricoes.length ? cfg.descricoes : [""];
  const criados = [];
  for (const desc of descricoes) {
    const t = criarCaboEditor(cfg.rede, origemNum, destinoNum, refs, {
      operacao: cfg.operacao,
      descricao: desc,
      descricaoRemover: cfg.descricaoRemover,
      escalaAnotacao: cfg.escalaAnotacao,
    });
    if (t) criados.push(t);
  }
  return criados;
}

/* Reancora uma ponta do cabo em outro poste (MT/BT no ponto do meio do
   poste). Usado pelo menu de contexto "Desancorar rede" do poste e do cabo. */
export function reancorarCaboEditor(idx, lado, alvoNum, alvoPonto) {
  if (!S.projeto) return false;
  const t = S.projeto.trechos[idx];
  if (!t || !alvoPonto) return false;
  const px = Number(alvoPonto[0]), py = Number(alvoPonto[1]);
  if (!Number.isFinite(px) || !Number.isFinite(py)) return false;
  const ladoNorm = lado === "fim" ? "fim" : "inicio";
  if (ladoNorm === "inicio") { t.origem = alvoNum; t.inicio = [px, py]; }
  else { t.destino = alvoNum; t.fim = [px, py]; }
  if (t.extras && typeof t.extras === "object") {
    if (ladoNorm === "inicio") delete t.extras.btInicioManual;
    else delete t.extras.btFimManual;
  }
  t.anotacaoOriginal = false;
  t.anotacaoPos = null;
  t.anotacaoOffset = null;
  t.anotacaoBBox = null;
  recalcularMetragem(t);
  sincronizarAncoragensBT(S.projeto);
  revalidarEstruturas(S.projeto);
  return true;
}

/* Leva o bloco "removendo" de um poste em substituicao para o ponto central
   (coordenada) do poste. */
/* Troca qual bloco ocupa o ponto de coordenada (ponto preto) no poste em
   Substituir: o bloco que esta na coordenada vai para o lugar do bloco livre
   (e vice-versa). O bloco livre continua com movimentacao independente. */
export function trocarPosteCoordenada(numero, ctx) {
  if (!S.projeto) return false;
  let ok = false;
  executar(`Trocar poste da coordenada P${numero}`, () => {
    const p = S.projeto.postes.find((q) => q && q.numero === numero);
    if (!p) return;
    ok = trocarPosteCoordenadaPoste(p);
  }, ctx);
  return ok;
}

export function removerSelecionados() {
  if (!S.projeto) return { postes: 0, trechos: 0 };
  const sel = S.editor.selecionados;
  const nums = new Set(), idxs = new Set();
  for (const k of sel) {
    if (k.startsWith("poste:")) nums.add(Number(k.slice(6)));
    else if (k.startsWith("trecho:")) idxs.add(Number(k.slice(7)));
  }
  const antesT = S.projeto.trechos.length;
  S.projeto.trechos = S.projeto.trechos.filter((t, i) =>
    !idxs.has(i) && !nums.has(t.origem) && !nums.has(t.destino));
  const antesP = S.projeto.postes.length;
  S.projeto.postes = S.projeto.postes.filter((p) => !nums.has(p.numero));
  revalidarEstruturas(S.projeto);
  return { postes: antesP - S.projeto.postes.length, trechos: antesT - S.projeto.trechos.length };
}

/* Move postes a partir de um snapshot-base (usado no arrasto ao vivo). */
export function moverPostesComBase(snapBase, numeros, dx, dy) {
  if (!S.projeto || !snapBase) return;
  restaurarEditavel(S.projeto, snapBase, true);
  const set = new Set(numeros);
  const deslocaAnot = (obj) => {
    if (Array.isArray(obj.anotacaoPos)) obj.anotacaoPos = [obj.anotacaoPos[0] + dx, obj.anotacaoPos[1] + dy];
    if (Array.isArray(obj.anotacaoOffset)) obj.anotacaoOffset = [obj.anotacaoOffset[0] + dx, obj.anotacaoOffset[1] + dy];
  };
  for (const p of S.projeto.postes) {
    if (set.has(p.numero)) {
      deslocaAnot(p);
      // Em Substituir, o bloco livre tem posicao propria: materializa o
      // removendo antes de mover o poste da coordenada (quando o instalando e
      // o da coordenada) para que o bloco livre nao seja arrastado junto.
      if (p.operacao === "Substituir" && !coordenadaPosteRemovida(p)
        && !(Array.isArray(p.blocoRemovidoPos) && p.blocoRemovidoPos.length === 2)) {
        const rem = posicaoPosteRemovido(p);
        if (rem) p.blocoRemovidoPos = [Math.round(rem[0] * 100) / 100, Math.round(rem[1] * 100) / 100];
      }
      p.x += dx; p.y += dy;
    }
  }
  const postesPorNum = new Map(S.projeto.postes.map((p) => [p.numero, p]));
  for (const t of S.projeto.trechos) {
    const tocaIni = set.has(t.origem), tocaFim = set.has(t.destino);
    if (!tocaIni && !tocaFim) continue;
    deslocaAnot(t);
    const posteIni = postesPorNum.get(t.origem), posteFim = postesPorNum.get(t.destino);
    const iniAcompanha = !posteIni || pontaTrechoAcompanhaCoordenada(t, posteIni);
    const fimAcompanha = !posteFim || pontaTrechoAcompanhaCoordenada(t, posteFim);
    if (tocaIni && t.inicio && iniAcompanha) t.inicio = [t.inicio[0] + dx, t.inicio[1] + dy];
    if (tocaFim && t.fim && fimAcompanha) t.fim = [t.fim[0] + dx, t.fim[1] + dy];
    recalcularMetragem(t);
  }
  sincronizarAncoragensBT(S.projeto);
  revalidarEstruturas(S.projeto);
}

/* Move postes/trechos por um deslocamento absoluto preservando o snapshot atual
   (usado pelo Mover numerico/coordenada). */
export function moverPostesDelta(numeros, dx, dy) {
  if (!S.projeto || !S.projeto.postes) return false;
  const lista = Array.from(new Set((numeros || []).map(Number).filter((n) => Number.isFinite(n))));
  if (!lista.length) return false;
  const ddx = Number(dx), ddy = Number(dy);
  if (!Number.isFinite(ddx) || !Number.isFinite(ddy) || Math.hypot(ddx, ddy) < 1e-9) return false;
  const snap = snapshotEditavel(S.projeto);
  moverPostesComBase(snap, lista, ddx, ddy);
  return true;
}

function dadosPoste(p) {
  return {
    numero: p.numero, x: p.x, y: p.y, rotacao: p.rotacao, operacao: p.operacao,
    tipo: p.tipo, material: p.material, altura: p.altura, esforco: p.esforco,
    observacao: p.observacao, encontradoNoDxf: p.encontradoNoDxf, semDados: p.semDados,
    blocoDxf: p.blocoDxf, escalaX: p.escalaX, escalaY: p.escalaY, baterramento: p.baterramento,
    baseVinculo: p.baseVinculo ? copiar(p.baseVinculo) : null,
    estruturasManter: copiar(p.estruturasManter || []),
    estruturasInstalar: copiar(p.estruturasInstalar || []),
    estruturasRemover: copiar(p.estruturasRemover || []),
    realocar: !!p.realocar, estruturasRealoca: copiar(p.estruturasRealoca || []),
    realocarRemover: !!p.realocarRemover, estruturasRealocarRemover: copiar(p.estruturasRealocarRemover || []),
    equipamentos: copiar(p.equipamentos || []),
    anguloExterno: p.anguloExterno, situacaoEstrutura: p.situacaoEstrutura,
    familiaEstrutura: p.familiaEstrutura, estruturaSugerida: p.estruturaSugerida,
    estruturaDeclarada: p.estruturaDeclarada, anotacaoPos: p.anotacaoPos ? copiar(p.anotacaoPos) : null,
    blocoRemovidoPos: p.blocoRemovidoPos ? copiar(p.blocoRemovidoPos) : null, ramais: p.ramais || "",
    guid: p.guid || "", anotacaoOriginal: !!p.anotacaoOriginal,
    escalaAnotacao: p.escalaAnotacao || 1,
    quantidadePostes: p.quantidadePostes,
    postesExtras: copiar(p.postesExtras || []),
    offsetPrincipal: p.offsetPrincipal ? copiar(p.offsetPrincipal) : null,
    extras: p.extras ? copiar(p.extras) : {},
  };
}
function dadosTrecho(t) {
  const d = {};
  for (const k of CAMPOS_T) d[k] = copiar(t[k]);
  return d;
}

export function copiarSelecao() {
  if (!S.projeto) return 0;
  const sel = S.editor.selecionados;
  const postes = [];
  for (const k of sel) {
    if (!k.startsWith("poste:")) continue;
    const p = acharPoste(Number(k.slice(6)));
    if (p) postes.push(p);
  }
  if (!postes.length) return 0;
  const anchor = [postes[0].x, postes[0].y];
  const nums = new Set(postes.map((p) => p.numero));
  const trechos = [];
  for (let i = 0; i < S.projeto.trechos.length; i++) {
    const t = S.projeto.trechos[i];
    const marcado = sel.has(chaveTrecho(i));
    if (!marcado && !(nums.has(t.origem) && nums.has(t.destino))) continue;
    if (!nums.has(t.origem) || !nums.has(t.destino)) continue;
    trechos.push(dadosTrecho(t));
  }
  S.editor.clipboard = {
    postes: postes.map((p) => ({ dados: dadosPoste(p), rx: p.x - anchor[0], ry: p.y - anchor[1] })),
    trechos,
  };
  return postes.length;
}

export function colarNaPosicao(mundo) {
  const clip = S.editor.clipboard;
  if (!S.projeto || !clip || !clip.postes?.length) return null;
  const mapa = new Map();
  const novosPostes = [];
  let num = proximoNumero();
  for (const item of clip.postes) {
    const d = copiar(item.dados);
    d.numero = num++;
    d.x = mundo[0] + item.rx; d.y = mundo[1] + item.ry;
    d.encontradoNoDxf = false; d.blocoDxf = ""; d.semDados = false;
    d.guid = ""; d.anotacaoOriginal = false; d.anotacaoPos = null; d.anotacaoBBox = null;
    const p = criarPoste(d);
    S.projeto.postes.push(p);
    mapa.set(item.dados.numero, p);
    novosPostes.push(p);
  }
  S.projeto.postes.sort((a, b) => a.numero - b.numero);
  const novosTrechos = [];
  for (const td of clip.trechos || []) {
    const a = mapa.get(td.origem), b = mapa.get(td.destino);
    if (!a || !b) continue;
    const d = copiar(td);
    d.origem = a.numero; d.destino = b.numero;
    d.inicio = [a.x, a.y]; d.fim = [b.x, b.y];
    d.distanciaGps = 0; d.distanciaTrena = 0;
    const comp = Math.hypot(b.x - a.x, b.y - a.y);
    d.metragem = Math.max(1, Math.round(comp));
    d.fonte = "EDITOR";
    d.guid = ""; d.anotacaoOriginal = false; d.anotacaoPos = null; d.anotacaoBBox = null;
    const t = criarTrecho(d);
    S.projeto.trechos.push(t);
    novosTrechos.push(t);
  }
  sincronizarAncoragensBT(S.projeto);
  revalidarEstruturas(S.projeto);
  return { postes: novosPostes, trechos: novosTrechos };
}

export function dividirTrecho(idx, mundo) {
  if (!S.projeto) return null;
  const t = S.projeto.trechos[idx];
  if (!t) return null;
  const pts = pontoTrecho(t);
  if (!pts) return null;
  const [a, b] = pts;
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  if (l2 < 1e-9) return null;
  let u = ((mundo[0] - a[0]) * dx + (mundo[1] - a[1]) * dy) / l2;
  u = Math.max(0.05, Math.min(0.95, u));
  const split = [a[0] + dx * u, a[1] + dy * u];
  const opPoste = { Instalando: "Instalar", Removendo: "Remover", Existente: "Manter", Substituindo: "Substituir" }[t.operacao] || "Instalar";
  const novo = criarPosteEditor(split[0], split[1], { operacao: opPoste });
  if (!novo) return null;
  const d2 = dadosTrecho(t);
  const comp = Math.hypot(dx, dy);
  const total = Number(t.metragem) || Math.max(1, Math.round(comp));
  d2.origem = novo.numero; d2.destino = t.destino;
  d2.inicio = [split[0], split[1]]; d2.fim = copiar(pts[1]);
  d2.fonte = t.fonte || "EDITOR";
  d2.metragem = Math.max(1, Math.round(total * (1 - u)));
  d2.guid = ""; d2.anotacaoOriginal = false; d2.anotacaoPos = null; d2.anotacaoBBox = null;
  const t2 = criarTrecho(d2);
  t.destino = novo.numero;
  t.fim = [split[0], split[1]];
  t.metragem = Math.max(1, Math.round(total * u));
  t.guid = ""; t.anotacaoOriginal = false;
  S.projeto.trechos.push(t2);
  sincronizarAncoragensBT(S.projeto);
  revalidarEstruturas(S.projeto);
  return { poste: novo, trechoIdx: S.projeto.trechos.length - 1, t2 };
}

function interseccaoSeg(a, b, c, d) {
  const rx = b[0] - a[0], ry = b[1] - a[1];
  const sx = d[0] - c[0], sy = d[1] - c[1];
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-10) return null;
  const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / den;
  const u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / den;
  if (t <= 1e-4 || t >= 1 - 1e-4 || u < -1e-4 || u > 1 + 1e-4) return null;
  return { t, u, p: [a[0] + t * rx, a[1] + t * ry] };
}

export function apararTrecho(idx, mundo) {
  if (!S.projeto) return false;
  const t = S.projeto.trechos[idx];
  if (!t) return false;
  const pts = pontoTrecho(t);
  if (!pts) return false;
  const [a, b] = pts;
  const pertoIni = Math.hypot(mundo[0] - a[0], mundo[1] - a[1]) <= Math.hypot(mundo[0] - b[0], mundo[1] - b[1]);
  let melhor = null;
  for (let j = 0; j < S.projeto.trechos.length; j++) {
    if (j === idx) continue;
    const p2 = pontoTrecho(S.projeto.trechos[j]);
    if (!p2) continue;
    const it = interseccaoSeg(a, b, p2[0], p2[1]);
    if (!it) continue;
    if (!melhor || (pertoIni ? it.t < melhor.t : it.t > melhor.t)) melhor = it;
  }
  if (!melhor) return false;
  if (pertoIni) { t.inicio = melhor.p; marcarPontaManual(t, "inicio"); }
  else { t.fim = melhor.p; marcarPontaManual(t, "fim"); }
  t.anotacaoOriginal = false;
  recalcularMetragem(t);
  return true;
}

export function estenderTrecho(idx, mundo) {
  if (!S.projeto) return false;
  const t = S.projeto.trechos[idx];
  if (!t) return false;
  const pts = pontoTrecho(t);
  if (!pts) return false;
  const [a, b] = pts;
  const pontaIni = Math.hypot(mundo[0] - a[0], mundo[1] - a[1]) <= Math.hypot(mundo[0] - b[0], mundo[1] - b[1]);
  const tip = pontaIni ? a : b;
  const base = pontaIni ? b : a;
  const len = Math.hypot(tip[0] - base[0], tip[1] - base[1]);
  if (len < 1e-9) return false;
  const dir = [(tip[0] - base[0]) / len, (tip[1] - base[1]) / len];
  let melhorS = Infinity, alvo = null;
  // intersecta outros trechos
  for (let j = 0; j < S.projeto.trechos.length; j++) {
    if (j === idx) continue;
    const p2 = pontoTrecho(S.projeto.trechos[j]);
    if (!p2) continue;
    const c = p2[0], d = p2[1];
    const sx = d[0] - c[0], sy = d[1] - c[1];
    const den = dir[0] * sy - dir[1] * sx;
    if (Math.abs(den) < 1e-10) continue;
    const qx = c[0] - tip[0], qy = c[1] - tip[1];
    const s = (qx * sy - qy * sx) / den;
    const u = (qx * dir[1] - qy * dir[0]) / den;
    if (s > 0.01 && s < melhorS && u >= -1e-4 && u <= 1 + 1e-4) {
      melhorS = s; alvo = [tip[0] + dir[0] * s, tip[1] + dir[1] * s];
    }
  }
  // postes a frente
  const excluir = new Set([t.origem, t.destino]);
  for (const p of S.projeto.postes) {
    if (excluir.has(p.numero)) continue;
    const vx = p.x - tip[0], vy = p.y - tip[1];
    const s = vx * dir[0] + vy * dir[1];
    if (s <= 0.01 || s >= melhorS) continue;
    const perp = Math.abs(vx * dir[1] - vy * dir[0]);
    if (perp <= 0.35) { melhorS = s; alvo = [p.x, p.y]; }
  }
  if (!alvo) return false;
  if (pontaIni) { t.inicio = alvo; marcarPontaManual(t, "inicio"); }
  else { t.fim = alvo; marcarPontaManual(t, "fim"); }
  t.anotacaoOriginal = false;
  recalcularMetragem(t);
  return true;
}

export function deslocarParalelo(dist, lado = 1) {
  if (!S.projeto || !dist) return 0;
  const sel = S.editor.selecionados;
  const idxs = [];
  for (const k of sel) if (k.startsWith("trecho:")) idxs.push(Number(k.slice(7)));
  let criados = 0;
  for (const idx of idxs) {
    const t = S.projeto.trechos[idx];
    if (!t) continue;
    const pts = pontoTrecho(t);
    if (!pts) continue;
    const dx = pts[1][0] - pts[0][0], dy = pts[1][1] - pts[0][1];
    const comp = Math.hypot(dx, dy);
    if (comp < 1e-9) continue;
    const nx = -(dy / comp) * dist * lado, ny = (dx / comp) * dist * lado;
    const d = dadosTrecho(t);
    d.inicio = [pts[0][0] + nx, pts[0][1] + ny];
    d.fim = [pts[1][0] + nx, pts[1][1] + ny];
    d.fonte = "EDITOR";
    d.guid = ""; d.anotacaoOriginal = false; d.anotacaoPos = null; d.anotacaoBBox = null;
    const copia = criarTrecho(d);
    // O offset cria um cabo paralelo com pontas proprias (MT ou BT): marca as
    // duas pontas como manuais para nao voltarem ao centro/ancora do poste.
    marcarPontaManual(copia, "ambas");
    S.projeto.trechos.push(copia);
    criados++;
  }
  if (criados) revalidarEstruturas(S.projeto);
  return criados;
}

export function entidadeVisivel(ent) {
  if (!ent) return false;
  const camada = String(ent.camada || "0");
  const up = camada.trim().toUpperCase();
  if (S.editor.layersOcultas && S.editor.layersOcultas.has(camada)) return false;
  const emEspacoLayout = !!(ent.espacoLayout || (S.editor && S.editor.espacoAtivo && S.editor.espacoAtivo !== "modelo"));
  if (emEspacoLayout) return true;
  const f = S.editor.filtros || {};
  // Camada 0: no DXF do eProject e' so lixo (chamadas/TIPO PG), mas em arquivos
  // CadSuite (XDATA CADSUITE) contem anotacoes reais (ex.: LD realocada retirada,
  // metragens e notas do projeto). Entidades vinculadas a poste/cabo sempre aparecem.
  const cadsuite = !!(S.projeto && S.projeto.temXdataCadsuite);
  if (f.anotacoes0 && camada.trim() === "0" && !ent.vinculoProjeto && !cadsuite) return false;
  if (f.pontoFoto && up === "PONTO FOTO") return false;
  if (f.redeUm && (up.startsWith("REDE U.M") || up.includes("USO MUTUO") || up.includes("USO MÚTUO"))) return false;
  if (f.textosMapa && up === "TEXTOS MAPA") return false;
  if (f.cercas && up === "CERCA") return false;
  if (f.simbolos && up === "SIMBOLOS") return false;
  if (f.trafos && up === "TRAFO") return false;
  if (f.arruamento && (ent.origemUsuario === "arruamento" || up === "ARRUAMENTO")) return false;
  return true;
}

function blocoOficial(p) {
  if (!p) return null;
  const resolvido = resolverBlocoPoste(p, p.operacao);
  if (resolvido && resolvido.prims && resolvido.prims.length) return resolvido;
  const nome = p.blocoCadsuite || "";
  return (S.projeto && S.projeto.blocosCadsuite && S.projeto.blocosCadsuite[nome]) || null;
}
function bboxRotacionado(bb, x, y, rotDeg) {
  const cx = (bb[0] + bb[2]) / 2, cy = (bb[1] + bb[3]) / 2;
  const hw = (bb[2] - bb[0]) / 2, hh = (bb[3] - bb[1]) / 2;
  const r = ((rotDeg || 0) * Math.PI) / 180;
  const cos = Math.cos(r), sin = Math.sin(r);
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const px = cx + sx * hw, py = cy + sy * hh;
    const wx = x + px * cos - py * sin, wy = y + px * sin + py * cos;
    if (wx < x1) x1 = wx; if (wy < y1) y1 = wy;
    if (wx > x2) x2 = wx; if (wy > y2) y2 = wy;
  }
  return { x1, y1, x2, y2 };
}
function bboxPrimsEnt(ent) {
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  const add = (a, b) => { if (a < x1) x1 = a; if (b < y1) y1 = b; if (a > x2) x2 = a; if (b > y2) y2 = b; };
  for (const pr of ent.prims || []) {
    if (pr.t === "poly") for (const q of pr.pts || []) add(q[0], q[1]);
    else if (pr.t === "circle") { add(pr.c[0] - pr.r, pr.c[1] - pr.r); add(pr.c[0] + pr.r, pr.c[1] + pr.r); }
    else if (pr.t === "viewport") { add(pr.x - pr.w / 2, pr.y - pr.h / 2); add(pr.x + pr.w / 2, pr.y + pr.h / 2); }
    else if (pr.t === "point") add(pr.p[0], pr.p[1]);
    else if (pr.t === "text") {
      const linhas = String(pr.txt || "").split(/\r?\n/);
      const w = Math.max(pr.h, Math.max(1, ...linhas.map((l) => l.length)) * pr.h * 0.6);
      add(pr.p[0], pr.p[1]); add(pr.p[0] + w, pr.p[1] + ((linhas.length - 1) * pr.h * 1.35 + pr.h));
    }
  }
  if (!Number.isFinite(x1)) return null;
  return { x1, y1, x2, y2 };
}
function areaIntersec(a, b) {
  const w = Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1);
  const h = Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1);
  return w > 0 && h > 0 ? w * h : 0;
}
function obstaculosAnotacao() {
  const lista = [];
  for (const p of S.projeto?.postes || []) {
    const bl = blocoOficial(p);
    const bb = (bl && bl.bbox) || [-2, -1.75, 2, 1.75];
    const r = bboxRotacionado(bb, p.x, p.y, p.rotacao || 0);
    lista.push({ x1: r.x1 - 0.3, y1: r.y1 - 0.3, x2: r.x2 + 0.3, y2: r.y2 + 0.3, poste: p.numero });
  }
  const addDesenho = (ents) => {
    for (const ent of ents || []) {
      // Anotacoes vinculadas (que serao reposicionadas) e o arruamento nao
      // sao obstaculos fixos.
      if (!ent || ent.vinculoProjeto || ent.origemUsuario === "arruamento") continue;
      if (!entidadeVisivel(ent)) continue;
      const bb = bboxPrimsEnt(ent);
      if (bb) lista.push(bb);
    }
  };
  addDesenho(S.projeto?.desenho || []);
  for (const bg of S.editor.desenhoExtra || []) addDesenho(bg.desenho || []);
  return lista;
}

/* Reposiciona as anotacoes automaticamente para nao sobrepor postes, cabos,
   outras anotacoes ou elementos do desenho de fundo. */
export function organizarAnotacoes() {
  if (!S.projeto) return 0;
  const obstaculos = obstaculosAnotacao();
  const colocadas = [];
  let total = 0;
  const caixaComFolga = (b, f = 0.35) => ({ x1: b.x1 - f, y1: b.y1 - f, x2: b.x2 + f, y2: b.y2 + f });
  const pontuar = (box, custoExtra, an = null, posteNum = null) => {
    let score = custoExtra;
    const cx = caixaComFolga(box, 0.2);
    for (const ob of obstaculos) {
      const a = areaIntersec(cx, ob);
      if (a > 0) score += a * 10 + 0.5;
    }
    for (const ob of colocadas) {
      const a = areaIntersec(cx, ob);
      if (a > 0) score += a * 60 + 8;
    }
    if (an) {
      const segs = [];
      if (an.guia) segs.push(an.guia);
      for (const seg of an.guiaConexoes || []) segs.push(seg);
      for (const seg of segs) {
        for (const ob of obstaculos) {
          if (ob.poste != null && ob.poste === posteNum) continue;
          if (segmentoAcertaCaixa(seg.x1, seg.y1, seg.x2, seg.y2, ob)) score += 14;
        }
        for (const ob of colocadas) {
          if (segmentoAcertaCaixa(seg.x1, seg.y1, seg.x2, seg.y2, ob)) score += 35;
        }
      }
    }
    return score;
  };
  const postes = S.projeto.postes.slice().sort((a, b) => (b.estruturasTodas?.().length || 0) - (a.estruturasTodas?.().length || 0));
  for (const p of postes) {
    const bl = blocoOficial(p);
    const bb = (bl && bl.bbox) || [-2, -1.75, 2, 1.75];
    const semiL = (bb[2] - bb[0]) / 2, semiA = (bb[3] - bb[1]) / 2;
    const rot = Number(p.rotacao) || 0;
    const ctxBase = { x: p.x, y: p.y, rotacao: rot, semiLargura: semiL, semiAltura: semiA };
    const defeito = anotacaoPoste(p, ctxBase);
    const defBBox = bboxAnotacao(defeito) || { x1: p.x, y1: p.y, x2: p.x, y2: p.y };
    const defC = defeito.centro || [(defBBox.x1 + defBBox.x2) / 2, (defBBox.y1 + defBBox.y2) / 2];
    const candidatos = [{ cx: defC[0], cy: defC[1], custoExtra: 0 }];
    const dists = [7, 10, 14, 19, 25];
    for (const dist of dists) {
      for (let k = 0; k < 12; k++) {
        const ang = ((rot + k * 30) * Math.PI) / 180;
        candidatos.push({ cx: p.x + Math.cos(ang) * dist, cy: p.y + Math.sin(ang) * dist, custoExtra: dist * 0.25 + k * 0.02 });
      }
    }
    let melhor = null, melhorScore = Infinity;
    for (const cand of candidatos) {
      const an = anotacaoPoste(p, { ...ctxBase, pos: [cand.cx, cand.cy] });
      const box = bboxAnotacao(an);
      if (!box) continue;
      const score = pontuar(box, cand.custoExtra, an, p.numero) + Math.hypot(cand.cx - p.x, cand.cy - p.y) * 0.08;
      if (score < melhorScore) { melhorScore = score; melhor = { box, centro: [cand.cx, cand.cy], custoExtra: cand.custoExtra }; }
    }
    if (melhor) {
      p.anotacaoPos = [Math.round(melhor.centro[0] * 100) / 100, Math.round(melhor.centro[1] * 100) / 100];
      p.anotacaoOriginal = false;
      colocadas.push(caixaComFolga(melhor.box));
      total++;
    }
  }
  // Cabos: evita sobreposicao entre anotacoes de cabo, de poste e demais
  // elementos. Cabos com anotacao original passam a usar a anotacao gerada
  // na posicao escolhida.
  const infoCabos = contextoAnotacoesCabos(S.projeto.trechos);
  for (let ti = 0; ti < S.projeto.trechos.length; ti++) {
    const t = S.projeto.trechos[ti];
    const pts = pontoTrecho(t);
    if (!pts) continue;
    const info = infoCabos.get(t) || { indice: 0, totalMt: 0, totalBt: 0, mostrarMetragem: true };
    const esc = Math.max(0.25, Math.min(4, Number(t.escalaAnotacao) || 1));
    const mk = (pos) => anotacaoCabo(t, {
      ini: pts[0], fim: pts[1], indice: info.indice, totalMt: info.totalMt, totalBt: info.totalBt,
      mostrarMetragem: info.mostrarMetragem, pos, escala: esc,
    });
    const padrao = mk(null);
    if (!padrao || !Array.isArray(padrao.ancora)) continue;
    const base = [padrao.ancora[0], padrao.ancora[1]];
    const dx = pts[1][0] - pts[0][0], dy = pts[1][1] - pts[0][1];
    const comp = Math.hypot(dx, dy) || 1;
    const tx = dx / comp, ty = dy / comp;
    const nx = t.rede === "MT" ? -ty : ty, ny = t.rede === "MT" ? tx : -tx;
    const inv = 1 / Math.SQRT2;
    const dirs = [
      [nx, ny], [-nx, -ny], [tx, ty], [-tx, -ty],
      [(nx + tx) * inv, (ny + ty) * inv], [(nx - tx) * inv, (ny - ty) * inv],
      [(-nx + tx) * inv, (-ny + ty) * inv], [(-nx - tx) * inv, (-ny - ty) * inv],
    ];
    const candidatos = [{ x: base[0], y: base[1], custoExtra: 0 }];
    for (const d of [3.5, 7, 11, 16, 23, 32]) {
      const dist = d * esc;
      for (const [ux, uy] of dirs) {
        candidatos.push({ x: base[0] + ux * dist, y: base[1] + uy * dist, custoExtra: dist * 0.22 });
      }
    }
    let melhor = null, melhorScore = Infinity;
    for (const cand of candidatos) {
      const an = mk([Math.round(cand.x * 100) / 100, Math.round(cand.y * 100) / 100]);
      if (!an) continue;
      const box = bboxAnotacaoCabo(an);
      if (!box) continue;
      const score = pontuar(box, cand.custoExtra, an, null) + Math.hypot(cand.x - base[0], cand.y - base[1]) * 0.05;
      if (score < melhorScore) { melhorScore = score; melhor = { box, pos: [cand.x, cand.y] }; }
    }
    if (melhor) {
      t.anotacaoPos = [Math.round(melhor.pos[0] * 100) / 100, Math.round(melhor.pos[1] * 100) / 100];
      t.anotacaoOriginal = false;
      colocadas.push(caixaComFolga(melhor.box));
      total++;
    }
  }
  return total;
}

export function listaLayers() {
  const mapa = new Map();
  const add = (lista) => {
    for (const e of lista || []) {
      const nome = String(e.camada || "0");
      if (!mapa.has(nome)) mapa.set(nome, { nome, total: 0, oculta: S.editor.layersOcultas.has(nome) });
      mapa.get(nome).total++;
    }
  };
  add(S.projeto?.desenho || []);
  for (const bg of S.editor.desenhoExtra || []) add(bg.desenho || []);
  return Array.from(mapa.values()).sort((a, b) => a.nome.localeCompare(b.nome));
}

export { chavePoste, chaveTrecho };


/* ------------------------------------------------------------ MTEXT livre -- */
/* Runs ACI (cor parcial): [{t, aci|null}]; null quando nao ha cor parcial. */
export function normalizarRunsTexto(runs) {
  if (!Array.isArray(runs) || !runs.length) return null;
  const out = [];
  for (const r of runs) {
    if (!r || r.t == null || String(r.t) === "") continue;
    const n = r.aci != null ? Number(r.aci) : null;
    const aci = Number.isFinite(n) && n >= 1 && n <= 255 ? Math.round(n) : null;
    const last = out[out.length - 1];
    if (last && last.aci === aci) last.t += String(r.t);
    else out.push({ t: String(r.t), aci });
  }
  if (!out.length) return null;
  return out.some((r) => r.aci != null) ? out : null;
}
export function adicionarTextoEditor(dados) {
  if (!S.projeto) return null;
  if (!Array.isArray(S.projeto.textos)) S.projeto.textos = [];
  const cCor = normalizarCor({ aci: Number(dados.cor) || 7, rgb: dados.rgb, trueColor: dados.trueColor });
  const t = {
    id: "T" + Date.now().toString(36) + Math.floor(Math.random() * 1000),
    x: Number(dados.x) || 0, y: Number(dados.y) || 0,
    rot: Number(dados.rot) || 0, h: Number(dados.h) > 0 ? Number(dados.h) : 2.5,
    cor: cCor.aci, rgb: cCor.rgb, trueColor: cCor.trueColor,
    texto: String(dados.texto || ""), runs: normalizarRunsTexto(dados.runs), layer: "TEXTOS",
    estilo: normalizarEstilo(dados.estilo),
    halign: dados.halign != null ? normalizarHalign(dados.halign) : "center",
    valign: dados.valign != null ? normalizarValign(dados.valign) : "middle",
    largura: Number(dados.largura) > 0 ? Number(dados.largura) : 0,
  };
  S.projeto.textos.push(t);
  return t;
}
export function atualizarTextoEditor(idx, dados) {
  if (!S.projeto || !Array.isArray(S.projeto.textos)) return null;
  const t = S.projeto.textos[idx];
  if (!t) return null;
  if (dados.x != null) t.x = Number(dados.x);
  if (dados.y != null) t.y = Number(dados.y);
  if (dados.rot != null) t.rot = Number(dados.rot) || 0;
  if (dados.h != null && Number(dados.h) > 0) t.h = Number(dados.h);
  if (dados.cor != null || dados.rgb !== undefined || dados.trueColor !== undefined) {
    const c = normalizarCor({ aci: dados.cor != null ? dados.cor : t.cor, rgb: dados.rgb !== undefined ? dados.rgb : t.rgb, trueColor: dados.trueColor !== undefined ? dados.trueColor : t.trueColor });
    t.cor = c.aci; t.rgb = c.rgb; t.trueColor = c.trueColor;
  }
  if (dados.texto != null) t.texto = String(dados.texto);
  if (dados.runs !== undefined) t.runs = normalizarRunsTexto(dados.runs);
  if (dados.estilo != null) t.estilo = normalizarEstilo(dados.estilo);
  if (dados.halign != null) t.halign = normalizarHalign(dados.halign);
  if (dados.valign != null) t.valign = normalizarValign(dados.valign);
  if (dados.largura != null) { const l = Number(dados.largura); t.largura = Number.isFinite(l) && l > 0 ? l : 0; }
  return t;
}
export function removerTextoEditor(idx) {
  if (!S.projeto || !Array.isArray(S.projeto.textos)) return false;
  if (idx == null || idx < 0 || idx >= S.projeto.textos.length) return false;
  S.projeto.textos.splice(idx, 1);
  return true;
}

/* ------------------------------------------------- desenho livre (CAD) ---- */
let seqDesenhoUsuario = 0;
const r4 = (v) => Math.round((Number(v) || 0) * 10000) / 10000;
function aciDesenho(cor) {
  const c = Number(cor);
  return Number.isFinite(c) && c >= 1 && c <= 255 ? Math.round(c) : 7;
}
function idEntidadeUsuario() {
  seqDesenhoUsuario++;
  return "U" + Date.now().toString(36) + "-" + seqDesenhoUsuario;
}
function primPolyUsuario(pts, fechada, cor) {
  return {
    t: "poly",
    pts: pts.map((p) => [r4(p[0]), r4(p[1])]),
    closed: !!fechada, fill: false, ...parametrosCor(cor), lt: "CONTINUOUS", ltS: 1,
  };
}
function entidadeUsuario(tipo, prims) {
  return {
    tipo, camada: "DESENHO", bloco: "", insercao: null,
    usuario: true, origemUsuario: "desenho", uid: idEntidadeUsuario(), prims,
  };
}
export function criarEntidadeLinha(a, b, cor = 7) {
  return entidadeUsuario("LINE", [primPolyUsuario([a, b], false, cor)]);
}
export function criarEntidadePolilinha(pts, fechada, cor = 7) {
  return entidadeUsuario("LWPOLYLINE", [primPolyUsuario(pts, fechada, cor)]);
}
export function criarEntidadeRetangulo(a, b, cor = 7) {
  const x1 = Math.min(a[0], b[0]), x2 = Math.max(a[0], b[0]);
  const y1 = Math.min(a[1], b[1]), y2 = Math.max(a[1], b[1]);
  return entidadeUsuario("LWPOLYLINE", [primPolyUsuario(
    [[x1, y1], [x2, y1], [x2, y2], [x1, y2]], true, cor
  )]);
}
export function criarEntidadeCirculo(centro, raio, cor = 7) {
  const r = Math.max(0.01, r4(raio));
  return entidadeUsuario("CIRCLE", [{
    t: "circle", c: [r4(centro[0]), r4(centro[1])], r,
    fill: false, ...parametrosCor(cor), lt: "CONTINUOUS", ltS: 1,
  }]);
}
export function pontosArco(centro, raio, a0, a1) {
  const c = [Number(centro[0]) || 0, Number(centro[1]) || 0];
  const r = Math.max(0.01, Number(raio) || 0.01);
  let ini = ((Number(a0) || 0) % 360 + 360) % 360;
  let fim = ((Number(a1) || 0) % 360 + 360) % 360;
  let sweep = fim - ini;
  if (sweep <= 0.0001) sweep += 360;
  const passos = Math.max(8, Math.min(96, Math.ceil(sweep / 5)));
  const pts = [];
  for (let i = 0; i <= passos; i++) {
    const ang = ((ini + sweep * (i / passos)) * Math.PI) / 180;
    pts.push([c[0] + Math.cos(ang) * r, c[1] + Math.sin(ang) * r]);
  }
  return pts;
}
export function criarEntidadeArco(centro, raio, a0, a1, cor = 7) {
  const r = Math.max(0.01, r4(raio));
  const pts = pontosArco(centro, r, a0, a1);
  return entidadeUsuario("ARC", [primPolyUsuario(pts, false, cor)]);
}
export function adicionarEntidadeDesenho(ent) {
  if (!S.projeto || !ent) return null;
  if (!Array.isArray(S.projeto.desenho)) S.projeto.desenho = [];
  S.projeto.desenho.push(ent);
  S.projeto._desenhoRev = (S.projeto._desenhoRev || 0) + 1;
  return ent;
}

/* Seta de deslocamento do poste (LWPOLYLINE com haste + ponta em V) e o
   MTEXT vermelho da metragem. Ficam no desenho do usuario para acompanhar
   selecao, undo/redo, JSON e exportacao DXF. */
export function criarEntidadeSetaDeslocamento(inicio, fim, opts = {}) {
  const prims = criarPrimsSetaDeslocamento(inicio, fim, opts);
  if (!prims.length) return null;
  const ent = entidadeUsuario("LWPOLYLINE", prims);
  ent.camada = "DESENHO";
  ent.origemUsuario = "deslocamentoPoste";
  if (opts.meta && typeof opts.meta === "object") ent.deslocamentoPoste = Object.assign({}, opts.meta);
  return ent;
}
export function criarEntidadeMtextDeslocamento(passo, opts = {}) {
  const pr = criarPrimTextoDeslocamento(passo, opts);
  if (!pr) return null;
  const ent = entidadeUsuario("MTEXT", [pr]);
  ent.camada = "DESENHO";
  ent.origemUsuario = "deslocamentoPoste";
  if (opts.meta && typeof opts.meta === "object") ent.deslocamentoPoste = Object.assign({}, opts.meta);
  return ent;
}

/* Desloca somente o bloco livre (instalando ou removendo) de um poste em
   Substituir pelas direcoes informadas e cria, para cada direcao, uma seta e
   um MTEXT com a metragem em vermelho (ACI 1). */
export function deslocarBlocoLivrePoste(numero, papel, direcoes, ctx) {
  if (!S.projeto) return null;
  let resultado = null;
  executar(`Deslocar poste P${numero}`, () => {
    const p = S.projeto.postes.find((q) => q && q.numero === Number(numero));
    if (!p || p.operacao !== "Substituir") return;
    const papelNorm = papel === "instalado" ? "instalado" : "removido";
    const pos0 = papelNorm === "instalado" ? posicaoPosteInstalado(p) : posicaoPosteRemovido(p);
    if (!pos0) return;
    const calc = calcularDeslocamentoPorDirecoes(pos0, direcoes);
    if (!calc.ok || !calc.passos.length) return;
    if (!definirPosicaoBlocoLivre(p, papelNorm, calc.fim[0], calc.fim[1])) return;
    if (!Array.isArray(S.projeto.desenho)) S.projeto.desenho = [];
    const criadas = [];
    for (const passo of calc.passos) {
      const meta = {
        numero: p.numero, papel: papelNorm, indice: passo.indice,
        direcao: passo.direcao, distancia: passo.distancia, angulo: passo.angulo,
      };
      const seta = criarEntidadeSetaDeslocamento(passo.inicio, passo.fim, { cor: 1, meta });
      const texto = criarEntidadeMtextDeslocamento(passo, { cor: 1, meta });
      if (seta) { S.projeto.desenho.push(seta); criadas.push(seta); }
      if (texto) { S.projeto.desenho.push(texto); criadas.push(texto); }
    }
    S.projeto._desenhoRev = (S.projeto._desenhoRev || 0) + 1;
    resultado = {
      posteNumero: p.numero, posteId: p.id, papel: papelNorm,
      pos0: pos0.slice(), posFim: calc.fim.slice(), delta: calc.delta.slice(),
      passos: calc.passos.slice(), entidades: criadas,
    };
  }, ctx);
  return resultado;
}

/* ------------------------------------------------- arruamento editavel ---- */
export function criarEntidadeArruamento(pts, cor = 7) {
  const ent = entidadeUsuario("LWPOLYLINE", [primPolyUsuario(pts, true, cor)]);
  ent.camada = "ARRUAMENTO";
  ent.origemUsuario = "arruamento";
  return ent;
}
export function criarTextoArruamento(nm) {
  const pr = {
    t: "text", txt: String(nm && nm.texto || ""),
    p: [r4(nm && nm.x), r4(nm && nm.y)],
    h: Number(nm && nm.h) > 0 ? Number(nm.h) : 2.5,
    rot: Number(nm && nm.rot) || 0,
    halign: "center", valign: "middle", style: "CADSUITE",
    ...parametrosCor(8),
  };
  return {
    tipo: "MTEXT", camada: "ARRUAMENTO", bloco: "", insercao: null,
    usuario: true, origemUsuario: "arruamento", uid: idEntidadeUsuario(), prims: [pr],
  };
}
/* Substitui as entidades do arruamento em projeto.desenho. Deve rodar dentro
   de uma transacao do editor para desfazer/refazer funcionarem. */
export function substituirEntidadesArruamento(arruamento) {
  if (!S.projeto) return 0;
  const atuais = S.projeto.desenho || [];
  const restantes = atuais.filter((e) => !(e && e.origemUsuario === "arruamento"));
  const novas = [];
  for (const pts of (arruamento && arruamento.polylines) || []) {
    if (!pts || pts.length < 3) continue;
    novas.push(criarEntidadeArruamento(pts));
  }
  for (const nm of (arruamento && arruamento.nomes) || []) {
    if (!nm || !String(nm.texto || "").trim()) continue;
    novas.push(criarTextoArruamento(nm));
  }
  S.projeto.desenho = restantes.concat(novas);
  S.projeto._desenhoRev = (S.projeto._desenhoRev || 0) + 1;
  return novas.length;
}

/* ------------------------------------------------- TRIM (contorno) -------- */
function pontoEmPoligonoXy(x, y, poly) {
  let dentro = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
    if (((yi > y) !== (yj > y)) && (x < ((xj - xi) * (y - yi)) / ((yj - yi) || 1e-12) + xi)) dentro = !dentro;
  }
  return dentro;
}
function interseccoesSegmentoBorda(p, q, poly) {
  const out = [];
  const rx = q[0] - p[0], ry = q[1] - p[1];
  const rl2 = rx * rx + ry * ry;
  if (rl2 < 1e-18) return out;
  const add = (t) => { if (t > 1e-9 && t < 1 - 1e-9) out.push(t); };
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const sx = b[0] - a[0], sy = b[1] - a[1];
    const den = rx * sy - ry * sx;
    const qpx = a[0] - p[0], qpy = a[1] - p[1];
    if (Math.abs(den) > 1e-12) {
      const t = (qpx * sy - qpy * sx) / den;
      const u = (qpx * ry - qpy * rx) / den;
      if (t > -1e-9 && t < 1 + 1e-9 && u > -1e-9 && u < 1 + 1e-9) add(t);
    } else if (Math.abs(qpx * ry - qpy * rx) < 1e-9) {
      // Colinear: as pontas da borda tambem quebram o segmento.
      add(((a[0] - p[0]) * rx + (a[1] - p[1]) * ry) / rl2);
      add(((b[0] - p[0]) * rx + (b[1] - p[1]) * ry) / rl2);
    }
  }
  return out;
}
/* Extrai os poligonos fechados (polilinhas fechadas e circulos) usados como
   contornos de corte do TRIM. */
export function poligonosDeCorte(cortes) {
  const out = [];
  for (const ent of cortes || []) {
    if (!ent || !Array.isArray(ent.prims)) continue;
    for (const pr of ent.prims) {
      if (!pr) continue;
      if (pr.t === "poly" && pr.closed && Array.isArray(pr.pts) && pr.pts.length >= 3) {
        out.push(pr.pts.map((q) => [q[0], q[1]]));
      } else if (pr.t === "circle" && Number(pr.r) > 0) {
        const pts = [];
        const n = 48;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          pts.push([pr.c[0] + Math.cos(a) * pr.r, pr.c[1] + Math.sin(a) * pr.r]);
        }
        out.push(pts);
      }
    }
  }
  return out;
}
/* Apara a entidade removendo os trechos das polilinhas que ficam dentro dos
   poligonos de corte. Retorna { ent, alterada, removida }; nao muta a original
   (o historico guarda referencias, entao a entidade nova substitui a antiga). */
export function apararEntidadeComPoligonos(ent, poligonos) {
  const polys = (poligonos || []).filter((p) => p && p.length >= 3);
  if (!ent || !Array.isArray(ent.prims) || !polys.length) return { ent, alterada: false, removida: false };
  const rr = (v) => Math.round(v * 10000) / 10000;
  const novosPrims = [];
  let alterada = false;
  for (const pr of ent.prims) {
    if (!pr || pr.t !== "poly" || !Array.isArray(pr.pts) || pr.pts.length < 2) {
      novosPrims.push(clonarDados(pr));
      continue;
    }
    const pts = pr.pts;
    const totalSeg = pr.closed && pts.length > 2 ? pts.length : pts.length - 1;
    const saidas = [];
    let corrente = [];
    let mudouPrim = false;
    const fecharCorrente = () => { if (corrente.length >= 2) saidas.push(corrente); corrente = []; };
    for (let i = 0; i < totalSeg; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length];
      const ts = [0, 1];
      for (const poly of polys) {
        for (const t of interseccoesSegmentoBorda(p, q, poly)) ts.push(t);
      }
      ts.sort((a, b) => a - b);
      const uniq = [];
      for (const t of ts) { if (!uniq.length || Math.abs(t - uniq[uniq.length - 1]) > 1e-9) uniq.push(t); }
      for (let k = 0; k + 1 < uniq.length; k++) {
        const t0 = uniq[k], t1 = uniq[k + 1];
        if (t1 - t0 < 1e-9) continue;
        const a = [p[0] + (q[0] - p[0]) * t0, p[1] + (q[1] - p[1]) * t0];
        const b = [p[0] + (q[0] - p[0]) * t1, p[1] + (q[1] - p[1]) * t1];
        const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        if (polys.some((poly) => pontoEmPoligonoXy(m[0], m[1], poly))) {
          mudouPrim = true;
          fecharCorrente();
          continue;
        }
        if (!corrente.length) corrente = [a, b];
        else {
          const ult = corrente[corrente.length - 1];
          if (Math.hypot(ult[0] - a[0], ult[1] - a[1]) <= 1e-7) corrente.push(b);
          else { fecharCorrente(); corrente = [a, b]; }
        }
      }
    }
    fecharCorrente();
    if (!mudouPrim) { novosPrims.push(clonarDados(pr)); continue; }
    alterada = true;
    for (const seg of saidas) {
      const np = clonarDados(pr);
      np.pts = seg.map(([x, y]) => [rr(x), rr(y)]);
      np.closed = false;
      novosPrims.push(np);
    }
  }
  if (!alterada) return { ent, alterada: false, removida: false };
  const nova = clonarDados(ent);
  nova.prims = novosPrims;
  return { ent: nova, alterada: true, removida: novosPrims.length === 0 };
}
