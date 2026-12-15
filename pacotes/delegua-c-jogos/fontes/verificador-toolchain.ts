import { execSync } from 'child_process';

/**
 * Procura um compilador C para o alvo hospedeiro: `$CC`, depois `gcc`, `clang` e `cc`.
 * Retorna o comando encontrado, ou `undefined`.
 */
export function encontrarCompiladorC(preferido?: string): string | undefined {
    const candidatos = [preferido, process.env.CC, 'gcc', 'clang', 'cc'].filter(
        (candidato): candidato is string => !!candidato
    );
    for (const candidato of candidatos) {
        try {
            execSync(`${candidato} --version`, { stdio: 'pipe' });
            return candidato;
        } catch {
            // tenta o próximo
        }
    }
    return undefined;
}

export const MENSAGEM_AJUDA_COMPILADOR_C =
    'Nenhum compilador C encontrado (gcc, clang ou cc). ' +
    'Linux: apt install gcc  |  macOS: xcode-select --install  |  Windows: instale o LLVM (clang) ou MinGW-w64. ' +
    'Também é possível indicar o compilador com a variável de ambiente CC ou a opção --cc.';
