/*
 * dj_hospedeiro.c - alvo "hospedeiro" (Windows, Linux, macOS).
 *
 * Dois modos:
 *
 *   ./jogo                      Interativo no terminal (cores ANSI, ~60 quadros/s).
 *                               Setas ou WASD; Z/J/espaco = A; X/K = B; Enter = iniciar; Q = sair.
 *
 *   ./jogo --roteiro arq.txt    Sem janela, para testes automatizados. Cada linha do roteiro
 *        [--despejar]           e um quadro, com os botoes segurados naquele quadro:
 *                                 ^ v < > (direcoes)  a b (botoes)  s (iniciar)  . (nada)
 *                               "N*" no inicio repete a linha N vezes; "#" inicia comentario.
 *                               Ao fim do roteiro, imprime "quadros=N hash=XXXXXXXX" (hash
 *                               FNV-1a da tela) e, com --despejar, a tela em texto.
 *
 *   ./jogo --quadros N          Sem janela e sem entrada, por N quadros.
 */
#ifdef _WIN32
#define _CRT_SECURE_NO_WARNINGS
#else
/* nanosleep, termios e read com -std=c99. */
#define _POSIX_C_SOURCE 200809L
#endif

#include "dj.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#ifdef _WIN32
#include <conio.h>
#include <windows.h>
#else
#include <fcntl.h>
#include <termios.h>
#include <time.h>
#include <unistd.h>
#endif

#define DJ_MAX_LINHA_ROTEIRO 256
#define DJ_TTL_TECLA 8

static uint8_t dj_cores[DJ_ALTURA_TELA][DJ_LARGURA_TELA];
static char dj_textos[DJ_ALTURA_TELA][DJ_LARGURA_TELA];

static uint16_t dj_botoes = 0;
static uint16_t dj_botoes_anteriores = 0;
static uint32_t dj_quadro = 0;

static int dj_sem_janela = 0;
static int dj_despejar = 0;
static FILE *dj_roteiro = NULL;
static uint32_t dj_quadros_limite = 0;
static uint32_t dj_repeticoes_restantes = 0;
static uint16_t dj_botoes_repetidos = 0;

static int dj_ttl_teclas[7];
static char dj_ultima_saida[DJ_LARGURA_TELA * 2 + 1];
static size_t dj_tamanho_saida = 0;

/* Paleta padrao (RGB). Indices 0-15, iguais em todos os alvos. */
static const uint8_t dj_paleta[16][3] = {
    {0, 0, 0},       /* 0 preto */
    {255, 255, 255}, /* 1 branco */
    {136, 136, 136}, /* 2 cinza */
    {68, 68, 68},    /* 3 cinza escuro */
    {224, 64, 64},   /* 4 vermelho */
    {240, 144, 48},  /* 5 laranja */
    {240, 224, 64},  /* 6 amarelo */
    {96, 200, 72},   /* 7 verde */
    {40, 120, 56},   /* 8 verde escuro */
    {72, 200, 220},  /* 9 ciano */
    {56, 96, 224},   /* 10 azul */
    {32, 40, 104},   /* 11 azul escuro */
    {168, 88, 216},  /* 12 roxo */
    {232, 120, 184}, /* 13 rosa */
    {144, 96, 56},   /* 14 marrom */
    {232, 208, 168}, /* 15 bege */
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
        if (x >= 0 && x < DJ_LARGURA_TELA)
            dj_textos[y][x] = *texto == ' ' ? 0 : *texto;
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
    return (dj_i16)(uint16_t)dj_quadro;
}

/* ------------------------------------------------------------------ */
/* Depuracao                                                          */
/* ------------------------------------------------------------------ */

static void dj_acrescentar_saida(const char *texto)
{
    if (dj_sem_janela)
    {
        fputs(texto, stdout);
        return;
    }
    while (*texto && dj_tamanho_saida < sizeof(dj_ultima_saida) - 1)
        dj_ultima_saida[dj_tamanho_saida++] = *texto++;
    dj_ultima_saida[dj_tamanho_saida] = 0;
}

void dj_escreva_texto(const char *texto)
{
    dj_acrescentar_saida(texto);
}

void dj_escreva_numero(dj_i32 numero)
{
    char texto[12];
    sprintf(texto, "%ld", (long)numero);
    dj_acrescentar_saida(texto);
}

void dj_escreva_fim_linha(void)
{
    if (dj_sem_janela)
        fputc('\n', stdout);
    else
        dj_tamanho_saida = 0;
}

#ifdef DJ_VERIFICAR_INDICES
dj_i32 dj_indice_verificado(dj_i32 indice, dj_i32 tamanho, dj_i32 linha)
{
    if (indice < 0 || indice >= tamanho)
    {
        fprintf(stderr, "\n[Linha %ld] Indice %ld fora do vetor de tamanho %ld.\n", (long)linha, (long)indice,
                (long)tamanho);
        exit(2);
    }
    return indice;
}
#endif

/* ------------------------------------------------------------------ */
/* Modo sem janela                                                    */
/* ------------------------------------------------------------------ */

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

static void dj_finalizar_sem_janela(void)
{
    int x, y;
    fflush(stdout);
    printf("quadros=%lu hash=%08lx\n", (unsigned long)dj_quadro, (unsigned long)dj_hash_tela());
    if (dj_despejar)
    {
        for (y = 0; y < DJ_ALTURA_TELA; y++)
        {
            for (x = 0; x < DJ_LARGURA_TELA; x++)
            {
                char c = dj_textos[y][x];
                if (!c)
                    c = dj_cores[y][x] ? "0123456789ABCDEF"[dj_cores[y][x]] : '.';
                fputc(c, stdout);
            }
            fputc('\n', stdout);
        }
    }
    fflush(stdout);
    exit(0);
}

static uint16_t dj_interpretar_botoes(const char *linha)
{
    uint16_t botoes = 0;
    for (; *linha && *linha != '#'; linha++)
    {
        switch (*linha)
        {
        case '^': botoes |= DJ_BOTAO_CIMA; break;
        case 'v': botoes |= DJ_BOTAO_BAIXO; break;
        case '<': botoes |= DJ_BOTAO_ESQUERDA; break;
        case '>': botoes |= DJ_BOTAO_DIREITA; break;
        case 'a': botoes |= DJ_BOTAO_A; break;
        case 'b': botoes |= DJ_BOTAO_B; break;
        case 's': botoes |= DJ_BOTAO_INICIAR; break;
        default: break;
        }
    }
    return botoes;
}

/* Le os botoes do proximo quadro. Retorna 0 quando o roteiro acabou. */
static int dj_ler_quadro_roteiro(void)
{
    char linha[DJ_MAX_LINHA_ROTEIRO];
    if (dj_repeticoes_restantes > 0)
    {
        dj_repeticoes_restantes--;
        dj_botoes = dj_botoes_repetidos;
        return 1;
    }
    while (fgets(linha, sizeof(linha), dj_roteiro))
    {
        char *inicio = linha;
        char *estrela;
        unsigned long repeticoes = 1;
        while (*inicio == ' ' || *inicio == '\t')
            inicio++;
        if (*inicio == '#' || *inicio == '\n' || *inicio == '\r' || *inicio == 0)
            continue;
        estrela = strchr(inicio, '*');
        if (estrela)
        {
            repeticoes = strtoul(inicio, NULL, 10);
            inicio = estrela + 1;
            if (repeticoes == 0)
                continue;
        }
        dj_botoes = dj_interpretar_botoes(inicio);
        dj_botoes_repetidos = dj_botoes;
        dj_repeticoes_restantes = (uint32_t)(repeticoes - 1);
        return 1;
    }
    return 0;
}

/* ------------------------------------------------------------------ */
/* Modo interativo (terminal)                                         */
/* ------------------------------------------------------------------ */

#ifndef _WIN32
static struct termios dj_termios_original;
#endif

static void dj_restaurar_terminal(void)
{
    if (dj_sem_janela)
        return;
    printf("\x1b[0m\x1b[?25h\n");
    fflush(stdout);
#ifndef _WIN32
    tcsetattr(STDIN_FILENO, TCSANOW, &dj_termios_original);
#endif
}

static void dj_preparar_terminal(void)
{
#ifdef _WIN32
    HANDLE saida = GetStdHandle(STD_OUTPUT_HANDLE);
    DWORD modo = 0;
    if (GetConsoleMode(saida, &modo))
        SetConsoleMode(saida, modo | 0x0004 /* ENABLE_VIRTUAL_TERMINAL_PROCESSING */);
    SetConsoleOutputCP(65001);
#else
    struct termios bruto;
    tcgetattr(STDIN_FILENO, &dj_termios_original);
    bruto = dj_termios_original;
    bruto.c_lflag &= ~(ICANON | ECHO);
    bruto.c_cc[VMIN] = 0;
    bruto.c_cc[VTIME] = 0;
    tcsetattr(STDIN_FILENO, TCSANOW, &bruto);
#endif
    atexit(dj_restaurar_terminal);
    printf("\x1b[2J\x1b[?25l");
}

static void dj_tecla(int indice)
{
    dj_ttl_teclas[indice] = DJ_TTL_TECLA;
}

static void dj_tratar_caractere(int c)
{
    switch (c)
    {
    case 'w': case 'W': dj_tecla(0); break;
    case 's': case 'S': dj_tecla(1); break;
    case 'a': case 'A': dj_tecla(2); break;
    case 'd': case 'D': dj_tecla(3); break;
    case 'z': case 'Z': case 'j': case 'J': case ' ': dj_tecla(4); break;
    case 'x': case 'X': case 'k': case 'K': dj_tecla(5); break;
    case '\r': case '\n': dj_tecla(6); break;
    case 'q': case 'Q': exit(0);
    default: break;
    }
}

static void dj_ler_teclado(void)
{
#ifdef _WIN32
    while (_kbhit())
    {
        int c = _getch();
        if (c == 0 || c == 0xE0)
        {
            switch (_getch())
            {
            case 72: dj_tecla(0); break;
            case 80: dj_tecla(1); break;
            case 75: dj_tecla(2); break;
            case 77: dj_tecla(3); break;
            default: break;
            }
        }
        else
            dj_tratar_caractere(c);
    }
#else
    unsigned char buffer[64];
    ssize_t lidos = read(STDIN_FILENO, buffer, sizeof(buffer));
    ssize_t i;
    for (i = 0; i < lidos; i++)
    {
        if (buffer[i] == 0x1b && i + 2 < lidos && buffer[i + 1] == '[')
        {
            switch (buffer[i + 2])
            {
            case 'A': dj_tecla(0); break;
            case 'B': dj_tecla(1); break;
            case 'D': dj_tecla(2); break;
            case 'C': dj_tecla(3); break;
            default: break;
            }
            i += 2;
        }
        else
            dj_tratar_caractere(buffer[i]);
    }
#endif
}

static void dj_apresentar(void)
{
    static char saida[DJ_ALTURA_TELA * DJ_LARGURA_TELA * 48 + 512];
    size_t n = 0;
    int x, y;
    n += sprintf(saida + n, "\x1b[H");
    for (y = 0; y < DJ_ALTURA_TELA; y++)
    {
        int corAnterior = -1;
        for (x = 0; x < DJ_LARGURA_TELA; x++)
        {
            int cor = dj_cores[y][x];
            char c = dj_textos[y][x];
            if (cor != corAnterior)
            {
                n += sprintf(saida + n, "\x1b[48;2;%d;%d;%dm", dj_paleta[cor][0], dj_paleta[cor][1],
                             dj_paleta[cor][2]);
                corAnterior = cor;
            }
            if (c)
                n += sprintf(saida + n, "\x1b[97m%c ", c);
            else
                n += sprintf(saida + n, "  ");
        }
        n += sprintf(saida + n, "\x1b[0m\n");
    }
    n += sprintf(saida + n, "\x1b[0m\x1b[K%s\n", dj_ultima_saida);
    fwrite(saida, 1, n, stdout);
    fflush(stdout);
}

static void dj_dormir_um_quadro(void)
{
#ifdef _WIN32
    Sleep(16);
#else
    struct timespec espera = {0, 16666667L};
    nanosleep(&espera, NULL);
#endif
}

/* ------------------------------------------------------------------ */
/* Quadros e ponto de entrada                                         */
/* ------------------------------------------------------------------ */

void dj_esperar_quadro(void)
{
    dj_botoes_anteriores = dj_botoes;
    dj_quadro++;

    if (dj_sem_janela)
    {
        if (dj_roteiro)
        {
            if (!dj_ler_quadro_roteiro())
                dj_finalizar_sem_janela();
        }
        else if (dj_quadro >= dj_quadros_limite)
            dj_finalizar_sem_janela();
        return;
    }

    dj_apresentar();
    dj_dormir_um_quadro();
    {
        static const uint16_t mascaras[7] = {DJ_BOTAO_CIMA, DJ_BOTAO_BAIXO, DJ_BOTAO_ESQUERDA, DJ_BOTAO_DIREITA,
                                             DJ_BOTAO_A,    DJ_BOTAO_B,     DJ_BOTAO_INICIAR};
        int i;
        dj_ler_teclado();
        dj_botoes = 0;
        for (i = 0; i < 7; i++)
        {
            if (dj_ttl_teclas[i] > 0)
            {
                dj_ttl_teclas[i]--;
                dj_botoes |= mascaras[i];
            }
        }
    }
}

int main(int argc, char **argv)
{
    int i;
    for (i = 1; i < argc; i++)
    {
        if (strcmp(argv[i], "--roteiro") == 0 && i + 1 < argc)
        {
            dj_roteiro = fopen(argv[++i], "r");
            if (!dj_roteiro)
            {
                fprintf(stderr, "Nao foi possivel abrir o roteiro '%s'.\n", argv[i]);
                return 1;
            }
            dj_sem_janela = 1;
        }
        else if (strcmp(argv[i], "--quadros") == 0 && i + 1 < argc)
        {
            dj_quadros_limite = (uint32_t)strtoul(argv[++i], NULL, 10);
            dj_sem_janela = 1;
        }
        else if (strcmp(argv[i], "--despejar") == 0)
            dj_despejar = 1;
        else
        {
            fprintf(stderr, "Uso: %s [--roteiro arquivo] [--quadros N] [--despejar]\n", argv[0]);
            return 1;
        }
    }

    if (dj_sem_janela)
    {
        /* O quadro 0 tambem le a entrada do roteiro. */
        if (dj_roteiro && !dj_ler_quadro_roteiro())
            dj_finalizar_sem_janela();
    }
    else
        dj_preparar_terminal();

    dj_programa();

    if (dj_sem_janela)
        dj_finalizar_sem_janela();
    return 0;
}
