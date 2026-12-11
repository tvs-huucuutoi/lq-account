(() => {
  const category = window.LQ_ADMIN_ACCOUNT_CATEGORY || null;
  const summaryStatus = document.getElementById("admin-library-status");
  const summaryRefresh = document.getElementById("admin-library-refresh");
  const countNodes = {
    all: document.getElementById("library-count-all"),
    ss: document.getElementById("library-count-ss"),
    sss: document.getElementById("library-count-sss"),
    anime: document.getElementById("library-count-anime")
  };
  const filesTotalNode = document.getElementById("library-files-total");
  const filesScannedNode = document.getElementById("library-files-scanned");
  const filesSkippedNode = document.getElementById("library-files-skipped");
  const skippedListNode = document.getElementById("library-skipped-list");
  const listNode = document.getElementById("admin-account-list");
  const listCount = document.getElementById("admin-account-count");
  const listStatus = document.getElementById("admin-account-status");
  const filterInput = document.getElementById("admin-account-filter");
  const refreshList = document.getElementById("admin-account-refresh");
  const downloadList = document.getElementById("admin-account-download");
  let accountRows = [];

  async function loadSummary() {
    if (!summaryStatus) return;
    summaryStatus.textContent = "Đang quét toàn bộ kho dữ liệu...";
    if (summaryRefresh) summaryRefresh.disabled = true;
    try {
      const response = await fetch("/api/admin/library-summary", {
        headers: { "Accept": "application/json" },
        credentials: "same-origin"
      });
      const contentType = response.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) {
        const body = (await response.text()).slice(0, 180).replace(/\\s+/g, " ");
        if (response.redirected || /login|đăng nhập/i.test(response.url + " " + body)) {
          throw new Error("Phiên Admin đã hết hạn hoặc chưa đăng nhập. Hãy đăng nhập Admin rồi tải lại trang.");
        }
        throw new Error("Máy chủ không trả JSON (HTTP " + response.status + "). Có thể Render đang deploy hoặc API gặp lỗi. " + body);
      }
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Không thể tải thống kê (HTTP " + response.status + ").");
      countNodes.all.textContent = Number(data.total || 0).toLocaleString("vi-VN");
      countNodes.ss.textContent = Number(data.ss || 0).toLocaleString("vi-VN");
      countNodes.sss.textContent = Number(data.sss || 0).toLocaleString("vi-VN");
      countNodes.anime.textContent = Number(data.anime || 0).toLocaleString("vi-VN");
      if (filesTotalNode) filesTotalNode.textContent = Number(data.total_files || 0).toLocaleString("vi-VN");
      if (filesScannedNode) filesScannedNode.textContent = Number(data.scanned_files || 0).toLocaleString("vi-VN");
      const skipped = Array.isArray(data.skipped_files) ? data.skipped_files : [];
      if (filesSkippedNode) filesSkippedNode.textContent = skipped.length.toLocaleString("vi-VN");
      if (skippedListNode) {
        skippedListNode.replaceChildren();
        if (skipped.length) {
          const heading = document.createElement("p");
          heading.textContent = "Các file chưa được đọc:";
          skippedListNode.appendChild(heading);
          const list = document.createElement("ul");
          skipped.forEach(name => {
            const item = document.createElement("li");
            item.textContent = name;
            list.appendChild(item);
          });
          skippedListNode.appendChild(list);
        } else {
          skippedListNode.textContent = "Không có file nào bị bỏ qua hoặc báo lỗi.";
        }
      }
      summaryStatus.textContent = "Đã đọc " + Number(data.scanned_files || 0).toLocaleString("vi-VN") +
        "/" + Number(data.total_files || 0).toLocaleString("vi-VN") + " file trong kho.";
    } catch (error) {
      summaryStatus.textContent = error.message;
      Object.values(countNodes).forEach(node => { if (node) node.textContent = "—"; });
    } finally {
      if (summaryRefresh) summaryRefresh.disabled = false;
    }
  }

  function skinText(skins) {
    if (Array.isArray(skins)) return skins.join(", ");
    if (!skins || typeof skins !== "object") return "";
    return Object.entries(skins)
      .filter(([, names]) => Array.isArray(names) && names.length)
      .map(([label, names]) => label + ": " + names.join(", "))
      .join(" | ");
  }

  function skinCount(skins) {
    if (Array.isArray(skins)) return skins.length;
    if (!skins || typeof skins !== "object") return 0;
    return Object.values(skins).reduce(
      (total, names) => total + (Array.isArray(names) ? names.length : 0), 0
    );
  }

  function getVisibleAccounts() {
    const needle = (filterInput?.value || "").trim().toLocaleLowerCase();
    return needle ? accountRows.filter(row =>
      row.account.toLocaleLowerCase().includes(needle) ||
      skinText(row.skins).toLocaleLowerCase().includes(needle)
    ) : accountRows;
  }

  function renderAccounts() {
    if (!listNode) return;
    const visible = getVisibleAccounts();
    listNode.replaceChildren();
    if (!visible.length) {
      const empty = document.createElement("div");
      empty.className = "admin-account-empty";
      empty.textContent = accountRows.length ? "Không có kết quả khớp bộ lọc." : "Không tìm thấy tài khoản trong danh mục này.";
      listNode.appendChild(empty);
    } else {
      const table = document.createElement("table");
      table.className = "admin-account-table";
      const thead = document.createElement("thead");
      const headRow = document.createElement("tr");
      ["TÀI KHOẢN | MẬT KHẨU", "SKIN", "SỐ LƯỢNG SKIN"].forEach(label => {
        const th = document.createElement("th");
        th.textContent = label;
        headRow.appendChild(th);
      });
      thead.appendChild(headRow);
      table.appendChild(thead);
      const tbody = document.createElement("tbody");
      visible.forEach(item => {
        const tr = document.createElement("tr");
        const accountCell = document.createElement("td");
        accountCell.className = "account-pair-cell";
        accountCell.textContent = item.account;
        const skinCell = document.createElement("td");
        skinCell.className = "account-skin-cell";
        skinCell.textContent = skinText(item.skins) || "Không có tên skin trong dữ liệu";
        const countCell = document.createElement("td");
        countCell.className = "account-skin-count-cell";
        countCell.textContent = skinCount(item.skins).toLocaleString("vi-VN");
        tr.append(accountCell, skinCell, countCell);
        tbody.appendChild(tr);
      });
      table.appendChild(tbody);
      listNode.appendChild(table);
    }
    listCount.textContent = visible.length.toLocaleString("vi-VN") + " / " + accountRows.length.toLocaleString("vi-VN") + " tài khoản";
  }

  async function loadAccounts() {
    if (!listNode || !category) return;
    listStatus.textContent = "Đang quét kho dữ liệu...";
    if (refreshList) refreshList.disabled = true;
    try {
      const response = await fetch("/api/admin/library-accounts/" + encodeURIComponent(category), {
        headers: { "Accept": "application/json" },
        credentials: "same-origin"
      });
      const contentType = response.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) {
        const body = (await response.text()).slice(0, 180).replace(/\\s+/g, " ");
        if (response.redirected || /login|đăng nhập/i.test(response.url + " " + body)) {
          throw new Error("Phiên Admin đã hết hạn hoặc chưa đăng nhập. Hãy đăng nhập Admin rồi tải lại trang.");
        }
        throw new Error("Máy chủ không trả JSON (HTTP " + response.status + "). Có thể Render đang deploy hoặc API gặp lỗi. " + body);
      }
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Không thể tải danh sách (HTTP " + response.status + ").");
      accountRows = data.rows || (data.accounts || []).map(account => ({account, skins: []}));
      renderAccounts();
      listStatus.textContent = "Đã quét " + data.scanned_files + " file" +
        (data.skipped_files && data.skipped_files.length ? " • Bỏ qua " + data.skipped_files.length + " file lỗi" : "");
    } catch (error) {
      listStatus.textContent = error.message;
      listNode.textContent = error.message;
    } finally {
      if (refreshList) refreshList.disabled = false;
    }
  }

  if (summaryStatus) {
    loadSummary();
    window.addEventListener("lq-library-updated", loadSummary);
    if (summaryRefresh) summaryRefresh.addEventListener("click", loadSummary);
  }
  if (listNode) {
    loadAccounts();
    if (refreshList) refreshList.addEventListener("click", loadAccounts);
    if (filterInput) filterInput.addEventListener("input", renderAccounts);
    if (downloadList) downloadList.addEventListener("click", () => {
      // Export only rows currently visible after the search/filter, as TK|MK pairs.
      const visible = getVisibleAccounts();
      if (!visible.length) {
        listStatus.textContent = "Không có tài khoản phù hợp để xuất.";
        return;
      }
      const lines = visible
        .map(row => String(row.account || "").trim())
        .filter(account => /^[^|\\s]+\\|[^|\\s]+$/.test(account));
      if (!lines.length) {
        listStatus.textContent = "Không có cặp TK|MK hợp lệ để xuất.";
        return;
      }
      const blob = new Blob(["\uFEFF" + lines.join("\n") + "\n"], {type:"text/plain;charset=utf-8"});
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "lq-account-" + category + ".txt";
      anchor.click();
      URL.revokeObjectURL(url);
    });
  }
})();