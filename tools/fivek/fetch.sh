#!/usr/bin/env bash
# The 40 MIT-Adobe FiveK photos the grading bench uses (raw DNG + Expert C's 16-bit TIFF, about 2.3 GB) into
# workspace/grading/fivek/. Research-only licence: they stay in workspace/ (gitignored), never committed or shipped.
#   bash tools/fivek/fetch.sh
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"
DST="$HERE/../../workspace/grading/fivek"
mkdir -p "$DST/dng" "$DST/tiff_c"
cp "$HERE/pick.txt" "$DST/pick.txt"
cd "$DST"
B=https://data.csail.mit.edu/graphics/fivek/img
tr -d '\r' < pick.txt | while read -r id; do
  [ -n "$id" ] || continue
  [ -s "dng/$id.dng" ] || curl -s -f -m 600 -o "dng/$id.dng" "$B/dng/$id.dng" || echo "fail dng $id"
  [ -s "tiff_c/$id.tif" ] || curl -s -f -m 900 -o "tiff_c/$id.tif" "$B/tiff16_c/$id.tif" || echo "fail tif $id"
done
du -sh dng tiff_c
