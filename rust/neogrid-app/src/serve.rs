//! Servidor estático do frontend em `http://localhost:1420` — a mesma origem
//! usada em dev e produção.
//!
//! - **Produção**: serve a cópia embutida no binário (`include_dir!`).
//! - **Dev**: com `NEOGRID_SRC_DIR` apontando para `src/`, serve do disco, então
//!   editar o frontend e recarregar (Ctrl+R) basta — sem rebuild.
//! - Se a porta já estiver ocupada por outro servidor, cede a vez.

use include_dir::{include_dir, Dir};
use std::sync::{Arc, Mutex};

use neogrid_query::Manager;

static DIST: Dir<'_> = include_dir!("$CARGO_MANIFEST_DIR/../../src");

/// Diretório de dev (quando `NEOGRID_SRC_DIR` está setado e existe).
fn dev_dir() -> Option<std::path::PathBuf> {
    let dir = std::env::var_os("NEOGRID_SRC_DIR")?;
    let path = std::path::PathBuf::from(dir);
    if path.is_dir() {
        Some(path)
    } else {
        None
    }
}

fn mime(path: &str) -> &'static str {
    if path.ends_with(".html") {
        "text/html; charset=utf-8"
    } else if path.ends_with(".css") {
        "text/css; charset=utf-8"
    } else if path.ends_with(".js") || path.ends_with(".mjs") {
        "text/javascript; charset=utf-8"
    } else if path.ends_with(".json") || path.ends_with(".map") {
        "application/json; charset=utf-8"
    } else if path.ends_with(".svg") {
        "image/svg+xml"
    } else if path.ends_with(".png") {
        "image/png"
    } else if path.ends_with(".jpg") || path.ends_with(".jpeg") {
        "image/jpeg"
    } else if path.ends_with(".webp") {
        "image/webp"
    } else if path.ends_with(".ico") {
        "image/x-icon"
    } else if path.ends_with(".woff2") {
        "font/woff2"
    } else if path.ends_with(".woff") {
        "font/woff"
    } else if path.ends_with(".csv") {
        "text/csv; charset=utf-8"
    } else {
        "application/octet-stream"
    }
}

fn respond_bytes(rel: &str, body: Vec<u8>) -> tiny_http::Response<std::io::Cursor<Vec<u8>>> {
    // Sem cache no WebView: editar o frontend em dev e recarregar (Ctrl+R)
    // sempre pega a versao atual do disco (o WebKit guardava os modulos .js).
    tiny_http::Response::from_data(body).with_header(
        tiny_http::Header::from_bytes(&b"Content-Type"[..], mime(rel).as_bytes())
            .expect("mime válido"),
    ).with_header(
        tiny_http::Header::from_bytes(&b"Cache-Control"[..], &b"no-store"[..])
            .expect("cache válido"),
    )
}

fn serve_file(path: &str) -> tiny_http::Response<std::io::Cursor<Vec<u8>>> {
    let clean = path.split(['?', '#']).next().unwrap_or("");
    let rel = clean.trim_start_matches('/');
    let rel = if rel.is_empty() { "index.html" } else { rel };
    // Sem `..`: nada sai do diretório do frontend.
    if rel.split('/').any(|seg| seg == "..") {
        return tiny_http::Response::from_string("Forbidden").with_status_code(403);
    }
    if let Some(base) = dev_dir() {
        // Dev: sempre do disco (edits aparecem no próximo reload).
        return match std::fs::read(base.join(rel)) {
            Ok(bytes) => respond_bytes(rel, bytes),
            Err(_) => tiny_http::Response::from_string("Not found").with_status_code(404),
        };
    }
    match DIST.get_file(rel) {
        Some(file) => respond_bytes(rel, file.contents().to_vec()),
        None => tiny_http::Response::from_string("Not found").with_status_code(404),
    }
}

/// Sobe o servidor em thread dedicada e devolve a porta escolhida.
///
/// - Usa uma porta fixa: o WebView guarda `localStorage` por origem, e com uma
///   porta diferente a cada abertura as preferências se perderiam.
///   `NEOGRID_FRONTEND_PORT` força outra porta.
/// - Se a porta preferida estiver ocupada, cai para efêmera.
/// - Grava a porta em `%APPDATA%\br.com.neogrid.desktop\api.json` para o
///   CadSuite descobrir a API local.
const DEFAULT_PORT: u16 = 48765;

fn escrever_descoberta(porta: u16) {
    let Ok(appdata) = std::env::var("APPDATA") else {
        return;
    };
    let pasta = std::path::PathBuf::from(appdata).join("br.com.neogrid.desktop");
    if std::fs::create_dir_all(&pasta).is_err() {
        return;
    }
    let json = serde_json::json!({
        "app": "neogrid",
        "version": env!("CARGO_PKG_VERSION"),
        "port": porta,
        "pid": std::process::id(),
    });
    let _ = std::fs::write(pasta.join("api.json"), json.to_string());
}

pub fn spawn_server(db: Arc<Mutex<Option<Manager>>>) -> Option<u16> {
    let preferred = std::env::var("NEOGRID_FRONTEND_PORT")
        .ok()
        .and_then(|v| v.parse::<u16>().ok())
        .unwrap_or(DEFAULT_PORT);
    let server = tiny_http::Server::http(("127.0.0.1", preferred))
        .ok()
        .or_else(|| tiny_http::Server::http(("127.0.0.1", 0)).ok())?;
    let port = server.server_addr().to_ip()?.port();
    escrever_descoberta(port);
    std::thread::Builder::new()
        .name("neogrid-frontend".to_string())
        .spawn(move || {
            for mut request in server.incoming_requests() {
                let url = request.url().to_string();

                if request.method() == &tiny_http::Method::Options {
                    let response = tiny_http::Response::empty(204)
                        .with_header(header("Access-Control-Allow-Origin", "*"))
                        .with_header(header("Access-Control-Allow-Methods", "GET, POST, OPTIONS"))
                        .with_header(header("Access-Control-Allow-Headers", "Content-Type"));
                    let _ = request.respond(response);
                    continue;
                }

                if url == "/api" || url.starts_with("/api/") {
                    let method = request.method().as_str().to_string();
                    let mut body = String::new();
                    if method == "POST" || method == "PUT" {
                        let reader = request.as_reader();
                        let _ = reader.read_to_string(&mut body);
                    }
                    let (status, body_json) = crate::api::handle(&method, &url, &body, &db);
                    let response = tiny_http::Response::from_string(body_json)
                        .with_status_code(status)
                        .with_header(header("Content-Type", "application/json; charset=utf-8"))
                        .with_header(header("Access-Control-Allow-Origin", "*"))
                        .with_header(header("Cache-Control", "no-store"));
                    let _ = request.respond(response);
                    continue;
                }

                let response = serve_file(&url);
                let _ = request.respond(response);
            }
        })
        .ok()?;
    Some(port)
}

fn header(nome: &str, valor: &str) -> tiny_http::Header {
    tiny_http::Header::from_bytes(nome.as_bytes(), valor.as_bytes())
        .expect("cabecalho valido")
}
