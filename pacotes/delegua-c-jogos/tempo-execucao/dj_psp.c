/*
 * dj_psp.c - alvo PlayStation Portable (pspsdk / pspdev).
 *
 * Video: 480 x 272 (resolucao nativa do PSP), 32 bits por pixel (ABGR 8888),
 * dois buffers na VRAM (stride 512). A grade de 32 x 28 celulas de 8 x 8 pixels
 * (256 x 224) e pintada pela CPU centralizada na tela (margens de 112 x 24).
 * A fonte 8 x 8 e a `msx` da libpspdebug do pspsdk.
 *
 * Controle: direcional, X ou quadrado = BOTAO_A, O ou triangulo = BOTAO_B,
 * START = BOTAO_INICIAR. escreva() vai para a saida padrao (printf).
 *
 * Com DJ_ROTEIRO definido, os botoes vem de um roteiro embutido (roteiro.h:
 * DJ_TAMANHO_ROTEIRO e dj_roteiro[], uma mascara DJ_BOTAO_* por quadro) em vez
 * do controle, com a mesma semantica do --roteiro do hospedeiro. Ao fim do
 * roteiro, imprime o hash e a tela em texto e encerra o jogo.
 */
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include <pspctrl.h>
#include <pspdisplay.h>
#include <pspge.h>
#include <pspkernel.h>

#include "dj.h"

#ifdef DJ_ROTEIRO
#include "roteiro.h"
#endif

PSP_MODULE_INFO("delegua_c_jogos", 0, 1, 0);
PSP_MAIN_THREAD_ATTR(THREAD_ATTR_USER);

#define DJ_LARGURA_VIDEO 480
#define DJ_ALTURA_VIDEO 272
#define DJ_STRIDE_VIDEO 512
#define DJ_MARGEM_X ((DJ_LARGURA_VIDEO - DJ_LARGURA_TELA * 8) / 2)
#define DJ_MARGEM_Y ((DJ_ALTURA_VIDEO - DJ_ALTURA_TELA * 8) / 2)

/* Fonte 8 x 8 da libpspdebug do pspsdk: 8 bytes por caractere, bit 7 a esquerda. */
extern unsigned char msx[];

static uint8_t dj_cores[DJ_ALTURA_TELA][DJ_LARGURA_TELA];
static char dj_textos[DJ_ALTURA_TELA][DJ_LARGURA_TELA];

static uint16_t dj_botoes = 0;
static uint16_t dj_botoes_anteriores = 0;
static uint32_t dj_quadro = 0;

static uint32_t *dj_buffers[2];
static int dj_indice_buffer = 0;

/* Mesma paleta do hospedeiro (RGB de 8 bits). */
static const uint8_t dj_paleta[16][3] = {
    {0, 0, 0},       {255, 255, 255}, {136, 136, 136}, {68, 68, 68},    {224, 64, 64},  {240, 144, 48},
    {240, 224, 64},  {96, 200, 72},   {40, 120, 56},   {72, 200, 220},  {56, 96, 224},  {32, 40, 104},
    {168, 88, 216},  {232, 120, 184}, {144, 96, 56},   {232, 208, 168},
};

/* Paleta no formato PSP_DISPLAY_PIXEL_FORMAT_8888 (A B G R). */
static uint32_t dj_paleta_video[16];

/* ------------------------------------------------------------------ */
/* Callbacks do sistema (botao HOME)                                  */
/* ------------------------------------------------------------------ */

static int dj_callback_saida(int arg1, int arg2, void *comum)
{
    (void)arg1;
    (void)arg2;
    (void)comum;
    sceKernelExitGame();
    return 0;
}

static int dj_thread_callbacks(SceSize args, void *argp)
{
    int cbid;
    (void)args;
    (void)argp;
    cbid = sceKernelCreateCallback("Exit Callback", dj_callback_saida, NULL);
    sceKernelRegisterExitCallback(cbid);
    sceKernelSleepThreadCB();
    return 0;
}

static void dj_iniciar_callbacks(void)
{
    int thid = sceKernelCreateThread("update_thread", dj_thread_callbacks, 0x11, 0xFA0, 0, NULL);
    if (thid >= 0)
        sceKernelStartThread(thid, 0, NULL);
}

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
static void dj_iniciar_controle(void)
{
    sceCtrlSetSamplingCycle(0);
    sceCtrlSetSamplingMode(PSP_CTRL_MODE_DIGITAL);
}

static uint16_t dj_ler_controle(void)
{
    SceCtrlData estado;
    uint16_t botoes = 0;

    sceCtrlPeekBufferPositive(&estado, 1);

    if (estado.Buttons & PSP_CTRL_UP)
        botoes |= DJ_BOTAO_CIMA;
    if (estado.Buttons & PSP_CTRL_DOWN)
        botoes |= DJ_BOTAO_BAIXO;
    if (estado.Buttons & PSP_CTRL_LEFT)
        botoes |= DJ_BOTAO_ESQUERDA;
    if (estado.Buttons & PSP_CTRL_RIGHT)
        botoes |= DJ_BOTAO_DIREITA;
    if (estado.Buttons & (PSP_CTRL_CROSS | PSP_CTRL_SQUARE))
        botoes |= DJ_BOTAO_A;
    if (estado.Buttons & (PSP_CTRL_CIRCLE | PSP_CTRL_TRIANGLE))
        botoes |= DJ_BOTAO_B;
    if (estado.Buttons & PSP_CTRL_START)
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

    sceKernelExitGame();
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

static void dj_apresentar(void)
{
    uint32_t *pixels = dj_buffers[dj_indice_buffer];
    int x, y, linha, coluna;

    for (y = 0; y < DJ_ALTURA_TELA; y++)
    {
        for (x = 0; x < DJ_LARGURA_TELA; x++)
        {
            uint32_t fundo = dj_paleta_video[dj_cores[y][x]];
            char c = dj_textos[y][x];
            uint32_t *celula = pixels + (DJ_MARGEM_Y + y * 8) * DJ_STRIDE_VIDEO + (DJ_MARGEM_X + x * 8);
            const unsigned char *glifo = NULL;

            if (c)
                glifo = &msx[(unsigned char)((c >= 32 && c < 127) ? c : '?') * 8];
            for (linha = 0; linha < 8; linha++, celula += DJ_STRIDE_VIDEO)
            {
                unsigned char bits = glifo ? glifo[linha] : 0;
                for (coluna = 0; coluna < 8; coluna++)
                    celula[coluna] = (bits & (0x80 >> coluna)) ? dj_paleta_video[1] : fundo;
            }
        }
    }

    sceDisplayWaitVblankStart();
    sceDisplaySetFrameBuf(pixels, DJ_STRIDE_VIDEO, PSP_DISPLAY_PIXEL_FORMAT_8888, PSP_DISPLAY_SETBUF_IMMEDIATE);
    dj_indice_buffer ^= 1;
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
    uintptr_t vram = (uintptr_t)sceGeEdramGetAddr() | 0x40000000u;

    dj_buffers[0] = (uint32_t *)vram;
    dj_buffers[1] = dj_buffers[0] + DJ_STRIDE_VIDEO * DJ_ALTURA_VIDEO;

    memset(dj_buffers[0], 0, (size_t)DJ_STRIDE_VIDEO * DJ_ALTURA_VIDEO * sizeof(uint32_t));
    memset(dj_buffers[1], 0, (size_t)DJ_STRIDE_VIDEO * DJ_ALTURA_VIDEO * sizeof(uint32_t));

    for (i = 0; i < 16; i++)
        dj_paleta_video[i] = (uint32_t)dj_paleta[i][0] | ((uint32_t)dj_paleta[i][1] << 8) |
                             ((uint32_t)dj_paleta[i][2] << 16) | (0xFFu << 24);

    sceDisplaySetMode(0, DJ_LARGURA_VIDEO, DJ_ALTURA_VIDEO);
    sceDisplaySetFrameBuf(dj_buffers[0], DJ_STRIDE_VIDEO, PSP_DISPLAY_PIXEL_FORMAT_8888, PSP_DISPLAY_SETBUF_NEXTFRAME);
    dj_indice_buffer = 1;
}

int main(int argc, char *argv[])
{
    (void)argc;
    (void)argv;

    dj_iniciar_callbacks();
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
