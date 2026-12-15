#!/bin/sh
# Uso: executar-ares.sh <rom> <diretorio de saida> [segundos] [sistema]
# Roda a ROM no ares (sistema padrao: "Nintendo 64") ate a saida do emulador
# conter "FIM DO ROTEIRO" ou esgotar o tempo. Grava ares.log e a tela final
# (tela.png e tela.ppm) no diretorio de saida. Sistemas sem saida de depuracao
# no ares (Super Famicom) rodam pelo tempo todo e sao conferidos pela tela.
ROM="$1"
SAIDA="$2"
LIMITE="${3:-240}"
SISTEMA="${4:-Nintendo 64}"

Xvfb :9 -screen 0 800x600x24 >/dev/null 2>&1 &
XVFB=$!
export DISPLAY=:9
sleep 2

: > "$SAIDA/ares.log"
ares --system "$SISTEMA" --no-file-prompt --setting Audio/Driver=None "$ROM" >> "$SAIDA/ares.log" 2>&1 &
ARES=$!

decorrido=0
while [ "$decorrido" -lt "$LIMITE" ]; do
    if grep -q "FIM DO ROTEIRO" "$SAIDA/ares.log"; then break; fi
    sleep 2
    decorrido=$((decorrido + 2))
done

xwd -root -silent > "$SAIDA/tela.xwd"
convert xwd:"$SAIDA/tela.xwd" "$SAIDA/tela.png"
convert xwd:"$SAIDA/tela.xwd" "$SAIDA/tela.ppm"
rm -f "$SAIDA/tela.xwd"
kill "$ARES" "$XVFB" 2>/dev/null
exit 0
