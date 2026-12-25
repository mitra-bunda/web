"""Membuat ulang PDF di folder cetak/ dari halaman Bingkai QR Code (alat bantu pengembangan, bukan bagian aplikasi).

Butuh Python dan Playwright. Jalankan aplikasi dengan SITUS_URL=https://apotekmitrabunda.up.railway.app, lalu:
  ALAMAT=http://localhost:3000 ADMIN_USERNAME=... ADMIN_PASSWORD=... python3 scripts/buat-bingkai-pdf.py
"""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

alamat = os.environ["ALAMAT"]
tujuan = Path(__file__).resolve().parent.parent / "cetak"
with sync_playwright() as pw:
    hal = pw.chromium.launch().new_page()
    hal.goto(alamat + "/masuk")
    hal.fill("[name=whatsapp]", os.environ["ADMIN_USERNAME"])
    hal.fill("[name=sandi]", os.environ["ADMIN_PASSWORD"])
    hal.click(".m-form button[type=submit]")
    hal.wait_for_url("**/admin")
    for ukuran in ("a6", "a4-isi-4", "a5", "a4"):
        hal.goto(f"{alamat}/admin/kepuasan/bingkai?ukuran={ukuran}", wait_until="networkidle")
        hal.pdf(path=str(tujuan / f"bingkai-qr-{ukuran}.pdf"), prefer_css_page_size=True, print_background=True)
