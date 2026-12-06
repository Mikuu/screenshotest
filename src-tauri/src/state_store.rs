use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tauri::Manager;

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct PersistedState {
    pub version: u32,
    pub root_dir: Option<String>,
    pub source_file: Option<String>,
    pub page_size: u32,
    pub counts: HashMap<String, u32>,
    pub open_cases: Vec<String>,
}

impl Default for PersistedState {
    fn default() -> Self {
        Self {
            version: 1,
            root_dir: None,
            source_file: None,
            page_size: 20,
            counts: HashMap::new(),
            open_cases: Vec::new(),
        }
    }
}

pub fn read_state_file(path: &Path) -> PersistedState {
    let Ok(text) = fs::read_to_string(path) else {
        return PersistedState::default();
    };
    match serde_json::from_str::<PersistedState>(&text) {
        Ok(state) => state,
        Err(_) => {
            let stamp = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map(|duration| duration.as_millis())
                .unwrap_or(0);
            let backup = path.with_file_name(format!("state.corrupt-{stamp}.json"));
            let _ = fs::rename(path, backup);
            PersistedState::default()
        }
    }
}

pub fn write_state_file(path: &Path, state: &PersistedState) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| format!("无法创建状态目录：{error}"))?;
    }
    let temporary = path.with_file_name("state.json.tmp");
    let text =
        serde_json::to_string_pretty(state).map_err(|error| format!("无法序列化状态：{error}"))?;
    fs::write(&temporary, text).map_err(|error| format!("无法写入状态文件：{error}"))?;
    fs::rename(&temporary, path).map_err(|error| format!("无法保存状态文件：{error}"))
}

fn state_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let app_data = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("无法定位应用数据目录：{error}"))?;
    let exe_dir = std::env::current_exe()
        .ok()
        .and_then(|path| path.parent().map(|parent| parent.to_path_buf()));
    Ok(match exe_dir {
        Some(directory) => state_path_for(&directory, &app_data),
        None => app_data.join("state.json"),
    })
}

fn state_path_for(exe_dir: &Path, app_data_dir: &Path) -> PathBuf {
    if exe_dir.join("portable.txt").is_file() {
        exe_dir.join("data").join("state.json")
    } else {
        app_data_dir.join("state.json")
    }
}

#[tauri::command]
pub fn load_state(app: tauri::AppHandle) -> Result<PersistedState, String> {
    Ok(read_state_file(&state_path(&app)?))
}

#[tauri::command]
pub fn save_state(app: tauri::AppHandle, state: PersistedState) -> Result<(), String> {
    write_state_file(&state_path(&app)?, &state)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_state() -> PersistedState {
        PersistedState {
            version: 1,
            root_dir: Some("/tmp/shots".into()),
            source_file: Some("/tmp/Testing.xlsx".into()),
            page_size: 50,
            counts: HashMap::from([("336906::2".to_string(), 3)]),
            open_cases: vec!["336906".into()],
        }
    }

    #[test]
    fn write_then_read_roundtrip() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("state.json");
        let state = sample_state();
        write_state_file(&path, &state).unwrap();
        assert_eq!(read_state_file(&path), state);
    }

    #[test]
    fn corrupt_state_is_backed_up_and_defaulted() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("state.json");
        fs::write(&path, "{not json").unwrap();
        let state = read_state_file(&path);
        assert_eq!(state, PersistedState::default());
        let backups = fs::read_dir(dir.path())
            .unwrap()
            .flatten()
            .filter(|entry| {
                entry
                    .file_name()
                    .to_string_lossy()
                    .starts_with("state.corrupt-")
            })
            .count();
        assert_eq!(backups, 1);
    }

    #[test]
    fn portable_marker_moves_state_next_to_exe() {
        let dir = tempfile::tempdir().unwrap();
        let exe_dir = dir.path().join("app");
        let app_data = dir.path().join("appdata");
        fs::create_dir_all(&exe_dir).unwrap();

        assert_eq!(
            state_path_for(&exe_dir, &app_data),
            app_data.join("state.json")
        );

        fs::write(exe_dir.join("portable.txt"), "portable").unwrap();
        assert_eq!(
            state_path_for(&exe_dir, &app_data),
            exe_dir.join("data").join("state.json")
        );
    }

    #[test]
    fn missing_file_returns_default() {
        let dir = tempfile::tempdir().unwrap();
        assert_eq!(
            read_state_file(&dir.path().join("state.json")),
            PersistedState::default()
        );
    }
}

#[tauri::command]
pub fn log_client_status(app: tauri::AppHandle, status: String) -> Result<(), String> {
    use std::io::Write;

    let state_file = state_path(&app)?;
    let directory = state_file
        .parent()
        .ok_or_else(|| "无法定位状态目录".to_string())?;
    fs::create_dir_all(directory).map_err(|error| format!("无法创建日志目录：{error}"))?;
    let path = directory.join("client.log");

    if let Ok(metadata) = fs::metadata(&path) {
        if metadata.len() > 1_000_000 {
            let _ = fs::remove_file(&path);
        }
    }

    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_secs())
        .unwrap_or(0);
    let mut file = fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(&path)
        .map_err(|error| format!("无法写入客户端日志：{error}"))?;
    writeln!(file, "[{stamp}] {status}").map_err(|error| format!("无法写入客户端日志：{error}"))
}
