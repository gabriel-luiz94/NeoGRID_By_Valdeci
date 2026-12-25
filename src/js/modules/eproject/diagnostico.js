/* Diagnostico de compatibilidade do Pre-processador:
   DWG convertido, DXF lido (tipos suportados/limitados), XLSX e saida gerada
   (DXF CadSuite + round-trip). Usado pelo modal de Diagnostico. */

import { diagnosticoDxf, escreverDxf, lerDxf } from "./dxf.js";

export function diagnosticarCompatibilidade(dados) {
  const { dxfTexto, dxfRes, xls, projeto, dwgInfo } = dados || {};
  const out = { dwg: null, dxf: null, xlsx: null, saida: null };

  if (dwgInfo && dwgInfo.nome) {
    out.dwg = {
      nome: dwgInfo.nome,
      caminho: dwgInfo.caminho || "",
      conversor: dwgInfo.conversor || "acadrust",
      ok: true,
    };
  }

  if (dxfTexto || dxfRes) {
    const base = dxfTexto
      ? diagnosticoDxf(dxfTexto)
      : { versao: "", secoes: [], tipos: [], total: 0, naoSuportadas: [] };
    out.dxf = {
      versao: base.versao,
      secoes: base.secoes,
      total: base.total,
      tipos: base.tipos,
      naoSuportadas: base.naoSuportadas,
      blocos: dxfRes && dxfRes.blocos ? dxfRes.blocos.length : 0,
      cabos: dxfRes && dxfRes.cabos ? dxfRes.cabos.length : 0,
      xdataCadsuite: !!(dxfRes && dxfRes.temXdataCadsuite),
      ltDefs: dxfRes && dxfRes.ltDefs ? Object.keys(dxfRes.ltDefs).length : 0,
    };
  }

  if (xls) {
    out.xlsx = {
      abas: (xls.abas || []).length,
      postes: (xls.postes || []).length,
      redes: (xls.redes || []).length,
      redesSemDados: (xls.redesSemDados || []).length,
      estruturas: (xls.estruturas || []).length,
      equipamentos: (xls.equipamentos || []).length,
      faltando: xls.faltando || [],
      utmZona: xls.utmZona != null ? xls.utmZona : null,
    };
  }

  if (projeto) {
    const t0 = Date.now();
    let texto = "", diag = { versao: "", total: 0, tipos: [] }, back = null;
    try {
      texto = escreverDxf(projeto);
      diag = diagnosticoDxf(texto);
      back = lerDxf(texto, { toleranciaPoste: 5 });
    } catch (e) {
      out.saida = { erro: String(e && e.message || e), roundTripOk: false };
    }
    if (out.saida == null) {
      const postesEsp = (projeto.postes || []).length;
      const trechosEsp = (projeto.trechos || []).length;
      const textosEsp = (projeto.textos || []).length;
      const desenhoEsp = (projeto.desenho || []).filter((e) => e && e.usuario).length;
      const blocos = back && back.blocos ? back.blocos.length : 0;
      const cabos = back && back.cabos ? back.cabos.length : 0;
      out.saida = {
        bytes: texto.length,
        versao: diag.versao,
        entidades: diag.total,
        tipos: diag.tipos,
        xdataCadsuite: !!(back && back.temXdataCadsuite),
        postes: postesEsp,
        trechos: trechosEsp,
        textos: textosEsp,
        desenhoUsuario: desenhoEsp,
        postesRelidos: blocos,
        cabosRelidos: cabos,
        roundTripOk: !!back && blocos === postesEsp && cabos === trechosEsp,
        ms: Date.now() - t0,
      };
    }
  }

  return out;
}

export function resumoDiagnostico(d) {
  const linhas = [];
  if (d.dwg) linhas.push(`DWG ${d.dwg.nome}: convertido via ${d.dwg.conversor}.`);
  if (d.dxf) {
    const lim = d.dxf.naoSuportadas || [];
    linhas.push(`DXF ${d.dxf.versao || "?"}: ${d.dxf.total} entidade(s), ${lim.length} tipo(s) limitado(s).`);
  }
  if (d.xlsx) linhas.push(`XLSX: ${d.xlsx.abas} abas, ${d.xlsx.postes} postes, ${d.xlsx.redes} redes.`);
  if (d.saida) linhas.push(d.saida.erro ? `Saida: erro (${d.saida.erro}).`
    : `Saida DXF: ${d.saida.roundTripOk ? "round-trip OK" : "divergente"} (${d.saida.postes}/${d.saida.postesRelidos} postes, ${d.saida.trechos}/${d.saida.cabosRelidos} trechos).`);
  return linhas.join(" ");
}
