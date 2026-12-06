# 样例数据

本目录用于放置本地测试用的 xlsx（例如 `Testing.xlsx`），**不纳入版本库**（见根目录 `.gitignore`）。

需要运行 `cargo test` 中的 xlsx 解析测试时，请将 `Testing.xlsx` 放到本目录；文件不存在时该测试会自动跳过。
