import * as fs from 'fs';
import * as path from 'path';
import { execFileSync } from 'child_process';

import { ambienteDocker, argumentosDockerRun, DIRETORIO_TEMPO_EXECUCAO } from './comum';

/**
 * Imagem local construída a partir de `tempo-execucao/n64/Dockerfile` (toolchain
 * pré-compilado do libdragon + libdragon no commit e356bf3 do ramo trunk).
 */
export const IMAGEM_LIBDRAGON = 'delegua-c-jogos/libdragon:e356bf3';

const DIRETORIO_N64 = path.join(DIRETORIO_TEMPO_EXECUCAO, 'n64');

export type ModoLibdragon = 'automatico' | 'local' | 'docker';

/**
 * Grava um projeto libdragon: `src/` com o código traduzido e o tempo de execução,
 * mais o `Makefile`. A ROM se chama `jogo.z64`.
 */
export function gravarProjetoN64(diretorio: string, nomeBase: string, codigoC: string): void {
    const diretorioFontes = path.join(diretorio, 'src');
    fs.mkdirSync(diretorioFontes, { recursive: true });
    for (const arquivo of ['dj.h', 'dj_comum.c', 'dj_n64.c']) {
        fs.copyFileSync(path.join(DIRETORIO_TEMPO_EXECUCAO, arquivo), path.join(diretorioFontes, arquivo));
    }
    fs.copyFileSync(path.join(DIRETORIO_N64, 'Makefile'), path.join(diretorio, 'Makefile'));
    fs.writeFileSync(path.join(diretorioFontes, `${nomeBase}.c`), codigoC, 'utf-8');
}

/**
 * Converte um roteiro no formato do alvo hospedeiro (`^ v < > a b s .`, `N*` para
 * repetir, `#` para comentários; uma linha por quadro) no cabeçalho `roteiro.h`
 * usado por `make ROTEIRO=1`.
 */
export function gerarRoteiroN64(roteiro: string): string {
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
        `static const uint8_t dj_roteiro[${Math.max(quadros.length, 1)}] = {\n` +
        (linhas.length ? linhas.join('\n') : '    0,') +
        '\n};\n'
    );
}

function executa(comando: string, argumentos: string[]): boolean {
    try {
        execFileSync(comando, argumentos, { stdio: 'pipe' });
        return true;
    } catch {
        return false;
    }
}

/**
 * Escolhe como compilar: libdragon local (variável `N64_INST` com `include/n64.mk`, e `make`
 * no PATH) ou Docker. Retorna `undefined` se nenhum dos dois estiver disponível.
 */
export function resolverModoLibdragon(modo: ModoLibdragon = 'automatico'): 'local' | 'docker' | undefined {
    const instalacao = process.env.N64_INST;
    const local =
        !!instalacao && fs.existsSync(path.join(instalacao, 'include', 'n64.mk')) && executa('make', ['--version']);
    if (modo === 'local' || (modo === 'automatico' && local)) {
        return local ? 'local' : undefined;
    }
    return executa('docker', ['info']) ? 'docker' : undefined;
}

export const MENSAGEM_AJUDA_LIBDRAGON =
    'libdragon não encontrado. Instale o Docker (a imagem é construída automaticamente a partir do ' +
    'toolchain oficial do libdragon) ou instale o libdragon e defina N64_INST. Também é possível ' +
    'gerar só o projeto com --sem-rom e compilá-lo depois.';

/** Constrói a imagem Docker do libdragon, se ainda não existir. */
export function garantirImagemLibdragon(): void {
    if (executa('docker', ['image', 'inspect', IMAGEM_LIBDRAGON])) return;
    execFileSync('docker', ['build', '-t', IMAGEM_LIBDRAGON, DIRETORIO_N64], { stdio: 'pipe', env: ambienteDocker() });
}

/**
 * Compila o projeto libdragon em `diretorio` e retorna o caminho da ROM.
 * `argumentosMake` vai para o make (por exemplo, `ROTEIRO=1`). Compila sempre do zero.
 */
export function construirRomN64(diretorio: string, modo: 'local' | 'docker', argumentosMake: string[] = []): string {
    // Sempre do zero: o projeto é pequeno e ROTEIRO=1 muda as opções de compilação.
    argumentosMake = ['clean', 'all', ...argumentosMake];
    if (modo === 'local') {
        execFileSync('make', argumentosMake, { cwd: diretorio, stdio: 'pipe' });
    } else {
        garantirImagemLibdragon();
        execFileSync('docker', [...argumentosDockerRun(diretorio, '/projeto'), IMAGEM_LIBDRAGON, ...argumentosMake], {
            stdio: 'pipe',
            env: ambienteDocker(),
        });
    }
    const rom = path.join(diretorio, 'jogo.z64');
    if (!fs.existsSync(rom)) {
        throw new Error(`O libdragon terminou sem gerar ${rom}.`);
    }
    return rom;
}
