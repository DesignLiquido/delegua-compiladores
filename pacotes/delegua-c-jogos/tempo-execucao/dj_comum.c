/*
 * dj_comum.c - partes do tempo de execucao iguais em todos os alvos.
 */
#include "dj.h"

static uint16_t dj_estado_aleatorio = 0xACE1u;

static uint16_t dj_proximo_aleatorio(void)
{
    uint16_t x = dj_estado_aleatorio;
    x ^= (uint16_t)(x << 7);
    x ^= (uint16_t)(x >> 9);
    x ^= (uint16_t)(x << 8);
    dj_estado_aleatorio = x;
    return x;
}

dj_i16 dj_aleatorio_entre(dj_i32 minimo, dj_i32 maximo)
{
    uint16_t amplitude;
    if (maximo <= minimo)
        return (dj_i16)minimo;
    amplitude = (uint16_t)(maximo - minimo);
    return (dj_i16)(minimo + (dj_i32)(dj_proximo_aleatorio() % amplitude));
}
