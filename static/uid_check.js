(() => {
  const labelsInput = document.getElementById("uid-labels");
  if (!labelsInput) return;
  const $ = id => document.getElementById(id);
  const labelsFile = $("uid-labels-file");
  labelsFile.addEventListener("change", async () => {
    const file = labelsFile.files && labelsFile.files[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".txt") || file.size > 2 * 1024 * 1024) {
      $("uid-status").textContent = "Chỉ nhận file TXT tối đa 2 MB.";
      labelsFile.value = "";
      return;
    }
    const content = await file.text();
    const rows = content.split(/\\r?\\n/).map(x => x.trim()).filter(Boolean);
    if (rows.some(x => /[|:]/.test(x))) {
      $("uid-status").textContent = "File chỉ được chứa nhãn/tên tài khoản, không chứa TK|MK hoặc mật khẩu.";
      labelsFile.value = "";
      return;
    }
    labelsInput.value = rows.join("\\n");
    $("uid-status").textContent = "Đã đọc " + rows.length + " nhãn từ file TXT. Nhấn Nạp danh sách.";
  });
  let labels = [], index = 0, results = [], checking = false, checkedCurrent = false;

  function update() {
    $("uid-current-label").textContent = labels[index] || "Đã hết danh sách";
    $("uid-position").textContent = labels.length ? (index + 1) + " / " + labels.length : "0 / 0";
    $("uid-next").disabled = !labels.length || index >= labels.length - 1 || checking;
  }
  function render() {
    $("uid-result-count").textContent = results.length + " KẾT QUẢ";
    $("uid-result-note").textContent = results.length ? "Đã kiểm tra " + results.length + " UID" : "Chưa kiểm tra UID nào";
    $("uid-copy").disabled = $("uid-export").disabled = !results.length;
    const root = $("uid-results"); root.replaceChildren();
    if (!results.length) {
      const empty = document.createElement("div"); empty.className = "empty-admin";
      empty.textContent = "Chưa có kết quả."; root.appendChild(empty); return;
    }
    results.forEach(row => {
      const item = document.createElement("div"); item.className = "uid-result-row";
      const main = document.createElement("div"); main.className = "uid-result-main";
      const title = document.createElement("strong"); title.textContent = row.label + " · UID " + row.uid;
      const detail = document.createElement("span"); detail.textContent = row.message + (row.charName ? " · " + row.charName : "");
      const badge = document.createElement("span"); badge.className = "uid-result-badge " + row.status;
      badge.textContent = row.status === "found" ? "CÓ BẢN GHI" : "KHÔNG TÌM THẤY";
      main.append(title, detail); item.append(main, badge); root.appendChild(item);
    });
  }
  async function check(uid) {
    if (checking || checkedCurrent) return;
    const label = labels[index];
    if (!label) { $("uid-status").textContent = "Hãy nạp danh sách nhãn trước."; return; }
    checking = true; $("uid-manual-check").disabled = true; update();
    $("uid-status").textContent = "Đang tra cứu UID " + uid + " cho " + label + "...";
    try {
      const c = await fetch("/api/csrf"); const cd = await c.json();
      if (!c.ok || !cd.csrf_token) throw new Error("Không lấy được mã bảo mật. Hãy tải lại trang.");
      const r = await fetch("/api/uid-check", {
        method:"POST", headers:{"Content-Type":"application/json","X-CSRF-Token":cd.csrf_token},
        body:JSON.stringify({uid,label})
      });
      const d = await r.json(); if (!r.ok) throw new Error(d.error || "Không thể kiểm tra UID.");
      results.push(d); checkedCurrent = true; render();
      $("uid-status").textContent = "Đã kiểm tra " + label + ". Đăng xuất Garena, đăng nhập tài khoản tiếp theo rồi nhấn “Tài khoản tiếp theo”.";
    } catch(e) { $("uid-status").textContent = e.message; }
    finally { checking = false; $("uid-manual-check").disabled = false; update(); }
  }
  $("uid-load").addEventListener("click", () => {
    const values = labelsInput.value.split(/\r?\n/).map(x => x.trim()).filter(Boolean);
    if (!values.length) { $("uid-status").textContent = "Hãy nhập ít nhất một nhãn tài khoản."; return; }
    if (values.some(x => /[|:]/.test(x))) { $("uid-status").textContent = "Chỉ nhập nhãn tài khoản; không dán TK|MK hoặc mật khẩu vào đây."; return; }
    labels = values; index = 0; results = []; checkedCurrent = false; render(); update();
    $("uid-status").textContent = "Đã nạp " + labels.length + " nhãn. Đăng nhập thủ công tài khoản đầu tiên trên Cộng đồng.";
  });
  $("uid-next").addEventListener("click", () => {
    if (index >= labels.length - 1) return;
    index++; checkedCurrent = false; update();
    $("uid-status").textContent = "Đến lượt " + labels[index] + ". Hãy đổi tài khoản trên tab Cộng đồng.";
  });
  $("uid-open-community").addEventListener("click", () => {
    window.open("https://congdong.lienquan.garena.vn/", "_blank", "noopener");
    $("uid-status").textContent = "Đã mở Cộng đồng. Sau khi bạn đăng nhập, tiện ích sẽ tự gửi UID về đây.";
  });
  $("uid-manual-check").addEventListener("click", () => {
    const uid = $("uid-manual").value.trim();
    if (!/^\d{8,22}$/.test(uid)) { $("uid-status").textContent = "UID phải gồm 8–22 chữ số."; return; }
    check(uid);
  });
  window.addEventListener("message", event => {
    if (event.source !== window || !event.data || event.data.source !== "lq-uid-bridge" || event.data.type !== "UID_FOUND") return;
    const uid = String(event.data.uid || "").trim();
    if (!/^\d{8,22}$/.test(uid)) return;
    $("uid-manual").value = uid; check(uid);
  });
  function exportText() {
    return results.map(x => x.label + "---" + x.message + " (UID " + x.uid + ")").join("\n");
  }
  $("uid-copy").addEventListener("click", async () => {
    if (!results.length) return;
    try { await navigator.clipboard.writeText(exportText()); $("uid-copy").textContent = "Đã sao chép ✓"; }
    catch { $("uid-status").textContent = "Không thể sao chép tự động."; }
  });
  $("uid-export").addEventListener("click", () => {
    if (!results.length) return;
    const blob = new Blob(["\uFEFF" + exportText() + "\n"], {type:"text/plain;charset=utf-8"});
    const url = URL.createObjectURL(blob); const a = document.createElement("a");
    a.href = url; a.download = "lq-uid-check-results.txt"; a.click(); URL.revokeObjectURL(url);
  });
  update();
})();
