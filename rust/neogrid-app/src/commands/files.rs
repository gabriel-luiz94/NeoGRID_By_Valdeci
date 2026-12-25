//! Submodulo de commands (ver `commands/mod.rs`).

use super::*;


#[tauri::command(rename_all = "camelCase")]
pub fn file_save(
    title: Option<String>,
    default_name: Option<String>,
    filters: Option<Vec<(String, Vec<String>)>>,
    content: Option<String>,
) -> serde_json::Value {
    let suggested = sanitize_name(default_name.as_deref().unwrap_or("exportacao.txt"), "exportacao.txt");
    let mut documents = document_dir();
    documents.push(suggested);
    let mut dialog = rfd::FileDialog::new()
        .set_title(title.as_deref().unwrap_or("Salvar arquivo"))
        .set_file_name(documents.to_string_lossy().as_ref());
    if let Some(list) = filters.as_ref() {
        for (name, exts) in list {
            dialog = dialog.add_filter(name, &exts.iter().map(|s| s.as_str()).collect::<Vec<_>>());
        }
    } else {
        dialog = dialog.add_filter("Todos os arquivos", &["*"]);
    }
    match dialog.save_file() {
        None => serde_json::json!({"saved": false}),
        Some(path) => (|| -> Result<serde_json::Value, String> {
            std::fs::write(&path, content.as_deref().unwrap_or("")).map_err(|e| format!("write: {e}"))?;
            Ok(serde_json::json!({"saved": true, "path": path.to_string_lossy()}))
        })()
        .unwrap_or_else(|error| serde_json::json!({"saved": false, "error": error})),
    }
}

#[tauri::command(rename_all = "camelCase")]
pub fn file_reveal(path: Option<String>) -> bool {
    if let Some(p) = path {
        if !p.is_empty() {
            #[cfg(windows)]
            {
                let _ = std::process::Command::new("explorer")
                    .arg("/select,")
                    .arg(&p)
                    .spawn();
            }
            #[cfg(not(windows))]
            {
                let _ = std::process::Command::new("xdg-open")
                    .arg(std::path::Path::new(&p).parent().unwrap_or(std::path::Path::new(&p)))
                    .spawn();
            }
        }
    }
    true
}

#[tauri::command(rename_all = "camelCase")]
pub fn app_open_external(url: Option<String>) -> bool {
    match url {
        Some(u) if u.starts_with("http://") || u.starts_with("https://") => {
            #[cfg(windows)]
            {
                let _ = std::process::Command::new("cmd").args(["/C", "start", "", &u]).spawn();
            }
            #[cfg(not(windows))]
            {
                let _ = std::process::Command::new("xdg-open").arg(&u).spawn();
            }
            true
        }
        _ => false,
    }
}

#[tauri::command(rename_all = "camelCase")]
pub fn app_info(app: tauri::AppHandle) -> serde_json::Value {
    let package = app.package_info();
    serde_json::json!({
        "name": package.name,
        "version": package.version.to_string(),
        "platform": std::env::consts::OS,
        "arch": std::env::consts::ARCH,
        "userData": app.path().app_data_dir().ok().map(|p| p.to_string_lossy().to_string()).unwrap_or_default(),
        "packaged": true,
    })
}


// ---- AtualizaÃ§Ã£o automÃ¡tica (GitHub Releases) ----

#[tauri::command(rename_all = "camelCase")]
pub async fn update_check(app: tauri::AppHandle) -> serde_json::Value {
    let current = app.package_info().version.to_string();
    let fallback = current.clone();
    let mut value = fora_da_janela(
        move || crate::updater::check(&current),
        move |error| crate::updater::failure(&fallback, &error),
    )
    .await;
    if let Some(map) = value.as_object_mut() {
        // Contexto local (caminho do exe, se Ã© a cÃ³pia instalada).
        for (key, item) in crate::updater::context() {
            map.insert(key, item);
        }
    }
    value
}

#[tauri::command(rename_all = "camelCase")]
pub async fn update_install(app: tauri::AppHandle) -> serde_json::Value {
    let current = app.package_info().version.to_string();
    let worker = app.clone();
    let result = fora_da_janela(
        move || crate::updater::install(&worker, &current),
        |error| Err::<PathBuf, String>(error),
    )
    .await;
    let installer = match result {
        Ok(path) => path,
        Err(error) => return serde_json::json!({"ok": false, "error": error}),
    };
    if let Err(error) = crate::updater::launch(&installer) {
        return serde_json::json!({"ok": false, "error": error});
    }
    // O instalador sÃ³ consegue trocar o .exe depois que este processo sair.
    let handle = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(800));
        handle.exit(0);
    });
    serde_json::json!({"ok": true, "path": installer.to_string_lossy()})
}

#[tauri::command(rename_all = "camelCase")]
pub fn window_overlay_theme(window: tauri::Window, theme: Option<serde_json::Value>) -> bool {
    // No Windows o overlay usa as cores do sistema; aplica o estilo e ignora
    // as cores (desvio documentado do Electron, que tinge a barra).
    let _ = theme;
    window
        .set_title_bar_style(tauri::TitleBarStyle::Overlay)
        .is_ok()
}

