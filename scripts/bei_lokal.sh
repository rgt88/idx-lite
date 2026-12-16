#!/usr/bin/env bash
# Pekerjaan harian LAPTOP: data yang ditolak jaringan GitHub tetapi diterima jaringan rumah.
#   1. BEI (idx.co.id): foreign per saham, 46 indeks termasuk sektor, total broker  -> data/idx
#   2. Broker summary per saham + bandarmology + foreign (Indo Premier lewat CLI idx) -> data/flow
# Hanya kedua folder itu yang diterbitkan ke gh-pages; data lain tidak disentuh.
#
#   ./scripts/bei_lokal.sh            # otomatis: isi semua hari BEI yang bolong (maks 60 hari bursa) + broker summary
#   ./scripts/bei_lokal.sh 40         # paksa cek 40 hari bursa ke belakang
#   SKIP_FLOW=1 ./scripts/bei_lokal.sh   # hanya BEI
#   NO_DEPLOY=1 ./scripts/bei_lokal.sh   # uji saja, jangan terbitkan
#
# Dijalankan Task Scheduler Windows setiap hari bursa jam 17:00 dan saat login (lihat RUNBOOK).
# Aman diulang: bagian yang sudah ada dilewati; kalau Indo Premier gagal, data BEI tetap terbit.
set -uo pipefail
DAYS="${1:-0}"
EXTRA=""; [ "${BACKFILL:-0}" = "1" ] && EXTRA="--backfill"   # BACKFILL=1 ./bei_lokal.sh  -> isi mundur 1 tahun (sekali)
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
log() { echo "[$(TZ=Asia/Jakarta date '+%F %T') WIB] $*"; }
exec 9>"/tmp/idx-lite-bei.lock"
flock -n 9 || { log "pekerjaan lain masih berjalan, keluar"; exit 0; }

[ -f venv/bin/activate ] && source venv/bin/activate
export PATH="$HOME/.local/bin:$HOME/.cargo/bin:$PATH" IDX_PROGRESS=never
python -c "import curl_cffi" 2>/dev/null || pip install -q curl_cffi

REMOTE="$(git remote get-url origin)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

# 1. mulai dari data yang sedang tayang (summary.json hanya dibaca untuk memilih 100 saham teraktif)
log "ambil data tayang dari gh-pages"
git fetch -q --depth 1 "$REMOTE" gh-pages || { log "gagal fetch gh-pages"; exit 1; }
for p in data/idx data/flow data/summary.json; do
  rm -rf "docs/$p"
  if git cat-file -e "FETCH_HEAD:$p" 2>/dev/null; then
    git archive FETCH_HEAD "$p" | tar -x -C "$TMP"
    mkdir -p "$(dirname "docs/$p")" && cp -r "$TMP/$p" "docs/$p"
  fi
done

# 2. BEI
log "BEI (idx.co.id)"
OWN=()
if python scripts/fetch_idx.py --days "$DAYS" $EXTRA --method curl || python scripts/fetch_idx.py --days "$DAYS" $EXTRA --method browser; then
  OWN+=(data/idx)
else
  log "BEI gagal (Cloudflare menolak?); data BEI lama dipertahankan"
fi

# 3. Broker summary (Indo Premier)
if [ "${SKIP_FLOW:-0}" != "1" ]; then
  if command -v idx >/dev/null 2>&1; then
    log "broker summary & bandar (Indo Premier, $(idx version 2>/dev/null | head -1))"
    timeout 40m python scripts/fetch_flow.py --budget 35 && OWN+=(data/flow) \
      || { log "broker summary sebagian gagal; yang berhasil tetap diterbitkan"; [ -f docs/data/flow/meta.json ] && OWN+=(data/flow); }
  else
    log "CLI idx tidak ditemukan; lewati broker summary (pasang: lihat RUNBOOK, bagian Broker summary dari laptop)"
  fi
fi

[ "${NO_DEPLOY:-0}" = "1" ] && { log "NO_DEPLOY=1: tidak diterbitkan"; exit 0; }
[ ${#OWN[@]} -eq 0 ] && { log "tidak ada yang diterbitkan"; exit 1; }

# 4. terbitkan hanya folder milik pekerjaan ini (sama seperti .github/actions/publish)
for attempt in 1 2 3 4 5 6; do
  PUB="$TMP/pub$attempt"; mkdir -p "$PUB"; cd "$PUB"
  git init -q -b gh-pages
  git config user.name "$(git -C "$ROOT" config user.name || echo idx-lite)"
  git config user.email "$(git -C "$ROOT" config user.email || echo idx-lite@localhost)"
  git fetch -q --depth 1 "$REMOTE" gh-pages
  BASE="$(git rev-parse FETCH_HEAD)"
  git read-tree FETCH_HEAD && git checkout-index -a -f
  for p in "${OWN[@]}"; do rm -rf "$p"; mkdir -p "$(dirname "$p")"; cp -r "$ROOT/docs/$p" "$p"; done
  rm -f .git/index && git add -A
  if git diff --cached --quiet FETCH_HEAD; then log "tidak ada perubahan"; exit 0; fi
  git commit -q -m "laptop: ${OWN[*]} $(date -u +%FT%TZ)"
  if git push -q --force-with-lease="gh-pages:$BASE" "$REMOTE" HEAD:gh-pages; then log "terbit: ${OWN[*]} (percobaan $attempt)"; exit 0; fi
  cd "$ROOT"; log "gh-pages berubah saat menerbitkan; ulangi"; sleep $((RANDOM % 10 + 5))
done
log "gagal menerbitkan"; exit 1
