/**
 * Alvos de compilação.
 * - `c`: só gera o projeto C (código traduzido + tempo de execução), para compilar com o SDK de um console.
 * - `hospedeiro`: gera e compila um executável para o sistema atual (terminal / testes sem janela).
 * - `megadrive`: gera um projeto SGDK e compila a ROM (SGDK local ou imagem Docker oficial).
 * - `ps1`: gera um projeto PSn00bSDK e compila o PS-EXE (PSn00bSDK local ou imagem Docker).
 * - `n64`: gera um projeto libdragon e compila a ROM .z64 (libdragon local ou imagem Docker).
 * - `ps2`: gera um projeto ps2sdk + gsKit e compila o ELF (ps2sdk local ou imagem Docker).
 * - `psp`: gera um projeto pspsdk e compila o EBOOT.PBP (pspsdk local ou imagem Docker).
 * - `snes`: gera um projeto PVSnesLib e compila a ROM .sfc (PVSnesLib local ou imagem Docker).
 */
export type AlvoJogos = 'c' | 'hospedeiro' | 'megadrive' | 'ps1' | 'n64' | 'ps2' | 'psp' | 'snes';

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
     * (`GDK` para o SGDK, `PSN00BSDK_LIBS` para o PSn00bSDK, `N64_INST` para o libdragon,
     * `PS2SDK` e `GSKIT` para o ps2sdk, `PSPDEV` para o pspsdk, `PVSNESLIB_HOME` para o PVSnesLib),
     * senão Docker.
     */
    sdk?: 'automatico' | 'local' | 'docker';
    /** Consoles: só gera o projeto, sem compilar a ROM. */
    semRom?: boolean;
    /**
     * Nintendo 64, PlayStation 2, PlayStation Portable e Super Nintendo: arquivo de roteiro (formato do `--roteiro` do hospedeiro) embutido na ROM
     * no lugar do controle. Ao fim do roteiro, a ROM imprime o hash da tela (ISViewer no N64, saída padrão no PS2/PSP, porta de depuração do no$sns no Super Nintendo). Para testes.
     */
    roteiro?: string;
}

export interface ResultadoCompilacao {
    sucesso: boolean;
    /** Executável (alvo `hospedeiro`) ou ROM (consoles) gerados. */
    caminhoBinario?: string;
    /** Diretório do projeto C gerado, quando mantido. */
    diretorioC?: string;
    erro?: string;
}
