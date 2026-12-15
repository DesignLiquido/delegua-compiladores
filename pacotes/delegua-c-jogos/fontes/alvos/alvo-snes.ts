import * as fs from 'fs';
import * as path from 'path';
import { execFileSync } from 'child_process';

import { ambienteDocker, argumentosDockerRun, DIRETORIO_TEMPO_EXECUCAO } from './comum';

/**
 * Imagem local construída a partir de `tempo-execucao/snes/Dockerfile`: PVSnesLib 4.8.0
 * (versão pré-compilada oficial para Linux, conferida por SHA-256).
 */
export const IMAGEM_PVSNESLIB = 'delegua-c-jogos/pvsneslib:4.8.0';

const DIRETORIO_SNES = path.join(DIRETORIO_TEMPO_EXECUCAO, 'snes');

export type ModoPvsneslib = 'automatico' | 'local' | 'docker';

/**
 * Grava um projeto PVSnesLib: `src/` com o código traduzido e o tempo de execução,
 * mais o `Makefile`. A ROM se chama `jogo.sfc`.
 */
export function gravarProjetoSnes(diretorio: string, nomeBase: string, codigoC: string): void {
    const diretorioFontes = path.join(diretorio, 'src');
    fs.mkdirSync(diretorioFontes, { recursive: true });
    for (const arquivo of ['dj.h', 'dj_comum.c', 'dj_snes.c']) {
        fs.copyFileSync(path.join(DIRETORIO_TEMPO_EXECUCAO, arquivo), path.join(diretorioFontes, arquivo));
    }
    fs.copyFileSync(path.join(DIRETORIO_SNES, 'Makefile'), path.join(diretorio, 'Makefile'));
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
 * Escolhe como compilar: PVSnesLib local (variável `PVSNESLIB_HOME` e `make` no PATH) ou
 * Docker. Retorna `undefined` se nenhum dos dois estiver disponível.
 */
export function resolverModoPvsneslib(modo: ModoPvsneslib = 'automatico'): 'local' | 'docker' | undefined {
    const sdk = process.env.PVSNESLIB_HOME;
    const local =
        !!sdk &&
        fs.existsSync(path.join(sdk, 'devkitsnes', 'snes_rules')) &&
        executa('make', ['--version']);
    if (modo === 'local' || (modo === 'automatico' && local)) {
        return local ? 'local' : undefined;
    }
    return executa('docker', ['info']) ? 'docker' : undefined;
}

export const MENSAGEM_AJUDA_PVSNESLIB =
    'PVSnesLib não encontrado. Instale o Docker (a imagem é construída automaticamente a partir da ' +
    'versão oficial do PVSnesLib) ou instale o PVSnesLib e defina PVSNESLIB_HOME. ' +
    'Também é possível gerar só o projeto com --sem-rom e compilá-lo depois.';

/** Constrói a imagem Docker do PVSnesLib, se ainda não existir. */
export function garantirImagemPvsneslib(): void {
    if (executa('docker', ['image', 'inspect', IMAGEM_PVSNESLIB])) return;
    execFileSync('docker', ['build', '-t', IMAGEM_PVSNESLIB, DIRETORIO_SNES], { stdio: 'pipe', env: ambienteDocker() });
}

/**
 * Compila o projeto em `diretorio` e retorna o caminho da ROM.
 * `argumentosMake` vai para o make (por exemplo, `ROTEIRO=1`). Compila sempre do zero.
 */
export function construirRomSnes(diretorio: string, modo: 'local' | 'docker', argumentosMake: string[] = []): string {
    // Sempre do zero: o projeto é pequeno e ROTEIRO=1 muda as opções de compilação. O clean
    // vai numa chamada separada: no snes_rules, `make clean all` apaga o hdr.asm gerado.
    const chamadas = [['clean'], argumentosMake];
    if (modo === 'local') {
        for (const argumentos of chamadas) execFileSync('make', argumentos, { cwd: diretorio, stdio: 'pipe' });
    } else {
        garantirImagemPvsneslib();
        for (const argumentos of chamadas) {
            execFileSync('docker', [...argumentosDockerRun(diretorio, '/projeto'), IMAGEM_PVSNESLIB, ...argumentos], {
                stdio: 'pipe',
                env: ambienteDocker(),
            });
        }
    }
    const rom = path.join(diretorio, 'jogo.sfc');
    if (!fs.existsSync(rom)) {
        throw new Error(`O PVSnesLib terminou sem gerar ${rom}.`);
    }
    return rom;
}
