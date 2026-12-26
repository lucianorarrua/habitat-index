#!/bin/bash
# Runs the local Photon: `import` downloads the dump and builds the database, `serve` answers from it.
set -euo pipefail

heap=${PHOTON_HEAP:-512m}
dump_url=${PHOTON_DUMP_URL:-https://download1.graphhopper.com/public/south-america/argentina/photon-dump-argentina-1.0-latest.jsonl.zst}
# Only the places of this province; empty imports the whole dump.
province=${PHOTON_PROVINCE-Santa Fe}

only_province() {
  if [ -z "$province" ]; then
    cat
  else
    # The header and the country names, then the places whose address lies in the province. Compared as bytes, which is
    # far faster over lines this long.
    LC_ALL=C grep -aF -e '{"type":"NominatimDumpFile"' -e '{"type":"CountryInfo"' -e "\"state\":\"$province\""
  fi
}

case "${1:-serve}" in
  import)
    # Built apart, so that a failed import leaves the previous database as it was.
    rm -rf /data/new /data/dump
    mkdir /data/new /data/dump
    echo "Downloading $dump_url"
    curl -fsSL --retry 3 -o /data/dump/places.zst "$dump_url"
    curl -fsSL --retry 3 -o /data/dump/places.md5 "$dump_url.md5"
    echo "$(cut -d ' ' -f 1 /data/dump/places.md5)  /data/dump/places.zst" | md5sum --check --quiet
    echo "Importing ${province:-the whole dump}"
    zstd -dc /data/dump/places.zst | only_province | java "-Xmx$heap" -jar /opt/photon.jar import -import-file - -data-dir /data/new
    rm -rf /data/dump /data/current
    mv /data/new /data/current
    echo "Done: $(du -sh /data/current | cut -f 1)"
    ;;
  serve)
    if [ ! -d /data/current ]; then
      echo "There is no database yet: run the import first (docker compose --profile photon run --rm photon import)." >&2
      exit 1
    fi
    exec java "-Xmx$heap" -jar /opt/photon.jar serve -data-dir /data/current -listen-ip 0.0.0.0
    ;;
  *)
    echo "Usage: photon import | serve" >&2
    exit 2
    ;;
esac
