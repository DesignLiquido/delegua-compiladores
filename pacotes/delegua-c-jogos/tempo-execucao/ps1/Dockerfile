# Imagem com PSn00bSDK 0.24 e GCC mipsel-none-elf 12.3.0 (versões pré-compiladas
# oficiais do projeto, conferidas por SHA-256). Usada por `delegua-c-jogos --alvo ps1`
# quando o PSn00bSDK não está instalado localmente.
FROM ubuntu:24.04

RUN apt-get update \
 && apt-get install -y --no-install-recommends cmake ninja-build unzip curl ca-certificates \
 && rm -rf /var/lib/apt/lists/*

ARG URL_BASE=https://github.com/Lameguy64/PSn00bSDK/releases/download/v0.24
RUN curl -fsSL -o /tmp/sdk.zip "$URL_BASE/PSn00bSDK-0.24-Linux.zip" \
 && curl -fsSL -o /tmp/gcc.zip "$URL_BASE/gcc-mipsel-none-elf-12.3.0-linux.zip" \
 && echo "5ada7c9478d795b22bde96ee23d6869290c14a740bcde3d57c01c342a26ded35  /tmp/sdk.zip" | sha256sum -c - \
 && echo "228f031a25cf2687d8845fd1421f625bafc211fa27da428e458e80d030a726f8  /tmp/gcc.zip" | sha256sum -c - \
 && mkdir -p /opt/psn00bsdk /opt/mipsel-none-elf \
 && unzip -q /tmp/sdk.zip -d /opt/psn00bsdk \
 && unzip -q /tmp/gcc.zip -d /opt/mipsel-none-elf \
 && rm /tmp/sdk.zip /tmp/gcc.zip

ENV PATH="/opt/mipsel-none-elf/bin:/opt/psn00bsdk/PSn00bSDK-0.24-Linux/bin:${PATH}"
ENV PSN00BSDK_LIBS=/opt/psn00bsdk/PSn00bSDK-0.24-Linux/lib/libpsn00b

WORKDIR /projeto
ENTRYPOINT ["/bin/sh", "-c", "cmake --preset default . && cmake --build ./build"]
