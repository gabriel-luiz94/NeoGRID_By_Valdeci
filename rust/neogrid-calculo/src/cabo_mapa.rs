use crate::catalogo;
use serde::Deserialize;
use std::sync::OnceLock;

#[derive(Deserialize)]
struct MapaData {
    por_label: Vec<(String, String)>,
    avisos_aproximados: Vec<(String, String)>,
}
static MAPA: OnceLock<MapaData> = OnceLock::new();
fn mapa() -> &'static MapaData {
    MAPA.get_or_init(|| serde_json::from_str(include_str!("../data/cabo_mapa.json")).expect("cabo_mapa.json"))
}

fn remover_metragem(texto: &str) -> String {
    let t = texto.trim();
    let chars: Vec<char> = t.chars().collect();
    if chars.len() < 3 { return t.to_string(); }
    if chars[chars.len() - 1].to_ascii_uppercase() != 'M' { return t.to_string(); }
    let mut fim_numero = chars.len() as i32 - 2;
    while fim_numero >= 0 && chars[fim_numero as usize] == ' ' { fim_numero -= 1; }
    let fim_numero_usize = if fim_numero < 0 { return t.to_string(); } else { fim_numero as usize };
    let mut inicio_numero = fim_numero;
    while inicio_numero >= 0 && chars[inicio_numero as usize].is_ascii_digit() { inicio_numero -= 1; }
    if inicio_numero == fim_numero { return t.to_string(); }
    if inicio_numero >= 0 {
        let ch = chars[inicio_numero as usize];
        if ch != ' ' && ch != ',' { return t.to_string(); }
    }
    let end = (inicio_numero + 1) as usize;
    chars[..end].iter().collect::<String>().trim().to_string()
}

fn limpar(texto: &str) -> String {
    let mut s = texto.replace("\\P", " ").replace("\\p", " ");
    s = s.replace('²', "2").replace('\u{FFFD}', "2").replace('º', "2");
    let s = remover_metragem(&s);
    s.to_uppercase().replace(' ', "").replace('_', "")
}

pub fn descricao_do_texto(texto: &str) -> String {
    let s = texto.replace("\\P", " ").replace("\\p", " ");
    remover_metragem(&s).trim().to_string()
}

fn por_id(id: &str) -> Option<usize> { catalogo::cabo_por_id(id) }

fn resultado(idx: usize, texto: &str) -> (Option<usize>, Option<String>) {
    let aviso = mapa().avisos_aproximados.iter()
        .find(|(k, _)| k.eq_ignore_ascii_case(texto))
        .map(|(_, v)| v.clone());
    (Some(idx), aviso)
}

fn heuristica(texto: &str) -> Option<usize> {
    let t = texto.to_uppercase();
    if t.starts_with("RAMA") { return por_id("bt:PB25"); }
    if t.starts_with("PB35") { return por_id("bt:3x35+1x35"); }
    if t.starts_with("PB70") { return por_id("bt:3x70+1x50"); }
    if t.starts_with("PB120") { return por_id("bt:3x120+1x70"); }
    if t.starts_with("1XS25P(") { return por_id("bt:1x25+1x25 ARMADO"); }
    if t.starts_with("3XS50P(") { return por_id("bt:3x50+1x35 ARMADO"); }
    if t.starts_with("3XS95P(") { return por_id("bt:3x95+1x50 ARMADO"); }
    if t.contains("XC") && t.contains('(') && !t.starts_with("3XA") && !t.starts_with("3XS") {
        for (pref, id) in [
            ("1XC16(", "bt:1#16(16)CU"), ("1XC25(", "bt:1#25(25)CU"), ("1XC35(", "bt:1#35(35)CU"),
            ("2XC16(", "bt:2#16(16)CU"), ("2XC25(", "bt:2#25(25)CU"), ("2XC35(", "bt:2#35(35)CU"),
            ("3XC16(", "bt:3#16(16)CU"), ("3XC25(", "bt:3#25(25)CU"), ("3XC35(", "bt:3#35(35)CU"),
            ("3XC70(", "bt:3#70(35)CU"), ("3XC120(", "bt:3#120(70)CU"),
        ] {
            if t.starts_with(pref) { return por_id(id); }
        }
    }
    if t.starts_with("3XS") {
        if t.contains("336,4") { return por_id("mt:3#336,4 CAA (LINNET)"); }
        if t.contains("1/0") { return por_id("mt:3#1/0 CAA (RAVEN)"); }
        if t.contains("2/0") { return por_id("mt:3#2/0 CAA"); }
        if t.contains("4/0") { return por_id("mt:3#4/0 CAA (PENGUIN)"); }
        if t.contains("S04") { return por_id("mt:3#4CAA (SWAN)"); }
        if t.contains("S2-") { return por_id("mt:3#2CA"); }
    }
    if t.starts_with("3XA4/0") { return por_id("mt:3#4/0 CAA (PENGUIN)"); }
    if t.starts_with("3XC") {
        if t.contains("16") { return por_id("mt:3#16 mm² CU"); }
        if t.contains("25") { return por_id("mt:3#25 mm² CU"); }
        if t.contains("35") { return por_id("mt:3#35 mm² CU"); }
        if t.contains("70") { return por_id("mt:3#70 mm² CU"); }
        if t.contains("120") { return por_id("mt:3#120 mm² CU"); }
    }
    if t.starts_with("3XA") && t.contains('P') {
        if t.contains("185") { return por_id("mt:3#185 XLPE - 15kV"); }
        if t.contains("70") { return por_id("mt:3#70 XLPE - 15kV"); }
        if t.contains("35") { return por_id("mt:3#35 XLPE - 15kV"); }
    }
    None
}

fn resolver_texto(texto: &str, descricao: &str) -> (Option<usize>, Option<String>) {
    // dicionario de labels (compara tambem sem espacos/underscores)
    for (k, v) in &mapa().por_label {
        if limpar(k) == texto {
            if let Some(idx) = por_id(v) { return resultado(idx, texto); }
        }
    }
    for (i, c) in catalogo::catalogo().cabos.iter().enumerate() {
        if limpar(&c.nome) == texto { return resultado(i, texto); }
    }
    for (k, v) in &mapa().por_label {
        if texto.contains(&limpar(k)) {
            if let Some(idx) = por_id(v) { return resultado(idx, texto); }
        }
    }
    if let Some(idx) = heuristica(texto) { return resultado(idx, texto); }
    (None, Some(format!("Cabo \"{}\" sem equivalente no catalogo de calculo.", descricao.trim())))
}

pub fn resolver(descricao: &str) -> (Option<usize>, Option<String>) {
    let mut texto = limpar(descricao);
    if texto.is_empty() {
        return (None, Some("Cabo sem descricao no XDATA.".to_string()));
    }
    let mut extra: Option<String> = None;
    if let Some(pos) = texto.find('+') {
        let e = texto[pos + 1..].trim().to_string();
        texto = texto[..pos].trim().to_string();
        if texto.is_empty() {
            return (None, Some("Cabo sem descricao antes do condutor extra.".to_string()));
        }
        if !e.is_empty() { extra = Some(e); }
    }
    let (idx, mut aviso) = resolver_texto(&texto, descricao);
    if let Some(ex) = extra {
        let nota = format!("Condutor extra +{} nao entra no calculo de esforco.", ex);
        aviso = Some(match aviso { Some(a) => format!("{} {}", a, nota), None => nota });
    }
    (idx, aviso)
}
