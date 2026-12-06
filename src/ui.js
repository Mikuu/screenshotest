import { caseTotal } from "./state.js";

const ICON = {
  chev: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18l6-6-6-6"/></svg>',
  camera: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>'
};

export const els = {
  cases: document.getElementById("cases"),
  empty: document.getElementById("empty"),
  emptyTitle: document.getElementById("emptyTitle"),
  emptyMsg: document.getElementById("emptyMsg"),
  stats: document.getElementById("stats"),
  sourceName: document.getElementById("sourceName"),
  search: document.getElementById("search"),
  folderBtn: document.getElementById("folderBtn"),
  folderName: document.getElementById("folderName"),
  importBtn: document.getElementById("importBtn"),
  bannerImport: document.getElementById("bannerImport"),
  banner: document.getElementById("banner"),
  resetBtn: document.getElementById("resetBtn"),
  expandAll: document.getElementById("expandAll"),
  collapseAll: document.getElementById("collapseAll"),
  loading: document.getElementById("loading"),
  pager: document.getElementById("pager"),
  pagerInfo: document.getElementById("pagerInfo"),
  pageSize: document.getElementById("pageSize"),
  prevPage: document.getElementById("prevPage"),
  nextPage: document.getElementById("nextPage"),
  toasts: document.getElementById("toasts"),
  confirmDlg: document.getElementById("confirmDlg"),
  dlgTitle: document.getElementById("dlgTitle"),
  dlgMsg: document.getElementById("dlgMsg"),
  dlgOk: document.getElementById("dlgOk"),
  previewDlg: document.getElementById("previewDlg"),
  pvTitle: document.getElementById("pvTitle"),
  pvMeta: document.getElementById("pvMeta"),
  pvImg: document.getElementById("pvImg"),
  pvPrev: document.getElementById("pvPrev"),
  pvNext: document.getElementById("pvNext"),
  pvClose: document.getElementById("pvClose")
};

export function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[character]));
}

export function normalize(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim().toLowerCase();
}

function highlight(text, query) {
  const raw = String(text ?? "");
  if (!query) return esc(raw);
  const at = raw.toLowerCase().indexOf(query);
  if (at < 0) return esc(raw);
  return (
    esc(raw.slice(0, at)) +
    "<mark>" +
    esc(raw.slice(at, at + query.length)) +
    "</mark>" +
    esc(raw.slice(at + query.length))
  );
}

export function renderLoading(visible) {
  els.loading.hidden = !visible;
}

export function setFolder(name, status = "none") {
  els.folderBtn.dataset.state = status;
  els.folderName.textContent = name || "选择根目录";
  els.folderBtn.title = name ? `根目录：${name}（点击更换）` : "设置截图保存根目录";
}

export function setSource(text) {
  els.sourceName.textContent = text || "—";
}

export function pulseFolder() {
  els.folderBtn.classList.remove("pulse");
  void els.folderBtn.offsetWidth;
  els.folderBtn.classList.add("pulse");
}

export function showBanner() {
  els.banner.hidden = false;
}

export function hideBanner() {
  els.banner.hidden = true;
}

export function renderStats({ cases, steps, shots }) {
  els.stats.innerHTML =
    "<b>" + cases + "</b> 个用例 · <b>" + steps + "</b> 个步骤 · 已保存 <b>" + shots + "</b> 张";
}

export function renderPager({ count, page, totalPages, pageSize, query }) {
  els.pager.hidden = count === 0;
  els.pageSize.value = String(pageSize);
  els.pagerInfo.innerHTML =
    "第 <b>" + page + "</b> / <b>" + totalPages + "</b> 页 · 共 <b>" + count + "</b> 个用例" +
    (query ? "（筛选结果）" : "");
  els.prevPage.disabled = page <= 1;
  els.nextPage.disabled = page >= totalPages;
}

export function renderEmpty({ hidden, query }) {
  els.empty.hidden = hidden;
  if (hidden) return;
  if (query) {
    els.emptyTitle.textContent = "没有匹配的用例";
    els.emptyMsg.textContent = "试试其他关键词，或清空搜索框。";
  } else {
    els.emptyTitle.textContent = "还没有测试用例";
    els.emptyMsg.textContent = "点击右上角「导入 xlsx」载入测试用例。";
  }
}

function thumbHTML(testCase, step, index) {
  const count = step.count || 0;
  if (count === 0) {
    return '<span class="thumb"><span class="thumb-empty">—</span></span>';
  }
  const key = testCase.id + "::" + step.no;
  const inner = step.lastThumb
    ? '<img src="' + step.lastThumb + '" alt="最近一张截图">'
    : '<span class="thumb-empty">查看</span>';
  return (
    '<button class="thumb' + (step.lastThumb ? "" : " thumb-more") + '" type="button" ' +
    'data-cid="' + esc(testCase.id) + '" data-idx="' + index + '" data-key="' + esc(key) + '" ' +
    'aria-label="预览该步骤截图" title="' + (step.lastThumb ? "预览截图" : "查看已保存截图") + '">' +
    inner +
    "</button>"
  );
}

function stepHTML(testCase, step, query) {
  const index = testCase.steps.indexOf(step);
  const count = step.count || 0;
  return (
    '<div class="step" data-idx="' + index + '">' +
    '<span class="step-no">' + esc(step.no || index + 1) + "</span>" +
    '<span class="step-action" title="' + esc(step.action) + '">' +
    highlight(step.action || "(无操作描述)", query) +
    "</span>" +
    '<button class="btn-exec" type="button" data-cid="' + esc(testCase.id) + '" data-idx="' + index + '" title="读取剪贴板图片并保存">' +
    ICON.camera + "<span>Execute</span>" +
    "</button>" +
    '<span class="step-count' + (count ? "" : " zero") + '"><b>' + count + "</b> 张</span>" +
    thumbHTML(testCase, step, index) +
    "</div>"
  );
}

export function renderCases({ pageEntries, query, open }) {
  const q = normalize(query);
  els.cases.innerHTML = "";

  for (const entry of pageEntries) {
    const testCase = entry.testCase;
    const isOpen = q ? true : open[testCase.id] === true;
    const card = document.createElement("article");
    card.className = "case" + (isOpen ? " open" : "");
    card.dataset.cid = testCase.id;

    card.innerHTML =
      '<button class="case-head" type="button" aria-expanded="' + isOpen + '">' +
      '<span class="chevron" aria-hidden="true">' + ICON.chev + "</span>" +
      '<span class="tc-id">' + highlight(testCase.id, q) + "</span>" +
      '<span class="tc-main">' +
      '<span class="tc-title" title="' + esc(testCase.title) + '">' + highlight(testCase.title || "(无标题)", q) + "</span>" +
      '<span class="tc-meta">' +
      (testCase.workItem ? '<span class="badge">' + esc(testCase.workItem) + "</span>" : "") +
      '<span class="tc-steps">' + testCase.steps.length + " 个步骤</span>" +
      "</span>" +
      "</span>" +
      '<span class="case-total"><b>' + caseTotal(testCase) + "</b><span>张</span></span>" +
      "</button>" +
      '<div class="steps"><div class="steps-in">' +
      '<div class="steps-head"><span>#</span><span>测试步骤 / 操作</span><span>截图</span><span>数量</span><span>预览</span></div>' +
      (entry.steps.length
        ? entry.steps.map((step) => stepHTML(testCase, step, q)).join("")
        : '<div class="case-empty">该用例没有步骤</div>') +
      "</div></div>";

    els.cases.appendChild(card);
  }
}

export function setThumb(key, url) {
  const buttons = els.cases.querySelectorAll(".thumb[data-key]");
  for (const button of buttons) {
    if (button.dataset.key !== key) continue;
    button.classList.remove("thumb-more");
    button.innerHTML = '<img src="' + url + '" alt="最近一张截图">';
    button.title = "预览截图";
    return;
  }
}

export function toast(message, kind = "info") {
  const element = document.createElement("div");
  element.className = "toast " + kind;
  element.innerHTML = '<span class="toast-dot"></span><span class="toast-msg">' + esc(message) + "</span>";
  els.toasts.appendChild(element);
  requestAnimationFrame(() => element.classList.add("show"));
  setTimeout(() => {
    element.classList.remove("show");
    setTimeout(() => element.remove(), 240);
  }, kind === "error" ? 5200 : 3400);
}

export function confirmDialog({ title, message, okText = "确定", danger = true }) {
  return new Promise((resolve) => {
    els.dlgTitle.textContent = title || "确认";
    els.dlgMsg.textContent = message || "";
    els.dlgOk.textContent = okText;
    els.dlgOk.className = "btn " + (danger ? "danger" : "primary");
    els.confirmDlg.returnValue = "";
    const onClose = () => {
      els.confirmDlg.removeEventListener("close", onClose);
      resolve(els.confirmDlg.returnValue === "ok");
    };
    els.confirmDlg.addEventListener("close", onClose);
    els.confirmDlg.showModal();
  });
}

export function renderPreview({ title, meta, url, canPrev, canNext, showNav }) {
  els.pvTitle.textContent = title;
  els.pvMeta.textContent = meta;
  els.pvImg.src = url;
  els.pvPrev.hidden = !showNav;
  els.pvNext.hidden = !showNav;
  els.pvPrev.disabled = !canPrev;
  els.pvNext.disabled = !canNext;
}

export function openPreviewDialog() {
  if (!els.previewDlg.open) els.previewDlg.showModal();
}

export function closePreviewDialog() {
  if (els.previewDlg.open) els.previewDlg.close();
}

export function scrollToCases() {
  const top = els.cases.getBoundingClientRect().top + window.scrollY - 88;
  window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
}
