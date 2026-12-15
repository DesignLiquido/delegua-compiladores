/*
 * dj_megadrive.c - alvo Mega Drive / Genesis (SGDK 2.x).
 *
 * Video: tela de 256 x 224 (32 x 28 celulas) com planos de 32 x 32 celulas, para
 * que cada mapa de celulas seja contiguo na VRAM.
 *   - Plano B: celulas coloridas. 16 tiles solidos (um por cor da paleta PAL0).
 *   - Plano A: texto, com a fonte padrao do SGDK na paleta PAL1 (toda branca).
 * O programa desenha em dois mapas na RAM; esperarQuadro() os envia por DMA
 * (2 transferencias, 3,5 KB) durante o retraco vertical.
 *
 * Controle 1: direcional, A e C = BOTAO_A, B = BOTAO_B, START = BOTAO_INICIAR.
 * escreva() vai para o console de depuracao (kprintf, visivel em emuladores
 * com KMod, como o Gens KMod e o BlastEm).
 */
#include <genesis.h>

#include "dj.h"

#define DJ_CELULAS (DJ_LARGURA_TELA * DJ_ALTURA_TELA)
#define DJ_TILE_COR(cor) TILE_ATTR_FULL(PAL0, FALSE, FALSE, FALSE, TILE_USER_INDEX + (cor))
#define DJ_TILE_LETRA(c) TILE_ATTR_FULL(PAL1, TRUE, FALSE, FALSE, TILE_FONT_INDEX + ((c) - 32))

static u16 dj_mapa_cores[DJ_CELULAS];
static u16 dj_mapa_textos[DJ_CELULAS];

static u16 dj_botoes = 0;
static u16 dj_botoes_anteriores = 0;
static u16 dj_quadro = 0;

static char dj_linha_saida[64];
static u16 dj_tamanho_saida = 0;

/* Mesma paleta do hospedeiro, convertida para 9 bits (3 por canal). */
static const u16 dj_paleta[16] = {
    RGB24_TO_VDPCOLOR(0x000000), /* 0 preto */
    RGB24_TO_VDPCOLOR(0xFFFFFF), /* 1 branco */
    RGB24_TO_VDPCOLOR(0x888888), /* 2 cinza */
    RGB24_TO_VDPCOLOR(0x444444), /* 3 cinza escuro */
    RGB24_TO_VDPCOLOR(0xE04040), /* 4 vermelho */
    RGB24_TO_VDPCOLOR(0xF09030), /* 5 laranja */
    RGB24_TO_VDPCOLOR(0xF0E040), /* 6 amarelo */
    RGB24_TO_VDPCOLOR(0x60C848), /* 7 verde */
    RGB24_TO_VDPCOLOR(0x287838), /* 8 verde escuro */
    RGB24_TO_VDPCOLOR(0x48C8DC), /* 9 ciano */
    RGB24_TO_VDPCOLOR(0x3860E0), /* 10 azul */
    RGB24_TO_VDPCOLOR(0x202868), /* 11 azul escuro */
    RGB24_TO_VDPCOLOR(0xA858D8), /* 12 roxo */
    RGB24_TO_VDPCOLOR(0xE878B8), /* 13 rosa */
    RGB24_TO_VDPCOLOR(0x906038), /* 14 marrom */
    RGB24_TO_VDPCOLOR(0xE8D0A8), /* 15 bege */
};

/* ------------------------------------------------------------------ */
/* Tela                                                               */
/* ------------------------------------------------------------------ */

void dj_limpar_tela(void)
{
    memset(dj_mapa_cores, 0, sizeof(dj_mapa_cores));
    memset(dj_mapa_textos, 0, sizeof(dj_mapa_textos));
}

void dj_desenhar_celula(dj_i32 x, dj_i32 y, dj_i32 cor)
{
    if (x < 0 || y < 0 || x >= DJ_LARGURA_TELA || y >= DJ_ALTURA_TELA)
        return;
    dj_mapa_cores[(u16)y * DJ_LARGURA_TELA + (u16)x] = DJ_TILE_COR(cor & 15);
}

void dj_desenhar_texto(dj_i32 x, dj_i32 y, const char *texto)
{
    u16 *linha;
    if (y < 0 || y >= DJ_ALTURA_TELA)
        return;
    linha = &dj_mapa_textos[(u16)y * DJ_LARGURA_TELA];
    for (; *texto; texto++, x++)
    {
        char c = *texto;
        if (x < 0 || x >= DJ_LARGURA_TELA)
            continue;
        if (c == ' ')
            linha[x] = 0;
        else
            linha[x] = DJ_TILE_LETRA((c >= 32 && c < 127) ? c : '?');
    }
}

void dj_desenhar_numero(dj_i32 x, dj_i32 y, dj_i32 numero)
{
    char texto[12];
    char *p = &texto[11];
    u32 magnitude = numero < 0 ? (u32)(-numero) : (u32)numero;
    *p = 0;
    do
    {
        *--p = (char)('0' + magnitude % 10);
        magnitude /= 10;
    } while (magnitude);
    if (numero < 0)
        *--p = '-';
    dj_desenhar_texto(x, y, p);
}

/* ------------------------------------------------------------------ */
/* Controle e tempo                                                   */
/* ------------------------------------------------------------------ */

static u16 dj_ler_controle(void)
{
    u16 estado = JOY_readJoypad(JOY_1);
    u16 botoes = 0;
    if (estado & BUTTON_UP)
        botoes |= DJ_BOTAO_CIMA;
    if (estado & BUTTON_DOWN)
        botoes |= DJ_BOTAO_BAIXO;
    if (estado & BUTTON_LEFT)
        botoes |= DJ_BOTAO_ESQUERDA;
    if (estado & BUTTON_RIGHT)
        botoes |= DJ_BOTAO_DIREITA;
    if (estado & (BUTTON_A | BUTTON_C))
        botoes |= DJ_BOTAO_A;
    if (estado & BUTTON_B)
        botoes |= DJ_BOTAO_B;
    if (estado & BUTTON_START)
        botoes |= DJ_BOTAO_INICIAR;
    return botoes;
}

dj_i16 dj_botao(dj_i32 botao)
{
    return (dj_botoes & botao) != 0;
}

dj_i16 dj_botao_pressionado(dj_i32 botao)
{
    return (dj_botoes & ~dj_botoes_anteriores & botao) != 0;
}

dj_i16 dj_quadro_atual(void)
{
    return (dj_i16)dj_quadro;
}

void dj_esperar_quadro(void)
{
    DMA_queueDma(DMA_VRAM, (void *)dj_mapa_cores, VDP_BG_B, DJ_CELULAS, 2);
    DMA_queueDma(DMA_VRAM, (void *)dj_mapa_textos, VDP_BG_A, DJ_CELULAS, 2);
    SYS_doVBlankProcess();

    dj_quadro++;
    dj_botoes_anteriores = dj_botoes;
    dj_botoes = dj_ler_controle();
}

/* ------------------------------------------------------------------ */
/* Depuracao                                                          */
/* ------------------------------------------------------------------ */

void dj_escreva_texto(const char *texto)
{
    while (*texto && dj_tamanho_saida < sizeof(dj_linha_saida) - 1)
        dj_linha_saida[dj_tamanho_saida++] = *texto++;
    dj_linha_saida[dj_tamanho_saida] = 0;
}

void dj_escreva_numero(dj_i32 numero)
{
    char texto[12];
    char *p = &texto[11];
    u32 magnitude = numero < 0 ? (u32)(-numero) : (u32)numero;
    *p = 0;
    do
    {
        *--p = (char)('0' + magnitude % 10);
        magnitude /= 10;
    } while (magnitude);
    if (numero < 0)
        *--p = '-';
    dj_escreva_texto(p);
}

void dj_escreva_fim_linha(void)
{
    kprintf("%s", dj_linha_saida);
    dj_tamanho_saida = 0;
    dj_linha_saida[0] = 0;
}

/* ------------------------------------------------------------------ */
/* Ponto de entrada                                                   */
/* ------------------------------------------------------------------ */

static void dj_iniciar_video(void)
{
    u16 paletaTexto[16];
    u32 tile[8];
    u16 i, j;

    VDP_setScreenWidth256();
    VDP_setPlaneSize(32, 32, TRUE);
    VDP_setBackgroundColor(0);

    PAL_setPalette(PAL0, dj_paleta, CPU);
    /* A fonte pode usar qualquer indice nao nulo: PAL1 inteira branca. */
    paletaTexto[0] = 0;
    for (i = 1; i < 16; i++)
        paletaTexto[i] = RGB24_TO_VDPCOLOR(0xFFFFFF);
    PAL_setPalette(PAL1, paletaTexto, CPU);

    /* Tile solido da cor i: todos os pixels (4 bits) com valor i. */
    for (i = 0; i < 16; i++)
    {
        u32 linha = (u32)i * 0x11111111UL;
        for (j = 0; j < 8; j++)
            tile[j] = linha;
        VDP_loadTileData(tile, TILE_USER_INDEX + i, 1, CPU);
    }

    VDP_clearPlane(BG_A, TRUE);
    VDP_clearPlane(BG_B, TRUE);
}

int main(bool hardReset)
{
    (void)hardReset;
    dj_iniciar_video();
    dj_limpar_tela();
    dj_programa();

    /* O programa Delegua terminou: mantem a ultima tela. */
    while (TRUE)
        dj_esperar_quadro();
    return 0;
}
