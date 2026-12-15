import * as fs from 'fs';
import * as path from 'path';
import { execFileSync } from 'child_process';

import { ambienteDocker, argumentosDockerRun, DIRETORIO_TEMPO_EXECUCAO } from './comum';

/**
 * Imagem local construída a partir de `tempo-execucao/ps2/Dockerfile`: imagem oficial
 * `ghcr.io/ps2dev/ps2dev` (digest 252bd30…) mais o make.
 */
export const IMAGEM_PS2DEV = 'delegua-c-jogos/ps2dev:252bd30';

const DIRETORIO_PS2 = path.join(DIRETORIO_TEMPO_EXECUCAO, 'ps2');

export type ModoPs2sdk = 'automatico' | 'local' | 'docker';

/**
 * Grava um projeto ps2sdk + gsKit: `src/` com o código traduzido e o tempo de execução,
 * mais o `Makefile`. O executável se chama `jogo.elf`.
 */
export function gravarProjetoPs2(diretorio: string, nomeBase: string, codigoC: string): void {
    const diretorioFontes = path.join(diretorio, 'src');
    fs.mkdirSync(diretorioFontes, { recursive: true });
    for (const arquivo of ['dj.h', 'dj_comum.c', 'dj_ps2.c']) {
        fs.copyFileSync(path.join(DIRETORIO_TEMPO_EXECUCAO, arquivo), path.join(diretorioFontes, arquivo));
    }
    fs.copyFileSync(path.join(DIRETORIO_PS2, 'Makefile'), path.join(diretorio, 'Makefile'));
    fs.writeFileSync(path.join(diretorioFontes, `${nomeBase}.c`), codigoC, 'utf-8');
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
 * Escolhe como compilar: ps2sdk local (variáveis `PS2SDK` e `GSKIT`, e `make` no PATH) ou
 * Docker. Retorna `undefined` se nenhum dos dois estiver disponível.
 */
export function resolverModoPs2sdk(modo: ModoPs2sdk = 'automatico'): 'local' | 'docker' | undefined {
    const sdk = process.env.PS2SDK;
    const local =
        !!sdk &&
        !!process.env.GSKIT &&
        fs.existsSync(path.join(sdk, 'samples', 'Makefile.eeglobal')) &&
        executa('make', ['--version']);
    if (modo === 'local' || (modo === 'automatico' && local)) {
        return local ? 'local' : undefined;
    }
    return executa('docker', ['info']) ? 'docker' : undefined;
}

export const MENSAGEM_AJUDA_PS2SDK =
    'ps2sdk não encontrado. Instale o Docker (a imagem é construída automaticamente a partir da ' +
    'imagem oficial do ps2dev) ou instale o ps2dev (ps2sdk e gsKit) e defina PS2SDK e GSKIT. ' +
    'Também é possível gerar só o projeto com --sem-rom e compilá-lo depois.';

/** Constrói a imagem Docker do ps2dev, se ainda não existir. */
export function garantirImagemPs2dev(): void {
    if (executa('docker', ['image', 'inspect', IMAGEM_PS2DEV])) return;
    execFileSync('docker', ['build', '-t', IMAGEM_PS2DEV, DIRETORIO_PS2], { stdio: 'pipe', env: ambienteDocker() });
}

/**
 * Compila o projeto em `diretorio` e retorna o caminho do ELF.
 * `argumentosMake` vai para o make (por exemplo, `ROTEIRO=1`). Compila sempre do zero.
 */
export function construirElfPs2(diretorio: string, modo: 'local' | 'docker', argumentosMake: string[] = []): string {
    // Sempre do zero: o projeto é pequeno e ROTEIRO=1 muda as opções de compilação.
    argumentosMake = ['clean', 'all', ...argumentosMake];
    if (modo === 'local') {
        execFileSync('make', argumentosMake, { cwd: diretorio, stdio: 'pipe' });
    } else {
        garantirImagemPs2dev();
        execFileSync('docker', [...argumentosDockerRun(diretorio, '/projeto'), IMAGEM_PS2DEV, ...argumentosMake], {
            stdio: 'pipe',
            env: ambienteDocker(),
        });
    }
    const elf = path.join(diretorio, 'jogo.elf');
    if (!fs.existsSync(elf)) {
        throw new Error(`O ps2sdk terminou sem gerar ${elf}.`);
    }
    return elf;
}
