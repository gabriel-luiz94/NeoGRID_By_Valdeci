//! Submodulo de commands (ver `commands/mod.rs`).

use super::*;


// ---- banco de trabalho: configuração do projeto e cache de ruas ----
// Fica separado da base mensal: regenerar a base não apaga o trabalho do usuário.

#[derive(Default)]
pub struct WsState(pub Mutex<Option<rusqlite::Connection>>);

fn with_workspace<T>(
    app: &tauri::AppHandle,
    state: &WsState,
    action: impl FnOnce(&rusqlite::Connection) -> rusqlite::Result<T>,
) -> Result<T, String> {
    let mut guard = state.0.lock().map_err(|e| format!("lock: {e}"))?;
    if guard.is_none() {
        let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let conn = rusqlite::Connection::open(dir.join("workspace.sqlite")).map_err(|e| e.to_string())?;
        conn.execute_batch(
            "PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;
             CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL);",
        )
        .map_err(|e| e.to_string())?;
        *guard = Some(conn);
    }
    action(guard.as_ref().expect("conexão aberta acima")).map_err(|e| e.to_string())
}

#[tauri::command(rename_all = "camelCase")]
pub async fn ws_get(app: tauri::AppHandle, key: String) -> Result<Option<String>, String> {
    use rusqlite::OptionalExtension as _;
    fora_da_janela(
        move || {
            with_workspace(&app, &app.state::<WsState>(), |conn| {
                conn.query_row("SELECT v FROM kv WHERE k = ?", [&key], |r| r.get(0)).optional()
            })
        },
        Err,
    )
    .await
}

#[tauri::command(rename_all = "camelCase")]
pub async fn ws_put(app: tauri::AppHandle, key: String, value: String) -> Result<bool, String> {
    fora_da_janela(
        move || {
            with_workspace(&app, &app.state::<WsState>(), |conn| {
                conn.execute("INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)", [&key, &value]).map(|_| true)
            })
        },
        Err,
    )
    .await
}

#[tauri::command(rename_all = "camelCase")]
pub async fn ws_delete_prefix(app: tauri::AppHandle, prefix: String) -> Result<usize, String> {
    fora_da_janela(
        move || {
            with_workspace(&app, &app.state::<WsState>(), |conn| {
                conn.execute("DELETE FROM kv WHERE substr(k, 1, length(?1)) = ?1", [&prefix])
            })
        },
        Err,
    )
    .await
}

#[tauri::command(rename_all = "camelCase")]
pub async fn ws_stats(app: tauri::AppHandle, prefix: String) -> Result<serde_json::Value, String> {
    fora_da_janela(
        move || {
            with_workspace(&app, &app.state::<WsState>(), |conn| {
                conn.query_row(
                    "SELECT count(*), coalesce(sum(length(v)), 0) FROM kv WHERE substr(k, 1, length(?1)) = ?1",
                    [&prefix],
                    |r| Ok(serde_json::json!({"n": r.get::<_, i64>(0)?, "bytes": r.get::<_, i64>(1)?})),
                )
            })
        },
        Err,
    )
    .await
}

