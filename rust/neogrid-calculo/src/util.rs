//! Utilitarios numericos/texto com o mesmo comportamento do CadSuite (.NET/Culture pt-BR).

pub fn normalizar_angulo(angulo: f64) -> f64 {
    let mut v = angulo % 360.0;
    if v < 0.0 { v += 360.0; }
    v
}

pub fn normalizar_eixo(angulo: f64) -> f64 {
    let mut v = angulo % 180.0;
    if v < 0.0 { v += 180.0; }
    v
}

pub fn sem_acento(texto: &str) -> String {
    let mut out = String::with_capacity(texto.len());
    for ch in texto.chars() {
        let rep = match ch {
            'á' | 'à' | 'â' | 'ã' | 'ä' | 'Á' | 'À' | 'Â' | 'Ã' | 'Ä' => 'a',
            'é' | 'è' | 'ê' | 'ë' | 'É' | 'È' | 'Ê' | 'Ë' => 'e',
            'í' | 'ì' | 'î' | 'ï' | 'Í' | 'Ì' | 'Î' | 'Ï' => 'i',
            'ó' | 'ò' | 'ô' | 'õ' | 'ö' | 'Ó' | 'Ò' | 'Ô' | 'Õ' | 'Ö' => 'o',
            'ú' | 'ù' | 'û' | 'ü' | 'Ú' | 'Ù' | 'Û' | 'Ü' => 'u',
            'ç' | 'Ç' => 'c',
            'ñ' | 'Ñ' => 'n',
            _ => ch,
        };
        out.push(rep);
    }
    out
}

/// ToString("0.#", pt-BR): uma casa decimal, separador virgula, sem ",0".
pub fn fmt_0_1(valor: f64) -> String {
    if !valor.is_finite() { return "0".to_string(); }
    let arred = (valor * 10.0).round() / 10.0;
    if (arred - arred.round()).abs() < 1e-9 {
        return format!("{}", arred.round() as i64);
    }
    let s = format!("{:.1}", arred);
    s.replace('.', ",")
}

/// ToString("0", pt-BR): inteiro arredondado (half away from zero).
pub fn fmt_0(valor: f64) -> String {
    if !valor.is_finite() { return "0".to_string(); }
    let v = if valor >= 0.0 { (valor + 0.5).floor() } else { (valor - 0.5).ceil() };
    format!("{}", v as i64)
}

pub fn fmt_0_2(valor: f64) -> String {
    if !valor.is_finite() { return "0".to_string(); }
    let arred = (valor * 100.0).round() / 100.0;
    let s = format!("{:.2}", arred);
    let s = s.trim_end_matches('0').trim_end_matches('.').to_string();
    if s.is_empty() { "0".to_string() } else { s.replace('.', ",") }
}

pub fn eq_ci(a: &str, b: &str) -> bool { a.eq_ignore_ascii_case(b) }

pub fn starts_ci(a: &str, b: &str) -> bool {
    a.len() >= b.len() && a[..b.len()].eq_ignore_ascii_case(b)
}

pub fn ends_ci(a: &str, b: &str) -> bool {
    a.len() >= b.len() && a[a.len() - b.len()..].eq_ignore_ascii_case(b)
}

pub fn contem_ci(a: &str, b: &str) -> bool {
    a.to_lowercase().contains(&b.to_lowercase())
}
