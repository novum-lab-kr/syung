#!/usr/bin/env bash
# OSRM foot routing for South Korea (OpenStreetMap, Geofabrik extract) — built for 슝 walking times
# 받은 자료에 우리 보충 길(server/osrm-foot-extra.osm — 공개 OSM 에 없는 실제 계단 · 보도)을 합쳐 south-korea-latest.osm.pbf 로 둔다.
# 버스 도로망(osrm-build-bus.sh) · pipeline/fix_bus_stops.py 도 이 파일을 읽지만 보충은 걷는 길뿐이라 차 · 버스 길에는 영향 없다.
# 합치기에 osmium-tool 이 필요하다(apt install osmium-tool).
set -euo pipefail
EXTRA="$(cd "$(dirname "$0")" && pwd)/osrm-foot-extra.osm"
command -v osmium >/dev/null || { echo "osmium 이 없다 — apt install osmium-tool" >&2; exit 1; }
[ -f "$EXTRA" ] || { echo "보충 길 파일이 없다: $EXTRA" >&2; exit 1; }
cd /var/lib/osrm
IMG=ghcr.io/project-osrm/osrm-backend:v6.0.0
echo "$(date -u +%T) download"; curl -fsSL -o south-korea-raw.osm.pbf https://download.geofabrik.de/asia/south-korea-latest.osm.pbf
echo "$(date -u +%T) merge $EXTRA"; osmium merge --overwrite -o south-korea-latest.osm.pbf south-korea-raw.osm.pbf "$EXTRA"
rm -f south-korea-raw.osm.pbf
ls -la south-korea-latest.osm.pbf
docker pull -q $IMG
echo "$(date -u +%T) extract"; docker run --rm -v /var/lib/osrm:/data $IMG osrm-extract -p /opt/foot.lua /data/south-korea-latest.osm.pbf
echo "$(date -u +%T) partition"; docker run --rm -v /var/lib/osrm:/data $IMG osrm-partition /data/south-korea-latest.osrm
echo "$(date -u +%T) customize"; docker run --rm -v /var/lib/osrm:/data $IMG osrm-customize /data/south-korea-latest.osrm
echo "$(date -u +%T) done"
