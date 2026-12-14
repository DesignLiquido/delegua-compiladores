/**
 * Alvos de compilação.
 * - `c`: só gera o projeto C (código traduzido + tempo de execução), para compilar com o SDK de um console.
 * - `hospedeiro`: gera e compila um executável para o sistema atual (terminal / testes sem janela).
 */
export type AlvoJogos = 'c' | 'hospedeiro';

export interface OpcoesCompilacao {
    /** Caminho para o arquivo .delegua de entrada. */
    arquivoEntrada: string;
    /** Alvo. Padrão: `hospedeiro`. */
    alvo?: AlvoJogos;
    /** Nome do executável (sem extensão). Padrão: nome do arquivo de entrada. */
    nomeSaida?: string;
    /** Diretório do projeto C gerado. Padrão: `<diretório da entrada>/<nome>-c`. */
    diretorioC?: string;
    /** Compilador C para o alvo hospedeiro. Padrão: `$CC`, gcc, clang ou cc. */
    compiladorC?: string;
    /** Alvo hospedeiro: mantém o projeto C gerado após compilar. */
    manterTemporarios?: boolean;
}

export interface ResultadoCompilacao {
    sucesso: boolean;
    /** Executável gerado (alvo `hospedeiro`). */
    caminhoBinario?: string;
    /** Diretório do projeto C gerado, quando mantido. */
    diretorioC?: string;
    erro?: string;
}
