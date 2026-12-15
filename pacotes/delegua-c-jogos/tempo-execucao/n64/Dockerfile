# Imagem com o toolchain MIPS64 pré-compilado do libdragon (pacote .deb oficial,
# conferido por SHA-256) e o libdragon compilado a partir de um commit fixo do ramo
# trunk. Usada por `delegua-c-jogos --alvo n64` quando o libdragon não está
# instalado localmente.
FROM ubuntu:24.04

RUN apt-get update \
 && apt-get install -y --no-install-recommends build-essential git curl ca-certificates libpng-dev \
 && rm -rf /var/lib/apt/lists/*

ARG URL_TOOLCHAIN=https://github.com/DragonMinded/libdragon/releases/download/toolchain-continuous-prerelease/gcc-toolchain-mips64-x86_64.deb
RUN curl -fsSL -o /tmp/toolchain.deb "$URL_TOOLCHAIN" \
 && echo "fac8e6572493a66468b7d45df41b042f90b1a630ec96aa218bd5fb1f320a0a4d  /tmp/toolchain.deb" | sha256sum -c - \
 && apt-get update \
 && apt-get install -y --no-install-recommends /tmp/toolchain.deb \
 && rm -rf /var/lib/apt/lists/* /tmp/toolchain.deb

ENV N64_INST=/opt/libdragon
ENV PATH="${N64_INST}/bin:${PATH}"

ARG COMMIT_LIBDRAGON=e356bf3f56f7afbf7e5246329562f145965cfdfc
RUN git init -q /tmp/libdragon \
 && cd /tmp/libdragon \
 && git fetch -q --depth 1 https://github.com/DragonMinded/libdragon "$COMMIT_LIBDRAGON" \
 && git checkout -q FETCH_HEAD \
 && make -j"$(nproc)" install-mk \
 && make -j"$(nproc)" libdragon tools \
 && make install tools-install \
 && cd / && rm -rf /tmp/libdragon

WORKDIR /projeto
ENTRYPOINT ["make"]
