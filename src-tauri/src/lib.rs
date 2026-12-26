use serde::{Deserialize, Serialize};
use std::{fs, path::PathBuf};
use tauri::Manager;

const MAX_STATE_BYTES: usize = 2 * 1024 * 1024;

#[derive(Debug, Serialize, Deserialize)]
struct StateEnvelope {
    schema_version: u32,
    state: serde_json::Value,
}

fn state_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| format!("Could not locate app data folder: {e}"))?;
    fs::create_dir_all(&dir).map_err(|e| format!("Could not create app data folder: {e}"))?;
    Ok(dir.join("learning-state.json"))
}

#[tauri::command]
fn load_state(app: tauri::AppHandle) -> Result<Option<serde_json::Value>, String> {
    let path = state_path(&app)?;
    if !path.exists() { return Ok(None); }
    let bytes = fs::read(&path).map_err(|e| format!("Could not read saved progress: {e}"))?;
    if bytes.len() > MAX_STATE_BYTES { return Err("Saved progress is larger than the allowed limit".into()); }
    let envelope: StateEnvelope = serde_json::from_slice(&bytes).map_err(|_| "Saved progress is damaged or unsupported".to_string())?;
    if envelope.schema_version != 1 { return Err("Saved progress uses an unsupported version".into()); }
    Ok(Some(envelope.state))
}

#[tauri::command]
fn save_state(app: tauri::AppHandle, state: serde_json::Value) -> Result<(), String> {
    let encoded = serde_json::to_vec(&StateEnvelope { schema_version: 1, state }).map_err(|e| format!("Could not encode progress: {e}"))?;
    if encoded.len() > MAX_STATE_BYTES { return Err("Progress exceeds the allowed storage limit".into()); }
    let path = state_path(&app)?;
    let temporary = path.with_extension("json.tmp");
    fs::write(&temporary, encoded).map_err(|e| format!("Could not save progress: {e}"))?;
    fs::rename(&temporary, &path).map_err(|e| format!("Could not finish saving progress: {e}"))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![load_state, save_state])
        .run(tauri::generate_context!())
        .expect("error while running Little Phrasebook");
}
