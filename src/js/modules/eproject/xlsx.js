/* Leitura do XLSX exportado pelo eProject (ZIP + XML no proprio WebView,
   sem dependencias externas). Porte de core/xlsx_reader.py. */

const DEC = new TextDecoder("utf-8");

function norm(v) {
  return String(v ?? "").trim().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/\s+/g, " ").trim();
}
function textoCelula(v) {
  if (v == null) return "";
  if (typeof v === "number" && Number.isInteger(v)) return String(v);
  return String(v).trim();
}
function parseNumeroPoste(v) {
  if (v == null || v === "") return 0;
  if (typeof v === "number") return Math.round(v);
  let s = String(v).trim().toUpperCase().replace(/^(F\.?\s*P\.?|P)\s*/, "");
  const m = s.match(/\d+/);
  return m ? parseInt(m[0], 10) : 0;
}
function parseInteiro(v) {
  if (v == null || v === "") return 0;
  if (typeof v === "number") return Math.round(v);
  const m = String(v).match(/-?\d+/);
  return m ? parseInt(m[0], 10) : 0;
}
function parseFloatNum(v) {
  if (v == null || v === "") return 0;
  if (typeof v === "number") return v;
  let s = String(v).trim().replace(/\s+/g, "");
  if (!s) return 0;
  if (s.includes(",") && s.includes(".")) s = s.replace(/\./g, "").replace(",", ".");
  else s = s.replace(",", ".");
  const n = parseFloat(s);
  if (Number.isFinite(n)) return n;
  const m = s.match(/-?\d+(?:\.\d+)?/);
  return m ? parseFloat(m[0]) : 0;
}

export function normalizarOperacaoPoste(texto) {
  const t = String(texto ?? "").trim().toUpperCase();
  if (t.includes("SUBSTITU")) return "Substituir";
  if (t.includes("REMOV")) return "Remover";
  if (t.includes("MANTER") || t.includes("EXIST")) return "Manter";
  return "Instalar";
}
export function normalizarOperacaoCabo(texto) {
  const t = String(texto ?? "").trim().toUpperCase();
  if (t.includes("REALOC")) return "Realocando";
  if (t.includes("SUBSTITU")) return "Substituindo";
  if (t.includes("REMOV")) return "Removendo";
  if (t.includes("MANTER") || t.includes("EXIST")) return "Existente";
  return "Instalando";
}

/* ------------------------------------------------------------ ZIP -------- */
async function inflar(bytes) {
  if (typeof DecompressionStream === "undefined") {
    throw new Error("WebView sem suporte a DecompressionStream (atualize o Edge/WebView2).");
  }
  const ds = new DecompressionStream("deflate-raw");
  const stream = new Blob([bytes]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function lerZip(buffer) {
  const u8 = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 22 - 65535); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("XLSX inválido (EOCD não encontrado).");
  const total = dv.getUint16(eocd + 10, true);
  const cdSize = dv.getUint32(eocd + 12, true);
  const cdOffset = dv.getUint32(eocd + 16, true);
  const entries = new Map();
  let pos = cdOffset;
  const end = cdOffset + cdSize;
  for (let i = 0; i < total && pos + 46 <= end; i++) {
    if (dv.getUint32(pos, true) !== 0x02014b50) break;
    const method = dv.getUint16(pos + 10, true);
    const compSize = dv.getUint32(pos + 20, true);
    const nameLen = dv.getUint16(pos + 28, true);
    const extraLen = dv.getUint16(pos + 30, true);
    const commentLen = dv.getUint16(pos + 32, true);
    const localOffset = dv.getUint32(pos + 42, true);
    const name = DEC.decode(u8.subarray(pos + 46, pos + 46 + nameLen));
    entries.set(name, { name, method, compSize, localOffset });
    pos += 46 + nameLen + extraLen + commentLen;
  }
  return {
    nomes: Array.from(entries.keys()),
    async texto(nome) {
      const e = entries.get(nome);
      if (!e) return null;
      const p = e.localOffset;
      if (dv.getUint32(p, true) !== 0x04034b50) throw new Error("Header local inválido: " + nome);
      const nl = dv.getUint16(p + 26, true);
      const el = dv.getUint16(p + 28, true);
      const start = p + 30 + nl + el;
      const comp = u8.subarray(start, start + e.compSize);
      let dados;
      if (e.method === 0) dados = comp;
      else if (e.method === 8) dados = await inflar(comp);
      else throw new Error("Compressão não suportada (" + e.method + ") em " + nome);
      return DEC.decode(dados);
    },
  };
}

/* ------------------------------------------------------------ XML -------- */
function parseXml(xml) {
  if (typeof DOMParser === "undefined") throw new Error("DOMParser indisponível.");
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw new Error("XML inválido no XLSX.");
  return doc;
}
function colIndex(ref) {
  let idx = 0;
  for (const ch of String(ref || "").toUpperCase()) {
    const c = ch.charCodeAt(0);
    if (c >= 65 && c <= 90) idx = idx * 26 + (c - 64);
    else break;
  }
  return idx - 1;
}
function lerSheet(xml, shared) {
  const doc = parseXml(xml);
  const rowsEl = Array.from(doc.getElementsByTagName("row"));
  const rows = [];
  for (const rowEl of rowsEl) {
    const row = [];
    for (const cell of Array.from(rowEl.getElementsByTagName("c"))) {
      const col = colIndex(cell.getAttribute("r"));
      const tipo = cell.getAttribute("t");
      let valor = "";
      const v = Array.from(cell.children).find((x) => x.localName === "v");
      if (tipo === "s" && v) valor = shared[parseInt(v.textContent, 10)] ?? "";
      else if (tipo === "inlineStr") {
        const is = Array.from(cell.children).find((x) => x.localName === "is");
        valor = is ? is.textContent : "";
      } else if (v) valor = v.textContent;
      row[col] = valor;
    }
    rows.push(row);
  }
  return rows;
}

function acharCabecalho(rows, esperados) {
  for (let r = 0; r < Math.min(rows.length, 15); r++) {
    const row = rows[r] || [];
    const vals = row.map(norm);
    if (vals.filter(Boolean).length < 2) continue;
    if (esperados.some((exp) => vals.some((v) => v && v.includes(exp)))) {
      const headers = new Map();
      row.forEach((v, i) => { const h = norm(v); if (h) headers.set(i, h); });
      return { idx: r, headers };
    }
  }
  for (let r = 0; r < Math.min(rows.length, 15); r++) {
    const row = rows[r] || [];
    if (row.filter((v) => v !== "" && v != null).length >= 2) {
      const headers = new Map();
      row.forEach((v, i) => { const h = norm(v); if (h) headers.set(i, h); });
      return { idx: r, headers };
    }
  }
  return { idx: 0, headers: new Map() };
}

function coluna(headers, candidatos, evitar = []) {
  const hs = Array.from(headers.entries()).filter(([, h]) => !evitar.some((e) => h.includes(e)));
  for (const cand of candidatos) {
    const c = norm(cand);
    for (const [idx, h] of hs) if (h === c) return idx;
    for (const [idx, h] of hs) if (h.startsWith(c)) return idx;
  }
  return undefined;
}
function val(row, idx) { return idx === undefined ? undefined : row[idx]; }
function dados(rows, headerIdx) {
  return rows.slice(headerIdx + 1).filter((row) => row && row.some((v) => v !== "" && v != null));
}
function acharAba(abas, tipo) {
  for (const nome of abas) {
    const n = norm(nome);
    if (tipo === "postes" && (n === "postes" || n === "poste")) return nome;
    if (tipo === "em" && n.startsWith("estrutura") && n.endsWith("mt")) return nome;
    if (tipo === "eb" && n.startsWith("estrutura") && n.endsWith("bt")) return nome;
    if (tipo === "equip" && n.startsWith("equipamento")) return nome;
    if (tipo === "rmt") {
      const parts = n.replace(/_/g, " ").split(" ");
      if (n.startsWith("rede") && parts.includes("mt") && !n.includes("bt")) return nome;
    }
    if (tipo === "rbt") {
      const parts = n.replace(/_/g, " ").split(" ");
      if (n.startsWith("rede") && (parts.includes("bt") || n.endsWith("bt"))) return nome;
    }
  }
  return null;
}

export async function lerXlsx(arrayBuffer) {
  const zip = await lerZip(arrayBuffer);
  const res = {
    abas: [], faltando: [], postes: [], redes: [], redesSemDados: [],
    estruturas: [], equipamentos: [], utmZona: null, hemisferio: "S",
  };
  const wbXml = await zip.texto("xl/workbook.xml");
  if (!wbXml) throw new Error("xl/workbook.xml não encontrado no XLSX.");
  const wbDoc = parseXml(wbXml);
  const relsXml = await zip.texto("xl/_rels/workbook.xml.rels");
  const relMap = new Map();
  if (relsXml) {
    const relDoc = parseXml(relsXml);
    for (const rel of Array.from(relDoc.getElementsByTagName("Relationship"))) {
      relMap.set(rel.getAttribute("Id"), rel.getAttribute("Target"));
    }
  }
  const shared = [];
  const ssXml = await zip.texto("xl/sharedStrings.xml");
  if (ssXml) {
    const ssDoc = parseXml(ssXml);
    for (const si of Array.from(ssDoc.getElementsByTagName("si"))) {
      let txt = "";
      for (const t of Array.from(si.getElementsByTagName("t"))) txt += t.textContent || "";
      shared.push(txt);
    }
  }
  const sheets = new Map();
  const sheetsEl = Array.from(wbDoc.getElementsByTagName("sheet"));
  for (const sh of sheetsEl) {
    const nome = sh.getAttribute("name");
    const rid = sh.getAttribute("r:id")
      || sh.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id");
    let target = relMap.get(rid) || "";
    if (target.startsWith("/")) target = target.slice(1);
    if (!target.startsWith("xl/")) target = "xl/" + target;
    const xml = await zip.texto(target);
    if (xml && nome) {
      res.abas.push(nome);
      sheets.set(nome, lerSheet(xml, shared));
    }
  }

  // ---------------- Postes ----------------
  let nomeAba = acharAba(res.abas, "postes");
  if (!nomeAba) res.faltando.push("Aba 'Postes'");
  else {
    const rows = sheets.get(nomeAba);
    const { idx, headers } = acharCabecalho(rows, ["#", "utm x", "operacao", "tipo de poste"]);
    const cNum = coluna(headers, ["#", "numero", "poste"]);
    const cX = coluna(headers, ["utm x", "x"]);
    const cY = coluna(headers, ["utm y", "y"]);
    const cOp = coluna(headers, ["operacao"]);
    const cTipo = coluna(headers, ["tipo de poste", "tipo"]);
    const cMat = coluna(headers, ["material"]);
    const cAlt = coluna(headers, ["altura"]);
    const cEsf = coluna(headers, ["esforco"]);
    const cObs = coluna(headers, ["observacao", "obs"]);
    const cLat = coluna(headers, ["latitude", "lat"]);
    const cLon = coluna(headers, ["longitude", "lon", "long"]);
    const cZona = coluna(headers, ["utm zona", "zona utm", "zona", "utm zone"]);
    const zonas = [], lats = [];
    for (const row of dados(rows, idx)) {
      const numero = parseNumeroPoste(val(row, cNum));
      if (numero <= 0) continue;
      const zona = parseInteiro(val(row, cZona));
      if (zona > 0) zonas.push(zona);
      const lat = parseFloatNum(val(row, cLat));
      if (lat !== 0) lats.push(lat);
      const opBruta = textoCelula(val(row, cOp));
      const tipoBruto = textoCelula(val(row, cTipo));
      const altBruta = textoCelula(val(row, cAlt));
      const esfBruto = textoCelula(val(row, cEsf));
      res.postes.push({
        numero, x: parseFloatNum(val(row, cX)), y: parseFloatNum(val(row, cY)),
        operacao: normalizarOperacaoPoste(opBruta), tipo: tipoBruto,
        material: textoCelula(val(row, cMat)), altura: parseInteiro(val(row, cAlt)),
        esforco: esfBruto, observacao: textoCelula(val(row, cObs)),
        semDados: !(opBruta || tipoBruto || altBruta || esfBruto),
      });
    }
    if (zonas.length) {
      const cont = new Map();
      for (const z of zonas) cont.set(z, (cont.get(z) || 0) + 1);
      res.utmZona = Array.from(cont.entries()).sort((a, b) => b[1] - a[1])[0][0];
    }
    if (lats.length) res.hemisferio = (lats.reduce((a, b) => a + b, 0) / lats.length) < 0 ? "S" : "N";
  }

  // ---------------- Estruturas ----------------
  for (const [tipoAba, rede] of [["em", "MT"], ["eb", "BT"]]) {
    nomeAba = acharAba(res.abas, tipoAba);
    if (!nomeAba) { res.faltando.push(`Aba 'Estrutura ${rede}'`); continue; }
    const rows = sheets.get(nomeAba);
    const { idx, headers } = acharCabecalho(rows, ["poste", "estrutura", "operacao"]);
    const cNum = coluna(headers, ["poste #", "poste", "#"]);
    const cOp = coluna(headers, [`operacao ${rede.toLowerCase()}`, "operacao", "tipo de operacao"]);
    const cEst = coluna(headers, [`estrutura ${rede.toLowerCase()}`, "estrutura"]);
    for (const row of dados(rows, idx)) {
      const numero = parseNumeroPoste(val(row, cNum));
      const est = textoCelula(val(row, cEst));
      if (numero > 0 && est) res.estruturas.push({ numero, rede, operacao: textoCelula(val(row, cOp)), estrutura: est });
    }
  }

  // ---------------- Equipamentos ----------------
  nomeAba = acharAba(res.abas, "equip");
  if (nomeAba) {
    const rows = sheets.get(nomeAba);
    const { idx, headers } = acharCabecalho(rows, ["poste", "tipo de operacao", "tipo de instalacao"]);
    const cNum = coluna(headers, ["poste #", "poste", "#"]);
    const cOp = coluna(headers, ["tipo de operacao", "operacao"]);
    const cTipo = coluna(headers, ["tipo de instalacao", "tipo"]);
    const cPot = coluna(headers, ["potencia (kva)", "potencia", "kva"]);
    const cFase = coluna(headers, ["fase"]);
    const cObs = coluna(headers, ["observacoes", "observacao"]);
    for (const row of dados(rows, idx)) {
      const numero = parseNumeroPoste(val(row, cNum));
      if (numero <= 0) continue;
      const eq = {
        operacao: textoCelula(val(row, cOp)), tipo: textoCelula(val(row, cTipo)),
        potencia: textoCelula(val(row, cPot)), fase: textoCelula(val(row, cFase)),
        observacao: textoCelula(val(row, cObs)),
      };
      if (eq.tipo || eq.operacao) res.equipamentos.push({ numero, ...eq });
    }
  }

  // ---------------- Rede MT / BT ----------------
  for (const [tipoAba, rede] of [["rmt", "MT"], ["rbt", "BT"]]) {
    nomeAba = acharAba(res.abas, tipoAba);
    if (!nomeAba) { res.faltando.push(`Aba 'Rede ${rede}'`); continue; }
    const rows = sheets.get(nomeAba);
    const { idx, headers } = acharCabecalho(rows, ["origem", "destino", "condutor", "operacao"]);
    const cOrig = coluna(headers, ["origem #", "origem"]);
    const cDest = coluna(headers, ["destino #", "destino"]);
    const cOp = coluna(headers, ["tipo de operacao", "operacao"]);
    const cCond = coluna(headers, ["tipo de condutor instalado", "condutor instalado", "tipo de condutor", "condutor"], ["retirar", "remover"]);
    const cFases = coluna(headers, ["fases instalado", "fase instalado", "fases", "fase"], ["retirar", "remover"]);
    const cCondRem = coluna(headers, ["tipo de condutor a retirar", "tipo de condutor retirar", "tipo de condutor a remover", "tipo de condutor remover", "condutor a retirar", "condutor remover", "cabo remover"]);
    const cFasesRem = coluna(headers, ["fases a retirar", "fases retirar", "fase a retirar", "fases a remover", "fases remover"]);
    const cGps = coluna(headers, ["distancia gps", "distancia"]);
    const cTrena = coluna(headers, ["distancia trena", "trena"]);
    const cObs = coluna(headers, ["observacao", "obs"]);
    for (const row of dados(rows, idx)) {
      const origem = parseNumeroPoste(val(row, cOrig));
      const destino = parseNumeroPoste(val(row, cDest));
      if (origem <= 0 || destino <= 0 || origem === destino) continue;
      const opBruta = textoCelula(val(row, cOp));
      let cond = textoCelula(val(row, cCond));
      let fases = textoCelula(val(row, cFases));
      let condRem = textoCelula(val(row, cCondRem));
      let fasesRem = textoCelula(val(row, cFasesRem));
      const gps = parseFloatNum(val(row, cGps));
      const trena = parseFloatNum(val(row, cTrena));
      if (!(opBruta || cond || condRem)) {
        res.redesSemDados.push(`Rede ${rede} P${origem}-P${destino}`);
        continue;
      }
      const operacao = normalizarOperacaoCabo(opBruta);
      if (operacao === "Removendo" && !cond && condRem) {
        cond = condRem; fases = fasesRem; condRem = ""; fasesRem = "";
      }
      const base = trena > 0 ? trena : gps;
      const metragem = base > 0 ? Math.floor(base + 0.5) : null;
      res.redes.push({
        rede, origem, destino, operacao, condutor: cond, fases,
        condutorRemover: condRem, fasesRemover: fasesRem,
        distanciaGps: gps, distanciaTrena: trena,
        observacao: textoCelula(val(row, cObs)), metragem,
        metragemRemover: (operacao === "Substituindo" || operacao === "Realocando") && metragem ? metragem : null,
      });
    }
  }
  return res;
}
