/* assets/js/app.js - Zero-innerHTML Client-Side CSAT Consolidation Engine */
(function () {
  "use strict";

  const DATA = window.ED_CSAT_DATA;
  if (!DATA) return;

  const { CONFIG, MOCK_DATASET, DICT } = DATA;
  const VALID_LANGS = new Set(["tc", "en"]);
  const VALID_FILTERS = new Set(["ALL", "LOW", "ENG", "SAFE", "SERV", "TEXT"]);

  // 揮發性 RAM 狀態
  let currentLang = "tc";
  let currentFilter = "ALL";
  let generatedBlob = null;
  const generatedFileName = "2025年客戶滿意度問卷調查資料整合_Demo已生成.xlsx";
  let previewState = null;

  // DOM 參照
  const langBtn = document.getElementById("ui-lang-btn");
  const btnRunDemo = document.getElementById("btn-run-demo");
  const btnDownloadSample = document.getElementById("btn-download-sample");
  const btnPurgeRam = document.getElementById("btn-purge-ram");
  const btnDownloadReport = document.getElementById("btn-download-report");
  const dropZone = document.getElementById("drop-zone");
  const fileInput = document.getElementById("file-input");
  const errorBox = document.getElementById("error-box");
  const infoBox = document.getElementById("info-box");
  const statusPanel = document.getElementById("status-panel");
  const statusText = document.getElementById("status-text");
  const previewHead = document.getElementById("preview-head");
  const previewBody = document.getElementById("preview-body");
  const filterButtons = Array.from(document.querySelectorAll(".filter-tab"));

  // ==========================================
  // 1. 工具函式（純 DOM API，全站零 innerHTML）
  // ==========================================
  function t(key) {
    return DICT[currentLang][key] || DICT.tc[key] || "";
  }

  function createEl(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined && text !== null) el.textContent = String(text);
    return el;
  }

  function clearMessages() {
    errorBox.classList.add("is-hidden");
    errorBox.textContent = "";
    infoBox.classList.add("is-hidden");
    infoBox.textContent = "";
  }

  function showError(text) {
    clearMessages();
    errorBox.textContent = "❌ " + text;
    errorBox.classList.remove("is-hidden");
  }

  function showInfo(text) {
    clearMessages();
    infoBox.textContent = "✅ " + text;
    infoBox.classList.remove("is-hidden");
  }

  function ensureExcelJSReady() {
    if (typeof window.ExcelJS === "undefined") {
      showError(t("errLib"));
      return false;
    }
    return true;
  }

  function triggerBlobDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.className = "is-hidden";
    document.body.appendChild(a);
    a.click();
    window.setTimeout(() => {
      if (a.parentNode) a.parentNode.removeChild(a);
      URL.revokeObjectURL(url);
    }, 1000);
  }

  // ==========================================
  // 2. 多語系渲染、動態 SEO 與 URL 白名單同步
  // ==========================================
  function syncUrlState() {
    if (!window.history || typeof window.history.replaceState !== "function") return;
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("lang", currentLang);
      if (previewState && VALID_FILTERS.has(currentFilter)) {
        url.searchParams.set("tab", currentFilter);
      } else {
        url.searchParams.delete("tab");
      }
      window.history.replaceState(null, "", url.pathname + url.search);
    } catch (_) {
      // file:// 協定下略過 URL 同步
    }
  }

  function applyLanguage(lang, updateUrl) {
    currentLang = VALID_LANGS.has(lang) ? lang : "tc";
    document.documentElement.lang = currentLang === "en" ? "en" : "zh-HK";
    document.title = t("metaTitle");

    const descMeta = document.querySelector('meta[name="description"]');
    if (descMeta) descMeta.setAttribute("content", t("metaDesc"));

    langBtn.textContent = t("langBtn");

    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const key = el.getAttribute("data-i18n");
      if (key && Object.prototype.hasOwnProperty.call(DICT[currentLang], key)) {
        el.textContent = t(key);
      }
    });

    if (previewState) {
      updateStatusBanner(previewState.sourceName, previewState.totalResponses, previewState.groupNames.length);
      renderPreviewTable(currentFilter);
    }
    if (updateUrl) syncUrlState();
  }

  function updateStatusBanner(sourceName, respCount, groupCount) {
    if (currentLang === "en") {
      statusText.textContent = `Processed "${sourceName}" — ${respCount} responses across ${groupCount} client groups ready for export.`;
    } else {
      statusText.textContent = `已完成解析「${sourceName}」— 共整合 ${respCount} 份問卷、${groupCount} 個客戶集團，報表已就緒。`;
    }
  }

  function purgeSessionMemory() {
    generatedBlob = null;
    previewState = null;
    statusPanel.classList.add("is-hidden");
    previewHead.replaceChildren();
    previewBody.replaceChildren();
    document.getElementById("kpi-responses").textContent = "0";
    document.getElementById("kpi-groups").textContent = "0";
    document.getElementById("kpi-overall").textContent = "--";
    document.getElementById("kpi-alerts").textContent = "0";
    syncUrlState();
    showInfo(t("msgPurged"));
  }

  // ==========================================
  // 3. 虛擬測試數據生成器（Synthetic Zero-PII Mock）
  // ==========================================
  function buildMockWorkbook() {
    const wb = new window.ExcelJS.Workbook();
    const ws = wb.addWorksheet("Form1");
    ws.addRow(MOCK_DATASET.headers.slice());

    MOCK_DATASET.rows.forEach((m) => {
      ws.addRow([
        m.id, "2025-10-15 10:00:00", "2025-10-15 10:12:00", "anonymous", "",
        m.name, m.comp, m.pos, `demo_${m.id}@example.com`,
        ...m.scores.slice(0, 7), m.comments[0],
        ...m.scores.slice(7, 12), m.comments[1],
        ...m.scores.slice(12, 17), m.comments[2],
        m.comments[3], m.comments[4], m.comments[5]
      ]);
    });

    return wb;
  }

  async function runMockDemo(initialTab) {
    clearMessages();
    if (!ensureExcelJSReady()) return;
    try {
      const wb = buildMockWorkbook();
      await processWorkbook(wb, "RAW_SAMPLE_Synthetic.xlsx", initialTab);
      statusPanel.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (err) {
      console.error(err);
      showError(t("errDemoPrefix") + (err && err.message ? err.message : t("errParse")));
    }
  }

  async function downloadMockTemplate() {
    clearMessages();
    if (!ensureExcelJSReady()) return;
    try {
      const wb = buildMockWorkbook();
      const buffer = await wb.xlsx.writeBuffer();
      const blob = new Blob([buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      });
      triggerBlobDownload(blob, "RAW_SAMPLE_Demo.xlsx");
    } catch (err) {
      console.error(err);
      showError(t("errSamplePrefix") + (err && err.message ? err.message : t("errParse")));
    }
  }

  async function handleUploadedFile(file) {
    clearMessages();
    if (!ensureExcelJSReady()) return;
    if (!file || !file.name.toLowerCase().endsWith(".xlsx")) {
      showError(t("errExt"));
      return;
    }
    try {
      const arrayBuffer = await file.arrayBuffer();
      const workbook = new window.ExcelJS.Workbook();
      await workbook.xlsx.load(arrayBuffer);
      await processWorkbook(workbook, file.name);
    } catch (err) {
      console.error(err);
      showError((err && err.message) ? err.message : t("errParse"));
    }
  }

  // ==========================================
  // 4. 核心處理邏輯（ExcelJS 矩陣轉置 + 動態公式）
  // Contract: Caller MUST wrap invocation in try/catch.
  // ==========================================
  async function processWorkbook(workbook, sourceName, preferredTab) {
    const worksheet = workbook.worksheets[0];
    if (!worksheet) throw new Error(t("errEmptySheet"));

    let headers = [];
    const data = [];

    worksheet.eachRow((row, rowNumber) => {
      const rowData = [];
      row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
        rowData[colNumber - 1] = cell.value;
      });
      if (rowNumber === 1 && (!rowData[0] || String(rowData[0]).trim() === "")) return;
      if (headers.length === 0) {
        headers = rowData;
      } else {
        data.push(rowData);
      }
    });

    const getColIdx = (kw) => headers.findIndex((h) => String(h || "").includes(kw));
    const nameIdx = getColIdx("姓名");
    const compIdx = getColIdx("公司名稱");

    if (nameIdx === -1 || compIdx === -1) {
      throw new Error(t("errMissingCols"));
    }

    const cleanedData = data
      .filter((r) => r[nameIdx] !== null && r[nameIdx] !== undefined && String(r[nameIdx]).trim() !== "")
      .map((r) => {
        const pName = String(r[nameIdx]).trim();
        const cName = String(r[compIdx] || "未分類").trim();
        const stdPerson = CONFIG.PERSON_NAME_MAPPING[pName] || pName;
        const stdComp = CONFIG.COMPANY_MAPPING[cName] || cName;

        let compRank = CONFIG.COMPANY_ORDER.indexOf(stdComp);
        compRank = compRank === -1 ? 999 : compRank;

        const pList = CONFIG.PERSON_ORDER[stdComp] || [];
        let pRank = pList.indexOf(stdPerson);
        pRank = pRank === -1 ? 999 : pRank;

        return { raw: r, stdPerson, stdComp, compRank, pRank };
      });

    if (cleanedData.length === 0) {
      throw new Error(t("errNoRows"));
    }

    cleanedData.sort((a, b) => (a.compRank !== b.compRank ? a.compRank - b.compRank : a.pRank - b.pRank));

    // 建立輸出 Workbook
    const outWb = new window.ExcelJS.Workbook();
    const outWs = outWb.addWorksheet("客戶滿意度問卷調查分數");
    outWs.views = [{ showGridLines: true }];

    const fontTitle = { name: "Microsoft JhengHei", size: 14, bold: true, color: { argb: "FF1F4E79" } };
    const fontBold = { name: "Microsoft JhengHei", size: 10, bold: true };
    const fontReg = { name: "Microsoft JhengHei", size: 10 };
    const fontRed = { name: "Microsoft JhengHei", size: 10, bold: true, color: { argb: "FFFF0000" } };

    const alignCenter = { horizontal: "center", vertical: "middle", wrapText: true };
    const alignLeft = { horizontal: "left", vertical: "middle", wrapText: true };

    const borderThin = {
      top: { style: "thin", color: { argb: "FFBFBFBF" } },
      left: { style: "thin", color: { argb: "FFBFBFBF" } },
      bottom: { style: "thin", color: { argb: "FFBFBFBF" } },
      right: { style: "thin", color: { argb: "FFBFBFBF" } }
    };

    const fillGray = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF2F2F2" } };
    const fillAvg = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFF2CC" } };
    const fillHead = { type: "pattern", pattern: "solid", fgColor: { argb: "FFD9E1F2" } };

    const applyStyle = (cell, font, align, fill) => {
      cell.font = font || fontReg;
      cell.alignment = align || alignCenter;
      cell.border = borderThin;
      if (fill) cell.fill = fill;
    };

    outWs.getCell(1, 1).value = CONFIG.report_title;
    outWs.getCell(1, 1).font = fontTitle;

    applyStyle(outWs.getCell(3, 1), fontBold, alignCenter, fillGray);
    outWs.getCell(3, 1).value = "客戶名稱";
    applyStyle(outWs.getCell(5, 1), fontBold, alignCenter, fillGray);
    outWs.getCell(5, 1).value = "給分人士";

    CONFIG.SCORE_QUESTIONS.forEach((q, i) => {
      const r = 7 + i;
      const displayCat = q.catHeader !== undefined ? q.catHeader : q.cat;
      applyStyle(outWs.getCell(r, 1), fontReg, alignLeft);
      outWs.getCell(r, 1).value = q.label;
      applyStyle(outWs.getCell(r, 2), fontBold, alignCenter, displayCat ? fillGray : null);
      outWs.getCell(r, 2).value = displayCat;
    });

    applyStyle(outWs.getCell(24, 1), fontBold, alignLeft, fillGray);
    outWs.getCell(24, 1).value = "總分 (170分)";
    applyStyle(outWs.getCell(25, 1), fontBold, alignLeft, fillGray);
    outWs.getCell(25, 1).value = "各客戶代表-獨立平均分";
    applyStyle(outWs.getCell(28, 1), fontBold, alignCenter, fillGray);
    outWs.getCell(28, 1).value = "其他意見";

    CONFIG.TEXT_QUESTIONS.forEach((q, i) => {
      applyStyle(outWs.getCell(30 + i, 1), fontReg, alignLeft);
      outWs.getCell(30 + i, 1).value = q.label;
    });

    let currentCol = 3;
    const allCustomerCols = [];
    const grouped = {};
    cleanedData.forEach((d) => {
      if (!grouped[d.stdComp]) grouped[d.stdComp] = [];
      grouped[d.stdComp].push(d);
    });

    const getLet = (c) => outWs.getColumn(c).letter;

    let totalLowAlerts = 0;
    let grandScoreSum = 0;
    let grandScoreCount = 0;
    const groupNames = Object.keys(grouped);
    const scoreSummaryRows = CONFIG.SCORE_QUESTIONS.map((q) => ({
      label: q.label.replace("\n", " "),
      cat: q.cat,
      groupAvgs: {},
      groupHasLow: {},
      allVals: [],
      lowCount: 0
    }));
    const textFeedbackRows = [];
    const maxCommentLenByRow = [0, 0, 0, 0, 0, 0];

    for (const [compName, group] of Object.entries(grouped)) {
      const personCols = [];
      const groupScoresPerQ = CONFIG.SCORE_QUESTIONS.map(() => []);

      group.forEach((dataRow, pIdx) => {
        const personName = dataRow.stdPerson;
        personCols.push(currentCol);
        allCustomerCols.push(currentCol);

        applyStyle(outWs.getCell(3, currentCol), fontBold, alignCenter, fillGray);
        if (pIdx === 0) outWs.getCell(3, currentCol).value = compName;
        applyStyle(outWs.getCell(3, currentCol + 1), fontReg, alignCenter, fillGray);

        applyStyle(outWs.getCell(5, currentCol), fontBold, alignCenter, fillGray);
        outWs.getCell(5, currentCol).value = personName;
        applyStyle(outWs.getCell(5, currentCol + 1), fontReg, alignCenter, fillGray);

        applyStyle(outWs.getCell(6, currentCol), fontBold, alignCenter);
        outWs.getCell(6, currentCol).value = CONFIG.report_year;
        applyStyle(outWs.getCell(6, currentCol + 1), fontBold, alignCenter);
        outWs.getCell(6, currentCol + 1).value = CONFIG.last_year;

        let validCount = 0;
        CONFIG.SCORE_QUESTIONS.forEach((q, qIdx) => {
          const r = 7 + qIdx;
          const cIdx = getColIdx(q.kw);
          const val = cIdx !== -1 ? dataRow.raw[cIdx] : null;
          const num = parseFloat(val);
          const cellS = outWs.getCell(r, currentCol);
          if (!Number.isNaN(num)) {
            cellS.value = num;
            applyStyle(cellS, num < 7 ? fontRed : fontReg, alignCenter);
            validCount++;
            groupScoresPerQ[qIdx].push(num);
            scoreSummaryRows[qIdx].allVals.push(num);
            grandScoreSum += num;
            grandScoreCount++;
            if (num < 7) {
              totalLowAlerts++;
              scoreSummaryRows[qIdx].lowCount++;
              scoreSummaryRows[qIdx].groupHasLow[compName] = true;
            }
          } else {
            cellS.value = "--";
            applyStyle(cellS, fontReg, alignCenter);
          }
          applyStyle(outWs.getCell(r, currentCol + 1), fontReg, alignCenter);
          outWs.getCell(r, currentCol + 1).value = "--";
        });

        const letC = getLet(currentCol);
        applyStyle(outWs.getCell(24, currentCol), fontBold, alignCenter, fillGray);
        outWs.getCell(24, currentCol).value = { formula: `SUM(${letC}7:${letC}23)` };
        applyStyle(outWs.getCell(24, currentCol + 1), fontBold, alignCenter, fillGray);
        outWs.getCell(24, currentCol + 1).value = "--";

        const maxPts = validCount > 0 ? validCount * 10 : 170;
        const cellAvg = outWs.getCell(25, currentCol);
        applyStyle(cellAvg, fontBold, alignCenter, fillGray);
        cellAvg.value = { formula: `${letC}24/${maxPts}` };
        cellAvg.numFmt = "0.0%";
        applyStyle(outWs.getCell(25, currentCol + 1), fontBold, alignCenter, fillGray);
        outWs.getCell(25, currentCol + 1).value = "--";

        applyStyle(outWs.getCell(27, currentCol), fontBold, alignCenter, fillGray);
        if (pIdx === 0) outWs.getCell(27, currentCol).value = compName;
        applyStyle(outWs.getCell(27, currentCol + 1), fontReg, alignCenter, fillGray);
        applyStyle(outWs.getCell(28, currentCol), fontBold, alignCenter, fillGray);
        outWs.getCell(28, currentCol).value = personName;
        applyStyle(outWs.getCell(28, currentCol + 1), fontReg, alignCenter, fillGray);
        applyStyle(outWs.getCell(29, currentCol), fontBold, alignCenter);
        outWs.getCell(29, currentCol).value = CONFIG.report_year;
        applyStyle(outWs.getCell(29, currentCol + 1), fontReg, alignCenter);
        outWs.getCell(29, currentCol + 1).value = "--";

        CONFIG.TEXT_QUESTIONS.forEach((q, tIdx) => {
          const tIdxCol = getColIdx(q.kw);
          const tVal = tIdxCol !== -1 ? dataRow.raw[tIdxCol] : null;
          const tStr = (tVal !== null && tVal !== undefined && String(tVal).trim() !== "")
            ? String(tVal).trim()
            : "--";
          applyStyle(outWs.getCell(30 + tIdx, currentCol), fontReg, alignLeft);
          outWs.getCell(30 + tIdx, currentCol).value = tStr;
          applyStyle(outWs.getCell(30 + tIdx, currentCol + 1), fontReg, alignCenter);
          outWs.getCell(30 + tIdx, currentCol + 1).value = "--";
          if (tStr.length > maxCommentLenByRow[tIdx]) maxCommentLenByRow[tIdx] = tStr.length;
          if (tStr !== "--") {
            textFeedbackRows.push({ comp: compName, person: personName, qLabel: q.label, comment: tStr });
          }
        });

        currentCol += 2;
      });

      CONFIG.SCORE_QUESTIONS.forEach((_, qIdx) => {
        const arr = groupScoresPerQ[qIdx];
        scoreSummaryRows[qIdx].groupAvgs[compName] = arr.length
          ? arr.reduce((a, b) => a + b, 0) / arr.length
          : null;
      });

      const avgCol = currentCol;
      applyStyle(outWs.getCell(3, avgCol), fontBold, alignCenter, fillAvg);
      outWs.getCell(3, avgCol).value = `「${compName}」\n就每題目的平均分`;
      applyStyle(outWs.getCell(3, avgCol + 1), fontReg, alignCenter, fillAvg);
      applyStyle(outWs.getCell(5, avgCol), fontReg, alignCenter, fillAvg);
      applyStyle(outWs.getCell(5, avgCol + 1), fontReg, alignCenter, fillAvg);
      applyStyle(outWs.getCell(6, avgCol), fontBold, alignCenter, fillAvg);
      outWs.getCell(6, avgCol).value = CONFIG.report_year;
      applyStyle(outWs.getCell(6, avgCol + 1), fontBold, alignCenter);
      outWs.getCell(6, avgCol + 1).value = CONFIG.last_year;

      CONFIG.SCORE_QUESTIONS.forEach((_, qIdx) => {
        const r = 7 + qIdx;
        const targetCells = personCols.map((c) => `${getLet(c)}${r}`).join(",");
        const formula = personCols.length > 1 ? `AVERAGE(${targetCells})` : `${targetCells}`;
        const cAvg = outWs.getCell(r, avgCol);
        applyStyle(cAvg, fontBold, alignCenter, fillAvg);
        cAvg.value = { formula };
        cAvg.numFmt = "0.00";
        applyStyle(outWs.getCell(r, avgCol + 1), fontReg, alignCenter);
        outWs.getCell(r, avgCol + 1).value = "--";
      });

      applyStyle(outWs.getCell(24, avgCol), fontBold, alignCenter, fillAvg);
      outWs.getCell(24, avgCol).value = "--";
      applyStyle(outWs.getCell(24, avgCol + 1), fontBold, alignCenter);
      outWs.getCell(24, avgCol + 1).value = "--";
      applyStyle(outWs.getCell(25, avgCol), fontBold, alignCenter, fillAvg);
      outWs.getCell(25, avgCol).value = "--";
      applyStyle(outWs.getCell(25, avgCol + 1), fontBold, alignCenter);
      outWs.getCell(25, avgCol + 1).value = "--";

      currentCol += 2;
    }

    const totCol = currentCol;
    applyStyle(outWs.getCell(3, totCol), fontBold, alignCenter, fillHead);
    outWs.getCell(3, totCol).value = "每題總\n平均分";
    applyStyle(outWs.getCell(6, totCol), fontBold, alignCenter, fillHead);
    outWs.getCell(6, totCol).value = CONFIG.report_year;

    CONFIG.SCORE_QUESTIONS.forEach((_, qIdx) => {
      const r = 7 + qIdx;
      const targetCells = allCustomerCols.map((c) => `${getLet(c)}${r}`).join(",");
      const cTot = outWs.getCell(r, totCol);
      applyStyle(cTot, fontBold, alignCenter, fillHead);
      cTot.value = { formula: `AVERAGE(${targetCells})` };
      cTot.numFmt = "0.00";
    });
    applyStyle(outWs.getCell(24, totCol), fontBold, alignCenter, fillHead);
    outWs.getCell(24, totCol).value = "--";
    applyStyle(outWs.getCell(25, totCol), fontBold, alignCenter, fillHead);
    outWs.getCell(25, totCol).value = "--";

    // 修正為標準 ExcelJS API：getRow() + 中文友善列高估算 (/6, 上限 180)
    outWs.getColumn(1).width = 46;
    outWs.getColumn(2).width = 14;
    for (let c = 3; c <= currentCol; c++) {
      outWs.getColumn(c).width = 13;
    }
    outWs.getRow(3).height = 28;
    outWs.getRow(5).height = 24;
    for (let r = 7; r <= 25; r++) {
      outWs.getRow(r).height = 20;
    }
    for (let tIdx = 0; tIdx < 6; tIdx++) {
      const estLines = Math.max(2, Math.ceil(maxCommentLenByRow[tIdx] / 6));
      outWs.getRow(30 + tIdx).height = Math.min(180, Math.max(42, estLines * 14));
    }

    const buffer = await outWb.xlsx.writeBuffer();
    generatedBlob = new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    });

    previewState = {
      sourceName,
      totalResponses: cleanedData.length,
      groupNames,
      scoreSummaryRows,
      textFeedbackRows
    };

    document.getElementById("kpi-responses").textContent = String(cleanedData.length);
    document.getElementById("kpi-groups").textContent = String(groupNames.length);
    document.getElementById("kpi-overall").textContent = grandScoreCount
      ? (grandScoreSum / grandScoreCount).toFixed(2)
      : "--";
    document.getElementById("kpi-alerts").textContent = String(totalLowAlerts);

    updateStatusBanner(sourceName, cleanedData.length, groupNames.length);
    statusPanel.classList.remove("is-hidden");
    applyFilter(VALID_FILTERS.has(preferredTab) ? preferredTab : "ALL");
  }

  function exportGeneratedExcel() {
    if (!generatedBlob) {
      showError(t("errNoDataExport"));
      return;
    }
    triggerBlobDownload(generatedBlob, generatedFileName);
  }

  // ==========================================
  // 5. 即時預覽表格（100% 純 DOM 建構，零 innerHTML）
  // ==========================================
  function applyFilter(filterKey) {
    currentFilter = VALID_FILTERS.has(filterKey) ? filterKey : "ALL";
    filterButtons.forEach((btn) => {
      const isActive = btn.getAttribute("data-filter") === currentFilter;
      btn.classList.toggle("is-active", isActive);
      btn.setAttribute("aria-selected", isActive ? "true" : "false");
    });
    renderPreviewTable(currentFilter);
    syncUrlState();
  }

  function renderPreviewTable(filterKey) {
    if (!previewState) return;
    previewHead.replaceChildren();
    previewBody.replaceChildren();

    if (filterKey === "TEXT") {
      const headRow = document.createElement("tr");
      [t("thClientGroup"), t("thRespondent"), t("thCommentQ"), t("thFeedback")].forEach((label) => {
        headRow.appendChild(createEl("th", "", label));
      });
      previewHead.appendChild(headRow);

      if (previewState.textFeedbackRows.length === 0) {
        const emptyRow = document.createElement("tr");
        const emptyCell = createEl("td", "empty-cell", t("emptyText"));
        emptyCell.colSpan = 4;
        emptyRow.appendChild(emptyCell);
        previewBody.appendChild(emptyRow);
        return;
      }

      const frag = document.createDocumentFragment();
      previewState.textFeedbackRows.forEach((item) => {
        const tr = document.createElement("tr");
        tr.appendChild(createEl("td", "cell-bold cell-nowrap", item.comp));
        tr.appendChild(createEl("td", "cell-nowrap", item.person));
        tr.appendChild(createEl("td", "", item.qLabel));
        tr.appendChild(createEl("td", "", item.comment));
        frag.appendChild(tr);
      });
      previewBody.appendChild(frag);
      return;
    }

    // 評分矩陣表頭
    const headRow = document.createElement("tr");
    headRow.appendChild(createEl("th", "", t("thQuestion")));
    headRow.appendChild(createEl("th", "", t("thCategory")));
    previewState.groupNames.forEach((g) => {
      headRow.appendChild(createEl("th", "cell-center", g));
    });
    headRow.appendChild(createEl("th", "cell-center cell-avg", t("thOverall")));
    headRow.appendChild(createEl("th", "cell-center", t("thAlerts")));
    previewHead.appendChild(headRow);

    let rows = previewState.scoreSummaryRows;
    if (filterKey === "LOW") {
      rows = rows.filter((r) => r.lowCount > 0);
    } else if (filterKey !== "ALL") {
      const targetCat = CONFIG.CATEGORY_FILTER_MAP[filterKey];
      rows = rows.filter((r) => r.cat === targetCat);
    }

    if (rows.length === 0) {
      const emptyRow = document.createElement("tr");
      const emptyCell = createEl("td", "empty-cell", t("emptyFilter"));
      emptyCell.colSpan = previewState.groupNames.length + 4;
      emptyRow.appendChild(emptyCell);
      previewBody.appendChild(emptyRow);
      return;
    }

    const frag = document.createDocumentFragment();
    rows.forEach((r) => {
      const tr = document.createElement("tr");
      tr.appendChild(createEl("td", "cell-q", r.label));

      const catTd = createEl("td", "cell-nowrap");
      catTd.appendChild(createEl("span", "cat-pill", r.cat));
      tr.appendChild(catTd);

      previewState.groupNames.forEach((g) => {
        const val = r.groupAvgs[g];
        const hasLow = Boolean(r.groupHasLow[g]);
        if (val === null || val === undefined) {
          tr.appendChild(createEl("td", "cell-center cell-muted", "--"));
        } else {
          const text = val.toFixed(2) + (hasLow ? " ⚠️" : "");
          const cls = (val < 7 || hasLow) ? "cell-center cell-low" : "cell-center";
          tr.appendChild(createEl("td", cls, text));
        }
      });

      const overall = r.allVals.length
        ? (r.allVals.reduce((a, b) => a + b, 0) / r.allVals.length).toFixed(2)
        : "--";
      tr.appendChild(createEl("td", "cell-center cell-avg", overall));

      const alertTd = createEl("td", "cell-center");
      if (r.lowCount > 0) {
        alertTd.appendChild(createEl("span", "alert-pill", String(r.lowCount)));
      } else {
        alertTd.appendChild(createEl("span", "ok-count", "0"));
      }
      tr.appendChild(alertTd);

      frag.appendChild(tr);
    });
    previewBody.appendChild(frag);
  }

  // ==========================================
  // 6. 事件綁定與 URL 白名單初始化
  // ==========================================
  langBtn.addEventListener("click", () => {
    applyLanguage(currentLang === "tc" ? "en" : "tc", true);
  });

  btnRunDemo.addEventListener("click", () => runMockDemo("ALL"));
  btnDownloadSample.addEventListener("click", downloadMockTemplate);
  btnPurgeRam.addEventListener("click", purgeSessionMemory);
  btnDownloadReport.addEventListener("click", exportGeneratedExcel);

  filterButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      applyFilter(btn.getAttribute("data-filter"));
    });
  });

  dropZone.addEventListener("click", () => fileInput.click());
  dropZone.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      fileInput.click();
    }
  });
  dropZone.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropZone.classList.add("drop-active");
  });
  dropZone.addEventListener("dragleave", () => {
    dropZone.classList.remove("drop-active");
  });
  dropZone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropZone.classList.remove("drop-active");
    if (e.dataTransfer && e.dataTransfer.files.length) {
      handleUploadedFile(e.dataTransfer.files[0]);
    }
  });
  fileInput.addEventListener("change", (e) => {
    if (e.target.files && e.target.files.length) {
      handleUploadedFile(e.target.files[0]);
    }
    fileInput.value = "";
  });

  // 讀取 URL 白名單參數（支援 ?lang=en&demo=1&tab=LOW）
  function initFromUrl() {
    const params = new URLSearchParams(window.location.search);
    const rawLang = params.get("lang");
    const rawTab = params.get("tab");
    const rawDemo = params.get("demo");

    const initLang = VALID_LANGS.has(rawLang) ? rawLang : "tc";
    const initTab = VALID_FILTERS.has(rawTab) ? rawTab : "ALL";
    applyLanguage(initLang, false);

    if (rawDemo === "1") {
      runMockDemo(initTab);
    }
  }

  initFromUrl();
})();
