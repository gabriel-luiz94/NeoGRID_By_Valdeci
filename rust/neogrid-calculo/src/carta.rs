use crate::model::ResultadoCartaAntiga;
use crate::util::*;
use serde::Deserialize;
use std::sync::OnceLock;

#[derive(Clone, Debug, Deserialize)]
pub struct PontoCarta {
    #[serde(default)]
    pub decl: f64,
    #[serde(default)]
    pub vao: f64,
}

#[derive(Clone, Debug, Deserialize)]
pub struct CurvaCartaCru {
    #[serde(default)]
    pub estrutura: Option<String>,
    #[serde(default)]
    pub pontos: Vec<PontoCarta>,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CartaCru {
    #[serde(default)]
    titulo: String,
    #[serde(default)]
    carta: String,
    #[serde(default)]
    classe_kv: String,
    #[serde(default)]
    cabo: String,
    #[serde(default)]
    estruturas: String,
    #[serde(default)]
    cruzeta: String,
    #[serde(default)]
    curvas: Vec<CurvaCartaCru>,
}

#[derive(Clone, Debug)]
pub struct CurvaCarta {
    pub estrutura: String,
    pub pontos: Vec<PontoCarta>,
}

impl CurvaCarta {
    pub fn decl_min(&self) -> f64 { self.pontos.first().map(|p| p.decl).unwrap_or(0.0) }
    pub fn decl_max(&self) -> f64 { self.pontos.last().map(|p| p.decl).unwrap_or(0.0) }
    pub fn vao_em(&self, angulo: f64) -> f64 {
        if self.pontos.is_empty() { return 0.0; }
        if angulo <= self.pontos[0].decl { return self.pontos[0].vao; }
        let ultimo = self.pontos.last().unwrap();
        if angulo >= ultimo.decl { return ultimo.vao; }
        for i in 1..self.pontos.len() {
            if angulo > self.pontos[i].decl { continue; }
            let a = &self.pontos[i - 1];
            let b = &self.pontos[i];
            let faixa = b.decl - a.decl;
            if faixa < 1e-9 { return b.vao; }
            return a.vao + (b.vao - a.vao) * (angulo - a.decl) / faixa;
        }
        ultimo.vao
    }
}

#[derive(Clone, Debug)]
pub struct CartaAntiga {
    pub titulo: String,
    pub carta: String,
    pub cabo: String,
    pub estruturas: String,
    pub cruzeta: String,
    pub classe_kv: String,
    pub curvas: Vec<CurvaCarta>,
}

static CARTAS: OnceLock<Vec<CartaAntiga>> = OnceLock::new();

fn carregar() -> Vec<CartaAntiga> {
    let cru: Vec<CartaCru> = serde_json::from_str(include_str!("../data/enge0110-cartas.json"))
        .unwrap_or_default();
    let mut cartas = Vec::with_capacity(cru.len());
    for item in cru {
        let mut cartas_curvas = Vec::new();
        for mut curva in item.curvas {
            let mut pontos: Vec<PontoCarta> = curva.pontos.into_iter().filter(|p| p.vao > 0.0).collect();
            pontos.sort_by(|a, b| {
                a.vao.partial_cmp(&b.vao).unwrap_or(std::cmp::Ordering::Equal)
                    .then(a.decl.partial_cmp(&b.decl).unwrap_or(std::cmp::Ordering::Equal))
            });
            if pontos.len() > 1 {
                let mut ultima = pontos[0].decl;
                for p in pontos.iter_mut().skip(1) {
                    if p.decl > ultima + 0.01 { p.decl = ultima; } else { ultima = p.decl; }
                }
            }
            pontos.sort_by(|a, b| {
                a.decl.partial_cmp(&b.decl).unwrap_or(std::cmp::Ordering::Equal)
                    .then(a.vao.partial_cmp(&b.vao).unwrap_or(std::cmp::Ordering::Equal))
            });
            if !pontos.is_empty() {
                let mut consolidados: Vec<PontoCarta> = Vec::new();
                for p in pontos {
                    if let Some(last) = consolidados.last_mut() {
                        if (last.decl - p.decl).abs() <= 0.01 {
                            if p.vao > last.vao { *last = p; }
                            continue;
                        }
                    }
                    consolidados.push(p);
                }
                cartas_curvas.push(CurvaCarta { estrutura: curva.estrutura.unwrap_or_default(), pontos: consolidados });
            }
        }
        cartas.push(CartaAntiga {
            titulo: item.titulo, carta: item.carta, cabo: item.cabo, estruturas: item.estruturas,
            cruzeta: item.cruzeta, classe_kv: item.classe_kv, curvas: cartas_curvas,
        });
    }
    cartas
}

pub fn cartas() -> &'static Vec<CartaAntiga> {
    CARTAS.get_or_init(carregar)
}

pub fn estruturas(cabo: &str) -> Vec<String> {
    let mut saida = Vec::new();
    let alvo = normalizar_cabo(cabo);
    for c in cartas() {
        if normalizar_cabo(&c.cabo) != alvo { continue; }
        let e = c.estruturas.trim();
        if e.is_empty() { continue; }
        if !e.chars().any(|ch| ch.is_ascii_alphabetic()) { continue; }
        if e.chars().next().map(|ch| ch.is_ascii_digit()).unwrap_or(false) { continue; }
        if !saida.iter().any(|s: &String| s.eq_ignore_ascii_case(e)) { saida.push(e.to_string()); }
    }
    saida.sort_by(|a, b| a.to_lowercase().cmp(&b.to_lowercase()));
    saida
}

pub fn consultar(cabo: &str, estrutura: Option<&str>, cruzeta: &str, angulo: f64, vao: f64,
                 classe_kv: Option<&str>) -> ResultadoCartaAntiga {
    consultar_interno(cabo, estrutura.unwrap_or(""), cruzeta, angulo, vao, classe_kv, false, false)
}

pub fn consultar_por_estrutura(cabo: &str, estrutura: &str, cruzeta: &str, angulo: f64, vao: f64,
                                classe_kv: Option<&str>) -> ResultadoCartaAntiga {
    consultar_interno(cabo, estrutura, cruzeta, angulo, vao, classe_kv, false, true)
}

fn consultar_interno(cabo: &str, estrutura: &str, cruzeta: &str, angulo: f64, vao: f64,
                     classe_kv: Option<&str>, _sugerir: bool, permitir_angulo_fora: bool) -> ResultadoCartaAntiga {
    let mut resultado = ResultadoCartaAntiga::default();
    resultado.cabo = cabo.to_string();
    resultado.estruturas = estrutura.to_string();
    resultado.cruzeta = cruzeta.to_string();

    if cartas().is_empty() {
        resultado.aviso = Some("Catalogo da carta antiga nao encontrado.".to_string());
        return resultado;
    }

    let cabo_n = normalizar_cabo(cabo);
    let cruz_n = normalizar_cruzeta(cruzeta);

    let mut candidatas = filtrar(&cabo_n, estrutura, &cruz_n, true);
    if candidatas.is_empty() && !cruz_n.is_empty() {
        candidatas = filtrar(&cabo_n, estrutura, "", false);
    }
    let classe = normalizar_classe_kv(classe_kv.unwrap_or(""));
    if !classe.is_empty() {
        candidatas = filtrar_classe(candidatas, &classe);
        if candidatas.is_empty() && !cruz_n.is_empty() {
            candidatas = filtrar_classe(filtrar(&cabo_n, estrutura, "", false), &classe);
        }
    }
    if candidatas.is_empty() {
        resultado.aviso = Some(if !classe.is_empty() {
            format!("Nenhuma carta encontrada para a classe {} kV.", classe_kv.unwrap_or(""))
        } else {
            format!("Nenhuma carta encontrada para {} / {} / {}.",
                    if cabo.is_empty() { "?" } else { cabo },
                    if estrutura.is_empty() { "?" } else { estrutura },
                    if cruzeta.is_empty() { "?" } else { cruzeta })
        });
        return resultado;
    }

    if classe.is_empty() {
        let mut classes: Vec<String> = Vec::new();
        let candidatas_classe = if !cruz_n.is_empty() {
            filtrar(&cabo_n, estrutura, "", false)
        } else { candidatas.clone() };
        for c in &candidatas_classe {
            let cc = normalizar_classe_kv(&c.classe_kv);
            if !cc.is_empty() && !classes.iter().any(|x| x.eq_ignore_ascii_case(&cc)) { classes.push(cc); }
        }
        if classes.len() > 1 {
            resultado.aviso = Some("A classe de tensao da rede nao foi informada. Selecione 15 kV ou 36,2 kV antes de usar a carta ENGE-0110.".to_string());
            return resultado;
        }
    }

    let mut carta = candidatas[0].clone();
    if cruz_n.is_empty() {
        for c in &candidatas {
            if normalizar_cruzeta(&c.cruzeta) == "240" { carta = c.clone(); break; }
        }
    }
    resultado.carta = carta.carta.clone();
    resultado.classe_kv = carta.classe_kv.clone();

    if carta.curvas.is_empty() {
        resultado.aviso = Some("Carta sem curvas.".to_string());
        return resultado;
    }

    let mut curvas: Vec<&CurvaCarta> = carta.curvas.iter()
        .filter(|c| !c.estrutura.is_empty() && !c.pontos.is_empty()).collect();
    curvas.sort_by(|a, b| a.decl_max().partial_cmp(&b.decl_max()).unwrap_or(std::cmp::Ordering::Equal));
    if curvas.is_empty() {
        resultado.aviso = Some("Carta sem curvas de estrutura.".to_string());
        return resultado;
    }
    let maior_decl = curvas.iter().map(|c| c.decl_max()).fold(0.0_f64, f64::max);

    if angulo > maior_decl + 0.01 {
        if !permitir_angulo_fora {
            resultado.aviso = Some(format!(
                "Angulo de {} graus fora da faixa da carta {} (maximo {} graus).",
                fmt_0_1(angulo), carta.carta, fmt_0_1(maior_decl)));
            return resultado;
        }
        resultado.angulo_fora_faixa = true;
        resultado.angulo_consulta = maior_decl;
        resultado.aviso = Some(format!(
            "Angulo de {} graus fora da faixa da carta {}; usado o limite da carta ({} graus).",
            fmt_0_1(angulo), carta.carta, fmt_0_1(maior_decl)));
    } else {
        resultado.angulo_consulta = angulo;
    }

    let mut escolhida: Option<&CurvaCarta> = None;
    let mut menor_forca = f64::MAX;
    let mut menor_decl = f64::MAX;
    for curva in &curvas {
        let vao_max = curva.vao_em(angulo);
        if vao > vao_max + 0.01 { continue; }
        let mut forca = forca_estrutura(&curva.estrutura);
        if forca <= 0.0 { forca = f64::MAX; }
        let melhor = forca < menor_forca - 0.01 ||
            ((forca - menor_forca).abs() <= 0.01 && curva.decl_max() < menor_decl);
        if !melhor { continue; }
        escolhida = Some(curva);
        menor_forca = forca;
        menor_decl = curva.decl_max();
        resultado.vao_max = vao_max;
    }

    if let Some(c) = escolhida {
        resultado.ok = true;
        resultado.estrutura = c.estrutura.clone();
        resultado.cabo = carta.cabo.clone();
        resultado.estruturas = carta.estruturas.clone();
        resultado.cruzeta = carta.cruzeta.clone();
        return resultado;
    }

    let ultima = curvas[curvas.len() - 1];
    resultado.aviso = Some(format!(
        "Vao de {} m excede a carta {} (maximo {} m).",
        fmt_0_1(vao), carta.carta, fmt_0(ultima.vao_em(angulo))));
    resultado
}

fn prioridade_estrutura(estruturas: &str) -> i32 {
    let e = estruturas.to_uppercase();
    if e.contains("N1") { return 1; }
    if e.contains("N4") { return 2; }
    let compacto = e.replace('-', "").replace(' ', "");
    if compacto.contains("N33") { return 3; }
    if e.contains("N3") { return 4; }
    if e.contains("TE") { return 5; }
    if e.contains("3XU33") { return 7; }
    if e.contains("3XU3") || e.contains("3XU4") { return 6; }
    10
}

#[allow(dead_code)]
fn com_sugestao(mut resultado: ResultadoCartaAntiga, cabo_n: &str, estrutura: &str, cruz_n: &str,
                classe: &str, angulo: f64, vao: f64, sugerir: bool) -> ResultadoCartaAntiga {
    if !sugerir || classe.is_empty() { return resultado; }
    let mut melhor: Option<ResultadoCartaAntiga> = None;
    let mut melhor_prioridade = i32::MAX;
    for carta in cartas() {
        if normalizar_cabo(&carta.cabo) != cabo_n { continue; }
        if !normalizar_classe_kv(&carta.classe_kv).eq_ignore_ascii_case(classe) { continue; }
        if !cruz_n.is_empty() && !carta.cruzeta.is_empty() &&
            normalizar_cruzeta(&carta.cruzeta) != cruz_n { continue; }
        if combina_estrutura(&carta.estruturas, &normalizar_estrutura(estrutura)) { continue; }
        let prioridade = prioridade_estrutura(&carta.estruturas);
        if prioridade >= melhor_prioridade { continue; }
        let tentativa = consultar_interno(cabo_n, &carta.estruturas, cruz_n, angulo, vao, Some(classe), false, false);
        if !tentativa.ok { continue; }
        melhor = Some(tentativa);
        melhor_prioridade = prioridade;
    }
    if let Some(m) = melhor {
        let rotulo = if m.estruturas.is_empty() { "estrutura" } else { m.estruturas.as_str() };
        let base = resultado.aviso.clone().unwrap_or_else(|| "Sem caso.".to_string());
        resultado.aviso = Some(format!("{}\r\nSugestao: {} - carta {} - {} - vao max. {} m.",
            base, rotulo, m.carta, m.estrutura, fmt_0(m.vao_max)));
    }
    resultado
}

fn forca_estrutura(nome: &str) -> f64 {
    if nome.is_empty() { return 0.0; }
    let s = nome.to_uppercase();
    let bytes = s.as_bytes();
    for i in 0..bytes.len() {
        if i > 0 && !(bytes[i-1] == b'-' || bytes[i-1] == b' ' || bytes[i-1] == b'=') { continue; }
        let rest = &s[i..];
        let after = if rest.starts_with("DT-") { &rest[3..] }
                    else if rest.starts_with("R-") { &rest[2..] }
                    else { continue; };
        let digits: String = after.chars().take_while(|c| c.is_ascii_digit()).collect();
        if !digits.is_empty() { return digits.parse::<f64>().unwrap_or(0.0); }
    }
    0.0
}

fn filtrar(cabo: &str, estrutura: &str, cruzeta: &str, usar_cruz: bool) -> Vec<CartaAntiga> {
    let est_n = normalizar_estrutura(estrutura);
    cartas().iter().filter(|c| {
        if normalizar_cabo(&c.cabo).to_lowercase() != cabo.to_lowercase() { return false; }
        if !est_n.is_empty() && !combina_estrutura(&c.estruturas, &est_n) { return false; }
        if usar_cruz && !cruzeta.is_empty() && normalizar_cruzeta(&c.cruzeta) != cruzeta { return false; }
        true
    }).cloned().collect()
}

fn filtrar_classe(cartas_in: Vec<CartaAntiga>, classe: &str) -> Vec<CartaAntiga> {
    cartas_in.into_iter().filter(|c| normalizar_classe_kv(&c.classe_kv).eq_ignore_ascii_case(classe)).collect()
}

fn combina_estrutura(da_carta: &str, pedida: &str) -> bool {
    if pedida.is_empty() { return true; }
    let c = da_carta.to_uppercase();
    let p = pedida.to_uppercase();
    if p.contains("3XU33") { return c.contains("3XU33"); }
    if p.contains("3XU3") || p.contains("3XU4") { return c.contains("3XU3") || c.contains("3XU4"); }
    let compacto = p.replace('-', "").replace(' ', "");
    if compacto.contains("N33") { return c.contains("N3"); }
    if p.contains("N4") { return c.contains("N4"); }
    if p.contains("N1") { return c.contains("N1"); }
    if p.contains("N3") { return c.contains("N3"); }
    if p.contains("TE") { return c.contains("TE"); }
    c.contains(&p)
}

pub fn normalizar_cabo(cabo: &str) -> String {
    let s = sem_acento(cabo).to_uppercase();
    let s = s.trim();
    if s.is_empty() { return String::new(); }
    let tem_cu = s.split(|ch: char| !ch.is_ascii_alphanumeric()).any(|w| w == "CU");
    if s.contains("COBRE") || tem_cu {
        let bytes = s.as_bytes();
        let mut i = 0;
        while i < bytes.len() {
            if bytes[i].is_ascii_digit() {
                let start = i;
                while i < bytes.len() && bytes[i].is_ascii_digit() { i += 1; }
                let len = i - start;
                if len >= 2 {
                    let end = start + std::cmp::min(3, len);
                    return format!("COBRE {}", &s[start..end]);
                }
            } else { i += 1; }
        }
        return "COBRE".to_string();
    }
    let t: String = s.chars().filter(|ch| *ch != ' ' && *ch != '-').collect();
    if t.contains("4/0") { return "4/0 CAA".to_string(); }
    if t.contains("1/0") { return "1/0 CAA".to_string(); }
    if t.contains("336") { return "336,4 CAA".to_string(); }
    if t.contains("4CAA") { return "4 CAA".to_string(); }
    t
}

pub fn normalizar_estrutura(estrutura: &str) -> String {
    sem_acento(estrutura).to_uppercase().trim().to_string()
}

pub fn normalizar_cruzeta(cruzeta: &str) -> String {
    let s = sem_acento(cruzeta).to_uppercase();
    let chars: Vec<char> = s.chars().collect();
    for i in 0..chars.len() {
        if !chars[i].is_ascii_digit() { continue; }
        let mut j = i + 1;
        while j < chars.len() && chars[j] == ' ' { j += 1; }
        if j < chars.len() && (chars[j] == ',' || chars[j] == '.') {
            let mut k = j + 1;
            while k < chars.len() && chars[k] == ' ' { k += 1; }
            if k + 1 < chars.len() && chars[k].is_ascii_digit() && chars[k+1].is_ascii_digit() {
                return format!("{}{}{}", chars[i], chars[k], chars[k+1]);
            }
        }
    }
    s.chars().filter(|c| *c != ' ').collect()
}

fn normalizar_classe_kv(classe: &str) -> String {
    let s = classe.trim().to_uppercase().replace("KV", "").replace(' ', "").replace(',', ".");
    if s == "15" || s == "15.0" { "15".to_string() }
    else if s == "36.2" || s == "36.20" { "36.2".to_string() }
    else { s }
}

