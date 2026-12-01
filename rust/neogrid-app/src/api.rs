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

pub fn handle(url: &str, db: &Db) -> (u16, String) {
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

    let guard = match db.lock() {
        Ok(g) => g,
        Err(_) => return (500, erro("lock do banco")),
    };
    let Some(mgr) = guard.as_ref() else {
        return (200, erro("Nenhum banco aberto no NeoGrid."));
    };

    let tipo = params.get("type").map(String::as_str).unwrap_or("");
    let texto = params.get("search").map(String::as_str).unwrap_or("");

    match path {
        "/api/info" => (200, ok(mgr.info().clone())),
        "/api/layers" => (
            200,
            ok(mgr
                .info()
                .get("layers")
                .cloned()
                .unwrap_or(serde_json::json!([]))),
        ),
        "/api/bounds" => match mgr.index_bounds(tipo) {
            Ok(v) => (200, ok(v)),
            Err(e) => (200, erro(e)),
        },
        "/api/page" => {
            let offset = numero(&params, "offset", 0);
            let limit = numero(&params, "limit", 500);
            let dir = numero(&params, "dir", 1);
            let sort = params.get("sort").map(String::as_str);
            match mgr.page(tipo, offset, limit, texto, sort, dir) {
                Ok(v) => (200, ok(v)),
                Err(e) => (200, erro(e)),
            }
        }
        "/api/row" => {
            let id = numero(&params, "id", -1);
            match mgr.row(tipo, id) {
                Ok(Some(v)) => (200, ok(serde_json::to_value(v).unwrap_or(serde_json::Value::Null))),
                Ok(None) => (200, erro("linha nao encontrada")),
                Err(e) => (200, erro(e)),
            }
        }
        "/api/links" => {
            let pole = params.get("pole").map(String::as_str).unwrap_or("");
            match mgr.links_for_pole(pole) {
                Ok(v) => (200, ok(v)),
                Err(e) => (200, erro(e)),
            }
        }
        "/api/distinct" => {
            let field = params.get("field").map(String::as_str).unwrap_or("");
            let limit = numero(&params, "limit", 200);
            match mgr.distinct(tipo, field, limit) {
                Ok(v) => (200, ok(serde_json::to_value(v).unwrap_or(serde_json::Value::Null))),
                Err(e) => (200, erro(e)),
            }
        }
        _ => (404, erro(format!("Rota desconhecida: {path}"))),
    }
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
