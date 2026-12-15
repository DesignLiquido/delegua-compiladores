# Imagem com o PVSnesLib 4.8.0 (versão pré-compilada oficial para Linux, conferida
# por SHA-256): compilador C 816-tcc, montador WLA-DX e bibliotecas do Super
# Nintendo. Usada por `delegua-c-jogos --alvo snes` quando o PVSnesLib não está
# instalado localmente.
FROM ubuntu:24.04

RUN apt-get update \
 && apt-get install -y --no-install-recommends make unzip curl ca-certificates python3 \
 && rm -rf /var/lib/apt/lists/*

ARG URL_PVSNESLIB=https://github.com/alekmaul/pvsneslib/releases/download/4.8.0/pvsneslib_480_64b_linux_release.zip
RUN curl -fsSL -o /tmp/pvsneslib.zip "$URL_PVSNESLIB" \
 && echo "2ff760177c05fb1cf9f7eb33f5d430ffbac5bccaa90996d70f322f08405cee49  /tmp/pvsneslib.zip" | sha256sum -c - \
 && mkdir -p /opt \
 && unzip -q /tmp/pvsneslib.zip -d /opt \
 && rm /tmp/pvsneslib.zip

WORKDIR /projeto
ENV PVSNESLIB_HOME=/opt/pvsneslib
ENTRYPOINT ["make"]
