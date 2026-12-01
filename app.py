import os
import sqlite3
import secrets
import string
import hmac
import hashlib
import re
import time
import json
import uuid
import urllib.request
import urllib.error
import urllib.parse
from io import BytesIO
from werkzeug.utils import secure_filename
from docx import Document
from datetime import datetime, timezone
from functools import wraps

from flask import Flask, render_template, request, jsonify, session, redirect, url_for, flash
from werkzeug.middleware.proxy_fix import ProxyFix

APP_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.environ.get("DATABASE_PATH", "/tmp/lq_account_tool.db")

app = Flask(__name__)
app.secret_key = os.environ.get("SECRET_KEY", "dev-only-change-this-secret-key")
app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1)

ADMIN_USERNAME = os.environ.get("ADMIN_USERNAME", "admin")
ADMIN_PASSWORD = os.environ.get("ADMIN_PASSWORD", "")

def db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    with db() as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS generations (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                created_at TEXT NOT NULL,
                username_length INTEGER NOT NULL,
                password_length INTEGER NOT NULL,
                quantity INTEGER NOT NULL,
                preview TEXT NOT NULL
            )
        """)
        conn.execute("""
            CREATE TABLE IF NOT EXISTS filter_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                created_at TEXT NOT NULL,
                filename TEXT NOT NULL,
                extracted_count INTEGER NOT NULL,
                skipped_count INTEGER NOT NULL,
                status TEXT NOT NULL
            )
        """)
init_db()

def admin_required(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        if not session.get("is_admin"):
            return redirect(url_for("login", next=request.path))
        return fn(*args, **kwargs)
    return wrapper

def csrf_token():
    if "csrf_token" not in session:
        session["csrf_token"] = secrets.token_urlsafe(32)
    return session["csrf_token"]

@app.context_processor
def inject_globals():
    return {"csrf_token": csrf_token(), "is_admin": bool(session.get("is_admin"))}

@app.get("/")
def index():
    return render_template("index.html")

@app.get("/filter")
def filter_page():
    return render_template("filter.html")



@app.get("/keyword-search")
def keyword_search_page():
    return render_template("keyword_search.html")


@app.get("/api/stored-files")
@admin_required
def stored_files():
    try:
        _, _, bucket = supabase_config()
        payload = json.dumps({"prefix": "uploads", "limit": 1000, "offset": 0,
                              "sortBy": {"column": "created_at", "order": "desc"}}).encode()
        raw = supabase_request("POST", "/storage/v1/object/list/" + urllib.parse.quote(bucket, safe=""), payload)
        objects = json.loads(raw.decode("utf-8"))
        files = []
        for item in objects if isinstance(objects, list) else []:
            name = item.get("name", "")
            if not name or name in (".", ".."):
                continue
            files.append({
                "path": "uploads/" + name,
                "name": item.get("metadata", {}).get("originalName") or name.split("_", 1)[-1],
                "size": item.get("metadata", {}).get("size"),
                "created_at": item.get("created_at") or item.get("updated_at") or ""
            })
        return jsonify({"files": files})
    except Exception as exc:
        return jsonify({"error": str(exc)}), 503


@app.post("/api/stored-files")
@admin_required
def upload_stored_file():
    if not validate_csrf():
        return jsonify({"error": "Phiên làm việc hết hạn. Hãy tải lại trang."}), 400
    uploaded = request.files.get("file")
    if not uploaded or not uploaded.filename:
        return jsonify({"error": "Vui lòng chọn file TXT hoặc DOCX."}), 400
    filename = secure_filename(uploaded.filename) or "uploaded-file"
    extension = os.path.splitext(filename)[1].lower()
    if extension not in {".txt", ".docx"}:
        return jsonify({"error": "Chỉ hỗ trợ file .txt và .docx."}), 400
    raw = uploaded.read(25 * 1024 * 1024 + 1)
    if len(raw) > 25 * 1024 * 1024:
        return jsonify({"error": "File vượt quá giới hạn 25 MB."}), 413
    object_name = uuid.uuid4().hex + "_" + filename
    object_path = "uploads/" + object_name
    try:
        _, _, bucket = supabase_config()
        endpoint = storage_object_url(object_path)
        supabase_request("POST", endpoint, raw, "text/plain" if extension == ".txt" else "application/vnd.openxmlformats-officedocument.wordprocessingml.document")
        # Invalidate cached library scan so newly uploaded files appear immediately.
        _LIBRARY_CACHE["value"] = None
        _LIBRARY_CACHE["expires"] = 0
        return jsonify({"ok": True, "path": object_path, "name": filename, "size": len(raw)})
    except Exception as exc:
        return jsonify({"error": str(exc)}), 503


@app.delete("/api/stored-files")
@admin_required
def delete_stored_file():
    if not validate_csrf():
        return jsonify({"error": "Phiên làm việc hết hạn. Hãy tải lại trang."}), 400
    data = request.get_json(silent=True) or {}
    path = data.get("path", "")
    if not isinstance(path, str) or not re.fullmatch(r"uploads/[A-Za-z0-9_.-]{1,220}", path):
        return jsonify({"error": "Đường dẫn file không hợp lệ."}), 400
    try:
        _, _, bucket = supabase_config()
        payload = json.dumps({"prefixes": [path]}).encode()
        supabase_request("DELETE", "/storage/v1/object/" + urllib.parse.quote(bucket, safe=""), payload)
        # Invalidate cached library scan after a file is deleted.
        _LIBRARY_CACHE["value"] = None
        _LIBRARY_CACHE["expires"] = 0
        return jsonify({"ok": True})
    except Exception as exc:
        return jsonify({"error": str(exc)}), 503


@app.get("/api/csrf")
def api_csrf():
    return jsonify({"csrf_token": csrf_token()})



def supabase_config():
    base_url = (os.environ.get("SUPABASE_URL") or "").rstrip("/")
    service_key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY") or ""
    bucket = os.environ.get("SUPABASE_BUCKET", "lq-account-files")
    if not base_url or not service_key:
        raise RuntimeError("Chưa cấu hình SUPABASE_URL và SUPABASE_SERVICE_ROLE_KEY trên Render.")
    return base_url, service_key, bucket


def supabase_request(method, endpoint, body=None, content_type="application/json"):
    base_url, service_key, _ = supabase_config()
    data = body
    headers = {
        "apikey": service_key,
        "Authorization": "Bearer " + service_key,
        "Accept": "application/json"
    }
    if data is not None:
        headers["Content-Type"] = content_type
    req = urllib.request.Request(base_url + endpoint, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=30) as response:
            return response.read()
    except urllib.error.HTTPError as exc:
        detail = exc.read(1200).decode("utf-8", "replace")
        raise RuntimeError("Supabase trả lỗi " + str(exc.code) + ": " + detail)
    except Exception as exc:
        raise RuntimeError("Không kết nối được Supabase: " + str(exc))


def storage_object_url(path):
    _, _, bucket = supabase_config()
    encoded_path = "/".join(urllib.parse.quote(part, safe="") for part in path.split("/"))
    return "/storage/v1/object/" + urllib.parse.quote(bucket, safe="") + "/" + encoded_path


def validate_csrf():
    supplied = request.headers.get("X-CSRF-Token", "") or request.form.get("_csrf", "")
    expected = session.get("csrf_token", "")
    return bool(expected and supplied and hmac.compare_digest(expected, supplied))

@app.post("/api/generate")
def generate():
    if not validate_csrf():
        return jsonify({"error": "Phiên làm việc hết hạn. Hãy tải lại trang."}), 400

    data = request.get_json(silent=True) or {}
    try:
        quantity = int(data.get("quantity", 100))
        username_length = int(data.get("username_length", 10))
        password_length = int(data.get("password_length", 12))
    except (TypeError, ValueError):
        return jsonify({"error": "Thông số không hợp lệ."}), 400

    if not 1 <= quantity <= 5000:
        return jsonify({"error": "Số lượng phải từ 1 đến 5.000."}), 400
    if not 3 <= username_length <= 32:
        return jsonify({"error": "Độ dài tài khoản phải từ 3 đến 32."}), 400
    if not 4 <= password_length <= 64:
        return jsonify({"error": "Độ dài mật khẩu phải từ 4 đến 64."}), 400

    username_chars = string.ascii_lowercase + string.digits
    password_chars = string.ascii_letters + string.digits
    pairs = set()
    while len(pairs) < quantity:
        username = "".join(secrets.choice(username_chars) for _ in range(username_length))
        password = "".join(secrets.choice(password_chars) for _ in range(password_length))
        pairs.add(f"{username}:{password}")

    results = sorted(pairs)
    preview = f"{len(results)} cặp dữ liệu được tạo (không lưu nội dung tài khoản/mật khẩu)."
    created_at = datetime.now(timezone.utc).isoformat()

    # Keep history metadata only; do not store generated passwords.
    with db() as conn:
        conn.execute(
            "INSERT INTO generations (created_at, username_length, password_length, quantity, preview) VALUES (?, ?, ?, ?, ?)",
            (created_at, username_length, password_length, quantity, preview)
        )

    # Public visitors receive usernames with masked passwords. Only an authenticated
    # admin receives the generated password values in the API response.
    if session.get("is_admin"):
        visible_results = results
    else:
        visible_results = [item.split(":", 1)[0] + ":••••••" for item in results]

    return jsonify({"results": visible_results, "count": len(visible_results),
                    "passwords_visible": bool(session.get("is_admin"))})


@app.get("/login")
def login():
    if session.get("is_admin"):
        return redirect(url_for("admin"))
    return render_template("login.html", error=None)

@app.post("/login")
def login_post():
    if not validate_csrf():
        return render_template("login.html", error="Phiên đăng nhập hết hạn. Hãy tải lại trang."), 400

    username = request.form.get("username", "")
    password = request.form.get("password", "")
    if not ADMIN_PASSWORD:
        return render_template("login.html", error="Chưa cấu hình ADMIN_PASSWORD trên Render."), 503

    username_ok = hmac.compare_digest(username, ADMIN_USERNAME)
    password_ok = hmac.compare_digest(
    password.encode("utf-8"),
    ADMIN_PASSWORD.encode("utf-8")
)
    if username_ok and password_ok:
        session.clear()
        session["is_admin"] = True
        session["admin_name"] = ADMIN_USERNAME
        session["csrf_token"] = secrets.token_urlsafe(32)
        return redirect(url_for("admin"))

    return render_template("login.html", error="Tên đăng nhập hoặc mật khẩu không đúng."), 401

@app.post("/logout")
def logout():
    if not validate_csrf():
        return redirect(url_for("index"))
    session.clear()
    return redirect(url_for("index"))

@app.get("/admin")
@admin_required
def admin():
    with db() as conn:
        rows = conn.execute(
            "SELECT id, created_at, username_length, password_length, quantity, preview "
            "FROM generations ORDER BY id DESC LIMIT 100"
        ).fetchall()
        total = conn.execute("SELECT COALESCE(SUM(quantity), 0) AS n FROM generations").fetchone()["n"]
        filter_rows = conn.execute(
            "SELECT id, created_at, filename, extracted_count, skipped_count, status "
            "FROM filter_history ORDER BY id DESC LIMIT 100"
        ).fetchall()
        filter_total = conn.execute("SELECT COUNT(*) AS n FROM filter_history").fetchone()["n"]
    return render_template("admin.html", rows=rows, total=total, filter_rows=filter_rows, filter_total=filter_total)


@app.post("/api/filter-file")
def filter_file():
    if not validate_csrf():
        return jsonify({"error": "Phiên làm việc hết hạn. Hãy tải lại trang."}), 400

    stored_path = (request.form.get("storage_path") or "").strip()
    uploaded = request.files.get("file")
    if stored_path:
        if not re.fullmatch(r"uploads/[A-Za-z0-9_.-]{1,220}", stored_path):
            return jsonify({"error": "Đường dẫn file đã lưu không hợp lệ."}), 400
        filename = (request.form.get("filename") or stored_path.split("/", 1)[-1]).strip()
        extension = os.path.splitext(filename)[1].lower()
        if extension not in {".txt", ".docx"}:
            return jsonify({"error": "Chỉ hỗ trợ file TXT hoặc DOCX."}), 400
        try:
            raw = supabase_request("GET", storage_object_url(stored_path))
        except Exception as exc:
            return jsonify({"error": str(exc)}), 503
        if len(raw) > 25 * 1024 * 1024:
            return jsonify({"error": "File vượt quá giới hạn 25 MB."}), 413
    else:
        if not uploaded or not uploaded.filename:
            return jsonify({"error": "Vui lòng chọn file TXT hoặc DOCX."}), 400
        filename = secure_filename(uploaded.filename) or "uploaded-file"
        extension = os.path.splitext(filename)[1].lower()
        if extension not in {".txt", ".docx"}:
            return jsonify({"error": "Chỉ hỗ trợ file .txt và .docx."}), 400
        raw = uploaded.read(25 * 1024 * 1024 + 1)
        if len(raw) > 25 * 1024 * 1024:
            return jsonify({"error": "File vượt quá giới hạn 25 MB."}), 413

    try:
        if extension == ".txt":
            try:
                source_text = raw.decode("utf-8-sig")
            except UnicodeDecodeError:
                try:
                    source_text = raw.decode("cp1258")
                except UnicodeDecodeError:
                    source_text = raw.decode("latin-1")
        else:
            document = Document(BytesIO(raw))
            text_parts = [p.text for p in document.paragraphs if p.text.strip()]
            for table in document.tables:
                for row in table.rows:
                    text_parts.append(" | ".join(cell.text for cell in row.cells))
            source_text = "\n".join(text_parts)
    except Exception:
        return jsonify({"error": "Không thể đọc nội dung file. Hãy kiểm tra file DOCX/TXT."}), 400

    extracted = []
    skipped = 0
    metadata_labels = {
        "NAME", "RANK", "LEVEL", "TƯỚNG", "TUONG", "SKIN", "QH",
        "HERO", "BAN", "EMAIL", "SDT", "SĐT", "CMND", "CCCD",
        "AUTHEN", "FB", "SÒ", "SO", "QUỐC GIA", "LOGIN",
        "SS", "SSS", "ANIME", "OTHER", "TÌNH TRẠNG", "TRẠNG THÁI",
        "REGION", "FINAL", "IN", "RESULT"
    }

    for raw_line in source_text.splitlines():
        line = raw_line.strip().lstrip("\ufeff")
        if not line:
            continue

        # A record may start with one of these export labels.
        lowered = line.lower()
        for prefix in ("in:", "result =", "final ="):
            if lowered.startswith(prefix):
                line = line[len(prefix):].strip()
                break

        # Ignore continuation/metadata lines from multi-line account exports.
        if "|" not in line and ":" not in line:
            skipped += 1
            continue

        first_field = line.split("|", 1)[0].strip()
        if ":" in first_field:
            username, password = first_field.split(":", 1)
        else:
            fields = line.split("|", 2)
            if len(fields) < 2:
                skipped += 1
                continue
            username, password = fields[0], fields[1]

        username = username.strip()
        password = password.strip()
        normalized_user = username.upper()

        # Reject obvious account-detail rows such as "30|QH : 0",
        # "YES|CMND : NO", and "OTHER|0 []".
        looks_like_metadata = (
            normalized_user in metadata_labels
            or (username.isdigit() and len(username) < 6)
            or (username.isalpha() and username.isupper())
        )
        valid_username = (
            len(username) >= 3
            and all(ch.isalnum() or ch in "._-@+" for ch in username)
            and (any(ch.islower() for ch in username)
                 or any(ch.isdigit() for ch in username)
                 or any(ch in "._-@+" for ch in username))
        )
        if looks_like_metadata or not valid_username or not password:
            skipped += 1
            continue

        pair = username + "|" + password
        extracted.append(pair)

    status = "success" if extracted else "empty"
    with db() as conn:
        conn.execute(
            "INSERT INTO filter_history (created_at, filename, extracted_count, skipped_count, status) VALUES (?, ?, ?, ?, ?)",
            (datetime.now(timezone.utc).isoformat(), filename, len(extracted), skipped, status)
        )

    return jsonify({
        "filename": filename,
        "results": extracted,
        "count": len(extracted),
        "skipped": skipped,
        "status": status
    })






_LIBRARY_CACHE = {"expires": 0, "value": None}


def library_account_records():
    """Read unique account records and skin metadata from storage; cache briefly."""
    cached = _LIBRARY_CACHE["value"]
    if cached is not None and time.monotonic() < _LIBRARY_CACHE["expires"]:
        return cached
    _, _, bucket = supabase_config()
    objects = []
    offset = 0
    while True:
        payload = json.dumps({
            "prefix": "uploads", "limit": 1000, "offset": offset,
            "sortBy": {"column": "created_at", "order": "desc"}
        }).encode()
        raw_list = supabase_request(
            "POST",
            "/storage/v1/object/list/" + urllib.parse.quote(bucket, safe=""),
            payload
        )
        page = json.loads(raw_list.decode("utf-8"))
        if not isinstance(page, list) or not page:
            break
        objects.extend(page)
        if len(page) < 1000:
            break
        offset += len(page)

    metadata_labels = {
        "NAME", "RANK", "LEVEL", "TƯỚNG", "TUONG", "SKIN", "QH",
        "HERO", "BAN", "EMAIL", "SDT", "SĐT", "CMND", "CCCD",
        "AUTHEN", "FB", "SS", "SSS", "ANIME", "OTHER", "IN",
        "RESULT", "FINAL", "REGION", "LOGIN"
    }
    records = {}
    scanned_files = 0
    total_files = 0
    skipped_files = []

    def parse_start(raw_line):
        candidate = raw_line.strip().lstrip("\ufeff")
        lowered = candidate.lower()
        for prefix in ("result =", "final ="):
            if lowered.startswith(prefix):
                candidate = candidate[len(prefix):].strip()
                break
        if candidate.lower().startswith("in:"):
            candidate = candidate[3:].strip()

        # Only accept a real first credential pair. Metadata/date rows must not
        # be mistaken for accounts just because they contain ":" or "|".
        first = candidate.split("|", 1)[0].strip()
        if ":" in first:
            username, password = first.split(":", 1)
            delimiter = ":"
        else:
            fields = candidate.split("|", 2)
            if len(fields) < 2:
                return None
            username, password = fields[0], fields[1]
            delimiter = "|"

        username, password = username.strip(), password.strip()
        date_like = bool(re.fullmatch(
            r"(?:\d{1,2}[-/.]\d{1,2}(?:[-/.]\d{2,4})?|\d{1,2}[-/.]\d{4}|\d{4}[-/.]\d{1,2}[-/.]\d{1,2})",
            username
        ))
        year_like = bool(re.fullmatch(r"(?:19|20)\d{2}", username))
        # Metadata labels are never credentials, even when written as KEY: VALUE
        # or KEY|VALUE. Keep this list broad to prevent account false positives.
        metadata_labels = {
            "NAME", "RANK", "LEVEL", "TƯỚNG", "TUONG", "SKIN", "QH",
            "QUÂN HUY", "QUAN HUY", "LỊCH SỬ NẠP", "LICH SU NAP",
            "SÒ", "SO", "QUỐC GIA", "QUOC GIA", "REGION",
            "HERO", "BAN", "BAND", "EMAIL", "TÌNH TRẠNG EMAIL",
            "TINH TRANG EMAIL", "SDT", "SĐT", "CMND", "CCCD",
            "AUTHEN", "FB", "SS", "SSS", "ANIME", "OTHER", "IN",
            "RESULT", "FINAL", "LOGIN", "PASSWORD",
            "ĐỔI PASSWORD", "DOI PASSWORD", "ĐỔI PASSWORD LẦN CUỐI",
            "DOI PASSWORD LAN CUOI", "ĐỔI EMAIL", "DOI EMAIL",
            "ĐỔI EMAIL LẦN CUỐI", "DOI EMAIL LAN CUOI",
            "ĐỔI SDT", "DOI SDT", "ĐỔI SĐT", "DOI SĐT",
            "ĐỔI SDT LẦN CUỐI", "DOI SDT LAN CUOI",
            "ĐỔI SĐT LẦN CUỐI", "DOI SĐT LAN CUOI",
            "ĐỔI THÔNG TIN", "DOI THONG TIN",
            "VÔ GAME LẦN CUỐI", "VO GAME LAN CUOI",
            "NGÀY ĐĂNG KÝ", "NGAY DANG KY",
            "ĐĂNG NHẬP LẦN CUỐI", "DANG NHAP LAN CUOI",
            # Trailing fragments caused by wrapped metadata labels:
            "CUỐI", "CUOI", "NHẤT", "NHAT", "TRẠNG", "TRANG",
            "TÌNH TRẠNG", "TINH TRANG", "LẦN CUỐI", "LAN CUOI"
        }
        password_head = re.split(r"[\s:：]", password, maxsplit=1)[0].strip().upper()
        metadata_starts = (
            "ĐỔI ", "DOI ", "THỜI GIAN", "THOI GIAN", "NGÀY", "NGAY",
            "DATE", "SĐT", "SDT", "EMAIL", "ĐỔI", "DOI"
        )
        # These are metadata field names, never account usernames.
        metadata_usernames = metadata_labels | {
            "YES", "TRUE", "FALSE", "LIVE", "BAND", "PASSWORD",
            "TÌNH TRẠNG EMAIL", "TINH TRANG EMAIL", "ĐỔI PASSWORD",
            "DOI PASSWORD", "ĐỔI EMAIL", "DOI EMAIL", "ĐỔI SDT",
            "DOI SDT", "ĐỔI SĐT", "DOI SĐT", "ĐỔI THÔNG TIN",
            "DOI THONG TIN"
        }
        placeholders = {"", "0", "NO", "YES", "TRUE", "FALSE", "NONE", "NULL", "N/A", "NA"}
        valid_username = (
            3 <= len(username) <= 128
            and not date_like and not year_like
            and username.upper() not in placeholders
            and username.upper() not in metadata_usernames
            and not username.upper().startswith(("ĐỔI ", "DOI "))
            and all(ch.isalnum() or ch in "._-@+" for ch in username)
            and any(ch.isalnum() for ch in username)
        )
        valid_password = (
            1 <= len(password) <= 256
            and password.upper() not in placeholders
            and not password.endswith(":")
            and password_head not in metadata_labels
            and not password.upper().startswith(metadata_starts)
            and not re.match(r"^(?:GẦN NHẤT|GAN NHAT)\b", password, re.I)
        )
        if not valid_username or not valid_password:
            return None
        return username, password

    def clean_skin_names(field_value):
        # A placeholder is a whole-field value, never a skin name.
        whole = re.sub(r"[^A-Z0-9]+", " ", field_value.upper()).strip()
        if whole in {
            "0", "NO", "NO SS", "NO SSS", "NO ANIME", "NO SKIN",
            "NO SKINS", "NONE", "NULL", "NA", "N A", "NOT HAVE",
            "KHONG", "KHONG CO", "KHONG CO SKIN"
        }:
            return []
        # Keep all bracket groups (including names spanning line breaks).
        groups = re.findall(r"\[([^\]]*)\]", field_value, flags=re.S)
        payload = " ".join(groups) if groups else re.sub(r"^\s*\d+\s*", "", field_value)
        payload = re.sub(r"(?i)\b(?:NONE|NULL|N/?A|KHÔNG\s+CÓ|KHONG\s+CO)\b", "", payload)
        payload = re.sub(r"(?m)^\s*\d+\s*$", "", payload)
        # Newlines may be visual wrapping inside one skin name; flatten them
        # before splitting only on explicit list separators.
        payload = re.sub(r"\s+", " ", payload).strip()
        names = []
        for raw_name in re.split(r"[,;]+", payload):
            name = re.sub(r"\s+", " ", raw_name).strip(" \t[]")
            normalized = re.sub(r"[^A-Z0-9]+", " ", name.upper()).strip()
            if not name or normalized in {"0", "NO", "NONE", "NULL", "NA", "N A"}:
                continue
            if normalized.startswith(("NO SS", "NO ANIME", "NO SKIN")):
                continue
            if name not in names:
                names.append(name)
        return names
    for item in objects:
        object_name = item.get("name", "")
        if not object_name or object_name in (".", ".."):
            continue
        if item.get("id") is None and not item.get("metadata"):
            continue
        total_files += 1
        metadata = item.get("metadata") or {}
        filename = metadata.get("originalName") or object_name.split("_", 1)[-1]
        extension = os.path.splitext(filename)[1].lower()
        if extension not in {".txt", ".docx"}:
            skipped_files.append(filename + " (định dạng không hỗ trợ)")
            continue
        try:
            raw = supabase_request("GET", storage_object_url("uploads/" + object_name))
            if len(raw) > 25 * 1024 * 1024:
                skipped_files.append(filename + " (vượt 25 MB)")
                continue
            if extension == ".txt":
                try:
                    source_text = raw.decode("utf-8-sig")
                except UnicodeDecodeError:
                    try:
                        source_text = raw.decode("cp1258")
                    except UnicodeDecodeError:
                        source_text = raw.decode("latin-1")
            else:
                document = Document(BytesIO(raw))
                parts = [p.text for p in document.paragraphs if p.text.strip()]
                for table in document.tables:
                    for row in table.rows:
                        parts.append(" | ".join(cell.text for cell in row.cells))
                source_text = "\n".join(parts)
        except Exception:
            skipped_files.append(filename)
            continue

        scanned_files += 1
        sections = []
        current = []
        for raw_line in source_text.splitlines():
            line = raw_line.strip().lstrip("\ufeff")
            if not line:
                continue
            if parse_start(line):
                if current:
                    sections.append(current)
                current = [line]
            elif current:
                current.append(line)
        if current:
            sections.append(current)

        for section in sections:
            parsed = parse_start(section[0])
            if not parsed:
                continue
            username, password = parsed
            block = "\n".join(section)
            skin_fields = {}
            # Capture the complete field, including wrapped/multiline skin names,
            # until the next recognized metadata field or the end of the record.
            for label in ("SS", "SSS", "ANIME"):
                field_pattern = (
                    r"(?:^|[|,\s])" + label +
                    r"\s*:\s*(.*?)"
                    r"(?=(?:\s*\|\s*[A-ZÀ-ỸĐ][A-ZÀ-ỸĐ0-9 _-]*\s*:)|$)"
                )
                values = [
                    match.group(1).strip()
                    for match in re.finditer(field_pattern, block, re.IGNORECASE | re.DOTALL)
                ]
                skin_names = []
                for value in values:
                    for name in clean_skin_names(value):
                        if name not in skin_names:
                            skin_names.append(name)
                skin_fields[label] = skin_names
            pair = username + "|" + password
            if pair not in records:
                records[pair] = {"account": pair, "ss": [], "sss": [], "anime": []}
            for label, key in (("SS", "ss"), ("SSS", "sss"), ("ANIME", "anime")):
                for skin_name in skin_fields[label]:
                    if skin_name not in records[pair][key]:
                        records[pair][key].append(skin_name)

    result = (list(records.values()), scanned_files, skipped_files, total_files)
    _LIBRARY_CACHE["value"] = result
    _LIBRARY_CACHE["expires"] = time.monotonic() + 90
    return result


@app.get("/api/admin/library-summary")
@admin_required
def admin_library_summary():
    try:
        records, scanned_files, skipped_files, total_files = library_account_records()
        return jsonify({
            "total": len(records),
            "total_files": total_files,
            "ss": sum(1 for row in records if row["ss"]),
            "sss": sum(1 for row in records if row["sss"]),
            "anime": sum(1 for row in records if row["anime"]),
            "scanned_files": scanned_files,
            "skipped_files": skipped_files
        })
    except Exception as exc:
        return jsonify({"error": "Không thể tổng hợp kho tài khoản: " + str(exc)}), 503


@app.get("/api/admin/library-accounts/<category>")
@admin_required
def admin_library_accounts(category):
    category_keys = {"all": None, "ss": "ss", "sss": "sss", "anime": "anime"}
    if category not in category_keys:
        return jsonify({"error": "Danh mục không hợp lệ."}), 404
    try:
        records, scanned_files, skipped_files, total_files = library_account_records()
        key = category_keys[category]
        selected = [row for row in records if key is None or row[key]]
        accounts = [row["account"] for row in selected]
        rows = [{
            "account": row["account"],
            "skins": (
                {"SS": row["ss"], "SSS": row["sss"], "ANIME": row["anime"]}
                if key is None else row[key]
            )
        } for row in selected]
        return jsonify({
            "category": category,
            "accounts": accounts,
            "rows": rows,
            "count": len(accounts),
            "total_files": total_files,
            "scanned_files": scanned_files,
            "skipped_files": skipped_files
        })
    except Exception as exc:
        return jsonify({"error": "Không thể tải danh sách tài khoản: " + str(exc)}), 503


@app.get("/keyword-search/accounts/<category>")
@admin_required
def keyword_search_accounts_page(category):
    titles = {
        "all": "Tất cả tài khoản",
        "ss": "Tài khoản có skin SS",
        "sss": "Tài khoản có skin SSS",
        "anime": "Tài khoản có skin Anime"
    }
    if category not in titles:
        return redirect(url_for("keyword_search_page"))
    return render_template(
        "keyword_search.html",
        account_category=category,
        account_category_title=titles[category]
    )


@app.post("/api/search-filter")
def search_filter():
    if not validate_csrf():
        return jsonify({"error": "Phiên làm việc hết hạn. Hãy tải lại trang."}), 400

    keywords = {
        "SS": (request.form.get("ss") or "").strip(),
        "SSS": (request.form.get("sss") or "").strip(),
        "SKIN": (request.form.get("skin") or "").strip(),
        "ANIME": (request.form.get("anime") or "").strip(),
    }
    active = {label: value.casefold() for label, value in keywords.items() if value}
    if not active:
        return jsonify({"error": "Hãy nhập ít nhất một từ khóa SS, SSS, SKIN hoặc Anime."}), 400

    # Quét tất cả file TXT/DOCX trong thư mục uploads của bucket private.
    try:
        _, _, bucket = supabase_config()
        objects = []
        offset = 0
        while True:
            payload = json.dumps({
                "prefix": "uploads", "limit": 1000, "offset": offset,
                "sortBy": {"column": "created_at", "order": "desc"}
            }).encode()
            raw_list = supabase_request(
                "POST",
                "/storage/v1/object/list/" + urllib.parse.quote(bucket, safe=""),
                payload
            )
            page = json.loads(raw_list.decode("utf-8"))
            if not isinstance(page, list) or not page:
                break
            objects.extend(page)
            if len(page) < 1000:
                break
            offset += len(page)
    except Exception as exc:
        return jsonify({"error": "Không thể đọc kho file: " + str(exc)}), 503

    results = []
    scanned_files = 0
    skipped_files = []
    labels = {"NAME", "RANK", "LEVEL", "TƯỚNG", "TUONG", "SKIN", "QH",
              "SS", "SSS", "ANIME", "OTHER", "EMAIL", "SDT", "SĐT",
              "IN", "RESULT", "FINAL", "AUTHEN", "CCCD", "CMND"}

    for item in objects if isinstance(objects, list) else []:
        object_name = item.get("name", "")
        if not object_name or object_name in (".", ".."):
            continue
        metadata = item.get("metadata") or {}
        filename = metadata.get("originalName") or object_name.split("_", 1)[-1]
        extension = os.path.splitext(filename)[1].lower()
        if extension not in {".txt", ".docx"}:
            continue
        try:
            raw = supabase_request("GET", storage_object_url("uploads/" + object_name))
            if len(raw) > 25 * 1024 * 1024:
                skipped_files.append(filename + " (vượt 25 MB)")
                continue
            if extension == ".txt":
                try:
                    source_text = raw.decode("utf-8-sig")
                except UnicodeDecodeError:
                    try:
                        source_text = raw.decode("cp1258")
                    except UnicodeDecodeError:
                        source_text = raw.decode("latin-1")
            else:
                document = Document(BytesIO(raw))
                parts = [p.text for p in document.paragraphs if p.text.strip()]
                for table in document.tables:
                    for row in table.rows:
                        parts.append(" | ".join(cell.text for cell in row.cells))
                source_text = "\n".join(parts)
        except Exception:
            skipped_files.append(filename)
            continue

        scanned_files += 1
        sections = []
        current = []

        def is_account_start(line):
            candidate = line.strip().lstrip("\ufeff")
            if re.match(r"(?i)^(?:result|final)\s*=\s*[^:\s|]+:[^\s|]+", candidate):
                return True
            has_prefix = candidate.lower().startswith("in:")
            if has_prefix:
                candidate = candidate[3:].strip()
            fields = candidate.split("|", 2)
            if len(fields) < 2:
                return False
            user, password = fields[0].strip(), fields[1].strip()
            if not user or not password:
                return False
            if has_prefix:
                return True
            # Các dòng ngày tháng như "10-2018|ĐỔI PASSWORD..." hoặc
            # "18-03-2022|SS : ..." là metadata của tài khoản trước,
            # không phải một tài khoản mới.
            date_like_user = bool(re.fullmatch(
                r"(?:\d{1,2}[-/.]\d{1,2}(?:[-/.]\d{2,4})?|\d{1,2}[-/.]\d{4}|\d{4}[-/.]\d{1,2}[-/.]\d{1,2})",
                user
            ))
            valid_user = (
                not date_like_user
                and len(user) >= 3
                and all(ch.isalnum() or ch in "._-@+" for ch in user)
                and (
                    user.islower()
                    or (any(ch.isdigit() for ch in user) and (not user.isdigit() or len(user) >= 8))
                    or any(ch in "._-@+" for ch in user)
                )
            )
            password_label = password.split(":", 1)[0].strip().upper()
            valid_password = (
                not password.endswith(":")
                and password_label not in labels
                and not password_label.startswith(("ĐỔI PASSWORD", "DOI PASSWORD", "ĐỔI EMAIL", "DOI EMAIL"))
            )
            return valid_user and valid_password

        for raw_line in source_text.splitlines():
            line = raw_line.strip().lstrip("\ufeff")
            if not line:
                continue
            # FINAL = is the normalized credential pair for the current record,
            # not a new record. Keep it attached to avoid exporting proxy details.
            if current and re.match(r"(?i)^final\\s*=", line):
                current.append(line)
            elif is_account_start(line):
                if current:
                    sections.append(current)
                current = [line]
            elif current:
                current.append(line)
        if current:
            sections.append(current)

        for section in sections:
            block = "\n".join(section)
            matched = False
            for label, needle in active.items():
                pattern = r"(?:^|[|,\s])" + re.escape(label) + r"\s*:\s*([^|\r\n]+)"
                values = [m.group(1).strip().casefold() for m in re.finditer(pattern, block, re.IGNORECASE)]
                if any(needle in value for value in values):
                    matched = True
                    break
            if not matched:
                continue

            # Prefer explicit FINAL credentials anywhere in this record.
            marked = None
            for record_line in reversed(section):
                marked = re.match(
                    r"(?i)^final\\s*=\\s*([^:\\s|]+):([^\\s|]+)",
                    record_line.strip().lstrip("\\ufeff")
                )
                if marked:
                    break
            if marked:
                username, password = marked.group(1), marked.group(2)
            else:
                first = section[0].strip().lstrip("\\ufeff")
                if first.lower().startswith("in:"):
                    first = first[3:].strip()
                fields = first.split("|", 2)
                if len(fields) < 2:
                    continue
                username = fields[0]
                # Remove trailing proxy/IP/server data after the password.
                password = fields[1].strip().split()[0]
            pair = username.strip() + "|" + password.strip()
            if pair not in results:
                results.append(pair)

    return jsonify({
        "results": results,
        "count": len(results),
        "keywords": keywords,
        "match_mode": "OR",
        "scanned_files": scanned_files,
        "skipped_files": skipped_files
    })


@app.get("/api/filter-history")
@admin_required
def filter_history():
    with db() as conn:
        rows = conn.execute(
            "SELECT id, created_at, filename, extracted_count, skipped_count, status "
            "FROM filter_history ORDER BY id DESC LIMIT 30"
        ).fetchall()
    return jsonify({"history": [dict(row) for row in rows]})




@app.get("/garena-check")
def garena_check_page():
    return render_template("garena_check.html")


@app.post("/api/garena-profile")
def garena_profile():
    if not validate_csrf():
        return jsonify({"error": "Phiên làm việc hết hạn. Hãy tải lại trang."}), 400

    data = request.get_json(silent=True) or {}
    uid = str(data.get("uid", "")).strip()
    if not re.fullmatch(r"\d{4,20}", uid):
        return jsonify({"error": "UID phải gồm 4–20 chữ số."}), 400

    endpoint = "https://gameprofile.garenanow.com/api/game_profile/?" + urllib.parse.urlencode({
        "uid": uid, "region": "vn"
    })
    req = urllib.request.Request(endpoint, headers={
        "User-Agent": "Mozilla/5.0 LQAccountTool/1.0",
        "Accept": "application/json"
    })
    try:
        with urllib.request.urlopen(req, timeout=12) as response:
            raw = response.read(1024 * 1024 + 1)
        if len(raw) > 1024 * 1024:
            return jsonify({"error": "Dữ liệu hồ sơ trả về quá lớn."}), 502
        profile = json.loads(raw.decode("utf-8"))
    except urllib.error.HTTPError as exc:
        return jsonify({"error": "Nguồn hồ sơ Garena trả HTTP " + str(exc.code) + "."}), 502
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError, UnicodeDecodeError) as exc:
        return jsonify({"error": "Không truy cập hoặc đọc được nguồn hồ sơ công khai: " + str(exc)}), 502
    except Exception:
        return jsonify({"error": "Không thể tra cứu hồ sơ lúc này."}), 502

    if not isinstance(profile, (dict, list)) or not profile:
        return jsonify({"error": "Nguồn dữ liệu không tìm thấy hồ sơ cho UID này."}), 404

    return jsonify({"uid": uid, "profile": profile})



@app.post("/api/convictions-check")
def convictions_check():
    if not validate_csrf():
        return jsonify({"error": "Phiên làm việc hết hạn. Hãy tải lại trang."}), 400
    data = request.get_json(silent=True) or {}
    uid = str(data.get("uid", "")).strip()
    if not re.fullmatch(r"\d{4,20}", uid):
        return jsonify({"error": "UID phải gồm 4–20 chữ số."}), 400

    payload = [{
        "operationName": "convictions",
        "variables": {"filter": {
            "search": uid, "startDate": None, "endDate": None, "reasonId": None
        }},
        "extensions": {"persistedQuery": {
            "version": 1,
            "sha256Hash": "6ef9ab3df7e16d1e405ad2ec93f743a61df7f78ddf77590d8f26e3d44067fd75"
        }}
    }]
    req = urllib.request.Request(
        "https://xuphat.lienquan.garena.vn/graphql",
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Accept": "application/json",
            "Origin": "https://xuphat.lienquan.garena.vn",
            "Referer": "https://xuphat.lienquan.garena.vn/",
            "User-Agent": "Mozilla/5.0"
        },
        method="POST"
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as response:
            raw = response.read(2 * 1024 * 1024 + 1)
        if len(raw) > 2 * 1024 * 1024:
            return jsonify({"error": "Phản hồi tra cứu quá lớn."}), 502
        result = json.loads(raw.decode("utf-8"))
        if isinstance(result, list):
            result = result[0] if result else {}
        rows = result.get("data", {}).get("convictions", {}).get("rows")
        if not isinstance(rows, list):
            return jsonify({"error": "API không trả về danh sách convictions hợp lệ."}), 502
        # Deduplicate repeated records for the same UID and dates.
        unique = {}
        for row in rows:
            if not isinstance(row, dict):
                continue
            key = (str(row.get("tcid", "")), str(row.get("startDate", "")), str(row.get("endDate", "")), str(row.get("reasonId", "")))
            unique[key] = {
                "uid": str(row.get("tcid", "")),
                "charName": row.get("charName"),
                "zone": row.get("zone"),
                "startDate": row.get("startDate"),
                "endDate": row.get("endDate"),
                "reasonId": row.get("reasonId"),
                "note": row.get("note")
            }
        convictions = list(unique.values())
        return jsonify({
            "uid": uid,
            "status": "BANNED" if convictions else "NOT_LISTED",
            "rows": convictions
        })
    except urllib.error.HTTPError as exc:
        return jsonify({"error": "Bảng Phong Thần trả HTTP " + str(exc.code) + "."}), 502
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError, UnicodeDecodeError) as exc:
        return jsonify({"error": "Không kết nối hoặc đọc được phản hồi Bảng Phong Thần: " + str(exc)}), 502
    except Exception:
        return jsonify({"error": "Không thể tra cứu UID lúc này."}), 502


@app.get("/health")
def health():
    return jsonify({"status": "ok"})

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", "5000")), debug=False)
