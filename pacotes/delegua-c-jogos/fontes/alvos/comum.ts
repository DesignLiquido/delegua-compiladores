import * as path from 'path';

/** Diretório do tempo de execução C: `tempo-execucao/` na raiz do pacote (vale para `fontes/` e `dist/`). */
export const DIRETORIO_TEMPO_EXECUCAO = path.join(__dirname, '..', '..', 'tempo-execucao');

/**
 * Argumentos de `docker run` que montam `diretorio` em `destino` dentro do contêiner.
 * Em sistemas POSIX, o contêiner roda com o usuário atual: assim ele consegue gravar no
 * diretório montado (que pertence ao usuário) e os arquivos gerados não ficam com dono root.
 */
export function argumentosDockerRun(diretorio: string, destino: string): string[] {
    const argumentos = ['run', '--rm', '-v', `${path.resolve(diretorio)}:${destino}`];
    if (typeof process.getuid === 'function' && typeof process.getgid === 'function') {
        argumentos.push('--user', `${process.getuid()}:${process.getgid()}`);
    }
    return argumentos;
}

/** Ambiente para chamar o Docker: no Git Bash do Windows, impede a conversão de ":/src" em caminho. */
export function ambienteDocker(): NodeJS.ProcessEnv {
    return { ...process.env, MSYS_NO_PATHCONV: '1' };
}
