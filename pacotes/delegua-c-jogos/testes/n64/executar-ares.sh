#!/bin/sh
# Uso: executar-ares.sh <rom.z64> <diretorio de saida> [segundos]
# Roda a ROM no ares ate a saida ISViewer conter "FIM DO ROTEIRO" (ou esgotar o
# tempo). Grava ares.log e uma captura da tela (tela.png) no diretorio de saida.
ROM="$1"
SAIDA="$2"
LIMITE="${3:-240}"

Xvfb :9 -screen 0 800x600x24 >/dev/null 2>&1 &
XVFB=$!
export DISPLAY=:9
sleep 2

: > "$SAIDA/ares.log"
ares --system "Nintendo 64" --no-file-prompt --setting Audio/Driver=None "$ROM" >> "$SAIDA/ares.log" 2>&1 &
ARES=$!

decorrido=0
while [ "$decorrido" -lt "$LIMITE" ]; do
    if grep -q "FIM DO ROTEIRO" "$SAIDA/ares.log"; then break; fi
    sleep 2
    decorrido=$((decorrido + 2))
done

xwd -root -silent | convert xwd:- "$SAIDA/tela.png" 2>/dev/null
kill "$ARES" "$XVFB" 2>/dev/null
grep -q "FIM DO ROTEIRO" "$SAIDA/ares.log"
