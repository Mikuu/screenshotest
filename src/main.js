import { api } from "./api.js";
import {
  applyCounts,
  buildEntries,
  caseTotal,
  keyOf,
  paginate,
  persistedPayload,
  restoreOpenState,
  totalShots
} from "./state.js";
import * as ui from "./ui.js";

const state = {
  rootDir: null,
  sourceFile: null,
  sourceName: "",
  sheetName: "",
  cases: [],
  page: 1,
  pageSize: 20,
  open: {},
  preview: null,
  orphanCounts: null
};

const hydrationInFlight = new Set();
let searchTimer = 0;
let saveTimer = 0;
let saving = false;
let saveQueued = false;
let saveErrorShown = false;

function messageOf(error) {
  if (typeof error === "string") return error;
  if (error && typeof error.message === "string") return error.message;
  return String(error);
}

function basename(path) {
  if (!path) return "";
  const parts = String(path).split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] || path;
}

function toCases(suite) {
  return (suite.cases || []).map((testCase) => ({
    id: String(testCase.id),
    workItem: testCase.workItem || "",
    title: testCase.title || "(无标题)",
    steps: (testCase.steps || []).map((step) => ({
      no: String(step.no ?? ""),
      action: step.action || "",
      count: 0,
      lastThumb: null,
      thumbTried: false,
      busy: false
    }))
  }));
}

function totalSteps() {
  return state.cases.reduce((sum, testCase) => sum + testCase.steps.length, 0);
}

function orphanTotal() {
  return Object.values(state.orphanCounts || {}).reduce(
    (sum, count) => sum + (Number(count) || 0),
    0
  );
}

function hasAnyShots() {
  return totalShots(state.cases) + orphanTotal() > 0;
}

function clearCounts() {
  for (const testCase of state.cases) {
    for (const step of testCase.steps) {
      step.count = 0;
      step.lastThumb = null;
      step.thumbTried = false;
      step.busy = false;
    }
  }
}

function renderAll() {
  const query = ui.els.search.value;
  const entries = buildEntries(state.cases, query);
  const pagination = paginate(entries, state.page, state.pageSize);

  state.page = pagination.page;
  state.pageSize = pagination.pageSize;

  ui.renderCases({
    pageEntries: pagination.items,
    query,
    open: state.open
  });
  ui.renderStats({
    cases: state.cases.length,
    steps: totalSteps(),
    shots: totalShots(state.cases)
  });
  ui.renderPager({
    count: entries.length,
    page: pagination.page,
    totalPages: pagination.totalPages,
    pageSize: pagination.pageSize,
    query
  });
  ui.renderEmpty({ hidden: entries.length > 0, query });
  ui.setSource(
    state.sourceFile
      ? state.sourceName + (state.sheetName ? " · " + state.sheetName : "")
      : "—"
  );
  ui.renderLoading(false);

  hydrateThumbs(query);
}

async function hydrateThumbs(query) {
  if (!state.rootDir) return;
  const forceOpen = Boolean(ui.normalize(query));

  for (const testCase of state.cases) {
    if (!forceOpen && state.open[testCase.id] !== true) continue;

    const needs = testCase.steps.filter(
      (step) => step.count > 0 && !step.lastThumb && !step.thumbTried
    );
    if (!needs.length || hydrationInFlight.has(testCase.id)) continue;

    hydrationInFlight.add(testCase.id);
    for (const step of needs) step.thumbTried = true;

    try {
      const results = await api.loadCaseThumbs(
        state.rootDir,
        testCase.id,
        needs.map((step) => ({ no: step.no, count: step.count }))
      );
      for (const result of results) {
        if (!result.thumbDataUrl) continue;
        const step = testCase.steps.find((candidate) => candidate.no === result.no);
        if (!step) continue;
        step.lastThumb = result.thumbDataUrl;
        ui.setThumb(keyOf(testCase.id, step.no), result.thumbDataUrl);
      }
    } catch {
      /* 缩略图加载失败不打扰用户，预览仍可用 */
    } finally {
      hydrationInFlight.delete(testCase.id);
    }
  }
}

function saveSoon() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 250);
}

async function saveNow() {
  clearTimeout(saveTimer);
  if (saving) {
    saveQueued = true;
    return;
  }
  saving = true;
  try {
    const payload = persistedPayload(state);
    if (state.orphanCounts && Object.keys(state.orphanCounts).length) {
      payload.counts = { ...state.orphanCounts, ...payload.counts };
    }
    await api.saveState(payload);
    saveErrorShown = false;
  } catch (error) {
    if (!saveErrorShown) {
      saveErrorShown = true;
      ui.toast("状态保存失败：" + messageOf(error), "error");
    }
  } finally {
    saving = false;
    if (saveQueued) {
      saveQueued = false;
      saveNow();
    }
  }
}

async function importPath(path, confirmClear) {
  if (confirmClear && hasAnyShots()) {
    const confirmed = await ui.confirmDialog({
      title: "导入新文件？",
      message: "导入后当前用例与截图计数将清零（已保存的截图文件不会被删除）。",
      okText: "导入并清零"
    });
    if (!confirmed) return;
  }

  try {
    const suite = await api.importXlsx(path);
    const cases = toCases(suite);
    if (!cases.length) throw new Error("没有找到测试用例，请对照 samples/Testing.xlsx 的格式检查");

    clearCounts();
    state.orphanCounts = null;
    state.cases = cases;
    state.sourceFile = path;
    state.sourceName = basename(path);
    state.sheetName = suite.sheetName || "";
    state.open = restoreOpenState(cases, [], true);
    state.page = 1;
    ui.hideBanner();
    renderAll();
    await saveNow();

    ui.toast(
      "已导入 " + state.sourceName + "：" + cases.length + " 个用例 / " + totalSteps() + " 个步骤",
      "ok"
    );
  } catch (error) {
    ui.toast(messageOf(error), "error");
  }
}

async function importFromDialog() {
  try {
    const path = await api.pickXlsx();
    if (path) await importPath(String(path), true);
  } catch (error) {
    ui.toast("打开文件选择器失败：" + messageOf(error), "error");
  }
}

async function pickRoot() {
  try {
    const picked = await api.pickRoot();
    if (!picked) return;
    const path = String(picked);
    const changed = Boolean(state.rootDir) && state.rootDir !== path;

    if (changed && hasAnyShots()) {
      const confirmed = await ui.confirmDialog({
        title: "更换根目录？",
        message: "更换后当前计数将清零（已保存的截图文件不会被删除）。新目录遇到同名文件时会自动顺延序号。",
        okText: "更换并清零"
      });
      if (!confirmed) return;
      clearCounts();
      state.orphanCounts = null;
    }

    state.rootDir = path;
    ui.setFolder(basename(path), "ok");
    renderAll();
    await saveNow();
    ui.toast("根目录已设置：" + path, "ok");
  } catch (error) {
    ui.toast("选择目录失败：" + messageOf(error), "error");
  }
}

async function execute(testCaseId, index, button) {
  const testCase = state.cases.find((candidate) => candidate.id === testCaseId);
  const step = testCase && testCase.steps[index];
  if (!testCase || !step) return;

  if (!state.rootDir) {
    ui.toast("请先选择截图保存的根目录", "warn");
    ui.pulseFolder();
    return;
  }
  if (step.busy) return;

  step.busy = true;
  button.disabled = true;

  try {
    const saved = await api.saveShot(
      state.rootDir,
      testCase.id,
      step.no,
      step.count || 0
    );

    step.count = saved.index;
    step.lastThumb = saved.thumbDataUrl;
    step.thumbTried = true;

    const row = button.closest(".step");
    if (row) {
      const countElement = row.querySelector(".step-count");
      if (countElement) {
        countElement.classList.remove("zero");
        countElement.innerHTML = "<b>" + saved.index + "</b> 张";
        countElement.classList.remove("bump");
        void countElement.offsetWidth;
        countElement.classList.add("bump");
      }

      const thumbElement = row.querySelector(".thumb");
      if (thumbElement) {
        const nextThumb = document.createElement("button");
        nextThumb.type = "button";
        nextThumb.className = "thumb new";
        nextThumb.dataset.cid = testCase.id;
        nextThumb.dataset.idx = String(index);
        nextThumb.dataset.key = keyOf(testCase.id, step.no);
        nextThumb.title = "预览截图";
        nextThumb.setAttribute("aria-label", "预览该步骤截图");
        nextThumb.innerHTML = '<img src="' + saved.thumbDataUrl + '" alt="最近一张截图">';
        thumbElement.replaceWith(nextThumb);
      }
    }

    const card = button.closest(".case");
    if (card) {
      const totalElement = card.querySelector(".case-total b");
      if (totalElement) totalElement.textContent = String(caseTotal(testCase));
    }

    ui.renderStats({
      cases: state.cases.length,
      steps: totalSteps(),
      shots: totalShots(state.cases)
    });
    await saveNow();

    button.classList.add("saved");
    setTimeout(() => button.classList.remove("saved"), 650);
    ui.toast("已保存 " + saved.relativePath, "ok");
  } catch (error) {
    ui.toast(messageOf(error), "error");
  } finally {
    step.busy = false;
    if (button.isConnected) button.disabled = false;
  }
}

async function loadPreviewUrl() {
  const preview = state.preview;
  if (!preview) return false;
  const shot = preview.shots[preview.index];
  if (shot.url) return true;
  try {
    shot.url = await api.readShot(shot.path);
    return true;
  } catch (error) {
    ui.toast(messageOf(error), "error");
    return false;
  }
}

function updatePreview() {
  const preview = state.preview;
  if (!preview) return;
  const shot = preview.shots[preview.index];
  ui.renderPreview({
    title: preview.title,
    meta: preview.index + 1 + " / " + preview.shots.length + " · " + shot.name,
    url: shot.url,
    canPrev: preview.index > 0,
    canNext: preview.index < preview.shots.length - 1,
    showNav: preview.shots.length > 1
  });
}

async function openPreview(testCaseId, index) {
  const testCase = state.cases.find((candidate) => candidate.id === testCaseId);
  const step = testCase && testCase.steps[index];
  if (!testCase || !step) return;

  let shots = [];
  if (state.rootDir && step.count > 0) {
    try {
      const infos = await api.listShots(state.rootDir, testCase.id, step.no);
      shots = infos.map((info) => ({ name: info.name, path: info.path, url: null }));
    } catch (error) {
      if (!step.lastThumb) {
        ui.toast(messageOf(error), "error");
        return;
      }
    }
  }

  if (!shots.length && step.lastThumb) {
    shots = [{ name: "当前会话截图", url: step.lastThumb }];
  }
  if (!shots.length) {
    ui.toast("该步骤还没有截图", "warn");
    return;
  }

  state.preview = {
    title: testCase.id + " · Step " + (step.no || index + 1),
    shots,
    index: shots.length - 1
  };

  if (!(await loadPreviewUrl())) {
    state.preview = null;
    return;
  }

  updatePreview();
  ui.openPreviewDialog();
}

async function previewGo(delta) {
  const preview = state.preview;
  if (!preview) return;
  const next = preview.index + delta;
  if (next < 0 || next >= preview.shots.length) return;
  const previous = preview.index;
  preview.index = next;
  if (!(await loadPreviewUrl())) {
    preview.index = previous;
    return;
  }
  updatePreview();
}

ui.els.cases.addEventListener("click", (event) => {
  const head = event.target.closest(".case-head");
  if (head) {
    const caseId = head.closest(".case").dataset.cid;
    const isOpen = state.open[caseId] === true;
    state.open[caseId] = !isOpen;
    renderAll();
    saveSoon();
    return;
  }

  const thumb = event.target.closest(".thumb[data-cid]");
  if (thumb) {
    openPreview(thumb.dataset.cid, Number(thumb.dataset.idx));
    return;
  }

  const button = event.target.closest(".btn-exec");
  if (button) {
    execute(button.dataset.cid, Number(button.dataset.idx), button);
  }
});

ui.els.search.addEventListener("input", () => {
  state.page = 1;
  clearTimeout(searchTimer);
  searchTimer = setTimeout(renderAll, 80);
});

ui.els.pageSize.addEventListener("change", () => {
  state.pageSize = Number(ui.els.pageSize.value) || 20;
  state.page = 1;
  renderAll();
  saveSoon();
});

ui.els.prevPage.addEventListener("click", () => {
  state.page = Math.max(1, state.page - 1);
  renderAll();
  ui.scrollToCases();
});

ui.els.nextPage.addEventListener("click", () => {
  state.page += 1;
  renderAll();
  ui.scrollToCases();
});

ui.els.expandAll.addEventListener("click", () => {
  for (const testCase of state.cases) state.open[testCase.id] = true;
  renderAll();
  saveSoon();
});

ui.els.collapseAll.addEventListener("click", () => {
  for (const testCase of state.cases) state.open[testCase.id] = false;
  renderAll();
  saveSoon();
});

ui.els.importBtn.addEventListener("click", importFromDialog);
ui.els.bannerImport.addEventListener("click", importFromDialog);
ui.els.folderBtn.addEventListener("click", pickRoot);

ui.els.resetBtn.addEventListener("click", async () => {
  if (!hasAnyShots()) {
    ui.toast("当前没有截图计数");
    return;
  }
  const confirmed = await ui.confirmDialog({
    title: "重置所有计数？",
    message: "所有步骤的计数将归零，缩略图清空。已保存的截图文件不会被删除。",
    okText: "重置计数"
  });
  if (!confirmed) return;
  clearCounts();
  state.orphanCounts = null;
  renderAll();
  await saveNow();
  ui.toast("计数已重置", "ok");
});

ui.els.pvClose.addEventListener("click", ui.closePreviewDialog);
ui.els.pvPrev.addEventListener("click", () => previewGo(-1));
ui.els.pvNext.addEventListener("click", () => previewGo(1));

ui.els.previewDlg.addEventListener("keydown", (event) => {
  if (event.key === "ArrowLeft") previewGo(-1);
  if (event.key === "ArrowRight") previewGo(1);
});

ui.els.previewDlg.addEventListener("close", () => {
  state.preview = null;
  ui.els.pvImg.removeAttribute("src");
  ui.els.pvMeta.textContent = "";
});

async function boot() {
  try {
    const saved = await api.loadState();
    state.rootDir = saved.rootDir || null;
    state.pageSize = [20, 50, 100].includes(Number(saved.pageSize))
      ? Number(saved.pageSize)
      : 20;
    ui.setFolder(state.rootDir ? basename(state.rootDir) : "", state.rootDir ? "ok" : "none");

    if (saved.sourceFile) {
      state.sourceFile = saved.sourceFile;
      state.sourceName = basename(saved.sourceFile);
      try {
        const suite = await api.importXlsx(saved.sourceFile);
        state.cases = toCases(suite);
        state.sheetName = suite.sheetName || "";
        applyCounts(state.cases, saved.counts || {});
        state.open = restoreOpenState(state.cases, saved.openCases || [], false);
        ui.hideBanner();
      } catch {
        state.cases = [];
        state.open = {};
        state.orphanCounts = saved.counts || {};
        ui.showBanner();
        ui.toast("上次的数据源无法读取，请重新导入", "warn");
      }
    }
  } catch (error) {
    ui.toast("读取本地状态失败：" + messageOf(error), "error");
  }

  renderAll();
}

window.addEventListener("error", (event) => {
  api.logClientStatus("error: " + (event.message || "unknown")).catch(() => {});
});

window.addEventListener("unhandledrejection", (event) => {
  api.logClientStatus("rejection: " + messageOf(event.reason)).catch(() => {});
});

boot().finally(() => {
  api.logClientStatus("boot ok").catch(() => {});
});
