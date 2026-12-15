# Emulador ares (pacote do Ubuntu 26.04) sem janela: Xvfb e Vulkan por software
# (lavapipe) para o paraLLEl-RDP do Nintendo 64. Usado nos testes dos alvos n64 e snes.
FROM ubuntu:26.04
RUN apt-get update \
 && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
      ares xvfb xauth x11-apps imagemagick libgl1-mesa-dri mesa-vulkan-drivers libvulkan1 \
 && rm -rf /var/lib/apt/lists/*
COPY executar-ares.sh /usr/local/bin/executar-ares.sh
ENTRYPOINT ["/bin/sh", "/usr/local/bin/executar-ares.sh"]
