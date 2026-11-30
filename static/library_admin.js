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
      const response = await fetch("/api/admin/library-summary");
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Không thể tải thống kê.");
      countNodes.all.textContent = Number(data.total || 0).toLocaleString("vi-VN");
      countNodes.ss.textContent = Number(data.ss || 0).toLocaleString("vi-VN");
      countNodes.sss.textContent = Number(data.sss || 0).toLocaleString("vi-VN");
      countNodes.anime.textContent = Number(data.anime || 0).toLocaleString("vi-VN");
      summaryStatus.textContent = "Đã quét " + data.scanned_files + " file" +
        (data.skipped_files && data.skipped_files.length ? " • Bỏ qua " + data.skipped_files.length + " file lỗi" : "");
    } catch (error) {
      summaryStatus.textContent = error.message;
      Object.values(countNodes).forEach(node => { if (node) node.textContent = "—"; });
    } finally {
      if (summaryRefresh) summaryRefresh.disabled = false;
    }
  }

  function renderAccounts() {
    if (!listNode) return;
    const needle = (filterInput?.value || "").trim().toLocaleLowerCase();
    const visible = needle ? accountRows.filter(value => value.toLocaleLowerCase().includes(needle)) : accountRows;
    listNode.replaceChildren();
    if (!visible.length) {
      const empty = document.createElement("div");
      empty.className = "admin-account-empty";
      empty.textContent = accountRows.length ? "Không có tài khoản khớp bộ lọc." : "Không tìm thấy tài khoản trong danh mục này.";
      listNode.appendChild(empty);
    } else {
      const fragment = document.createDocumentFragment();
      visible.forEach(value => {
        const row = document.createElement("div");
        row.className = "admin-account-row";
        row.textContent = value;
        fragment.appendChild(row);
      });
      listNode.appendChild(fragment);
    }
    listCount.textContent = visible.length.toLocaleString("vi-VN") + " / " + accountRows.length.toLocaleString("vi-VN") + " tài khoản";
  }

  async function loadAccounts() {
    if (!listNode || !category) return;
    listStatus.textContent = "Đang quét kho dữ liệu...";
    if (refreshList) refreshList.disabled = true;
    try {
      const response = await fetch("/api/admin/library-accounts/" + encodeURIComponent(category));
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Không thể tải danh sách.");
      accountRows = data.accounts || [];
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
      if (!accountRows.length) return;
      const blob = new Blob(["\uFEFF" + accountRows.join("\n") + "\n"], {type:"text/plain;charset=utf-8"});
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "lq-account-" + category + ".txt";
      anchor.click();
      URL.revokeObjectURL(url);
    });
  }
})();