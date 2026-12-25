use crate::catalogo::{self, altura, CaboCatalogo};
use crate::convencao;
use crate::model::*;
use crate::seletor;
use crate::util::*;

pub fn mround(valor: f64, multiplo: f64) -> f64 {
    if multiplo <= 0.0 { return valor; }
    (valor / multiplo + 0.5 + 1e-12).floor() * multiplo
}

pub fn fechar_vao(valor: f64) -> f64 {
    if valor <= 0.0 { return 0.0; }
    let fechado = mround(valor, 5.0);
    if fechado < 5.0 { 5.0 } else { fechado }
}

pub fn calcular_vao_regulador(vaos: &[f64]) -> Option<VaoReguladorResultado> {
    let vals: Vec<f64> = vaos.iter().copied().filter(|v| *v > 0.0).collect();
    if vals.is_empty() { return None; }
    let mut soma1 = 0.0; let mut soma3 = 0.0;
    let mut maximo = f64::MIN; let mut minimo = f64::MAX;
    for v in &vals {
        soma1 += *v; soma3 += *v * *v * *v;
        if *v > maximo { maximo = *v; }
        if *v < minimo { minimo = *v; }
    }
    let vr = (soma3 / soma1).sqrt();
    Some(VaoReguladorResultado {
        vr, vr5: mround(vr, 5.0), quantidade: vals.len(), total: soma1, maximo, minimo,
    })
}

fn xlpe(cabo: &CaboCatalogo) -> bool {
    let n = cabo.nome.to_uppercase();
    n.contains("XLPE") || n.contains("AS AL")
}

fn tensao(cabo: &CaboCatalogo, vao: i32) -> Option<f64> {
    let idx = catalogo::catalogo().vaos.iter().position(|v| *v == vao)?;
    cabo.tensoes.get(idx).and_then(|v| *v)
}

fn vao_max_cabo(cabo: &CaboCatalogo) -> Option<i32> {
    let vaos = &catalogo::catalogo().vaos;
    let mut maximo = None;
    for i in 0..vaos.len().min(cabo.tensoes.len()) {
        if cabo.tensoes[i].is_some() { maximo = Some(vaos[i]); }
    }
    maximo
}

fn limite_vao_efetivo(cabo: &CaboCatalogo, area: &str) -> Option<i32> {
    let cat = catalogo::catalogo();
    let max_tabela = vao_max_cabo(cabo);
    let rural = area.eq_ignore_ascii_case("rural");
    let mut max_norma: Option<i32> = None;
    for lim in &cat.limites_mux {
        if lim.cabo.eq_ignore_ascii_case(&cabo.id) {
            max_norma = Some((if rural { lim.rural } else { lim.urbano }) as i32);
            break;
        }
    }
    if cabo.grupo.eq_ignore_ascii_case("BT") && !cabo.categoria.eq_ignore_ascii_case("bt_mux") &&
        (cabo.nome.contains("CA") || cabo.nome.contains("CU")) {
        let max_nu = cat.bt_nu_max;
        if max_norma.map(|m| max_nu < m).unwrap_or(true) { max_norma = Some(max_nu); }
    }
    match (max_norma, max_tabela) {
        (Some(n), Some(t)) if n < t => Some(n),
        (Some(n), None) => Some(n),
        _ => max_tabela,
    }
}

fn aviso_cabo_maximo(cabo: &CaboCatalogo, vao_original: f64, vao_max: i32) -> String {
    format!("{}: vao {} m acima do limite de {} m; considerada a tracao maxima tabelada ({} m).",
        cabo.nome, fmt_0_1(vao_original), vao_max, vao_max)
}

struct TracaoResult {
    t0: Option<f64>,
    vao_tabela: Option<i32>,
    interpolado: bool,
    erro: Option<String>,
    aviso: String,
}

fn tracao_tabela(cabo_idx: Option<usize>, vao: Option<f64>, modo: &str, area: &str) -> TracaoResult {
    let mut r = TracaoResult { t0: None, vao_tabela: None, interpolado: false, erro: None, aviso: String::new() };
    let cabo = match cabo_idx {
        Some(i) => catalogo::cabo(i),
        None => { r.erro = Some("Selecione o cabo.".to_string()); return r; }
    };
    let vao = match vao {
        Some(v) if v > 0.0 => v,
        _ => { r.erro = Some("Informe o vao.".to_string()); return r; }
    };
    let v_original = vao;
    let mut v = vao;
    let maximo = match limite_vao_efetivo(cabo, area) {
        Some(m) => m,
        None => { r.erro = Some("Cabo sem tracao tabelada.".to_string()); return r; }
    };
    if v > maximo as f64 + 1e-9 {
        v = maximo as f64;
        r.aviso = aviso_cabo_maximo(cabo, v_original, maximo);
    }
    let spans = &catalogo::catalogo().vaos;
    let v_round = v.round_ties_even() as i32;
    let indice_exato = spans.iter().position(|x| *x == v_round);
    let exato = (v - v.round_ties_even()).abs() < 1e-9 && indice_exato.is_some();
    let modo_vao = if modo.is_empty() { "proximo" } else { modo };
    let mut vt: Option<i32> = if exato { Some(spans[indice_exato.unwrap()]) } else { None };

    if vt.is_none() {
        if modo_vao.eq_ignore_ascii_case("interp") {
            let mut lo: Option<i32> = None;
            let mut hi: Option<i32> = None;
            for s in spans.iter().rev() {
                if (*s as f64) <= v { lo = Some(*s); break; }
            }
            for s in spans.iter() {
                if (*s as f64) >= v { hi = Some(*s); break; }
            }
            if lo.is_none() {
                match tensao(cabo, spans[0]) {
                    Some(t) => { r.vao_tabela = Some(spans[0]); r.t0 = Some(t); return r; }
                    None => { r.erro = Some("Vao abaixo da tabela.".to_string()); return r; }
                }
            }
            if hi.is_none() {
                if let Some(tmax) = tensao(cabo, maximo) {
                    r.vao_tabela = Some(maximo);
                    r.aviso = aviso_cabo_maximo(cabo, v_original, maximo);
                    r.t0 = Some(tmax); return r;
                }
                r.erro = Some(format!("Vao {} m acima da tabela.", fmt_0_1(v)));
                return r;
            }
            let lo_v = lo.unwrap(); let hi_v = hi.unwrap();
            let a = tensao(cabo, lo_v); let b = tensao(cabo, hi_v);
            match (a, b) {
                (Some(a), Some(b)) => {
                    r.interpolado = true;
                    r.vao_tabela = Some(v.round_ties_even() as i32);
                    r.t0 = Some(a + (b - a) * (v - lo_v as f64) / (hi_v as f64 - lo_v as f64));
                    return r;
                }
                _ => {
                    r.erro = Some(format!("Cabo sem tracao tabelada entre {} e {} m.", lo_v, hi_v));
                    return r;
                }
            }
        }
        let passo = if spans.len() > 1 { (spans[1] - spans[0]) as f64 } else { 5.0 };
        let passo = if passo <= 0.0 { 5.0 } else { passo };
        let alvo = if modo_vao.eq_ignore_ascii_case("acima") {
            (v / passo - 1e-9).ceil() * passo
        } else { mround(v, passo) };
        let alvo_i = alvo.round_ties_even() as i32;
        let base = if alvo_i < spans[0] { spans[0] } else { alvo_i };
        vt = Some(base);
    }
    let vt_val = vt.unwrap();
    r.vao_tabela = Some(vt_val);
    match tensao(cabo, vt_val) {
        Some(t) => r.t0 = Some(t),
        None => {
            if let Some(tmax) = tensao(cabo, maximo) {
                r.vao_tabela = Some(maximo);
                r.aviso = aviso_cabo_maximo(cabo, v_original, maximo);
                r.t0 = Some(tmax);
            } else {
                r.erro = Some(format!("Sem tracao tabelada para {} m (limite do cabo: {} m).", vt_val, maximo));
            }
        }
    }
    r
}

fn fator_nivel(alt: &catalogo::AlturaCatalogo, nivel: NivelCabo, altura_custom: Option<f64>)
    -> (Option<f64>, Option<f64>, Option<String>) {
    let h = alt.altura_util;
    let h_apl = match nivel {
        NivelCabo::Bt => Some(alt.bt),
        NivelCabo::Ilum => Some(alt.ilum),
        NivelCabo::N1 => Some(h),
        NivelCabo::N2 => Some(alt.n2),
        NivelCabo::N3 => Some(alt.n3),
        NivelCabo::N4 => Some(alt.n4),
        NivelCabo::Custom => altura_custom,
    };
    let h_apl = match h_apl {
        Some(v) if !v.is_nan() => v,
        _ => return (None, None, Some("Informe a altura de aplicacao.".to_string())),
    };
    if h_apl <= 0.0 {
        return (Some(0.0), Some(h_apl), Some(format!("Nivel inexistente para poste de {} m (fator 0 na planilha).", fmt_0_1(alt.h))));
    }
    (Some(h_apl / h), Some(h_apl), None)
}

fn fator_dt(phi: f64) -> f64 {
    if phi < 1e-6 { return 1.0; }
    let arr = &catalogo::catalogo().fator_dt;
    for f in arr {
        if phi <= f.ate + 1e-9 { return f.fator; }
    }
    arr.last().map(|f| f.fator).unwrap_or(0.5)
}

fn escolher(lista: &[catalogo::PosteCatalogo], valor: f64, altura_poste: f64, minimo: Option<f64>) -> Option<f64> {
    for c in lista {
        if let Some(hm) = c.h_max { if altura_poste > hm { continue; } }
        if let Some(m) = minimo { if c.n < m { continue; } }
        if valor <= c.limite + 1e-9 { return Some(c.n); }
    }
    None
}

fn avisos_vao(area: &str, cabo: &CaboCatalogo, vao: f64, avisos: &mut Vec<String>, direcao: &str) {
    let cat = catalogo::catalogo();
    let rural = area.eq_ignore_ascii_case("rural");
    for limite in &cat.limites_mux {
        if !limite.cabo.eq_ignore_ascii_case(&cabo.id) { continue; }
        let maximo = if rural { limite.rural } else { limite.urbano };
        if vao > maximo {
            avisos.push(format!("{} - {}: vao {} m acima do maximo {} de {} m (DIS-NOR-014 6.1.10).",
                direcao, cabo.nome, fmt_0_1(vao), if rural { "rural" } else { "urbano" }, fmt_0(maximo)));
        }
    }
    if cabo.categoria.eq_ignore_ascii_case("bt_mux") && vao > 60.0 {
        avisos.push(format!("{} - {}: vao > 60 m (caso especial, fora do escopo da planilha).", direcao, cabo.nome));
    }
    if cabo.grupo.eq_ignore_ascii_case("BT") &&
        (cabo.nome.contains("CA") || cabo.nome.contains("CU")) &&
        !cabo.categoria.eq_ignore_ascii_case("bt_mux") && vao > cat.bt_nu_max as f64 {
        avisos.push(format!("{} - {}: vao de BT nua acima de {} m.", direcao, cabo.nome, cat.bt_nu_max));
    }
}

pub fn calcular(poste: &PosteCalc) -> ResultadoCalc {
    let mut resultado = ResultadoCalc::default();
    let alt = match altura(poste.altura) {
        Some(a) => a,
        None => {
            resultado.erros.push("Altura do poste nao encontrada na tabela de alturas.".to_string());
            return resultado;
        }
    };
    resultado.altura_util = alt.altura_util;

    let relativo = poste.modo_angulo.eq_ignore_ascii_case("RELATIVO");
    let offset = if relativo { poste.referencia_angulo } else { 0.0 };
    resultado.modo_angulo = if relativo { "RELATIVO" } else { "ABSOLUTO" }.to_string();
    resultado.referencia_angulo = offset;
    resultado.referencia_nome = if relativo {
        if poste.referencia_indice >= 0 && (poste.referencia_indice as usize) < poste.direcoes.len() {
            format!("F{}", poste.referencia_indice + 1)
        } else { String::new() }
    } else { String::new() };

    let mut fx = 0.0;
    let mut fy = 0.0;
    let mut tem_xlpe = false;
    for (i, direcao) in poste.direcoes.iter().enumerate() {
        let nome_dir = format!("F{}", i + 1);
        let mut angulo = convencao::angulo_de_calculo(direcao);
        if direcao.angulo_calculo.is_none() { angulo -= offset; }
        let rad = angulo * std::f64::consts::PI / 180.0;
        let mut total_direcao = 0.0;
        for linha in &direcao.cabos {
            let cabo_idx = linha.cabo;
            let vao = linha.vao.or(direcao.vao);
            let mut t0: Option<f64> = None;
            if linha.manual {
                t0 = linha.manual_tensao;
                if t0.is_none() {
                    resultado.erros.push(format!("{}: informe a tracao manual (daN).", nome_dir));
                }
            } else {
                let tr = tracao_tabela(cabo_idx, vao, &poste.modo_vao, &poste.area);
                t0 = tr.t0;
                if let Some(e) = tr.erro {
                    resultado.erros.push(format!("{}: {}", nome_dir, e));
                }
                if !tr.aviso.is_empty() {
                    resultado.avisos.push(format!("{} - {}", nome_dir, tr.aviso));
                }
            }
            if let Some(ci) = cabo_idx {
                let cab = catalogo::cabo(ci);
                if xlpe(cab) { tem_xlpe = true; }
                if let Some(v) = vao {
                    if v > 0.0 { avisos_vao(&poste.area, cab, v, &mut resultado.avisos, &nome_dir); }
                }
                let grupo_nivel = linha.nivel.grupo();
                if grupo_nivel != "*" && !cab.grupo.eq_ignore_ascii_case(grupo_nivel) {
                    resultado.avisos.push(format!("{} - {}: cabo de {} em nivel de {}.", nome_dir, cab.nome, cab.grupo, grupo_nivel));
                }
            }
            let (fator, _h_apl, err) = fator_nivel(alt, linha.nivel, linha.altura_custom);
            if let Some(e) = err { resultado.erros.push(format!("{}: {}", nome_dir, e)); }
            let t = match (t0, fator) { (Some(a), Some(b)) => Some(a * b), _ => None };
            if let Some(tv) = t {
                total_direcao += tv;
                if tv > 0.0 {
                    let nome = format!("F{}", resultado.forcas.len() + 1);
                    let desc = cabo_idx.map(|ci| catalogo::cabo(ci).nome.clone()).unwrap_or_default();
                    resultado.forcas.push(ForcaCabo { nome, angulo, forca: tv, descricao: desc });
                }
            }
        }
        let mut dir_fx = total_direcao * rad.cos();
        let mut dir_fy = total_direcao * rad.sin();
        if dir_fx.abs() < 1e-9 { dir_fx = 0.0; }
        if dir_fy.abs() < 1e-9 { dir_fy = 0.0; }
        fx += dir_fx; fy += dir_fy;
    }
    if fx.abs() < 1e-6 { fx = 0.0; }
    if fy.abs() < 1e-6 { fy = 0.0; }
    resultado.fx = fx; resultado.fy = fy;
    resultado.r = (fx * fx + fy * fy).sqrt();
    resultado.tem_xlpe = tem_xlpe;
    resultado.rumo = if resultado.r > 0.0 {
        (fy.atan2(fx) * 180.0 / std::f64::consts::PI + 360.0) % 360.0
    } else { 0.0 };

    let dt_ori_calculo = poste.dt_ori_calculo.unwrap_or(poste.dt_ori - offset);
    let eixo_maior = normalizar_eixo(dt_ori_calculo);
    let diferenca = ((resultado.rumo - eixo_maior) % 180.0 + 180.0) % 180.0;
    resultado.phi = if resultado.r > 0.0 { diferenca.min(180.0 - diferenca) } else { 0.0 };
    resultado.fator_dt = fator_dt(resultado.phi);
    resultado.deq = resultado.r / resultado.fator_dt;
    resultado.eixo_maior_esforco = eixo_maior;
    resultado.eixo_menor_esforco = normalizar_eixo(dt_ori_calculo + 90.0);
    resultado.zona_esforco = if resultado.r <= 0.0 { String::new() }
        else if resultado.phi <= 22.5 { "MAIOR".to_string() }
        else if resultado.phi >= 67.5 { "MENOR".to_string() }
        else { "INTERMEDIARIO".to_string() };

    let circular = poste.tipo_poste.eq_ignore_ascii_case("CIRC");
    let mut minimo_dt = None;
    let mut minimo_circ = None;
    if poste.amarracao && tem_xlpe {
        let cat = catalogo::catalogo();
        minimo_dt = Some(cat.min_amarracao_dt);
        minimo_circ = Some(cat.min_amarracao_circ);
    }
    if resultado.r > 0.0 {
        let cat = catalogo::catalogo();
        resultado.rec_dt = escolher(&cat.postes_dt, resultado.deq, poste.altura, minimo_dt);
        resultado.rec_circ = escolher(&cat.postes_circ, resultado.r, poste.altura, minimo_circ);
        resultado.rec_fibra = escolher(&cat.postes_fibra, resultado.r, poste.altura, None);
        if resultado.rec_circ.is_none() {
            resultado.erros.push("Resultante acima do maior poste circular do catalogo.".to_string());
        }
        if resultado.rec_dt.is_some() && !circular {
            resultado.rec_tipo = "DT".to_string(); resultado.rec_valor = resultado.rec_dt;
        } else if resultado.rec_circ.is_some() {
            resultado.rec_tipo = "CIRC".to_string(); resultado.rec_valor = resultado.rec_circ;
        } else if resultado.rec_dt.is_some() {
            resultado.rec_tipo = "DT".to_string(); resultado.rec_valor = resultado.rec_dt;
        }
    }
    resultado.esforco_atual = poste.esforco;
    if !circular && resultado.r > 0.0 {
        if let Some(esforco) = poste.esforco {
            if esforco > 0.0 {
                let alvo_eixo = normalizar_eixo(resultado.rumo);
                let mut delta = alvo_eixo - eixo_maior;
                while delta > 90.0 { delta -= 180.0; }
                while delta < -90.0 { delta += 180.0; }
                resultado.pode_rotacionar = true;
                resultado.delta_rotacao = delta;
                resultado.angulo_sugerido = alvo_eixo;
                resultado.rotacao_aproveita = resultado.r <= esforco + 1e-6;
                resultado.precisa_rotacionar = resultado.deq > esforco + 1e-6 && resultado.r <= esforco + 1e-6;
            }
        }
    }
    if let Some(md) = minimo_dt {
        let mc = minimo_circ.unwrap_or(0.0);
        resultado.avisos.push(format!("Amarracao com rede protegida: minimo DT {} / circular {} daN (DIS-NOR-013, item 6.11.3).", fmt_0(md), fmt_0(mc)));
    }
    seletor::selecionar(poste, &mut resultado);
    resultado
}
