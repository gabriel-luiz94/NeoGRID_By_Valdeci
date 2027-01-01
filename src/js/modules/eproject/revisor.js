/* Agente revisor deterministico do projeto: reune pendencias da analise,
   regras geometricas/estruturais e auditoria DXF, devolvendo um relatorio
   priorizado com sugestoes. Nao altera o projeto. */
import { pontosTrechoProjeto } from "./ancoragem.js";
import { auditarProjetoDxf } from "./dxf.js";
import { repararTextoCorrompido, bboxTextoPrim } from "./texto.js";

function nrmSev(s) {
  const v = String(s || "").toLowerCase();
  if (v === "erro" || v === "critico" || v === "crítico" || v === "error") return "critico";
  if (v === "aviso" || v === "warning") return "aviso";
  return "sugestao";
}
function temEstrutura(p) {
  return [].concat(p.estruturasManter || [], p.estruturasInstalar || [], p.estruturasRemover || [],
    p.estruturasRealoca || [], p.estruturasRealocarRemover || []).some((x) => String(x || "").trim());
}
function idItem(prefixo, i) { return prefixo + "-" + i; }

export function revisarProjeto(projeto, opcoes = {}) {
  const proj = projeto;
  const itens = [];
  if (!proj) return { ok: false, erro: "Nenhum projeto analisado.", total: 0, resumo: { criticos: 0, avisos: 0, sugestoes: 0 }, itens: [] };
  const push = (severidade, categoria, mensagem, dados = {}) => {
    itens.push(Object.assign({ id: idItem(categoria, itens.length + 1), severidade: nrmSev(severidade), categoria, mensagem }, dados));
  };

  // 1. Pendencias ja detectadas na analise do eProject.
  for (const pr of proj.problemas || []) {
    if (!pr) continue;
    push(pr.severidade, pr.categoria || "analise", pr.mensagem || "", {
      referencia: pr.referencia || "", origem: "analise",
      sugestao: pr.sugestao || "Revisar o elemento indicado.",
    });
  }

  // 2. Postes.
  for (const p of proj.postes || []) {
    if (!p) continue;
    const ref = p.id || ("P" + (p.numero != null ? p.numero : "?"));
    const x = Number(p.x), y = Number(p.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      push("critico", "poste_coordenada", `${ref}: coordenada inválida.`, { referencia: ref, elementos: [ref], sugestao: "Corrigir a posição do poste." });
      continue;
    }
    const temEst = temEstrutura(p);
    if ((p.operacao === "Instalar" || p.operacao === "Substituir") && !temEst && !p.estruturaSugerida) {
      push("aviso", "poste_sem_estrutura", `${ref} (${p.operacao}): sem estruturas definidas.`, { referencia: ref, elementos: [ref], sugestao: "Definir as estruturas de instalação ou aplicar a sugestão de ângulo." });
    }
    const sug = String(p.estruturaSugerida || "").trim();
    if (sug && !temEstrutura(p)) {
      push("sugestao", "poste_estrutura_sugerida", `${ref}: estrutura sugerida ${sug} ainda não aplicada.`, { referencia: ref, elementos: [ref], sugestao: `Aplicar a estrutura sugerida ${sug}.` });
    }
    if (p.estruturaSugerida && temEst) {
      const todas = [].concat(p.estruturasManter || [], p.estruturasInstalar || [], p.estruturasRemover || []).map((e) => String(e || "").trim().toUpperCase());
      if (!todas.includes(sug.toUpperCase())) push("sugestao", "poste_estrutura_sugerida", `${ref}: estrutura sugerida ${sug} difere das estruturas atuais.`, { referencia: ref, elementos: [ref], sugestao: "Avaliar a troca para a estrutura sugerida." });
    }
  }

  // 3. Cabos.
  for (const t of proj.trechos || []) {
    if (!t) continue;
    const id = t.id || `${t.rede || ""}:P${t.origem ?? "?"}-P${t.destino ?? "?"}`;
    const pts = pontosTrechoProjeto(t, proj);
    if (!pts || !Array.isArray(pts[0]) || !Array.isArray(pts[1])) {
      push("critico", "cabo_geometria", `${id}: cabo sem geometria/pontas válidas.`, { referencia: id, elementos: [id], sugestao: "Verificar os postes de origem e destino." });
    }
    const m = Number(t.metragem);
    if (!Number.isFinite(m) || m <= 0) {
      push("aviso", "cabo_sem_metragem", `${id}: metragem ausente ou zero.`, { referencia: id, elementos: [id], sugestao: "Recalcular a metragem pelo vão ou informar o valor." });
    }
    if (!String(t.condutor || "").trim() && !String(t.descricao || "").trim()) {
      push("aviso", "cabo_sem_condutor", `${id}: condutor e descrição vazios.`, { referencia: id, elementos: [id], sugestao: "Definir o condutor ou descrição do cabo." });
    }
  }

  // 4. Textos e anotacoes livres.
  const textos = proj.textos || [];
  for (let i = 0; i < textos.length; i++) {
    const tx = textos[i]; if (!tx) continue;
    const txt = String(tx.texto || "");
    if (txt.includes("\uFFFD")) {
      const reparado = repararTextoCorrompido(txt);
      push("aviso", "texto_corrompido", `Texto ${i}: contém caractere de substituição (U+FFFD): ${txt.slice(0, 60)}`, {
        referencia: "texto#" + i, origem: "texto",
        sugestao: reparado !== txt ? `Pode ser reparado para: ${reparado}` : "Revisar e corrigir a acentuação no texto.",
      });
    }
  }
  // Sobreposicao aproximada entre textos livres (bbox AABB).
  const caixas = [];
  for (let i = 0; i < textos.length && i < 300; i++) {
    const tx = textos[i]; if (!tx || !String(tx.texto || "").trim()) continue;
    try {
      const pr = { t: "text", p: [Number(tx.x) || 0, Number(tx.y) || 0], h: Number(tx.h) || 2.5, rot: Number(tx.rot) || 0, txt: String(tx.texto), mtext: true };
      const bb = bboxTextoPrim(pr);
      if (bb && Number.isFinite(bb.x1)) caixas.push({ i, bb });
    } catch (e) { /* */ }
  }
  for (let a = 0; a < caixas.length; a++) {
    for (let b = a + 1; b < caixas.length; b++) {
      const A = caixas[a].bb, B = caixas[b].bb;
      const ix = Math.min(A.x2, B.x2) - Math.max(A.x1, B.x1);
      const iy = Math.min(A.y2, B.y2) - Math.max(A.y1, B.y1);
      if (ix <= 0 || iy <= 0) continue;
      const areaA = Math.max(1e-9, (A.x2 - A.x1) * (A.y2 - A.y1));
      const areaB = Math.max(1e-9, (B.x2 - B.x1) * (B.y2 - B.y1));
      if (ix * iy > Math.min(areaA, areaB) * 0.35) {
        push("sugestao", "texto_sobreposto", `Textos ${caixas[a].i} e ${caixas[b].i} parecem sobrepostos.`, {
          referencia: `texto#${caixas[a].i},texto#${caixas[b].i}`, elementos: [caixas[a].i, caixas[b].i],
          sugestao: "Reposicionar os textos ou usar organizar_anotacoes.",
        });
      }
    }
  }

  // 5. INSERTs sem definicao de bloco.
  for (const ent of proj.desenho || []) {
    if (!ent || ent.tipo !== "INSERT" || !ent.bloco) continue;
    const up = String(ent.bloco).toUpperCase();
    const defs = proj.blocosDesenho || {};
    const temDef = Object.keys(defs).some((k) => String(k).toUpperCase() === up) ||
      Object.keys(proj.blocosCadsuite || {}).some((k) => String(k).toUpperCase() === up);
    if (!temDef) {
      const temPrims = Array.isArray(ent.prims) && ent.prims.length > 0;
      push(temPrims ? "aviso" : "critico", "bloco_sem_definicao", `INSERT do bloco ${ent.bloco} sem definição no projeto.`, {
        referencia: ent.bloco, elementos: [ent.bloco],
        sugestao: temPrims ? "Exportar como bloco local ou criar a definição." : "Criar a definição do bloco ou remover o INSERT.",
      });
    }
  }

  // 6. Imagens georreferenciadas sem calibracao valida.
  for (const im of proj.imagensGeo || []) {
    if (!im) continue;
    const t = im.transform;
    const okT = t && ["a", "b", "c", "d", "tx", "ty"].every((k) => Number.isFinite(Number(t[k]))) &&
      Math.abs(Number(t.a) * Number(t.d) - Number(t.b) * Number(t.c)) > 1e-12;
    if (!okT) push("aviso", "imagem_sem_calibracao", `Imagem "${im.nome || im.id || "sem nome"}" sem transformação válida.`, {
      referencia: im.id || "", sugestao: "Calibrar a imagem com dois pares de pontos.",
    });
  }

  // 7. Auditoria DXF (estrutura, referencias e encoding).
  let auditoria = null;
  try { auditoria = auditarProjetoDxf(proj); } catch (e) { auditoria = null; }
  if (auditoria) {
    for (const e of auditoria.erros || []) {
      if (itens.some((it) => it.mensagem === e)) continue;
      push("critico", "auditoria_dxf", e, { origem: "auditoria", sugestao: "Corrigir antes de exportar o DXF." });
    }
    for (const a of auditoria.avisos || []) {
      if (itens.some((it) => it.mensagem === a)) continue;
      push("aviso", "auditoria_dxf", a, { origem: "auditoria", sugestao: "Revisar o aviso antes de exportar." });
    }
  } else {
    push("aviso", "auditoria_indisponivel", "Não foi possível executar a auditoria DXF.", { sugestao: "Tentar novamente antes de exportar." });
  }

  const ordem = { critico: 0, aviso: 1, sugestao: 2 };
  itens.sort((a, b) => (ordem[a.severidade] - ordem[b.severidade]) || a.categoria.localeCompare(b.categoria));
  const resumo = { criticos: 0, avisos: 0, sugestoes: 0 };
  for (const it of itens) {
    if (it.severidade === "critico") resumo.criticos++;
    else if (it.severidade === "aviso") resumo.avisos++;
    else resumo.sugestoes++;
  }
  const limite = Math.max(1, Math.min(500, Number(opcoes.limite) || 150));
  return {
    ok: resumo.criticos === 0,
    total: itens.length, resumo,
    totaisPorCategoria: itens.reduce((m, it) => { m[it.categoria] = (m[it.categoria] || 0) + 1; return m; }, {}),
    itens: itens.slice(0, limite),
  };
}
