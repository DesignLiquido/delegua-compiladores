import * as fs from 'fs';
import * as path from 'path';
import { execFileSync } from 'child_process';

import { ambienteDocker, argumentosDockerRun, DIRETORIO_TEMPO_EXECUCAO, gerarRoteiroEmbutido } from './comum';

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

/** @deprecated Use `gerarRoteiroEmbutido`. */
export const gerarRoteiroN64 = gerarRoteiroEmbutido;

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
