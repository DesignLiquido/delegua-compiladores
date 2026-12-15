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

/**
 * Converte um roteiro no formato do alvo hospedeiro (`^ v < > a b s .`, `N*` para
 * repetir, `#` para comentários; uma linha por quadro) no cabeçalho `roteiro.h`
 * usado por `make ROTEIRO=1` nos alvos n64 e ps2.
 */
export function gerarRoteiroEmbutido(roteiro: string): string {
    const bits: Record<string, number> = { '^': 1, v: 2, '<': 4, '>': 8, a: 16, b: 32, s: 64 };
    const quadros: number[] = [];
    for (const bruta of roteiro.split(/\r?\n/)) {
        let linha = bruta.replace(/#.*/, '').trim();
        if (!linha) continue;
        let repeticoes = 1;
        const repeticao = /^(\d+)\*/.exec(linha);
        if (repeticao) {
            repeticoes = parseInt(repeticao[1], 10);
            linha = linha.slice(repeticao[0].length);
        }
        let mascara = 0;
        for (const caractere of linha) mascara |= bits[caractere] ?? 0;
        for (let i = 0; i < repeticoes; i++) quadros.push(mascara);
    }
    const linhas: string[] = [];
    for (let i = 0; i < quadros.length; i += 16) linhas.push('    ' + quadros.slice(i, i + 16).join(', ') + ',');
    return (
        '/* Gerado por delegua-c-jogos: botoes por quadro (DJ_BOTAO_*). */\n' +
        `#define DJ_TAMANHO_ROTEIRO ${quadros.length}u\n` +
        `static const unsigned char dj_roteiro[${Math.max(quadros.length, 1)}] = {\n` +
        (linhas.length ? linhas.join('\n') : '    0,') +
        '\n};\n'
    );
}
