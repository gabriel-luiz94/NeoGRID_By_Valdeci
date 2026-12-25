use crate::catalogo::{casos_rural, CasoRural, RuralData};
use crate::model::ResultadoRural;
use crate::util::*;

fn chave_estrutura(estrutura: &str) -> String {
    let e = estrutura.trim().to_uppercase();
    match e.as_str() {
        "N1" | "M1" | "N1/M1" | "M1/N1" => "M1/N1".to_string(),
        _ => e,
    }
}

fn mesma_estrutura(da_tabela: &str, pedida: &str) -> bool {
    let d = chave_estrutura(da_tabela);
    let p = chave_estrutura(pedida);
    if p == "HT/HTE" || p == "HTE/HT" { return d == "HT" || d == "HTE"; }
    d.eq_ignore_ascii_case(&p)
}

fn nome_quadro(cabo: &str) -> &'static str {
    if cabo.eq_ignore_ascii_case("4 CAA Swan") { "Quadro 4" }
    else if cabo.eq_ignore_ascii_case("1/0 CAA Raven") { "Quadro 5" }
    else if cabo.eq_ignore_ascii_case("77,47 MCM CAL Ames") { "Quadro 6" }
    else if cabo.eq_ignore_ascii_case("155,4 MCM CAL Anaheim") { "Quadro 7" }
    else if cabo.eq_ignore_ascii_case("4/0 CAA Penguin") { "Quadro 8" }
    else if cabo.eq_ignore_ascii_case("336,4 MCM CAA Linnet") { "Quadro 9" }
    else { "Anexo VIII" }
}

fn atende_angulo(caso: &CasoRural, angulo: f64) -> bool {
    if caso.fim { return true; }
    let tangente = angulo <= 0.01;
    if tangente {
        return caso.ang_min <= 0.01 && caso.ang_max <= 0.01;
    }
    if caso.ang_min == 0.0 && caso.ang_max > 0.0 {
        return angulo > 0.01 && angulo <= caso.ang_max + 0.01;
    }
    angulo > caso.ang_min + 0.01 && angulo <= caso.ang_max + 0.01
}

fn distancia_angulo(caso: &CasoRural, angulo: f64) -> f64 {
    if caso.fim { return 0.0; }
    let a = angulo.abs();
    if caso.ang_min <= 0.011 && caso.ang_max <= 0.011 { return a; }
    let min = if caso.ang_min <= 0.011 { 0.0 } else { caso.ang_min };
    let max = caso.ang_max;
    if a < min { return min - a; }
    if a > max { return a - max; }
    0.0
}

fn angulo_limite(caso: &CasoRural, angulo: f64) -> f64 {
    if caso.fim { return 0.0; }
    let a = angulo.abs();
    if caso.ang_min <= 0.011 && caso.ang_max <= 0.011 { return 0.0; }
    let min = if caso.ang_min <= 0.011 { 0.0 } else { caso.ang_min };
    if a < min { return min; }
    if a > caso.ang_max { return caso.ang_max; }
    a
}

fn faixa_angulo_texto(caso: &CasoRural) -> String {
    if caso.fim { return " (fim de linha)".to_string(); }
    if caso.ang_min <= 0.011 && caso.ang_max <= 0.011 { return " (0 grau)".to_string(); }
    format!(" ({} a {} graus)", fmt_0_1(caso.ang_min), fmt_0_1(caso.ang_max))
}

pub fn consultar(cabo: &str, estrutura: &str, angulo: f64, vao: f64, fim: bool) -> ResultadoRural {
    let mut r = ResultadoRural::default();
    r.cabo = cabo.to_string(); r.estrutura = estrutura.to_string();
    r.angulo = angulo; r.vao = vao; r.fim = fim;

    let lista = match casos_rural(cabo) {
        Some(l) => l,
        None => {
            r.aviso = Some("Cabo nao cadastrado no catalogo DIS-NOR-018.".to_string());
            return r;
        }
    };
    if estrutura.is_empty() {
        r.aviso = Some("Escolha a estrutura.".to_string());
        return r;
    }
    let tangente = !fim && angulo <= 0.01;
    let mut escolhido: Option<&CasoRural> = None;
    let mut limite: Option<&CasoRural> = None;
    for caso in lista {
        if !caso.estrutura.eq_ignore_ascii_case(estrutura) { continue; }
        if caso.fim != fim { continue; }
        if !fim {
            if tangente {
                if caso.ang_min > 0.01 || caso.ang_max > 0.01 { continue; }
            } else if caso.ang_min == 0.0 && caso.ang_max > 0.0 {
                if angulo <= 0.01 || angulo > caso.ang_max { continue; }
            } else if angulo <= caso.ang_min || angulo > caso.ang_max {
                continue;
            }
        }
        if limite.map(|l| caso.vao_max > l.vao_max).unwrap_or(true) { limite = Some(caso); }
        if caso.vao_max < vao { continue; }
        if escolhido.map(|e| caso.vao_max < e.vao_max).unwrap_or(true) { escolhido = Some(caso); }
    }
    if let Some(c) = escolhido {
        r.ok = true;
        r.poste = c.poste.clone();
        r.estai1 = c.estai1.clone();
        r.estai2 = c.estai2.clone();
        r.vao_max = c.vao_max;
        r.nota = c.nota.clone();
        r.fonte = format!("DIS-NOR-018 Anexo VIII - {}", nome_quadro(cabo));
        return r;
    }
    r.aviso = Some(if let Some(l) = limite {
        format!("Vao de {} m excede o maximo da tabela ({} m) para esta estrutura/angulo.",
            fmt_0_1(vao), fmt_0(l.vao_max))
    } else {
        "Sem caso na tabela para esta estrutura/angulo.".to_string()
    });
    r
}

pub fn consultar_por_estrutura(cabo: &str, estrutura: &str, angulo: f64, vao: f64, fim: bool) -> ResultadoRural {
    let mut r = ResultadoRural::default();
    r.cabo = cabo.to_string(); r.estrutura = estrutura.to_string();
    r.angulo = angulo; r.angulo_consulta = angulo; r.vao = vao; r.fim = fim;

    let lista = match casos_rural(cabo) {
        Some(l) => l,
        None => {
            r.aviso = Some("Cabo nao cadastrado no catalogo DIS-NOR-018.".to_string());
            return r;
        }
    };
    if estrutura.is_empty() {
        r.aviso = Some("Escolha a estrutura.".to_string());
        return r;
    }
    let todos: Vec<&CasoRural> = lista.iter().filter(|c| mesma_estrutura(&c.estrutura, estrutura)).collect();
    if todos.is_empty() {
        r.aviso = Some(format!("Estrutura {} nao cadastrada no catalogo DIS-NOR-018.", estrutura));
        return r;
    }
    let candidatos: Vec<&CasoRural> = {
        let filtrados: Vec<&CasoRural> = todos.iter().cloned().filter(|c| c.fim == fim).collect();
        if filtrados.is_empty() { todos } else { filtrados }
    };
    let mut escolhido: Option<&CasoRural> = None;
    let mut limite: Option<&CasoRural> = None;
    for caso in &candidatos {
        if !atende_angulo(caso, angulo) { continue; }
        if limite.map(|l| caso.vao_max > l.vao_max).unwrap_or(true) { limite = Some(caso); }
        if caso.vao_max < vao { continue; }
        if escolhido.map(|e| caso.vao_max < e.vao_max).unwrap_or(true) { escolhido = Some(caso); }
    }
    if escolhido.is_none() && limite.is_some() {
        let l = limite.unwrap();
        r.aviso = Some(format!("Vao de {} m excede o maximo da tabela ({} m) para esta estrutura/angulo.",
            fmt_0_1(vao), fmt_0(l.vao_max)));
        return r;
    }
    if escolhido.is_none() {
        let mut menor_distancia = f64::MAX;
        let mut faixa: Vec<&CasoRural> = Vec::new();
        for caso in &candidatos {
            let distancia = distancia_angulo(caso, angulo);
            if distancia < menor_distancia - 0.001 {
                menor_distancia = distancia;
                faixa.clear(); faixa.push(caso);
            } else if (distancia - menor_distancia).abs() <= 0.001 {
                faixa.push(caso);
            }
        }
        let mut limite_faixa: Option<&CasoRural> = None;
        for caso in &faixa {
            if limite_faixa.map(|l| caso.vao_max > l.vao_max).unwrap_or(true) { limite_faixa = Some(caso); }
            if caso.vao_max < vao { continue; }
            if escolhido.map(|e| caso.vao_max < e.vao_max).unwrap_or(true) { escolhido = Some(caso); }
        }
        if escolhido.is_none() {
            let max = limite_faixa.map(|l| l.vao_max).unwrap_or(0.0);
            r.aviso = Some(format!("Vao de {} m excede o maximo da tabela ({} m) para esta estrutura na faixa de angulo limite.",
                fmt_0_1(vao), fmt_0(max)));
            return r;
        }
        let esc = escolhido.unwrap();
        r.angulo_fora_faixa = true;
        r.angulo_consulta = angulo_limite(esc, angulo);
        r.aviso = Some(format!("Angulo de {} graus fora da faixa da DIS-NOR-018 para {}; usado o caso limite{}.",
            fmt_0_1(angulo), estrutura, faixa_angulo_texto(esc)));
    }
    let c = escolhido.unwrap();
    r.ok = true;
    r.poste = c.poste.clone();
    r.estai1 = c.estai1.clone();
    r.estai2 = c.estai2.clone();
    r.vao_max = c.vao_max;
    r.nota = c.nota.clone();
    r.fonte = format!("DIS-NOR-018 Anexo VIII - {}", nome_quadro(cabo));
    r
}

pub fn cabos() -> &'static [String] { &crate::catalogo::rural().cabos }
pub fn data() -> &'static RuralData { crate::catalogo::rural() }
