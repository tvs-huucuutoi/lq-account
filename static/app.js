(() => {
  const form = document.getElementById("generator-form");
  if (!form) return;

  const quantity = document.getElementById("quantity");
  const quantityValue = document.getElementById("quantity-value");
  const button = document.getElementById("generate-button");
  const empty = document.getElementById("empty-state");
  const content = document.getElementById("result-content");
  const preview = document.getElementById("result-preview");
  const count = document.getElementById("result-count");
  const status = document.getElementById("status-text");
  const progress = document.getElementById("progress-bar");
  const download = document.getElementById("download-button");
  const copy = document.getElementById("copy-button");
  let generated = [];

  quantity.addEventListener("input", () => quantityValue.textContent = Number(quantity.value).toLocaleString("vi-VN"));

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    button.disabled = true;
    button.innerHTML = '<span class="spinner"></span> ĐANG TẠO...';
    status.textContent = "Đang xử lý yêu cầu";
    progress.style.width = "25%";

    try {
      const csrfResponse = await fetch("/api/csrf");
      const csrfData = await csrfResponse.json();
      const response = await fetch("/api/generate", {
        method: "POST",
        headers: {"Content-Type": "application/json", "X-CSRF-Token": csrfData.csrf_token},
        body: JSON.stringify({
          quantity: Number(quantity.value),
          username_length: Number(document.getElementById("username-length").value),
          password_length: Number(document.getElementById("password-length").value)
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Không thể tạo dữ liệu.");

      generated = data.results;
      preview.textContent = generated.slice(0, 12).join("\n") + (generated.length > 12 ? "\n…" : "");
      count.textContent = `${data.count.toLocaleString("vi-VN")} DÒNG`;
      document.getElementById("success-message").textContent = `Đã tạo ${data.count.toLocaleString("vi-VN")} cặp dữ liệu`;
      empty.classList.add("hidden");
      content.classList.remove("hidden");
      progress.style.width = "100%";
      status.textContent = data.passwords_visible
        ? "Hoàn tất • Admin được xem và tải mật khẩu."
        : "Hoàn tất • Mật khẩu đã được ẩn; chỉ admin đăng nhập mới xem được.";
    } catch (error) {
      status.textContent = error.message;
      progress.style.width = "0%";
      alert(error.message);
    } finally {
      button.disabled = false;
      button.innerHTML = '<span>✦</span> TẠO DỮ LIỆU <span class="button-arrow">→</span>';
    }
  });

  download.addEventListener("click", () => {
    if (!generated.length) return;
    const blob = new Blob([generated.join("\n") + "\n"], {type: "text/plain;charset=utf-8"});
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "lq-account-data.txt";
    a.click();
    URL.revokeObjectURL(url);
  });

  copy.addEventListener("click", async () => {
    if (!generated.length) return;
    try {
      await navigator.clipboard.writeText(generated.join("\n"));
      copy.textContent = "Đã sao chép ✓";
      setTimeout(() => copy.textContent = "Sao chép", 1500);
    } catch {
      alert("Trình duyệt không cho phép sao chép tự động.");
    }
  });
})();


(() => {
  const form = document.getElementById("filter-form");
  if (!form) return;
  const fileInput = document.getElementById("filter-file");
  const button = document.getElementById("filter-button");
  const output = document.getElementById("filter-output");
  const preview = document.getElementById("filter-preview");
  const summary = document.getElementById("filter-summary");
  const status = document.getElementById("filter-status");
  const download = document.getElementById("filter-download");
  let filteredLines = [];

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;
    const ext = file.name.split(".").pop().toLowerCase();
    if (!["txt", "docx"].includes(ext)) {
      status.textContent = "Chỉ hỗ trợ file TXT hoặc DOCX.";
      return;
    }
    button.disabled = true;
    button.textContent = "ĐANG ĐỌC VÀ LỌC...";
    status.textContent = "Đang xử lý file...";
    const formData = new FormData();
    formData.append("file", file);
    try {
      const csrfResponse = await fetch("/api/csrf");
      const csrfData = await csrfResponse.json();
      const response = await fetch("/api/filter-file", {
        method: "POST",
        headers: {"X-CSRF-Token": csrfData.csrf_token},
        body: formData
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Không thể lọc file.");
      filteredLines = data.results;
      preview.textContent = filteredLines.slice(0, 100).join("\n") +
        (filteredLines.length > 100 ? "\n… (còn " + (filteredLines.length - 100).toLocaleString("vi-VN") + " dòng)" : "");
      summary.textContent = "Đã trích xuất " + data.count.toLocaleString("vi-VN") +
        " dòng • Bỏ qua " + data.skipped.toLocaleString("vi-VN") + " dòng không hợp lệ.";
      output.classList.remove("hidden");
      status.textContent = data.count ? "Lọc hoàn tất." : "Không tìm thấy dòng đúng định dạng.";
    } catch (error) {
      status.textContent = error.message;
      alert(error.message);
    } finally {
      button.disabled = false;
      button.innerHTML = '⌕ LỌC NỘI DUNG <span class="button-arrow">→</span>';
    }
  });

  download.addEventListener("click", () => {
    if (!filteredLines.length) return;
    const blob = new Blob(["\uFEFF" + filteredLines.join("\n") + "\n"], {type: "text/plain;charset=utf-8"});
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "lq-account-filtered.txt";
    anchor.click();
    URL.revokeObjectURL(url);
  });

})();


(() => {
  const form = document.getElementById("keyword-search-form");
  if (!form) return;
  const fileInput = document.getElementById("filter-file");
  const button = document.getElementById("keyword-search-button");
  const output = document.getElementById("keyword-output");
  const preview = document.getElementById("keyword-preview");
  const summary = document.getElementById("keyword-summary");
  const status = document.getElementById("keyword-status");
  const download = document.getElementById("keyword-download");
  let matches = [];

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const file = fileInput.files && fileInput.files[0];
    if (!file) {
      status.textContent = "Hãy chọn file ở mục 01 trước.";
      return;
    }
    const keywords = {
      ss: document.getElementById("keyword-ss").value.trim(),
      sss: document.getElementById("keyword-sss").value.trim(),
      skin: document.getElementById("keyword-skin").value.trim()
    };
    if (!keywords.ss && !keywords.sss && !keywords.skin) {
      status.textContent = "Hãy nhập ít nhất một từ khóa.";
      return;
    }

    button.disabled = true;
    button.textContent = "ĐANG TÌM KIẾM...";
    status.textContent = "Đang quét nội dung file...";
    const formData = new FormData();
    formData.append("file", file);
    Object.entries(keywords).forEach(([key, value]) => formData.append(key, value));

    try {
      const csrfResponse = await fetch("/api/csrf");
      const csrfData = await csrfResponse.json();
      const response = await fetch("/api/search-filter", {
        method: "POST",
        headers: {"X-CSRF-Token": csrfData.csrf_token},
        body: formData
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Không thể tìm kiếm file.");
      matches = data.results || [];
      preview.textContent = matches.slice(0, 100).join("\n") +
        (matches.length > 100 ? "\n… (còn " + (matches.length - 100).toLocaleString("vi-VN") + " dòng)" : "");
      summary.textContent = "Tìm thấy " + data.count.toLocaleString("vi-VN") +
        " tài khoản khớp • Điều kiện OR.";
      output.classList.remove("hidden");
      status.textContent = matches.length ? "Tìm kiếm hoàn tất." : "Không tìm thấy tài khoản khớp.";
    } catch (error) {
      status.textContent = error.message;
      alert(error.message);
    } finally {
      button.disabled = false;
      button.innerHTML = '⌕ TÌM VÀ LẤY TK|MK <span class="button-arrow">→</span>';
    }
  });

  download.addEventListener("click", () => {
    if (!matches.length) return;
    const blob = new Blob(["\uFEFF" + matches.join("\n") + "\n"], {type: "text/plain;charset=utf-8"});
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "lq-account-search-results.txt";
    anchor.click();
    URL.revokeObjectURL(url);
  });
})();


(() => {
  const uploadForm = document.getElementById("library-upload-form");
  const searchForm = document.getElementById("stored-keyword-search-form");
  if (!uploadForm && !searchForm) return;
  const fileInput = document.getElementById("library-file");
  const uploadButton = document.getElementById("library-upload-button");
  const uploadStatus = document.getElementById("library-upload-status");
  const listNode = document.getElementById("stored-file-list");
  const listStatus = document.getElementById("library-list-status");
  const refreshButton = document.getElementById("library-refresh");
  const searchButton = document.getElementById("stored-keyword-search-button");
  const searchStatus = document.getElementById("stored-keyword-status");
  const output = document.getElementById("stored-keyword-output");
  const summary = document.getElementById("stored-keyword-summary");
  const preview = document.getElementById("stored-keyword-preview");
  const download = document.getElementById("stored-keyword-download");
  let matches = [];
  async function csrfToken() {
    const r = await fetch("/api/csrf"); const d = await r.json();
    if (!r.ok || !d.csrf_token) throw new Error("Không lấy được mã bảo mật. Hãy tải lại trang.");
    return d.csrf_token;
  }
  async function loadFiles() {
    listStatus.textContent = "Đang tải danh sách...";
    listNode.replaceChildren();
    try {
      const r = await fetch("/api/stored-files"); const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Không thể tải danh sách file.");
      const files = d.files || [];
      if (!files.length) {
        const e = document.createElement("div"); e.className = "empty-admin";
        e.textContent = "Kho chưa có file nào. Hãy tải file TXT hoặc DOCX lên ở mục 01.";
        listNode.appendChild(e);
      }
      files.forEach(file => {
        const row = document.createElement("div"); row.className = "stored-file-row";
        const info = document.createElement("div"); info.className = "stored-file-info";
        const name = document.createElement("strong"); name.textContent = file.name;
        const meta = document.createElement("span");
        const size = Number(file.size || 0);
        meta.textContent = size ? (size < 1048576 ? (size/1024).toFixed(1)+" KB" : (size/1048576).toFixed(2)+" MB") : "Dung lượng không rõ";
        info.append(name, meta);
        const del = document.createElement("button"); del.type = "button"; del.className = "small-action danger-action"; del.textContent = "Xóa";
        del.addEventListener("click", async () => {
          if (!confirm("Xóa file " + file.name + " khỏi kho lưu trữ?")) return;
          del.disabled = true;
          try {
            const token = await csrfToken();
            const dr = await fetch("/api/stored-files", {method:"DELETE",headers:{"Content-Type":"application/json","X-CSRF-Token":token},body:JSON.stringify({path:file.path})});
            const dd = await dr.json(); if (!dr.ok) throw new Error(dd.error || "Không thể xóa file.");
            await loadFiles(); window.dispatchEvent(new Event("lq-library-updated")); listStatus.textContent = "Đã xóa file khỏi kho.";
          } catch(e) { alert(e.message); del.disabled = false; }
        });
        row.append(info,del); listNode.appendChild(row);
      });
      listStatus.textContent = files.length + " file trong kho chung — tìm kiếm sẽ quét tất cả.";
    } catch(e) {
      listStatus.textContent = e.message;
      const w=document.createElement("div"); w.className="error-box"; w.textContent=e.message; listNode.appendChild(w);
    }
  }
  if (uploadForm) {
  uploadForm.addEventListener("submit", async event => {
    event.preventDefault(); const file=fileInput.files && fileInput.files[0]; if(!file) return;
    const ext=file.name.split(".").pop().toLowerCase();
    if(!["txt","docx"].includes(ext)){uploadStatus.textContent="Chỉ hỗ trợ TXT hoặc DOCX.";return;}
    if(file.size>25*1024*1024){uploadStatus.textContent="File vượt quá giới hạn 25 MB.";return;}
    uploadButton.disabled=true; uploadButton.textContent="ĐANG TẢI LÊN..."; uploadStatus.textContent="Đang lưu file vào kho chung...";
    try {
      const token=await csrfToken(); const fd=new FormData(); fd.append("file",file);
      const r=await fetch("/api/stored-files",{method:"POST",headers:{"X-CSRF-Token":token},body:fd});
      const d=await r.json(); if(!r.ok) throw new Error(d.error||"Không thể lưu file.");
      fileInput.value=""; uploadStatus.textContent="Đã lưu "+d.name+" vào kho chung."; await loadFiles(); window.dispatchEvent(new Event("lq-library-updated"));
    } catch(e){uploadStatus.textContent=e.message;alert(e.message);}
    finally{uploadButton.disabled=false;uploadButton.innerHTML='↑ TẢI FILE LÊN KHO <span class="button-arrow">→</span>';}
  });
  if (refreshButton) refreshButton.addEventListener("click",loadFiles);
  }
  if (searchForm) searchForm.addEventListener("submit",async event=>{
    event.preventDefault();
    const keywords={ss:document.getElementById("stored-keyword-ss").value.trim(),sss:document.getElementById("stored-keyword-sss").value.trim(),skin:document.getElementById("stored-keyword-skin").value.trim(),anime:document.getElementById("stored-keyword-anime").value.trim()};
    if(!keywords.ss&&!keywords.sss&&!keywords.skin&&!keywords.anime){searchStatus.textContent="Hãy nhập ít nhất một từ khóa.";return;}
    searchButton.disabled=true;searchButton.textContent="ĐANG QUÉT TOÀN BỘ KHO...";searchStatus.textContent="Đang tìm trong tất cả file đã lưu...";
    const fd=new FormData();Object.entries(keywords).forEach(([k,v])=>fd.append(k,v));
    try{
      const token=await csrfToken();const r=await fetch("/api/search-filter",{method:"POST",headers:{"X-CSRF-Token":token},body:fd});
      const d=await r.json();if(!r.ok)throw new Error(d.error||"Không thể tìm kiếm kho file.");
      matches=d.results||[];preview.textContent=matches.slice(0,100).join("\n")+(matches.length>100?"\n… (còn "+(matches.length-100).toLocaleString("vi-VN")+" dòng)":"");
      summary.textContent="Tìm thấy "+d.count.toLocaleString("vi-VN")+" tài khoản từ "+d.scanned_files+" file đã quét • Điều kiện OR."+(d.skipped_files&&d.skipped_files.length?" • Bỏ qua "+d.skipped_files.length+" file lỗi/không đọc được.":"");
      output.classList.remove("hidden");searchStatus.textContent=matches.length?"Quét toàn bộ kho hoàn tất.":"Không tìm thấy tài khoản khớp trong kho.";
    }catch(e){searchStatus.textContent=e.message;alert(e.message);}
    finally{searchButton.disabled=false;searchButton.innerHTML='⌕ TÌM VÀ LẤY TK|MK <span class="button-arrow">→</span>';}
  });
  if (download) download.addEventListener("click",()=>{
    if(!matches.length)return;const blob=new Blob(["\uFEFF"+matches.join("\n")+"\n"],{type:"text/plain;charset=utf-8"});
    const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="lq-account-library-search.txt";a.click();URL.revokeObjectURL(url);
  });
  if (uploadForm) loadFiles();
})();
