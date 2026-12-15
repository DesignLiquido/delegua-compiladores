/**
 * Alvos de compilação.
 * - `c`: só gera o projeto C (código traduzido + tempo de execução), para compilar com o SDK de um console.
 * - `hospedeiro`: gera e compila um executável para o sistema atual (terminal / testes sem janela).
 * - `megadrive`: gera um projeto SGDK e compila a ROM (SGDK local ou imagem Docker oficial).
 * - `ps1`: gera um projeto PSn00bSDK e compila o PS-EXE (PSn00bSDK local ou imagem Docker).
 */
export type AlvoJogos = 'c' | 'hospedeiro' | 'megadrive' | 'ps1';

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
    /**
     * Consoles: como chamar o SDK. Padrão: instalação local se detectada
     * (`GDK` para o SGDK, `PSN00BSDK_LIBS` para o PSn00bSDK), senão Docker.
     */
    sdk?: 'automatico' | 'local' | 'docker';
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
