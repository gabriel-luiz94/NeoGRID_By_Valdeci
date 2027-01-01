/* Analise/reconciliacao eProject -> CadSuite (porte de core/analyzer.py,
   core/models.py, core/structures.py e core/sessao.py). */

import BLOCOS_CADSUITE from "./blocos-template.js";
import { ehCamadaRede } from "./dxf.js";
import { resolverBlocoPoste, mapaBlocosEfetivo } from "./blocos-usuario.js";
import { sincronizarAncoragensBT, pontosTrechoProjeto } from "./ancoragem.js";
import { serializarBaseCapturada, baseCapturadaDeJson } from "./base-capturada.js";
import { normalizarPostesExtras, posicoesPostes, quantidadePostesDe, offsetPrincipalDe } from "./postes.js";
import {
  descricaoFinal, sugerirEstruturas, apontarDivergencias,
} from "./catalogo.js";

/* Entidades que o Pre-processador substitui pelo padrao CadSuite (postes,
   anotacoes e rede): o visualizador desenha o resto do DXF como esta. */
function camadaGerenciada(e) {
  if (!e) return false;
  const camada = e.camada, tipo = e.tipo || "";
  const up = String(camada || "").trim().toUpperCase();
  const b = String(e.bloco || "").toUpperCase();
  const papel = String(e.papel || "").toUpperCase();
  const elem = String(e.elemento || "").toUpperCase();
  if (e.vinculoProjeto) return false; // anotacao/cabo/poste mapeado: mantem o desenho original
  if (tipo === "INSERT" && (b.startsWith("POSTE") || b.startsWith("CS_") || papel === "POSTE")) return true;
  if (papel === "PONTO_POSTE") return true;
  if (up === "TEXTOS EXISTENTES" || up === "TEXTOS A IMPLANTAR" || up === "TEXTOS A REMOVER") return true;
  if (up === "POSTE_INSTALANDO" || up === "POSTE_EXISTENTE" || up === "POSTE_REMOVENDO" || up === "POSTE_REALOCANDO") {
    if (papel === "PR" || papel === "ATR") return false; // acessorios do poste
    if (up === "POSTE_REALOCANDO" && ["ANOTACAO", "BOLHA", "GUIA", "LINHA", "DIVISOR", "PONTO"].includes(papel)) return false;
    return true;
  }
  if (ehCamadaRede(camada) && !up.includes("U.M") && !up.includes("USO MUTUO")) {
    if (papel === "CABO" && !(tipo === "LINE" && elem === "VAO")) return false;
    return true;
  }
  return false;
}

export function normalizarTipoPoste(tipo, material = "") {
  const t = String(tipo || "").trim().toUpperCase();
  const m = String(material || "").trim().toUpperCase();
  if (t.includes("FIBRA") || m.includes("FIBRA") || t === "FV" || t === "FLY") return "Fibra";
  if (t.includes("CIRCULAR") || t === "R" || t === "CIRC") return "Circular";
  return "DT";
}
export function sufixoTipo(tipo) {
  return tipo === "Circular" ? "R" : tipo === "Fibra" ? "FV" : "D";
}
export function tipoBloco(tipo) {
  return tipo === "Circular" ? "R" : tipo === "Fibra" ? "FV" : "DT";
}
export function blocoPoste(p, operacao) {
  const op = operacao || p.operacao;
  const bl = resolverBlocoPoste(p, op);
  if (bl && bl.nome) return bl.nome;
  const suf = op === "Manter" ? "E" : op === "Remover" ? "R" : "I";
  return `POSTE_${tipoBloco(p.tipo)}_${suf}`;
}
export function normalizarOperacaoPoste(txt) {
  const t = String(txt || "").trim().toUpperCase();
  if (t.includes("SUBSTITU")) return "Substituir";
  if (t.includes("REMOV")) return "Remover";
  if (t.includes("MANTER") || t.includes("EXIST")) return "Manter";
  return "Instalar";
}
export function normalizarOperacaoCabo(txt) {
  const t = String(txt || "").trim().toUpperCase();
  if (t.includes("REALOC")) return "Realocando";
  if (t.includes("SUBSTITU")) return "Substituindo";
  if (t.includes("REMOV")) return "Removendo";
  if (t.includes("MANTER") || t.includes("EXIST")) return "Existente";
  return "Instalando";
}

export function criarPoste(d) {
  const p = {
    numero: d.numero, x: d.x || 0, y: d.y || 0, rotacao: d.rotacao || 0,
    operacao: d.operacao || "Instalar", tipo: d.tipo || "DT", material: d.material || "",
    altura: d.altura || 12, esforco: d.esforco || "", observacao: d.observacao || "",
    encontradoNoDxf: !!d.encontradoNoDxf, semDados: !!d.semDados,
    blocoDxf: d.blocoDxf || "", escalaX: d.escalaX || 1, escalaY: d.escalaY || 1,
    baterramento: d.baterramento || "", baseVinculo: d.baseVinculo || null, anotacaoPos: d.anotacaoPos || null,
    anotacaoBBox: Array.isArray(d.anotacaoBBox) ? d.anotacaoBBox.slice() : null,
    blocoRemovidoPos: d.blocoRemovidoPos || null, ramais: d.ramais || "",
    guid: d.guid || "", anotacaoOriginal: !!d.anotacaoOriginal, anotacaoOffset: d.anotacaoOffset || null,
    escalaAnotacao: Number(d.escalaAnotacao) > 0 ? Math.max(0.25, Math.min(4, Number(d.escalaAnotacao))) : 1,
    quantidadePostes: d.quantidadePostes, postesExtras: d.postesExtras,
    offsetPrincipal: d.offsetPrincipal && typeof d.offsetPrincipal === "object" ? { ...d.offsetPrincipal } : undefined,
    estruturasManter: d.estruturasManter || [], estruturasInstalar: d.estruturasInstalar || [],
    estruturasRemover: d.estruturasRemover || [],
    realocar: !!d.realocar, estruturasRealoca: d.estruturasRealoca || [],
    realocarRemover: !!d.realocarRemover, estruturasRealocarRemover: d.estruturasRealocarRemover || [],
    equipamentos: d.equipamentos || [],
    anguloExterno: null, situacaoEstrutura: "", familiaEstrutura: "",
    estruturaSugerida: "", estruturaDeclarada: "",
    extras: d.extras && typeof d.extras === "object" ? d.extras : {},
  };
  normalizarPostesExtras(p, d.quantidadePostes);
  Object.defineProperty(p, "id", { get() { return "P" + this.numero; }, enumerable: true });
  Object.defineProperty(p, "esforcoTxt", { get() { return String(this.esforco || "").trim() || "600"; }, enumerable: true });
  Object.defineProperty(p, "codigoDescricao", {
    get() { return `${this.altura || 12}${this.esforcoTxt}${sufixoTipo(this.tipo)}`; }, enumerable: true,
  });
  Object.defineProperty(p, "blocoCadsuite", {
    get() { return blocoPoste(this, this.operacao); }, enumerable: true,
  });
  Object.defineProperty(p, "blocoRemovidoCadsuite", {
    get() { return this.operacao === "Substituir" ? blocoPoste(this, "Remover") : ""; }, enumerable: true,
  });
  p.estruturasTodas = function () {
    const vistas = [];
    for (const lista of [this.estruturasManter, this.estruturasInstalar, this.estruturasRemover]) {
      for (const e of lista || []) {
        const t = String(e || "").trim();
        if (t && !vistas.includes(t)) vistas.push(t);
      }
    }
    return vistas;
  };
  p.resumoEstruturas = function () {
    const partes = [];
    if (this.estruturasManter.length) partes.push("M: " + this.estruturasManter.join(", "));
    if (this.estruturasInstalar.length) partes.push("I: " + this.estruturasInstalar.join(", "));
    if (this.estruturasRemover.length) partes.push("R: " + this.estruturasRemover.join(", "));
    if ((this.estruturasRealoca || []).length) partes.push("Realocar: " + this.estruturasRealoca.join(", "));
    if ((this.estruturasRealocarRemover || []).length) partes.push("Realocar retirar: " + this.estruturasRealocarRemover.join(", "));
    return partes.join(" | ");
  };
  return p;
}

export function criarTrecho(d) {
  const t = {
    rede: d.rede || "MT", origem: d.origem, destino: d.destino,
    operacao: d.operacao || "Instalando", condutor: d.condutor || "",
    fases: d.fases || "", condutorRemover: d.condutorRemover || "",
    fasesRemover: d.fasesRemover || "", metragem: d.metragem ?? null,
    metragemRemover: d.metragemRemover ?? null, textoOriginal: d.textoOriginal || "",
    distanciaGps: d.distanciaGps || 0, distanciaTrena: d.distanciaTrena || 0,
    fonte: d.fonte || "", inicio: d.inicio || null, fim: d.fim || null,
    descricao: d.descricao || "", descricaoRemover: d.descricaoRemover || "",
    mapeamento: d.mapeamento || "", mapeamentoRemover: d.mapeamentoRemover || "",
    avisoCondutor: d.avisoCondutor || "", guid: d.guid || "", anotacaoOriginal: !!d.anotacaoOriginal,
    anotacaoPos: d.anotacaoPos || null, anotacaoOffset: d.anotacaoOffset || null,
    anotacaoBBox: Array.isArray(d.anotacaoBBox) ? d.anotacaoBBox.slice() : null,
    escalaAnotacao: Number(d.escalaAnotacao) > 0 ? Math.max(0.25, Math.min(4, Number(d.escalaAnotacao))) : 1,
    extras: d.extras && typeof d.extras === "object" ? d.extras : {},
  };
  Object.defineProperty(t, "id", {
    get() { return `${this.rede}:P${this.origem}-P${this.destino}`; }, enumerable: true,
  });
  return t;
}

function distancia(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }
function chaveCabo(rede, a, b, op) {
  return `${String(rede).toUpperCase()}:${Math.min(a, b)}:${Math.max(a, b)}:${op}`;
}
function normalizarEstruturasB(lista) {
  let alt = 0;
  for (let i = 0; i < lista.length; i++) {
    const t = String(lista[i] || "").trim();
    if (/^B[1-4]$/i.test(t)) { lista[i] = t.toUpperCase() + "-MT"; alt++; }
  }
  return alt;
}

function criarProjetoBase(campos = {}) {
  return {
    postes: campos.postes || [], trechos: campos.trechos || [], problemas: campos.problemas || [], avisos: campos.avisos || [],
    temXdataCadsuite: !!campos.temXdataCadsuite,
    abas: campos.abas || [],
    utmZona: campos.utmZona ?? null,
    hemisferio: campos.hemisferio || "S",
    geo: campos.geo || null,
    blocosOriginais: campos.blocosOriginais || {},
    blocosDesenho: campos.blocosDesenho || {},
    ltDefs: campos.ltDefs || {},
    camadasOrigem: campos.camadasOrigem || {},
    estilosOrigem: campos.estilosOrigem || {},
    blocosCadsuite: campos.blocosCadsuite || mapaBlocosEfetivo(),
    textos: campos.textos || [],
    layouts: campos.layouts || [],
    desenho: campos.desenho || [],
    origemDxf: campos.origemDxf || "",
    origemXlsx: campos.origemXlsx || "",
    arruamento: campos.arruamento || null,
    baseCapturada: campos.baseCapturada || null,
    imagensGeo: campos.imagensGeo || [],
    adicionarProblema(categoria, severidade, referencia, mensagem) {
      this.problemas.push({ categoria, severidade, referencia, mensagem });
    },
    poste(numero) { return this.postes.find((p) => p.numero === numero) || null; },
    trechoPorId(id) {
      const alvo = String(id || "").toUpperCase();
      return this.trechos.find((t) => t.id.toUpperCase() === alvo) || null;
    },
    contagemProblemas() {
      const c = { erro: 0, aviso: 0, info: 0 };
      for (const p of this.problemas) c[p.severidade] = (c[p.severidade] || 0) + 1;
      return c;
    },
  };
}

export function analisar({ dxf = null, xlsx = null, opcoes = {} } = {}) {
  const op = {
    reconciliar: opcoes.reconciliar !== false,
    sugerirEstruturas: opcoes.sugerirEstruturas !== false,
    usarAnotacaoOriginal: !!opcoes.usarAnotacaoOriginal,
    toleranciaPoste: Number(opcoes.toleranciaPoste) || 5.0,
  };
  const projeto = criarProjetoBase({
    temXdataCadsuite: !!(dxf && dxf.temXdataCadsuite),
    abas: xlsx ? [...xlsx.abas] : [],
    utmZona: xlsx ? xlsx.utmZona : null,
    hemisferio: xlsx ? xlsx.hemisferio : "S",
    geo: xlsx && xlsx.utmZona ? {
      zona: Number(xlsx.utmZona), hemisferio: xlsx.hemisferio || "S",
      escala: 1, rotacao: 0, baseLocalX: 0, baseLocalY: 0, baseUtmX: 0, baseUtmY: 0,
    } : null,
    blocosOriginais: dxf ? { ...(dxf.blocosGeometria || {}) } : {},
    blocosDesenho: dxf ? clonarDados(dxf.blocosDesenho || {}) : {},
    ltDefs: dxf ? { ...(dxf.ltDefs || {}) } : {},
    camadasOrigem: dxf ? { ...(dxf.camadasOrigem || {}) } : {},
    estilosOrigem: dxf ? { ...(dxf.estilosOrigem || {}) } : {},
    blocosCadsuite: mapaBlocosEfetivo(),
    desenho: dxf ? (dxf.desenho || []).filter((e) => !camadaGerenciada(e)) : [],
    origemDxf: dxf && dxf.caminho ? dxf.caminho : "",
    origemXlsx: xlsx && xlsx.caminho ? xlsx.caminho : "",
  });

  if (xlsx) {
    for (const falta of xlsx.faltando || []) {
      projeto.adicionarProblema("aba_ausente", "aviso", falta, "Aba/estrutura esperada não encontrada no XLSX: " + falta);
    }
    if (xlsx.redesSemDados && xlsx.redesSemDados.length) {
      const ex = xlsx.redesSemDados.slice(0, 6).join(", ") + (xlsx.redesSemDados.length > 6 ? "..." : "");
      projeto.adicionarProblema("rede_sem_dados", "aviso", "XLSX",
        `${xlsx.redesSemDados.length} linha(s) de rede sem operação/condutor no XLSX ignorada(s): ${ex}`);
    }
  }
  if (dxf) {
    for (const av of dxf.avisos || []) projeto.avisos.push(av);
    if (dxf.cabosDxfSemPoste) {
      projeto.adicionarProblema("cabo_dxf_sem_poste", "erro", "DXF",
        `${dxf.cabosDxfSemPoste} cabo(s) no DXF sem poste localizado na ponta (ignorado(s)).`);
    }
    if (dxf.cabosUmIgnorados) {
      projeto.adicionarProblema("cabo_uso_mutuo", "info", "DXF",
        `${dxf.cabosUmIgnorados} entidade(s) 'REDE U.M' (uso mútuo) ignorada(s).`);
    }
  }

  /* ------------------------------- postes -------------------------------- */
  const postes = [];
  const blocos = dxf ? dxf.blocos || [] : [];
  const porNumeroBloco = new Map();
  for (const b of blocos) if (b.numero > 0 && !porNumeroBloco.has(b.numero)) porNumeroBloco.set(b.numero, b);

  if (xlsx) {
    for (const row of xlsx.postes || []) {
      const p = criarPoste({
        numero: row.numero, x: row.x, y: row.y, operacao: row.operacao,
        tipo: normalizarTipoPoste(row.tipo, row.material), material: row.material,
        altura: row.altura, esforco: row.esforco, observacao: row.observacao,
        semDados: row.semDados,
      });
      postes.push(p);
    }
    for (const e of xlsx.estruturas || []) {
      const p = postes.find((q) => q.numero === e.numero);
      if (!p) continue;
      const opn = String(e.operacao || "").trim().toUpperCase();
      if (opn.includes("INSTAL")) p.estruturasInstalar.push(e.estrutura);
      else if (opn.includes("REMOV")) p.estruturasRemover.push(e.estrutura);
      else p.estruturasManter.push(e.estrutura);
    }
    for (const eq of xlsx.equipamentos || []) {
      const p = postes.find((q) => q.numero === eq.numero);
      if (p) p.equipamentos.push(eq);
    }
  }
  if (!postes.length && blocos.length) {
    const vistos = new Set();
    for (const b of blocos) {
      if (b.numero <= 0 || vistos.has(b.numero)) continue;
      vistos.add(b.numero);
      postes.push(criarPoste({
        numero: b.numero, x: b.x, y: b.y, rotacao: b.rotacao,
        operacao: normalizarOperacaoPoste(b.operacao), tipo: normalizarTipoPoste(b.tipo),
        altura: b.altura || 12, esforco: b.esforco || "600",
        estruturasManter: b.estruturasManter || [], estruturasInstalar: b.estruturasInstalar || [],
        estruturasRemover: b.estruturasRemover || [],
        realocar: !!b.realocar, estruturasRealoca: b.estruturasRealoca || [],
        realocarRemover: !!b.realocarRemover, estruturasRealocarRemover: b.estruturasRealocarRemover || [],
        baterramento: b.baterramento || "", ramais: b.ramais || "",
        encontradoNoDxf: true, blocoDxf: b.nome,
        escalaX: b.escalaX, escalaY: b.escalaY, guid: b.guid, anotacaoOriginal: b.anotacaoOriginal,
        anotacaoPos: b.anotacaoPos || null, anotacaoBBox: b.anotacaoBBox || null,
        escalaAnotacao: b.escalaAnotacao || 1,
        quantidadePostes: b.quantidadePostes, postesExtras: b.postesExtras,
        offsetPrincipal: b.offsetPrincipal,
        extras: b.extras && typeof b.extras === "object" ? b.extras : {},
      }));
    }
    postes.sort((a, b) => a.numero - b.numero);
    projeto.adicionarProblema("postes_do_dxf", "info", "DXF",
      `${postes.length} poste(s) lido(s) dos blocos do DXF (sem XLSX).`);
  }

  if (dxf && blocos.length) {
    const semTipo = new Set(dxf.pontosSemTipo || []);
    for (const p of postes) {
      let b = porNumeroBloco.get(p.numero);
      if (b) {
        p.x = b.x; p.y = b.y; p.rotacao = b.rotacao;
        p.encontradoNoDxf = true; p.blocoDxf = b.nome;
        p.escalaX = b.escalaX; p.escalaY = b.escalaY;
        if (b.quantidadePostes != null || Array.isArray(b.postesExtras) || b.offsetPrincipal) {
          p.quantidadePostes = b.quantidadePostes;
          p.postesExtras = Array.isArray(b.postesExtras) ? b.postesExtras.map((x) => Object.assign({}, x)) : undefined;
          p.offsetPrincipal = b.offsetPrincipal && typeof b.offsetPrincipal === "object" ? { ...b.offsetPrincipal } : undefined;
          normalizarPostesExtras(p, b.quantidadePostes);
        }
        p.guid = b.guid || ""; p.anotacaoOriginal = !!b.anotacaoOriginal;
        p.anotacaoPos = b.anotacaoPos || null;
        p.anotacaoBBox = Array.isArray(b.anotacaoBBox) ? b.anotacaoBBox.slice() : p.anotacaoBBox;
        if (b.escalaAnotacao) p.escalaAnotacao = b.escalaAnotacao;
        p.realocar = !!b.realocar; p.estruturasRealoca = (b.estruturasRealoca || []).slice();
        p.realocarRemover = !!b.realocarRemover; p.estruturasRealocarRemover = (b.estruturasRealocarRemover || []).slice();
        if (p.semDados) {
          p.operacao = normalizarOperacaoPoste(b.operacao);
          if (b.tipo) p.tipo = normalizarTipoPoste(b.tipo);
          if (b.altura) p.altura = b.altura;
          if (b.esforco) p.esforco = b.esforco;
        }
        if (!p.estruturasTodas().length) {
          p.estruturasManter = (b.estruturasManter || []).slice();
          p.estruturasInstalar = (b.estruturasInstalar || []).slice();
          p.estruturasRemover = (b.estruturasRemover || []).slice();
        }
        if (!String(p.baterramento || "").trim() && b.baterramento) p.baterramento = b.baterramento;
        if (!String(p.ramais || "").trim() && b.ramais) p.ramais = b.ramais;
        if (b.extras && b.extras.estruturas && Object.keys(b.extras.estruturas).length) {
          if (!p.extras || typeof p.extras !== "object") p.extras = {};
          p.extras.estruturas = Object.assign({}, p.extras.estruturas || {}, b.extras.estruturas);
        }
      } else if (p.x !== 0 || p.y !== 0) {
        let melhor = null, melhorD = op.toleranciaPoste;
        for (const cand of blocos) {
          const d = Math.hypot(cand.x - p.x, cand.y - p.y);
          if (d < melhorD) { melhorD = d; melhor = cand; }
        }
        if (melhor) {
          p.x = melhor.x; p.y = melhor.y; p.rotacao = melhor.rotacao;
          p.encontradoNoDxf = true; p.blocoDxf = melhor.nome;
          p.escalaX = melhor.escalaX; p.escalaY = melhor.escalaY;
          if (melhor.quantidadePostes != null || Array.isArray(melhor.postesExtras) || melhor.offsetPrincipal) {
            p.quantidadePostes = melhor.quantidadePostes;
            p.postesExtras = Array.isArray(melhor.postesExtras) ? melhor.postesExtras.map((x) => Object.assign({}, x)) : undefined;
            p.offsetPrincipal = melhor.offsetPrincipal && typeof melhor.offsetPrincipal === "object" ? { ...melhor.offsetPrincipal } : undefined;
            normalizarPostesExtras(p, melhor.quantidadePostes);
          }
          p.guid = melhor.guid || ""; p.anotacaoOriginal = !!melhor.anotacaoOriginal;
          p.anotacaoPos = melhor.anotacaoPos || null;
          p.anotacaoBBox = Array.isArray(melhor.anotacaoBBox) ? melhor.anotacaoBBox.slice() : p.anotacaoBBox;
          if (melhor.escalaAnotacao) p.escalaAnotacao = melhor.escalaAnotacao;
          p.realocar = !!melhor.realocar; p.estruturasRealoca = (melhor.estruturasRealoca || []).slice();
          p.realocarRemover = !!melhor.realocarRemover; p.estruturasRealocarRemover = (melhor.estruturasRealocarRemover || []).slice();
          if (!p.estruturasTodas().length) {
            p.estruturasManter = (melhor.estruturasManter || []).slice();
            p.estruturasInstalar = (melhor.estruturasInstalar || []).slice();
            p.estruturasRemover = (melhor.estruturasRemover || []).slice();
          }
          if (!String(p.baterramento || "").trim() && melhor.baterramento) p.baterramento = melhor.baterramento;
          if (!String(p.ramais || "").trim() && melhor.ramais) p.ramais = melhor.ramais;
          if (melhor.extras && melhor.extras.estruturas && Object.keys(melhor.extras.estruturas).length) {
            if (!p.extras || typeof p.extras !== "object") p.extras = {};
            p.extras.estruturas = Object.assign({}, p.extras.estruturas || {}, melhor.extras.estruturas);
          }
        }
      }
      if (semTipo.has(p.numero)) {
        projeto.adicionarProblema("poste_tipo_nao_identificado", "aviso", p.id,
          `Ponto ${p.id} sem tipo de poste no eProject (TIPO PG NAO IDENTIFICADO); usando padrão 12m/600 daN. Edite o poste na visualização se necessário.`);
      } else if (!p.encontradoNoDxf) {
        projeto.adicionarProblema("poste_sem_bloco_dxf", "aviso", p.id,
          `Poste ${p.id} não localizado no DXF (usando coordenadas do XLSX).`);
      }
    }
    if (xlsx && (xlsx.postes || []).length) {
      const nums = new Set(postes.filter((p) => p.encontradoNoDxf).map((p) => p.numero));
      const sobrando = blocos.filter((b) => !nums.has(b.numero)).length;
      if (sobrando > 0) {
        projeto.adicionarProblema("bloco_dxf_sem_poste", "info", "DXF",
          `${sobrando} bloco(s) de poste no DXF sem correspondência no XLSX.`);
      }
    }
  }

  let alteradasB = 0;
  for (const p of postes) {
    if (!p.altura || p.altura <= 0) p.altura = 12;
    if (!String(p.esforco || "").trim()) p.esforco = "600";
    if (p.semDados) {
      projeto.adicionarProblema("poste_sem_dados", "info", p.id,
        `Ponto ${p.id} sem dados de poste no XLSX; usando padrão 12m/600 daN.`);
    }
    for (const lista of [p.estruturasManter, p.estruturasInstalar, p.estruturasRemover, p.estruturasRealoca, p.estruturasRealocarRemover]) {
      alteradasB += normalizarEstruturasB(lista);
    }
    if (!p.estruturasTodas().length) {
      projeto.adicionarProblema("poste_sem_estrutura", "info", p.id,
        `Poste ${p.id} sem estrutura informada no XLSX.`);
    }
  }
  if (alteradasB) projeto.avisos.push(`${alteradasB} estrutura(s) B (curta) normalizada(s) como -MT.`);
  projeto.postes = postes.sort((a, b) => a.numero - b.numero);

  /* ------------------------------- trechos ------------------------------- */
  const posNum = new Map(projeto.postes.map((p) => [p.numero, p]));
  const trechos = [];
  const cabosDxf = dxf ? dxf.cabos || [] : [];
  const usadosDxf = new Set();
  const linhasXlsx = xlsx ? xlsx.redes || [] : [];

  for (const linha of linhasXlsx) {
    const a = posNum.get(linha.origem), b = posNum.get(linha.destino);
    if (!a || !b) {
      projeto.adicionarProblema("rede_poste_ausente", "erro", `${linha.rede}:P${linha.origem}-P${linha.destino}`,
        `Trecho ${linha.rede} P${linha.origem}-P${linha.destino} cita poste inexistente na planilha Postes.`);
      continue;
    }
    const t = criarTrecho({
      rede: linha.rede, origem: linha.origem, destino: linha.destino, operacao: linha.operacao,
      condutor: linha.condutor, fases: linha.fases,
      condutorRemover: linha.condutorRemover, fasesRemover: linha.fasesRemover,
      distanciaGps: linha.distanciaGps, distanciaTrena: linha.distanciaTrena,
    });
    if (t.operacao === "Removendo" && !t.condutor && t.condutorRemover) {
      t.condutor = t.condutorRemover; t.fases = t.fasesRemover;
      t.condutorRemover = ""; t.fasesRemover = "";
    }
    const chave = chaveCabo(t.rede, t.origem, t.destino, t.operacao);
    let idxMatch = -1;
    for (let i = 0; i < cabosDxf.length; i++) {
      if (usadosDxf.has(i)) continue;
      const c = cabosDxf[i];
      if (c.orfao || c.origem <= 0 || c.destino <= 0) continue;
      if (chaveCabo(c.rede, c.origem, c.destino, c.operacao) === chave) { idxMatch = i; break; }
    }
    if (idxMatch >= 0) {
      usadosDxf.add(idxMatch);
      const c = cabosDxf[idxMatch];
      t.fonte = "XLSX+DXF"; t.textoOriginal = c.texto;
      if (String(t.rede || "").toUpperCase() === "BT") {
        t.inicio = c.inicio; t.fim = c.fim;
      } else {
        // No eProject a polilinha MT do DXF pode vir deslocada do simbolo do
        // poste (ex.: 3 m ao lado). No NeoGrid/NeoCad a MT sempre liga no
        // centro dos postes, como no cabo criado pelo editor.
        t.inicio = [a.x, a.y]; t.fim = [b.x, b.y];
      }
      t.guid = c.guid || ""; t.anotacaoOriginal = !!c.anotacaoOriginal;
      t.anotacaoPos = c.anotacaoPos || null;
      t.anotacaoBBox = Array.isArray(c.anotacaoBBox) ? c.anotacaoBBox.slice() : t.anotacaoBBox;
      if (c.escalaAnotacao) t.escalaAnotacao = c.escalaAnotacao;
      if (!t.condutor && c.condutor) { t.condutor = c.condutor; t.fases = t.fases || c.fases; }
      if (!t.condutorRemover && c.condutorRemover) {
        t.condutorRemover = c.condutorRemover; t.fasesRemover = t.fasesRemover || c.fasesRemover;
      }
      if (t.distanciaTrena > 0) t.metragem = Math.floor(t.distanciaTrena + 0.5);
      else if (c.metragem) t.metragem = c.metragem;
      else if (t.distanciaGps > 0) t.metragem = Math.floor(t.distanciaGps + 0.5);
      if (!t.metragemRemover && c.metragemRemover) t.metragemRemover = c.metragemRemover;
    } else {
      t.fonte = "XLSX";
      t.inicio = [a.x, a.y]; t.fim = [b.x, b.y];
      if (t.distanciaTrena > 0) t.metragem = Math.floor(t.distanciaTrena + 0.5);
      else if (t.distanciaGps > 0) t.metragem = Math.floor(t.distanciaGps + 0.5);
      if (cabosDxf.length && op.reconciliar) {
        projeto.adicionarProblema("rede_xlsx_sem_dxf", "info", t.id,
          `Trecho ${t.id} do XLSX sem cabo correspondente no DXF (usando centros dos postes).`);
      }
    }
    if (!t.metragem) t.metragem = Math.max(1, Math.floor(distancia(t.inicio, t.fim) + 0.5));
    trechos.push(t);
  }

  if (cabosDxf.length) {
    for (let i = 0; i < cabosDxf.length; i++) {
      if (usadosDxf.has(i)) continue;
      const c = cabosDxf[i];
      if (c.orfao || c.origem <= 0 || c.destino <= 0) continue;
      const a = posNum.get(c.origem), b = posNum.get(c.destino);
      if (!a || !b) continue;
      const ehBt = String(c.rede || "").toUpperCase() === "BT";
      const t = criarTrecho({
        rede: c.rede, origem: c.origem, destino: c.destino, operacao: c.operacao,
        condutor: c.condutor, fases: c.fases,
        condutorRemover: c.condutorRemover, fasesRemover: c.fasesRemover,
        textoOriginal: c.texto, fonte: "DXF",
        inicio: ehBt ? c.inicio : [a.x, a.y], fim: ehBt ? c.fim : [b.x, b.y],
        metragem: c.metragem,
        metragemRemover: c.metragemRemover || null,
        guid: c.guid, anotacaoOriginal: c.anotacaoOriginal, anotacaoPos: c.anotacaoPos || null,
        anotacaoBBox: c.anotacaoBBox || null, escalaAnotacao: c.escalaAnotacao || 1,
      });
      if (t.operacao === "Removendo" && !t.condutor && t.condutorRemover) {
        t.condutor = t.condutorRemover; t.fases = t.fasesRemover;
        t.condutorRemover = ""; t.fasesRemover = "";
      }
      if (!t.metragem) t.metragem = Math.max(1, Math.floor(distancia(t.inicio, t.fim) + 0.5));
      if (linhasXlsx.length && op.reconciliar) {
        projeto.adicionarProblema("rede_dxf_sem_xlsx", "aviso", t.id,
          `Cabo ${t.id} encontrado apenas no DXF (${c.texto || c.condutor}); importado do DXF.`);
      }
      trechos.push(t);
    }
  }

  const semEquiv = new Map();
  for (const t of trechos) {
    if (op.usarAnotacaoOriginal) {
      t.descricao = String(t.condutor || "").trim();
      t.mapeamento = "original";
    } else {
      const r = descricaoFinal(t.condutor, t.rede, t.fases);
      t.descricao = r.descricao; t.mapeamento = r.mapeamento; t.avisoCondutor = r.aviso || "";
    }
    if (t.condutorRemover) {
      if (op.usarAnotacaoOriginal) {
        t.descricaoRemover = String(t.condutorRemover).trim();
        t.mapeamentoRemover = "original";
      } else {
        const r = descricaoFinal(t.condutorRemover, t.rede, t.fasesRemover);
        t.descricaoRemover = r.descricao; t.mapeamentoRemover = r.mapeamento;
      }
    }
    if (!String(t.condutor || "").trim()) {
      projeto.adicionarProblema("cabo_sem_condutor", "erro", t.id,
        `Trecho ${t.id} sem tipo de condutor (XLSX/DXF).`);
      t.descricao = String(t.textoOriginal || "").trim() || "SEM CONDUTOR";
      t.mapeamento = "original";
    } else if (t.mapeamento === "original" && !op.usarAnotacaoOriginal) {
      const k = `${t.rede} ${String(t.condutor).toUpperCase()}`;
      if (!semEquiv.has(k)) semEquiv.set(k, []);
      semEquiv.get(k).push(t.id);
    }
    if (t.condutorRemover && t.mapeamentoRemover === "original" && !op.usarAnotacaoOriginal) {
      const k = `${t.rede} ${String(t.condutorRemover).toUpperCase()}`;
      if (!semEquiv.has(k)) semEquiv.set(k, []);
      semEquiv.get(k).push(t.id);
    }
  }
  for (const [k, ids] of Array.from(semEquiv.entries()).sort()) {
    const [rede, cond] = k.split(" ");
    projeto.adicionarProblema("condutor_sem_equivalencia", "info", `${rede} ${cond}`,
      `Condutor '${cond}' (${rede}) sem equivalência exata no catálogo CadSuite em ${ids.length} trecho(s); mantida a anotação original. Você pode editar a descrição na visualização.`);
  }
  projeto.trechos = trechos;
  sincronizarAncoragensBT(projeto);

  if (op.sugerirEstruturas) {
    sugerirEstruturas(projeto);
    apontarDivergencias(projeto);
  }
  return projeto;
}

export function revalidarEstruturas(projeto) {
  projeto.problemas = projeto.problemas.filter((p) => p.categoria !== "estrutura_divergente");
  sugerirEstruturas(projeto);
  apontarDivergencias(projeto);
}

/* Snapshot do estado editavel (postes/trechos) para Undo/Redo e copias. */
const CAMPOS_POSTE = ["numero", "x", "y", "rotacao", "operacao", "tipo", "material", "altura", "esforco",
  "observacao", "encontradoNoDxf", "semDados", "blocoDxf", "escalaX", "escalaY", "baterramento",
  "estruturasManter", "estruturasInstalar", "estruturasRemover", "equipamentos", "anguloExterno",
  "realocar", "estruturasRealoca", "realocarRemover", "estruturasRealocarRemover",
  "situacaoEstrutura", "familiaEstrutura", "estruturaSugerida", "estruturaDeclarada", "anotacaoPos",
  "blocoRemovidoPos", "ramais", "guid", "anotacaoOriginal", "anotacaoOffset", "escalaAnotacao", "anotacaoBBox",
  "quantidadePostes", "postesExtras", "offsetPrincipal", "extras"];
const CAMPOS_TRECHO = ["rede", "origem", "destino", "operacao", "condutor", "fases", "condutorRemover",
  "fasesRemover", "metragem", "metragemRemover", "textoOriginal", "distanciaGps", "distanciaTrena",
  "fonte", "inicio", "fim", "descricao", "descricaoRemover", "mapeamento", "mapeamentoRemover", "avisoCondutor",
  "guid", "anotacaoOriginal", "anotacaoPos", "anotacaoOffset", "escalaAnotacao", "anotacaoBBox", "extras"];

/* Clonagem leve para snapshots: substitui JSON.parse(JSON.stringify(...)) por
   copia recursiva de arrays/objetos simples, bem mais barata em edicoes frequentes.
   Arrays/objetos sao independentes do historico; primitivas sao copiadas por valor. */
export function clonarDados(v) {
  if (v == null || typeof v !== "object") return v;
  if (Array.isArray(v)) {
    const out = new Array(v.length);
    for (let i = 0; i < v.length; i++) out[i] = clonarDados(v[i]);
    return out;
  }
  const out = {};
  for (const k in v) {
    if (Object.prototype.hasOwnProperty.call(v, k)) out[k] = clonarDados(v[k]);
  }
  return out;
}

function copiarValor(v) {
  if (v === null || typeof v !== "object") return v;
  if (Array.isArray(v)) {
    let primitivo = true;
    for (let i = 0; i < v.length; i++) {
      const x = v[i];
      if (x !== null && typeof x === "object") { primitivo = false; break; }
    }
    // Arrays de strings/numeros (estruturas, fases, coordenadas) sao copiados
    // com slice(), sem a recursao de clonarDados.
    if (primitivo) return v.slice();
  }
  return clonarDados(v);
}
function copiarCampos(d) {
  const o = {};
  for (const k in d) {
    if (Object.prototype.hasOwnProperty.call(d, k)) o[k] = copiarValor(d[k]);
  }
  return o;
}

function igualValor(a, b) {
  if (a === b) return true;
  if (a == null || b == null) return false;
  if (typeof a !== "object" || typeof b !== "object") return Number.isNaN(a) && Number.isNaN(b);
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!igualValor(a[i], b[i])) return false;
    return true;
  }
  const ka = Object.keys(a), kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  for (const k of ka) {
    if (!Object.prototype.hasOwnProperty.call(b, k) || !igualValor(a[k], b[k])) return false;
  }
  return true;
}

/* Compara dois snapshots sem serializar tudo em JSON. Mantem a semantica do
   antigo snapChave: ignora o desenho base importado do DXF e compara apenas as
   entidades criadas/editadas no editor. */
export function snapshotsIguais(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  if (a.desenhoRev !== b.desenhoRev) return false;
  if (!igualValor(a.textos, b.textos)) return false;
  if (!igualValor(a.postes, b.postes)) return false;
  if (!igualValor(a.trechos, b.trechos)) return false;
  const ba = a.baseCapturada || null, bb = b.baseCapturada || null;
  if (!!ba !== !!bb) return false;
  if (ba && bb && (ba.ref !== bb.ref || !igualValor(ba.transform, bb.transform) || !igualValor(ba.pares, bb.pares))) return false;
  const da = a.desenho || [], db = b.desenho || [];
  const ua = [], ub = [];
  for (const e of da) if (e && (e.usuario || e.layoutRef)) ua.push(e);
  for (const e of db) if (e && (e.usuario || e.layoutRef)) ub.push(e);
  if (ua.length !== ub.length) return false;
  for (let i = 0; i < ua.length; i++) if (!igualValor(ua[i], ub[i])) return false;
  return true;
}

export function snapshotEditavel(projeto) {
  return {
    textos: clonarDados(projeto.textos || []),
    desenho: (projeto.desenho || []).slice(),
    desenhoRev: projeto._desenhoRev || 0,
    // Referencia (sem clonar): cada geracao cria um novo objeto de arruamento,
    // entao desfazer/refazer restaura a versao anterior sem custo de copia.
    arruamento: projeto.arruamento || null,
    // Base capturada: mantem a referencia dos dados (imutaveis) e clona apenas
    // a transformacao e os pares, que mudam no Mover base/Atribuir poste.
    baseCapturada: projeto.baseCapturada ? {
      ref: projeto.baseCapturada,
      transform: { ...(projeto.baseCapturada.transform || {}) },
      pares: clonarDados(projeto.baseCapturada.pares || []),
    } : null,
    imagensGeo: (projeto.imagensGeo || []).map((im) => Object.assign({}, im, { transform: im && im.transform ? { ...im.transform } : null })),
    postes: projeto.postes.map((p) => {
      const o = {};
      for (const k of CAMPOS_POSTE) o[k] = copiarValor(p[k]);
      o.baseVinculo = p.baseVinculo ? clonarDados(p.baseVinculo) : null;
      return o;
    }),
    trechos: projeto.trechos.map((t) => {
      const o = {};
      for (const k of CAMPOS_TRECHO) o[k] = copiarValor(t[k]);
      return o;
    }),
  };
}

export function restaurarEditavel(projeto, snap, semRevalidar) {
  if (!projeto || !snap) return;
  projeto.postes = (snap.postes || []).map((d) => criarPoste(copiarCampos(d)));
  projeto.trechos = (snap.trechos || []).map((d) => criarTrecho(copiarCampos(d)));
  projeto.textos = clonarDados(snap.textos || []);
  if (Array.isArray(snap.desenho)) projeto.desenho = snap.desenho.slice();
  projeto._desenhoRev = snap.desenhoRev || 0;
  projeto.arruamento = snap.arruamento || null;
  if (snap.baseCapturada && snap.baseCapturada.ref) {
    const base = snap.baseCapturada.ref;
    base.transform = { ...(base.transform || {}), ...(snap.baseCapturada.transform || {}) };
    base.pares = clonarDados(snap.baseCapturada.pares || []);
    base.rev = (Number(base.rev) || 0) + 1;
    projeto.baseCapturada = base;
  } else if (!snap.baseCapturada) {
    projeto.baseCapturada = null;
  }
  if (Array.isArray(snap.imagensGeo)) {
    projeto.imagensGeo = snap.imagensGeo.map((im) => Object.assign({}, im, { transform: im && im.transform ? { ...im.transform } : null }));
  }
  if (!semRevalidar) revalidarEstruturas(projeto);
}

export function resumo(projeto) {
  const cont = projeto.contagemProblemas();
  return {
    postes: projeto.postes.length,
    postesNoDxf: projeto.postes.filter((p) => p.encontradoNoDxf).length,
    trechos: projeto.trechos.length,
    trechosMt: projeto.trechos.filter((t) => t.rede === "MT").length,
    trechosBt: projeto.trechos.filter((t) => t.rede === "BT").length,
    originais: projeto.trechos.filter((t) => t.mapeamento === "original").length,
    convertidos: projeto.trechos.filter((t) => t.mapeamento === "exato").length,
    erros: cont.erro || 0,
    avisos: (cont.aviso || 0) + projeto.avisos.length,
    infos: cont.info || 0,
  };
}

function listaComConteudo(v) {
  return Array.isArray(v) && v.some((x) => x != null && String(x).trim() !== "");
}

/* Indicadores do projeto para o rodapé do app:
   - extensão total (soma das metragens dos trechos, com fallback geométrico);
   - postes projetados (Instalar/Substituir);
   - postes alterados (Remover, ou existentes com estruturas instalando/removendo/realocando);
   - postes sem alteração (existentes/Manter sem instalação/remoção/realocação de estrutura). */
export function resumoStatusProjeto(projeto) {
  const postes = Array.isArray(projeto && projeto.postes) ? projeto.postes : [];
  const trechos = Array.isArray(projeto && projeto.trechos) ? projeto.trechos : [];
  let extensaoM = 0;
  for (const t of trechos) {
    if (!t) continue;
    const m = Number(t.metragem);
    if (Number.isFinite(m) && m > 0) { extensaoM += m; continue; }
    const pts = pontosTrechoProjeto(t, projeto);
    if (!pts) continue;
    const d = Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]);
    if (Number.isFinite(d) && d > 0) extensaoM += d;
  }
  let postesProjetados = 0, postesAlterados = 0, postesSemAlteracao = 0;
  for (const p of postes) {
    if (!p) continue;
    const op = normalizarOperacaoPoste(p.operacao);
    if (op === "Instalar" || op === "Substituir") { postesProjetados++; continue; }
    if (op === "Remover") { postesAlterados++; continue; }
    const alteraEstrutura = listaComConteudo(p.estruturasInstalar)
      || listaComConteudo(p.estruturasRemover)
      || listaComConteudo(p.estruturasRealoca)
      || listaComConteudo(p.estruturasRealocarRemover)
      || !!p.realocar || !!p.realocarRemover;
    if (alteraEstrutura) postesAlterados++;
    else postesSemAlteracao++;
  }
  return {
    extensaoM,
    postesProjetados,
    postesAlterados,
    postesSemAlteracao,
    totalPostes: postes.length,
  };
}

export function projetoParaJson(projeto) {
  sincronizarAncoragensBT(projeto);
  return {
    schema: "neogrid-projeto-v1",
    origemDxf: projeto.origemDxf, origemXlsx: projeto.origemXlsx,
    utmZona: projeto.utmZona, utmHemisferio: projeto.hemisferio,
    geo: projeto.geo || null,
    baseCapturada: serializarBaseCapturada(projeto.baseCapturada),
    abas: projeto.abas, resumo: resumo(projeto), avisos: projeto.avisos,
    postes: projeto.postes.map((p) => ({
      id: p.id, numero: p.numero, x: p.x, y: p.y, rotacao: p.rotacao,
      operacao: p.operacao, tipo: p.tipo, material: p.material, altura: p.altura,
      esforco: p.esforcoTxt, codigo: p.codigoDescricao, observacao: p.observacao,
      encontradoNoDxf: p.encontradoNoDxf, semDados: !!p.semDados,
      blocoDxf: p.blocoDxf, blocoCadsuite: p.blocoCadsuite,
      escalaX: p.escalaX || 1, escalaY: p.escalaY || 1,
      estruturasManter: p.estruturasManter,
      estruturasInstalar: p.estruturasInstalar, estruturasRemover: p.estruturasRemover,
      realocar: !!p.realocar, estruturasRealoca: p.estruturasRealoca || [],
      realocarRemover: !!p.realocarRemover, estruturasRealocarRemover: p.estruturasRealocarRemover || [],
      estruturaSugerida: p.estruturaSugerida, situacaoEstrutura: p.situacaoEstrutura,
      familiaEstrutura: p.familiaEstrutura || "", estruturaDeclarada: p.estruturaDeclarada || "",
      anguloExterno: p.anguloExterno, baterramento: p.baterramento || "",
      baseVinculo: p.baseVinculo || null, ramais: p.ramais || "",
      equipamentos: p.equipamentos || [],
      anotacaoPos: p.anotacaoPos || null, anotacaoOffset: p.anotacaoOffset || null,
      anotacaoBBox: p.anotacaoBBox || null, blocoRemovidoPos: p.blocoRemovidoPos || null,
      escalaAnotacao: p.escalaAnotacao || 1,
      quantidadePostes: quantidadePostesDe(p),
      postesExtras: posicoesPostes(p).slice(1).map((pos) => ({ rot: pos.rot, dx: pos.dx, dy: pos.dy })),
      offsetPrincipal: offsetPrincipalDe(p),
      guid: p.guid || "", anotacaoOriginal: !!p.anotacaoOriginal,
      extras: p.extras && typeof p.extras === "object" ? clonarDados(p.extras) : {},
    })),
    trechos: projeto.trechos.map((t) => ({
      id: t.id, rede: t.rede, origem: t.origem, destino: t.destino,
      operacao: t.operacao, condutor: t.condutor, fases: t.fases,
      condutorRemover: t.condutorRemover, fasesRemover: t.fasesRemover || "",
      metragem: t.metragem, metragemRemover: t.metragemRemover,
      textoOriginal: t.textoOriginal, distanciaGps: t.distanciaGps || 0,
      distanciaTrena: t.distanciaTrena || 0, fonte: t.fonte,
      inicio: t.inicio, fim: t.fim, descricao: t.descricao,
      descricaoRemover: t.descricaoRemover, mapeamento: t.mapeamento,
      mapeamentoRemover: t.mapeamentoRemover || "", avisoCondutor: t.avisoCondutor || "",
      escalaAnotacao: t.escalaAnotacao || 1,
      guid: t.guid || "", anotacaoOriginal: !!t.anotacaoOriginal,
      anotacaoPos: t.anotacaoPos || null, anotacaoOffset: t.anotacaoOffset || null,
      anotacaoBBox: t.anotacaoBBox || null,
      extras: t.extras && typeof t.extras === "object" ? clonarDados(t.extras) : {},
    })),
    textos: clonarDados(projeto.textos || []),
    camadasOrigem: clonarDados(projeto.camadasOrigem || {}),
    estilosOrigem: clonarDados(projeto.estilosOrigem || {}),
    ltDefs: clonarDados(projeto.ltDefs || {}),
    // Definicoes locais dos blocos importados do DWG/DXF referenciados pelo
    // desenho (permite reconstruir os INSERTs no DXF/JSON sem explodir).
    blocosDesenho: clonarDados(projeto.blocosDesenho || {}),
    // Layouts/viewports ainda nao sao reconstruidos a partir do JSON: guarda
    // apenas o resumo informativo.
    layouts: (projeto.layouts || []).map((l) => ({
      nome: l.nome, arquivo: l.arquivo || "", bloco: l.bloco || "",
      entidades: (l.desenho || []).length,
    })),
    // Desenho do Model: inclui o desenho livre do usuario e o desenho base
    // importado do DXF (camadas de fundo, linhas, polilinhas, textos, cerca).
    // Entidades vinculadas a postes/cabos sao regeneradas pelo CadSuite.
    desenhoUsuario: (projeto.desenho || [])
      .filter((e) => e && !e.vinculoProjeto)
      .map((e) => clonarDados(e)),
    problemas: clonarDados(projeto.problemas || []),
    imagensGeo: clonarDados(projeto.imagensGeo || []),
    arruamento: projeto.arruamento ? {
      fonte: projeto.arruamento.fonte, vias: projeto.arruamento.vias,
      extensaoKm: projeto.arruamento.extensaoKm, nomes: projeto.arruamento.nomesCount,
    } : null,
  };
}

/* Reconstroi o projeto/deseho a partir do JSON normalizado. Foco somente em
   desenho (Model): postes, trechos, textos e desenho do usuario. Layouts e
   viewports nao sao recriados nesta etapa. */
export function projetoDeJson(entrada) {
  let dados = entrada;
  if (typeof entrada === "string") {
    try { dados = JSON.parse(entrada); }
    catch (e) { throw new Error("JSON inválido: " + (e && e.message ? e.message : e)); }
  }
  if (!dados || typeof dados !== "object" || Array.isArray(dados)) throw new Error("JSON de projeto inválido.");
  const temListas = ["postes", "trechos", "textos", "desenhoUsuario"].some((k) => Array.isArray(dados[k]));
  if (!temListas) throw new Error("JSON não parece ser um projeto normalizado do NeoGrid (postes/trechos não encontrados).");

  const lista = (v) => (Array.isArray(v) ? v : []);
  const vetor = (v) => (Array.isArray(v) ? v.slice() : null);
  const objeto = (v) => (v && typeof v === "object" ? clonarDados(v) : {});

  const postes = lista(dados.postes).filter((p) => p && Number(p.numero) > 0).map((p) => criarPoste({
    numero: Number(p.numero), x: Number(p.x) || 0, y: Number(p.y) || 0, rotacao: Number(p.rotacao) || 0,
    operacao: p.operacao || "Instalar", tipo: p.tipo || "DT", material: p.material || "",
    altura: Number(p.altura) || 12, esforco: p.esforco || p.esforcoTxt || "", observacao: p.observacao || "",
    encontradoNoDxf: !!p.encontradoNoDxf, semDados: !!p.semDados, blocoDxf: p.blocoDxf || "",
    escalaX: Number(p.escalaX) || 1, escalaY: Number(p.escalaY) || 1,
    estruturasManter: lista(p.estruturasManter).slice(),
    estruturasInstalar: lista(p.estruturasInstalar).slice(),
    estruturasRemover: lista(p.estruturasRemover).slice(),
    realocar: !!p.realocar, estruturasRealoca: lista(p.estruturasRealoca).slice(),
    realocarRemover: !!p.realocarRemover, estruturasRealocarRemover: lista(p.estruturasRealocarRemover).slice(),
    equipamentos: lista(p.equipamentos).map((x) => clonarDados(x)),
    anguloExterno: p.anguloExterno ?? null, situacaoEstrutura: p.situacaoEstrutura || "",
    familiaEstrutura: p.familiaEstrutura || "", estruturaSugerida: p.estruturaSugerida || "",
    estruturaDeclarada: p.estruturaDeclarada || "",
    baterramento: p.baterramento || "", baseVinculo: p.baseVinculo ? clonarDados(p.baseVinculo) : null,
    ramais: p.ramais || "", anotacaoPos: vetor(p.anotacaoPos), anotacaoOffset: vetor(p.anotacaoOffset),
    anotacaoBBox: vetor(p.anotacaoBBox), blocoRemovidoPos: vetor(p.blocoRemovidoPos),
    escalaAnotacao: Number(p.escalaAnotacao) || 1, guid: p.guid || "",
    quantidadePostes: p.quantidadePostes, postesExtras: lista(p.postesExtras).map((x) => clonarDados(x)),
    offsetPrincipal: p.offsetPrincipal && typeof p.offsetPrincipal === "object" ? clonarDados(p.offsetPrincipal) : undefined,
    anotacaoOriginal: !!p.anotacaoOriginal, extras: objeto(p.extras),
  }));

  const trechos = lista(dados.trechos).filter((t) => t && (Number(t.origem) > 0 || Number(t.destino) > 0)).map((t) => criarTrecho({
    rede: t.rede === "BT" ? "BT" : "MT", origem: Number(t.origem) || 0, destino: Number(t.destino) || 0,
    operacao: t.operacao || "Instalando", condutor: t.condutor || "", fases: t.fases || "",
    condutorRemover: t.condutorRemover || "", fasesRemover: t.fasesRemover || "",
    metragem: t.metragem ?? null, metragemRemover: t.metragemRemover ?? null,
    textoOriginal: t.textoOriginal || "", distanciaGps: Number(t.distanciaGps) || 0,
    distanciaTrena: Number(t.distanciaTrena) || 0, fonte: t.fonte || "",
    inicio: vetor(t.inicio), fim: vetor(t.fim),
    descricao: t.descricao || "", descricaoRemover: t.descricaoRemover || "",
    mapeamento: t.mapeamento || "", mapeamentoRemover: t.mapeamentoRemover || "",
    avisoCondutor: t.avisoCondutor || "", guid: t.guid || "",
    anotacaoOriginal: !!t.anotacaoOriginal, anotacaoPos: vetor(t.anotacaoPos),
    anotacaoOffset: vetor(t.anotacaoOffset), anotacaoBBox: vetor(t.anotacaoBBox),
    escalaAnotacao: Number(t.escalaAnotacao) || 1, extras: objeto(t.extras),
  }));

  const desenho = lista(dados.desenhoUsuario).filter((e) => e && typeof e === "object").map((e) => {
    const copia = clonarDados(e);
    copia.usuario = !!e.usuario;
    copia.camada = e.camada || (copia.usuario ? "DESENHO" : "0");
    if (!copia.origemUsuario && copia.usuario) copia.origemUsuario = "desenho";
    copia.prims = lista(e.prims).map((pr) => clonarDados(pr));
    return copia;
  });

  const projeto = criarProjetoBase({
    postes, trechos,
    problemas: lista(dados.problemas).map((p) => clonarDados(p)),
    avisos: lista(dados.avisos).slice(),
    temXdataCadsuite: false,
    abas: lista(dados.abas).slice(),
    utmZona: dados.utmZona ?? null,
    hemisferio: dados.utmHemisferio || "S",
    geo: dados.geo ? clonarDados(dados.geo) : null,
    blocosOriginais: {}, ltDefs: objeto(dados.ltDefs),
    camadasOrigem: objeto(dados.camadasOrigem),
    estilosOrigem: objeto(dados.estilosOrigem),
    blocosDesenho: objeto(dados.blocosDesenho),
    blocosCadsuite: mapaBlocosEfetivo(),
    textos: lista(dados.textos).map((tx) => clonarDados(tx)),
    layouts: [],
    desenho,
    origemDxf: dados.origemDxf || "", origemXlsx: dados.origemXlsx || "",
    arruamento: dados.arruamento ? clonarDados(dados.arruamento) : null,
    baseCapturada: baseCapturadaDeJson(dados.baseCapturada),
    imagensGeo: lista(dados.imagensGeo).map((im) => clonarDados(im)),
  });
  projeto._desenhoRev = 1;
  sincronizarAncoragensBT(projeto);
  return projeto;
}
