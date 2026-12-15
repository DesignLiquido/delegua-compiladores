/*
 * dj_ps1.c - alvo PlayStation (PSn00bSDK 0.24).
 *
 * Video: modo 256 x 240 (NTSC), com a grade de 32 x 28 celulas de 8 x 8 pixels
 * centralizada na vertical (8 linhas de margem). Dois buffers na VRAM (y = 0 e
 * y = 240): enquanto um aparece, a GPU desenha o outro.
 *
 * O programa desenha em mapas na RAM; esperarQuadro() transforma o mapa em
 * primitivas: um TILE por celula colorida e, por cima, o texto com a fonte de
 * depuracao do SDK (FntSort). A cor 0 e o fundo (preto) e nao gera primitiva.
 *
 * Controle 1: direcional, X = BOTAO_A, O = BOTAO_B, START = BOTAO_INICIAR.
 * escreva() vai para o TTY (printf), visivel nos emuladores.
 */
#include <stdint.h>
#include <stdio.h>
#include <string.h>

#include <psxapi.h>
#include <psxgpu.h>
#include <psxpad.h>

#include "dj.h"

#define DJ_LARGURA_VIDEO 256
#define DJ_ALTURA_VIDEO 240
#define DJ_MARGEM_Y ((DJ_ALTURA_VIDEO - DJ_ALTURA_TELA * 8) / 2)

/* Ordem de desenho: ClearOTagR desenha de ot[N-1] ate ot[0], entao o texto (0) fica na frente. */
#define DJ_OT_TEXTO 0
#define DJ_OT_CELULAS 1
#define DJ_TAMANHO_OT 2

/* Pior caso: 896 TILEs (16 bytes) e 896 caracteres da fonte (sprites de ~20 bytes). */
#define DJ_TAMANHO_PACOTES 40000

typedef struct
{
    DISPENV exibicao;
    DRAWENV desenho;
    uint32_t ot[DJ_TAMANHO_OT];
    uint8_t pacotes[DJ_TAMANHO_PACOTES];
} DjBuffer;

static DjBuffer dj_buffers[2];
static int dj_buffer_desenho = 0;

static uint8_t dj_cores[DJ_ALTURA_TELA][DJ_LARGURA_TELA];
static char dj_textos[DJ_ALTURA_TELA][DJ_LARGURA_TELA];

static uint8_t dj_buffer_controle[2][34];
static uint16_t dj_botoes = 0;
static uint16_t dj_botoes_anteriores = 0;
static uint16_t dj_quadro = 0;

/* Mesma paleta do hospedeiro (RGB de 8 bits). */
static const uint8_t dj_paleta[16][3] = {
    {0, 0, 0},       {255, 255, 255}, {136, 136, 136}, {68, 68, 68},    {224, 64, 64},  {240, 144, 48},
    {240, 224, 64},  {96, 200, 72},   {40, 120, 56},   {72, 200, 220},  {56, 96, 224},  {32, 40, 104},
    {168, 88, 216},  {232, 120, 184}, {144, 96, 56},   {232, 208, 168},
};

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
    for (; *texto; texto++, x++)
    {
        char c = *texto;
        if (x < 0 || x >= DJ_LARGURA_TELA)
            continue;
        dj_textos[y][x] = (c == ' ') ? 0 : ((c >= 32 && c < 127) ? c : '?');
    }
}

void dj_desenhar_numero(dj_i32 x, dj_i32 y, dj_i32 numero)
{
    char texto[12];
    sprintf(texto, "%ld", (long)numero);
    dj_desenhar_texto(x, y, texto);
}

/* ------------------------------------------------------------------ */
/* Controle                                                           */
/* ------------------------------------------------------------------ */

static uint16_t dj_ler_controle(void)
{
    const PADTYPE *controle = (const PADTYPE *)dj_buffer_controle[0];
    uint16_t pressionados;
    uint16_t botoes = 0;

    /* stat != 0: nenhum controle conectado. Botões são ativos em nível baixo. */
    if (controle->stat != 0)
        return 0;
    pressionados = (uint16_t)~controle->btn;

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

/* Monta as primitivas do quadro no buffer indicado. */
static void dj_montar_quadro(DjBuffer *buffer)
{
    uint8_t *pacote = buffer->pacotes;
    char linha[DJ_LARGURA_TELA + 1];
    int x, y;

    ClearOTagR(buffer->ot, DJ_TAMANHO_OT);

    for (y = 0; y < DJ_ALTURA_TELA; y++)
    {
        for (x = 0; x < DJ_LARGURA_TELA; x++)
        {
            int cor = dj_cores[y][x];
            TILE *tile;
            if (cor == 0)
                continue;
            tile = (TILE *)pacote;
            setTile(tile);
            setXY0(tile, x * 8, DJ_MARGEM_Y + y * 8);
            setWH(tile, 8, 8);
            setRGB0(tile, dj_paleta[cor][0], dj_paleta[cor][1], dj_paleta[cor][2]);
            addPrim(&buffer->ot[DJ_OT_CELULAS], tile);
            pacote += sizeof(TILE);
        }
    }

    for (y = 0; y < DJ_ALTURA_TELA; y++)
    {
        int ultimo = -1;
        for (x = 0; x < DJ_LARGURA_TELA; x++)
        {
            linha[x] = dj_textos[y][x] ? dj_textos[y][x] : ' ';
            if (dj_textos[y][x])
                ultimo = x;
        }
        if (ultimo < 0)
            continue;
        linha[ultimo + 1] = 0;
        pacote = (uint8_t *)FntSort(&buffer->ot[DJ_OT_TEXTO], pacote, 0, DJ_MARGEM_Y + y * 8, linha);
    }
}

void dj_esperar_quadro(void)
{
    DjBuffer *desenho = &dj_buffers[dj_buffer_desenho];

    dj_montar_quadro(desenho);

    /* Espera a GPU terminar o quadro anterior, mostra-o e desenha o novo no outro buffer. */
    DrawSync(0);
    VSync(0);
    PutDispEnv(&dj_buffers[dj_buffer_desenho ^ 1].exibicao);
    DrawOTagEnv(&desenho->ot[DJ_TAMANHO_OT - 1], &desenho->desenho);
    dj_buffer_desenho ^= 1;

    dj_quadro++;
    dj_botoes_anteriores = dj_botoes;
    dj_botoes = dj_ler_controle();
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
}

/* ------------------------------------------------------------------ */
/* Ponto de entrada                                                   */
/* ------------------------------------------------------------------ */

static void dj_iniciar(void)
{
    int i;

    ResetGraph(0);
    for (i = 0; i < 2; i++)
    {
        SetDefDispEnv(&dj_buffers[i].exibicao, 0, i * DJ_ALTURA_VIDEO, DJ_LARGURA_VIDEO, DJ_ALTURA_VIDEO);
        SetDefDrawEnv(&dj_buffers[i].desenho, 0, i * DJ_ALTURA_VIDEO, DJ_LARGURA_VIDEO, DJ_ALTURA_VIDEO);
        setRGB0(&dj_buffers[i].desenho, 0, 0, 0);
        dj_buffers[i].desenho.isbg = 1;
    }
    FntLoad(960, 0);

    InitPAD(dj_buffer_controle[0], 34, dj_buffer_controle[1], 34);
    StartPAD();
    ChangeClearPAD(0);

    /* Primeiro quadro vazio nos dois buffers antes de ligar a imagem. */
    dj_limpar_tela();
    dj_esperar_quadro();
    dj_esperar_quadro();
    SetDispMask(1);
    dj_quadro = 0;
}

int main(int argc, const char **argv)
{
    (void)argc;
    (void)argv;
    dj_iniciar();
    dj_programa();

    /* O programa Delegua terminou: mantem a ultima tela. */
    for (;;)
        dj_esperar_quadro();
    return 0;
}
