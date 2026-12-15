/**
 * Alvos de compilação.
 * - `c`: só gera o projeto C (código traduzido + tempo de execução), para compilar com o SDK de um console.
 * - `hospedeiro`: gera e compila um executável para o sistema atual (terminal / testes sem janela).
 * - `megadrive`: gera um projeto SGDK e compila a ROM (SGDK local ou imagem Docker oficial).
 */
export type AlvoJogos = 'c' | 'hospedeiro' | 'megadrive';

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
    /** Alvo megadrive: como chamar o SGDK. Padrão: local se `GDK` estiver definida, senão Docker. */
    sgdk?: 'automatico' | 'local' | 'docker';
    /** Consoles: só gera o projeto, sem compilar a ROM. */
    semRom?: boolean;
}

export interface ResultadoCompilacao {
    sucesso: boolean;
    /** Executável (alvo `hospedeiro`) ou ROM (consoles) gerados. */
    caminhoBinario?: string;
    /** Diretório do projeto C gerado, quando mantido. */
    diretorioC?: string;
    erro?: string;
}
