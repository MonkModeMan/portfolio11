const fileInput = document.querySelector("#fileInput");
const pickButton = document.querySelector("#pickButton");
const demoButton = document.querySelector("#demoButton");
const resetButton = document.querySelector("#resetButton");
const dropZone = document.querySelector("#dropZone");
const thumbList = document.querySelector("#thumbList");
const pageSpread = document.querySelector("#pageSpread");
const bookFrame = document.querySelector("#bookFrame");
const emptyState = document.querySelector("#emptyState");
const pageIndicator = document.querySelector("#pageIndicator");
const pageCount = document.querySelector("#pageCount");
const prevButton = document.querySelector("#prevButton");
const nextButton = document.querySelector("#nextButton");
const zoomOutButton = document.querySelector("#zoomOutButton");
const zoomInButton = document.querySelector("#zoomInButton");
const zoomResetButton = document.querySelector("#zoomResetButton");
const fitWidthButton = document.querySelector("#fitWidthButton");
const zoomValue = document.querySelector("#zoomValue");
const spreadToggle = document.querySelector("#spreadToggle");
const themeSelect = document.querySelector("#themeSelect");
const zoomRange = document.querySelector("#zoomRange");
const bookTitle = document.querySelector("#bookTitle");
const pageJump = document.querySelector("#pageJump");
const searchInput = document.querySelector("#searchInput");
const searchStatus = document.querySelector("#searchStatus");
const bookmarkButton = document.querySelector("#bookmarkButton");
const fullscreenButton = document.querySelector("#fullscreenButton");
const featureOutput = document.querySelector("#featureOutput");
const featureButtons = document.querySelectorAll("[data-feature]");

const state = {
  pages: [],
  current: 0,
  spread: false,
  zoom: 1,
  panX: 0,
  panY: 0,
  dragStart: null,
  bookmarks: new Set(),
  history: [],
  searchQuery: "",
};

const PDFJS_VERSION = "4.10.38";
const PDFJS_PACKAGE_BASE = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VERSION}`;
const PDFJS_BUILD_BASE = `${PDFJS_PACKAGE_BASE}/build`;

const pdfjsReady = import(`${PDFJS_BUILD_BASE}/pdf.mjs`).then((pdfjs) => {
  pdfjs.GlobalWorkerOptions.workerSrc = `${PDFJS_BUILD_BASE}/pdf.worker.mjs`;
  return pdfjs;
});

pickButton.addEventListener("click", () => fileInput.click());
demoButton.addEventListener("click", loadDemoBook);
fileInput.addEventListener("change", (event) => handleFiles(event.target.files));
resetButton.addEventListener("click", resetBook);
prevButton.addEventListener("click", () => setPage(state.current - (state.spread ? 2 : 1)));
nextButton.addEventListener("click", () => setPage(state.current + (state.spread ? 2 : 1)));
zoomOutButton.addEventListener("click", () => setZoom((state.zoom - 0.25) * 100));
zoomInButton.addEventListener("click", () => setZoom((state.zoom + 0.5) * 100));
zoomResetButton.addEventListener("click", () => setZoom(100));
fitWidthButton.addEventListener("click", fitCurrentPageToWidth);
spreadToggle.addEventListener("change", () => {
  state.spread = spreadToggle.checked;
  resetPan();
  render();
});
themeSelect.addEventListener("change", () => {
  document.body.dataset.theme = themeSelect.value;
});
zoomRange.addEventListener("input", () => {
  setZoom(Number(zoomRange.value));
});
pageJump.addEventListener("change", () => setPage(Number(pageJump.value) - 1));
searchInput.addEventListener("input", () => {
  state.searchQuery = searchInput.value.trim();
  const [firstMatch] = getFilteredIndexes();
  if (firstMatch !== undefined) {
    state.current = firstMatch;
    resetPan();
    pushHistory(firstMatch);
  }
  render();
});
bookmarkButton.addEventListener("click", toggleBookmark);
fullscreenButton.addEventListener("click", toggleFullscreen);
featureButtons.forEach((button) => {
  button.addEventListener("click", () => showFeature(button.dataset.feature));
});

["dragenter", "dragover"].forEach((eventName) => {
  dropZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    dropZone.classList.add("is-dragging");
  });
});

["dragleave", "drop"].forEach((eventName) => {
  dropZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    dropZone.classList.remove("is-dragging");
  });
});

dropZone.addEventListener("drop", (event) => handleFiles(event.dataTransfer.files));
bookFrame.addEventListener("dblclick", () => setZoom(state.zoom > 1 ? 100 : 220));
bookFrame.addEventListener("pointerdown", startPan);
bookFrame.addEventListener("pointermove", movePan);
bookFrame.addEventListener("pointerup", endPan);
bookFrame.addEventListener("pointercancel", endPan);
bookFrame.addEventListener(
  "wheel",
  (event) => {
    if (!event.ctrlKey) return;
    event.preventDefault();
    setZoom((state.zoom + (event.deltaY < 0 ? 0.25 : -0.25)) * 100);
  },
  { passive: false },
);

async function handleFiles(fileList) {
  const files = [...fileList].filter((file) => file.type === "application/pdf" || file.type.startsWith("image/"));
  if (!files.length) return;

  startNewBook();
  setZoom(100);
  bookTitle.value = files.length === 1 ? files[0].name.replace(/\.[^.]+$/, "") : "New Digital Book";
  pickButton.disabled = true;
  pickButton.textContent = "読み込み中";

  for (const file of files) {
    if (file.type === "application/pdf") {
      await addPdf(file);
    } else {
      await addImage(file);
    }
  }

  pickButton.disabled = false;
  pickButton.textContent = "ファイルを選択";
  fileInput.value = "";
  state.current = 0;
  pushHistory(0);
  render();
}

async function addPdf(file) {
  const pdfjs = await pdfjsReady;
  const data = await file.arrayBuffer();
  const pdf = await pdfjs.getDocument({
    data,
    cMapPacked: true,
    cMapUrl: `${PDFJS_PACKAGE_BASE}/cmaps/`,
    standardFontDataUrl: `${PDFJS_PACKAGE_BASE}/standard_fonts/`,
    wasmUrl: `${PDFJS_PACKAGE_BASE}/wasm/`,
    useSystemFonts: true,
  }).promise;

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const baseViewport = page.getViewport({ scale: 1 });
    const maxPixels = 12000000;
    const renderScale = Math.min(4, Math.sqrt(maxPixels / (baseViewport.width * baseViewport.height)));
    const viewport = page.getViewport({ scale: renderScale });
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    await page.render({ canvasContext: context, viewport }).promise;
    const textContent = await page.getTextContent();

    state.pages.push({
      title: `${file.name} - ${pageNumber}`,
      element: canvas,
      thumb: canvas,
      width: canvas.width,
      height: canvas.height,
      textLayer: buildTextLayer(textContent, viewport),
    });
  }
}

async function addImage(file) {
  const url = URL.createObjectURL(file);
  const image = new Image();
  image.src = url;
  await image.decode();

  state.pages.push({
    title: file.name,
    element: image,
    thumb: image,
    width: image.naturalWidth,
    height: image.naturalHeight,
  });
}

function render() {
  document.body.classList.toggle("has-pages", state.pages.length > 0);
  pageCount.textContent = String(state.pages.length);
  emptyState.hidden = state.pages.length > 0;
  pageSpread.innerHTML = "";
  thumbList.innerHTML = "";

  const pageIndexes = getVisiblePageIndexes();
  pageIndexes.forEach((index) => pageSpread.appendChild(createPage(state.pages[index], pageIndexes.length === 1)));
  const filteredIndexes = getFilteredIndexes();

  filteredIndexes.forEach((index) => {
    const page = state.pages[index];
    const thumb = document.createElement("button");
    thumb.type = "button";
    thumb.className = `thumb${pageIndexes.includes(index) ? " is-active" : ""}`;
    thumb.addEventListener("click", () => setPage(index));

    const preview = cloneVisual(page.thumb);
    const label = document.createElement("span");
    label.textContent = page.title;
    thumb.append(preview, label);
    thumbList.appendChild(thumb);
  });

  const total = state.pages.length;
  const visibleText = pageIndexes.length > 1 ? `${pageIndexes[0] + 1}-${pageIndexes.at(-1) + 1}` : `${state.current + 1}`;
  pageIndicator.textContent = total ? `${visibleText} / ${total}` : "No pages";
  prevButton.disabled = state.current === 0 || total === 0;
  nextButton.disabled = total === 0 || state.current >= total - 1;
  zoomOutButton.disabled = total === 0 || state.zoom <= 1;
  zoomInButton.disabled = total === 0 || state.zoom >= 5;
  zoomResetButton.disabled = total === 0 || state.zoom === 1;
  fitWidthButton.disabled = total === 0;
  bookFrame.classList.toggle("is-zoomed", state.zoom > 1);
  pageJump.max = String(Math.max(total, 1));
  pageJump.value = total ? String(state.current + 1) : "1";
  bookmarkButton.disabled = total === 0;
  fullscreenButton.disabled = total === 0;
  bookmarkButton.textContent = state.bookmarks.has(state.current) ? "お気に入り済" : "お気に入り";
  searchStatus.textContent = state.searchQuery
    ? `${filteredIndexes.length}件 / ${total}ページ`
    : "ページ名で検索できます";
}

function createPage(page, single) {
  const wrapper = document.createElement("article");
  wrapper.className = `page${single ? " single" : ""}`;
  wrapper.style.aspectRatio = `${page.width || 3} / ${page.height || 4}`;
  wrapper.appendChild(cloneVisual(page.element));
  if (page.textLayer) {
    wrapper.appendChild(page.textLayer.cloneNode(true));
  }
  return wrapper;
}

function buildTextLayer(textContent, viewport) {
  const layer = document.createElement("div");
  layer.className = "text-layer";
  const [, , , , offsetX, offsetY] = viewport.transform;

  textContent.items.forEach((item) => {
    if (!item.str.trim()) return;
    const span = document.createElement("span");
    const tx = pdfTransform(viewport.transform, item.transform);
    const x = tx[4] - offsetX;
    const y = viewport.height - (tx[5] - offsetY);
    span.textContent = item.str;
    span.style.left = `${x}px`;
    span.style.top = `${y}px`;
    span.style.fontSize = `${Math.hypot(tx[2], tx[3])}px`;
    span.style.transform = `scaleX(${item.width ? item.width / Math.max(1, item.str.length * 8) : 1})`;
    layer.appendChild(span);
  });

  return layer;
}

function pdfTransform(a, b) {
  return [
    a[0] * b[0] + a[2] * b[1],
    a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3],
    a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4],
    a[1] * b[4] + a[3] * b[5] + a[5],
  ];
}

function cloneVisual(source) {
  if (source instanceof HTMLCanvasElement) {
    const canvas = document.createElement("canvas");
    canvas.width = source.width;
    canvas.height = source.height;
    canvas.getContext("2d").drawImage(source, 0, 0);
    return canvas;
  }
  return source.cloneNode(true);
}

function getVisiblePageIndexes() {
  if (!state.pages.length) return [];
  if (!state.spread) return [state.current];
  const first = state.current % 2 === 0 ? state.current : state.current - 1;
  return [first, first + 1].filter((index) => index < state.pages.length);
}

function setPage(index) {
  state.current = Math.max(0, Math.min(index, state.pages.length - 1));
  resetPan();
  pushHistory(state.current);
  render();
}

function resetBook() {
  startNewBook();
  bookTitle.value = "My Digital Catalog";
  searchInput.value = "";
  state.searchQuery = "";
  featureOutput.textContent = "ブックを読み込むと操作できます";
  setZoom(100);
  render();
}

function loadDemoBook() {
  startNewBook();
  setZoom(100);
  const demoPages = [
    ["Digital Book", "ローカルで作るPDFカタログ", "#0f766e"],
    ["Drag & Drop", "PDFと画像をページとして読み込み", "#334155"],
    ["Reader", "サムネイル・ページ送り・見開き", "#b45309"],
    ["Tools", "検索・お気に入り・履歴を標準搭載", "#047857"],
  ];

  state.pages = demoPages.map(([title, subtitle, color], index) => {
    const canvas = document.createElement("canvas");
    canvas.width = 900;
    canvas.height = 1200;
    const context = canvas.getContext("2d");

    context.fillStyle = "#fbfaf6";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = color;
    context.fillRect(0, 0, canvas.width, 220);
    context.fillStyle = "#ffffff";
    context.font = "700 72px sans-serif";
    context.fillText(title, 70, 132);
    context.fillStyle = "#162024";
    context.font = "700 46px sans-serif";
    context.fillText(subtitle, 70, 330);
    context.fillStyle = "#66737a";
    context.font = "400 32px sans-serif";
    context.fillText(`Sample page ${index + 1}`, 70, 430);
    context.strokeStyle = "#d7dedf";
    context.lineWidth = 4;
    context.strokeRect(70, 520, 760, 420);
    context.fillStyle = color;
    context.globalAlpha = 0.16;
    context.fillRect(110, 570, 680, 110);
    context.fillRect(110, 720, 520, 42);
    context.fillRect(110, 800, 610, 42);
    context.globalAlpha = 1;
    context.fillStyle = "#162024";
    context.font = "700 28px sans-serif";
    context.fillText("Portfolio prototype", 70, 1090);

    return {
      title: `${title} - sample ${index + 1}`,
      element: canvas,
      thumb: canvas,
      width: canvas.width,
      height: canvas.height,
    };
  });
  state.current = 0;
  bookTitle.value = "Sample Digital Catalog";
  pushHistory(0);
  render();
}

function startNewBook() {
  state.pages = [];
  state.current = 0;
  state.bookmarks = new Set();
  state.history = [];
  resetPan();
  pageSpread.innerHTML = "";
}

function setZoom(percent) {
  const clampedPercent = Math.max(100, Math.min(Math.round(percent), 500));
  state.zoom = clampedPercent / 100;
  zoomRange.value = String(clampedPercent);
  zoomValue.textContent = `${clampedPercent}%`;
  if (state.zoom === 1) resetPan();
  applyTransform();
  render();
}

function resetPan() {
  state.panX = 0;
  state.panY = 0;
  state.dragStart = null;
  bookFrame.classList.remove("is-panning");
  applyTransform();
}

function applyTransform() {
  document.documentElement.style.setProperty("--zoom", state.zoom);
  document.documentElement.style.setProperty("--pan-x", `${state.panX}px`);
  document.documentElement.style.setProperty("--pan-y", `${state.panY}px`);
}

function startPan(event) {
  if (state.zoom <= 1 || event.button !== 0) return;
  state.dragStart = {
    pointerId: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    panX: state.panX,
    panY: state.panY,
  };
  bookFrame.setPointerCapture(event.pointerId);
  bookFrame.classList.add("is-panning");
}

function movePan(event) {
  if (!state.dragStart || state.dragStart.pointerId !== event.pointerId) return;
  state.panX = state.dragStart.panX + event.clientX - state.dragStart.x;
  state.panY = state.dragStart.panY + event.clientY - state.dragStart.y;
  applyTransform();
}

function endPan(event) {
  if (!state.dragStart || state.dragStart.pointerId !== event.pointerId) return;
  bookFrame.releasePointerCapture?.(event.pointerId);
  state.dragStart = null;
  bookFrame.classList.remove("is-panning");
}

function getFilteredIndexes() {
  if (!state.searchQuery) return state.pages.map((_, index) => index);
  const query = state.searchQuery.toLowerCase();
  return state.pages
    .map((page, index) => ({ page, index }))
    .filter(({ page }) => page.title.toLowerCase().includes(query))
    .map(({ index }) => index);
}

function pushHistory(index) {
  if (!state.pages[index]) return;
  state.history = [index, ...state.history.filter((item) => item !== index)].slice(0, 6);
}

function toggleBookmark() {
  if (!state.pages.length) return;
  if (state.bookmarks.has(state.current)) {
    state.bookmarks.delete(state.current);
  } else {
    state.bookmarks.add(state.current);
  }
  showFeature("bookmarks");
  render();
}

function toggleFullscreen() {
  const target = document.querySelector("#bookFrame");
  if (!document.fullscreenElement) {
    target.requestFullscreen?.();
  } else {
    document.exitFullscreen?.();
  }
}

function fitCurrentPageToWidth() {
  const currentPage = document.querySelector(".page");
  if (!currentPage || !bookFrame) return;
  const frameWidth = bookFrame.clientWidth - 28;
  const pageWidth = currentPage.getBoundingClientRect().width / state.zoom;
  if (!pageWidth) return;
  setZoom((frameWidth / pageWidth) * 100);
}

function showFeature(feature) {
  featureButtons.forEach((button) => button.classList.toggle("is-active", button.dataset.feature === feature));
  const output = {
    toc: state.pages.length ? state.pages.map((page, index) => `${index + 1}. ${page.title}`).join("\n") : "目次は未作成です",
    bookmarks: state.bookmarks.size
      ? [...state.bookmarks].map((index) => `${index + 1}. ${state.pages[index].title}`).join("\n")
      : "お気に入りページはありません",
    history: state.history.length
      ? state.history.map((index) => `${index + 1}. ${state.pages[index].title}`).join("\n")
      : "閲覧履歴はまだありません",
    search: "右上の検索欄でページ名を絞り込めます",
    memo: "ふせん・メモは次の拡張候補です",
  };
  featureOutput.textContent = output[feature];
}

render();
