/**
 * API de jogos exposta ao código Delégua pelo módulo `jogos` (`importar('jogos')`), do
 * repositório jogos-delegua. Para o compilador, cada membro é um intrínseco: a chamada
 * vira uma chamada direta à função correspondente do tempo de execução C (`tempo-execucao/dj.h`).
 */

/** Caminhos de importação reconhecidos como o módulo de jogos. */
export const MODULOS_JOGOS = new Set(['jogos']);

export type TipoArgumentoIntrinseco = 'numero' | 'texto';

export interface FuncaoIntrinseca {
    nomeC: string;
    argumentos: TipoArgumentoIntrinseco[];
    retornaValor: boolean;
    documentacao: string;
}

export const FUNCOES_INTRINSECAS: Record<string, FuncaoIntrinseca> = {
    limparTela: {
        nomeC: 'dj_limpar_tela',
        argumentos: [],
        retornaValor: false,
        documentacao: 'Apaga todas as células e textos da tela.',
    },
    desenharCelula: {
        nomeC: 'dj_desenhar_celula',
        argumentos: ['numero', 'numero', 'numero'],
        retornaValor: false,
        documentacao: 'desenharCelula(x, y, cor): pinta a célula (x, y) com a cor 0-15 da paleta.',
    },
    desenharTexto: {
        nomeC: 'dj_desenhar_texto',
        argumentos: ['numero', 'numero', 'texto'],
        retornaValor: false,
        documentacao: 'desenharTexto(x, y, "TEXTO"): escreve um texto literal a partir da célula (x, y).',
    },
    desenharNumero: {
        nomeC: 'dj_desenhar_numero',
        argumentos: ['numero', 'numero', 'numero'],
        retornaValor: false,
        documentacao: 'desenharNumero(x, y, n): escreve n em decimal a partir da célula (x, y).',
    },
    botao: {
        nomeC: 'dj_botao',
        argumentos: ['numero'],
        retornaValor: true,
        documentacao: 'botao(BOTAO_X): verdadeiro enquanto o botão estiver pressionado.',
    },
    botaoPressionado: {
        nomeC: 'dj_botao_pressionado',
        argumentos: ['numero'],
        retornaValor: true,
        documentacao: 'botaoPressionado(BOTAO_X): verdadeiro só no quadro em que o botão foi apertado.',
    },
    esperarQuadro: {
        nomeC: 'dj_esperar_quadro',
        argumentos: [],
        retornaValor: false,
        documentacao: 'Apresenta a tela e espera o próximo quadro (sincronismo vertical).',
    },
    quadroAtual: {
        nomeC: 'dj_quadro_atual',
        argumentos: [],
        retornaValor: true,
        documentacao: 'Número de quadros desde o início (16 bits, dá a volta).',
    },
};

export const CONSTANTES_INTRINSECAS: Record<string, string> = {
    LARGURA_TELA: 'DJ_LARGURA_TELA',
    ALTURA_TELA: 'DJ_ALTURA_TELA',
    BOTAO_CIMA: 'DJ_BOTAO_CIMA',
    BOTAO_BAIXO: 'DJ_BOTAO_BAIXO',
    BOTAO_ESQUERDA: 'DJ_BOTAO_ESQUERDA',
    BOTAO_DIREITA: 'DJ_BOTAO_DIREITA',
    BOTAO_A: 'DJ_BOTAO_A',
    BOTAO_B: 'DJ_BOTAO_B',
    BOTAO_INICIAR: 'DJ_BOTAO_INICIAR',
};

/**
 * Funções globais de Delégua tratadas pelo compilador. `aleatorioEntre` usa o gerador
 * determinístico do tempo de execução (mesma sequência em todos os alvos), com máximo exclusivo
 * como no interpretador.
 */
export const FUNCOES_GLOBAIS: Record<string, FuncaoIntrinseca> = {
    aleatorioEntre: {
        nomeC: 'dj_aleatorio_entre',
        argumentos: ['numero', 'numero'],
        retornaValor: true,
        documentacao: 'aleatorioEntre(minimo, maximo): inteiro em [minimo, maximo).',
    },
};
