/*
 * dj_n64.c - alvo Nintendo 64 (libdragon, ramo trunk).
 *
 * Video: 256 x 240, 16 bits por pixel, dois buffers. A grade de 32 x 28
 * celulas de 8 x 8 pixels fica centralizada na vertical (8 linhas de margem).
 *
 * O programa desenha em mapas na RAM; esperarQuadro() pinta o mapa no buffer
 * livre com a CPU (graphics_draw_box e a fonte 8 x 8 embutida do libdragon) e
 * o entrega ao VI, que o mostra no proximo retraco vertical. display_get()
 * espera um buffer livre, o que limita o jogo a um quadro por retraco.
 *
 * Controle 1: direcional (ou o direcional C), A ou Z = BOTAO_A, B = BOTAO_B,
 * START = BOTAO_INICIAR. escreva() vai para debugf (ISViewer, mostrado pelos
 * emuladores que o suportam).
 *
 * Com DJ_ROTEIRO definido, os botoes vem de um roteiro embutido (roteiro.h:
 * DJ_TAMANHO_ROTEIRO e dj_roteiro[], uma mascara DJ_BOTAO_* por quadro) em vez do controle. Serve
 * aos testes automaticos em emuladores sem entrada programavel.
 */
#include <stdint.h>
#include <stdio.h>
#include <string.h>

#include <libdragon.h>

#include "dj.h"

#ifdef DJ_ROTEIRO
#include "roteiro.h"
#endif

#define DJ_LARGURA_VIDEO 256
#define DJ_ALTURA_VIDEO 240
#define DJ_MARGEM_Y ((DJ_ALTURA_VIDEO - DJ_ALTURA_TELA * 8) / 2)

static uint8_t dj_cores[DJ_ALTURA_TELA][DJ_LARGURA_TELA];
static char dj_textos[DJ_ALTURA_TELA][DJ_LARGURA_TELA];

static uint16_t dj_botoes = 0;
static uint16_t dj_botoes_anteriores = 0;
static uint32_t dj_quadro = 0;

/* Mesma paleta do hospedeiro (RGB de 8 bits). */
static const uint8_t dj_paleta[16][3] = {
    {0, 0, 0},       {255, 255, 255}, {136, 136, 136}, {68, 68, 68},    {224, 64, 64},  {240, 144, 48},
    {240, 224, 64},  {96, 200, 72},   {40, 120, 56},   {72, 200, 220},  {56, 96, 224},  {32, 40, 104},
    {168, 88, 216},  {232, 120, 184}, {144, 96, 56},   {232, 208, 168},
};

/* Paleta ja convertida para o formato do framebuffer (RGBA 5551, repetido nas duas metades). */
static uint32_t dj_paleta_video[16];

static uint32_t dj_cor_video(int r, int g, int b, int a)
{
    uint32_t cor = ((uint32_t)(r >> 3) << 11) | ((uint32_t)(g >> 3) << 6) | ((uint32_t)(b >> 3) << 1) | (a ? 1u : 0u);
    return (cor << 16) | cor;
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
static uint16_t dj_ler_controle(void)
{
    joypad_buttons_t controle;
    uint16_t botoes = 0;

    joypad_poll();
    controle = joypad_get_buttons(JOYPAD_PORT_1);

    if (controle.d_up || controle.c_up)
        botoes |= DJ_BOTAO_CIMA;
    if (controle.d_down || controle.c_down)
        botoes |= DJ_BOTAO_BAIXO;
    if (controle.d_left || controle.c_left)
        botoes |= DJ_BOTAO_ESQUERDA;
    if (controle.d_right || controle.c_right)
        botoes |= DJ_BOTAO_DIREITA;
    if (controle.a || controle.z)
        botoes |= DJ_BOTAO_A;
    if (controle.b)
        botoes |= DJ_BOTAO_B;
    if (controle.start)
        botoes |= DJ_BOTAO_INICIAR;
    return botoes;
}

#else
/*
 * Roteiro embutido, com a mesma semantica do modo --roteiro do hospedeiro: o
 * quadro 0 usa a primeira entrada; quando o roteiro acaba (ou o programa
 * termina), imprime "quadros=N hash=XXXXXXXX" e a tela em texto, e para.
 * Os mesmos roteiro e programa produzem a mesma saida nos dois alvos.
 */
static uint32_t dj_posicao_roteiro = 0;

static void dj_pintar_quadro(surface_t *tela);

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

    debugf("quadros=%lu hash=%08lx\n", (unsigned long)dj_quadro, (unsigned long)dj_hash_tela());
    for (y = 0; y < DJ_ALTURA_TELA; y++)
    {
        for (x = 0; x < DJ_LARGURA_TELA; x++)
        {
            char c = dj_textos[y][x];
            linha[x] = c ? c : (dj_cores[y][x] ? "0123456789ABCDEF"[dj_cores[y][x]] : '.');
        }
        linha[DJ_LARGURA_TELA] = 0;
        debugf("%s\n", linha);
    }
    debugf("FIM DO ROTEIRO\n");

    /* Mantem a ultima tela. */
    for (;;)
    {
        surface_t *tela = display_get();
        dj_pintar_quadro(tela);
        display_show(tela);
    }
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

static void dj_pintar_quadro(surface_t *tela)
{
    char caractere[2] = {0, 0};
    int x, y;

    graphics_fill_screen(tela, dj_paleta_video[0]);

    for (y = 0; y < DJ_ALTURA_TELA; y++)
    {
        for (x = 0; x < DJ_LARGURA_TELA; x++)
        {
            int cor = dj_cores[y][x];
            if (cor != 0)
                graphics_draw_box(tela, x * 8, DJ_MARGEM_Y + y * 8, 8, 8, dj_paleta_video[cor]);
        }
    }

    for (y = 0; y < DJ_ALTURA_TELA; y++)
    {
        for (x = 0; x < DJ_LARGURA_TELA; x++)
        {
            char c = dj_textos[y][x];
            if (!c)
                continue;
            caractere[0] = (c >= 32 && c < 127) ? c : '?';
            graphics_draw_text(tela, x * 8, DJ_MARGEM_Y + y * 8, caractere);
        }
    }
}

void dj_esperar_quadro(void)
{
    surface_t *tela = display_get();
    dj_pintar_quadro(tela);
    display_show(tela);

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
    debugf("%s", texto);
}

void dj_escreva_numero(dj_i32 numero)
{
    debugf("%ld", (long)numero);
}

void dj_escreva_fim_linha(void)
{
    debugf("\n");
}

/* ------------------------------------------------------------------ */
/* Ponto de entrada                                                   */
/* ------------------------------------------------------------------ */

int main(void)
{
    int i;

    debug_init_emulog();
    /* Em larguras ate 320 o VI exige o filtro de reamostragem (1:1 aqui, sem efeito visivel). */
    display_init(RESOLUTION_256x240, DEPTH_16_BPP, 2, GAMMA_NONE, FILTERS_RESAMPLE);
    joypad_init();

    for (i = 0; i < 16; i++)
        dj_paleta_video[i] = dj_cor_video(dj_paleta[i][0], dj_paleta[i][1], dj_paleta[i][2], 1);
    /* Texto branco com fundo transparente (alfa 0). */
    graphics_set_color(dj_paleta_video[1], 0);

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
