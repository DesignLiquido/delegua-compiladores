/*
 * dj_ps2.c - alvo PlayStation 2 (ps2sdk + gsKit).
 *
 * Video: o modo padrao do console (NTSC 640 x 448 ou PAL 640 x 512, entrelacado),
 * com dois buffers. A grade de 32 x 28 celulas de 8 x 8 pixels e pintada pela
 * CPU numa textura de 256 x 224 (32 bits), desenhada pelo GS como um sprite
 * ampliado 2x e centralizado. A fonte 8 x 8 e a `msx` da libdebug do ps2sdk.
 *
 * Controle 1 (porta 0): direcional, X ou quadrado = BOTAO_A, O ou triangulo =
 * BOTAO_B, START = BOTAO_INICIAR. Os modulos SIO2MAN e PADMAN vem da ROM do
 * console. escreva() vai para a saida padrao do EE (printf).
 *
 * Com DJ_ROTEIRO definido, os botoes vem de um roteiro embutido (roteiro.h:
 * DJ_TAMANHO_ROTEIRO e dj_roteiro[], uma mascara DJ_BOTAO_* por quadro) em vez
 * do controle, com a mesma semantica do --roteiro do hospedeiro. Ao fim do
 * roteiro, imprime o hash e a tela em texto e termina o programa.
 */
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <malloc.h>

#include <kernel.h>
#include <sifrpc.h>
#include <loadfile.h>
#include <libpad.h>
#include <dmaKit.h>
#include <gsKit.h>

#include "dj.h"

#ifdef DJ_ROTEIRO
#include "roteiro.h"
#endif

#define DJ_LARGURA_TEXTURA (DJ_LARGURA_TELA * 8)
#define DJ_ALTURA_TEXTURA (DJ_ALTURA_TELA * 8)
#define DJ_ESCALA 2

/* Fonte 8 x 8 da libdebug do ps2sdk: 8 bytes por caractere, bit 7 a esquerda. */
extern const unsigned char msx[];

static uint8_t dj_cores[DJ_ALTURA_TELA][DJ_LARGURA_TELA];
static char dj_textos[DJ_ALTURA_TELA][DJ_LARGURA_TELA];

static uint16_t dj_botoes = 0;
static uint16_t dj_botoes_anteriores = 0;
static uint32_t dj_quadro = 0;

static GSGLOBAL *dj_gs;
static GSTEXTURE dj_textura;

/* Mesma paleta do hospedeiro (RGB de 8 bits). */
static const uint8_t dj_paleta[16][3] = {
    {0, 0, 0},       {255, 255, 255}, {136, 136, 136}, {68, 68, 68},    {224, 64, 64},  {240, 144, 48},
    {240, 224, 64},  {96, 200, 72},   {40, 120, 56},   {72, 200, 220},  {56, 96, 224},  {32, 40, 104},
    {168, 88, 216},  {232, 120, 184}, {144, 96, 56},   {232, 208, 168},
};

/* Paleta no formato da textura PSMCT32 (A B G R, alfa 0x80 = opaco). */
static u32 dj_paleta_textura[16];

/* ------------------------------------------------------------------ */
/* Tela                                                               */
/* ------------------------------------------------------------------ */

void dj_limpar_tela(void)
{
    memset(dj_cores, 0, sizeof(dj_cores));
    memset(dj_textos, 0, sizeof(dj_textos));
}

void dj_desenhar_celula(dj_i32 x, dj_i32 y, dj_i32 cor)
{
    if (x < 0 || y < 0 || x >= DJ_LARGURA_TELA || y >= DJ_ALTURA_TELA)
        return;
    dj_cores[y][x] = (uint8_t)(cor & 15);
}

void dj_desenhar_texto(dj_i32 x, dj_i32 y, const char *texto)
{
    if (y < 0 || y >= DJ_ALTURA_TELA)
        return;
    /* Guarda o texto como o hospedeiro (o hash da tela e o mesmo); a pintura troca o que a fonte nao tem por '?'. */
    for (; *texto; texto++, x++)
    {
        if (x >= 0 && x < DJ_LARGURA_TELA)
            dj_textos[y][x] = *texto == ' ' ? 0 : *texto;
    }
}

void dj_desenhar_numero(dj_i32 x, dj_i32 y, dj_i32 numero)
{
    char texto[12];
    snprintf(texto, sizeof(texto), "%ld", (long)numero);
    dj_desenhar_texto(x, y, texto);
}

/* ------------------------------------------------------------------ */
/* Controle                                                           */
/* ------------------------------------------------------------------ */

#ifndef DJ_ROTEIRO
static char dj_buffer_controle[256] __attribute__((aligned(64)));
static int dj_controle_aberto = 0;

static void dj_iniciar_controle(void)
{
    SifLoadModule("rom0:SIO2MAN", 0, NULL);
    SifLoadModule("rom0:PADMAN", 0, NULL);
    padInit(0);
    dj_controle_aberto = padPortOpen(0, 0, dj_buffer_controle) != 0;
}

static uint16_t dj_ler_controle(void)
{
    struct padButtonStatus estado;
    uint16_t pressionados;
    uint16_t botoes = 0;
    int situacao;

    if (!dj_controle_aberto)
        return 0;
    /* Nao espera o controle: sem controle conectado, nenhum botao. */
    situacao = padGetState(0, 0);
    if (situacao != PAD_STATE_STABLE && situacao != PAD_STATE_FINDCTP1)
        return 0;
    if (padRead(0, 0, &estado) == 0)
        return 0;
    /* Botoes ativos em nivel baixo. */
    pressionados = (uint16_t)(0xffff ^ estado.btns);

    if (pressionados & PAD_UP)
        botoes |= DJ_BOTAO_CIMA;
    if (pressionados & PAD_DOWN)
        botoes |= DJ_BOTAO_BAIXO;
    if (pressionados & PAD_LEFT)
        botoes |= DJ_BOTAO_ESQUERDA;
    if (pressionados & PAD_RIGHT)
        botoes |= DJ_BOTAO_DIREITA;
    if (pressionados & (PAD_CROSS | PAD_SQUARE))
        botoes |= DJ_BOTAO_A;
    if (pressionados & (PAD_CIRCLE | PAD_TRIANGLE))
        botoes |= DJ_BOTAO_B;
    if (pressionados & PAD_START)
        botoes |= DJ_BOTAO_INICIAR;
    return botoes;
}

#else
static uint32_t dj_posicao_roteiro = 0;

static uint32_t dj_hash_tela(void)
{
    uint32_t hash = 2166136261u;
    const uint8_t *bytes = (const uint8_t *)dj_cores;
    size_t i;
    for (i = 0; i < sizeof(dj_cores); i++)
        hash = (hash ^ bytes[i]) * 16777619u;
    bytes = (const uint8_t *)dj_textos;
    for (i = 0; i < sizeof(dj_textos); i++)
        hash = (hash ^ bytes[i]) * 16777619u;
    return hash;
}

static void dj_finalizar_roteiro(void)
{
    char linha[DJ_LARGURA_TELA + 1];
    int x, y;

    printf("quadros=%lu hash=%08lx\n", (unsigned long)dj_quadro, (unsigned long)dj_hash_tela());
    for (y = 0; y < DJ_ALTURA_TELA; y++)
    {
        for (x = 0; x < DJ_LARGURA_TELA; x++)
        {
            char c = dj_textos[y][x];
            linha[x] = c ? c : (dj_cores[y][x] ? "0123456789ABCDEF"[dj_cores[y][x]] : '.');
        }
        linha[DJ_LARGURA_TELA] = 0;
        printf("%s\n", linha);
    }
    printf("FIM DO ROTEIRO\n");
    fflush(stdout);

    /* Termina o programa: os executores de teste (AutoTest do Play!) esperam a saida do ELF. */
    exit(0);
}

static void dj_ler_quadro_roteiro(void)
{
    if (dj_posicao_roteiro >= DJ_TAMANHO_ROTEIRO)
        dj_finalizar_roteiro();
    dj_botoes = dj_roteiro[dj_posicao_roteiro++];
}
#endif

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

/* ------------------------------------------------------------------ */
/* Quadros                                                            */
/* ------------------------------------------------------------------ */

static void dj_pintar_textura(void)
{
    u32 *pixels = dj_textura.Mem;
    int x, y, linha, coluna;

    for (y = 0; y < DJ_ALTURA_TELA; y++)
    {
        for (x = 0; x < DJ_LARGURA_TELA; x++)
        {
            u32 fundo = dj_paleta_textura[dj_cores[y][x]];
            char c = dj_textos[y][x];
            u32 *celula = pixels + (y * 8) * DJ_LARGURA_TEXTURA + x * 8;
            const unsigned char *glifo = NULL;

            if (c)
                glifo = &msx[(unsigned char)((c >= 32 && c < 127) ? c : '?') * 8];
            for (linha = 0; linha < 8; linha++, celula += DJ_LARGURA_TEXTURA)
            {
                unsigned char bits = glifo ? glifo[linha] : 0;
                for (coluna = 0; coluna < 8; coluna++)
                    celula[coluna] = (bits & (0x80 >> coluna)) ? dj_paleta_textura[1] : fundo;
            }
        }
    }
}

/* Pinta a textura, envia-a ao GS, desenha o sprite e espera o retraco vertical. */
static void dj_apresentar(void)
{
    float largura = DJ_LARGURA_TEXTURA * DJ_ESCALA;
    float altura = DJ_ALTURA_TEXTURA * DJ_ESCALA;
    float x0 = (dj_gs->Width - largura) / 2.0f;
    float y0 = (dj_gs->Height - altura) / 2.0f;

    dj_pintar_textura();
    FlushCache(0);

    gsKit_clear(dj_gs, GS_SETREG_RGBAQ(0, 0, 0, 0x80, 0));
    gsKit_TexManager_invalidate(dj_gs, &dj_textura);
    gsKit_TexManager_bind(dj_gs, &dj_textura);
    gsKit_prim_sprite_texture(dj_gs, &dj_textura, x0, y0, 0.0f, 0.0f, x0 + largura, y0 + altura,
                              (float)DJ_LARGURA_TEXTURA, (float)DJ_ALTURA_TEXTURA, 1, GS_SETREG_RGBAQ(0x80, 0x80, 0x80, 0x80, 0));
    gsKit_queue_exec(dj_gs);
    gsKit_sync_flip(dj_gs);
    gsKit_TexManager_nextFrame(dj_gs);
}

void dj_esperar_quadro(void)
{
    dj_apresentar();

    dj_quadro++;
    dj_botoes_anteriores = dj_botoes;
#ifdef DJ_ROTEIRO
    dj_ler_quadro_roteiro();
#else
    dj_botoes = dj_ler_controle();
#endif
}

/* ------------------------------------------------------------------ */
/* Depuracao                                                          */
/* ------------------------------------------------------------------ */

void dj_escreva_texto(const char *texto)
{
    printf("%s", texto);
}

void dj_escreva_numero(dj_i32 numero)
{
    printf("%ld", (long)numero);
}

void dj_escreva_fim_linha(void)
{
    printf("\n");
    fflush(stdout);
}

/* ------------------------------------------------------------------ */
/* Ponto de entrada                                                   */
/* ------------------------------------------------------------------ */

static void dj_iniciar_video(void)
{
    int i;

    dj_gs = gsKit_init_global();
    dj_gs->PrimAlphaEnable = GS_SETTING_OFF;
    dj_gs->ZBuffering = GS_SETTING_OFF;

    dmaKit_init(D_CTRL_RELE_OFF, D_CTRL_MFD_OFF, D_CTRL_STS_UNSPEC, D_CTRL_STD_OFF, D_CTRL_RCYC_8,
                1 << DMA_CHANNEL_GIF);
    dmaKit_chan_init(DMA_CHANNEL_GIF);

    gsKit_init_screen(dj_gs);
    gsKit_TexManager_init(dj_gs);
    gsKit_mode_switch(dj_gs, GS_ONESHOT);
    gsKit_set_test(dj_gs, GS_ZTEST_OFF);

    memset(&dj_textura, 0, sizeof(dj_textura));
    dj_textura.Width = DJ_LARGURA_TEXTURA;
    dj_textura.Height = DJ_ALTURA_TEXTURA;
    dj_textura.PSM = GS_PSM_CT32;
    dj_textura.Filter = GS_FILTER_NEAREST;
    dj_textura.Mem = memalign(128, gsKit_texture_size_ee(DJ_LARGURA_TEXTURA, DJ_ALTURA_TEXTURA, GS_PSM_CT32));

    for (i = 0; i < 16; i++)
        dj_paleta_textura[i] = (u32)dj_paleta[i][0] | ((u32)dj_paleta[i][1] << 8) |
                               ((u32)dj_paleta[i][2] << 16) | (0x80u << 24);
}

int main(int argc, char *argv[])
{
    (void)argc;
    (void)argv;

    SifInitRpc(0);
    dj_iniciar_video();
#ifndef DJ_ROTEIRO
    dj_iniciar_controle();
#endif

    dj_limpar_tela();
#ifdef DJ_ROTEIRO
    dj_ler_quadro_roteiro();
    dj_programa();
    dj_finalizar_roteiro();
#else
    dj_programa();
#endif

    /* O programa Delegua terminou: mantem a ultima tela. */
    for (;;)
        dj_esperar_quadro();
    return 0;
}
