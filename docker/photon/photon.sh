#!/bin/bash
# Runs the local Photon: `import` downloads the dump and builds the database, `serve` answers from it.
set -euo pipefail

# Building the index needs far more memory than answering from it: with 512 MB it rejects its own writes.
import_heap=2g
serve_heap=512m
dump_url=${PHOTON_DUMP_URL:-https://download1.graphhopper.com/public/south-america/argentina/photon-dump-argentina-1.0-latest.jsonl.zst}
# Only the places of this province; empty imports the whole dump.
province=${PHOTON_PROVINCE-Santa Fe}

places() {
  if [ -z "$province" ]; then
    zstd -dc "$1"
  else
    # The two first lines are the header and the country names; then, the places whose address lies in the province.
    # One fixed text compared as bytes keeps up with zstd: more than one takes twice as long over a dump this size.
    { zstd -dc "$1" 2> /dev/null || true; } | head -n 2
    # Finding none (1) is no error here: `import` tells it by the size of the database.
    zstd -dc "$1" | { LC_ALL=C grep -aF "\"state\":\"$province\"" || [ $? -eq 1 ]; }
  fi
}

# Photon only keeps each place's center and bounds: without the outlines, some of them of thousands of points, it has less
# to read for nothing.
without_outlines() {
  LC_ALL=C sed -E 's/,"geometry":\{"type":"[A-Za-z]+","coordinates":[^"{}]*\}//g'
}

# Whoever runs holds the lock until it ends, so that an import never replaces the database of a running server.
exec 9> /data/lock
only_one() {
  flock --nonblock 9 || { echo "Photon is already running over this data: stop it first (docker compose --profile photon stop photon)." >&2; exit 1; }
}

case "${1:-serve}" in
  import)
    only_one
    # Built apart, so that a failed import leaves the previous database as it was. What it did get to write is not kept.
    trap 'rm -rf /data/new /data/dump || true' EXIT
    rm -rf /data/new /data/dump
    mkdir /data/new /data/dump
    echo "Downloading $dump_url"
    curl -fsSL --retry 3 -o /data/dump/places.zst "$dump_url"
    curl -fsSL --retry 3 -o /data/dump/places.md5 "$dump_url.md5"
    echo "$(cut -d ' ' -f 1 /data/dump/places.md5)  /data/dump/places.zst" | md5sum --check --quiet
    echo "Importing ${province:-the whole dump}"
    places /data/dump/places.zst | without_outlines | java "-Xmx$import_heap" -jar /opt/photon.jar import -import-file - -data-dir /data/new
    rm -rf /data/dump
    # With no places, as when the province is misspelled, Photon builds an empty database of about a megabyte.
    if [ "$(du -sm /data/new | cut -f 1)" -lt 20 ]; then
      echo "The dump has hardly any place of ${province:-the whole dump}: the previous database, if any, stays as it was." >&2
      exit 1
    fi
    # From here on the new database may be the only one.
    trap - EXIT
    rm -rf /data/current
    mv /data/new /data/current
    echo "Done: $(du -sh /data/current | cut -f 1)"
    ;;
  serve)
    only_one
    if [ ! -d /data/current ]; then
      echo "There is no database yet: run the import first (docker compose --profile photon run --rm photon import)." >&2
      exit 1
    fi
    exec java "-Xmx$serve_heap" -jar /opt/photon.jar serve -data-dir /data/current -listen-ip 0.0.0.0
    ;;
  *)
    echo "Usage: photon import | serve" >&2
    exit 2
    ;;
esac
