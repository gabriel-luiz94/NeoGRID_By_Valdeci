//! Commands Tauri organizados por dominio (banco, workspace, pacotes,
//! projetos, eProject, arquivos, auth, rede e atualizacao).
//! Cada submodulo expoe os mesmos commands de antes; `main.rs` continua
//! chamando `commands::<nome>`.


use tauri::{Emitter as _, Manager as _};

use neogrid_build::{build_database, BuildError, Options, ProgressEvent};
use neogrid_query::Manager;
use std::path::PathBuf;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Mutex,
};


#[allow(unused_imports)]
use std::time::Duration;


pub struct DbState(pub Arc<Mutex<Option<Manager>>>);

pub struct BuildState {
    pub running: Mutex<bool>,
    pub cancel: Mutex<Option<Arc<AtomicBool>>>,
}

impl Default for BuildState {
    fn default() -> Self {
        Self {
            running: Mutex::new(false),
            cancel: Mutex::new(None),
        }
    }
}



fn sanitize_name(name: &str, fallback: &str) -> String {
    let clean: String = name
        .chars()
        .map(|c| {
            if matches!(c, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*') || c.is_control() {
                '-'
            } else {
                c
            }
        })
        .collect();
    let trimmed = clean.trim();
    if trimmed.is_empty() {
        fallback.to_string()
    } else {
        trimmed.to_string()
    }
}

fn b64_decode(s: &str) -> Result<Vec<u8>, String> {
    // base64 padrão (com ou sem padding), sem deps externas.
    const ALPH: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut vals = [255u8; 256];
    for (i, &c) in ALPH.iter().enumerate() {
        vals[c as usize] = i as u8;
    }
    let bytes: Vec<u8> = s.bytes().filter(|&b| b != b'=' && !b.is_ascii_whitespace()).collect();
    let mut out = Vec::with_capacity(bytes.len() * 3 / 4);
    let mut i = 0;
    while i < bytes.len() {
        let mut n = [0u8; 4];
        let mut k = 0;
        for b in bytes.iter().skip(i).take(4) {
            let v = vals[*b as usize];
            if v == 255 {
                return Err("base64 inválido.".to_string());
            }
            n[k] = v;
            k += 1;
        }
        if k < 2 {
            break;
        }
        out.push((n[0] << 2) | (n[1] >> 4));
        if k > 2 {
            out.push(((n[1] & 0xF) << 4) | (n[2] >> 2));
        }
        if k > 3 {
            out.push(((n[2] & 0x3) << 6) | n[3]);
        }
        i += 4;
    }
    Ok(out)
}

fn b64_encode(bytes: &[u8]) -> String {
    const ALPH: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(bytes.len() * 4 / 3 + 4);
    for chunk in bytes.chunks(3) {
        let b = [chunk.first().copied().unwrap_or(0), chunk.get(1).copied().unwrap_or(0), chunk.get(2).copied().unwrap_or(0)];
        out.push(ALPH[(b[0] >> 2) as usize] as char);
        out.push(ALPH[(((b[0] & 3) << 4) | (b[1] >> 4)) as usize] as char);
        if chunk.len() > 1 {
            out.push(ALPH[(((b[1] & 0xF) << 2) | (b[2] >> 6)) as usize] as char);
        } else {
            out.push('=');
        }
        if chunk.len() > 2 {
            out.push(ALPH[(b[2] & 0x3F) as usize] as char);
        } else {
            out.push('=');
        }
    }
    out
}



// Comandos síncronos do Tauri rodam na thread da janela: qualquer espera aqui vira
// "não está respondendo". Por isso banco e rede vão para `spawn_blocking`.
pub(crate) async fn fora_da_janela<T: Send + 'static>(
    trabalho: impl FnOnce() -> T + Send + 'static,
    falha: impl FnOnce(String) -> T,
) -> T {
    match tauri::async_runtime::spawn_blocking(trabalho).await {
        Ok(valor) => valor,
        Err(error) => falha(error.to_string()),
    }
}

/// Proxy das variáveis de ambiente ou, na falta delas, o configurado no Windows.
fn proxy_do_sistema() -> Option<ureq::Proxy> {
    static PROXY: std::sync::OnceLock<Option<String>> = std::sync::OnceLock::new();
    let url = PROXY.get_or_init(|| {
        for nome in ["HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy", "ALL_PROXY"] {
            if let Ok(valor) = std::env::var(nome) {
                if !valor.trim().is_empty() {
                    return Some(valor);
                }
            }
        }
        proxy_do_registro()
    });
    url.as_deref().and_then(|u| ureq::Proxy::new(u).ok())
}

#[cfg(windows)]
fn proxy_do_registro() -> Option<String> {
    use std::os::windows::process::CommandExt as _;
    const SEM_JANELA: u32 = 0x0800_0000;
    let chave = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Internet Settings";
    let consulta = |nome: &str| -> Option<String> {
        let saida = std::process::Command::new("reg")
            .args(["query", chave, "/v", nome])
            .creation_flags(SEM_JANELA)
            .output()
            .ok()?;
        let texto = String::from_utf8_lossy(&saida.stdout).to_string();
        texto.lines().find(|l| l.contains(nome))?.split_whitespace().last().map(str::to_string)
    };
    if consulta("ProxyEnable")?.trim_start_matches("0x") == "0" {
        return None;
    }
    let servidor = consulta("ProxyServer")?;
    // Pode vir como "http=host:porta;https=host:porta".
    let escolhido = servidor
        .split(';')
        .find_map(|p| p.strip_prefix("https="))
        .or_else(|| servidor.split(';').find_map(|p| p.strip_prefix("http=")))
        .unwrap_or(&servidor);
    Some(format!("http://{escolhido}"))
}

#[cfg(not(windows))]
fn proxy_do_registro() -> Option<String> {
    None
}

pub(crate) fn http_agent(timeout: std::time::Duration) -> ureq::Agent {
    let config = ureq::Agent::config_builder()
        .timeout_global(Some(timeout))
        .http_status_as_error(false)
        .proxy(proxy_do_sistema())
        .build();
    ureq::Agent::new_with_config(config)
}




fn document_dir() -> PathBuf {
    #[cfg(windows)]
    {
        std::env::var_os("USERPROFILE")
            .map(|home| PathBuf::from(home).join("Documents"))
            .unwrap_or_else(|| PathBuf::from("C:\\"))
    }
    #[cfg(not(windows))]
    {
        std::env::var_os("HOME").map(PathBuf::from).unwrap_or_else(|| PathBuf::from("/"))
    }
}

// ---- modulos por dominio ----
pub mod auth;
pub mod db;
pub mod eproject;
pub mod files;
pub mod net;
pub mod pack;
pub mod projects;
pub mod workspace;



#[cfg(test)]
mod tests {
    use super::*;
    use super::auth::{auth_request_sync, auth_url};
    use super::db::progress_json;
    use super::net::host_allowed;

    #[test]
    fn base64_roundtrip() {
        for len in [0, 1, 2, 3, 4, 5, 100, 1000] {
            let bytes: Vec<u8> = (0..len).map(|i| (i * 7 + 3) as u8).collect();
            let enc = b64_encode(&bytes);
            assert_eq!(b64_decode(&enc).unwrap(), bytes, "len={len}");
        }
        // sem padding / com whitespace (como o atob tolera)
        assert_eq!(b64_decode("YWI").unwrap(), b"ab");
        assert_eq!(b64_decode("YWI=\n").unwrap(), b"ab");
        assert!(b64_decode("!!!").is_err());
    }

    #[test]
    fn sanitize() {
        assert_eq!(sanitize_name("a/b\\c:d*e?f\"g<h>i|j", "fb"), "a-b-c-d-e-f-g-h-i-j");
        assert_eq!(sanitize_name("  ", "fb"), "fb");
        assert_eq!(sanitize_name("base.sqlite", "fb"), "base.sqlite");
    }

    #[test]
    fn allowlist() {
        for host in [
            "server.arcgisonline.com",
            "tile.openstreetmap.org",
            "a.basemaps.cartocdn.com",
            "photon.komoot.io",
            "nominatim.openstreetmap.org",
            "overpass-api.de",
            "overpass.kumi.systems",
            "maps.mail.ru",
        ] {
            assert!(host_allowed(host), "{host}");
        }
        for host in ["evil.com", "openstreetmap.org.evil.com", "", "komoot.io.evil.com"] {
            assert!(!host_allowed(host), "{host}");
        }
    }

    #[test]
    fn progress_shapes_match_js() {
        let log = progress_json(&ProgressEvent::Log("oi".to_string()));
        assert_eq!(log, serde_json::json!({"type": "log", "message": "oi"}));
        let phase = progress_json(&ProgressEvent::Phase {
            phase: "load",
            layer: "bt".to_string(),
            file: "a.csv".to_string(),
            file_number: 1,
            file_count: 2,
        });
        assert_eq!(
            phase,
            serde_json::json!({"type": "phase", "phase": "load", "layer": "bt", "file": "a.csv", "fileNumber": 1, "fileCount": 2})
        );
        let prog = progress_json(&ProgressEvent::Progress {
            scan: true,
            layer: "mt".to_string(),
            file: "b.csv".to_string(),
            bytes: 50,
            total_bytes: 100,
        });
        assert_eq!(
            prog,
            serde_json::json!({"type": "scan-progress", "layer": "mt", "file": "b.csv", "bytes": 50, "totalBytes": 100})
        );
    }

    #[test]
    fn auth_url_so_aceita_supabase() {
        assert!(auth_url("https://abc.supabase.co", "auth/v1/token?grant_type=password").is_ok());
        assert!(auth_url("https://abc.supabase.co/", "/auth/v1/user").is_ok());
        for (base, path) in [
            ("http://abc.supabase.co", "auth/v1/token"),
            ("https://evil.com", "auth/v1/token"),
            ("https://abc.supabase.co", "rest/v1/poste"),
            ("https://abc.supabase.co", "auth/v1/../x"),
            ("https://user@abc.supabase.co", "auth/v1/token"),
        ] {
            assert!(auth_url(base, path).is_err(), "{base} {path}");
        }
    }

    /// Rede real: valida que o caminho Rust (ureq + proxy do Windows) alcança
    /// o Supabase. Rodar com `cargo test … auth_network_real -- --ignored`.
    #[test]
    #[ignore = "consulta a rede (Supabase do NeoGrid)"]
    fn auth_network_real() {
        let key = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJ0b2xoeWhxam5vdm56Z3RsYmtqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQ0MDkyNTQsImV4cCI6MjEwOTk4NTI1NH0.7-CCWH_SD2V94Kl3n6NSC2adjCsePWkyMJzf7GSVzzY";
        let resposta = auth_request_sync(
            "POST",
            "https://rtolhyhqjnovnzgtlbkj.supabase.co",
            "auth/v1/token?grant_type=password",
            Some(serde_json::json!({"email": "naoexiste@exemplo.invalid", "password": "x"})),
            key,
            None,
        );
        assert_eq!(resposta["status"], 400, "{resposta}");
        assert_eq!(resposta["data"]["error_code"], "invalid_credentials", "{resposta}");
    }
}
