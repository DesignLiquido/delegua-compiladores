import * as fs from 'fs';
import * as path from 'path';
import { execFileSync } from 'child_process';

import { ambienteDocker, argumentosDockerRun, DIRETORIO_TEMPO_EXECUCAO } from './comum';

/**
 * Imagem local construída a partir de `tempo-execucao/psp/Dockerfile`: imagem oficial
 * `pspdev/pspdev` (digest 197b0f4…).
 */
export const IMAGEM_PSPDEV = 'delegua-c-jogos/pspdev:197b0f4';

const DIRETORIO_PSP = path.join(DIRETORIO_TEMPO_EXECUCAO, 'psp');

export type ModoPspsdk = 'automatico' | 'local' | 'docker';

/**
 * Grava um projeto pspsdk: `src/` com o código traduzido e o tempo de execução,
 * mais o `Makefile`. O executável gerado se chama `EBOOT.PBP`.
 */
export function gravarProjetoPsp(diretorio: string, nomeBase: string, codigoC: string): void {
    const diretorioFontes = path.join(diretorio, 'src');
    fs.mkdirSync(diretorioFontes, { recursive: true });
    for (const arquivo of ['dj.h', 'dj_comum.c', 'dj_psp.c']) {
        fs.copyFileSync(path.join(DIRETORIO_TEMPO_EXECUCAO, arquivo), path.join(diretorioFontes, arquivo));
    }
    fs.copyFileSync(path.join(DIRETORIO_PSP, 'Makefile'), path.join(diretorio, 'Makefile'));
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
 * Escolhe como compilar: pspsdk local (variável `PSPDEV`, `psp-config` e `make` no PATH) ou
 * Docker. Retorna `undefined` se nenhum dos dois estiver disponível.
 */
export function resolverModoPspsdk(modo: ModoPspsdk = 'automatico'): 'local' | 'docker' | undefined {
    const sdk = process.env.PSPDEV;
    const local =
        !!sdk &&
        fs.existsSync(path.join(sdk, 'psp', 'sdk', 'lib', 'build.mak')) &&
        executa('psp-config', ['--pspsdk-path']) &&
        executa('make', ['--version']);
    if (modo === 'local' || (modo === 'automatico' && local)) {
        return local ? 'local' : undefined;
    }
    return executa('docker', ['info']) ? 'docker' : undefined;
}

export const MENSAGEM_AJUDA_PSPSDK =
    'pspsdk não encontrado. Instale o Docker (a imagem é construída automaticamente a partir da ' +
    'imagem oficial do pspdev) ou instale o pspdev/pspsdk e defina PSPDEV. ' +
    'Também é possível gerar só o projeto com --sem-rom e compilá-lo depois.';

/** Constrói a imagem Docker do pspdev, se ainda não existir. */
export function garantirImagemPspdev(): void {
    if (executa('docker', ['image', 'inspect', IMAGEM_PSPDEV])) return;
    execFileSync('docker', ['build', '-t', IMAGEM_PSPDEV, DIRETORIO_PSP], { stdio: 'pipe', env: ambienteDocker() });
}

/**
 * Compila o projeto em `diretorio` e retorna o caminho do EBOOT.PBP.
 * `argumentosMake` vai para o make (por exemplo, `ROTEIRO=1`). Compila sempre do zero.
 */
export function construirPbpPsp(diretorio: string, modo: 'local' | 'docker', argumentosMake: string[] = []): string {
    // Sempre do zero: o projeto é pequeno e ROTEIRO=1 muda as opções de compilação.
    argumentosMake = ['clean', 'all', ...argumentosMake];
    if (modo === 'local') {
        execFileSync('make', argumentosMake, { cwd: diretorio, stdio: 'pipe' });
    } else {
        garantirImagemPspdev();
        execFileSync('docker', [...argumentosDockerRun(diretorio, '/projeto'), IMAGEM_PSPDEV, ...argumentosMake], {
            stdio: 'pipe',
            env: ambienteDocker(),
        });
    }
    const pbp = path.join(diretorio, 'EBOOT.PBP');
    if (!fs.existsSync(pbp)) {
        throw new Error(`O pspsdk terminou sem gerar ${pbp}.`);
    }
    return pbp;
}
