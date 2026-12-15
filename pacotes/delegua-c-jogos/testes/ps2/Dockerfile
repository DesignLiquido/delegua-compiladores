# AutoTest do emulador Play! (https://github.com/jpd002/Play-), compilado a partir
# de um commit fixo. Roda os ELFs de PlayStation 2 de um diretório sem janela, sem
# BIOS (HLE) e com GS nulo, até cada programa terminar, gravando a saída padrão em
# <elf>.result. Usado pelo teste do alvo ps2.
FROM ubuntu:24.04 AS compilacao

RUN apt-get update \
 && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
      build-essential cmake ninja-build git ca-certificates zlib1g-dev libcurl4-openssl-dev libssl-dev \
      libevdev-dev libgl-dev libglu1-mesa-dev libalut-dev libopenal-dev \
 && rm -rf /var/lib/apt/lists/*

ARG COMMIT_PLAY=c15873b58aeaa6ae6dd0e2886b6d4804afa9c76d
RUN git init -q /play && cd /play \
 && git fetch -q --depth 1 https://github.com/jpd002/Play- "$COMMIT_PLAY" \
 && git checkout -q FETCH_HEAD \
 && git submodule update -q --init --recursive --depth 1

RUN cmake -S /play -B /play/build -G Ninja -DCMAKE_BUILD_TYPE=Release \
      -DBUILD_PLAY=OFF -DBUILD_TESTS=ON -DBUILD_PSFPLAYER=OFF \
 && cmake --build /play/build --target autotest \
 && cp "$(find /play/build -type f -iname autotest -perm -u+x | head -1)" /usr/local/bin/AutoTest

FROM ubuntu:24.04
RUN apt-get update \
 && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
      zlib1g libcurl4t64 libssl3t64 libevdev2 libopenal1 \
 && rm -rf /var/lib/apt/lists/*
COPY --from=compilacao /usr/local/bin/AutoTest /usr/local/bin/AutoTest
ENTRYPOINT ["/usr/local/bin/AutoTest"]
