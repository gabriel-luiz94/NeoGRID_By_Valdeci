//! Submodulo de commands (ver `commands/mod.rs`).

use super::*;


// ---- projetos/snapshots ----

/// Migra o snapshot salvo pelo app Electron (`%APPDATA%\NeoGrid\projects`)
/// para o diretório do app Tauri (`%APPDATA%\br.com.neogrid.desktop\projects`)
/// na primeira execução. Nunca sobrescreve dados já existentes; silencioso.
pub fn migrate_legacy_projects(app: &tauri::AppHandle) {
    let Ok((_, target_autosave, target_meta)) = project_paths(app) else {
        return;
    };
    if target_autosave.exists() {
        return; // já tem dados próprios
    }
    let Some(appdata) = std::env::var_os("APPDATA") else {
        return;
    };
    let legacy_dir = PathBuf::from(appdata).join("NeoGrid").join("projects");
    let legacy_autosave = legacy_dir.join("autosave.neogrid");
    if !legacy_autosave.is_file() {
        return;
    }
    match std::fs::copy(&legacy_autosave, &target_autosave) {
        Ok(bytes) => {
            let legacy_meta = legacy_dir.join("autosave.meta.json");
            if legacy_meta.is_file() {
                let _ = std::fs::copy(&legacy_meta, &target_meta);
            }
            if std::env::var_os("NEOGRID_VERBOSE").is_some() {
                eprintln!("[neogrid] snapshot do Electron migrado ({bytes} bytes)");
            }
        }
        Err(error) => {
            if std::env::var_os("NEOGRID_VERBOSE").is_some() {
                eprintln!("[neogrid] falha ao migrar snapshot do Electron: {error}");
            }
        }
    }
}

fn project_paths(app: &tauri::AppHandle) -> Result<(PathBuf, PathBuf, PathBuf), String> {    let mut dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("app-data: {e}"))?;
    dir.push("projects");
    std::fs::create_dir_all(&dir).map_err(|e| format!("mkdir: {e}"))?;
    let autosave = dir.join("autosave.neogrid");
    let meta = dir.join("autosave.meta.json");
    Ok((dir, autosave, meta))
}

fn file_stat(path: &PathBuf) -> serde_json::Value {
    match std::fs::metadata(path) {
        Ok(stat) => serde_json::json!({
            "exists": true,
            "size": stat.len(),
            "mtime": stat.modified().ok()
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0),
        }),
        Err(_) => serde_json::json!({"exists": false, "size": 0, "mtime": 0}),
    }
}

fn read_meta(meta_path: &PathBuf) -> serde_json::Value {
    std::fs::read_to_string(meta_path)
        .ok()
        .and_then(|raw| serde_json::from_str(&raw).ok())
        .filter(|v: &serde_json::Value| v.is_object())
        .unwrap_or(serde_json::Value::Null)
}

#[tauri::command(rename_all = "camelCase")]
pub fn project_status(app: tauri::AppHandle) -> serde_json::Value {
    match project_paths(&app) {
        Ok((dir, autosave, meta_path)) => serde_json::json!({
            "supported": true,
            "dir": dir.to_string_lossy(),
            "autosavePath": autosave.to_string_lossy(),
            "file": file_stat(&autosave),
            "meta": read_meta(&meta_path),
        }),
        Err(error) => serde_json::json!({"supported": false, "error": error}),
    }
}

fn atomic_write(target: &PathBuf, bytes: &[u8]) -> Result<(), String> {
    if let Some(parent) = target.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("mkdir: {e}"))?;
    }
    let tmp = target.with_extension(format!(
        "tmp-{}",
        std::process::id()
    ));
    std::fs::write(&tmp, bytes).map_err(|e| format!("write: {e}"))?;
    std::fs::rename(&tmp, target).map_err(|e| format!("rename: {e}"))?;
    Ok(())
}

#[tauri::command(rename_all = "camelCase")]
pub fn project_write_autosave(
    app: tauri::AppHandle,
    buffer_b64: String,
    meta: Option<serde_json::Value>,
) -> serde_json::Value {
    (|| -> Result<serde_json::Value, String> {
        let bytes = b64_decode(&buffer_b64)?;
        if bytes.is_empty() {
            return Err("Snapshot vazio.".to_string());
        }
        if bytes.len() > 1024 * 1024 * 1024 {
            return Err("Snapshot excede 1 GB.".to_string());
        }
        let (_, autosave, meta_path) = project_paths(&app)?;
        atomic_write(&autosave, &bytes)?;
        if let Some(meta) = meta.filter(|v| v.is_object()) {
            let mut obj = meta.as_object().cloned().unwrap_or_default();
            obj.insert("compressedBytes".to_string(), serde_json::json!(bytes.len()));
            std::fs::write(&meta_path, serde_json::to_string(&obj).unwrap_or_default())
                .map_err(|e| format!("meta: {e}"))?;
        }
        Ok(serde_json::json!({"saved": true, "path": autosave.to_string_lossy(), "bytes": bytes.len()}))
    })()
    .unwrap_or_else(|error| serde_json::json!({"saved": false, "error": error}))
}

#[tauri::command(rename_all = "camelCase")]
pub fn project_read_autosave(app: tauri::AppHandle) -> serde_json::Value {
    (|| -> Result<serde_json::Value, String> {
        let (_, autosave, meta_path) = project_paths(&app)?;
        let bytes = std::fs::read(&autosave).map_err(|_| "ENOENT".to_string())?;
        Ok(serde_json::json!({
            "found": true,
            "base64": b64_encode(&bytes),
            "meta": read_meta(&meta_path),
            "path": autosave.to_string_lossy(),
            "bytes": bytes.len(),
        }))
    })()
    .unwrap_or_else(|error| {
        if error == "ENOENT" {
            serde_json::json!({"found": false})
        } else {
            serde_json::json!({"found": false, "error": error})
        }
    })
}

#[tauri::command(rename_all = "camelCase")]
pub fn project_clear_autosave(app: tauri::AppHandle) -> serde_json::Value {
    (|| -> Result<(), String> {
        let (_, autosave, meta_path) = project_paths(&app)?;
        let _ = std::fs::remove_file(&autosave);
        let _ = std::fs::remove_file(&meta_path);
        Ok(())
    })()
    .map(|_| serde_json::json!({"cleared": true}))
    .unwrap_or_else(|error: String| serde_json::json!({"cleared": false, "error": error}))
}

#[tauri::command(rename_all = "camelCase")]
pub fn project_save_as(buffer_b64: String, suggested_name: Option<String>) -> serde_json::Value {
    let suggested = sanitize_name(suggested_name.as_deref().unwrap_or("neogrid_projeto.neogrid"), "neogrid_projeto.neogrid");
    let mut documents = document_dir();
    documents.push(suggested);
    let picked = rfd::FileDialog::new()
        .set_title("Salvar projeto NeoGrid")
        .set_file_name(documents.to_string_lossy().as_ref())
        .add_filter("Projeto NeoGrid", &["neogrid"])
        .add_filter("Todos os arquivos", &["*"])
        .save_file();
    match picked {
        None => serde_json::json!({"saved": false}),
        Some(path) => (|| -> Result<serde_json::Value, String> {
            let bytes = b64_decode(&buffer_b64)?;
            if bytes.is_empty() {
                return Err("Snapshot vazio.".to_string());
            }
            std::fs::write(&path, &bytes).map_err(|e| format!("write: {e}"))?;
            Ok(serde_json::json!({"saved": true, "path": path.to_string_lossy(), "bytes": bytes.len()}))
        })()
        .unwrap_or_else(|error| serde_json::json!({"saved": false, "error": error})),
    }
}

#[tauri::command(rename_all = "camelCase")]
pub fn project_open_file() -> serde_json::Value {
    let picked = rfd::FileDialog::new()
        .set_title("Abrir projeto NeoGrid")
        .add_filter("Projeto NeoGrid", &["neogrid"])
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

