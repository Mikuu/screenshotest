use std::fs;
use std::io::Cursor;
use std::path::{Path, PathBuf};

use base64::engine::general_purpose::STANDARD;
use base64::Engine;
use image::{DynamicImage, ImageFormat, RgbaImage};
use serde::{Deserialize, Serialize};

const MAX_FILES_PER_STEP: u32 = 500;
const THUMB_WIDTH: u32 = 200;
const THUMB_HEIGHT: u32 = 150;

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct SavedScreenshot {
    pub file_name: String,
    pub index: u32,
    pub relative_path: String,
    pub width: u32,
    pub height: u32,
    pub thumb_data_url: String,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ShotInfo {
    pub name: String,
    pub index: u32,
    pub path: String,
}

#[derive(Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct StepRef {
    pub no: String,
    pub count: u32,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct StepThumb {
    pub no: String,
    pub thumb_data_url: Option<String>,
}

pub fn sanitize_part(value: &str) -> String {
    let cleaned: String = value
        .trim()
        .chars()
        .map(|character| match character {
            '\\' | '/' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '_',
            other => other,
        })
        .collect();
    let cleaned = cleaned.trim().to_string();
    if cleaned.is_empty() {
        "unknown".to_string()
    } else {
        cleaned
    }
}

fn next_index(
    directory: &Path,
    test_id: &str,
    step_no: &str,
    start_index: u32,
) -> Result<u32, String> {
    let start = start_index.saturating_add(1).max(1);
    for index in start..start.saturating_add(MAX_FILES_PER_STEP) {
        let file_name = format!("TC_{test_id}_{step_no}_{index}.png");
        if !directory.join(file_name).exists() {
            return Ok(index);
        }
    }
    Err("同一步骤的文件过多，请检查目录内容".to_string())
}

fn encode_png(rgba: &[u8], width: u32, height: u32) -> Result<Vec<u8>, String> {
    let image = rgba_image(rgba, width, height)?;
    let mut cursor = Cursor::new(Vec::new());
    DynamicImage::ImageRgba8(image)
        .write_to(&mut cursor, ImageFormat::Png)
        .map_err(|error| format!("PNG 编码失败：{error}"))?;
    Ok(cursor.into_inner())
}

fn rgba_image(rgba: &[u8], width: u32, height: u32) -> Result<RgbaImage, String> {
    if width == 0 || height == 0 {
        return Err("剪贴板图片尺寸无效".to_string());
    }
    let expected = width as usize * height as usize * 4;
    if rgba.len() < expected {
        return Err("剪贴板图片数据不完整".to_string());
    }
    RgbaImage::from_raw(width, height, rgba[..expected].to_vec())
        .ok_or_else(|| "剪贴板图片数据无法解析".to_string())
}

pub fn make_thumb_data_url(rgba: &[u8], width: u32, height: u32) -> Result<String, String> {
    let image = rgba_image(rgba, width, height)?;
    dynamic_thumb_data_url(&DynamicImage::ImageRgba8(image))
}

fn dynamic_thumb_data_url(image: &DynamicImage) -> Result<String, String> {
    let thumbnail = image.thumbnail(THUMB_WIDTH, THUMB_HEIGHT);
    let mut cursor = Cursor::new(Vec::new());
    thumbnail
        .write_to(&mut cursor, ImageFormat::Png)
        .map_err(|error| format!("缩略图编码失败：{error}"))?;
    Ok(format!(
        "data:image/png;base64,{}",
        STANDARD.encode(cursor.into_inner())
    ))
}

pub fn save_rgba_png(
    root: &Path,
    test_id: &str,
    step_no: &str,
    start_index: u32,
    rgba: &[u8],
    width: u32,
    height: u32,
) -> Result<SavedScreenshot, String> {
    let test_id = sanitize_part(test_id);
    let step_no = sanitize_part(step_no);
    let directory = root.join(&test_id);
    fs::create_dir_all(&directory).map_err(|error| format!("无法创建截图目录：{error}"))?;

    let index = next_index(&directory, &test_id, &step_no, start_index)?;
    let file_name = format!("TC_{test_id}_{step_no}_{index}.png");
    let path = directory.join(&file_name);
    let png = encode_png(rgba, width, height)?;
    fs::write(&path, png).map_err(|error| format!("无法写入截图文件：{error}"))?;

    let thumb_data_url = make_thumb_data_url(rgba, width, height)?;

    Ok(SavedScreenshot {
        file_name: file_name.clone(),
        index,
        relative_path: format!("{test_id}/{file_name}"),
        width,
        height,
        thumb_data_url,
    })
}

pub fn list_shots(root: &Path, test_id: &str, step_no: &str) -> Result<Vec<ShotInfo>, String> {
    let test_id = sanitize_part(test_id);
    let step_no = sanitize_part(step_no);
    let directory = root.join(&test_id);
    if !directory.is_dir() {
        return Ok(Vec::new());
    }

    let prefix = format!("TC_{test_id}_{step_no}_");
    let mut shots = Vec::new();

    for entry in fs::read_dir(&directory).map_err(|error| format!("无法读取截图目录：{error}"))?
    {
        let entry = entry.map_err(|error| format!("无法读取截图目录：{error}"))?;
        let name = entry.file_name().to_string_lossy().to_string();
        if !name.starts_with(&prefix) || !name.ends_with(".png") {
            continue;
        }
        let middle = &name[prefix.len()..name.len() - 4];
        if middle.is_empty() || !middle.chars().all(|character| character.is_ascii_digit()) {
            continue;
        }
        let Ok(index) = middle.parse::<u32>() else {
            continue;
        };
        shots.push(ShotInfo {
            name,
            index,
            path: entry.path().to_string_lossy().to_string(),
        });
    }

    shots.sort_by_key(|shot| shot.index);
    Ok(shots)
}

fn capture_clipboard() -> Result<(Vec<u8>, u32, u32), String> {
    let mut clipboard =
        arboard::Clipboard::new().map_err(|error| format!("无法访问剪贴板：{error}"))?;
    let image = clipboard.get_image().map_err(|error| match error {
        arboard::Error::ContentNotAvailable => {
            "剪贴板里没有图片。请先截图（macOS ⌘⇧4，Windows Win+Shift+S）".to_string()
        }
        other => format!("读取剪贴板图片失败：{other}"),
    })?;
    Ok((
        image.bytes.into_owned(),
        image.width as u32,
        image.height as u32,
    ))
}

#[tauri::command]
pub async fn save_clipboard_screenshot(
    root: String,
    test_id: String,
    step_no: String,
    start_index: u32,
) -> Result<SavedScreenshot, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let root_path = PathBuf::from(&root);
        if !root_path.is_dir() {
            return Err("根目录不存在或已被移动，请重新选择".to_string());
        }
        let (bytes, width, height) = capture_clipboard()?;
        save_rgba_png(
            &root_path,
            &test_id,
            &step_no,
            start_index,
            &bytes,
            width,
            height,
        )
    })
    .await
    .map_err(|error| format!("保存任务失败：{error}"))?
}

#[tauri::command]
pub async fn list_step_shots(
    root: String,
    test_id: String,
    step_no: String,
) -> Result<Vec<ShotInfo>, String> {
    tauri::async_runtime::spawn_blocking(move || list_shots(Path::new(&root), &test_id, &step_no))
        .await
        .map_err(|error| format!("读取截图列表失败：{error}"))?
}

#[tauri::command]
pub async fn read_shot_data_url(path: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let path = PathBuf::from(&path);
        let is_png = path
            .extension()
            .and_then(|extension| extension.to_str())
            .map(|extension| extension.eq_ignore_ascii_case("png"))
            .unwrap_or(false);
        if !is_png {
            return Err("不是 PNG 截图文件".to_string());
        }
        let bytes =
            fs::read(&path).map_err(|error| format!("截图文件不存在或无法读取：{error}"))?;
        if !bytes.starts_with(&[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A]) {
            return Err("截图文件不是有效的 PNG".to_string());
        }
        Ok(format!("data:image/png;base64,{}", STANDARD.encode(bytes)))
    })
    .await
    .map_err(|error| format!("读取截图失败：{error}"))?
}

#[tauri::command]
pub async fn load_case_thumbs(
    root: String,
    test_id: String,
    steps: Vec<StepRef>,
) -> Vec<StepThumb> {
    tauri::async_runtime::spawn_blocking(move || {
        let test_id = sanitize_part(&test_id);
        let directory = PathBuf::from(&root).join(&test_id);
        steps
            .into_iter()
            .map(|step| {
                let thumb_data_url = if step.count == 0 {
                    None
                } else {
                    let step_no = sanitize_part(&step.no);
                    let path = directory.join(format!("TC_{test_id}_{step_no}_{}.png", step.count));
                    fs::read(path)
                        .ok()
                        .and_then(|bytes| image::load_from_memory(&bytes).ok())
                        .and_then(|image| dynamic_thumb_data_url(&image).ok())
                };
                StepThumb {
                    no: step.no,
                    thumb_data_url,
                }
            })
            .collect()
    })
    .await
    .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn red_rgba() -> Vec<u8> {
        [255, 0, 0, 255].repeat(4)
    }

    #[test]
    fn first_save_uses_index_one_and_png_name() {
        let dir = tempfile::tempdir().unwrap();
        let shot = save_rgba_png(dir.path(), "336906", "2", 0, &red_rgba(), 2, 2).unwrap();
        assert_eq!(shot.file_name, "TC_336906_2_1.png");
        assert_eq!(shot.index, 1);
        assert!(dir.path().join("336906").join("TC_336906_2_1.png").exists());
        assert!(shot.thumb_data_url.starts_with("data:image/png;base64,"));
    }

    #[test]
    fn existing_files_are_skipped_not_overwritten() {
        let dir = tempfile::tempdir().unwrap();
        save_rgba_png(dir.path(), "9", "1", 0, &red_rgba(), 2, 2).unwrap();
        let second = save_rgba_png(dir.path(), "9", "1", 0, &red_rgba(), 2, 2).unwrap();
        let third = save_rgba_png(dir.path(), "9", "1", 2, &red_rgba(), 2, 2).unwrap();
        assert_eq!(second.index, 2);
        assert_eq!(third.index, 3);
    }

    #[test]
    fn prefers_start_index_then_moves_forward() {
        let dir = tempfile::tempdir().unwrap();
        let shot = save_rgba_png(dir.path(), "9", "1", 7, &red_rgba(), 2, 2).unwrap();
        assert_eq!(shot.index, 8);
    }

    #[test]
    fn sanitizes_illegal_characters() {
        assert_eq!(sanitize_part("a/b:c*?\"<>|"), "a_b_c______");
        assert_eq!(sanitize_part("   "), "unknown");
    }

    #[test]
    #[ignore]
    fn reads_clipboard_image_smoke() {
        let (bytes, width, height) =
            capture_clipboard().expect("clipboard should contain an image");
        assert!(width > 0 && height > 0);
        let dir = tempfile::tempdir().unwrap();
        let shot = save_rgba_png(dir.path(), "clip", "1", 0, &bytes, width, height).unwrap();
        assert_eq!(shot.index, 1);
        assert!(dir.path().join("clip").join(shot.file_name).exists());
    }

    #[test]
    fn lists_only_matching_pngs_sorted() {
        let dir = tempfile::tempdir().unwrap();
        save_rgba_png(dir.path(), "9", "1", 0, &red_rgba(), 2, 2).unwrap();
        save_rgba_png(dir.path(), "9", "1", 0, &red_rgba(), 2, 2).unwrap();
        fs::write(dir.path().join("9").join("other.png"), b"x").unwrap();
        let shots = list_shots(dir.path(), "9", "1").unwrap();
        assert_eq!(
            shots
                .iter()
                .map(|shot| shot.name.as_str())
                .collect::<Vec<_>>(),
            ["TC_9_1_1.png", "TC_9_1_2.png"]
        );
    }
}
