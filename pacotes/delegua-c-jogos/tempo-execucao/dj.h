/*
 * dj.h - tempo de execucao C de delegua-c-jogos.
 *
 * Interface comum a todos os alvos (hospedeiro, Mega Drive, Super Nintendo,
 * PlayStation 1 e 2, Nintendo 64). O codigo gerado pelo compilador so usa o
 * que esta declarado aqui. Cada alvo implementa estas funcoes em dj_<alvo>.c.
 *
 * Tela: grade de DJ_LARGURA_TELA x DJ_ALTURA_TELA celulas de 8x8 pixels
 * (256x224, resolucao nativa de Mega Drive e Super Nintendo). Cada celula tem
 * uma cor de 0 a 15 da paleta padrao e, opcionalmente, um caractere de texto.
 */
#ifndef DJ_H
#define DJ_H

#if defined(SGDK_GCC) || defined(DJ_ALVO_MEGADRIVE)
/*
 * Mega Drive (SGDK): o types.h do SGDK define int16_t e afins como macros,
 * entao usamos os tipos basicos do m68k-elf-gcc (short = 16, long = 32 bits).
 */
typedef signed char dj_i8;
typedef short dj_i16;
typedef long dj_i32;
typedef long long dj_i64;
typedef unsigned short dj_u16;
#elif defined(DJ_ALVO_SNES)
/*
 * Super Nintendo (PVSnesLib, 816-tcc): int tem 16 bits e long long tem 32; nao ha
 * tipo de 64 bits, entao dj_i64 nao existe (@i64bits nao compila neste alvo).
 */
typedef signed char dj_i8;
typedef int dj_i16;
typedef long long dj_i32;
typedef unsigned int dj_u16;
#else
#include <stdint.h>

typedef int8_t dj_i8;
typedef int16_t dj_i16;
typedef int32_t dj_i32;
typedef int64_t dj_i64;
typedef uint16_t dj_u16;
#endif

#define DJ_LARGURA_TELA 32
#define DJ_ALTURA_TELA 28

#define DJ_BOTAO_CIMA 1
#define DJ_BOTAO_BAIXO 2
#define DJ_BOTAO_ESQUERDA 4
#define DJ_BOTAO_DIREITA 8
#define DJ_BOTAO_A 16
#define DJ_BOTAO_B 32
#define DJ_BOTAO_INICIAR 64

/* Ponto de entrada gerado pelo compilador a partir do nivel superior do programa. */
void dj_programa(void);

/* Tela */
void dj_limpar_tela(void);
void dj_desenhar_celula(dj_i32 x, dj_i32 y, dj_i32 cor);
void dj_desenhar_texto(dj_i32 x, dj_i32 y, const char *texto);
void dj_desenhar_numero(dj_i32 x, dj_i32 y, dj_i32 numero);

/* Controle */
dj_i16 dj_botao(dj_i32 botao);
dj_i16 dj_botao_pressionado(dj_i32 botao);

/* Tempo */
void dj_esperar_quadro(void);
dj_i16 dj_quadro_atual(void);

/* Aleatoriedade deterministica (xorshift de 16 bits): mesma sequencia em todos os alvos. */
dj_i16 dj_aleatorio_entre(dj_i32 minimo, dj_i32 maximo);

/* Saida de depuracao (`escreva`). Nos consoles, pode ser ignorada. */
void dj_escreva_texto(const char *texto);
void dj_escreva_numero(dj_i32 numero);
void dj_escreva_fim_linha(void);

/*
 * Acesso a vetores. Com DJ_VERIFICAR_INDICES (padrao no hospedeiro), um indice
 * fora dos limites interrompe o programa citando a linha do codigo Delegua.
 */
#ifdef DJ_VERIFICAR_INDICES
dj_i32 dj_indice_verificado(dj_i32 indice, dj_i32 tamanho, dj_i32 linha);
#define DJ_INDICE(indice, tamanho, linha) dj_indice_verificado((indice), (tamanho), (linha))
#else
#define DJ_INDICE(indice, tamanho, linha) (indice)
#endif

#endif /* DJ_H */
