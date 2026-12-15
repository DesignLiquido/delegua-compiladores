/*
 * dj_snes.c - alvo Super Nintendo (PVSnesLib 4.8, compilador 816-tcc).
 *
 * Video: modo 1, 256 x 224 (resolucao nativa), com a grade de 32 x 28 celulas
 * de 8 x 8 pixels ocupando a tela inteira.
 *   - BG1: texto, com a fonte e o sistema de texto do PVSnesLib (paleta 1).
 *   - BG2: cores das celulas, com 16 tiles de cor solida (paleta 0, a paleta
 *     padrao de 16 cores).
 * O programa desenha em mapas na RAM. esperarQuadro() converte as cores no
 * mapa do BG2, que a rotina de VBlank (nmiSet) manda a VRAM por DMA, e
 * escreve as linhas de texto alteradas com consoleDrawText.
 *
 * Controle 1: direcional, A ou X = BOTAO_A, B ou Y = BOTAO_B, START =
 * BOTAO_INICIAR. escreva() vai para a porta de depuracao do no$sns
 * (consoleNocashMessage), mostrada por emuladores como o Mesen.
 *
 * Com DJ_ROTEIRO definido, os botoes vem de um roteiro embutido (roteiro.h:
 * DJ_TAMANHO_ROTEIRO e dj_roteiro[], uma mascara DJ_BOTAO_* por quadro) em vez
 * do controle, com a mesma semantica do --roteiro do hospedeiro. Ao fim, o
 * hash e a tela em texto vao para a porta de depuracao.
 */
#include <snes.h>
#include <string.h>

#include "dj.h"

#ifdef DJ_ROTEIRO
#include "roteiro.h"
#endif

/* Enderecos de VRAM (em palavras). */
#define DJ_VRAM_FONTE 0x3000
#define DJ_VRAM_TILES_CORES 0x4000
#define DJ_VRAM_MAPA_CORES 0x6000
#define DJ_VRAM_MAPA_TEXTO 0x6800

static u8 dj_cores[DJ_ALTURA_TELA][DJ_LARGURA_TELA];
static char dj_textos[DJ_ALTURA_TELA][DJ_LARGURA_TELA];
static char dj_textos_mostrados[DJ_ALTURA_TELA][DJ_LARGURA_TELA];

static u16 dj_mapa_cores[DJ_ALTURA_TELA * DJ_LARGURA_TELA];
static u8 dj_tiles_cores[16 * 32];
static u8 dj_paleta_cgram[32];
static u8 dj_cores_alteradas = 1;
static volatile u8 dj_mapa_pronto = 0;

static void dj_preparar_quadro(void);

static u16 dj_botoes = 0;
static u16 dj_botoes_anteriores = 0;
static u16 dj_quadro = 0;

/* Mesma paleta do hospedeiro (RGB de 8 bits). */
static const u8 dj_paleta[16 * 3] = {
    0,   0,   0,   255, 255, 255, 136, 136, 136, 68,  68,  68,  224, 64,  64,  240, 144, 48,
    240, 224, 64,  96,  200, 72,  40,  120, 56,  72,  200, 220, 56,  96,  224, 32,  40,  104,
    168, 88,  216, 232, 120, 184, 144, 96,  56,  232, 208, 168,
};

/* ------------------------------------------------------------------ */
/* Tela                                                               */
/* ------------------------------------------------------------------ */

void dj_limpar_tela(void)
{
    memset(dj_cores, 0, sizeof(dj_cores));
    memset(dj_textos, 0, sizeof(dj_textos));
    dj_cores_alteradas = 1;
}

void dj_desenhar_celula(dj_i32 x, dj_i32 y, dj_i32 cor)
{
    u16 coluna, linha;
    if (x < 0 || y < 0 || x >= DJ_LARGURA_TELA || y >= DJ_ALTURA_TELA)
        return;
    /* Indices em 16 bits: o 816-tcc falha ao indexar com valores de 32 bits. */
    coluna = (u16)x;
    linha = (u16)y;
    dj_cores[linha][coluna] = (u8)(cor & 15);
    dj_cores_alteradas = 1;
}

void dj_desenhar_texto(dj_i32 x, dj_i32 y, const char *texto)
{
    int coluna, linha;
    if (y < 0 || y >= DJ_ALTURA_TELA || x >= DJ_LARGURA_TELA)
        return;
    /* Pula os caracteres a esquerda da tela. */
    while (*texto && x < 0)
    {
        texto++;
        x++;
    }
    linha = (int)y;
    coluna = (int)x;
    /* Guarda o texto como o hospedeiro (o hash da tela e o mesmo). */
    for (; *texto && coluna < DJ_LARGURA_TELA; texto++, coluna++)
        dj_textos[linha][coluna] = *texto == ' ' ? 0 : *texto;
}

/* Escreve `numero` em decimal no fim de `destino` (12 bytes bastam). */
static void dj_formatar_numero(char *destino, dj_i32 numero)
{
    char invertido[12];
    u16 n = 0;
    u16 i = 0;
    int negativo = numero < 0;
    if (negativo)
        numero = -numero;
    do
    {
        invertido[n++] = (char)('0' + (int)(numero % 10));
        numero /= 10;
    } while (numero > 0);
    if (negativo)
        destino[i++] = '-';
    while (n > 0)
        destino[i++] = invertido[--n];
    destino[i] = 0;
}

void dj_desenhar_numero(dj_i32 x, dj_i32 y, dj_i32 numero)
{
    char texto[12];
    dj_formatar_numero(texto, numero);
    dj_desenhar_texto(x, y, texto);
}

/* ------------------------------------------------------------------ */
/* Controle                                                           */
/* ------------------------------------------------------------------ */

#ifndef DJ_ROTEIRO
static u16 dj_ler_controle(void)
{
    u16 pressionados = padsCurrent(0);
    u16 botoes = 0;

    if (pressionados & KEY_UP)
        botoes |= DJ_BOTAO_CIMA;
    if (pressionados & KEY_DOWN)
        botoes |= DJ_BOTAO_BAIXO;
    if (pressionados & KEY_LEFT)
        botoes |= DJ_BOTAO_ESQUERDA;
    if (pressionados & KEY_RIGHT)
        botoes |= DJ_BOTAO_DIREITA;
    if (pressionados & (KEY_A | KEY_X))
        botoes |= DJ_BOTAO_A;
    if (pressionados & (KEY_B | KEY_Y))
        botoes |= DJ_BOTAO_B;
    if (pressionados & KEY_START)
        botoes |= DJ_BOTAO_INICIAR;
    return botoes;
}

#else
static u16 dj_posicao_roteiro = 0;

static void dj_hexadecimal(char *destino, u16 valor)
{
    static const char digitos[] = "0123456789abcdef";
    destino[0] = digitos[(valor >> 12) & 15];
    destino[1] = digitos[(valor >> 8) & 15];
    destino[2] = digitos[(valor >> 4) & 15];
    destino[3] = digitos[valor & 15];
    destino[4] = 0;
}

static void dj_finalizar_roteiro(void)
{
    /* FNV-1a de 32 bits, como no hospedeiro. */
    u32 hash = 2166136261UL;
    u8 *bytes;
    u16 i;
    u16 x, y;
    char linha[DJ_LARGURA_TELA + 1];
    char numero[12];

    bytes = (u8 *)dj_cores;
    for (i = 0; i < sizeof(dj_cores); i++)
        hash = (hash ^ bytes[i]) * 16777619UL;
    bytes = (u8 *)dj_textos;
    for (i = 0; i < sizeof(dj_textos); i++)
        hash = (hash ^ bytes[i]) * 16777619UL;

    dj_formatar_numero(numero, dj_quadro);
    consoleNocashMessage("quadros=%s ", numero);
    dj_hexadecimal(numero, (u16)(hash >> 16));
    dj_hexadecimal(numero + 4, (u16)hash);
    consoleNocashMessage("hash=%s\n", numero);
    for (y = 0; y < DJ_ALTURA_TELA; y++)
    {
        for (x = 0; x < DJ_LARGURA_TELA; x++)
        {
            char c = dj_textos[y][x];
            u8 cor = dj_cores[y][x];
            if (!c)
                c = cor ? "0123456789ABCDEF"[cor] : '.';
            linha[x] = c;
        }
        linha[DJ_LARGURA_TELA] = 0;
        consoleNocashMessage("%s\n", linha);
    }
    consoleNocashMessage("FIM DO ROTEIRO\n");

    /* Mantem a ultima tela (com o que foi desenhado depois do ultimo esperarQuadro). */
    for (;;)
    {
        dj_preparar_quadro();
        WaitForVBlank();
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
    return (dj_botoes & (u16)botao) != 0;
}

dj_i16 dj_botao_pressionado(dj_i32 botao)
{
    return (dj_botoes & ~dj_botoes_anteriores & (u16)botao) != 0;
}

dj_i16 dj_quadro_atual(void)
{
    return (dj_i16)dj_quadro;
}

/* ------------------------------------------------------------------ */
/* Quadros                                                            */
/* ------------------------------------------------------------------ */

/* Do PVSnesLib: manda o texto de consoleDrawText a VRAM (a rotina padrao de VBlank o chama). */
extern void consoleVblank(void);

/*
 * Rotina de VBlank: manda o mapa de cores pronto a VRAM e faz o trabalho da rotina
 * padrao do PVSnesLib (texto). vblank_flag indica que o quadro terminou (nao e um
 * quadro atrasado), entao os mapas na RAM estao consistentes.
 */
static void dj_vblank(void)
{
    if (vblank_flag)
    {
        if (dj_mapa_pronto)
        {
            dmaCopyVram((u8 *)dj_mapa_cores, DJ_VRAM_MAPA_CORES, sizeof(dj_mapa_cores));
            dj_mapa_pronto = 0;
        }
        consoleVblank();
    }
}

/* Converte as cores no mapa do BG2 e escreve o texto alterado; tudo vai a VRAM no proximo VBlank. */
static void dj_atualizar_texto(void);

static void dj_preparar_quadro(void)
{
    if (dj_cores_alteradas && !dj_mapa_pronto)
    {
        u16 i;
        u8 *cores = (u8 *)dj_cores;
        for (i = 0; i < DJ_ALTURA_TELA * DJ_LARGURA_TELA; i++)
            dj_mapa_cores[i] = cores[i];
        dj_cores_alteradas = 0;
        dj_mapa_pronto = 1;
    }
    dj_atualizar_texto();
}

static void dj_atualizar_texto(void)
{
    char linha[DJ_LARGURA_TELA + 1];
    u16 x, y;

    for (y = 0; y < DJ_ALTURA_TELA; y++)
    {
        if (memcmp(dj_textos[y], dj_textos_mostrados[y], DJ_LARGURA_TELA) == 0)
            continue;
        for (x = 0; x < DJ_LARGURA_TELA; x++)
        {
            char c = dj_textos[y][x];
            if (!c)
                c = ' ';
            else if (c < 32 || c > 126)
                c = '?';
            linha[x] = c;
        }
        linha[DJ_LARGURA_TELA] = 0;
        consoleDrawText(0, y, "%s", linha);
        memcpy(dj_textos_mostrados[y], dj_textos[y], DJ_LARGURA_TELA);
    }
}

void dj_esperar_quadro(void)
{
    dj_preparar_quadro();
    WaitForVBlank();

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
    consoleNocashMessage("%s", (char *)texto);
}

void dj_escreva_numero(dj_i32 numero)
{
    char texto[12];
    dj_formatar_numero(texto, numero);
    consoleNocashMessage("%s", texto);
}

void dj_escreva_fim_linha(void)
{
    consoleNocashMessage("\n");
}

/* ------------------------------------------------------------------ */
/* Ponto de entrada                                                   */
/* ------------------------------------------------------------------ */

static void dj_iniciar_video(void)
{
    u16 cor, linha, i;

    /* Tile de cor solida c: em cada linha, o plano de bits b vale 0xff se o bit b de c estiver ligado. */
    for (cor = 0; cor < 16; cor++)
    {
        u8 *tile = dj_tiles_cores + cor * 32;
        for (linha = 0; linha < 8; linha++)
        {
            tile[linha * 2] = (cor & 1) ? 0xff : 0;
            tile[linha * 2 + 1] = (cor & 2) ? 0xff : 0;
            tile[16 + linha * 2] = (cor & 4) ? 0xff : 0;
            tile[16 + linha * 2 + 1] = (cor & 8) ? 0xff : 0;
        }
    }
    /* Paleta 0 em BGR555. */
    for (i = 0; i < 16; i++)
    {
        u16 r = dj_paleta[i * 3] >> 3;
        u16 g = dj_paleta[i * 3 + 1] >> 3;
        u16 b = dj_paleta[i * 3 + 2] >> 3;
        u16 bgr = r | (g << 5) | (b << 10);
        dj_paleta_cgram[i * 2] = (u8)(bgr & 0xff);
        dj_paleta_cgram[i * 2 + 1] = (u8)(bgr >> 8);
    }
    memset(dj_mapa_cores, 0, sizeof(dj_mapa_cores));

    /* Texto no BG1 com a fonte do PVSnesLib (paleta 1, para nao tocar na paleta 0).
     * Padroes do PVSnesLib: fonte em DJ_VRAM_FONTE e mapa em DJ_VRAM_MAPA_TEXTO. */
    consoleInitDefaultText(1);
    bgSetGfxPtr(0, DJ_VRAM_FONTE);
    bgSetMapPtr(0, DJ_VRAM_MAPA_TEXTO, SC_32x32);

    /* Cores no BG2. */
    dmaCopyVram(dj_tiles_cores, DJ_VRAM_TILES_CORES, sizeof(dj_tiles_cores));
    dmaCopyVram((u8 *)dj_mapa_cores, DJ_VRAM_MAPA_CORES, sizeof(dj_mapa_cores));
    dmaCopyCGram(dj_paleta_cgram, 0, sizeof(dj_paleta_cgram));
    bgSetGfxPtr(1, DJ_VRAM_TILES_CORES);
    bgSetMapPtr(1, DJ_VRAM_MAPA_CORES, SC_32x32);

    setMode(BG_MODE1, 0);
    bgSetDisable(2);
    nmiSet(dj_vblank);
    setScreenOn();
}

int main(void)
{
    dj_iniciar_video();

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
