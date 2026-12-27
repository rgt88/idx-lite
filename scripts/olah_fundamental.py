#!/usr/bin/env python3
"""
Olahan fundamental: angka tahun berjalan dan ukuran mutu untuk semua saham, tanpa mengambil data baru.

  python scripts/olah_fundamental.py               # baca docs/data, perbarui fundamentals.json
  python scripts/olah_fundamental.py --show EMTK   # cetak hasil satu saham

Masukan : fundamentals/KODE.json (kuartalan, tahunan), brief/KODE.json (utang/modal)
Keluaran: kolom tambahan per saham di fundamentals.json:
  ytd      {year, months, to, rev, rev_yoy, ni, ni_yoy, eps, npm}: jumlah kuartal sesudah tahun buku terakhir,
           dibandingkan dengan periode yang SAMA tahun lalu (bukan dengan setahun penuh)
  untung   berapa tahun buku terakhir berturut-turut laba
  n_annual jumlah tahun buku yang tersedia (Yahoo paling banyak 4)
  der      utang / modal dalam kali (0,5 = utang separuh modal)

Dijalankan workflow `fundamental` sesudah fetch_fundamentals.py, yang menulis ulang baris saham yang diambil.
Angka yang kuartalnya tidak lengkap dibiarkan kosong, tidak ditebak.
"""
import argparse
import json
import pathlib

DATA = pathlib.Path(__file__).resolve().parent.parent / "docs" / "data"
SUMMARY = DATA / "fundamentals.json"


def load(path, default=None):
    try:
        return json.loads(path.read_text())
    except Exception:
        return default


def month(d):
    """'2026-09-30' -> nomor bulan berurutan, supaya jarak antar periode bisa dihitung."""
    return int(d[:4]) * 12 + int(d[5:7]) - 1


def growth(cur, prev):
    if cur is None or not prev:
        return None
    return round((cur - prev) / abs(prev) * 100, 1)


def total(rows, key):
    v = [r.get(key) if r else None for r in rows]
    return sum(v) if v and all(x is not None for x in v) else None


def ytd(quarters, annual):
    """Tahun berjalan = kuartal ke-1 s.d. terakhir sesudah tahun buku terakhir yang sudah dilaporkan."""
    if not quarters or not annual:
        return None
    q = {month(r["date"]): r for r in quarters}
    fy = annual[-1]
    end = month(fy["date"])
    n = max((k for k in range(1, 5) if q.get(end + 3 * k) and
             any(q[end + 3 * k].get(x) is not None for x in ("revenue", "net_income"))), default=0)
    if not n:
        return None
    cur = [q.get(end + 3 * k) for k in range(1, n + 1)]
    same = [q.get(end - 12 + 3 * k) for k in range(1, n + 1)]     # kuartal yang sama tahun lalu
    rest = [q.get(end - 12 + 3 * k) for k in range(n + 1, 5)]     # sisa kuartal tahun lalu

    def prior(key):
        direct = total(same, key)
        if direct is not None:
            return direct
        # Yahoo jarang punya semua kuartal tahun lalu: setahun penuh dikurangi kuartal sisanya
        left = 0 if n == 4 else total(rest, key)
        return None if fy.get(key) is None or left is None else fy[key] - left

    rev, ni, eps = (total(cur, k) for k in ("revenue", "net_income", "eps"))
    out = {"year": int(fy["date"][:4]) + 1, "months": 3 * n, "to": cur[-1]["date"],
           "rev": rev, "rev_yoy": growth(rev, prior("revenue")),
           "ni": ni, "ni_yoy": growth(ni, prior("net_income")),
           "eps": None if eps is None else round(eps, 2),
           "npm": round(ni / rev * 100, 1) if rev and rev > 0 and ni is not None else None}
    return out if rev is not None or ni is not None else None


def streak(annual):
    n = 0
    for r in reversed(annual or []):
        if (r.get("net_income") or 0) <= 0:
            break
        n += 1
    return n


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--show")
    args = ap.parse_args()
    summary = load(SUMMARY)
    if not summary or not summary.get("stocks"):
        raise SystemExit("fundamentals.json tidak ada; jalankan fetch_fundamentals.py dulu")
    n = {"ytd": 0, "der": 0}
    for sym, s in summary["stocks"].items():
        d = load(DATA / "fundamentals" / f"{sym}.json")
        if d:
            s["ytd"] = ytd(d.get("quarters"), d.get("annual"))
            s["untung"], s["n_annual"] = streak(d.get("annual")), len(d.get("annual") or [])
        b = load(DATA / "brief" / f"{sym}.json")
        if b:
            der = (((b.get("data") or {}).get("fundamentals") or {}).get("health") or {}).get("debt_to_equity")
            s["der"] = round(der, 2) if isinstance(der, (int, float)) else None
        n["ytd"] += bool(s.get("ytd"))
        n["der"] += s.get("der") is not None
    SUMMARY.write_text(json.dumps(summary, separators=(",", ":")))
    print(f"olahan fundamental: {len(summary['stocks'])} saham, tahun berjalan {n['ytd']}, utang/modal {n['der']}")
    if args.show:
        print(json.dumps(summary["stocks"].get(args.show.upper()), indent=1))


if __name__ == "__main__":
    main()
