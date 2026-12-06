import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";

export const api = {
  pickXlsx: () =>
    open({
      multiple: false,
      directory: false,
      filters: [{ name: "Excel 工作簿", extensions: ["xlsx"] }]
    }),
  pickRoot: () => open({ directory: true, multiple: false }),
  importXlsx: (path) => invoke("import_xlsx", { path }),
  saveShot: (root, testId, stepNo, startIndex) =>
    invoke("save_clipboard_screenshot", { root, testId, stepNo, startIndex }),
  listShots: (root, testId, stepNo) =>
    invoke("list_step_shots", { root, testId, stepNo }),
  readShot: (path) => invoke("read_shot_data_url", { path }),
  loadCaseThumbs: (root, testId, steps) =>
    invoke("load_case_thumbs", { root, testId, steps }),
  loadState: () => invoke("load_state"),
  logClientStatus: (status) => invoke("log_client_status", { status }),
  saveState: (state) => invoke("save_state", { state })
};
