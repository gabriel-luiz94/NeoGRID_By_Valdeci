use crate::catalogo::{ptc, CasoPtc, TabelaPtc};
use crate::model::{AlternativaPtc083, ResultadoPtc083};
use crate::util::*;

pub fn tabela_do_cabo(cabo: &str) -> Option<&'static TabelaPtc> {
    let mut n = cabo.to_uppercase().trim().to_string();
    n = n.replace('²', "2");
    let n = n.replace('�', "2");
    if n.is_empty() { return None; }
    let tabelas = &ptc().tabelas;
    // ordem importa (nomes compostos primeiro)
    if n.contains("4/0") && n.contains("PENGUIN") { return Some(&tabelas[2]); }
    if n.contains("336,4") || n.contains("336.4") || n.contains("LINNET") { return Some(&tabelas[3]); }
    if n.contains("246,9") || n.contains("246.9") || n.contains("ALLIANCE") { return Some(&tabelas[2]); }
    if n.contains("465,4") || n.contains("465.4") || n.contains("CAIRO") { return Some(&tabelas[3]); }
    if n.contains("77,47") || n.contains("77.47") || n.contains("AMES") { return Some(&tabelas[0]); }
    if n.contains("155,4") || n.contains("155.4") || n.contains("ANAHEIM") { return Some(&tabelas[1]); }
    if n.contains("1/0") && n.contains("RAVEN") { return Some(&tabelas[1]); }
    let eh_cobre = n.contains("COBRE") || n.contains(" CU") || n.contains("CU ") || n.ends_with("CU");
    if eh_cobre {
        if n.contains("95") { return Some(&tabelas[4]); }
        if n.contains("120") { return Some(&tabelas[4]); }
        if n.contains("70") { return Some(&tabelas[3]); }
        if n.contains("35") { return Some(&tabelas[1]); }
    }
    if n.contains("4 AWG") || n.contains("4 CAA") || n.contains("SWAN") || n.contains("PENGUIN") {
        return Some(&tabelas[0]);
    }
    None
}

pub fn estruturas_candidatas(tabela: &TabelaPtc, angulo: f64, fim: bool) -> Vec<String> {
    let mut lista = Vec::new();
    if fim { lista.push("N3".to_string()); return lista; }
    if angulo <= 0.01 {
        for s in ["N1/M1", "N4", "TE", "HT/HTE"] { lista.push(s.to_string()); }
        return lista;
    }
    for s in ["N1/M1", "N2/M2", "N4", "TE"] { lista.push(s.to_string()); }
    if angulo > 60.0 { lista.insert(0, "N3-N3".to_string()); } else { lista.push("N3-N3".to_string()); }
    lista.push("HT/HTE".to_string());
    lista
}

pub fn estrutura_do_angulo(tabela: &TabelaPtc, angulo: f64, fim: bool) -> Option<String> {
    let candidatas = estruturas_candidatas(tabela, angulo, fim);
    for cand in &candidatas {
        for caso in &tabela.casos {
            if !caso.estrutura.eq_ignore_ascii_case(cand) { continue; }
            if caso.fim != fim { continue; }
            if !angulo_atende(caso, angulo) { continue; }
            return Some(cand.clone());
        }
    }
    None
}

pub fn consultar(tabela: &TabelaPtc, estrutura: &str, angulo: f64, vao: f64, fim: bool) -> ResultadoPtc083 {
    let mut r = ResultadoPtc083::default();
    r.angulo = angulo; r.vao = vao; r.fim = fim;
    r.tabela = tabela.id.clone();
    r.cabos = tabela.cabos.clone();
    r.tracao_reduzida = tabela.tracao_reduzida;
    r.estrutura = estrutura.to_string();

    let mut escolhido: Option<&CasoPtc> = None;
    let mut limite: Option<&CasoPtc> = None;
    for caso in &tabela.casos {
        if !caso.estrutura.eq_ignore_ascii_case(estrutura) { continue; }
        if caso.fim != fim { continue; }
        if !angulo_atende(caso, angulo) { continue; }
        if limite.map(|l| caso.vao_max > l.vao_max).unwrap_or(true) { limite = Some(caso); }
        if caso.vao_max < vao { continue; }
        if escolhido.map(|e| caso.vao_max < e.vao_max).unwrap_or(true) { escolhido = Some(caso); }
    }
    if let Some(c) = escolhido {
        r.ok = true;
        r.poste = c.poste.clone();
        r.estai_lateral = c.estai_lat.clone();
        r.estai_longitudinal = c.estai_long.clone();
        r.vao_max = c.vao_max;
        r.nota = c.nota.clone();
        r.fonte = format!("DIS-PTC-083 Rev. 04 - {} ({})", tabela.id, tabela.cabos);
        r.alternativas = estruturas_que_atendem(tabela, angulo, vao, fim);
        for a in r.alternativas.iter_mut() {
            if a.estrutura.eq_ignore_ascii_case(estrutura) { a.selecionada = true; break; }
        }
        return r;
    }
    r.aviso = Some(if let Some(l) = limite {
        format!("Vao de {} m excede o maximo da {} ({} m) para {} neste angulo.",
                fmt_0_1(vao), tabela.id, fmt_0(l.vao_max), estrutura)
    } else {
        format!("Sem caso na {} para {} neste angulo.", tabela.id, estrutura)
    });
    r
}

pub fn consultar_por_estrutura(tabela: &TabelaPtc, estrutura: &str, angulo: f64, vao: f64,
                               fim: bool) -> ResultadoPtc083 {
    let mut r = ResultadoPtc083::default();
    r.angulo = angulo; r.angulo_consulta = angulo; r.vao = vao; r.fim = fim;
    r.estrutura = estrutura.to_string();
    r.tabela = tabela.id.clone();
    r.cabos = tabela.cabos.clone();
    r.tracao_reduzida = tabela.tracao_reduzida;

    let todos: Vec<&CasoPtc> = tabela.casos.iter().filter(|c| mesma_estrutura(&c.estrutura, estrutura)).collect();
    if todos.is_empty() {
        r.aviso = Some(format!("Estrutura {} nao cadastrada na {}.", estrutura, tabela.id));
        return r;
    }
    let mut candidatos: Vec<&CasoPtc> = todos.iter().cloned().filter(|c| c.fim == fim).collect();
    if candidatos.is_empty() { candidatos = todos; }

    let mut escolhido: Option<&CasoPtc> = None;
    let mut limite: Option<&CasoPtc> = None;
    for caso in &candidatos {
        if !angulo_atende(caso, angulo) { continue; }
        if limite.map(|l| caso.vao_max > l.vao_max).unwrap_or(true) { limite = Some(caso); }
        if caso.vao_max < vao { continue; }
        if escolhido.map(|e| caso.vao_max < e.vao_max).unwrap_or(true) { escolhido = Some(caso); }
    }
    if escolhido.is_none() && limite.is_some() {
        let l = limite.unwrap();
        r.aviso = Some(format!("Vao de {} m excede o maximo da {} ({} m) para {} neste angulo.",
            fmt_0_1(vao), tabela.id, fmt_0(l.vao_max), estrutura));
        return r;
    }
    if escolhido.is_none() {
        let mut menor_distancia = f64::MAX;
        let mut faixa: Vec<&CasoPtc> = Vec::new();
        for caso in &candidatos {
            let distancia = distancia_angulo(caso, angulo);
            if distancia < menor_distancia - 0.001 {
                menor_distancia = distancia;
                faixa.clear(); faixa.push(caso);
            } else if (distancia - menor_distancia).abs() <= 0.001 {
                faixa.push(caso);
            }
        }
        let mut limite_faixa: Option<&CasoPtc> = None;
        for caso in &faixa {
            if limite_faixa.map(|l| caso.vao_max > l.vao_max).unwrap_or(true) { limite_faixa = Some(caso); }
            if caso.vao_max < vao { continue; }
            if escolhido.map(|e| caso.vao_max < e.vao_max).unwrap_or(true) { escolhido = Some(caso); }
        }
        if escolhido.is_none() {
            let max = limite_faixa.map(|l| l.vao_max).unwrap_or(0.0);
            r.aviso = Some(format!("Vao de {} m excede o maximo da {} ({} m) para {} na faixa de angulo limite.",
                fmt_0_1(vao), tabela.id, fmt_0(max), estrutura));
            return r;
        }
        let escolhido_ref = escolhido.unwrap();
        r.angulo_fora_faixa = true;
        r.angulo_consulta = angulo_limite(escolhido_ref, angulo);
        r.aviso = Some(format!("Angulo de {} graus fora da faixa da {} para {}; usado o caso limite{}.",
            fmt_0_1(angulo), tabela.id, estrutura, faixa_angulo_texto(escolhido_ref)));
    }
    let c = escolhido.unwrap();
    r.ok = true;
    r.poste = c.poste.clone();
    r.estai_lateral = c.estai_lat.clone();
    r.estai_longitudinal = c.estai_long.clone();
    r.vao_max = c.vao_max;
    r.nota = c.nota.clone();
    r.fonte = format!("DIS-PTC-083 Rev. 04 - {} ({})", tabela.id, tabela.cabos);
    r
}

fn faixa_angulo_texto(caso: &CasoPtc) -> String {
    if caso.ang_min < -0.5 {
        return format!(" (0 a {} graus)", fmt_0_1(caso.ang_max));
    }
    if caso.ang_min <= 0.011 && caso.ang_max <= 0.011 {
        return " (0 grau)".to_string();
    }
    format!(" ({} a {} graus)", fmt_0_1(caso.ang_min), fmt_0_1(caso.ang_max))
}

fn distancia_angulo(caso: &CasoPtc, angulo: f64) -> f64 {
    let a = angulo.abs();
    if caso.ang_min <= 0.011 && caso.ang_max <= 0.011 { return a; }
    let min = if caso.ang_min < -0.5 { 0.0 } else { caso.ang_min };
    let max = caso.ang_max;
    if a < min { return min - a; }
    if a > max { return a - max; }
    0.0
}

fn angulo_limite(caso: &CasoPtc, angulo: f64) -> f64 {
    let a = angulo.abs();
    if caso.ang_min <= 0.011 && caso.ang_max <= 0.011 { return 0.0; }
    let min = if caso.ang_min < -0.5 { 0.0 } else { caso.ang_min };
    if a < min { return min; }
    if a > caso.ang_max { return caso.ang_max; }
    a
}

pub fn chave_estrutura(estrutura: &str) -> String {
    let e = estrutura.trim().to_uppercase();
    match e.as_str() {
        "N1" | "M1" | "N1/M1" | "M1/N1" => "N1/M1".to_string(),
        "N2" | "M2" | "N2/M2" | "M2/N2" => "N2/M2".to_string(),
        "HT" | "HTE" | "HT/HTE" | "HTE/HT" => "HT/HTE".to_string(),
        _ => e,
    }
}

pub fn mesma_estrutura(a: &str, b: &str) -> bool {
    chave_estrutura(a).eq_ignore_ascii_case(&chave_estrutura(b))
}

pub fn estruturas_que_atendem(tabela: &TabelaPtc, angulo: f64, vao: f64, fim: bool) -> Vec<AlternativaPtc083> {
    let mut lista = Vec::new();
    for ordem in ["N1/M1", "N2/M2", "N4", "N3-N3", "N3", "TE", "HT/HTE"] {
        let mut melhor: Option<&CasoPtc> = None;
        let mut limite: Option<&CasoPtc> = None;
        for caso in &tabela.casos {
            if !caso.estrutura.eq_ignore_ascii_case(ordem) { continue; }
            if caso.fim != fim { continue; }
            if !angulo_atende(caso, angulo) { continue; }
            if limite.map(|l| caso.vao_max > l.vao_max).unwrap_or(true) { limite = Some(caso); }
            if caso.vao_max < vao { continue; }
            if melhor.map(|m| caso.vao_max < m.vao_max).unwrap_or(true) { melhor = Some(caso); }
        }
        let usar = melhor.or(limite);
        if let Some(c) = usar {
            lista.push(AlternativaPtc083 {
                estrutura: c.estrutura.clone(),
                angulo_min: c.ang_min, angulo_max: c.ang_max,
                vao_max: c.vao_max, poste: c.poste.clone(),
                estai_lateral: c.estai_lat.clone(), estai_longitudinal: c.estai_long.clone(),
                atende_vao: melhor.is_some(),
                selecionada: false,
                observacao: c.nota.clone(),
            });
        }
    }
    lista
}

pub fn angulo_atende(caso: &CasoPtc, angulo: f64) -> bool {
    let a = angulo.abs();
    const EPS: f64 = 0.011;
    if caso.ang_min < -0.5 {
        return a > EPS && a <= caso.ang_max + EPS;
    }
    if caso.ang_min <= EPS && caso.ang_max <= EPS {
        return a <= EPS;
    }
    if a < caso.ang_min - EPS { return false; }
    a <= caso.ang_max + EPS
}
