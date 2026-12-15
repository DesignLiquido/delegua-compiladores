/*
 * dj_comum.c - partes do tempo de execucao iguais em todos os alvos.
 */
#include "dj.h"

static dj_u16 dj_estado_aleatorio = 0xACE1u;

static dj_u16 dj_proximo_aleatorio(void)
{
    dj_u16 x = dj_estado_aleatorio;
    x ^= (dj_u16)(x << 7);
    x ^= (dj_u16)(x >> 9);
    x ^= (dj_u16)(x << 8);
    dj_estado_aleatorio = x;
    return x;
}

dj_i16 dj_aleatorio_entre(dj_i32 minimo, dj_i32 maximo)
{
    dj_u16 amplitude;
    if (maximo <= minimo)
        return (dj_i16)minimo;
    amplitude = (dj_u16)(maximo - minimo);
    return (dj_i16)(minimo + (dj_i32)(dj_proximo_aleatorio() % amplitude));
}
