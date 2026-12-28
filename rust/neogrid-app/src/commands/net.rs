//! Submodulo de commands (ver `commands/mod.rs`).

use super::*;


pub(crate) fn host_allowed(host: &str) -> bool {
    const SUFFIXES: &[&str] = &[
        "arcgisonline.com",
        "openstreetmap.org",
        "basemaps.cartocdn.com",
        "komoot.io",
        "overpass-api.de",
        "overpass.kumi.systems",
        "overpass.osm.ch",
        "overpass.private.coffee",
        "maps.mail.ru",
    ];
    let host = host.to_lowercase();
    SUFFIXES.iter().any(|s| host == *s || host.ends_with(&format!(".{s}")))
}

#[tauri::command(rename_all = "camelCase")]
pub async fn net_fetch_text(
    url: String,
    headers: Option<std::collections::HashMap<String, String>>,
    body: Option<String>,
    timeout_ms: Option<u64>,
) -> serde_json::Value {
    fora_da_janela(
        move || net_fetch_sync(url, headers, body, timeout_ms),
        |error| serde_json::json!({"ok": false, "status": 0, "error": error}),
    )
    .await
}

fn net_fetch_sync(
    url: String,
    headers: Option<std::collections::HashMap<String, String>>,
    body: Option<String>,
    timeout_ms: Option<u64>,
) -> serde_json::Value {
    if !(url.starts_with("http://") || url.starts_with("https://")) {
        return serde_json::json!({"ok": false, "status": 0, "error": "URL invÃ¡lida"});
    }
    let host = url
        .split("://")
        .nth(1)
        .unwrap_or("")
        .split(['/', '?', '#'])
        .next()
        .unwrap_or("")
        .split('@')
        .next_back()
        .unwrap_or("")
        .split(':')
        .next()
        .unwrap_or("");
    if !host_allowed(host) {
        return serde_json::json!({"ok": false, "status": 0, "error": "Host nÃ£o permitido"});
    }
    let timeout = std::time::Duration::from_millis(timeout_ms.unwrap_or(30000).clamp(5000, 120000));
    (|| -> Result<serde_json::Value, String> {
        let agent = http_agent(timeout);
        let resp = if let Some(text) = body.as_ref() {
            let mut req = agent.post(&url);
            req = req.header("User-Agent", "NeoGrid/3.0 (arruamento)");
            if let Some(map) = headers.as_ref() {
                for (k, v) in map {
                    if !k.eq_ignore_ascii_case("user-agent") {
                        req = req.header(k.as_str(), v.as_str());
                    }
                }
            }
            req.send(text.as_str()).map_err(|e| e.to_string())?
        } else {
            let mut req = agent.get(&url);
            req = req.header("User-Agent", "NeoGrid/3.0 (arruamento)");
            if let Some(map) = headers.as_ref() {
                for (k, v) in map {
                    if !k.eq_ignore_ascii_case("user-agent") {
                        req = req.header(k.as_str(), v.as_str());
                    }
                }
            }
            req.call().map_err(|e| e.to_string())?
        };
        let status = resp.status().as_u16() as i64;
        let text = resp.into_body().read_to_string().map_err(|e| e.to_string())?;
        Ok(serde_json::json!({"ok": (200..300).contains(&status), "status": status, "text": text}))
    })()
    .unwrap_or_else(|error| serde_json::json!({"ok": false, "status": 0, "error": error}))
}

