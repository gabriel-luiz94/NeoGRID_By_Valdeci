use crate::cabo_mapa;
use crate::catalogo::{self, cabo};
use crate::classificador::{self, ClassificacaoPoste};
use crate::model::*;
use crate::motor;
use crate::norma;
use crate::projeto::resultado_norma_json;
use crate::tramos;
use crate::util::*;
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};

#[derive(Clone, Debug, Default)]
pub struct PosteImportado {
    pub id: String, pub altura: f64, pub rotacao: f64, pub esforco: Option<f64>,
    pub tipo_poste: String, pub estruturas: String, pub x: f64, pub y: f64,
    pub direcoes: Vec<DirecaoCalc>, pub avisos: Vec<String>,
}

#[derive(Clone, Debug, Default)]
pub struct TramoAutomaticoInfo {
    pub id: String, pub nome: String, pub rede: String, pub inicio: String, pub fim: String,
    pub tipo: String, pub postes: Vec<String>, pub vaos: Vec<f64>, pub vr: f64, pub vr5: f64,
}

/// Selecao manual do vao regulador por poste (mesma ideia do
/// "Tramo por postes"/"Vao regulador por poste" do CadSuite):
/// clique no poste alvo e depois nos postes que formam o vao regulador.
#[derive(Clone, Debug, Default)]
pub struct SelecaoPorPoste {
    pub alvo: String,
    /// Lista legada (waypoints sequenciais no sentido alvo -> ... -> ultimo).
    pub postes: Vec<String>,
    /// Postes de amarracao (limites do vao regulador) por rede.
    pub amarracoes_mt: Vec<String>,
    pub amarracoes_bt: Vec<String>,
}

#[derive(Clone, Debug, Default)]
pub struct PosteCalculoAutomatico {
    pub id: String, pub papel: String, pub origem: String, pub familia: String,
    pub estrutura_declarada: String, pub estrutura_sugerida: String, pub estrutura_sugerida_nome: String,
    pub estrutura_recomendada: String, pub calculado: bool,
    pub r: f64, pub fx: f64, pub fy: f64, pub rumo: f64, pub phi: f64, pub fator_dt: f64, pub deq: f64,
    pub forcas: Vec<ForcaCabo>, pub altura_util: f64,
    pub pode_rotacionar: bool, pub delta_rotacao: f64, pub angulo_sugerido: f64,
    pub rotacao_aproveita: bool, pub precisa_rotacionar: bool, pub esforco_atual: Option<f64>,
    pub rec_dt: Option<f64>, pub rec_circ: Option<f64>, pub rec_fibra: Option<f64>,
    pub rec_tipo: String, pub rec_valor: Option<f64>, pub eixo_maior: f64, pub eixo_menor: f64, pub zona: String,
    pub norma_ok: bool, pub norma_fonte: String, pub norma_estrutura: String, pub norma_poste: String,
    pub norma_estai_lateral: String, pub norma_estai_longitudinal: String, pub norma_aviso: String,
    pub norma_vao_max: f64, pub norma_vao: f64,
    pub tramos: Vec<String>, pub vr5s: Vec<f64>, pub divergencias: Vec<String>, pub avisos: Vec<String>,
    pub altura: f64, pub esforco: Option<f64>, pub tipo_poste: String, pub dt_ori: f64,
    pub x: f64, pub y: f64, pub dirs: Vec<DirecaoCalc>, pub resultado_norma: Option<ResultadoNorma>,
    pub resultado_tipo: String, pub norma_valor: String, pub norma_modo: String,
    pub modo_vao: String, pub modo_angulo: String, pub angulo_ref: f64, pub referencia: String,
    pub amarracao: bool,
    pub visual_cor: i32, pub visual_texto: String, pub visual_detalhe: String, pub visual_cor_detalhe: i32,
}

#[derive(Clone, Debug, Default)]
pub struct ResultadoCalculoAutomatico {
    pub mensagem: String,
    pub postes: usize, pub arestas_mt: usize, pub tramos: usize,
    pub amaracoes: usize, pub fins: usize, pub derivacoes: usize, pub passagens: usize,
    pub calculados: usize, pub divergencias: usize,
    pub lista_postes: Vec<PosteCalculoAutomatico>,
    pub lista_tramos: Vec<TramoAutomaticoInfo>,
    pub avisos: Vec<String>,
}

fn normalizar_id_amarracao(x: &Value, alvo: &str) -> Option<String> {
    let id = match x {
        Value::String(s) => {
            let t = s.trim();
            if t.is_empty() { String::new() }
            else if t.to_uppercase().starts_with('P') { t.to_uppercase() }
            else { format!("P{}", t) }
        }
        Value::Number(n) => format!("P{}", n.as_i64().unwrap_or(0)),
        _ => String::new(),
    };
    if id.is_empty() || id.eq_ignore_ascii_case(alvo) { None } else { Some(id) }
}

fn lista_amarracao(obj: &serde_json::Map<String, Value>, alvo: &str, chaves: &[&str]) -> Vec<String> {
    for k in chaves {
        if let Some(arr) = obj.get(*k).and_then(|v| v.as_array()) {
            let mut out: Vec<String> = Vec::new();
            for x in arr {
                if let Some(id) = normalizar_id_amarracao(x, alvo) {
                    if !out.iter().any(|p| p.eq_ignore_ascii_case(&id)) { out.push(id); }
                }
            }
            return out;
        }
    }
    Vec::new()
}

fn ler_selecao_por_poste(payload: &Value) -> Option<SelecaoPorPoste> {
    let pp = payload.get("porPoste")?;
    if pp.is_null() { return None; }
    if let Some(s) = pp.as_str() {
        let alvo = s.trim().to_uppercase();
        if alvo.is_empty() { return None; }
        return Some(SelecaoPorPoste { alvo, postes: Vec::new(), amarracoes_mt: Vec::new(), amarracoes_bt: Vec::new() });
    }
    let obj = pp.as_object()?;
    let alvo = obj.get("alvo").and_then(|v| v.as_str()).unwrap_or("").trim().to_uppercase();
    if alvo.is_empty() { return None; }
    let postes = lista_amarracao(obj, &alvo, &["postes"]);
    let amarracoes_mt = lista_amarracao(obj, &alvo, &["amarracoesMt", "amarracoesMT", "amarracoes_mt"]);
    let amarracoes_bt = lista_amarracao(obj, &alvo, &["amarracoesBt", "amarracoesBT", "amarracoes_bt"]);
    Some(SelecaoPorPoste { alvo, postes, amarracoes_mt, amarracoes_bt })
}

fn caminho_arestas_mt(adjacencia: &HashMap<String, Vec<usize>>, arestas: &[ArestaMt],
                      inicio: &str, fim: &str) -> Option<Vec<usize>> {
    let ini = inicio.to_lowercase();
    let obj = fim.to_lowercase();
    if ini == obj { return Some(Vec::new()); }
    let mut dist: HashMap<String, f64> = HashMap::new();
    let mut anterior: HashMap<String, (String, usize)> = HashMap::new();
    let mut visitados: HashSet<String> = HashSet::new();
    dist.insert(ini.clone(), 0.0);
    loop {
        let mut atual: Option<(String, f64)> = None;
        for (k, d) in dist.iter() {
            if visitados.contains(k) { continue; }
            if atual.as_ref().map(|(_, md)| *d < *md).unwrap_or(true) {
                atual = Some((k.clone(), *d));
            }
        }
        let (no, dno) = match atual { Some(v) => v, None => break };
        if no == obj { break; }
        visitados.insert(no.clone());
        if let Some(ligadas) = adjacencia.get(&no) {
            for &ei in ligadas {
                let a = &arestas[ei];
                let prox = if a.a_nome.eq_ignore_ascii_case(&no) { a.b_nome.to_lowercase() } else { a.a_nome.to_lowercase() };
                if visitados.contains(&prox) { continue; }
                let peso = if a.vao > 0.0 { a.vao } else { 1.0 };
                let nd = dno + peso;
                if nd < *dist.get(&prox).unwrap_or(&f64::MAX) {
                    dist.insert(prox.clone(), nd);
                    anterior.insert(prox.clone(), (no.clone(), ei));
                }
            }
        }
    }
    let mut rev: Vec<usize> = Vec::new();
    let mut cur = obj;
    let mut guard = 0;
    while cur != ini && guard < 100000 {
        let (prev, ei) = match anterior.get(&cur) { Some(v) => v.clone(), None => return None };
        rev.push(ei);
        cur = prev;
        guard += 1;
    }
    if cur != ini { return None; }
    rev.reverse();
    Some(rev)
}

/// Une os caminhos mais curtos entre o poste alvo e cada amarracao (os
/// postes onde termina o vao regulador). Assim o vao resultante e o conjunto
/// de vaos que liga as amarracoes passando pelo poste alvo.
fn montar_caminho_amarracoes(alvo: &str, amarracoes: &[String], arestas: &[ArestaMt],
                              adjacencia: &HashMap<String, Vec<usize>>) -> Result<Vec<usize>, String> {
    if amarracoes.is_empty() {
        return Err("Selecione ao menos um poste para o vao regulador.".to_string());
    }
    let alvo_l = alvo.trim().to_lowercase();
    let mut unicos: Vec<usize> = Vec::new();
    let mut vistos: HashSet<usize> = HashSet::new();
    let mut tem = false;
    for amar in amarracoes {
        let al = amar.trim().to_lowercase();
        if al.is_empty() || al == alvo_l { continue; }
        if !adjacencia.contains_key(&al) {
            return Err(format!("Poste {} nao faz parte da rede selecionada.", amar));
        }
        let leg = caminho_arestas_mt(adjacencia, arestas, alvo, amar)
            .ok_or_else(|| format!("Sem caminho entre {} e {}.", alvo, amar))?;
        tem = true;
        for ei in leg { if vistos.insert(ei) { unicos.push(ei); } }
    }
    if !tem {
        return Err("Selecione ao menos um poste para o vao regulador.".to_string());
    }
    unicos.sort_by(|a, b| arestas[*a].key.cmp(&arestas[*b].key));
    Ok(unicos)
}

fn criar_tramo_por_amarracoes(projeto: &mut CalculoProjeto, r: &mut ResultadoCalculoAutomatico,
                              arestas: &[ArestaMt], caminho: &[usize], rede: &str, id: &str,
                              alvo: &str, amarracoes: &[String]) -> TramoCalc {
    let vaos: Vec<f64> = caminho.iter().map(|&ei| arestas[ei].vao).filter(|v| *v > 0.0).collect();
    let (vr, vr5) = match motor::calcular_vao_regulador(&vaos) {
        Some(reg) => (reg.vr, reg.vr5), None => (0.0, 0.0),
    };
    let nome = format!("Vao regulador {} ({}): {}", rede, alvo, amarracoes.join(", "));
    let mut postes = vec![alvo.to_string()];
    for a in amarracoes {
        if !postes.iter().any(|x| x.eq_ignore_ascii_case(a)) { postes.push(a.clone()); }
    }
    let tramo = TramoCalc { id: id.to_string(), nome: nome.clone(), rede: rede.to_string(), vaos: vaos.clone(), vr, vr5 };
    projeto.tramos.push(tramo.clone());
    r.lista_tramos.push(TramoAutomaticoInfo {
        id: id.to_string(), nome, rede: rede.to_string(),
        inicio: alvo.to_string(), fim: amarracoes.last().cloned().unwrap_or_default(),
        tipo: "PorPoste".to_string(), postes, vaos, vr, vr5,
    });
    tramo
}

fn txt(v: &Value, k: &str) -> String { v.get(k).and_then(|x| x.as_str()).unwrap_or("").to_string() }
fn num(v: &Value, k: &str, padrao: f64) -> f64 {
    match v.get(k) {
        Some(Value::Number(n)) => n.as_f64().unwrap_or(padrao),
        Some(Value::String(s)) => s.trim().replace(',', ".").parse::<f64>().unwrap_or(padrao),
        _ => padrao,
    }
}
fn arr<'a>(v: &'a Value, k: &str) -> &'a [Value] {
    v.get(k).and_then(|x| x.as_array()).map(|a| a.as_slice()).unwrap_or(&[])
}
fn ler_esforco(v: &Value) -> Option<f64> {
    match v.get("esforco") {
        Some(Value::Number(n)) => { let x = n.as_f64().unwrap_or(0.0); if x > 0.0 { Some(x) } else { None } }
        Some(Value::String(s)) => { let x = s.trim().replace(',', ".").parse::<f64>().unwrap_or(0.0); if x > 0.0 { Some(x) } else { None } }
        _ => None,
    }
}
fn numero_do_ponto(id: &str) -> i32 {
    if id.len() < 2 { return 0; }
    id[1..].parse::<i32>().unwrap_or(0)
}
fn id_poste_num(v: &Value, k: &str) -> String {
    match v.get(k) {
        Some(Value::Number(n)) => format!("P{}", n.as_i64().unwrap_or(0)),
        Some(Value::String(s)) => {
            let t = s.trim();
            if t.is_empty() { String::new() }
            else if t.to_uppercase().starts_with('P') { t.to_uppercase() }
            else { format!("P{}", t) }
        }
        _ => String::new(),
    }
}
fn estruturas_do_payload(v: &Value) -> String {
    if let Some(Value::String(s)) = v.get("estruturas") {
        if !s.trim().is_empty() { return s.clone(); }
    } else if let Some(Value::Array(a)) = v.get("estruturas") {
        return a.iter().filter_map(|x| x.as_str()).collect::<Vec<_>>().join(", ");
    }
    let mut out: Vec<String> = Vec::new();
    let cod = txt(v, "codigoDescricao");
    if !cod.trim().is_empty() { out.push(cod.trim().to_string()); }
    for k in ["estruturasManter", "estruturasInstalar", "estruturasRemover"] {
        if let Some(Value::Array(a)) = v.get(k) {
            for x in a {
                if let Some(s) = x.as_str() {
                    if !s.trim().is_empty() { out.push(s.trim().to_string()); }
                }
            }
        }
    }
    out.join(", ")
}
fn tipo_calculo(v: &Value) -> String {
    let tp = txt(v, "tipoPoste");
    if tp.eq_ignore_ascii_case("CIRC") { return "CIRC".to_string(); }
    let t = txt(v, "tipo").to_uppercase();
    if t == "R" || t == "FV" || t == "CIRC" || t == "CIRCULAR" || t == "FIBRA" { "CIRC".to_string() } else { "DT".to_string() }
}

pub fn importar_rede_payload(payload: &Value) -> (Vec<PosteImportado>, String, Vec<String>) {
    let mut importados: Vec<PosteImportado> = Vec::new();
    let mut avisos: Vec<String> = Vec::new();
    let mut ids: HashMap<String, usize> = HashMap::new();

    for pv in arr(payload, "postes") {
        let op = txt(pv, "operacao");
        let id_raw = {
            let idv = txt(pv, "id");
            if !idv.trim().is_empty() { idv.trim().to_uppercase() }
            else { format!("P{}", pv.get("numero").and_then(|v| v.as_i64()).unwrap_or(0)) }
        };
        if id_raw.is_empty() { continue; }
        if op.to_uppercase().contains("REMOV") {
            avisos.push(format!("Poste {} (removendo) ignorado na rede.", id_raw));
            continue;
        }
        let key = id_raw.to_lowercase();
        if ids.contains_key(&key) { continue; }
        let mut pi = PosteImportado::default();
        pi.id = id_raw.clone();
        let a = num(pv, "altura", 12.0);
        pi.altura = if a > 0.0 { a } else { 12.0 };
        pi.rotacao = normalizar_angulo(num(pv, "rotacao", 0.0));
        pi.esforco = ler_esforco(pv);
        pi.tipo_poste = tipo_calculo(pv);
        pi.estruturas = estruturas_do_payload(pv);
        pi.x = num(pv, "x", 0.0);
        pi.y = num(pv, "y", 0.0);
        if !catalogo::altura_valida(pi.altura) {
            pi.avisos.push(format!("Altura {} m nao existe na tabela do calculo.", fmt_0_1(pi.altura)));
        }
        ids.insert(key, importados.len());
        importados.push(pi);
    }

    for tv in arr(payload, "trechos") {
        let op = txt(tv, "operacao").to_uppercase();
        if op.contains("REMOV") { continue; }
        let id1 = id_poste_num(tv, "origem");
        let id2 = id_poste_num(tv, "destino");
        if id1.is_empty() || id2.is_empty() { continue; }
        let Some(&ia) = ids.get(&id1.to_lowercase()) else { continue; };
        let Some(&ib) = ids.get(&id2.to_lowercase()) else { continue; };
        if ia == ib { continue; }
        let mut desc = txt(tv, "descricao");
        if desc.trim().is_empty() { desc = txt(tv, "condutor"); }
        if desc.trim().is_empty() { desc = txt(tv, "cabo"); }
        let rv = txt(tv, "rede");
        let eh_bt = rv.to_uppercase().starts_with("BT");
        let metragem = num(tv, "metragem", 0.0);
        let escala = num(tv, "escala", 1000.0).round() as i64;
        let fator_escala = if escala == 500 { 2.0 } else { 1.0 };
        adicionar_direcao(&mut importados, ia, ib, &desc, eh_bt, metragem, fator_escala);
        adicionar_direcao(&mut importados, ib, ia, &desc, eh_bt, metragem, fator_escala);
    }

    for pi in &mut importados {
        pi.direcoes.retain(|d| !d.cabos.is_empty());
        pi.direcoes.sort_by(|a, b| a.angulo.partial_cmp(&b.angulo).unwrap_or(std::cmp::Ordering::Equal));
    }
    importados.sort_by(|a, b| a.id.to_lowercase().cmp(&b.id.to_lowercase()));

    let total_direcoes: usize = importados.iter().map(|p| p.direcoes.len()).sum();
    let total_cabos: usize = importados.iter().flat_map(|p| p.direcoes.iter()).map(|d| d.cabos.len()).sum();
    let mut mensagem = format!("Rede lida: {} poste(s), {} direcao(oes), {} cabo(s).",
        importados.len(), total_direcoes, total_cabos);
    if !avisos.is_empty() { mensagem.push_str(&format!(" {} aviso(s).", avisos.len())); }
    (importados, mensagem, avisos)
}

fn adicionar_direcao(importados: &mut Vec<PosteImportado>, from: usize, to: usize, desc: &str,
                     eh_bt: bool, metragem: f64, fator_escala: f64) {
    let x1 = importados[from].x; let y1 = importados[from].y;
    let x2 = importados[to].x; let y2 = importados[to].y;
    let dist_geo = ((x2 - x1).powi(2) + (y2 - y1).powi(2)).sqrt() / fator_escala;
    let distancia = motor::fechar_vao(dist_geo);
    let angulo = normalizar_angulo((y2 - y1).atan2(x2 - x1) * 180.0 / std::f64::consts::PI);
    let vizinho = importados[to].id.clone();

    let dir_idx = if let Some(i) = importados[from].direcoes.iter().position(|d| d.vizinho_id.eq_ignore_ascii_case(&vizinho)) {
        if importados[from].direcoes[i].vao_original.is_none() {
            importados[from].direcoes[i].vao_original = Some(distancia);
        }
        i
    } else {
        let d = DirecaoCalc { angulo, angulo_calculo: None, vao: Some(distancia), vao_original: Some(distancia),
            vizinho_id: vizinho.clone(), tramo_id: String::new(), tramo_bt_id: String::new(), cabos: Vec::new() };
        importados[from].direcoes.push(d);
        importados[from].direcoes.len() - 1
    };

    let (cabo_idx, aviso) = cabo_mapa::resolver(desc);
    if let Some(av) = aviso {
        importados[from].avisos.push(format!("Direcao {} / {}: {}", fmt_0_1(angulo), vizinho, av));
    }
    let Some(ci) = cabo_idx else { return; };
    let vao_linha = motor::fechar_vao(if metragem > 0.0 { metragem } else { distancia });
    let dir = &mut importados[from].direcoes[dir_idx];
    if dir.vao.map(|v| v <= 0.0).unwrap_or(true) { dir.vao = Some(vao_linha); }
    dir.cabos.push(CaboLinhaCalc {
        nivel: if eh_bt { NivelCabo::Bt } else { NivelCabo::N1 },
        cabo: Some(ci), manual: false, manual_tensao: None,
        vao: Some(vao_linha), altura_custom: None,
    });
}

struct ArestaMt {
    a_nome: String, b_nome: String, key: String, vao: f64,
    dir_a: Option<(usize, usize)>, dir_b: Option<(usize, usize)>,
}
impl ArestaMt {
    fn outro(&self, id: &str) -> String {
        if self.a_nome.eq_ignore_ascii_case(id) { self.b_nome.clone() } else { self.a_nome.clone() }
    }
}

pub fn chave_aresta(a: &str, b: &str) -> String {
    let la = a.to_lowercase(); let lb = b.to_lowercase();
    if la <= lb { format!("{}|{}", la, lb) } else { format!("{}|{}", lb, la) }
}

fn ordenar_arestas(lista: &mut Vec<usize>, arestas: &[ArestaMt]) {
    lista.sort_by(|a, b| arestas[*a].key.to_lowercase().cmp(&arestas[*b].key.to_lowercase()));
}

fn criar_tramo_automatico(projeto: &mut CalculoProjeto, r: &mut ResultadoCalculoAutomatico,
                          arestas: &mut Vec<ArestaMt>, caminho: &[usize], nos: &[String],
                          tipo: &str, indice: &mut i32) {
    if caminho.is_empty() || nos.is_empty() { return; }
    let vaos: Vec<f64> = caminho.iter().map(|i| arestas[*i].vao).filter(|v| *v > 0.0).collect();
    if vaos.is_empty() { return; }
    let id = format!("T{}", *indice);
    let mut nome = format!("{} ({})", id, nos.join(" - "));
    if !tipo.is_empty() { nome.push_str(&format!(" [{}]", tipo)); }
    let mut tramo = TramoCalc { id: id.clone(), nome: nome.clone(), rede: "MT".to_string(), vaos: vaos.clone(), vr: 0.0, vr5: 0.0 };
    if let Some(reg) = motor::calcular_vao_regulador(&vaos) { tramo.vr = reg.vr; tramo.vr5 = reg.vr5; }
    projeto.tramos.push(tramo.clone());
    for ei in caminho {
        let a = &mut arestas[*ei];
        if let Some((pi, di)) = a.dir_a { if let Some(d) = projeto.posts[pi].direcoes.get_mut(di) { d.tramo_id = id.clone(); } }
        if let Some((pi, di)) = a.dir_b { if let Some(d) = projeto.posts[pi].direcoes.get_mut(di) { d.tramo_id = id.clone(); } }
    }
    r.lista_tramos.push(TramoAutomaticoInfo {
        id, nome, rede: "MT".to_string(),
        inicio: nos[0].clone(), fim: nos[nos.len() - 1].clone(), tipo: tipo.to_string(),
        postes: nos.to_vec(), vaos, vr: tramo.vr, vr5: tramo.vr5,
    });
    *indice += 1;
}

fn lista_vr5(tramos: &[TramoCalc]) -> String {
    if tramos.is_empty() { return "-".to_string(); }
    tramos.iter().map(|t| fmt_0(t.vr5)).collect::<Vec<_>>().join("/")
}

fn angulo_texto(r: &ResultadoCalc) -> String {
    let tipo = r.tipo_situacao_estrutura.trim();
    if tipo.eq_ignore_ascii_case("Fim de linha") { return "FIM".to_string(); }
    if tipo.eq_ignore_ascii_case("Derivacao") { return "DERIV".to_string(); }
    if tipo.eq_ignore_ascii_case("Tangencia") { return "TANG 0º".to_string(); }
    format!("ANG {}º", fmt_0_1(r.angulo_externo))
}

fn compactar_estai(texto: &str) -> String {
    texto.trim().replace(" x ", "x").replace(" X ", "x")
}
fn vazio_estai(texto: &str) -> bool {
    let t = texto.trim();
    t.is_empty() || t == "-" || t == "0" || t == "—" || t == "–"
}
fn estais(norma: &ResultadoNorma) -> String {
    let e1 = compactar_estai(if !norma.estai_lateral.is_empty() { &norma.estai_lateral } else { &norma.estai1 });
    let e2 = compactar_estai(if !norma.estai_longitudinal.is_empty() { &norma.estai_longitudinal } else { &norma.estai2 });
    let ptc = norma.fonte.eq_ignore_ascii_case("DIS-PTC-083");
    let mut sb = String::new();
    if !vazio_estai(&e1) { sb.push_str(if ptc { "L" } else { "E1 " }); sb.push_str(&e1); }
    if !vazio_estai(&e2) {
        if !sb.is_empty() { sb.push(' '); }
        sb.push_str(if ptc { "G" } else { "E2 " });
        sb.push_str(&e2);
    }
    sb
}
fn linha_detalhe(r: &ResultadoCalc, norma: &ResultadoNorma, amarracao: bool) -> String {
    let ang = angulo_texto(r);
    let est = estais(norma);
    if !est.is_empty() { return format!("{} | ESTAI {}", ang, est); }
    if amarracao { return format!("{} | SEM ESTAI", ang); }
    ang
}

fn classificar_visual(projeto: &CalculoProjeto, pi: usize) -> (i32, String, String, i32) {
    let poste = &projeto.posts[pi];
    let mut cor = 2; let mut texto = poste.nome.clone(); let mut detalhe = String::new(); let mut cor_detalhe = 2;
    if tramos::poste_tem_rede(poste, true) && !tramos::poste_tem_rede(poste, false) {
        texto.push_str(" BT"); detalhe = "BT".to_string(); cor = 2; cor_detalhe = 2;
        return (cor, texto, detalhe, cor_detalhe);
    }
    let calc = motor::calcular(poste);
    if calc.tipo_rede_estrutura.is_empty() {
        return (1, format!("{} !SEM MT", texto), detalhe, 1);
    }
    let estrutura = tramos::estrutura_do_poste_calc(poste, &calc).unwrap_or_default();
    if calc.tipo_situacao_estrutura.eq_ignore_ascii_case("Derivacao") {
        return (1, format!("{} !DERIV", texto), detalhe, 1);
    }
    if estrutura.is_empty() {
        return (1, format!("{} !SEM ESTR", texto), angulo_texto(&calc), 1);
    }
    let amarracao = tramos::eh_estrutura_amarracao(&estrutura);
    let mut ids_tramos: Vec<String> = Vec::new();
    for d in &poste.direcoes {
        let id = d.tramo_id.trim();
        if !id.is_empty() && !ids_tramos.iter().any(|x| x.eq_ignore_ascii_case(id)) {
            ids_tramos.push(id.to_string());
        }
    }
    let tramos_poste: Vec<TramoCalc> = ids_tramos.iter().filter_map(|id| projeto.encontrar_tramo(id).cloned()).collect();
    if amarracao {
        texto.push_str(&format!(" {}", estrutura));
        if tramos_poste.is_empty() {
            return (1, format!("{} !TRAMO", texto), format!("{} | !TRAMO", angulo_texto(&calc)), 1);
        }
        texto.push_str(&format!(" {}m", lista_vr5(&tramos_poste)));
        let norma = norma::consultar(poste, Some(&calc));
        if !norma.ok {
            cor = 1; cor_detalhe = 1;
            detalhe = format!("{} | !NORMA", angulo_texto(&calc));
            texto.push_str(" !NORMA");
        } else {
            cor = 3;
            if !norma.poste.is_empty() { texto.push_str(&format!(" {}", norma.poste)); }
            detalhe = linha_detalhe(&calc, &norma, true);
            cor_detalhe = if !estais(&norma).is_empty() { 6 } else { cor };
        }
    } else {
        texto.push_str(&format!(" {}", estrutura));
        let norma = norma::consultar(poste, Some(&calc));
        if norma.ok {
            cor = 2;
            if !norma.poste.is_empty() { texto.push_str(&format!(" {}", norma.poste)); }
            detalhe = linha_detalhe(&calc, &norma, false);
            cor_detalhe = if !estais(&norma).is_empty() { 6 } else { cor };
        } else {
            cor = 1; cor_detalhe = 1;
            detalhe = format!("{} | !NORMA", angulo_texto(&calc));
            texto.push_str(" !NORMA");
        }
    }
    (cor, texto, detalhe, cor_detalhe)
}

pub fn executar_de_importados(importados: Vec<PosteImportado>, mensagem: String, avisos: Vec<String>,
                             area: &str) -> ResultadoCalculoAutomatico {
    match executar_de_importados_com_selecao(importados, mensagem.clone(), avisos.clone(), area, None) {
        Ok(r) => r,
        Err(e) => {
            let mut r = ResultadoCalculoAutomatico::default();
            r.mensagem = mensagem;
            r.avisos = avisos;
            r.avisos.push(e);
            r
        }
    }
}

fn executar_de_importados_com_selecao(importados: Vec<PosteImportado>, mensagem: String, avisos: Vec<String>,
                                      area: &str, selecao: Option<&SelecaoPorPoste>)
    -> Result<ResultadoCalculoAutomatico, String> {
    let mut r = ResultadoCalculoAutomatico::default();
    r.mensagem = mensagem;
    r.avisos = avisos;
    if importados.is_empty() {
        if r.avisos.is_empty() {
            r.avisos.push(if r.mensagem.is_empty() { "Nenhum poste encontrado no desenho.".to_string() } else { r.mensagem.clone() });
        }
        return Ok(r);
    }

    let mut projeto = CalculoProjeto::novo();
    projeto.area = area.to_string();
    let mut imp_por_id: HashMap<String, usize> = HashMap::new();
    for (i, imp) in importados.iter().enumerate() {
        if imp.id.is_empty() { continue; }
        let mut p = PosteCalc::novo();
        p.nome = imp.id.clone();
        p.altura = imp.altura;
        p.dt_ori = imp.rotacao;
        p.esforco = imp.esforco;
        p.tipo_poste = if imp.tipo_poste.is_empty() { "DT".to_string() } else { imp.tipo_poste.clone() };
        p.usar_norma = true;
        p.norma_modo = "AUTO".to_string();
        p.area = area.to_string();
        p.direcoes = imp.direcoes.clone();
        projeto.posts.push(p);
        imp_por_id.insert(imp.id.to_lowercase(), i);
    }
    let mut ordenados: Vec<usize> = (0..projeto.posts.len()).collect();
    ordenados.sort_by(|&a, &b| {
        let na = numero_do_ponto(&projeto.posts[a].nome);
        let nb = numero_do_ponto(&projeto.posts[b].nome);
        na.cmp(&nb).then(projeto.posts[a].nome.to_lowercase().cmp(&projeto.posts[b].nome.to_lowercase()))
    });
    let postes_idx: HashMap<String, usize> = projeto.posts.iter().enumerate()
        .map(|(i, p)| (p.nome.to_lowercase(), i)).collect();

    let mut tem_cabo_mt = false;
    'mt: for p in &projeto.posts {
        for d in &p.direcoes {
            for l in &d.cabos {
                if !matches!(l.nivel, NivelCabo::Bt | NivelCabo::Ilum) { tem_cabo_mt = true; break 'mt; }
            }
        }
    }
    if tem_cabo_mt {
        r.avisos.push("Nivel N1 assumido para os cabos MT lidos do CAD; confira os niveis no calculo.".to_string());
    }

    let mut arestas: Vec<ArestaMt> = Vec::new();
    let mut aresta_idx_por_key: HashMap<String, usize> = HashMap::new();
    let mut sem_vizinho = 0; let mut sem_mt = 0; let mut nao_importados = 0;
    for &pi in &ordenados {
        let p_nome = projeto.posts[pi].nome.clone();
        let dirs = projeto.posts[pi].direcoes.clone();
        for (di, dir) in dirs.iter().enumerate() {
            if !tramos::tem_mt(dir) { sem_mt += 1; continue; }
            let vizinho = dir.vizinho_id.trim().to_string();
            if vizinho.is_empty() { sem_vizinho += 1; continue; }
            if !postes_idx.contains_key(&vizinho.to_lowercase()) {
                nao_importados += 1;
                r.avisos.push(format!("Poste {}: vizinho {} nao importado; vao ignorado no tramo.", p_nome, vizinho));
                continue;
            }
            let key = chave_aresta(&p_nome, &vizinho);
            let ai = if let Some(&idx) = aresta_idx_por_key.get(&key) { idx } else {
                let idx = arestas.len();
                arestas.push(ArestaMt { a_nome: p_nome.clone(), b_nome: vizinho.clone(), key: key.clone(), vao: 0.0, dir_a: None, dir_b: None });
                aresta_idx_por_key.insert(key.clone(), idx);
                idx
            };
            let aresta = &mut arestas[ai];
            if aresta.a_nome.eq_ignore_ascii_case(&p_nome) { aresta.dir_a = Some((pi, di)); }
            else { aresta.dir_b = Some((pi, di)); }
            let vao = tramos::vao_da_direcao(dir);
            if vao > 0.0 {
                if aresta.vao <= 0.0 { aresta.vao = vao; }
                else if (aresta.vao - vao).abs() > 0.5 {
                    r.avisos.push(format!("Vao {} / {} divergente entre os dois lados; usando o maior.", p_nome, vizinho));
                    if vao > aresta.vao { aresta.vao = vao; }
                }
            }
        }
    }
    if sem_vizinho > 0 { r.avisos.push(format!("{} direcao(oes) sem poste vizinho; vao ignorado no tramo.", sem_vizinho)); }
    if sem_mt > 0 { r.avisos.push(format!("{} direcao(oes) sem cabo MT (BT/iluminacao nao entram no tramo).", sem_mt)); }
    if nao_importados > 0 { r.avisos.push(format!("{} direcao(oes) apontam para postes nao importados.", nao_importados)); }

    let mut arestas_validas: Vec<ArestaMt> = Vec::new();
    for a in arestas.into_iter() { if a.vao > 0.0 { arestas_validas.push(a); } }
    let mut arestas = arestas_validas;
    r.arestas_mt = arestas.len();

    let mut grau: HashMap<String, i32> = HashMap::new();
    let mut adjacencia: HashMap<String, Vec<usize>> = HashMap::new();
    for &pi in &ordenados {
        let k = projeto.posts[pi].nome.to_lowercase();
        grau.insert(k.clone(), 0);
        adjacencia.insert(k, Vec::new());
    }
    for (ai, a) in arestas.iter().enumerate() {
        let ka = a.a_nome.to_lowercase(); let kb = a.b_nome.to_lowercase();
        *grau.entry(ka.clone()).or_insert(0) += 1;
        *grau.entry(kb.clone()).or_insert(0) += 1;
        adjacencia.entry(ka).or_default().push(ai);
        adjacencia.entry(kb).or_default().push(ai);
    }

    // Arestas BT (cabos BT/iluminacao) para o vao regulador de BT.
    let mut arestas_bt_raw: Vec<ArestaMt> = Vec::new();
    let mut aresta_bt_por_key: HashMap<String, usize> = HashMap::new();
    for &pi in &ordenados {
        let p_nome = projeto.posts[pi].nome.clone();
        let dirs = projeto.posts[pi].direcoes.clone();
        for (di, dir) in dirs.iter().enumerate() {
            if !tramos::tem_bt(dir) { continue; }
            let vizinho = dir.vizinho_id.trim().to_string();
            if vizinho.is_empty() || !postes_idx.contains_key(&vizinho.to_lowercase()) { continue; }
            let key = chave_aresta(&p_nome, &vizinho);
            let ai = if let Some(&idx) = aresta_bt_por_key.get(&key) { idx } else {
                let idx = arestas_bt_raw.len();
                arestas_bt_raw.push(ArestaMt { a_nome: p_nome.clone(), b_nome: vizinho.clone(), key: key.clone(), vao: 0.0, dir_a: None, dir_b: None });
                aresta_bt_por_key.insert(key.clone(), idx);
                idx
            };
            let aresta = &mut arestas_bt_raw[ai];
            if aresta.a_nome.eq_ignore_ascii_case(&p_nome) { aresta.dir_a = Some((pi, di)); }
            else { aresta.dir_b = Some((pi, di)); }
            let vao = tramos::vao_da_direcao(dir);
            if vao > 0.0 && aresta.vao <= 0.0 { aresta.vao = vao; }
            else if vao > aresta.vao { aresta.vao = vao; }
        }
    }
    let arestas_bt: Vec<ArestaMt> = arestas_bt_raw.into_iter().filter(|a| a.vao > 0.0).collect();
    let mut adjacencia_bt: HashMap<String, Vec<usize>> = HashMap::new();
    for &pi in &ordenados {
        adjacencia_bt.entry(projeto.posts[pi].nome.to_lowercase()).or_default();
    }
    for (ai, a) in arestas_bt.iter().enumerate() {
        adjacencia_bt.entry(a.a_nome.to_lowercase()).or_default().push(ai);
        adjacencia_bt.entry(a.b_nome.to_lowercase()).or_default().push(ai);
    }

    let mut classif: HashMap<String, ClassificacaoPoste> = HashMap::new();
    for &pi in &ordenados {
        let p = &projeto.posts[pi];
        let calc = motor::calcular(p);
        let estruturas = imp_por_id.get(&p.nome.to_lowercase())
            .and_then(|&ii| importados.get(ii)).map(|im| im.estruturas.clone()).unwrap_or_default();
        let g = *grau.get(&p.nome.to_lowercase()).unwrap_or(&0);
        classif.insert(p.nome.to_lowercase(), classificador::classificar(p, Some(&calc), &estruturas, g));
    }

    let mut arestas_focadas: Option<usize> = None;
    if let Some(sel) = selecao {
        let modo_amarracoes = !sel.amarracoes_mt.is_empty() || !sel.amarracoes_bt.is_empty();
        if modo_amarracoes {
            let alvo_l = sel.alvo.to_lowercase();
            if !postes_idx.contains_key(&alvo_l) {
                return Err(format!("Poste {} nao encontrado na rede de calculo.", sel.alvo));
            }
            let mut msgs: Vec<String> = Vec::new();
            let mut feitos = 0usize;
            if !sel.amarracoes_mt.is_empty() {
                let caminho = montar_caminho_amarracoes(&sel.alvo, &sel.amarracoes_mt, &arestas, &adjacencia)?;
                if caminho.is_empty() { return Err("Nenhum vao MT valido no caminho selecionado.".to_string()); }
                let tr = criar_tramo_por_amarracoes(&mut projeto, &mut r, &arestas, &caminho, "MT", "PVM1", &sel.alvo, &sel.amarracoes_mt);
                for &ei in &caminho {
                    let a = &arestas[ei];
                    if let Some((pi, di)) = a.dir_a { if let Some(d) = projeto.posts[pi].direcoes.get_mut(di) { d.tramo_id = tr.id.clone(); } }
                    if let Some((pi, di)) = a.dir_b { if let Some(d) = projeto.posts[pi].direcoes.get_mut(di) { d.tramo_id = tr.id.clone(); } }
                }
                arestas_focadas = Some(caminho.len());
                msgs.push(format!("Vao regulador MT ({}): {} vao(s), VR5 {} m.", sel.amarracoes_mt.join(", "), tr.vaos.len(), fmt_0(tr.vr5)));
                feitos += 1;
            }
            if !sel.amarracoes_bt.is_empty() {
                let caminho = montar_caminho_amarracoes(&sel.alvo, &sel.amarracoes_bt, &arestas_bt, &adjacencia_bt)?;
                if caminho.is_empty() { return Err("Nenhum vao BT valido no caminho selecionado.".to_string()); }
                let tr = criar_tramo_por_amarracoes(&mut projeto, &mut r, &arestas_bt, &caminho, "BT", "PVB1", &sel.alvo, &sel.amarracoes_bt);
                for &ei in &caminho {
                    let a = &arestas_bt[ei];
                    if let Some((pi, di)) = a.dir_a { if let Some(d) = projeto.posts[pi].direcoes.get_mut(di) { d.tramo_bt_id = tr.id.clone(); } }
                    if let Some((pi, di)) = a.dir_b { if let Some(d) = projeto.posts[pi].direcoes.get_mut(di) { d.tramo_bt_id = tr.id.clone(); } }
                }
                msgs.push(format!("Vao regulador BT ({}): {} vao(s), VR5 {} m.", sel.amarracoes_bt.join(", "), tr.vaos.len(), fmt_0(tr.vr5)));
                feitos += 1;
            }
            if feitos == 0 {
                return Err("Informe ao menos uma amarracao para o vao regulador.".to_string());
            }
            r.mensagem = msgs.join(" ");
        } else {
        // Modo legado "vao regulador por poste": monta um tramo manual com o
        // caminho de MT passando pelo poste alvo e pelos postes clicados em
        // sequencia (compativel com o payload antigo { alvo, postes }).
        if sel.postes.is_empty() {
            return Err("Selecione ao menos um poste para o vao regulador.".to_string());
        }
        let alvo_l = sel.alvo.to_lowercase();
        if !postes_idx.contains_key(&alvo_l) {
            return Err(format!("Poste {} nao encontrado na rede de calculo.", sel.alvo));
        }
        let mut waypoints: Vec<String> = vec![sel.alvo.clone()];
        for p in &sel.postes {
            let pl = p.to_lowercase();
            if !postes_idx.contains_key(&pl) { continue; }
            if !waypoints.iter().any(|w| w.eq_ignore_ascii_case(p)) { waypoints.push(p.clone()); }
        }
        if waypoints.len() < 2 {
            return Err("Clique em outro(s) poste(s) para formar o vao regulador.".to_string());
        }
        let mut caminho_edges: Vec<usize> = Vec::new();
        let mut nos_caminho: Vec<String> = vec![waypoints[0].clone()];
        let mut chaves: HashSet<String> = HashSet::new();
        let mut atual_no = waypoints[0].clone();
        for i in 0..waypoints.len() - 1 {
            let ini = waypoints[i].clone();
            let fim = waypoints[i + 1].clone();
            let leg = match caminho_arestas_mt(&adjacencia, &arestas, &ini, &fim) {
                Some(l) => l,
                None => return Err(format!("Sem caminho de MT entre {} e {}.", ini, fim)),
            };
            for ei in leg {
                let a = &arestas[ei];
                let prox = if a.a_nome.eq_ignore_ascii_case(&atual_no) {
                    a.b_nome.clone()
                } else if a.b_nome.eq_ignore_ascii_case(&atual_no) {
                    a.a_nome.clone()
                } else {
                    continue;
                };
                let key = a.key.to_lowercase();
                if chaves.contains(&key) { continue; }
                chaves.insert(key);
                caminho_edges.push(ei);
                nos_caminho.push(prox.clone());
                atual_no = prox;
            }
        }
        let vaos: Vec<f64> = caminho_edges.iter().map(|&ei| arestas[ei].vao).filter(|v| *v > 0.0).collect();
        if vaos.is_empty() {
            return Err("Nenhum vao MT valido no caminho selecionado.".to_string());
        }
        let nome = format!("Vao regulador {}", nos_caminho.join(" - "));
        let mut tramo = TramoCalc {
            id: "PV1".to_string(), nome: nome.clone(), rede: "MT".to_string(),
            vaos: vaos.clone(), vr: 0.0, vr5: 0.0,
        };
        if let Some(reg) = motor::calcular_vao_regulador(&vaos) {
            tramo.vr = reg.vr; tramo.vr5 = reg.vr5;
        }
        projeto.tramos.push(tramo.clone());
        for &ei in &caminho_edges {
            let a = &arestas[ei];
            if let Some((pi, di)) = a.dir_a {
                if let Some(d) = projeto.posts[pi].direcoes.get_mut(di) { d.tramo_id = tramo.id.clone(); }
            }
            if let Some((pi, di)) = a.dir_b {
                if let Some(d) = projeto.posts[pi].direcoes.get_mut(di) { d.tramo_id = tramo.id.clone(); }
            }
        }
        r.lista_tramos.push(TramoAutomaticoInfo {
            id: tramo.id.clone(), nome: nome.clone(), rede: "MT".to_string(),
            inicio: nos_caminho.first().cloned().unwrap_or_default(),
            fim: nos_caminho.last().cloned().unwrap_or_default(),
            tipo: "PorPoste".to_string(),
            postes: nos_caminho.clone(), vaos: vaos.clone(), vr: tramo.vr, vr5: tramo.vr5,
        });
        r.mensagem = format!(
            "Vao regulador {}: {} vao(s), VR5 {} m.",
            nos_caminho.join(" - "), vaos.len(), fmt_0(tramo.vr5),
        );
        arestas_focadas = Some(vaos.len());
        }
    } else {
        let mut visitadas: HashSet<String> = HashSet::new();
        let mut indice_tramo = 1i32;
        for &pi in &ordenados {
            let p_nome = projeto.posts[pi].nome.clone();
            let g = *grau.get(&p_nome.to_lowercase()).unwrap_or(&0);
            if g <= 0 { continue; }
            let cl = classif.get(&p_nome.to_lowercase()).cloned().unwrap_or_default();
            if !classificador::eh_limite_tramo(&cl.papel, g) { continue; }
            let mut ligadas = adjacencia.get(&p_nome.to_lowercase()).cloned().unwrap_or_default();
            ordenar_arestas(&mut ligadas, &arestas);
            for &eidx in &ligadas {
                let key0 = arestas[eidx].key.to_lowercase();
                if visitadas.contains(&key0) { continue; }
                let mut caminho: Vec<usize> = Vec::new();
                let mut nos: Vec<String> = vec![p_nome.clone()];
                let mut atual = p_nome.clone();
                let mut aresta_opt: Option<usize> = Some(eidx);
                while let Some(ai) = aresta_opt {
                    let key = arestas[ai].key.to_lowercase();
                    if visitadas.contains(&key) { break; }
                    visitadas.insert(key);
                    caminho.push(ai);
                    let proximo = arestas[ai].outro(&atual);
                    nos.push(proximo.clone());
                    let kp = proximo.to_lowercase();
                    let grau_prox = *grau.get(&kp).unwrap_or(&0);
                    let cl_prox = classif.get(&kp).cloned().unwrap_or_default();
                    if classificador::eh_limite_tramo(&cl_prox.papel, grau_prox) { break; }
                    let mut lig_prox = adjacencia.get(&kp).cloned().unwrap_or_default();
                    ordenar_arestas(&mut lig_prox, &arestas);
                    let mut seguinte: Option<usize> = None;
                    for cand in lig_prox {
                        if visitadas.contains(&arestas[cand].key.to_lowercase()) { continue; }
                        if seguinte.is_none() { seguinte = Some(cand); }
                        else { r.avisos.push(format!("Ramificacao no poste {} (nao e amarracao); tramo dividido.", proximo)); break; }
                    }
                    match seguinte {
                        Some(next) => { atual = proximo; aresta_opt = Some(next); }
                        None => break,
                    }
                }
                let cl_fim = nos.last().and_then(|n| classif.get(&n.to_lowercase())).cloned().unwrap_or_default();
                let tipo = format!("{}-{}", cl.papel, cl_fim.papel);
                criar_tramo_automatico(&mut projeto, &mut r, &mut arestas, &caminho, &nos, &tipo, &mut indice_tramo);
            }
        }

        for ei in 0..arestas.len() {
            if visitadas.contains(&arestas[ei].key.to_lowercase()) { continue; }
            let mut caminho: Vec<usize> = Vec::new();
            let mut atual = arestas[ei].a_nome.clone();
            let mut nos: Vec<String> = vec![atual.clone()];
            let mut aresta_opt: Option<usize> = Some(ei);
            while let Some(ai) = aresta_opt {
                let key = arestas[ai].key.to_lowercase();
                if visitadas.contains(&key) { break; }
                visitadas.insert(key);
                caminho.push(ai);
                let proximo = arestas[ai].outro(&atual);
                nos.push(proximo.clone());
                let mut seguinte: Option<usize> = None;
                if let Some(lista) = adjacencia.get(&proximo.to_lowercase()) {
                    let mut l = lista.clone();
                    ordenar_arestas(&mut l, &arestas);
                    for cand in l {
                        if !visitadas.contains(&arestas[cand].key.to_lowercase()) { seguinte = Some(cand); break; }
                    }
                }
                match seguinte {
                    Some(next) => { atual = proximo; aresta_opt = Some(next); }
                    None => break,
                }
            }
            let inicio = nos.first().cloned().unwrap_or_default();
            criar_tramo_automatico(&mut projeto, &mut r, &mut arestas, &caminho, &nos, "SemAmarracao", &mut indice_tramo);
            r.avisos.push(format!("Tramo sem amarracao montado a partir de {}; ele nao entra no calculo de esforco.", inicio));
        }
    }

    crate::projeto::resolver_tramos(&mut projeto);
    executar_calculo_final(projeto, &mut r, &ordenados, &classif, &importados, &imp_por_id);
    if let Some(sel) = selecao {
        let alvo_l = sel.alvo.to_lowercase();
        r.lista_postes.retain(|pc| pc.id.to_lowercase() == alvo_l);
        if r.lista_postes.is_empty() {
            return Err(format!("Poste {} nao entrou no calculo.", sel.alvo));
        }
        r.amaracoes = 0; r.fins = 0; r.derivacoes = 0; r.passagens = 0; r.calculados = 0; r.divergencias = 0;
        for pc in &r.lista_postes {
            let papel = pc.papel.to_lowercase();
            if papel == classificador::PAPEL_AMARRACAO.to_lowercase() { r.amaracoes += 1; }
            else if papel == classificador::PAPEL_FIM.to_lowercase() { r.fins += 1; }
            else if papel == classificador::PAPEL_DERIVACAO.to_lowercase() { r.derivacoes += 1; }
            else if papel == classificador::PAPEL_PASSAGEM.to_lowercase() { r.passagens += 1; }
            if pc.calculado { r.calculados += 1; }
            if !pc.divergencias.is_empty() { r.divergencias += 1; }
        }
        if let Some(n) = arestas_focadas { r.arestas_mt = n; }
    }
    r.postes = r.lista_postes.len();
    r.tramos = r.lista_tramos.len();
    Ok(r)
}

fn executar_calculo_final(mut projeto: CalculoProjeto, r: &mut ResultadoCalculoAutomatico,
                          ordenados: &[usize], classif: &HashMap<String, ClassificacaoPoste>,
                          importados: &[PosteImportado], imp_por_id: &HashMap<String, usize>) {
    let mut avisou_compacta = false;
    for &pi in ordenados {
        let p_calc = projeto.posts[pi].clone();
        let cl = classif.get(&p_calc.nome.to_lowercase()).cloned().unwrap_or_default();
        let calculado = classificador::eh_amarracao_ou_fim(&cl.papel);
        let calc = motor::calcular(&p_calc);
        let rede_compacta = cl.familia.to_lowercase().contains("compacta");
        let mut norma_res: Option<ResultadoNorma> = None;
        if !rede_compacta && !cl.papel.eq_ignore_ascii_case(classificador::PAPEL_BT) &&
            !cl.papel.eq_ignore_ascii_case(classificador::PAPEL_SEM_REDE) {
            norma_res = Some(norma::consultar(&p_calc, Some(&calc)));
        } else if rede_compacta && !avisou_compacta {
            r.avisos.push("Rede compacta: estrutura pela selecao por angulo; norma rural nao se aplica.".to_string());
            avisou_compacta = true;
        }

        let mut pc = PosteCalculoAutomatico::default();
        pc.id = p_calc.nome.clone();
        pc.papel = cl.papel.clone();
        pc.origem = cl.origem.clone();
        pc.familia = cl.familia.clone();
        pc.estrutura_declarada = cl.estrutura_declarada.clone();
        pc.estrutura_sugerida = cl.estrutura_sugerida_codigo.clone();
        pc.estrutura_sugerida_nome = cl.estrutura_sugerida_nome.clone();
        pc.estrutura_recomendada = if !calc.estrutura_recomendada.is_empty() { calc.estrutura_recomendada.clone() } else { cl.estrutura_recomendada.clone() };
        pc.calculado = calculado;
        pc.r = calc.r; pc.fx = calc.fx; pc.fy = calc.fy; pc.rumo = calc.rumo; pc.phi = calc.phi;
        pc.fator_dt = calc.fator_dt; pc.deq = calc.deq; pc.rec_tipo = calc.rec_tipo.clone(); pc.rec_valor = calc.rec_valor;
        pc.forcas = calc.forcas.clone(); pc.altura_util = calc.altura_util;
        pc.pode_rotacionar = calc.pode_rotacionar; pc.delta_rotacao = calc.delta_rotacao;
        pc.angulo_sugerido = calc.angulo_sugerido; pc.rotacao_aproveita = calc.rotacao_aproveita;
        pc.precisa_rotacionar = calc.precisa_rotacionar; pc.esforco_atual = calc.esforco_atual;
        pc.rec_dt = calc.rec_dt; pc.rec_circ = calc.rec_circ; pc.rec_fibra = calc.rec_fibra;
        pc.eixo_maior = calc.eixo_maior_esforco; pc.eixo_menor = calc.eixo_menor_esforco; pc.zona = calc.zona_esforco.clone();
        for a in calc.avisos.iter().take(12) { pc.avisos.push(a.clone()); }
        if calc.avisos.len() > 12 { pc.avisos.push(format!("(+{} aviso(s) do calculo)", calc.avisos.len() - 12)); }

        if let Some(n) = norma_res.as_ref() {
            pc.norma_ok = n.ok; pc.norma_fonte = n.fonte.clone(); pc.norma_estrutura = n.estrutura.clone();
            pc.norma_poste = n.poste.clone(); pc.norma_estai_lateral = n.estai_lateral.clone();
            pc.norma_estai_longitudinal = n.estai_longitudinal.clone(); pc.norma_vao_max = n.vao_max;
            pc.norma_vao = n.vao; pc.norma_aviso = n.aviso.clone().unwrap_or_default();
            if n.ok && p_calc.usar_norma { projeto.posts[pi].norma = n.fonte.clone(); }
            pc.resultado_tipo = if n.ok { "NORMA".to_string() } else { "NORMA_SEM_SOLUCAO".to_string() };
        } else if p_calc.usar_norma {
            pc.resultado_tipo = "NORMA_SEM_SOLUCAO".to_string();
        } else {
            pc.resultado_tipo = "CALCULO".to_string();
        }

        for d in &p_calc.direcoes {
            for tid_raw in [d.tramo_id.as_str(), d.tramo_bt_id.as_str()] {
                let tid = tid_raw.trim();
                if tid.is_empty() { continue; }
                if pc.tramos.iter().any(|x| x.eq_ignore_ascii_case(tid)) { continue; }
                pc.tramos.push(tid.to_string());
                if let Some(tr) = projeto.encontrar_tramo(tid) { pc.vr5s.push(tr.vr5); }
            }
        }
        if cl.divergencia && !cl.aviso_divergencia.is_empty() { pc.divergencias.push(cl.aviso_divergencia.clone()); }
        if calculado {
            if !calc.erros.is_empty() { pc.divergencias.push(format!("calculo: {}", calc.erros.join("; "))); }
            if calc.r <= 0.0 { pc.divergencias.push("sem resultante (confira direcoes/cabos/vaos)".to_string()); }
            if calc.tipo_rede_estrutura.is_empty() { pc.divergencias.push("rede MT nao identificada (sem estrutura por angulo)".to_string()); }
            else if calc.estrutura_recomendada.is_empty() { pc.divergencias.push("sem estrutura padronizada para o angulo".to_string()); }
            if pc.tramos.is_empty() { pc.divergencias.push("amarracao sem tramo (importe os postes vizinhos pelo CAD)".to_string()); }
            if let Some(esf) = p_calc.esforco {
                if esf > 0.0 {
                    let circular = p_calc.tipo_poste.eq_ignore_ascii_case("CIRC");
                    if !circular && calc.deq > esf + 0.5 {
                        pc.divergencias.push(format!("Deq {} daN acima do poste {} daN", fmt_0(calc.deq), fmt_0(esf)));
                    } else if let Some(rv) = calc.rec_valor {
                        if rv > esf + 0.5 {
                            pc.divergencias.push(format!("poste {} daN abaixo do sugerido {} daN", fmt_0(esf), fmt_0(rv)));
                        }
                    }
                }
            }
            if !rede_compacta && norma_res.as_ref().map(|n| !n.ok).unwrap_or(true) {
                let av = norma_res.as_ref().and_then(|n| n.aviso.clone()).unwrap_or_else(|| "sem resultado".to_string());
                pc.divergencias.push(format!("norma sem solucao: {}", av));
            } else if !rede_compacta {
                if let Some(n) = norma_res.as_ref() {
                    if n.ok {
                        if n.vao_max > 0.0 && n.vao_max - n.vao <= 5.0 {
                            pc.avisos.push(format!("vao {} m no limite da norma ({} m)", fmt_0_1(n.vao), fmt_0(n.vao_max)));
                        }
                        if n.estrutura_tipo2 { pc.avisos.push("estrutura tipo 2 (N2/M2): alinhar uso com a Normalizacao".to_string()); }
                        if n.alternativas.len() > 1 { pc.avisos.push(format!("{} estruturas atendem este angulo na {}", n.alternativas.len(), n.tabela)); }
                    }
                }
            }
        } else if cl.papel.eq_ignore_ascii_case(classificador::PAPEL_BT) {
            pc.avisos.push("poste so de BT: calculo de esforco MT nao se aplica".to_string());
        } else if !cl.papel.eq_ignore_ascii_case(classificador::PAPEL_SEM_REDE) {
            pc.avisos.push(format!("poste de {}: estrutura pela tabela, sem calculo de esforco", cl.papel.to_lowercase()));
        }
        if let Some(ii) = imp_por_id.get(&p_calc.nome.to_lowercase()).and_then(|&x| importados.get(x)) {
            for av in ii.avisos.iter().take(8) {
                if !av.is_empty() && !pc.avisos.contains(av) { pc.avisos.push(av.clone()); }
            }
        }
        if cl.papel.eq_ignore_ascii_case(classificador::PAPEL_AMARRACAO) { r.amaracoes += 1; }
        else if cl.papel.eq_ignore_ascii_case(classificador::PAPEL_FIM) { r.fins += 1; }
        else if cl.papel.eq_ignore_ascii_case(classificador::PAPEL_DERIVACAO) { r.derivacoes += 1; }
        else if cl.papel.eq_ignore_ascii_case(classificador::PAPEL_PASSAGEM) { r.passagens += 1; }
        if calculado { r.calculados += 1; }
        if !pc.divergencias.is_empty() { r.divergencias += 1; }

        pc.altura = p_calc.altura; pc.esforco = p_calc.esforco; pc.tipo_poste = p_calc.tipo_poste.clone();
        pc.dt_ori = p_calc.dt_ori;
        if let Some(&ii) = imp_por_id.get(&p_calc.nome.to_lowercase()) {
            if let Some(imp) = importados.get(ii) { pc.x = imp.x; pc.y = imp.y; }
        }
        pc.dirs = projeto.posts[pi].direcoes.clone();
        pc.norma_valor = projeto.posts[pi].norma.clone();
        pc.norma_modo = p_calc.norma_modo.clone(); pc.modo_vao = p_calc.modo_vao.clone();
        pc.modo_angulo = p_calc.modo_angulo.clone(); pc.angulo_ref = p_calc.referencia_angulo;
        pc.referencia = if p_calc.modo_angulo.eq_ignore_ascii_case("RELATIVO") {
            if (p_calc.referencia_indice as usize) < p_calc.direcoes.len() { format!("F{}", p_calc.referencia_indice + 1) } else { String::new() }
        } else { String::new() };
        pc.amarracao = p_calc.amarracao;
        let (vc, vt, vd, vcd) = classificar_visual(&projeto, pi);
        pc.visual_cor = vc; pc.visual_texto = vt; pc.visual_detalhe = vd; pc.visual_cor_detalhe = vcd;
        pc.resultado_norma = norma_res;
        r.lista_postes.push(pc);
    }
}

pub fn calcular_rede_payload(payload: &Value) -> Result<Value, String> {
    let (importados, mensagem, avisos) = importar_rede_payload(payload);
    let a = texto_payload(payload, "area");
    let area = if a.is_empty() { "urbana".to_string() } else { a };
    let selecao = ler_selecao_por_poste(payload);
    let r = match executar_de_importados_com_selecao(importados, mensagem, avisos, &area, selecao.as_ref()) {
        Ok(r) => r,
        Err(e) => return Ok(json!({ "ok": false, "error": e })),
    };
    Ok(resultado_para_json(&r, &area))
}

fn texto_payload(v: &Value, k: &str) -> String { txt(v, k) }

pub fn resultado_para_json(r: &ResultadoCalculoAutomatico, area: &str) -> Value {
    let mut postes = Vec::new();
    let mut doc_postes = Vec::new();
    for pc in &r.lista_postes {
        let dirs_json = dirs_para_json(&pc.dirs);
        let norma_json = pc.resultado_norma.as_ref().map(resultado_norma_json);
        postes.push(json!({
            "id": pc.id, "papel": pc.papel, "origem": pc.origem, "familia": pc.familia,
            "estruturaDeclarada": pc.estrutura_declarada, "estruturaSugerida": pc.estrutura_sugerida,
            "estruturaSugeridaNome": pc.estrutura_sugerida_nome,
            "estruturaRecomendada": pc.estrutura_recomendada, "calculado": pc.calculado,
            "r": pc.r, "fx": pc.fx, "fy": pc.fy, "rumo": pc.rumo, "phi": pc.phi,
            "fatorDt": pc.fator_dt, "deq": pc.deq, "recTipo": pc.rec_tipo, "recValor": pc.rec_valor,
            "forcas": pc.forcas.iter().map(|f| json!({
                "nome": f.nome, "angulo": f.angulo, "forca": f.forca, "descricao": f.descricao,
            })).collect::<Vec<_>>(),
            "alturaUtil": pc.altura_util,
            "podeRotacionar": pc.pode_rotacionar, "deltaRotacao": pc.delta_rotacao,
            "anguloSugerido": pc.angulo_sugerido, "rotacaoAproveita": pc.rotacao_aproveita,
            "precisaRotacionar": pc.precisa_rotacionar, "esforcoAtual": pc.esforco_atual,
            "recDt": pc.rec_dt, "recCirc": pc.rec_circ, "recFibra": pc.rec_fibra,
            "eixoMaior": pc.eixo_maior, "eixoMenor": pc.eixo_menor, "zona": pc.zona,
            "normaOk": pc.norma_ok, "normaFonte": pc.norma_fonte, "normaEstrutura": pc.norma_estrutura,
            "normaPoste": pc.norma_poste, "normaEstaiLateral": pc.norma_estai_lateral,
            "normaEstaiLongitudinal": pc.norma_estai_longitudinal, "normaVaoMax": pc.norma_vao_max,
            "normaVao": pc.norma_vao, "normaAviso": pc.norma_aviso,
            "resultadoTipo": pc.resultado_tipo, "resultadoNorma": norma_json,
            "tramos": pc.tramos, "vr5s": pc.vr5s,
            "divergencias": pc.divergencias, "avisos": pc.avisos,
            "altura": pc.altura, "esforco": pc.esforco, "tipoPoste": pc.tipo_poste,
            "dtOri": pc.dt_ori, "x": pc.x, "y": pc.y,
            "modoVao": pc.modo_vao, "modoAngulo": pc.modo_angulo,
            "anguloRef": pc.angulo_ref, "referencia": pc.referencia, "amarracao": pc.amarracao,
            "norma": pc.norma_valor,
            "visual": { "cor": pc.visual_cor, "texto": pc.visual_texto, "detalhe": pc.visual_detalhe, "corDetalhe": pc.visual_cor_detalhe },
            "dirs": dirs_json,
        }));
        let norma_doc = pc.resultado_norma.as_ref().map(resultado_norma_json);
        doc_postes.push(json!({
            "id": pc.id, "nome": pc.id, "altura": pc.altura, "esforco": pc.esforco, "modo": "calc",
            "norma": if pc.norma_valor.is_empty() && pc.resultado_tipo != "CALCULO" { "DIS-PTC-083".to_string() } else { pc.norma_valor.clone() },
            "normaModo": pc.norma_modo, "normaKv": "15",
            "resultadoTipo": pc.resultado_tipo, "resultadoNorma": norma_doc,
            "tipoPoste": pc.tipo_poste, "modoVao": pc.modo_vao, "dtOri": pc.dt_ori,
            "modoAngulo": pc.modo_angulo, "anguloRef": pc.angulo_ref, "referencia": pc.referencia,
            "amarracao": pc.amarracao, "obs": "",
            "dirs": dirs_documento_json(&pc.dirs),
        }));
    }
    let tramos_json: Vec<Value> = r.lista_tramos.iter().map(|t| json!({
        "id": t.id, "nome": t.nome, "rede": t.rede, "inicio": t.inicio, "fim": t.fim,
        "tipo": t.tipo, "postes": t.postes, "vaos": t.vaos, "vr": t.vr, "vr5": t.vr5,
    })).collect();
    let doc_tramos: Vec<Value> = r.lista_tramos.iter().map(|t| json!({
        "id": t.id, "nome": t.nome, "rede": t.rede, "vaos": t.vaos,
    })).collect();
    json!({
        "ok": true,
        "meta": { "area": area },
        "mensagem": r.mensagem,
        "resumo": {
            "postes": r.postes, "arestasMt": r.arestas_mt, "tramos": r.tramos,
            "amaracoes": r.amaracoes, "fins": r.fins, "derivacoes": r.derivacoes,
            "passagens": r.passagens, "calculados": r.calculados, "divergencias": r.divergencias,
            "avisos": r.avisos,
        },
        "postes": postes,
        "tramos": tramos_json,
        "documento": {
            "meta": {
                "titulo": "", "nota": "", "sap": "", "folha": "01/01", "utd": "", "municipio": "",
                "data": "", "projetista": "", "cidade": "", "rodape": "Internal Use", "area": area,
            },
            "tramos": doc_tramos,
            "postes": doc_postes,
            "sel": r.lista_postes.first().map(|p| p.id.clone()),
        },
    })
}

fn dirs_para_json(dirs: &[DirecaoCalc]) -> Vec<Value> {
    dirs.iter().enumerate().map(|(i, d)| {
        let cabos: Vec<Value> = d.cabos.iter().map(|l| json!({
            "nivel": l.nivel.id(),
            "cabo": l.cabo.map(|ci| cabo(ci).id.clone()).unwrap_or_else(|| "manual".to_string()),
            "caboNome": l.cabo.map(|ci| cabo(ci).nome.clone()).unwrap_or_default(),
            "vao": l.vao,
            "manualT": l.manual_tensao,
        })).collect();
        json!({
            "id": format!("F{}", i + 1),
            "ang": d.angulo, "angCalculo": d.angulo_calculo,
            "vao": d.vao, "vaoOriginal": d.vao_original,
            "vizinho": if d.vizinho_id.is_empty() { Value::Null } else { json!(d.vizinho_id) },
            "tramo": if d.tramo_id.is_empty() { Value::Null } else { json!(d.tramo_id) },
            "cabos": cabos,
        })
    }).collect()
}

fn dirs_documento_json(dirs: &[DirecaoCalc]) -> Vec<Value> {
    dirs.iter().enumerate().map(|(i, d)| {
        let cabos: Vec<Value> = d.cabos.iter().enumerate().map(|(ci, l)| {
            let mut obj = serde_json::Map::new();
            obj.insert("id".to_string(), json!(format!("C{}", ci + 1)));
            obj.insert("nivel".to_string(), json!(l.nivel.id()));
            if l.manual {
                obj.insert("cabo".to_string(), json!("manual"));
                obj.insert("vao".to_string(), match l.vao { Some(v) => json!(v), None => Value::Null });
                obj.insert("manualT".to_string(), match l.manual_tensao { Some(v) => json!(v), None => Value::Null });
            } else {
                obj.insert("cabo".to_string(), json!(l.cabo.map(|idx| cabo(idx).id.clone()).unwrap_or_default()));
                obj.insert("vao".to_string(), match l.vao { Some(v) => json!(v), None => Value::Null });
            }
            if l.nivel == NivelCabo::Custom { obj.insert("h".to_string(), json!(l.altura_custom)); }
            Value::Object(obj)
        }).collect();
        json!({
            "id": format!("F{}", i + 1), "nome": format!("F{}", i + 1),
            "ang": d.angulo, "vao": d.vao, "vaoOriginal": d.vao_original,
            "vizinho": if d.vizinho_id.is_empty() { Value::Null } else { json!(d.vizinho_id) },
            "tramo": if d.tramo_id.is_empty() { Value::Null } else { json!(d.tramo_id) },
            "cabos": cabos,
        })
    }).collect()
}
