/* Testes unitarios do nucleo JS do Pre-processador eProject (Node test runner).
   Rodar com: npm run test:js */

import test from "node:test";
import assert from "node:assert/strict";
import { mapear, descricaoFinal } from "../src/js/modules/eproject/catalogo.js";
import { lerDxf, escreverDxf, diagnosticoDxf } from "../src/js/modules/eproject/dxf.js";
import { diagnosticarCompatibilidade } from "../src/js/modules/eproject/diagnostico.js";
import { caixaTexto, envolverTexto, localParaMundo, mundoParaLocal, normalizarEstilo, ESTILOS_TEXTO } from "../src/js/modules/eproject/texto.js";
import { definirGeo, utmDeDesenho, desenhoDeUtm, temGeo, geoConfig } from "../src/js/modules/eproject/geo.js";
import { calcularGeom } from "../src/js/modules/eproject/mapa.js";
import { analisar, resumo, snapshotEditavel, restaurarEditavel, criarPoste, criarTrecho } from "../src/js/modules/eproject/analise.js";
import { utmParaLatLon, latLonParaUtm } from "../src/js/modules/eproject/mapa.js";
import { corAciAdaptativa } from "../src/js/modules/eproject/dxf.js";
import { hexParaRgb, rgbParaHex, rgbParaTrueColor, trueColorParaRgb, trueColorParaHex, aciParaRgb, aciParaHex, rgbParaAci, normalizarCor, parametrosCor, cssDaCor, rotuloCor } from "../src/js/modules/eproject/cores.js";
import { anotacaoPoste, anotacaoCabo, ANOT, bboxAnotacao, contextoAnotacoesCabos, linhasRamaisPoste } from "../src/js/modules/eproject/anotacao.js";
import { carregarAtalhos, normalizarCombo, definirAtalho, acaoDoEvento, ACOES_ATALHO } from "../src/js/modules/eproject/atalhos.js";
import { resolverComando, buscarComandos, COMANDOS } from "../src/js/modules/eproject/cmdline.js";
import { buscarEstruturas, ESTRUTURAS } from "../src/js/modules/eproject/estruturas-catalogo.js";
import { bufferLinha } from "../src/js/modules/eproject/arruamento.js";
import { S } from "../src/js/modules/eproject/estado.js";
import * as editor from "../src/js/modules/eproject/editor.js";
import { linhasAnotacaoPoste, textoAnotacaoPosteDxf } from "../src/js/modules/eproject/anotacao.js";
import { aplicarBarramento, distancia } from "../src/js/modules/eproject/base.js";
import { pickEntidadeDxfAt } from "../src/js/modules/eproject/index.js";

function dxfSintetico() {
  const L = [];
  const p = (c, v) => L.push(String(c), String(v));
  p(0, "SECTION"); p(2, "BLOCKS");
  p(0, "BLOCK"); p(2, "PosteDtProjetado"); p(70, 0); p(10, 0); p(20, 0); p(30, 0);
  p(0, "LINE"); p(8, "0"); p(10, 0); p(20, 0); p(11, 2); p(21, 0);
  p(0, "CIRCLE"); p(8, "0"); p(10, 1); p(20, 0); p(40, 0.5);
  p(0, "ENDBLK");
  p(0, "BLOCK"); p(2, "PosteDtExistente"); p(70, 0); p(10, 0); p(20, 0); p(30, 0);
  p(0, "LINE"); p(8, "0"); p(10, -1); p(20, 0); p(11, 1); p(21, 0);
  p(0, "ENDBLK");
  p(0, "ENDSEC");
  p(0, "SECTION"); p(2, "ENTITIES");
  p(0, "INSERT"); p(2, "PosteDtExistente"); p(8, "0"); p(10, 0); p(20, 0); p(50, 0);
  p(0, "INSERT"); p(2, "PosteDtProjetado"); p(8, "0"); p(10, 50); p(20, 0); p(50, 0);
  p(0, "TEXT"); p(8, "PONTO FOTO"); p(10, 0); p(20, 0); p(40, 1); p(1, "P1");
  p(0, "TEXT"); p(8, "PONTO FOTO"); p(10, 50); p(20, 0); p(40, 1); p(1, "P2");
  p(0, "LWPOLYLINE"); p(8, "REDE PRIMARIA - Instalar"); p(90, 2); p(70, 0);
  p(10, 0); p(20, 0); p(10, 50); p(20, 0);
  p(0, "MTEXT"); p(8, "REDE PRIMARIA - Instalar"); p(10, 25); p(20, 3); p(40, 1); p(1, "50m MT ABC#P70 13.8kV");
  p(0, "ENDSEC"); p(0, "EOF");
  return L.join("\n");
}

test("catalogo: equivalencia exata converte; sem equivalencia mantem original", () => {
  assert.equal(mapear("P70", "MT", "ABC").label, "3xA70P(7,94)-13,8kV");
  assert.equal(mapear("CA1/0", "MT", "ABC").label, null);
  assert.equal(descricaoFinal("CA1/0", "MT", "ABC").descricao, "CA1/0");
  assert.equal(descricaoFinal("CA1/0", "MT", "ABC").mapeamento, "original");
  assert.equal(mapear("M35", "BT", "AN").label, "PB35");
  assert.equal(mapear("CA4", "BT", "AN").label, "1xA04(04)");
});

test("UTM inverso confere com o eProject (zona 24S)", () => {
  const [lat, lon] = utmParaLatLon(770041.2442196949, 9005096.426549442, 24, true);
  assert.ok(Math.abs(lat - -8.99227848039318) < 1e-6, `lat=${lat}`);
  assert.ok(Math.abs(lon - -36.54393114599197) < 1e-6, `lon=${lon}`);
});

test("DXF do eProject: blocos, cabos, analise e escrita com XDATA", () => {
  const dxf = lerDxf(dxfSintetico(), { toleranciaPoste: 5 });
  assert.equal(dxf.blocos.length, 2);
  assert.equal(dxf.cabos.length, 1);
  assert.equal(dxf.blocosGeometria.PosteDtProjetado.prims.length, 2);
  assert.ok(dxf.blocosGeometria.PosteDtProjetado.bbox);

  const projeto = analisar({ dxf: { ...dxf, caminho: "sintetico.dxf" }, xlsx: null, opcoes: {} });
  const r = resumo(projeto);
  assert.equal(r.postes, 2);
  assert.equal(r.trechos, 1);
  assert.equal(r.convertidos, 1);
  assert.equal(projeto.trechos[0].descricao, "3xA70P(7,94)-13,8kV");
  assert.equal(projeto.trechos[0].metragem, 50);
  // 1 vizinho MT em cada ponta => Fim de linha => N3 (família aberta)
  assert.equal(projeto.postes[0].estruturaSugerida, "N3");

  const saida = escreverDxf(projeto);
  assert.match(saida, /POSTE_DT_E/);
  assert.match(saida, /POSTE_DT_I/);
  assert.match(saida, /CADSUITE/);
  assert.match(saida, /AC1015/);
  // Entidades dos blocos com cor ByBlock: herdam a cor da camada do INSERT no CAD.
  assert.match(saida, /\n62\n0\n100\nAcDbLine/);
  // Camadas de poste com cor 7 (branco/preto adaptativo), como no CadSuite.
  assert.match(saida, /2\nPOSTE_INSTALANDO\n70\n0\n62\n7\n/);
  assert.match(saida, /2\nPOSTE_EXISTENTE\n70\n0\n62\n7\n/);
  assert.match(saida, /2\nPOSTE_REMOVENDO\n70\n0\n62\n7\n/);
  // INSERT do poste com cor 7 (bloco branco/preto adaptativo no CAD); anotacao padrao CadSuite.
  assert.match(saida, /\n62\n7\n100\nAcDbBlockReference\n2\nPOSTE_DT_/);
  // Altura unica 1.3, bolha (polilinha fechada cor 7) e textos cor 7/5.
  assert.doesNotMatch(saida, /\n40\n1\.2\n/);
  assert.match(saida, /\n40\n1\.3\n/);
  assert.match(saida, /\n62\n7\n100\nAcDbPolyline\n90\n8\n70\n1\n/);
  assert.match(saida, /\n62\n5\n100\nAcDbMText\n[\s\S]{0,80}\n40\n1\.3\n/);
  // Visualizador: DXF cru guarda todas as entidades com cor/linetype resolvidas.
  assert.ok(dxf.desenho.length >= 5, "desenho=" + dxf.desenho.length);
  const poly = dxf.desenho.find((e) => e.tipo === "LWPOLYLINE");
  assert.ok(poly && poly.prims[0].aci != null && poly.prims[0].lt);
  // A analise remove do visualizador o que o CadSuite substitui (postes, rede, anotacoes cruas).
  assert.ok(Array.isArray(projeto.desenho));
  assert.ok(!projeto.desenho.some((e) => e.tipo === "INSERT" && /^POSTE/i.test(e.bloco)));
  assert.ok(projeto.desenho.some((e) => e.tipo === "TEXT" && e.camada === "PONTO FOTO"));
});

test("UTM ida e volta e anotacao do poste com barramento", () => {
  const [x, y] = latLonParaUtm(-8.99227848039318, -36.54393114599197, 24, true);
  assert.ok(Math.abs(x - 770041.2442196949) < 0.01, `x=${x}`);
  assert.ok(Math.abs(y - 9005096.426549442) < 0.01, `y=${y}`);
  const p = {
    operacao: "Manter", codigoDescricao: "P12", estruturasManter: ["N3", "X1", "A2", "B3", "C4"],
    estruturasInstalar: [], estruturasRemover: [], baterramento: "H044357",
  };
  assert.equal(textoAnotacaoPosteDxf(p), "P12\\PN3, X1, A2\\PB3, C4\\PH044357");
  p.operacao = "Substituir";
  p.estruturasInstalar = ["N4", "X1"];
  assert.equal(linhasAnotacaoPoste(p).join(" | "), "P12 | N4, X1 | H044357");
  p.operacao = "Remover";
  p.estruturasRemover = ["N3"];
  assert.equal(linhasAnotacaoPoste(p).join(" | "), "P12 | N3 | H044357");
});

test("cor 7 adaptativa: branca no escuro, preta no claro", () => {
  assert.equal(corAciAdaptativa(7, false), "#f8fafc");
  assert.equal(corAciAdaptativa(7, true), "#0b0d12");
  assert.equal(corAciAdaptativa(1, true), "#ff6b6b");
  assert.equal(corAciAdaptativa(5, false), "#60a5fa");
});

test("anotacao CadSuite: bolha + guia para instalar/substituir, texto solto e X para remover", () => {
  assert.equal(ANOT.alturaTexto, 1.3);
  const base = { id: "P12", x: 100, y: 200, rotacao: 0, codigoDescricao: "12m 600D",
    estruturasManter: [], estruturasInstalar: ["N3", "N4", "N5", "N6"], estruturasRemover: ["B1"], baterramento: "H044357" };
  const inst = anotacaoPoste({ ...base, operacao: "Instalar" }, { semiLargura: 2, semiAltura: 1.75 });
  assert.ok(inst.bolha);
  assert.equal(inst.bolha.raio, 0.5);
  assert.ok(inst.guia);
  assert.equal(inst.guia.x2, 100);
  assert.equal(inst.guia.y2, 200);
  assert.equal(inst.rotulo.texto, "P12");
  assert.equal(inst.rotulo.cor, 5);
  assert.ok(inst.linhas.every((l) => l.h === 1.3 && l.cor === 7));
  assert.ok(inst.guia.x1 > 100 && Math.abs(inst.guia.y1 - inst.bolha.base) < 0.2);

  const mant = anotacaoPoste({ ...base, operacao: "Manter" }, { semiLargura: 2, semiAltura: 1.75 });
  assert.equal(mant.bolha, null);
  assert.equal(mant.tipo, "solta");
  assert.equal(mant.linhas[0].texto, "P12");
  assert.equal(mant.linhas[0].cor, 5);
  assert.ok(mant.sublinhado);
  assert.ok(mant.linhas.every((l) => l.h === 1.3));

  const rem = anotacaoPoste({ ...base, operacao: "Remover", estruturasRemover: ["N3"] }, { semiLargura: 2, semiAltura: 1.75 });
  assert.equal(rem.bolha, null);
  assert.ok(rem.linhas.some((l) => l.cor === 7 && l.riscado));
  assert.ok(rem.linhas.filter((l) => l.texto === "N3").every((l) => l.riscado));
  assert.ok(rem.riscos.length >= 2);

  const sub = anotacaoPoste({ ...base, operacao: "Substituir" }, { semiLargura: 2, semiAltura: 1.75 });
  assert.ok(sub.bolha && sub.guia);
  assert.ok(sub.linhas.some((l) => l.riscado));
  assert.ok(sub.riscos.length >= 2);
});

test("vinculo de barramento da base preenche o poste e preserva vinculo", () => {
  const poste = { id: "P12", x: 100, y: 200 };
  const cand = { id: "44357", barramento: "H044357", x: 110, y: 200, dist: distancia(poste, { x: 110, y: 200 }) };
  assert.equal(cand.dist, 10);
  assert.equal(aplicarBarramento(poste, cand), true);
  assert.equal(poste.baterramento, "H044357");
  assert.equal(poste.baseVinculo.id, "44357");
  assert.equal(poste.baseVinculo.dist, 10);
  assert.equal(aplicarBarramento(poste, null), false);
});

test("analise: operacao Remover usa condutor a retirar", () => {
  const L = [];
  const p = (c, v) => L.push(String(c), String(v));
  p(0, "SECTION"); p(2, "ENTITIES");
  p(0, "INSERT"); p(2, "PosteDtExistente"); p(8, "0"); p(10, 0); p(20, 0);
  p(0, "INSERT"); p(2, "PosteDtExistente"); p(8, "0"); p(10, 50); p(20, 0);
  p(0, "TEXT"); p(8, "PONTO FOTO"); p(10, 0); p(20, 0); p(1, "P1");
  p(0, "TEXT"); p(8, "PONTO FOTO"); p(10, 50); p(20, 0); p(1, "P2");
  p(0, "LWPOLYLINE"); p(8, "REDE PRIMARIA - Remover"); p(90, 2); p(70, 0); p(10, 0); p(20, 0); p(10, 50); p(20, 0);
  p(0, "MTEXT"); p(8, "REDE PRIMARIA - Remover"); p(10, 25); p(20, 3); p(1, "50m MT ABC#CA4 13.8kV");
  p(0, "ENDSEC"); p(0, "EOF");
  const dxf = lerDxf(L.join("\n"), {});
  const projeto = analisar({ dxf, xlsx: null, opcoes: {} });
  assert.equal(projeto.trechos.length, 1);
  assert.equal(projeto.trechos[0].operacao, "Removendo");
  assert.equal(projeto.trechos[0].condutor, "CA4");
  assert.equal(projeto.trechos[0].descricao, "CA4");
});


test("editor: criar poste/cabo, undo/redo e recalculo de metragem", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  S.projeto = proj;
  S.view.scale = 1;
  S.editor.gridOn = false; S.editor.snapOn = true;
  editor.resetarEditor();
  assert.equal(proj.postes.length, 0);

  let novo = null, cabo = null;
  editor.executar("Criar poste e cabo", () => {
    const a = editor.criarPosteEditor(0, 0);
    const b = editor.criarPosteEditor(30, 40);
    novo = b;
    cabo = editor.criarCaboEditor("MT", a.numero, b.numero);
  }, {});
  assert.equal(proj.postes.length, 2);
  assert.equal(proj.trechos.length, 1);
  assert.equal(proj.trechos[0].metragem, 50);
  assert.equal(proj.trechos[0].rede, "MT");
  assert.equal(proj.trechos[0].operacao, "Instalando");

  assert.equal(editor.desfazer({}), true);
  assert.equal(proj.postes.length, 0);
  assert.equal(proj.trechos.length, 0);
  assert.equal(editor.refazer({}), true);
  assert.equal(proj.postes.length, 2);
  assert.equal(proj.trechos.length, 1);
});

test("editor: mover postes recalcula cabos; excluir remove conectados", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  S.projeto = proj;
  S.view.scale = 1; S.editor.gridOn = false;
  editor.resetarEditor();
  const a = editor.criarPosteEditor(0, 0);
  const b = editor.criarPosteEditor(10, 0);
  editor.criarCaboEditor("BT", a.numero, b.numero);
  editor.executar("inicial", () => {}, {});
  const base = snapshotEditavel(proj);
  editor.moverPostesComBase(base, [b.numero], 10, 0);
  const t = proj.trechos[0];
  assert.equal(t.metragem, 20);
  assert.equal(proj.postes.find((p) => p.numero === b.numero).x, 20);

  S.editor.selecionados = new Set([editor.chavePoste(a.numero)]);
  const r = editor.removerSelecionados();
  assert.equal(r.postes, 1);
  assert.equal(r.trechos, 1);
  assert.equal(proj.postes.length, 1);
  assert.equal(proj.trechos.length, 0);
});

test("editor: copiar/colar, dividir, aparar, estender e offset", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  S.projeto = proj;
  S.view.scale = 10; S.editor.gridOn = false; S.editor.snapOn = true;
  editor.resetarEditor();
  const a = editor.criarPosteEditor(0, 0);
  const b = editor.criarPosteEditor(10, 0);
  const c = editor.criarPosteEditor(20, -10);
  const d = editor.criarPosteEditor(20, 10);
  editor.criarCaboEditor("MT", a.numero, b.numero); // horizontal y=0 de 0 a 10
  editor.criarCaboEditor("MT", c.numero, d.numero); // vertical x=20
  editor.resetarEditor();

  // estender B (10,0) ate a interseccao com x=20? outro cabo em x=20 de y -10..10 => (20,0)
  assert.equal(editor.estenderTrecho(0, [10, 0]), true);
  assert.equal(proj.trechos[0].metragem, 20);
  assert.equal(proj.trechos[0].fim[0], 20);

  // aparar de volta: clique perto da ponta (20,0) deve cortar para o outro cabo? ha o vertical em x=20 (mesmo ponto)
  // cria mais um poste/cabo em x=5 para aparar
  const e = editor.criarPosteEditor(5, -5);
  const f = editor.criarPosteEditor(5, 5);
  editor.criarCaboEditor("BT", e.numero, f.numero); // vertical x=5
  assert.equal(editor.apararTrecho(0, [20, 0]), true);
  assert.equal(proj.trechos[0].fim[0], 5);

  // dividir o cabo horizontal (agora 0..5) no ponto (2.5,0)
  const antes = proj.trechos.length;
  const res = editor.dividirTrecho(0, [2.5, 0]);
  assert.ok(res && res.poste);
  assert.equal(proj.trechos.length, antes + 1);
  assert.equal(proj.trechos[0].destino, res.poste.numero);
  assert.ok(Math.abs(proj.trechos[0].metragem + proj.trechos[proj.trechos.length - 1].metragem - 5) <= 1);

  // copiar/colar postes e cabos
  S.editor.selecionados = new Set([editor.chavePoste(a.numero), editor.chavePoste(res.poste.numero), editor.chaveTrecho(0)]);
  assert.equal(editor.copiarSelecao(), 2);
  const nPostes = proj.postes.length;
  const colado = editor.colarNaPosicao([100, 100]);
  assert.ok(colado && colado.postes.length === 2);
  assert.equal(proj.postes.length, nPostes + 2);
  assert.ok(colado.postes.every((p) => p.numero > d.numero));
  assert.equal(colado.trechos.length, 1);

  // offset do primeiro cabo
  S.editor.selecionados = new Set([editor.chaveTrecho(0)]);
  const nT = proj.trechos.length;
  assert.equal(editor.deslocarParalelo(2, 1), 1);
  assert.equal(proj.trechos.length, nT + 1);
  const off = proj.trechos[nT];
  const orig = proj.trechos[0];
  assert.ok(Math.abs(Math.abs(off.fim[1] - orig.fim[1]) - 2) < 0.01);
});

test("editor: snap objeto/grade e snapshot preserva barramento/vinculo", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  S.projeto = proj;
  S.view.scale = 10;
  editor.resetarEditor();
  const p = editor.criarPosteEditor(0, 0);
  p.baterramento = "H123";
  p.baseVinculo = { id: "1", barramento: "H123", dist: 5 };
  editor.resetarEditor();
  S.editor.snapOn = true;
  S.editor.gridOn = false;
  const s1 = editor.snapMundo([0.3, 0.4]);
  assert.equal(s1.tipo, "poste");
  assert.equal(s1.x, 0);
  S.editor.gridOn = true;
  const s2 = editor.snapMundo([11.3, 9.8]);
  assert.equal(s2.tipo, "grade");
  assert.equal(s2.x, 11);
  assert.equal(s2.y, 10);

  const snap = snapshotEditavel(proj);
  p.baterramento = "";
  restaurarEditavel(proj, snap);
  const restaurado = proj.postes.find((q) => q.numero === p.numero);
  assert.equal(restaurado.baterramento, "H123");
  assert.equal(restaurado.baseVinculo.id, "1");
});


test("filtros do visualizador: oculta anotacoes da camada 0, PONTO FOTO e Rede U.M por padrao", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  S.projeto = proj;
  editor.resetarEditor();
  assert.equal(editor.entidadeVisivel({ camada: "0", tipo: "LINE" }), false);
  assert.equal(editor.entidadeVisivel({ camada: "0", tipo: "TEXT" }), false);
  assert.equal(editor.entidadeVisivel({ camada: "PONTO FOTO", tipo: "TEXT" }), false);
  assert.equal(editor.entidadeVisivel({ camada: "REDE U.M - Instalar", tipo: "LWPOLYLINE" }), false);
  assert.equal(editor.entidadeVisivel({ camada: "SIMBOLOS", tipo: "INSERT" }), true);
  assert.equal(editor.entidadeVisivel({ camada: "CERCA", tipo: "LWPOLYLINE" }), true);
  assert.equal(editor.entidadeVisivel({ camada: "TEXTOS MAPA", tipo: "TEXT" }), true);
  S.editor.filtros.simbolos = true;
  assert.equal(editor.entidadeVisivel({ camada: "SIMBOLOS", tipo: "INSERT" }), false);
  // Camada 0 vinculada a poste/cabo ou de arquivo CadSuite continua visivel.
  assert.equal(editor.entidadeVisivel({ camada: "0", tipo: "MTEXT", vinculoProjeto: { tipo: "poste", numero: 1 } }), true);
  proj.temXdataCadsuite = true;
  assert.equal(editor.entidadeVisivel({ camada: "0", tipo: "MTEXT" }), true);
  proj.temXdataCadsuite = false;
  assert.equal(editor.entidadeVisivel({ camada: "0", tipo: "MTEXT" }), false);
  S.editor.filtros.anotacoes0 = false;
  assert.equal(editor.entidadeVisivel({ camada: "0", tipo: "LINE" }), true);
});


test("estruturas CadSuite: catalogo e busca para autocomplete", () => {
  assert.ok(ESTRUTURAS.length > 100);
  const n3 = buscarEstruturas("N3", 10).map((x) => x[0]);
  assert.ok(n3.includes("N3"));
  assert.ok(n3.includes("N3-N3"));
  const fim = buscarEstruturas("fim de linha", 10).map((x) => x[0]);
  assert.ok(fim.includes("N3"));
  assert.ok(buscarEstruturas("CE2", 20).some((x) => x[0] === "CE2"));
  assert.ok(buscarEstruturas("compacta", 30).every((x) => (x[2] || "").toUpperCase().includes("COMPACTA")));
});

test("anotacao: posicao manual (realocar) e bbox; organizar evita sobreposicao", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  S.projeto = proj; S.view.scale = 1; S.editor.gridOn = false;
  editor.resetarEditor();
  const p1 = editor.criarPosteEditor(0, 0);
  const p2 = editor.criarPosteEditor(4, 0);
  const p3 = editor.criarPosteEditor(8, 0);
  p1.anotacaoPos = [0, 20];
  const an = anotacaoPoste(p1, { x: 0, y: 0, rotacao: 0, semiLargura: 2, semiAltura: 1.75, pos: p1.anotacaoPos });
  assert.deepEqual(an.centro, [0, 20]);
  assert.ok(bboxAnotacao(an));
  const n = editor.organizarAnotacoes();
  assert.equal(n, 3);
  const boxes = [p1, p2, p3].map((p) => bboxAnotacao(anotacaoPoste(p, {
    x: p.x, y: p.y, rotacao: p.rotacao, semiLargura: 1.99, semiAltura: 1.63, pos: p.anotacaoPos,
  })));
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      const inter = Math.min(a.x2, b.x2) > Math.max(a.x1, b.x1) && Math.min(a.y2, b.y2) > Math.max(a.y1, b.y1);
      assert.equal(inter, false, `anotacoes ${i} e ${j} sobrepostas`);
    }
  }
  const snap = snapshotEditavel(proj);
  p1.anotacaoPos = null;
  restaurarEditavel(proj, snap);
  assert.ok(Array.isArray(proj.postes.find((q) => q.numero === p1.numero).anotacaoPos));
});

test("arruamento: buffer em polyline e escrita no DXF na camada ARRUAMENTO", () => {
  const anel = bufferLinha([[0, 0], [10, 0]], 2);
  assert.ok(anel.length >= 4);
  assert.ok(anel.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)));
  const ys = anel.map((q) => q[1]);
  assert.ok(Math.abs(Math.max(...ys) - 2) < 0.01 && Math.abs(Math.min(...ys) + 2) < 0.01);
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  proj.postes.push(editor.criarPosteEditor ? criarPoste({ numero: 1, x: 0, y: 0, operacao: "Instalar", tipo: "DT", altura: 12, esforco: "600" }) : null);
  proj.arruamento = { fonte: "OpenStreetMap", vias: 1, extensaoKm: 0.01, nomesCount: 1, polylines: [anel], nomes: [{ texto: "Rua Teste", x: 5, y: 0, rot: 0, h: 2.5 }] };
  const saida = escreverDxf(proj);
  assert.match(saida, /2\nARRUAMENTO\n70\n0\n62\n7/);
  assert.match(saida, /LWPOLYLINE\n[\s\S]{0,120}\n8\nARRUAMENTO\n62\n7\n/);
  assert.match(saida, /Rua Teste/);
});


test("anotacao de cabo no padrao CadSuite: bolha ao instalar, X ao remover, metragem abaixo e guia no meio", () => {
  const base = { rede: "MT", origem: 1, destino: 2, metragem: 10, descricao: "3x1/0-13,8kV", operacao: "Instalando" };
  const ini = [0, 0], fim = [100, 0];
  const inst = anotacaoCabo(base, { ini, fim, indice: 0, totalMt: 1, totalBt: 0, mostrarMetragem: true });
  assert.ok(inst.bolha);
  assert.equal(inst.riscos.length, 0);
  assert.ok(inst.guia && Math.abs(inst.guia.x2 - 50) < 1e-6 && Math.abs(inst.guia.y2) < 1e-6);
  const desc = inst.elementos.find((e) => e.elemento === "");
  const met = inst.elementos.find((e) => e.elemento === "METRAGEM");
  assert.ok(desc.y > 0); // MT acima do vao
  assert.ok(met.y < desc.y);
  assert.equal(met.texto, "10 m");

  const rem = anotacaoCabo({ ...base, operacao: "Removendo" }, { ini, fim });
  assert.equal(rem.bolha, null);
  assert.equal(rem.riscos.length, 2);
  assert.ok(rem.riscos.every((r) => r.cor === 1));

  const sub = anotacaoCabo({ ...base, operacao: "Substituindo", descricaoRemover: "CA4" }, { ini, fim });
  assert.ok(sub.bolha);
  assert.equal(sub.riscos.length, 2);
  assert.ok(sub.elementos.some((e) => e.texto === "CA4"));

  // BT fica abaixo do vao
  const bt = anotacaoCabo({ ...base, rede: "BT" }, { ini, fim });
  assert.ok(bt.elementos[0].y < 0);
  const ctx = contextoAnotacoesCabos([{ ...base, origem: 1, destino: 2, rede: "MT" }, { ...base, origem: 1, destino: 2, rede: "BT" }]);
  assert.equal(ctx.size, 2);
  assert.ok([...ctx.values()].every((v) => v.totalMt === 1 && v.totalBt === 1 && v.indice === 0));
});

test("DXF CadSuite: camadas cor 7, estilo Arial, ponto do poste (circulo+hatch) e bolha de cabo", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  const a = criarPoste({ numero: 1, x: 0, y: 0, operacao: "Instalar", tipo: "DT", altura: 12, esforco: "600" });
  const b = criarPoste({ numero: 2, x: 50, y: 0, operacao: "Manter", tipo: "DT", altura: 12, esforco: "600" });
  proj.postes.push(a, b);
  proj.trechos.push({ rede: "MT", origem: 1, destino: 2, operacao: "Instalando", condutor: "P70", fases: "ABC", metragem: 50, descricao: "3xA70P(7,94)-13,8kV", inicio: [0, 0], fim: [50, 0] });
  const saida = escreverDxf(proj);
  assert.match(saida, /2\nPOSTE_INSTALANDO\n70\n0\n62\n7\n6\nCONTINUOUS/);
  assert.match(saida, /2\nCADSUITE\n70\n0\n40\n0\n41\n1\n50\n0\n71\n0\n42\n0\n3\narial\.ttf/);
  assert.match(saida, /\nCIRCLE\n[\s\S]{0,160}\n40\n0\.3346/);
  assert.match(saida, /\nHATCH\n[\s\S]{0,400}SOLID/);
  assert.match(saida, /AcDbPolyline\n90\n8\n70\n1\n10/);
  assert.match(saida, /GUIA_ANOT/);
});


test("ramais na anotacao do poste (cor 3) e XDATA RAMAIS", () => {
  assert.deepEqual(linhasRamaisPoste({ ramais: "RT 03 AA\nRM 2 bc\nLivre" }), ["RT - 03 AA", "RM - 02 BC", "Livre"]);
  const base = { id: "P1", x: 0, y: 0, rotacao: 0, codigoDescricao: "12m 600D", estruturasManter: ["N3"],
    estruturasInstalar: [], estruturasRemover: ["B1"], baterramento: "H1", ramais: "RT 03 AA" };
  const an = anotacaoPoste({ ...base, operacao: "Manter" }, {});
  const ram = an.linhas.find((l) => l.texto === "RT - 03 AA");
  assert.ok(ram && ram.cor === 3 && ram.riscado === false);
  const rem = anotacaoPoste({ ...base, operacao: "Remover" }, {});
  assert.equal(rem.linhas.find((l) => l.texto === "B1").riscado, true);
  assert.equal(rem.linhas.find((l) => l.texto === "P1").riscado, false);
  assert.equal(rem.linhas.find((l) => l.texto === "RT - 03 AA").riscado, false);
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  proj.postes.push(criarPoste({ numero: 1, x: 0, y: 0, operacao: "Manter", tipo: "DT", altura: 12, esforco: "600", ramais: "RT 03 AA" }));
  const saida = escreverDxf(proj);
  assert.match(saida, /RAMAIS\n1000\nRT 03 AA/);
});

test("MTEXT livre: snapshot, escrita DXF com camada TEXTOS, cor, altura e rotacao", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  S.projeto = proj;
  editor.resetarEditor();
  editor.adicionarTextoEditor({ x: 10, y: 20, rot: 15, h: 4.5, cor: 1, texto: "Linha 1\nLinha 2" });
  assert.equal(proj.textos.length, 1);
  assert.equal(proj.textos[0].cor, 1);
  const snap = snapshotEditavel(proj);
  editor.atualizarTextoEditor(0, { texto: "Alterado", h: 6 });
  assert.equal(proj.textos[0].texto, "Alterado");
  restaurarEditavel(proj, snap);
  assert.equal(proj.textos[0].texto, "Linha 1\nLinha 2");
  assert.equal(proj.textos[0].h, 4.5);
  const saida = escreverDxf(proj);
  assert.match(saida, /2\nTEXTOS\n70\n0\n62\n7/);
  assert.match(saida, /MTEXT\n[\s\S]{0,160}\n8\nTEXTOS\n62\n1\n100\nAcDbMText\n[\s\S]{0,80}\n40\n4\.5\n/);
  assert.match(saida, /Linha 1\\PLinha 2/);
  assert.match(saida, /\n50\n15\n/);
});

test("poste substituindo: bloco removido com posicao propria e snapshot", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  const a = criarPoste({ numero: 1, x: 100, y: 200, operacao: "Substituir", tipo: "DT", altura: 12, esforco: "600", blocoRemovidoPos: [103, 205] });
  proj.postes.push(a);
  const saida = escreverDxf(proj);
  assert.match(saida, /POSTE_REMOVIDO/);
  assert.match(saida, /\n2\nPOSTE_DT_R\n10\n103\n20\n205/);
  const snap = snapshotEditavel(proj);
  a.blocoRemovidoPos = null;
  restaurarEditavel(proj, snap);
  assert.deepEqual(proj.postes[0].blocoRemovidoPos, [103, 205]);
});

test("atalhos configuraveis: padrao, alterar, conflito e acao do evento", () => {
  carregarAtalhos();
  assert.ok(S.editor.atalhos.selecionar === "V");
  assert.equal(normalizarCombo("ctrl+shift+z"), "Ctrl+Shift+Z");
  assert.equal(acaoDoEvento({ key: "v", ctrlKey: false, altKey: false, shiftKey: false }), "selecionar");
  const res = definirAtalho("selecionar", "Ctrl+Shift+K");
  assert.equal(res.ok, true);
  assert.equal(S.editor.atalhos.selecionar, "Ctrl+Shift+K");
  assert.equal(acaoDoEvento({ key: "K", ctrlKey: true, altKey: false, shiftKey: true }), "selecionar");
  const conf = definirAtalho("mover", "Ctrl+Shift+K");
  assert.equal(conf.ok, false);
  assert.ok(conf.conflito === "selecionar");
  assert.equal(ACOES_ATALHO.find((x) => x.id === "texto").padrao, "T");
  assert.equal(ACOES_ATALHO.find((x) => x.id === "anotacao").padrao, "R");
  carregarAtalhos();
});


test("linha de comando: parser de comandos, aliases e argumentos", () => {
  let r = resolverComando("poste 770100.5, 9005100.25");
  assert.equal(r.acao, "poste");
  assert.deepEqual(r.args, ["770100.5,", "9005100.25"]);
  r = resolverComando("CMT 1 2");
  assert.equal(r.acao, "cabo-mt");
  assert.deepEqual(r.args, ["1", "2"]);
  assert.equal(resolverComando("cabo bt P3 P4").acao, "cabo");
  assert.equal(resolverComando("?").acao, "ajuda");
  assert.equal(resolverComando("TEXTO Ola mundo").resto, "Ola mundo");
  assert.equal(resolverComando("organizar").acao, "organizar");
  assert.ok(resolverComando("xyz123").erro);
  assert.ok(buscarComandos("cabo").some((c) => c.nome === "CABOMT"));
  assert.ok(buscarComandos("dx").some((c) => c.nome === "DXF"));
  assert.ok(COMANDOS.length > 25);
});


test("lerDxf: bloco aninhado (INSERT dentro de bloco) transforma pontos sem erro", () => {
  const L = []; const p = (c, v) => L.push(String(c), String(v));
  p(0, "SECTION"); p(2, "BLOCKS");
  p(0, "BLOCK"); p(2, "Inner"); p(70, 0); p(10, 0); p(20, 0); p(30, 0);
  p(0, "LINE"); p(8, "0"); p(10, 0); p(20, 0); p(11, 1); p(21, 0);
  p(0, "ENDBLK");
  p(0, "BLOCK"); p(2, "Outer"); p(70, 0); p(10, 0); p(20, 0); p(30, 0);
  p(0, "INSERT"); p(8, "0"); p(2, "Inner"); p(10, 10); p(20, 0); p(41, 1); p(42, 1); p(50, 0);
  p(0, "ENDBLK");
  p(0, "ENDSEC");
  p(0, "SECTION"); p(2, "ENTITIES");
  p(0, "INSERT"); p(8, "0"); p(2, "Outer"); p(10, 100); p(20, 0); p(41, 1); p(42, 1); p(50, 0);
  p(0, "ENDSEC"); p(0, "EOF");
  const res = lerDxf(L.join("\n"), {});
  const ent = res.desenho.find((e) => e.tipo === "INSERT");
  assert.ok(ent && ent.prims.length === 1);
  const pts = ent.prims[0].pts;
  assert.equal(pts[0][0], 110);
  assert.equal(pts[1][0], 111);
  assert.ok(Array.isArray(pts[0]));
});


test("anotacao original preservada no DXF CadSuite, offset no snapshot e Manter sem rotulo duplicado", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  S.projeto = proj;
  proj.postes.push(criarPoste({ numero: 1, x: 0, y: 0, operacao: "Manter", tipo: "DT", altura: 12, esforco: "600", estruturasManter: ["N3"] }));
  proj.postes.push(criarPoste({ numero: 2, x: 50, y: 0, operacao: "Instalar", tipo: "DT", altura: 12, esforco: "600", estruturasInstalar: ["N3"] }));
  editor.criarCaboEditor("MT", 1, 2);
  const dxf = escreverDxf(proj);
  const lido = lerDxf(dxf, {});
  assert.ok(lido.blocos.length === 2 && lido.blocos.every((b) => b.anotacaoOriginal));
  assert.ok(lido.blocos.every((b) => Array.isArray(b.anotacaoPos)));
  assert.ok(lido.cabos.length === 1 && lido.cabos[0].anotacaoOriginal && Array.isArray(lido.cabos[0].anotacaoPos));
  const proj2 = analisar({ dxf: lido, xlsx: null, opcoes: {} });
  assert.ok(proj2.postes.every((p) => p.anotacaoOriginal && Array.isArray(p.anotacaoPos)));
  assert.ok(proj2.trechos[0].anotacaoOriginal && Array.isArray(proj2.trechos[0].anotacaoPos));
  const p1 = proj2.postes.find((p) => p.numero === 1);
  p1.anotacaoOffset = [3, -2];
  const snap = snapshotEditavel(proj2);
  proj2.postes = []; proj2.trechos = [];
  restaurarEditavel(proj2, snap, true);
  const pr = proj2.postes.find((p) => p.numero === 1);
  assert.deepEqual(pr.anotacaoOffset, [3, -2]);
  assert.equal(pr.anotacaoOriginal, true);
  const an = anotacaoPoste(pr, {});
  assert.equal(an.rotulo, null);
  assert.equal(an.linhas.filter((l) => l.texto === pr.id).length, 1);
  assert.ok(an.sublinhado);
});


test("XDATA CadSuite: le campos completos do poste e do cabo (modal preenchido)", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  S.projeto = proj;
  proj.postes.push(criarPoste({
    numero: 27, x: 0, y: 0, operacao: "Manter", tipo: "DT", altura: 12, esforco: "2000",
    estruturasManter: ["N4"], estruturasInstalar: ["N3"], baterramento: "Z163309",
    ramais: "RT 03 AA\nRM 02 BC",
  }));
  proj.postes.push(criarPoste({ numero: 28, x: 50, y: 0, operacao: "Instalar", tipo: "DT", altura: 12, esforco: "600", estruturasInstalar: ["N3-TT"] }));
  editor.criarCaboEditor("MT", 27, 28);
  S.projeto.trechos[0].operacao = "Substituindo";
  S.projeto.trechos[0].condutor = "3xS2/0-13,8kV";
  S.projeto.trechos[0].descricao = "3xS2/0-13,8kV";
  S.projeto.trechos[0].condutorRemover = "CA4";
  S.projeto.trechos[0].descricaoRemover = "CA4";
  S.projeto.trechos[0].metragemRemover = 44;
  const dxf = escreverDxf(proj);
  const lido = lerDxf(dxf, {});
  assert.ok(lido.temXdataCadsuite);
  assert.ok(!lido.desenho.some((e) => e.vinculoProjeto && e.papel === "CABO" && e.elemento === "VAO"));
  assert.ok(lido.desenho.some((e) => e.vinculoProjeto && e.papel === "CABO"));
  const b27 = lido.blocos.find((b) => b.numero === 27);
  assert.equal(b27.operacao, "Manter");
  assert.equal(b27.tipo, "DT");
  assert.equal(b27.altura, 12);
  assert.equal(b27.esforco, "2000");
  assert.deepEqual(b27.estruturasManter, ["N4"]);
  assert.deepEqual(b27.estruturasInstalar, ["N3"]);
  assert.equal(b27.baterramento, "Z163309");
  assert.equal(b27.ramais, "RT 03 AA\nRM 02 BC");
  assert.equal(lido.cabos[0].condutor, "3xS2/0-13,8kV");
  assert.equal(lido.cabos[0].condutorRemover, "CA4");
  assert.equal(lido.cabos[0].metragemRemover, 44);
  const proj2 = analisar({ dxf: lido, xlsx: null, opcoes: {} });
  const p27 = proj2.postes.find((p) => p.numero === 27);
  assert.equal(p27.codigoDescricao, "122000D");
  assert.deepEqual(p27.estruturasManter, ["N4"]);
  assert.deepEqual(p27.estruturasInstalar, ["N3"]);
  assert.equal(p27.baterramento, "Z163309");
  assert.equal(p27.ramais, "RT 03 AA\nRM 02 BC");
  const p28 = proj2.postes.find((p) => p.numero === 28);
  assert.equal(p28.operacao, "Instalar");
  assert.deepEqual(p28.estruturasInstalar, ["N3-TT"]);
  assert.equal(proj2.trechos[0].condutorRemover, "CA4");
  assert.equal(proj2.trechos[0].metragemRemover, 44);
});

test("MTEXT com quebras de linha (\\P) e preservado ao ler o DXF", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  proj.textos = [{ x: 1, y: 2, rot: 0, h: 1.3, cor: 7, texto: "linha 1\nlinha 2" }];
  const lido = lerDxf(escreverDxf(proj), {});
  const ent = lido.desenho.find((e) => e.camada === "TEXTOS" && (e.prims || []).some((p) => p.t === "text"));
  assert.ok(ent);
  assert.equal(ent.prims.find((p) => p.t === "text").txt, "linha 1\nlinha 2");
});

test("realocar estrutura: campos CadSuite, bolha com divisor/realocadas, guia vinculada e XDATA", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  S.projeto = proj;
  proj.postes.push(criarPoste({
    numero: 20, x: 0, y: 0, operacao: "Substituir", tipo: "DT", altura: 12, esforco: "400",
    estruturasInstalar: ["CEJ2", "FLBIT", "ITF-R", "ATRINT"], estruturasRemover: ["8150D", "B4-BT"],
    realocar: true, estruturasRealoca: ["LD"], realocarRemover: true, estruturasRealocarRemover: ["LD"],
    baterramento: "B039890", ramais: "RM - 11 AC\nRM - 02 AA",
  }));
  const p = proj.postes[0];
  const an = anotacaoPoste(p, { x: 0, y: 0, rotacao: 0, semiLargura: 2, semiAltura: 1.75 });
  assert.ok(an.bolha && an.divisor && an.guia);
  const realoca = an.linhas.find((l) => l.texto === "LD" && l.realoca && !l.riscado);
  assert.ok(realoca);
  assert.ok(realoca.y < an.divisor.y1, "realocada fica abaixo do divisor");
  assert.ok(realoca.y > an.bolha.base, "realocada fica dentro da bolha");
  const riscadas = an.linhas.filter((l) => l.riscado);
  assert.equal(riscadas.length, 2);
  assert.ok(riscadas.every((l) => l.y < an.bolha.base), "removidas ficam abaixo da bolha");
  assert.ok(an.linhas.find((l) => l.texto === "RM - 02 AA" && l.cor === 3));

  const lido = lerDxf(escreverDxf(proj), {});
  const b = lido.blocos.find((q) => q.numero === 20);
  assert.equal(b.realocar, true);
  assert.deepEqual(b.estruturasRealoca, ["LD"]);
  assert.equal(b.realocarRemover, true);
  assert.deepEqual(b.estruturasRealocarRemover, ["LD"]);
  assert.ok(lido.desenho.some((e) => e.papel === "LINHA" && e.vinculoProjeto && e.vinculoProjeto.numero === 20));

  const proj2 = analisar({ dxf: lido, xlsx: null, opcoes: {} });
  const p2 = proj2.postes.find((q) => q.numero === 20);
  assert.equal(p2.anotacaoOriginal, true);
  assert.equal(p2.realocar, true);
  assert.deepEqual(p2.estruturasRealoca, ["LD"]);
  assert.equal(p2.realocarRemover, true);
  assert.deepEqual(p2.estruturasRealocarRemover, ["LD"]);
  const vinc = proj2.desenho.filter((e) => e.vinculoProjeto && e.vinculoProjeto.numero === 20);
  assert.ok(vinc.some((e) => e.papel === "ANOTACAO" && e.tipo === "LWPOLYLINE" && e.prims[0].pts.length === 2), "divisor");
  assert.ok(vinc.some((e) => e.papel === "LINHA" && e.tipo === "LINE"), "guia");
  const snap = snapshotEditavel(proj2);
  p2.estruturasRealoca = []; p2.realocar = false;
  restaurarEditavel(proj2, snap);
  assert.deepEqual(proj2.postes.find((q) => q.numero === 20).estruturasRealoca, ["LD"]);
  assert.equal(proj2.postes.find((q) => q.numero === 20).realocar, true);
});


function dxfHatchLt() {
  const L = [];
  const p = (c, v) => L.push(String(c), String(v));
  p(0, "SECTION"); p(2, "TABLES");
  p(0, "TABLE"); p(2, "LAYER");
  p(0, "LAYER"); p(2, "06- CERCADO"); p(70, 0); p(62, 252); p(6, "CERCA");
  p(0, "ENDTAB");
  p(0, "TABLE"); p(2, "LTYPE");
  p(0, "LTYPE"); p(2, "DASHED"); p(70, 0); p(3, "dash"); p(72, 65); p(73, 2); p(40, 0.75);
  p(49, 0.5); p(74, 0); p(49, -0.25); p(74, 0);
  p(0, "ENDTAB"); p(0, "ENDSEC");
  p(0, "SECTION"); p(2, "BLOCKS");
  p(0, "BLOCK"); p(2, "POSTE_X"); p(70, 0); p(10, 0); p(20, 0); p(30, 0);
  p(0, "HATCH"); p(8, "0"); p(2, "JIS_WOOD"); p(70, 0); p(71, 0);
  p(91, 1); p(92, 7); p(72, 0); p(73, 1); p(93, 4);
  p(10, 0); p(20, 0); p(10, 2); p(20, 0); p(10, 2); p(20, 1); p(10, 0); p(20, 1);
  p(97, 0); p(75, 1); p(76, 1); p(52, 0); p(41, 0.15);
  p(78, 1); p(53, 45); p(43, 0.02); p(44, -0.005); p(45, -0.075); p(46, 0.075); p(79, 0); p(47, 0.008);
  p(98, 1); p(10, 1); p(20, 0.5);
  p(0, "ENDBLK");
  p(0, "BLOCK"); p(2, "SECC_CERCA"); p(70, 0); p(10, 0); p(20, 0); p(30, 0);
  p(0, "CIRCLE"); p(8, "0"); p(10, 0); p(20, 0); p(40, 1.49);
  p(0, "LINE"); p(8, "0"); p(10, -1); p(20, 0); p(11, 1); p(21, 0);
  p(0, "ENDBLK"); p(0, "ENDSEC");
  p(0, "SECTION"); p(2, "ENTITIES");
  p(0, "INSERT"); p(2, "POSTE_X"); p(8, "0"); p(10, 100); p(20, 200);
  p(0, "INSERT"); p(2, "SECC_CERCA"); p(8, "06- CERCADO"); p(10, 300); p(20, 400);
  p(0, "LINE"); p(8, "06- CERCADO"); p(10, 0); p(20, 0); p(11, 10); p(21, 0); p(6, "CERCA"); p(48, 2.5);
  p(0, "SOLID"); p(8, "0"); p(10, 0); p(20, 0); p(11, 1); p(21, 0); p(12, 0); p(22, 1); p(13, 1); p(23, 1);
  p(0, "ENDSEC"); p(0, "EOF");
  return L.join("\n");
}

test("visualizador: hatch com padrao (JIS_WOOD), SOLID em ordem e linetype CERCA", () => {
  const dxf = lerDxf(dxfHatchLt(), { toleranciaPoste: 5 });
  assert.deepEqual(dxf.ltDefs.CERCA, { pattern: [1.2, -0.13, 0, -0.13], complex: true, marker: "X", markerScale: 0.25 });
  assert.equal(dxf.ltDefs.DASHED.pattern.length, 2);
  const poste = dxf.desenho.find((e) => e.bloco === "POSTE_X");
  assert.ok(poste);
  const h = poste.prims.find((p) => p.t === "hatch");
  assert.ok(h, "hatch JIS_WOOD presente");
  assert.equal(h.solid, false);
  assert.equal(h.patternName, "JIS_WOOD");
  assert.equal(h.loops.length, 1);
  assert.deepEqual(h.loops[0], [[100, 200], [102, 200], [102, 201], [100, 201]]);
  assert.equal(h.lines.length, 1);
  assert.equal(h.lines[0].angle, 45);
  assert.ok(Math.abs(h.lines[0].offset[0] + 0.075) < 1e-6);
  const secc = dxf.desenho.find((e) => e.bloco === "SECC_CERCA");
  assert.ok(secc && secc.prims.some((p) => p.t === "circle" && p.c[0] === 300 && p.r === 1.49));
  const linha = dxf.desenho.find((e) => e.tipo === "LINE" && e.camada === "06- CERCADO");
  assert.equal(linha.prims[0].lt, "CERCA");
  assert.equal(linha.prims[0].ltS, 2.5);
  const sol = dxf.desenho.find((e) => e.tipo === "SOLID");
  assert.equal(sol.prims[0].fill, true);
  assert.deepEqual(sol.prims[0].pts, [[0, 0], [1, 0], [1, 1], [0, 1]]);
});

test("visualizador: bolha da cerca (bloco) selecionavel pelo interior", () => {
  const antigo = {
    projeto: S.projeto, picks: S.picks, view: S.view,
    mostrar: S.editor.mostrarDesenho,
  };
  try {
    const ent = {
      tipo: "INSERT", bloco: "SECC_CERCA", camada: "06- CERCADO", insercao: [10, 10],
      prims: [
        { t: "circle", c: [10, 10], r: 1.6, lt: "CERCA" },
        { t: "poly", pts: [[9, 10], [11, 10]], closed: false },
      ],
    };
    S.projeto = { desenho: [ent] };
    S.view = { scale: 10, ox: 0, oy: 0 };
    S.editor.mostrarDesenho = true;
    // tela: centro (100,-100), raio 16 px
    S.picks = { entidades: [{ entIdx: 0, x1: 80, y1: -120, x2: 120, y2: -80 }] };
    const hit = pickEntidadeDxfAt(100, -100);
    assert.ok(hit && hit.entIdx === 0, "clique no centro da bolha seleciona o bloco");
    assert.equal(pickEntidadeDxfAt(125, -100), null, "fora do circulo nao seleciona");
  } finally {
    S.projeto = antigo.projeto; S.picks = antigo.picks; S.view = antigo.view;
    S.editor.mostrarDesenho = antigo.mostrar;
  }
});

test("anotacao: bolha proporcional ao CadSuite e escala individual por poste/cabo", () => {
  const base = {
    id: "P6", numero: 6, x: 100, y: 200, rotacao: 0, operacao: "Instalar",
    tipo: "DT", altura: 12, esforco: "600", codigoDescricao: "120D",
    estruturasManter: [], estruturasInstalar: [], estruturasRemover: [],
    estruturasRealoca: [], estruturasRealocarRemover: [], ramais: "",
  };
  const ctx = { x: 100, y: 200, rotacao: 0, semiLargura: 2, semiAltura: 2 };
  const an = anotacaoPoste(base, ctx);
  assert.equal(an.linhas.length, 1);
  assert.equal(an.linhas[0].texto, "120D");
  assert.ok(Math.abs(an.bolha.altura - 2.5333333) < 0.002, "altura 2.533 (1.733 + 2*0.4)");
  assert.ok(an.bolha.largura > 4.95 && an.bolha.largura < 5.35, "largura ~5.04 (DWG real 5.043)");
  const p9 = { ...base, codigoDescricao: "12600D", estruturasInstalar: ["N3", "N1"] };
  const an9 = anotacaoPoste(p9, ctx);
  assert.equal(an9.linhas[0].texto, "12600D, N3, N1");
  assert.ok(an9.bolha.largura > 13.1 && an9.bolha.largura < 13.9, "largura ~13.5 (DWG real 13.48)");
  const an9x2 = anotacaoPoste({ ...p9, escalaAnotacao: 2 }, ctx);
  assert.equal(an9x2.linhas[0].h, 2.6);
  assert.ok(Math.abs(an9x2.bolha.altura - an9.bolha.altura * 2) < 1e-6);
  assert.ok(Math.abs(an9x2.bolha.largura - an9.bolha.largura * 2) < 1e-6);

  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  const p = criarPoste({ numero: 1, x: 0, y: 0, operacao: "Instalar", tipo: "DT", altura: 12, esforco: "600", escalaAnotacao: 1.5 });
  assert.equal(p.escalaAnotacao, 1.5);
  proj.postes.push(p);
  S.projeto = proj;
  editor.resetarEditor();
  const snap = snapshotEditavel(proj);
  p.escalaAnotacao = 0.75;
  restaurarEditavel(proj, snap);
  assert.equal(proj.postes[0].escalaAnotacao, 1.5);
  const t = criarTrecho({ rede: "MT", origem: 1, destino: 2, operacao: "Instalando", condutor: "A", descricao: "A", escalaAnotacao: 1.25, inicio: [0, 0], fim: [10, 0] });
  assert.equal(t.escalaAnotacao, 1.25);
  const cab = anotacaoCabo({ ...t, escalaAnotacao: 1 }, { ini: [0, 0], fim: [10, 0] });
  const cab2 = anotacaoCabo({ ...t, escalaAnotacao: 2 }, { ini: [0, 0], fim: [10, 0] });
  assert.ok(Math.abs(cab2.alturaTexto - cab.alturaTexto * 2) < 1e-9);
  assert.ok(Math.abs((cab2.bolha.x2 - cab2.bolha.x1) - (cab.bolha.x2 - cab.bolha.x1) * 2) < 1e-6);

  proj.postes[0].escalaAnotacao = 2;
  const dxf = escreverDxf(proj);
  assert.match(dxf, /\n40\n2\.6\n/);
  assert.match(dxf, /ESCALA_ANOTACAO\n1000\n2/);
});


test("fase C/D: atalho do painel lateral, comando CALCULAR e estado do calculo", () => {
  const a = ACOES_ATALHO.find((x) => x.id === "sidebar");
  assert.ok(a && a.padrao === "Ctrl+B");
  assert.equal(resolverComando("PAINEL").acao, "sidebar");
  assert.equal(resolverComando("CALCULAR").acao, "calcular");
  assert.equal(resolverComando("CALC").acao, "calcular");
  assert.equal(S.calculo.mostrarVisual, true);
  assert.equal(S.calculo.area, "urbana");
});

test("desenho livre: criar linha/polilinha/retangulo/circulo/arco, undo/redo e DXF", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  S.projeto = proj;
  editor.resetarEditor();
  let criadas = [];
  editor.executar("Desenhar formas", () => {
    criadas = [
      editor.adicionarEntidadeDesenho(editor.criarEntidadeLinha([0, 0], [10, 0], 7)),
      editor.adicionarEntidadeDesenho(editor.criarEntidadePolilinha([[0, 0], [5, 5], [10, 0]], false, 1)),
      editor.adicionarEntidadeDesenho(editor.criarEntidadeRetangulo([1, 1], [3, 2], 3)),
      editor.adicionarEntidadeDesenho(editor.criarEntidadeCirculo([20, 20], 5, 7)),
      editor.adicionarEntidadeDesenho(editor.criarEntidadeArco([0, 0], 5, 0, 90, 7)),
    ];
  }, {});
  assert.equal(proj.desenho.length, 5);
  assert.ok(criadas.every((e) => e && e.usuario && e.camada === "DESENHO"));
  assert.equal(proj.desenho.filter((e) => e.usuario).length, 5);
  const circ = proj.desenho.find((e) => e.tipo === "CIRCLE");
  assert.equal(circ.prims[0].r, 5);
  assert.equal(proj.desenho.find((e) => e.tipo === "ARC").prims[0].pts.length >= 8, true);

  const saida = escreverDxf(proj);
  assert.match(saida, /2\nDESENHO\n70\n0\n62\n7\n/);
  assert.match(saida, /\n0\nLWPOLYLINE\n5\n[0-9A-F]+\n330\n1F\n100\nAcDbEntity\n8\nDESENHO\n/);
  assert.match(saida, /\n0\nCIRCLE\n5\n[0-9A-F]+\n330\n1F\n100\nAcDbEntity\n8\nDESENHO\n/);
  const back = lerDxf(saida, { toleranciaPoste: 5 });
  assert.equal(back.desenho.length, 5);
  assert.ok(back.desenho.some((e) => e.tipo === "CIRCLE" && Math.abs(e.prims[0].r - 5) < 1e-6));

  assert.equal(editor.desfazer({}), true);
  assert.equal(proj.desenho.length, 0);
  assert.equal(editor.refazer({}), true);
  assert.equal(proj.desenho.length, 5);
});

test("compatibilidade: diagnostico DWG/DXF/XLSX, comandos de desenho e round-trip", () => {
  const texto = dxfSintetico();
  const d = diagnosticoDxf(texto);
  assert.equal(d.versao, "");
  assert.ok(d.tipos.some(([t, n]) => t === "INSERT" && n === 2));
  assert.ok(d.tipos.some(([t, n]) => t === "MTEXT" && n === 1));

  const dxf = lerDxf(texto, { toleranciaPoste: 5 });
  const projeto = analisar({ dxf: { ...dxf, caminho: "sintetico.dxf" }, xlsx: null, opcoes: {} });
  const diag = diagnosticarCompatibilidade({
    dxfTexto: texto, dxfRes: dxf, projeto,
    xls: { abas: ["Postes", "Rede MT"], postes: [1, 2], redes: [1], redesSemDados: [], estruturas: [], equipamentos: [], faltando: [], utmZona: 24 },
    dwgInfo: { nome: "TESTE.dwg", conversor: "acadrust" },
  });
  assert.equal(diag.dwg.conversor, "acadrust");
  assert.equal(diag.dxf.blocos, 2);
  assert.equal(diag.dxf.cabos, 1);
  assert.equal(diag.xlsx.abas, 2);
  assert.equal(diag.saida.roundTripOk, true);
  assert.equal(diag.saida.postes, 2);
  assert.equal(diag.saida.trechos, 1);

  assert.equal(resolverComando("LINHA").acao, "linha");
  assert.equal(resolverComando("PL").acao, "polilinha");
  assert.equal(resolverComando("REC").acao, "retangulo");
  assert.equal(resolverComando("CIRCULO").acao, "circulo");
  assert.equal(resolverComando("ARC").acao, "arco");
  assert.equal(resolverComando("DIAGNOSTICO").acao, "diagnostico");
  assert.equal(resolverComando("NOVO").acao, "novo");
  assert.equal(resolverComando("DAN").acao, "dan");
  assert.equal(resolverComando("GEO").acao, "geo");
  assert.equal(resolverComando("LAYOUT").acao, "layout");
  assert.ok(ACOES_ATALHO.some((x) => x.id === "linha" && x.padrao === "L"));
});

test("MTEXT livre: caixa com quebra, alinhamento, estilo e propriedades", () => {
  assert.equal(normalizarEstilo("romans"), "ROMANS");
  assert.ok(ESTILOS_TEXTO.some((e) => e.id === "ARIAL"));
  const linhas = envolverTexto("uma frase bem comprida para quebrar na caixa", 5, 1);
  assert.ok(linhas.length > 1, "deve quebrar em mais de uma linha");
  const t = { texto: "abc def", x: 10, y: 20, rot: 30, h: 2, largura: 0, halign: "center", valign: "middle" };
  const box = caixaTexto(t);
  assert.ok(box.w > 0 && box.y0 < 0 && box.y1 > 0);
  t.halign = "left"; t.valign = "top"; t.largura = 10;
  const box2 = caixaTexto(t);
  assert.equal(box2.x0, 0);
  assert.equal(box2.y1, 0);
  assert.equal(box2.w, 10);
  const w = localParaMundo(t, 4, 3), l = mundoParaLocal(t, w[0], w[1]);
  assert.ok(Math.abs(l[0] - 4) < 1e-9 && Math.abs(l[1] - 3) < 1e-9);
  // criar e atualizar texto pelo editor
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  S.projeto = proj;
  editor.resetarEditor();
  const novo = editor.adicionarTextoEditor({ x: 1, y: 2, h: 3, cor: 2, texto: "ola", estilo: "ROMANS", halign: "left", valign: "top", largura: 5 });
  assert.equal(novo.estilo, "ROMANS");
  assert.equal(novo.largura, 5);
  editor.atualizarTextoEditor(0, { h: 4, estilo: "ARIAL", halign: "right", valign: "bottom", largura: 0 });
  assert.equal(proj.textos[0].h, 4);
  assert.equal(proj.textos[0].estilo, "ARIAL");
  assert.equal(proj.textos[0].largura, 0);
  const dxfOut = escreverDxf(proj);
  assert.match(dxfOut, /2\nROMANS\n/);
  assert.match(dxfOut, /\n7\nARIAL\n50\n/);
  assert.match(dxfOut, /41\n0\n71\n9\n/); // largura 0 e attachment inferior direito (row 2, col 2)
});

test("georreferenciamento: transformacao UTM e mapa para desenho em coordenadas locais", () => {
  const proj = { postes: [{ x: 0, y: 0 }, { x: 100, y: 0 }], trechos: [] };
  assert.equal(temGeo(proj), false);
  assert.equal(calcularGeom(proj, { scale: 1, ox: 0, oy: 0 }, 800, 600), null);
  definirGeo(proj, { zona: 24, hemisferio: "S", baseLocalX: 10, baseLocalY: 20, baseUtmX: 770000, baseUtmY: 8999000, escala: 1, rotacao: 0 });
  assert.equal(temGeo(proj), true);
  assert.equal(proj.utmZona, 24);
  const u = utmDeDesenho(proj, 110, 20);
  assert.ok(Math.abs(u[0] - 770100) < 1e-6 && Math.abs(u[1] - 8999000) < 1e-6, `u=${u}`);
  const d = desenhoDeUtm(proj, 770100, 8999000);
  assert.ok(Math.abs(d[0] - 110) < 1e-6 && Math.abs(d[1] - 20) < 1e-6, `d=${d}`);
  const g = calcularGeom(proj, { scale: 1, ox: 400, oy: 300 }, 800, 600);
  assert.ok(g && g.z >= 2 && Number.isFinite(g.cx) && Number.isFinite(g.sxM));
});

test("cores ACI / RGB / TrueColor: conversao, rotulos e parametros", () => {
  assert.deepEqual(hexParaRgb("#112233"), [17, 34, 51]);
  assert.deepEqual(hexParaRgb("F00"), [255, 0, 0]);
  assert.equal(hexParaRgb("xyz"), null);
  assert.equal(rgbParaHex([17, 34, 51]), "#112233");
  assert.equal(rgbParaTrueColor([255, 0, 0]), 16711680);
  assert.deepEqual(trueColorParaRgb(1122867), [17, 34, 51]);
  assert.equal(trueColorParaHex(1122867), "#112233");
  assert.deepEqual(aciParaRgb(1), [255, 0, 0]);
  assert.equal(aciParaHex(1), "#ff0000");
  assert.equal(aciParaHex(255), "#ffffff");
  assert.equal(rgbParaAci([255, 0, 0]), 1);
  const c = normalizarCor("#00ff00");
  assert.equal(c.aci, 3);
  assert.equal(c.rgb, "#00ff00");
  assert.equal(c.trueColor, 65280);
  assert.deepEqual(parametrosCor(7), { aci: 7 });
  assert.deepEqual(parametrosCor({ aci: 12, rgb: "#112233", trueColor: 1122867 }), { aci: 12, rgb: "#112233", trueColor: 1122867 });
  assert.deepEqual(normalizarCor({ aci: 1 }), { aci: 1, rgb: null, trueColor: null });
  assert.equal(cssDaCor(7), "#f8fafc");
  assert.equal(cssDaCor(7, true), "#0b0d12");
  assert.equal(cssDaCor({ aci: 1, rgb: "#112233", trueColor: 1122867 }), "#112233");
  assert.match(rotuloCor({ aci: 1, rgb: "#ff0000", trueColor: 16711680 }), /RGB #FF0000 .*TC 16711680/);
  assert.match(rotuloCor(7), /Branco\/Preto/);
  // entidades do editor preservam RGB/TrueColor
  const antigo = S.projeto;
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  S.projeto = proj;
  try {
    const circ = editor.criarEntidadeCirculo([0, 0], 2, { aci: 158, rgb: "#112233", trueColor: 1122867 });
    assert.equal(circ.prims[0].aci, 158);
    assert.equal(circ.prims[0].rgb, "#112233");
    assert.equal(circ.prims[0].trueColor, 1122867);
    const tx = editor.adicionarTextoEditor({ x: 0, y: 0, texto: "cor", cor: 3, rgb: "#00ff00", trueColor: 65280 });
    assert.equal(tx.cor, 3);
    assert.equal(tx.rgb, "#00ff00");
    assert.equal(tx.trueColor, 65280);
    editor.atualizarTextoEditor(0, { cor: 7, rgb: null, trueColor: null });
    assert.equal(proj.textos[0].cor, 7);
    assert.equal(proj.textos[0].rgb, null);
    assert.equal(proj.textos[0].trueColor, null);
  } finally {
    S.projeto = antigo;
  }
});

test("DXF: TrueColor (codigo 420) ida e volta em MTEXT e entidades do desenho", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  proj.textos = [{ x: 1, y: 2, rot: 0, h: 2.5, cor: 1, rgb: "#ff0000", trueColor: 16711680, texto: "VERMELHO", estilo: "CADSUITE", halign: "center", valign: "middle", largura: 0, layer: "TEXTOS" }];
  proj.desenho = [{
    tipo: "CIRCLE", camada: "DESENHO", bloco: "", usuario: true, origemUsuario: "desenho",
    prims: [{ t: "circle", c: [3, 4], r: 1.5, fill: false, aci: 158, rgb: "#112233", trueColor: 1122867, lt: 0, ltS: 1 }],
  }];
  const dxf = escreverDxf(proj);
  assert.match(dxf, /\n62\n1\n420\n16711680\n/);
  assert.match(dxf, /\n62\n158\n420\n1122867\n/);
  const lido = lerDxf(dxf, {});
  const txt = lido.desenho.find((e) => (e.prims || []).some((p) => p.t === "text" && p.txt === "VERMELHO"));
  assert.ok(txt, "MTEXT lido");
  const pt = txt.prims.find((p) => p.t === "text");
  assert.equal(pt.trueColor, 16711680);
  assert.equal(pt.rgb, "#ff0000");
  const circ = lido.desenho.find((e) => (e.prims || []).some((p) => p.t === "circle"));
  assert.ok(circ, "CIRCLE lido");
  const cp = circ.prims.find((p) => p.t === "circle");
  assert.equal(cp.trueColor, 1122867);
  assert.equal(cp.rgb, "#112233");
  assert.equal(cp.aci, 158);
});

test("Linetype e linetype scale: entidades do desenho, tabela LTYPE e round-trip DXF", () => {
  const proj = analisar({ dxf: null, xlsx: null, opcoes: {} });
  const linha = editor.criarEntidadeLinha([0, 0], [10, 0], 7);
  assert.equal(linha.prims[0].lt, "CONTINUOUS");
  assert.equal(linha.prims[0].ltS, 1);
  linha.prims[0].lt = "DASHED";
  linha.prims[0].ltS = 2.5;
  proj.desenho = [linha];
  proj.ltDefs = { MINHA_LT: { pattern: [3, -1.5, 0, -1.5], complex: false } };
  const dxf = escreverDxf(proj);
  assert.match(dxf, /\n0\nLWPOLYLINE\n[\s\S]*?\n6\nDASHED\n48\n2\.5\n/);
  assert.match(dxf, /\n2\nMINHA_LT\n/);
  assert.match(dxf, /\n2\nCENTER\n/);
  const lido = lerDxf(dxf, {});
  assert.ok(lido.ltDefs.MINHA_LT, "linetype personalizado no round-trip");
  assert.deepEqual(lido.ltDefs.MINHA_LT.pattern.map((v) => Math.round(v * 1000) / 1000), [3, -1.5, 0, -1.5]);
  assert.ok(lido.ltDefs.DASHED && lido.ltDefs.DASHED.pattern.length === 2, "tabela LTYPE exportada");
  const ent = lido.desenho.find((e) => (e.prims || []).some((p) => p.t === "poly" && p.pts && p.pts.length === 2 && p.lt === "DASHED"));
  assert.ok(ent, "linha com linetype DASHED relida");
  const pr = ent.prims.find((p) => p.t === "poly");
  assert.equal(pr.lt, "DASHED");
  assert.equal(pr.ltS, 2.5);
  // entidade continua com escala 1 nao carrega grupos 6/48 no DXF
  const proj2 = analisar({ dxf: null, xlsx: null, opcoes: {} });
  proj2.desenho = [editor.criarEntidadeLinha([0, 0], [5, 0], 7)];
  const dxf2 = escreverDxf(proj2);
  const entidades = dxf2.slice(dxf2.lastIndexOf("0\nSECTION\n2\nENTITIES"));
  assert.ok(!/\n6\nDASHED\n/.test(entidades));
  assert.ok(!/\n48\n2\.500\n/.test(entidades));
});

test("DWG/DXF: layouts, ponto de base de bloco e ancoragem", () => {
  const L = [];
  const p = (c, v) => L.push(String(c), String(v));
  p(0, "SECTION"); p(2, "TABLES");
  p(0, "BLOCK_RECORD"); p(5, "10"); p(2, "*Model_Space");
  p(0, "BLOCK_RECORD"); p(5, "20"); p(2, "BLOCO_BASE");
  p(0, "BLOCK_RECORD"); p(5, "30"); p(2, "*Paper_Space");
  p(0, "ENDSEC");
  p(0, "SECTION"); p(2, "BLOCKS");
  p(0, "BLOCK"); p(2, "BLOCO_BASE"); p(10, 5); p(20, 5); p(30, 0);
  p(0, "LINE"); p(8, "0"); p(10, 5); p(20, 5); p(11, 15); p(21, 5);
  p(0, "ENDBLK");
  p(0, "BLOCK"); p(2, "*Paper_Space"); p(10, 0); p(20, 0); p(30, 0);
  p(0, "LINE"); p(8, "0"); p(10, 0); p(20, 0); p(11, 10); p(21, 0);
  p(0, "ENDBLK");
  p(0, "ENDSEC");
  p(0, "SECTION"); p(2, "OBJECTS");
  p(0, "LAYOUT"); p(1, ""); p(1, "LayoutTeste"); p(5, "AA"); p(330, "30");
  p(0, "ENDSEC");
  p(0, "SECTION"); p(2, "ENTITIES");
  p(0, "INSERT"); p(2, "BLOCO_BASE"); p(8, "0"); p(10, 100); p(20, 50); p(50, 0);
  p(0, "ENDSEC"); p(0, "EOF");
  const dxf = lerDxf(L.join("\n"), { toleranciaPoste: 5 });
  assert.ok(Array.isArray(dxf.layouts));
  const layout = dxf.layouts.find((l) => l.nome === "LayoutTeste");
  assert.ok(layout && layout.desenho.length === 1, "layout de papel extraido");
  assert.equal(layout.desenho[0].tipo, "LINE");
  const poly = dxf.desenho[0].prims[0];
  assert.ok(Math.abs(poly.pts[0][0] - 100) < 1e-6 && Math.abs(poly.pts[0][1] - 50) < 1e-6, "ponto de base do bloco deve ser subtraido");
  assert.ok(Math.abs(poly.pts[1][0] - 110) < 1e-6, "extremidade deslocada");
  assert.deepEqual(dxf.desenho[0].insercao, [100, 50]);
});
