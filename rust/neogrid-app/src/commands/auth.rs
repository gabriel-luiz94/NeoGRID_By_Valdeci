//! Submodulo de commands (ver `commands/mod.rs`).

use super::*;


// ---- Login (Supabase Auth) ----

/// Só aceita URL de projeto Supabase: o command não pode virar proxy aberto.
pub(crate) fn auth_url(base: &str, path: &str) -> Result<String, String> {
    let host = base
        .trim()
        .trim_end_matches('/')
        .strip_prefix("https://")
        .ok_or("A URL do Supabase precisa começar com https://")?
        .split('/')
        .next()
        .unwrap_or("");
    if host.is_empty() || host.contains('@') || host.contains(':') {
        return Err("Host do Supabase inválido.".to_string());
    }
    if !(host.ends_with(".supabase.co") || host.ends_with(".supabase.in")) {
        return Err("Use a URL do projeto Supabase (…supabase.co).".to_string());
    }
    let path = path.trim_start_matches('/');
    if !path.starts_with("auth/v1/") || path.contains("..") {
        return Err("Caminho de autenticação inválido.".to_string());
    }
    Ok(format!("https://{host}/{path}"))
}

pub(crate) fn auth_request_sync(
    method: &str,
    base: &str,
    path: &str,
    body: Option<serde_json::Value>,
    apikey: &str,
    token: Option<&str>,
) -> serde_json::Value {
    if apikey.trim().is_empty() {
        return serde_json::json!({"ok": false, "status": 0, "error": "Chave pública do Supabase ausente."});
    }
    let url = match auth_url(base, path) {
        Ok(url) => url,
        Err(error) => return serde_json::json!({"ok": false, "status": 0, "error": error}),
    };
    let metodo = method.trim().to_ascii_uppercase();
    let agent = http_agent(std::time::Duration::from_secs(20));
    let autorizacao = token.filter(|t| !t.is_empty()).map(|t| format!("Bearer {t}"));
    let resposta = match metodo.as_str() {
        "GET" => {
            let mut req = agent.get(&url).header("apikey", apikey).header("Accept", "application/json");
            if let Some(header) = autorizacao.as_deref() {
                req = req.header("Authorization", header);
            }
            req.call()
        }
        "POST" => {
            let mut req = agent
                .post(&url)
                .header("apikey", apikey)
                .header("Accept", "application/json")
                .header("Content-Type", "application/json");
            if let Some(header) = autorizacao.as_deref() {
                req = req.header("Authorization", header);
            }
            req.send(body.unwrap_or_else(|| serde_json::json!({})).to_string())
        }
        _ => return serde_json::json!({"ok": false, "status": 0, "error": "Método não suportado."}),
    };
    let resposta = match resposta {
        Ok(resposta) => resposta,
        Err(error) => {
            return serde_json::json!({"ok": false, "status": 0, "error": format!("conexão com o Supabase: {error}")})
        }
    };
    let status = resposta.status().as_u16();
    let texto = match resposta.into_body().read_to_string() {
        Ok(texto) => texto,
        Err(error) => {
            return serde_json::json!({"ok": false, "status": status, "error": format!("resposta do Supabase: {error}")})
        }
    };
    let data = serde_json::from_str::<serde_json::Value>(&texto).unwrap_or_else(|_| serde_json::json!({"msg": texto}));
    serde_json::json!({"ok": (200..300).contains(&status), "status": status, "data": data})
}

/// Login/refresh/logout do Supabase pelo Rust: usa o proxy do Windows e não
/// depende de CORS do WebView.
#[tauri::command(rename_all = "camelCase")]
pub async fn auth_request(
    method: String,
    url: String,
    path: String,
    body: Option<serde_json::Value>,
    apikey: String,
    token: Option<String>,
) -> serde_json::Value {
    fora_da_janela(
        move || auth_request_sync(&method, &url, &path, body, &apikey, token.as_deref()),
        |error| serde_json::json!({"ok": false, "status": 0, "error": error}),
    )
    .await
}

