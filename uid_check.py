import json
import re
import urllib.request
import urllib.error
import hmac
from flask import Blueprint, jsonify, render_template, request, session

uid_check_bp = Blueprint("uid_check", __name__)
GRAPHQL_URL = "https://xuphat.lienquan.garena.vn/graphql"
PERSISTED_QUERY_HASH = "6ef9ab3df7e16d1e405ad2ec93f743a61df7f78ddf77590d8f26e3d44067fd75"

def _csrf_valid():
    supplied = request.headers.get("X-CSRF-Token", "")
    expected = session.get("csrf_token", "")
    return bool(expected and supplied and hmac.compare_digest(expected, supplied))

@uid_check_bp.get("/uid-check")
def uid_check_page():
    return render_template("uid_check.html")

@uid_check_bp.post("/api/uid-check")
def api_uid_check():
    if not _csrf_valid():
        return jsonify({"error": "Phiên làm việc hết hạn. Hãy tải lại trang."}), 400
    data = request.get_json(silent=True) or {}
    uid = str(data.get("uid", "")).strip()
    label = str(data.get("label", "")).strip()[:100]
    if not re.fullmatch(r"\d{8,22}", uid):
        return jsonify({"error": "UID không hợp lệ. UID chỉ gồm 8–22 chữ số."}), 400
    if not label:
        return jsonify({"error": "Thiếu nhãn tài khoản hiện tại."}), 400
    payload = [{
        "operationName": "convictions",
        "variables": {"filter": {"search": uid, "startDate": None, "endDate": None, "reasonId": None}},
        "extensions": {"persistedQuery": {"version": 1, "sha256Hash": PERSISTED_QUERY_HASH}}
    }]
    req = urllib.request.Request(GRAPHQL_URL, data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json", "Accept": "application/json",
        "Origin": "https://xuphat.lienquan.garena.vn", "Referer": "https://xuphat.lienquan.garena.vn/"},
        method="POST")
    try:
        with urllib.request.urlopen(req, timeout=20) as response:
            parsed = json.loads(response.read().decode("utf-8"))
        root = parsed[0] if isinstance(parsed, list) and parsed else parsed
        rows = (((root or {}).get("data") or {}).get("convictions") or {}).get("rows")
        if not isinstance(rows, list):
            return jsonify({"error": "API trả dữ liệu không đúng định dạng; không thể xác định."}), 502
        if rows:
            row = rows[0] or {}
            return jsonify({"label": label, "uid": uid, "status": "found",
                "message": "Có bản ghi xử phạt công khai", "charName": row.get("charName"),
                "tcid": row.get("tcid"), "zone": row.get("zone"),
                "startDate": row.get("startDate"), "endDate": row.get("endDate"),
                "reasonId": row.get("reasonId")})
        return jsonify({"label": label, "uid": uid, "status": "not_found",
            "message": "Không tìm thấy bản ghi xử phạt công khai"})
    except urllib.error.HTTPError as exc:
        detail = exc.read(500).decode("utf-8", "replace")
        return jsonify({"error": "Trang xử phạt trả HTTP " + str(exc.code) + ": " + detail}), 502
    except Exception as exc:
        return jsonify({"error": "Không thể kiểm tra UID: " + str(exc)}), 502
