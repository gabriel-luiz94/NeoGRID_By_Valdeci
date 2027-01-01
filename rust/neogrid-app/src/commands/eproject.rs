//! Submodulo de commands (ver `commands/mod.rs`).

use super::*;


// ---- Pre-processador eProject (modulo da sidebar) ----

#[tauri::command(rename_all = "camelCase")]
pub fn eproject_open_file(kind: Option<String>) -> serde_json::Value {
    let k = kind.unwrap_or_default().to_lowercase();
    let (titulo, nome_filtro, exts): (&str, &str, Vec<&str>) = if k == "xlsx" {
        ("Escolha o XLSX do eProject", "Planilha Excel", vec!["xlsx"])
    } else if k == "json" {
        ("Escolha o JSON normalizado do projeto", "Projeto JSON", vec!["json"])
    } else {
        ("Escolha o DXF/DWG do eProject", "Desenho DXF/DWG", vec!["dxf", "dwg"])
    };
    let picked = rfd::FileDialog::new()
        .set_title(titulo)
        .add_filter(nome_filtro, &exts)
        .add_filter("Todos os arquivos", &["*"])
        .pick_file();
    match picked {
        None => serde_json::json!({"canceled": true}),
        Some(path) => (|| -> Result<serde_json::Value, String> {
            let bytes = std::fs::read(&path).map_err(|e| format!("read: {e}"))?;
            Ok(serde_json::json!({
                "canceled": false,
                "base64": b64_encode(&bytes),
                "path": path.to_string_lossy(),
                "name": path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default(),
                "bytes": bytes.len(),
            }))
        })()
        .unwrap_or_else(|error| serde_json::json!({"canceled": false, "error": error})),
    }
}

#[tauri::command(rename_all = "camelCase")]
pub fn eproject_save_text(path: String, content: String) -> serde_json::Value {
    if path.trim().is_empty() {
        return serde_json::json!({"ok": false, "error": "Caminho vazio."});
    }
    match std::fs::write(&path, content.as_bytes()) {
        Ok(_) => serde_json::json!({"ok": true, "path": path}),
        Err(e) => serde_json::json!({"ok": false, "error": format!("write: {e}")}),
    }
}


#[tauri::command(rename_all = "camelCase")]
pub fn eproject_read_path(path: String) -> serde_json::Value {
    use std::time::UNIX_EPOCH;
    let p = std::path::Path::new(path.trim());
    if path.trim().is_empty() {
        return serde_json::json!({"ok": false, "error": "Caminho vazio."});
    }
    let meta = match std::fs::metadata(p) {
        Ok(m) => m,
        Err(e) => return serde_json::json!({"ok": false, "error": format!("metadata: {e}")}),
    };
    let mtime = meta.modified().ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    match std::fs::read(p) {
        Ok(bytes) => serde_json::json!({
            "ok": true,
            "base64": b64_encode(&bytes),
            "mtime": mtime,
            "size": bytes.len(),
        }),
        Err(e) => serde_json::json!({"ok": false, "error": format!("read: {e}")}),
    }
}


// ---- Biblioteca de blocos do usuario (JSON na pasta do app) ----
// No Windows usa %LOCALAPPDATA%\NeoGrid\blocos (mesma pasta do executavel
// portatil); sem LOCALAPPDATA cai para APPDATA e, por ultimo, temp.

fn blocos_dir() -> std::path::PathBuf {
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        if !local.trim().is_empty() {
            return std::path::PathBuf::from(local).join("NeoGrid").join("blocos");
        }
    }
    if let Ok(appdata) = std::env::var("APPDATA") {
        if !appdata.trim().is_empty() {
            return std::path::PathBuf::from(appdata).join("NeoGrid").join("blocos");
        }
    }
    std::env::temp_dir().join("NeoGrid").join("blocos")
}

fn blocos_arquivo_em(dir: &std::path::Path) -> std::path::PathBuf {
    dir.join("blocos-usuario.json")
}

fn salvar_blocos_em(dir: &std::path::Path, json: &str) -> Result<std::path::PathBuf, String> {
    serde_json::from_str::<serde_json::Value>(json)
        .map_err(|e| format!("JSON invalido: {e}"))?;
    std::fs::create_dir_all(dir).map_err(|e| format!("criar pasta: {e}"))?;
    let arquivo = blocos_arquivo_em(dir);
    let tmp = dir.join("blocos-usuario.json.tmp");
    std::fs::write(&tmp, json.as_bytes()).map_err(|e| format!("write: {e}"))?;
    match std::fs::rename(&tmp, &arquivo) {
        Ok(_) => Ok(arquivo),
        Err(_) => {
            // Windows pode recusar rename sobre arquivo existente em alguns casos.
            std::fs::write(&arquivo, json.as_bytes()).map_err(|e| format!("write: {e}"))?;
            let _ = std::fs::remove_file(&tmp);
            Ok(arquivo)
        }
    }
}

fn carregar_blocos_em(dir: &std::path::Path) -> serde_json::Value {
    let arquivo = blocos_arquivo_em(dir);
    let caminho = arquivo.to_string_lossy().to_string();
    match std::fs::read_to_string(&arquivo) {
        Ok(texto) => match serde_json::from_str::<serde_json::Value>(texto.trim_start_matches('\u{feff}').trim()) {
            Ok(data) => serde_json::json!({"ok": true, "path": caminho, "data": data}),
            Err(e) => serde_json::json!({
                "ok": true, "path": caminho, "data": null,
                "aviso": format!("JSON de blocos invalido (ignorado): {e}"),
            }),
        },
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            serde_json::json!({"ok": true, "path": caminho, "data": null, "vazio": true})
        }
        Err(e) => serde_json::json!({"ok": false, "path": caminho, "error": format!("read: {e}")}),
    }
}

#[tauri::command(rename_all = "camelCase")]
pub fn eproject_blocks_load() -> serde_json::Value {
    carregar_blocos_em(&blocos_dir())
}

#[tauri::command(rename_all = "camelCase")]
pub fn eproject_blocks_save(json: String) -> serde_json::Value {
    if json.trim().is_empty() {
        return serde_json::json!({"ok": false, "error": "JSON vazio."});
    }
    match salvar_blocos_em(&blocos_dir(), &json) {
        Ok(arquivo) => serde_json::json!({"ok": true, "path": arquivo.to_string_lossy()}),
        Err(e) => serde_json::json!({"ok": false, "error": e}),
    }
}

// ---- Autosave do Pre-processador eProject (abas/projetos em edicao) ----
// Fica em app_data/eproject/autosave.json (fora da base: nao interfere no
// snapshot do modulo Projeto). Gravacao atomica para sobreviver a fechamento
// inesperado sem deixar JSON truncado.

fn eproject_autosave_path(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    let mut dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("app-data: {e}"))?;
    dir.push("eproject");
    std::fs::create_dir_all(&dir).map_err(|e| format!("mkdir: {e}"))?;
    Ok(dir.join("autosave.json"))
}

#[tauri::command(rename_all = "camelCase")]
pub fn eproject_autosave_write(app: tauri::AppHandle, json: String) -> serde_json::Value {
    if json.trim().is_empty() {
        return serde_json::json!({"ok": false, "error": "JSON vazio."});
    }
    let arquivo = match eproject_autosave_path(&app) {
        Ok(p) => p,
        Err(e) => return serde_json::json!({"ok": false, "error": e}),
    };
    let bytes = json.as_bytes();
    if bytes.len() > 512 * 1024 * 1024 {
        return serde_json::json!({"ok": false, "error": "Autosave excede 512 MB."});
    }
    let tmp = arquivo.with_extension("json.tmp");
    let gravado = std::fs::write(&tmp, bytes).map_err(|e| format!("write: {e}"))
        .and_then(|_| std::fs::rename(&tmp, &arquivo).map_err(|e| format!("rename: {e}")));
    if let Err(erro) = gravado {
        let _ = std::fs::remove_file(&tmp);
        // Fallback para sistemas que recusam rename sobre arquivo existente.
        match std::fs::write(&arquivo, bytes) {
            Ok(_) => serde_json::json!({
                "ok": true,
                "path": arquivo.to_string_lossy(),
                "bytes": bytes.len()
            }),
            Err(e) => serde_json::json!({"ok": false, "error": format!("{erro}; {e}")}),
        }
    } else {
        serde_json::json!({
            "ok": true,
            "path": arquivo.to_string_lossy(),
            "bytes": bytes.len()
        })
    }
}

#[tauri::command(rename_all = "camelCase")]
pub fn eproject_autosave_read(app: tauri::AppHandle) -> serde_json::Value {
    let arquivo = match eproject_autosave_path(&app) {
        Ok(p) => p,
        Err(e) => return serde_json::json!({"ok": false, "found": false, "error": e}),
    };
    let caminho = arquivo.to_string_lossy().to_string();
    match std::fs::read_to_string(&arquivo) {
        Ok(texto) => serde_json::json!({
            "ok": true,
            "found": true,
            "path": caminho,
            "json": texto,
            "bytes": texto.len(),
            "mtime": std::fs::metadata(&arquivo).ok()
                .and_then(|m| m.modified().ok())
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0)
        }),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            serde_json::json!({"ok": true, "found": false, "path": caminho})
        }
        Err(e) => serde_json::json!({"ok": false, "found": false, "path": caminho, "error": format!("read: {e}")}),
    }
}

#[tauri::command(rename_all = "camelCase")]
pub fn eproject_autosave_clear(app: tauri::AppHandle) -> serde_json::Value {
    match eproject_autosave_path(&app) {
        Ok(arquivo) => {
            match std::fs::remove_file(&arquivo) {
                Ok(_) => serde_json::json!({"ok": true, "cleared": true}),
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
                    serde_json::json!({"ok": true, "cleared": true})
                }
                Err(e) => serde_json::json!({"ok": false, "error": format!("remove: {e}")}),
            }
        }
        Err(e) => serde_json::json!({"ok": false, "error": e}),
    }
}


fn achar_conversor_dwg() -> Option<(String, &'static str)> {
    let nomes = ["ODAFileConverter.exe", "TeighaFileConverter.exe", "dwg2dxf.exe"];
    if let Ok(pathvar) = std::env::var("PATH") {
        for dir in std::env::split_paths(&pathvar) {
            for n in nomes {
                let cand = dir.join(n);
                if cand.is_file() {
                    let kind = if n == "dwg2dxf.exe" { "dwg2dxf" } else { "oda" };
                    return Some((cand.to_string_lossy().to_string(), kind));
                }
            }
        }
    }
    let roots = [
        "C:\\Program Files\\ODA",
        "C:\\Program Files (x86)\\ODA",
        "C:\\Program Files\\Open Design Alliance",
        "C:\\Program Files (x86)\\Open Design Alliance",
    ];
    for root in roots {
        let Ok(rd) = std::fs::read_dir(root) else { continue };
        for ent in rd.flatten() {
            let p = ent.path();
            for n in ["ODAFileConverter.exe", "TeighaFileConverter.exe"] {
                let cand = p.join(n);
                if cand.is_file() {
                    return Some((cand.to_string_lossy().to_string(), "oda"));
                }
            }
            if let Ok(rd2) = std::fs::read_dir(&p) {
                for e2 in rd2.flatten() {
                    for n in ["ODAFileConverter.exe", "TeighaFileConverter.exe"] {
                        let cand = e2.path().join(n);
                        if cand.is_file() {
                            return Some((cand.to_string_lossy().to_string(), "oda"));
                        }
                    }
                }
            }
        }
    }
    None
}

fn esperar_processo(child: &mut std::process::Child, max_ms: u64) -> Result<std::process::ExitStatus, String> {
    let inicio = std::time::Instant::now();
    loop {
        match child.try_wait() {
            Ok(Some(st)) => return Ok(st),
            Ok(None) => {
                if inicio.elapsed().as_millis() as u64 > max_ms {
                    let _ = child.kill();
                    return Err("tempo esgotado na conversao DWG".to_string());
                }
                std::thread::sleep(std::time::Duration::from_millis(120));
            }
            Err(e) => return Err(format!("wait: {e}")),
        }
    }
}

#[tauri::command(rename_all = "camelCase")]
pub async fn eproject_convert_dwg(path: String) -> serde_json::Value {
    fora_da_janela(
        move || {
            let orig = std::path::Path::new(path.trim());
            if path.trim().is_empty() || !orig.is_file() {
                return serde_json::json!({"ok": false, "error": "Arquivo DWG nao encontrado."});
            }
            let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0);
            let base_tmp = std::env::temp_dir().join(format!("neogrid_dwg_{}_{}", std::process::id(), stamp));
            let in_dir = base_tmp.join("in");
            let out_dir = base_tmp.join("out");
            if let Err(e) = std::fs::create_dir_all(&in_dir).and_then(|_| std::fs::create_dir_all(&out_dir)) {
                return serde_json::json!({"ok": false, "error": format!("temp: {e}")});
            }
            let stem = orig.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_else(|| "desenho".to_string());
            let in_file = in_dir.join(format!("{stem}.dwg"));
            if let Err(e) = std::fs::copy(orig, &in_file) {
                return serde_json::json!({"ok": false, "error": format!("copy: {e}")});
            }
            let dxf_out = out_dir.join(format!("{stem}.dxf"));

            // 1) Conversao nativa em Rust (acadrust) — nao exige nada instalado.
            let erro_acadrust = match acadrust::DwgReader::from_file(&in_file) {
                Ok(mut reader) => match reader.read() {
                    Ok(doc) => match acadrust::DxfWriter::new(&doc).write_to_file(&dxf_out) {
                        Ok(_) => String::new(),
                        Err(e) => format!("acadrust write: {e}"),
                    },
                    Err(e) => format!("acadrust read: {e}"),
                },
                Err(e) => format!("acadrust open: {e}"),
            };
            let mut conversor = "acadrust".to_string();
            if !dxf_out.is_file() {
                // 2) fallback: ODA File Converter / Teigha / LibreDWG, se instalados.
                let Some((prog, kind)) = achar_conversor_dwg() else {
                    let _ = std::fs::remove_dir_all(&base_tmp);
                    return serde_json::json!({
                        "ok": false,
                        "error": format!("Falha ao ler o DWG com acadrust ({erro_acadrust}).")
                    });
                };
                conversor = prog.clone();
                if kind == "dwg2dxf" {
                    let _ = std::process::Command::new(&prog)
                        .arg("-o").arg(&dxf_out).arg(&in_file)
                        .status();
                } else {
                    for ver in ["ACAD2018", "ACAD2013"] {
                        if let Ok(mut child) = std::process::Command::new(&prog)
                            .arg(&in_dir).arg(&out_dir).arg(ver).arg("DXF").arg("0").arg("1")
                            .spawn()
                        {
                            let _ = esperar_processo(&mut child, 90000);
                            if dxf_out.is_file() { break; }
                        }
                    }
                }
            }
            if !dxf_out.is_file() {
                let _ = std::fs::remove_dir_all(&base_tmp);
                return serde_json::json!({"ok": false, "error": format!("Nao foi possivel converter o DWG ({erro_acadrust}).")});
            }
            match std::fs::read(&dxf_out) {
                Ok(bytes) => {
                    let _ = std::fs::remove_dir_all(&base_tmp);
                    serde_json::json!({"ok": true, "base64": b64_encode(&bytes), "conversor": conversor, "name": format!("{stem}.dxf")})
                }
                Err(e) => {
                    let _ = std::fs::remove_dir_all(&base_tmp);
                    serde_json::json!({"ok": false, "error": format!("read: {e}")})
                }
            }
        },
        |error| serde_json::json!({"ok": false, "error": error}),
    )
    .await
}

#[tauri::command(rename_all = "camelCase")]
pub fn eproject_export_dwg(dxf: String) -> serde_json::Value {
    use std::io::Cursor;
    if dxf.trim().is_empty() {
        return serde_json::json!({"ok": false, "error": "DXF vazio."});
    }
    let picked = rfd::FileDialog::new()
        .set_title("Salvar DWG (R2000)")
        .add_filter("Desenho DWG", &["dwg"])
        .set_file_name("projeto_PRONTO.dwg")
        .save_file();
    let Some(mut path) = picked else {
        return serde_json::json!({"ok": false, "canceled": true});
    };
    if path.extension().map(|e| !e.eq_ignore_ascii_case("dwg")).unwrap_or(true) {
        path.set_extension("dwg");
    }
    let t0 = std::time::Instant::now();
    let resultado = (|| -> Result<Vec<u8>, String> {
        let mut doc = acadrust::DxfReader::from_reader(Cursor::new(dxf.into_bytes()))
            .map_err(|e| format!("acadrust dxf open: {e}"))?
            .read()
            .map_err(|e| format!("acadrust dxf read: {e}"))?;
        doc.version = acadrust::DxfVersion::AC1015;
        acadrust::DwgWriter::write_to_vec(&doc).map_err(|e| format!("acadrust dwg write: {e}"))
    })();
    match resultado {
        Ok(bytes) => match std::fs::write(&path, &bytes) {
            Ok(_) => serde_json::json!({
                "ok": true,
                "path": path.to_string_lossy(),
                "bytes": bytes.len(),
                "ms": t0.elapsed().as_millis() as u64,
            }),
            Err(e) => serde_json::json!({"ok": false, "error": format!("write: {e}")}),
        },
        Err(e) => serde_json::json!({"ok": false, "error": e}),
    }
}

#[tauri::command(rename_all = "camelCase")]
pub async fn eproject_http_post(
    url: String,
    headers: Option<std::collections::HashMap<String, String>>,
    body: String,
    timeout_ms: Option<u64>,
) -> serde_json::Value {
    fora_da_janela(
        move || {
            if !(url.starts_with("http://") || url.starts_with("https://")) {
                return serde_json::json!({"ok": false, "status": 0, "error": "URL invalida"});
            }
            let timeout = std::time::Duration::from_millis(timeout_ms.unwrap_or(120000).clamp(5000, 300000));
            (|| -> Result<serde_json::Value, String> {
                let agent = http_agent(timeout);
                let mut req = agent.post(&url);
                req = req.header("User-Agent", "NeoGrid/3.2 (Pre-processador eProject)");
                if let Some(map) = headers.as_ref() {
                    for (k, v) in map {
                        if !k.eq_ignore_ascii_case("user-agent") {
                            req = req.header(k.as_str(), v.as_str());
                        }
                    }
                }
                let resp = req.send(body.as_str()).map_err(|e| e.to_string())?;
                let status = resp.status().as_u16() as i64;
                let mut cabecalhos = serde_json::Map::new();
                for (nome, valor) in resp.headers() {
                    if let Ok(v) = valor.to_str() {
                        cabecalhos.insert(
                            nome.as_str().to_ascii_lowercase(),
                            serde_json::Value::String(v.to_string()),
                        );
                    }
                }
                let text = resp.into_body().read_to_string().map_err(|e| e.to_string())?;
                Ok(serde_json::json!({
                    "ok": (200..300).contains(&status),
                    "status": status,
                    "text": text,
                    "headers": cabecalhos,
                }))
            })()
            .unwrap_or_else(|error| serde_json::json!({"ok": false, "status": 0, "error": error}))
        },
        |error| serde_json::json!({"ok": false, "status": 0, "error": error}),
    )
    .await
}

#[tauri::command(rename_all = "camelCase")]
pub async fn eproject_http_get(
    url: String,
    headers: Option<std::collections::HashMap<String, String>>,
    timeout_ms: Option<u64>,
) -> serde_json::Value {
    fora_da_janela(
        move || {
            if !(url.starts_with("http://") || url.starts_with("https://")) {
                return serde_json::json!({"ok": false, "status": 0, "error": "URL invalida"});
            }
            let timeout = std::time::Duration::from_millis(timeout_ms.unwrap_or(60000).clamp(5000, 300000));
            (|| -> Result<serde_json::Value, String> {
                let agent = http_agent(timeout);
                let mut req = agent.get(&url);
                req = req.header("User-Agent", "NeoGrid/3.2 (Pre-processador eProject)");
                if let Some(map) = headers.as_ref() {
                    for (k, v) in map {
                        if !k.eq_ignore_ascii_case("user-agent") {
                            req = req.header(k.as_str(), v.as_str());
                        }
                    }
                }
                let resp = req.call().map_err(|e| e.to_string())?;
                let status = resp.status().as_u16() as i64;
                let mut cabecalhos = serde_json::Map::new();
                for (nome, valor) in resp.headers() {
                    if let Ok(v) = valor.to_str() {
                        cabecalhos.insert(
                            nome.as_str().to_ascii_lowercase(),
                            serde_json::Value::String(v.to_string()),
                        );
                    }
                }
                let text = resp.into_body().read_to_string().map_err(|e| e.to_string())?;
                Ok(serde_json::json!({
                    "ok": (200..300).contains(&status),
                    "status": status,
                    "text": text,
                    "headers": cabecalhos,
                }))
            })()
            .unwrap_or_else(|error| serde_json::json!({"ok": false, "status": 0, "error": error}))
        },
        |error| serde_json::json!({"ok": false, "status": 0, "error": error}),
    )
    .await
}

#[tauri::command(rename_all = "camelCase")]
pub async fn eproject_http_post_raw(
    url: String,
    headers: Option<std::collections::HashMap<String, String>>,
    body_base64: String,
    timeout_ms: Option<u64>,
) -> serde_json::Value {
    fora_da_janela(
        move || {
            if !(url.starts_with("http://") || url.starts_with("https://")) {
                return serde_json::json!({"ok": false, "status": 0, "error": "URL invalida"});
            }
            let bytes = match b64_decode(&body_base64) {
                Ok(b) => b,
                Err(e) => return serde_json::json!({"ok": false, "status": 0, "error": e}),
            };
            let timeout = std::time::Duration::from_millis(timeout_ms.unwrap_or(120000).clamp(5000, 300000));
            (|| -> Result<serde_json::Value, String> {
                let agent = http_agent(timeout);
                let mut req = agent.post(&url);
                req = req.header("User-Agent", "NeoGrid/3.2 (Pre-processador eProject)");
                if let Some(map) = headers.as_ref() {
                    for (k, v) in map {
                        if !k.eq_ignore_ascii_case("user-agent") {
                            req = req.header(k.as_str(), v.as_str());
                        }
                    }
                }
                let resp = req.send(bytes.as_slice()).map_err(|e| e.to_string())?;
                let status = resp.status().as_u16() as i64;
                let mut cabecalhos = serde_json::Map::new();
                for (nome, valor) in resp.headers() {
                    if let Ok(v) = valor.to_str() {
                        cabecalhos.insert(
                            nome.as_str().to_ascii_lowercase(),
                            serde_json::Value::String(v.to_string()),
                        );
                    }
                }
                let text = resp.into_body().read_to_string().map_err(|e| e.to_string())?;
                Ok(serde_json::json!({
                    "ok": (200..300).contains(&status),
                    "status": status,
                    "text": text,
                    "headers": cabecalhos,
                }))
            })()
            .unwrap_or_else(|error| serde_json::json!({"ok": false, "status": 0, "error": error}))
        },
        |error| serde_json::json!({"ok": false, "status": 0, "error": error}),
    )
    .await
}

#[cfg(test)]
mod tests {
    #[test]
    fn mcp_stdio_lista_e_chama_ferramenta() {
        use std::process::Command as Proc;
        if Proc::new("node").arg("--version").output().is_err() {
            return;
        }
        let dir = std::env::temp_dir().join(format!("neogrid_mcp_test_{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let script = dir.join("srv.js");
        std::fs::write(&script, r#"
const readline = require('readline');
const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (line) => {
  let m; try { m = JSON.parse(line); } catch (e) { return; }
  if (m.method === 'initialize') console.log(JSON.stringify({ jsonrpc: '2.0', id: m.id, result: { protocolVersion: '2025-03-26', capabilities: { tools: {} } } }));
  else if (m.method === 'tools/list') console.log(JSON.stringify({ jsonrpc: '2.0', id: m.id, result: { tools: [{ name: 'ping', description: 'ping', inputSchema: { type: 'object', properties: {} } }] } }));
  else if (m.method === 'tools/call') console.log(JSON.stringify({ jsonrpc: '2.0', id: m.id, result: { content: [{ type: 'text', text: 'PONG' }] } }));
});
"#).unwrap();
        tauri::async_runtime::block_on(async {
            let msgs = [
                serde_json::json!({"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}),
                serde_json::json!({"jsonrpc":"2.0","method":"notifications/initialized","params":{}}),
                serde_json::json!({"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}),
            ].iter().map(|v| v.to_string()).collect::<Vec<_>>().join("\n");
            let r = super::eproject_mcp_stdio(
                "node".into(), Some(vec![script.to_string_lossy().to_string()]), None, msgs, Some(15000),
            ).await;
            assert_eq!(r.get("ok").and_then(|v| v.as_bool()), Some(true), "resposta: {r}");
            let linhas = r.get("lines").and_then(|v| v.as_array()).cloned().unwrap_or_default();
            assert!(linhas.iter().any(|l| l.as_str().unwrap_or("").contains("\"ping\"")), "sem ferramenta na resposta: {r}");
            let msgs2 = [
                serde_json::json!({"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}),
                serde_json::json!({"jsonrpc":"2.0","method":"notifications/initialized","params":{}}),
                serde_json::json!({"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"ping","arguments":{}}}),
            ].iter().map(|v| v.to_string()).collect::<Vec<_>>().join("\n");
            let r2 = super::eproject_mcp_stdio(
                "node".into(), Some(vec![script.to_string_lossy().to_string()]), None, msgs2, Some(15000),
            ).await;
            assert_eq!(r2.get("ok").and_then(|v| v.as_bool()), Some(true), "resposta: {r2}");
            let linhas2 = r2.get("lines").and_then(|v| v.as_array()).cloned().unwrap_or_default();
            assert!(linhas2.iter().any(|l| l.as_str().unwrap_or("").contains("PONG")), "sem conteudo na resposta: {r2}");
        });
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn blocos_usuario_salva_e_carrega_json() {
        let dir = std::env::temp_dir().join(format!("neogrid_blocos_test_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let vazio = super::carregar_blocos_em(&dir);
        assert_eq!(vazio.get("ok").and_then(|v| v.as_bool()), Some(true));
        assert!(vazio.get("data").map(|v| v.is_null()).unwrap_or(false), "sem arquivo: data null");

        let payload = serde_json::json!({
            "versao": 1,
            "blocos": [{"nome": "PR_I", "codigo": "PR", "prims": []}],
        });
        let arq = super::salvar_blocos_em(&dir, &payload.to_string()).expect("salvar");
        assert!(arq.is_file());
        let carregado = super::carregar_blocos_em(&dir);
        assert_eq!(carregado["data"]["blocos"][0]["nome"], "PR_I");
        let invalido = super::salvar_blocos_em(&dir, "{quebrado");
        assert!(invalido.is_err(), "JSON invalido rejeitado");
        let _ = std::fs::remove_dir_all(&dir);
    }
}

#[tauri::command(rename_all = "camelCase")]
pub async fn eproject_mcp_stdio(
    command: String,
    args: Option<Vec<String>>,
    env: Option<std::collections::HashMap<String, String>>,
    messages: String,
    timeout_ms: Option<u64>,
) -> serde_json::Value {
    fora_da_janela(
        move || {
            use std::io::{BufRead, BufReader, Write};
            use std::process::{Command, Stdio};
            use std::sync::mpsc;
            use std::time::{Duration, Instant};

            let cmd_txt = command.trim().to_string();
            if cmd_txt.is_empty() {
                return serde_json::json!({"ok": false, "error": "Comando MCP vazio."});
            }
            let args_vec = args.unwrap_or_default();
            let env_map = env.unwrap_or_default();
            let linhas: Vec<String> = messages
                .lines()
                .map(|l| l.trim().to_string())
                .filter(|l| !l.is_empty())
                .collect();
            if linhas.is_empty() {
                return serde_json::json!({"ok": false, "error": "Sem mensagens MCP."});
            }
            let esperados = linhas
                .iter()
                .filter(|l| {
                    serde_json::from_str::<serde_json::Value>(l)
                        .map(|v| v.get("id").is_some() && v.get("method").is_some())
                        .unwrap_or(false)
                })
                .count();
            let timeout = Duration::from_millis(timeout_ms.unwrap_or(120000).clamp(5000, 300000));

            let montar = |via_shell: bool| -> Command {
                if via_shell {
                    let mut c = Command::new("cmd");
                    c.arg("/C").arg(&cmd_txt);
                    for a in &args_vec {
                        c.arg(a);
                    }
                    c
                } else {
                    let mut c = Command::new(&cmd_txt);
                    c.args(&args_vec);
                    c
                }
            };
            let preparar = |mut c: Command| -> Result<std::process::Child, std::io::Error> {
                c.stdin(Stdio::piped())
                    .stdout(Stdio::piped())
                    .stderr(Stdio::piped());
                for (k, v) in &env_map {
                    c.env(k, v);
                }
                c.spawn()
            };
            let mut child = match preparar(montar(false))
                .or_else(|e| if cfg!(windows) { preparar(montar(true)) } else { Err(e) })
            {
                Ok(c) => c,
                Err(e) => return serde_json::json!({"ok": false, "error": format!("spawn: {e}")}),
            };
            let Some(mut stdin) = child.stdin.take() else {
                let _ = child.kill();
                return serde_json::json!({"ok": false, "error": "stdin indisponivel."});
            };
            for l in &linhas {
                let _ = writeln!(stdin, "{l}");
            }
            let _ = stdin.flush();

            let (tx, rx) = mpsc::channel::<String>();
            if let Some(out) = child.stdout.take() {
                std::thread::spawn(move || {
                    let mut rd = BufReader::new(out);
                    let mut buf = String::new();
                    while rd.read_line(&mut buf).unwrap_or(0) > 0 {
                        let linha = buf.trim().to_string();
                        if !linha.is_empty() {
                            let _ = tx.send(linha);
                        }
                        buf.clear();
                    }
                });
            }
            let err_handle = child.stderr.take().map(|err| {
                std::thread::spawn(move || {
                    let mut s = String::new();
                    let mut rd = BufReader::new(err);
                    let mut b = String::new();
                    while rd.read_line(&mut b).unwrap_or(0) > 0 {
                        if s.len() < 4000 {
                            s.push_str(&b);
                        }
                        b.clear();
                    }
                    s
                })
            });

            let mut recebidas: Vec<String> = Vec::new();
            let mut com_id = 0usize;
            let inicio = Instant::now();
            loop {
                let restante = timeout.saturating_sub(inicio.elapsed());
                if restante.is_zero() {
                    break;
                }
                match rx.recv_timeout(restante.min(Duration::from_millis(200))) {
                    Ok(linha) => {
                        if serde_json::from_str::<serde_json::Value>(&linha)
                            .map(|v| v.get("id").is_some())
                            .unwrap_or(false)
                        {
                            com_id += 1;
                        }
                        recebidas.push(linha);
                        if esperados > 0 && com_id >= esperados {
                            break;
                        }
                    }
                    Err(mpsc::RecvTimeoutError::Timeout) => {
                        if let Ok(Some(_)) = child.try_wait() {
                            while let Ok(linha) = rx.recv_timeout(Duration::from_millis(80)) {
                                if serde_json::from_str::<serde_json::Value>(&linha)
                                    .map(|v| v.get("id").is_some())
                                    .unwrap_or(false)
                                {
                                    com_id += 1;
                                }
                                recebidas.push(linha);
                            }
                            break;
                        }
                    }
                    Err(mpsc::RecvTimeoutError::Disconnected) => break,
                }
            }
            let _ = child.kill();
            let _ = child.wait();
            drop(stdin);
            let stderr = err_handle.map(|h| h.join().unwrap_or_default()).unwrap_or_default();
            let timed_out = esperados > 0 && com_id < esperados;
            serde_json::json!({
                "ok": true,
                "lines": recebidas,
                "stderr": stderr,
                "timedOut": timed_out,
            })
        },
        |error| serde_json::json!({"ok": false, "error": error}),
    )
    .await
}

#[tauri::command(rename_all = "camelCase")]
pub async fn eproject_cad_probe(path: String) -> serde_json::Value {
    fora_da_janela(
        move || {
            let p = path.trim();
            if p.is_empty() {
                return serde_json::json!({"ok": false, "error": "Caminho vazio."});
            }
            let path_obj = std::path::Path::new(p);
            if !path_obj.is_file() {
                return serde_json::json!({"ok": false, "error": "Arquivo nao encontrado."});
            }
            let t0 = std::time::Instant::now();
            match neogrid_cad::CadSnapshot::read_file(path_obj) {
                Ok(snap) => {
                    let mut v = serde_json::to_value(snap.summary()).unwrap_or_else(|_| serde_json::json!({}));
                    if let Some(obj) = v.as_object_mut() {
                        obj.insert("ok".into(), serde_json::Value::Bool(true));
                        obj.insert("path".into(), serde_json::Value::String(p.to_string()));
                        obj.insert("ms".into(), serde_json::json!(t0.elapsed().as_millis() as u64));
                    }
                    v
                }
                Err(e) => serde_json::json!({"ok": false, "error": e.to_string()}),
            }
        },
        |error| serde_json::json!({"ok": false, "error": error}),
    )
    .await
}

fn encontrar_cadcraft_cli() -> Option<std::path::PathBuf> {
    if let Ok(p) = std::env::var("CADCRAFT_CLI") {
        let pb = std::path::PathBuf::from(p);
        if pb.is_file() { return Some(pb); }
    }
    if let Ok(home) = std::env::var("USERPROFILE") {
        for rel in [
            r"Documents\cadcraft\target\debug\cadcraft-cli.exe",
            r"Documents\cadcraft\target\release\cadcraft-cli.exe",
            r"Documents\cadcraft\target\debug\cadcraft-cli",
            r"Documents\cadcraft\target\release\cadcraft-cli",
        ] {
            let pb = std::path::PathBuf::from(&home).join(rel);
            if pb.is_file() { return Some(pb); }
        }
    }
    None
}

#[tauri::command(rename_all = "camelCase")]
pub async fn eproject_verificar_export(dxf: String) -> serde_json::Value {
    fora_da_janela(
        move || {
            if dxf.trim().is_empty() {
                return serde_json::json!({"ok": false, "error": "DXF vazio."});
            }
            let dir = std::env::temp_dir();
            let nanos = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_nanos())
                .unwrap_or(0);
            let base = format!("neogrid_verif_{}_{}", std::process::id(), nanos);
            let dxf_path = dir.join(format!("{base}.dxf"));
            let png_path = dir.join(format!("{base}.png"));
            let resultado = (|| -> Result<serde_json::Value, String> {
                std::fs::write(&dxf_path, dxf.as_bytes()).map_err(|e| format!("write dxf: {e}"))?;
                let snap = neogrid_cad::CadSnapshot::read_file(&dxf_path).map_err(|e| format!("cad read: {e}"))?;
                let resumo = serde_json::to_value(snap.summary()).map_err(|e| format!("summary: {e}"))?;
                let mut png_base64 = serde_json::Value::Null;
                let mut via = "neogrid-cad";
                if let Some(cli) = encontrar_cadcraft_cli() {
                    let saida = std::process::Command::new(&cli)
                        .arg("convert")
                        .arg(&dxf_path)
                        .arg(&png_path)
                        .output()
                        .map_err(|e| format!("cadcraft: {e}"))?;
                    if saida.status.success() && png_path.is_file() {
                        let bytes = std::fs::read(&png_path).map_err(|e| format!("png: {e}"))?;
                        png_base64 = serde_json::Value::String(b64_encode(&bytes));
                        via = "cadcraft";
                    }
                }
                Ok(serde_json::json!({
                    "ok": true,
                    "resumo": resumo,
                    "pngBase64": png_base64,
                    "pngMime": "image/png",
                    "via": via,
                }))
            })();
            let _ = std::fs::remove_file(&dxf_path);
            let _ = std::fs::remove_file(&png_path);
            resultado.unwrap_or_else(|error| serde_json::json!({"ok": false, "error": error}))
        },
        |error| serde_json::json!({"ok": false, "error": error}),
    )
    .await
}

#[tauri::command(rename_all = "camelCase")]
pub fn eproject_calcular(payload: String) -> serde_json::Value {
    let valor: serde_json::Value = match serde_json::from_str(&payload) {
        Ok(v) => v,
        Err(e) => return serde_json::json!({"ok": false, "error": format!("JSON invalido: {e}")}),
    };
    let modo = valor.get("modo").and_then(|v| v.as_str()).unwrap_or("rede").to_lowercase();
    let resultado = if modo == "salvo" {
        let conteudo = valor.get("conteudo").and_then(|v| v.as_str()).unwrap_or("").to_string();
        neogrid_calculo::recalcular_salvo(&conteudo)
    } else {
        neogrid_calculo::calcular_rede_payload(&valor)
    };
    match resultado {
        Ok(r) => r,
        Err(e) => serde_json::json!({"ok": false, "error": e}),
    }
}
