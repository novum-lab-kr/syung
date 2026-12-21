#!/usr/bin/env bash
# OSRM foot routing for South Korea (OpenStreetMap, Geofabrik extract) — built for 슝 walking times
# 받은 자료에 우리 보충 길(server/osrm-foot-extra.osm — 공개 OSM 에 없는 실제 계단 · 보도)을 합쳐 south-korea-latest.osm.pbf 로 둔다.
# 버스 도로망(osrm-build-bus.sh) · pipeline/fix_bus_stops.py 도 이 파일을 읽지만 보충은 걷는 길뿐이라 차 · 버스 길에는 영향 없다.
# 합치기에 osmium-tool 이 필요하다(apt install osmium-tool).
# 프로필은 OSRM 기본 foot.lua 가 아니라 server/osrm-foot.lua(큰 찻길 고르기 비용만 올림) — 바꾸면 이 스크립트로 다시 지어야 반영된다.
#
# 안전하게 바꿔 끼우기: 받기 · 합치기 · extract · partition · customize 를 같은 디스크의 새 임시 폴더
# ($OSRM_DIR/build.XXXXXX)에서 끝까지 하고, 모두 성공했을 때만 결과를 $OSRM_DIR 로 옮긴다(mv = 같은 디스크 rename).
# 중간에 실패하면 임시 폴더만 지우고 원래 자료는 그대로 둔 채 0 아닌 값으로 끝난다.
# osrm-foot(서비스)가 읽는 경로 $OSRM_DIR/south-korea-latest.osrm 은 그대로다 — 다 끝나면 systemctl restart osrm-foot.
set -euo pipefail
OSRM_DIR="${OSRM_DIR:-/var/lib/osrm}"   # 시험만 바꾼다
EXTRA="$(cd "$(dirname "$0")" && pwd)/osrm-foot-extra.osm"
PROFILE="$(cd "$(dirname "$0")" && pwd)/osrm-foot.lua"
IMG=ghcr.io/project-osrm/osrm-backend:v6.0.0
NAME=south-korea-latest

# 시작 전에 멈출 것들 — 아무것도 받거나 쓰기 전에 본다
command -v osmium >/dev/null || { echo "osmium 이 없다 — apt install osmium-tool" >&2; exit 1; }
for tool in docker curl; do
  command -v "$tool" >/dev/null || { echo "$tool 이 없다" >&2; exit 1; }
done
[ -f "$EXTRA" ] || { echo "보충 길 파일이 없다: $EXTRA" >&2; exit 1; }
[ -f "$PROFILE" ] || { echo "걷기 프로필이 없다: $PROFILE" >&2; exit 1; }
[ -d "$OSRM_DIR" ] || { echo "OSRM 폴더가 없다: $OSRM_DIR" >&2; exit 1; }

WORK="$(mktemp -d "$OSRM_DIR/build.XXXXXX")"
trap 'rm -rf "$WORK"' EXIT              # 성공 · 실패 모두 임시 폴더는 치운다(성공이면 이미 비어 있다)

echo "$(date -u +%T) download → $WORK"
curl -fsSL -o "$WORK/south-korea-raw.osm.pbf" https://download.geofabrik.de/asia/south-korea-latest.osm.pbf
echo "$(date -u +%T) merge $EXTRA"
osmium merge --overwrite -o "$WORK/$NAME.osm.pbf" "$WORK/south-korea-raw.osm.pbf" "$EXTRA"
rm -f "$WORK/south-korea-raw.osm.pbf"
ls -la "$WORK/$NAME.osm.pbf"
docker pull -q "$IMG"
# 프로필은 /opt 안에 끼워 넣는다 — 기본 프로필처럼 옆의 /opt/lib 를 require 한다
echo "$(date -u +%T) extract";   docker run --rm -v "$PROFILE":/opt/syung-foot.lua:ro -v "$WORK":/data "$IMG" osrm-extract -p /opt/syung-foot.lua "/data/$NAME.osm.pbf"
echo "$(date -u +%T) partition"; docker run --rm -v "$WORK":/data "$IMG" osrm-partition "/data/$NAME.osrm"
echo "$(date -u +%T) customize"; docker run --rm -v "$WORK":/data "$IMG" osrm-customize "/data/$NAME.osrm"

# 결과가 실제로 있는지 — 없으면 바꿔 끼우지 않는다
shopt -s nullglob
built=("$WORK/$NAME".osrm*)
if [ "${#built[@]}" -eq 0 ] || [ ! -s "$WORK/$NAME.osm.pbf" ]; then
  echo "빌드 결과가 없다 — 원래 자료 그대로" >&2; exit 1
fi

# 바꿔 끼우기: .osrm* 먼저, pbf 는 맨 끝(버스 빌드 · fix_bus_stops 가 읽는 파일)
echo "$(date -u +%T) swap ${#built[@]} files → $OSRM_DIR"
for file in "${built[@]}"; do mv -f "$file" "$OSRM_DIR/"; done
mv -f "$WORK/$NAME.osm.pbf" "$OSRM_DIR/"
echo "$(date -u +%T) done — 이제 systemctl restart osrm-foot"
