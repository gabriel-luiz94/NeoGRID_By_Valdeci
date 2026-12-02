//! API HTTP local para integracao com o CadSuite (nanoCAD).
//!
//! - Escuta apenas em 127.0.0.1 (mesmo servidor do frontend).
//! - Somente leitura: expoe as consultas de `neogrid-query` em JSON.
//! - O CadSuite descobre a porta pelo arquivo
//!   `%APPDATA%\br.com.neogrid.desktop\api.json`.
//!
//! Rotas:
//!   GET /api/health
//!   GET /api/info
//!   GET /api/layers
//!   GET /api/bounds?type=poste
//!   GET /api/page?type=poste&offset=0&limit=500&search=&sort=&dir=1
//!   GET /api/row?type=poste&id=123
//!   GET /api/links?pole=P123
//!   GET /api/distinct?type=poste&field=REGIONAL&limit=200

use std::collections::HashMap;
use std::sync::{Arc, Mutex};

use neogrid_query::Manager;

type Db = Arc<Mutex<Option<Manager>>>;

pub fn handle(method: &str, url: &str, body: &str, db: &Db) -> (u16, String) {
    let (path, query) = match url.split_once('?') {
        Some((p, q)) => (p, q),
        None => (url, ""),
    };
    let params = parse_query(query);

    if path == "/api/health" {
        let aberto = db.lock().map(|g| g.is_some()).unwrap_or(false);
        return (
            200,
            ok(serde_json::json!({
                "app": "neogrid",
                "version": env!("CARGO_PKG_VERSION"),
                "db": aberto,
            })),
        );
    }

    // Projeto do CadSuite: guardado fora da base oficial e sem exigir banco aberto.
    match (method, path) {
        ("GET", "/api/projeto") => return (200, ok(crate::projeto::carregar())),
        ("POST", "/api/projeto") => {
            let novo = match corpo(body) {
                Ok(v) => v,
                Err(e) => return (200, erro(e)),
            };
            return match crate::projeto::receber(novo) {
                Ok(projeto) => (200, ok(projeto)),
                Err(e) => (200, erro(e)),
            };
        }
        ("POST", "/api/projeto/limpar") => {
            return match crate::projeto::limpar() {
                Ok(projeto) => (200, ok(projeto)),
                Err(e) => (200, erro(e)),
            };
        }
        _ => {}
    }

    let guard = match db.lock() {
        Ok(g) => g,
        Err(_) => return (500, erro("lock do banco")),
    };
    let Some(mgr) = guard.as_ref() else {
        return (200, erro("Nenhum banco aberto no NeoGrid."));
    };

    let tipo = params.get("type").map(String::as_str).unwrap_or("");
    let texto = params.get("search").map(String::as_str).unwrap_or("");

    match (method, path) {
        ("GET", "/api/info") => (200, ok(mgr.info().clone())),
        ("GET", "/api/layers") => (
            200,
            ok(mgr
                .info()
                .get("layers")
                .cloned()
                .unwrap_or(serde_json::json!([]))),
        ),
        ("GET", "/api/bounds") => match mgr.index_bounds(tipo) {
            Ok(v) => (200, ok(v)),
            Err(e) => (200, erro(e)),
        },
        ("GET", "/api/page") => {
            let offset = numero(&params, "offset", 0);
            let limit = numero(&params, "limit", 500);
            let dir = numero(&params, "dir", 1);
            let sort = params.get("sort").map(String::as_str);
            match mgr.page(tipo, offset, limit, texto, sort, dir) {
                Ok(v) => (200, ok(v)),
                Err(e) => (200, erro(e)),
            }
        }
        ("GET", "/api/row") => {
            let id = numero(&params, "id", -1);
            match mgr.row(tipo, id) {
                Ok(Some(v)) => (200, ok(serde_json::to_value(v).unwrap_or(serde_json::Value::Null))),
                Ok(None) => (200, erro("linha nao encontrada")),
                Err(e) => (200, erro(e)),
            }
        }
        ("GET", "/api/links") => {
            let pole = params.get("pole").map(String::as_str).unwrap_or("");
            match mgr.links_for_pole(pole) {
                Ok(v) => (200, ok(v)),
                Err(e) => (200, erro(e)),
            }
        }
        ("GET", "/api/pole") => {
            let barramento = params.get("barramento").map(String::as_str).unwrap_or("");
            let id = params.get("id").map(String::as_str).unwrap_or("");
            match poste_e_vizinhos(mgr, barramento, id) {
                Ok(v) => (200, ok(v)),
                Err(e) => (200, erro(e)),
            }
        }
        ("GET", "/api/search") => {
            let termo = params.get("term").map(String::as_str).unwrap_or("");
            let limit = numero(&params, "limit", 20).clamp(1, 100);
            match mgr.search_fields(termo, limit) {
                Ok(v) => (200, ok(v)),
                Err(e) => (200, erro(e)),
            }
        }
        ("GET", "/api/distinct") => {
            let field = params.get("field").map(String::as_str).unwrap_or("");
            let limit = numero(&params, "limit", 200);
            match mgr.distinct(tipo, field, limit) {
                Ok(v) => (200, ok(serde_json::to_value(v).unwrap_or(serde_json::Value::Null))),
                Err(e) => (200, erro(e)),
            }
        }
        ("POST", "/api/projeto/associar") => {
            let dados = match corpo(body) {
                Ok(v) => v,
                Err(e) => return (200, erro(e)),
            };
            let numero_ponto = dados.get("numero").and_then(|v| v.as_i64()).unwrap_or(-1);
            if numero_ponto < 0 {
                return (200, erro("Ponto invalido."));
            }
            let barramento = dados
                .get("barramento")
                .and_then(|v| v.as_str())
                .unwrap_or("");
            let id = dados.get("id").and_then(|v| v.as_str()).unwrap_or("");
            match poste_e_vizinhos(mgr, barramento, id) {
                Ok(valor) => {
                    let poste = valor
                        .get("poste")
                        .cloned()
                        .unwrap_or(serde_json::Value::Null);
                    match crate::projeto::associar(numero_ponto, &poste) {
                        Ok(projeto) => (200, ok(projeto)),
                        Err(e) => (200, erro(e)),
                    }
                }
                Err(e) => (200, erro(e)),
            }
        }
        ("POST", "/api/projeto/desassociar") => {
            let dados = match corpo(body) {
                Ok(v) => v,
                Err(e) => return (200, erro(e)),
            };
            let numero_ponto = dados.get("numero").and_then(|v| v.as_i64()).unwrap_or(-1);
            match crate::projeto::desassociar(numero_ponto) {
                Ok(projeto) => (200, ok(projeto)),
                Err(e) => (200, erro(e)),
            }
        }
        ("POST", "/api/projeto/ponto") => {
            let dados = match corpo(body) {
                Ok(v) => v,
                Err(e) => return (200, erro(e)),
            };
            let numero_ponto = dados.get("numero").and_then(|v| v.as_i64()).unwrap_or(-1);
            match crate::projeto::editar_ponto(numero_ponto, &dados) {
                Ok(projeto) => (200, ok(projeto)),
                Err(e) => (200, erro(e)),
            }
        }
        _ => (404, erro(format!("Rota desconhecida: {method} {path}"))),
    }
}

fn corpo(body: &str) -> Result<serde_json::Value, String> {
    let texto = body.trim();
    if texto.is_empty() {
        return Err("O corpo da requisicao esta vazio.".to_string());
    }
    serde_json::from_str(texto).map_err(|e| format!("JSON invalido: {e}"))
}

fn camada_headers(mgr: &Manager, tipo: &str) -> Vec<String> {
    mgr.info()
        .get("layers")
        .and_then(|v| v.as_array())
        .and_then(|lista| {
            lista
                .iter()
                .find(|l| l.get("type").and_then(|t| t.as_str()) == Some(tipo))
        })
        .and_then(|l| l.get("headers"))
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|v| v.as_str().map(str::to_string))
                .collect()
        })
        .unwrap_or_default()
}

fn valor(packet: &serde_json::Value, headers: &[String], nome: &str) -> String {
    let Some(indice) = headers.iter().position(|h| h.eq_ignore_ascii_case(nome)) else {
        return String::new();
    };

    valor_indice(packet, indice)
}

fn valor_prefixo(packet: &serde_json::Value, headers: &[String], prefixo: &str) -> String {
    let Some(indice) = headers
        .iter()
        .position(|h| h.to_uppercase().starts_with(&prefixo.to_uppercase()))
    else {
        return String::new();
    };

    valor_indice(packet, indice)
}

fn valor_indice(packet: &serde_json::Value, indice: usize) -> String {
    packet
        .get("row")
        .and_then(|r| r.as_array())
        .and_then(|a| a.get(indice))
        .map(|v| match v {
            serde_json::Value::String(s) => s.clone(),
            serde_json::Value::Number(n) => n.to_string(),
            _ => String::new(),
        })
        .unwrap_or_default()
}

fn poste_e_vizinhos(mgr: &Manager, barramento: &str, id: &str) -> Result<serde_json::Value, String> {
    let headers_poste = camada_headers(mgr, "poste");

    // localiza o poste: por id (rapido) ou pelo barramento (indice de busca)
    let mut rid: Option<i64> = None;
    let mut chave = String::new();

    if !id.trim().is_empty() {
        chave = id.trim().to_string();
        rid = mgr.find_by_id("poste", &chave)?;
    }

    if rid.is_none() && !barramento.trim().is_empty() {
        let achados = mgr.search_fields(barramento.trim(), 30)?;
        let estado = achados
            .get("estado")
            .and_then(|v| v.as_str())
            .unwrap_or("");
        if estado == "preparando" {
            return Err("Indice de busca ainda preparando. Tente novamente em instantes.".to_string());
        }

        let alvo = barramento.trim().to_uppercase();
        let hits = achados
            .get("hits")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default();

        let mut escolhido: Option<serde_json::Value> = None;
        for hit in &hits {
            if hit.get("type").and_then(|v| v.as_str()) != Some("poste") {
                continue;
            }
            let valor_hit = hit.get("valor").and_then(|v| v.as_str()).unwrap_or("");
            if valor_hit.eq_ignore_ascii_case(&alvo) {
                escolhido = Some(hit.clone());
                break;
            }
            if escolhido.is_none() {
                escolhido = Some(hit.clone());
            }
        }

        if let Some(hit) = escolhido {
            rid = hit.get("i").and_then(|v| v.as_i64());
            chave = hit.get("id").and_then(|v| v.as_str()).unwrap_or("").to_string();
        }
    }

    let Some(rid) = rid else {
        return Err("Poste nao encontrado para esse barramento/id.".to_string());
    };

    let Some(pacote) = mgr.row("poste", rid)? else {
        return Err("Linha do poste nao encontrada.".to_string());
    };
    let pacote = serde_json::to_value(pacote).map_err(|e| e.to_string())?;

    if chave.is_empty() {
        chave = valor(&pacote, &headers_poste, "NU_PG_ID");
    }

    let poste = serde_json::json!({
        "id": chave,
        "barramento": valor(&pacote, &headers_poste, "DE_BARRAMENTO"),
        "utmx": valor(&pacote, &headers_poste, "NU_UTMX"),
        "utmy": valor(&pacote, &headers_poste, "NU_UTMY"),
        "lon": valor(&pacote, &headers_poste, "NU_LONGITUDE"),
        "lat": valor(&pacote, &headers_poste, "NU_LATITUDE"),
        "regional": valor(&pacote, &headers_poste, "REGIONAL"),
        "tipo_pg": valor(&pacote, &headers_poste, "TIPO_PG"),
        "altura": valor(&pacote, &headers_poste, "NU_ALTURA"),
        "esforco": valor(&pacote, &headers_poste, "NU_ESFORCO"),
    });

    // vizinhos: cada trecho ligado ao poste leva ao poste da outra ponta
    let links = mgr.links_for_pole(&chave)?;
    let vazio: Vec<serde_json::Value> = Vec::new();
    let nets = links
        .get("nets")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or(vazio);

    let mut vistos: Vec<String> = Vec::new();
    let mut vizinhos: Vec<serde_json::Value> = Vec::new();

    for net in nets {
        let layer = net.get("layer").and_then(|v| v.as_str()).unwrap_or("");
        let net_rid = net.get("rid").and_then(|v| v.as_i64()).unwrap_or(-1);
        if layer.is_empty() || net_rid < 0 {
            continue;
        }

        let headers_trecho = camada_headers(mgr, layer);
        let Some(trecho) = mgr.row(layer, net_rid)? else {
            continue;
        };
        let trecho = serde_json::to_value(trecho).map_err(|e| e.to_string())?;

        let ini = valor_prefixo(&trecho, &headers_trecho, "NU_PG_INI");
        let fim = valor_prefixo(&trecho, &headers_trecho, "NU_PG_FIN");

        let (outro, sentido) = if ini == chave {
            (fim, "saida")
        } else if fim == chave {
            (ini, "entrada")
        } else {
            (String::new(), "")
        };

        if outro.is_empty() || vistos.iter().any(|v| v == &outro) {
            continue;
        }
        vistos.push(outro.clone());

        let Some(outro_rid) = mgr.find_by_id("poste", &outro)? else {
            continue;
        };
        let Some(outro_pacote) = mgr.row("poste", outro_rid)? else {
            continue;
        };
        let outro_pacote = serde_json::to_value(outro_pacote).map_err(|e| e.to_string())?;

        vizinhos.push(serde_json::json!({
            "id": outro,
            "barramento": valor(&outro_pacote, &headers_poste, "DE_BARRAMENTO"),
            "utmx": valor(&outro_pacote, &headers_poste, "NU_UTMX"),
            "utmy": valor(&outro_pacote, &headers_poste, "NU_UTMY"),
            "rede": layer,
            "trecho": net_rid,
            "sentido": sentido,
            "condutor": valor(&trecho, &headers_trecho, "CONDUTOR_A"),
            "comprimento": valor(&trecho, &headers_trecho, "NU_COMPRIMENTO_REAL"),
        }));
    }

    Ok(serde_json::json!({ "poste": poste, "vizinhos": vizinhos }))
}

fn ok(valor: serde_json::Value) -> String {
    serde_json::json!({ "ok": true, "result": valor }).to_string()
}

fn erro(mensagem: impl Into<String>) -> String {
    serde_json::json!({ "ok": false, "error": mensagem.into() }).to_string()
}

fn numero(params: &HashMap<String, String>, chave: &str, padrao: i64) -> i64 {
    params
        .get(chave)
        .and_then(|v| v.parse::<i64>().ok())
        .unwrap_or(padrao)
}

fn parse_query(query: &str) -> HashMap<String, String> {
    let mut mapa = HashMap::new();
    for par in query.split('&') {
        if par.is_empty() {
            continue;
        }
        let (chave, valor) = par.split_once('=').unwrap_or((par, ""));
        mapa.insert(decode(chave).to_lowercase(), decode(valor));
    }
    mapa
}

fn decode(texto: &str) -> String {
    let bytes = texto.as_bytes();
    let mut saida = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        match bytes[i] {
            b'+' => {
                saida.push(b' ');
                i += 1;
            }
            b'%' if i + 2 < bytes.len() => {
                match (hex(bytes[i + 1]), hex(bytes[i + 2])) {
                    (Some(h), Some(l)) => {
                        saida.push(h * 16 + l);
                        i += 3;
                    }
                    _ => {
                        saida.push(b'%');
                        i += 1;
                    }
                }
            }
            b => {
                saida.push(b);
                i += 1;
            }
        }
    }
    String::from_utf8_lossy(&saida).to_string()
}

fn hex(b: u8) -> Option<u8> {
    match b {
        b'0'..=b'9' => Some(b - b'0'),
        b'a'..=b'f' => Some(b - b'a' + 10),
        b'A'..=b'F' => Some(b - b'A' + 10),
        _ => None,
    }
}
