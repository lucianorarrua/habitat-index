# Photon (OpenStreetMap's geocoder) for the big geocoding jobs, run on this machine. Photon has no official image.
# Photon 1.x needs Java 21, and always answers structured queries over what it imports from a JSON dump.
FROM eclipse-temurin:21-jre@sha256:29a28010cbba870b62ada5c495c258393aef8476c9ba886059de4901024bbd6b

RUN apt-get update && apt-get install -y --no-install-recommends zstd && rm -rf /var/lib/apt/lists/*

ADD --checksum=sha256:a89707c0045e4807b2a1180e132e68e108d998709f48b6c94b98a6e281f571a5 --chmod=644 \
  https://github.com/komoot/photon/releases/download/1.3.0/photon-1.3.0.jar /opt/photon.jar
COPY --chmod=755 photon.sh /usr/local/bin/photon

# A new volume takes this folder's owner, so nothing runs as root.
RUN useradd --system photon && install -d -o photon /data
USER photon
VOLUME /data
WORKDIR /data
EXPOSE 2322
ENTRYPOINT ["photon"]
CMD ["serve"]
