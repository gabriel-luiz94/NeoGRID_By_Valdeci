use crate::catalogo;
use crate::convencao;
use crate::model::*;
use crate::motor;
use crate::norma;
use crate::util::*;
use serde_json::{json, Value};

fn campo<'a>(obj: &'a Value, nome: &str) -> Option<&'a Value> {
    obj.get(nome).filter(|v| !v.is_null())
}
fn texto(obj: &Value, nome: &str) -> String {
    campo(obj, nome).and_then(|v| v.as_str()).unwrap_or("").to_string()
}
fn texto_vazio(obj: &Value, nome: &str) -> String { texto(obj, nome) }
fn numero(obj: &Value, nome: &str, padrao: f64) -> f64 {
    campo(obj, nome).and_then(|v| {
        if let Some(n) = v.as_f64() { Some(n) }
        else if let Some(s) = v.as_str() { s.parse::<f64>().ok() }
        else { None }
    }).unwrap_or(padrao)
}
fn numero_null(obj: &Value, nome: &str) -> Option<f64> {
    let v = campo(obj, nome)?;
    if let Some(n) = v.as_f64() { Some(n) }
    else if let Some(s) = v.as_str() {
        let t = s.trim();
        if t.is_empty() { None } else { t.parse::<f64>().ok() }
    } else { None }
}
fn booleano(obj: &Value, nome: &str, padrao: bool) -> bool {
    match campo(obj, nome) {
        Some(Value::Bool(b)) => *b,
        Some(Value::String(s)) => s.eq_ignore_ascii_case("true") || s == "1",
        Some(Value::Number(n)) => n.as_i64().unwrap_or(0) != 0,
        _ => padrao,
    }
}
fn objeto<'a>(obj: &'a Value, nome: &str) -> Option<&'a Value> {
    obj.get(nome).filter(|v| v.is_object())
}
fn lista<'a>(obj: &'a Value, nome: &str) -> &'a [Value] {
    obj.get(nome).and_then(|v| v.as_array()).map(|a| a.as_slice()).unwrap_or(&[])
}

fn vao(valor: Option<f64>) -> Option<f64> { valor.map(motor::fechar_vao) }

fn indice_referencia(nome: &str, angulo: f64, direcoes: &[DirecaoCalc]) -> i32 {
    let mut indice: i32 = -1;
    if !nome.is_empty() {
        let t = nome.trim().to_uppercase();
        if let Some(rest) = t.strip_prefix('F') {
            if let Ok(n) = rest.parse::<i32>() { indice = n - 1; }
        }
    }
    if indice < 0 || indice as usize >= direcoes.len() {
        for (i, d) in direcoes.iter().enumerate() {
            if (d.angulo - angulo).abs() < 1e-6 { indice = i as i32; break; }
        }
    }
    if indice < 0 || indice as usize >= direcoes.len() { indice = 0; }
    indice
}

fn ler_direcao(obj: &Value) -> DirecaoCalc {
    let mut d = DirecaoCalc::default();
    d.angulo = numero(obj, "ang", 0.0);
    d.vao = vao(numero_null(obj, "vao"));
    d.vao_original = vao(numero_null(obj, "vaoOriginal"));
    if d.vao_original.is_none() { d.vao_original = d.vao; }
    d.vizinho_id = texto_vazio(obj, "vizinho");
    d.tramo_id = texto(obj, "tramo");
    d.tramo_bt_id = texto(obj, "tramoBt");
    for c in lista(obj, "cabos") {
        let mut linha = CaboLinhaCalc { nivel: NivelCabo::de_id(&texto(c, "nivel")), cabo: None,
            manual: false, manual_tensao: None, vao: vao(numero_null(c, "vao")), altura_custom: None };
        if linha.nivel == NivelCabo::Custom { linha.altura_custom = numero_null(c, "h"); }
        let cabo_id = texto(c, "cabo");
        if cabo_id.eq_ignore_ascii_case("manual") {
            linha.manual = true;
            linha.manual_tensao = numero_null(c, "manualT");
        } else {
            linha.cabo = catalogo::cabo_por_id(&cabo_id);
        }
        d.cabos.push(linha);
    }
    d
}

fn ler_poste(obj: &Value, indice: usize) -> PosteCalc {
    let mut p = PosteCalc::novo();
    p.nome = texto(obj, "id");
    if p.nome.is_empty() { p.nome = texto(obj, "nome"); }
    if p.nome.is_empty() { p.nome = format!("P{}", indice + 1); }
    p.altura = numero(obj, "altura", 12.0);
    p.esforco = numero_null(obj, "esforco");
    p.dt_ori = numero(obj, "dtOri", 0.0);
    p.amarracao = booleano(obj, "amarracao", false);
    p.norma = texto_vazio(obj, "norma");
    p.usar_norma = !p.norma.is_empty();
    p.norma_modo = texto_vazio(obj, "normaModo");
    if p.norma_modo.is_empty() { p.norma_modo = "AUTO".to_string(); }
    p.norma_classe_kv = texto_vazio(obj, "normaKv");
    p.norma_estrutura = texto_vazio(obj, "normaEstrutura");
    if let Some(m) = objeto(obj, "normaManual") {
        p.norma_manual_cabo = texto_vazio(m, "cabo");
        p.norma_manual_estruturas = texto_vazio(m, "estruturas");
        p.norma_manual_cruzeta = texto_vazio(m, "cruzeta");
        p.norma_manual_carta = texto_vazio(m, "carta");
        p.norma_manual_estrutura = texto_vazio(m, "estrutura");
        p.norma_manual_vao_max = numero_null(m, "vaoMax");
    }
    let modo_vao = texto(obj, "modoVao");
    p.modo_vao = if modo_vao.is_empty() { "proximo".to_string() } else { modo_vao };
    let tipo = texto(obj, "tipoPoste");
    p.tipo_poste = if tipo.eq_ignore_ascii_case("CIRC") { "CIRC".to_string() } else { "DT".to_string() };
    let modo_ang = texto(obj, "modoAngulo");
    p.modo_angulo = if modo_ang.eq_ignore_ascii_case("RELATIVO") { "RELATIVO".to_string() } else { "ABSOLUTO".to_string() };
    for d in lista(obj, "dirs") { p.direcoes.push(ler_direcao(d)); }
    if p.modo_angulo == "RELATIVO" {
        let referencia = numero(obj, "anguloRef", 0.0);
        let nome_ref = texto(obj, "referencia");
        let idx = indice_referencia(&nome_ref, referencia, &p.direcoes);
        p.referencia_indice = idx;
        p.referencia_angulo = if idx >= 0 && (idx as usize) < p.direcoes.len() {
            p.direcoes[idx as usize].angulo
        } else { referencia };
    } else {
        p.referencia_indice = 0;
        p.referencia_angulo = 0.0;
    }
    let sentido = texto(obj, "sentido");
    let ang_rel = booleano(obj, "angRel", false);
    if !sentido.is_empty() || ang_rel {
        p.sentido_site = if sentido.is_empty() { "ah".to_string() } else { sentido };
        p.angulo_relativo_site = ang_rel;
        convencao::aplicar(&mut p);
    }
    p
}

fn ler_tramo(obj: &Value, indice: usize) -> TramoCalc {
    let mut t = TramoCalc::default();
    t.id = texto(obj, "id");
    if t.id.is_empty() { t.id = format!("T{}", indice + 1); }
    t.nome = texto(obj, "nome");
    if t.nome.is_empty() { t.nome = t.id.clone(); }
    t.rede = texto_vazio(obj, "rede");
    if t.rede.is_empty() { t.rede = "MT".to_string(); }
    for v in lista(obj, "vaos") {
        let numero_v = v.as_f64().unwrap_or_else(|| v.as_str().and_then(|s| s.parse().ok()).unwrap_or(0.0));
        if numero_v > 0.0 { t.vaos.push(motor::fechar_vao(numero_v)); }
    }
    if let Some(reg) = motor::calcular_vao_regulador(&t.vaos) { t.vr = reg.vr; t.vr5 = reg.vr5; }
    t
}

pub fn ler_calculo_json(json_texto: &str) -> Result<CalculoProjeto, String> {
    let raiz: Value = serde_json::from_str(json_texto).map_err(|e| format!("JSON invalido: {}", e))?;
    if !raiz.is_object() { return Err("JSON sem objeto raiz.".to_string()); }
    let mut projeto = CalculoProjeto::novo();
    if let Some(meta) = objeto(&raiz, "meta") {
        let titulo = texto(meta, "titulo");
        if !titulo.is_empty() { projeto.titulo = titulo; }
        projeto.nota = texto_vazio(meta, "nota");
        projeto.sap = texto_vazio(meta, "sap");
        let folha = texto(meta, "folha");
        if !folha.is_empty() { projeto.folha = folha; }
        projeto.utd = texto_vazio(meta, "utd");
        projeto.municipio = texto_vazio(meta, "municipio");
        let data = texto(meta, "data");
        if !data.is_empty() { projeto.data_relatorio = data; }
        projeto.projetista = texto_vazio(meta, "projetista");
        projeto.cidade = texto_vazio(meta, "cidade");
        projeto.rodape = texto_vazio(meta, "rodape");
        let area = texto(meta, "area");
        if !area.is_empty() { projeto.area = area; }
    }
    for (i, t) in lista(&raiz, "tramos").iter().enumerate() {
        projeto.tramos.push(ler_tramo(t, i));
    }
    for (i, p) in lista(&raiz, "postes").iter().enumerate() {
        projeto.posts.push(ler_poste(p, i));
    }
    projeto.selecionado = texto(&raiz, "sel");
    if projeto.posts.is_empty() { return Err("O JSON nao contem postes.".to_string()); }
    Ok(projeto)
}

pub fn resolver_tramos(projeto: &mut CalculoProjeto) {
    let tramos: Vec<TramoCalc> = projeto.tramos.clone();
    for poste in &mut projeto.posts {
        for dir in &mut poste.direcoes {
            let vao_base = dir.vao_original.or(dir.vao);
            let vr_mt = tramos.iter()
                .find(|t| !dir.tramo_id.is_empty() && t.id.eq_ignore_ascii_case(&dir.tramo_id))
                .and_then(|t| if t.vr5 > 0.0 { Some(t.vr5) } else { None });
            let vr_bt = tramos.iter()
                .find(|t| !dir.tramo_bt_id.is_empty() && t.id.eq_ignore_ascii_case(&dir.tramo_bt_id))
                .and_then(|t| if t.vr5 > 0.0 { Some(t.vr5) } else { None });
            if let Some(v) = vr_mt {
                dir.vao = Some(v);
            } else if let Some(orig) = vao_base {
                if orig > 0.0 { dir.vao = Some(orig); }
            }
            for linha in &mut dir.cabos {
                let eh_bt = matches!(linha.nivel, NivelCabo::Bt | NivelCabo::Ilum);
                if eh_bt {
                    // BT/iluminacao: usa o VR5 do tramo BT quando existir; sem
                    // tramo BT mantem o vao original do cabo (nao herda o VR5 MT).
                    if let Some(v) = vr_bt { linha.vao = Some(v); }
                } else if vr_mt.is_some() {
                    // MT: herda o VR5 do tramo MT em dir.vao.
                    linha.vao = None;
                }
            }
        }
    }
}

pub fn resultado_norma_json(norma: &ResultadoNorma) -> Value {
    let mut obj = serde_json::Map::new();
    obj.insert("ok".to_string(), json!(norma.ok));
    obj.insert("fonte".to_string(), if norma.fonte.is_empty() { Value::Null } else { json!(norma.fonte) });
    obj.insert("texto".to_string(), json!(norma::texto_poste_definido(norma)));
    if norma.por_estrutura { obj.insert("porEstrutura".to_string(), json!(true)); }
    if norma.angulo_fora_faixa { obj.insert("anguloForaFaixa".to_string(), json!(true)); }
    if norma.ok {
        obj.insert("estrutura".to_string(), if norma.estrutura.is_empty() { Value::Null } else { json!(norma.estrutura) });
        obj.insert("estruturas".to_string(), match &norma.estruturas { Some(s) => json!(s), None => Value::Null });
        obj.insert("poste".to_string(), if norma.poste.is_empty() { Value::Null } else { json!(norma.poste) });
        obj.insert("estai1".to_string(), if norma.estai1.is_empty() { Value::Null } else { json!(norma.estai1) });
        obj.insert("estai2".to_string(), if norma.estai2.is_empty() { Value::Null } else { json!(norma.estai2) });
        if !norma.tabela.is_empty() { obj.insert("tabela".to_string(), json!(norma.tabela)); }
        if !norma.estai_lateral.is_empty() { obj.insert("estaiLateral".to_string(), json!(norma.estai_lateral)); }
        if !norma.estai_longitudinal.is_empty() { obj.insert("estaiLongitudinal".to_string(), json!(norma.estai_longitudinal)); }
        if norma.tracao_reduzida { obj.insert("tracaoReduzida".to_string(), json!(true)); }
        if norma.estrutura_tipo2 { obj.insert("tipo2".to_string(), json!(true)); }
        if !norma.aviso_uso.is_empty() { obj.insert("avisoUso".to_string(), json!(norma.aviso_uso)); }
        obj.insert("carta".to_string(), if norma.carta.is_empty() { Value::Null } else { json!(norma.carta) });
        obj.insert("cruzeta".to_string(), if norma.cruzeta.is_empty() { Value::Null } else { json!(norma.cruzeta) });
        obj.insert("classeKv".to_string(), if norma.classe_kv.is_empty() { Value::Null } else { json!(norma.classe_kv) });
        obj.insert("vaoMax".to_string(), json!(norma.vao_max));
        obj.insert("angulo".to_string(), json!(norma.angulo));
        obj.insert("vao".to_string(), json!(norma.vao));
        if let Some(av) = &norma.aviso {
            if !av.is_empty() { obj.insert("aviso".to_string(), json!(av)); }
        }
    } else if let Some(av) = &norma.aviso {
        obj.insert("aviso".to_string(), json!(av));
    }
    Value::Object(obj)
}

/// Recalcula um JSON salvo no formato do CadSuite (meta/tramos/postes/sel).
/// Devolve as postes com resultadoTipo/resultadoNorma conferidos.
pub fn recalcular_salvo(json_texto: &str) -> Result<Value, String> {
    let projeto = ler_calculo_json(json_texto)?;
    let mut postes_out = Vec::new();
    for poste in &projeto.posts {
        let base = motor::calcular(poste);
        let mut obj = serde_json::Map::new();
        obj.insert("id".to_string(), json!(poste.nome));
        obj.insert("nome".to_string(), json!(poste.nome));
        obj.insert("altura".to_string(), json!(poste.altura));
        obj.insert("esforco".to_string(), match poste.esforco { Some(v) => json!(v), None => Value::Null });
        obj.insert("norma".to_string(), json!(poste.norma));
        obj.insert("normaModo".to_string(), json!(poste.norma_modo));
        obj.insert("tipoPoste".to_string(), json!(poste.tipo_poste));
        let (resultado_tipo, norma_json) = if poste.usar_norma {
            let n = norma::consultar(poste, Some(&base));
            let tipo = if n.ok { "NORMA" } else { "NORMA_SEM_SOLUCAO" };
            (tipo.to_string(), Some(resultado_norma_json(&n)))
        } else { ("CALCULO".to_string(), None) };
        obj.insert("resultadoTipo".to_string(), json!(resultado_tipo));
        if let Some(nj) = norma_json { obj.insert("resultadoNorma".to_string(), nj); }
        let mut calc = serde_json::Map::new();
        calc.insert("ok".to_string(), json!(base.ok()));
        calc.insert("r".to_string(), json!(base.r));
        calc.insert("fx".to_string(), json!(base.fx));
        calc.insert("fy".to_string(), json!(base.fy));
        calc.insert("rumo".to_string(), json!(base.rumo));
        calc.insert("phi".to_string(), json!(base.phi));
        calc.insert("fatorDt".to_string(), json!(base.fator_dt));
        calc.insert("deq".to_string(), json!(base.deq));
        calc.insert("recTipo".to_string(), json!(base.rec_tipo));
        calc.insert("recValor".to_string(), match base.rec_valor { Some(v) => json!(v), None => Value::Null });
        calc.insert("tipoRedeEstrutura".to_string(), json!(base.tipo_rede_estrutura));
        calc.insert("tipoSituacaoEstrutura".to_string(), json!(base.tipo_situacao_estrutura));
        calc.insert("estruturaRecomendada".to_string(), json!(base.estrutura_recomendada));
        calc.insert("anguloExterno".to_string(), json!(base.angulo_externo));
        calc.insert("anguloInterno".to_string(), json!(base.angulo_interno));
        calc.insert("erros".to_string(), json!(base.erros));
        calc.insert("avisos".to_string(), json!(base.avisos));
        obj.insert("calculo".to_string(), Value::Object(calc));
        postes_out.push(Value::Object(obj));
    }
    Ok(json!({ "ok": true, "meta": { "titulo": projeto.titulo, "area": projeto.area }, "postes": postes_out }))
}

pub fn valor_norma_publico(n: &ResultadoNorma) -> Value { resultado_norma_json(n) }
pub fn txt(obj: &Value, nome: &str) -> String { texto(obj, nome) }
pub fn num(obj: &Value, nome: &str, padrao: f64) -> f64 { numero(obj, nome, padrao) }
pub fn num_null(obj: &Value, nome: &str) -> Option<f64> { numero_null(obj, nome) }
pub fn bool_(obj: &Value, nome: &str, padrao: bool) -> bool { booleano(obj, nome, padrao) }
pub fn arr<'a>(obj: &'a Value, nome: &str) -> &'a [Value] { lista(obj, nome) }
pub fn obj<'a>(obj: &'a Value, nome: &str) -> Option<&'a Value> { objeto(obj, nome) }
