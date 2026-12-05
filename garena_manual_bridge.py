"""
Cầu nối Playwright an toàn cho LQ Account Tool.

- Mở Chromium có giao diện để người dùng tự đăng nhập trên trang Cộng đồng.
- Chỉ đọc UID đang hiển thị trong hồ sơ; không nhận/lưu mật khẩu.
- Chuyển UID sang /garena-check và bấm kiểm tra/lưu kết quả tự động.
- Muốn kiểm tra tài khoản tiếp theo: đăng xuất thủ công, rồi tự đăng nhập tài khoản kế tiếp.
"""

import re
import time
from pathlib import Path
from playwright.sync_api import sync_playwright, TimeoutError as PlaywrightTimeoutError

COMMUNITY_URL = "https://congdong.lienquan.garena.vn/"
CHECKER_URL = "https://lq-account-tool.onrender.com/garena-check"
UID_SELECTOR = ".header__user strong"
PROFILE_DIR = str(Path(__file__).with_name("lq-playwright-profile"))


def read_visible_uid(community_page):
    """Return the UID shown in the logged-in community header, or None."""
    try:
        text = community_page.locator(UID_SELECTOR).first.text_content(timeout=1200)
    except PlaywrightTimeoutError:
        return None
    value = (text or "").strip()
    return value if re.fullmatch(r"\d{4,20}", value) else None


def submit_uid(checker_page, uid):
    """Use the website's own form so its session and CSRF protection stay intact."""
    checker_page.locator("#account-label").fill("UID-" + uid)
    checker_page.locator("#uid-input").fill(uid)
    checker_page.locator("#check-uid").click()

    checker_page.wait_for_function(
        """() => {
          const el = document.querySelector("#check-status");
          return el && (
            el.textContent.includes("Đã tra cứu xong UID") ||
            el.textContent.includes("Tra cứu lỗi.")
          );
        }""",
        timeout=30000,
    )

    message = checker_page.locator("#check-status").inner_text()
    if "Đã tra cứu xong UID" not in message:
        raise RuntimeError(message or "Không nhận được kết quả tra cứu.")

    checker_page.locator("#save-result").click()
    result = checker_page.locator("#uid-result").inner_text()
    print(f"[ĐÃ LƯU] {uid} — {result}")


def main():
    processed = set()

    with sync_playwright() as playwright:
        context = playwright.chromium.launch_persistent_context(
            user_data_dir=PROFILE_DIR,
            headless=False,
            viewport={"width": 1280, "height": 900},
        )

        community_page = context.new_page()
        checker_page = context.new_page()

        community_page.goto(COMMUNITY_URL, wait_until="domcontentloaded")
        checker_page.goto(CHECKER_URL, wait_until="domcontentloaded")

        print("Hãy tự đăng nhập tài khoản trên tab Cộng đồng.")
        print("Khi UID xuất hiện, tool sẽ tự chuyển UID sang trang kiểm tra.")
        print("Sau khi xong một tài khoản, hãy đăng xuất thủ công rồi đăng nhập tài khoản tiếp theo.")
        print("Nhấn Ctrl+C trong cửa sổ này để dừng. Hồ sơ trình duyệt được lưu cục bộ.")

        last_uid = None
        try:
            while True:
                uid = read_visible_uid(community_page)

                if not uid:
                    last_uid = None
                    time.sleep(1)
                    continue

                if uid != last_uid and uid not in processed:
                    last_uid = uid
                    try:
                        submit_uid(checker_page, uid)
                        processed.add(uid)
                    except Exception as error:
                        print(f"[LỖI] UID {uid}: {error}")
                        # Do not retry continuously for the same visible UID.
                        processed.add(uid)

                time.sleep(1)

        except KeyboardInterrupt:
            print("\nĐã dừng cầu nối UID.")
        finally:
            context.close()


if __name__ == "__main__":
    main()
