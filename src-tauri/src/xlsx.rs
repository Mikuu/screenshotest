use std::path::Path;

use calamine::{open_workbook_auto, Data, Reader};
use serde::Serialize;

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TestSuite {
    pub sheet_name: String,
    pub cases: Vec<TestCase>,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TestCase {
    pub id: String,
    pub work_item: String,
    pub title: String,
    pub steps: Vec<TestStep>,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TestStep {
    pub no: String,
    pub action: String,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Column {
    Id,
    WorkItem,
    Step,
    Action,
    Title,
}

#[derive(Default)]
struct Columns {
    id: Option<usize>,
    work_item: Option<usize>,
    step: Option<usize>,
    action: Option<usize>,
    title: Option<usize>,
}

pub fn parse_workbook(path: &Path) -> Result<TestSuite, String> {
    if !path.is_file() {
        return Err("文件不存在，请重新选择 xlsx".to_string());
    }
    let mut workbook =
        open_workbook_auto(path).map_err(|error| format!("无法读取该文件：{error}"))?;
    let sheet_name = workbook
        .sheet_names()
        .first()
        .cloned()
        .ok_or_else(|| "xlsx 中没有工作表".to_string())?;
    let range = workbook
        .worksheet_range_at(0)
        .ok_or_else(|| "xlsx 中没有工作表".to_string())?
        .map_err(|error| format!("无法读取工作表：{error}"))?;

    let rows = range
        .rows()
        .map(|row| row.iter().map(cell_text).collect::<Vec<String>>())
        .collect::<Vec<Vec<String>>>();

    cases_from_rows(&sheet_name, rows)
}

pub fn cases_from_rows(sheet_name: &str, rows: Vec<Vec<String>>) -> Result<TestSuite, String> {
    if rows.is_empty() {
        return Err("xlsx 中没有数据".to_string());
    }

    let (header_row, columns) = detect_columns(&rows)?;
    let mut cases: Vec<TestCase> = Vec::new();
    let mut current: Option<TestCase> = None;

    for row in rows.iter().skip(header_row + 1) {
        let id = cell(row, columns.id);
        let step_no = cell(row, columns.step);
        let action = cell(row, columns.action);
        let title = cell(row, columns.title);
        let work_item = cell(row, columns.work_item);

        if id.is_empty() && step_no.is_empty() && action.is_empty() {
            continue;
        }

        if !id.is_empty() {
            let id = normalize_id(&id);
            let is_new = current.as_ref().map(|case| case.id != id).unwrap_or(true);
            if is_new {
                if let Some(previous) = current.take() {
                    cases.push(previous);
                }
                current = Some(TestCase {
                    id,
                    work_item,
                    title: if title.is_empty() {
                        "(无标题)".to_string()
                    } else {
                        title
                    },
                    steps: Vec::new(),
                });
            }
        }

        if let Some(case) = current.as_mut() {
            if !step_no.is_empty() || !action.is_empty() {
                let no = if step_no.is_empty() {
                    (case.steps.len() + 1).to_string()
                } else {
                    step_no
                };
                case.steps.push(TestStep { no, action });
            }
        }
    }

    if let Some(last) = current {
        cases.push(last);
    }

    if cases.is_empty() {
        return Err("没有找到测试用例，请对照 samples/Testing.xlsx 的格式检查".to_string());
    }

    Ok(TestSuite {
        sheet_name: sheet_name.to_string(),
        cases,
    })
}

fn cell(row: &[String], index: Option<usize>) -> String {
    index
        .and_then(|position| row.get(position))
        .map(|value| value.trim().to_string())
        .unwrap_or_default()
}

fn normalize(value: &str) -> String {
    value
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase()
}

fn header_column(header: &str) -> Option<Column> {
    match normalize(header).as_str() {
        "id" | "test id" | "case id" | "testcase id" => Some(Column::Id),
        "work item" | "workitem" | "type" => Some(Column::WorkItem),
        "test step" | "step" | "step no" | "step number" | "test step no" | "test step number" => {
            Some(Column::Step)
        }
        "step action" | "action" | "test action" | "test step action" | "step description" => {
            Some(Column::Action)
        }
        "title" | "test title" | "description" | "test description" => Some(Column::Title),
        _ => None,
    }
}

fn detect_columns(rows: &[Vec<String>]) -> Result<(usize, Columns), String> {
    for (row_index, row) in rows.iter().take(12).enumerate() {
        let mut columns = Columns::default();
        for (column_index, value) in row.iter().enumerate() {
            let Some(column) = header_column(value) else {
                continue;
            };
            let slot = match column {
                Column::Id => &mut columns.id,
                Column::WorkItem => &mut columns.work_item,
                Column::Step => &mut columns.step,
                Column::Action => &mut columns.action,
                Column::Title => &mut columns.title,
            };
            if slot.is_none() {
                *slot = Some(column_index);
            }
        }

        if columns.id.is_some() && (columns.step.is_some() || columns.action.is_some()) {
            return Ok((row_index, columns));
        }
    }

    Err("未识别到表头：需要包含 ID 与 Test Step 两列，请对照 samples/Testing.xlsx".to_string())
}

fn normalize_id(raw: &str) -> String {
    let trimmed = raw.trim();
    if let Some(stripped) = trimmed.strip_suffix(".0") {
        if !stripped.is_empty() && stripped.chars().all(|character| character.is_ascii_digit()) {
            return stripped.to_string();
        }
    }
    trimmed.to_string()
}

fn cell_text(cell: &Data) -> String {
    match cell {
        Data::Empty => String::new(),
        Data::String(value) => value.trim().to_string(),
        Data::Float(value) => {
            if value.fract() == 0.0 {
                format!("{}", *value as i64)
            } else {
                value.to_string()
            }
        }
        Data::Int(value) => value.to_string(),
        Data::Bool(value) => value.to_string(),
        Data::DateTime(value) => value.to_string(),
        Data::DateTimeIso(value) | Data::DurationIso(value) => value.trim().to_string(),
        Data::Error(value) => format!("#ERR:{value:?}"),
    }
}

#[tauri::command]
pub async fn import_xlsx(path: String) -> Result<TestSuite, String> {
    tauri::async_runtime::spawn_blocking(move || parse_workbook(Path::new(&path)))
        .await
        .map_err(|error| format!("导入任务失败：{error}"))?
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_path() -> std::path::PathBuf {
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../samples/Testing.xlsx")
    }

    #[test]
    fn parses_sample_workbook() {
        let path = sample_path();
        if !path.is_file() {
            eprintln!("samples/Testing.xlsx 不存在，跳过样例解析测试");
            return;
        }
        let suite = parse_workbook(&path).unwrap();
        assert_eq!(suite.cases.len(), 3);
        let ids: Vec<_> = suite.cases.iter().map(|case| case.id.as_str()).collect();
        assert_eq!(ids, ["336906", "336907", "336908"]);
        assert_eq!(
            suite
                .cases
                .iter()
                .map(|case| case.steps.len())
                .collect::<Vec<_>>(),
            [3, 4, 3]
        );
        assert_eq!(suite.cases[0].steps[0].no, "1");
        assert_eq!(suite.cases[0].steps[0].action, "Log in to Admin Center");
        assert!(suite.cases[0].title.starts_with("Feature 332610"));
    }

    #[test]
    fn detects_header_aliases_and_blank_rows() {
        let rows = vec![
            vec![
                "Test ID".into(),
                "Type".into(),
                "Test Title".into(),
                "Step No".into(),
                "Action".into(),
            ],
            vec![
                "9".into(),
                "Test Case".into(),
                "Demo".into(),
                "".into(),
                "".into(),
            ],
            vec!["".into(), "".into(), "".into(), "1".into(), "Do it".into()],
            vec!["".into(), "".into(), "".into(), "".into(), "".into()],
        ];
        let suite = cases_from_rows("Sheet1", rows).unwrap();
        assert_eq!(suite.cases.len(), 1);
        assert_eq!(suite.cases[0].steps.len(), 1);
        assert_eq!(suite.cases[0].id, "9");
    }

    #[test]
    fn rejects_missing_id_header() {
        let rows = vec![
            vec!["Title".into(), "Action".into()],
            vec!["x".into(), "y".into()],
        ];
        assert!(cases_from_rows("Sheet1", rows).unwrap_err().contains("ID"));
    }
}
