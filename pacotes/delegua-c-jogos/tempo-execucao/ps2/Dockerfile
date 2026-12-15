# Imagem oficial do ps2dev (toolchain do EE e do IOP, ps2sdk e gsKit), fixada por
# digest, mais o make. Usada por `delegua-c-jogos --alvo ps2` quando o ps2sdk não
# está instalado localmente.
FROM ghcr.io/ps2dev/ps2dev@sha256:252bd30657839385a58774d1a622ed78c73f1d3c31956e3827e451fa0d92dccb

RUN apk add --no-cache make

WORKDIR /projeto
ENTRYPOINT ["make"]
