import * as fs from 'fs';
import * as path from 'path';
import { execFileSync } from 'child_process';

import { DIRETORIO_TEMPO_EXECUCAO } from './comum';

/**
 * Imagem Docker oficial do SGDK, fixada por digest para builds reprodutíveis.
 * Ponto de entrada: `make -f $SGDK_PATH/makefile.gen`, no diretório `/src`.
 */
export const IMAGEM_SGDK =
    'ghcr.io/stephane-d/sgdk@sha256:b0bb8a7171f8dcbf1625685b3a839d23c5c32000019a2023d0e039dd6eadcf31';

export type ModoSgdk = 'automatico' | 'local' | 'docker';

/**
 * Grava um projeto SGDK: `src/` com o código traduzido e o tempo de execução, `res/` vazio.
 * O SGDK procura fontes em `src/` e cabeçalhos em `src/` e `inc/`.
 */
export function gravarProjetoMegaDrive(diretorio: string, nomeBase: string, codigoC: string): void {
    const diretorioFontes = path.join(diretorio, 'src');
    fs.mkdirSync(diretorioFontes, { recursive: true });
    fs.mkdirSync(path.join(diretorio, 'res'), { recursive: true });
    for (const arquivo of ['dj.h', 'dj_comum.c', 'dj_megadrive.c']) {
        fs.copyFileSync(path.join(DIRETORIO_TEMPO_EXECUCAO, arquivo), path.join(diretorioFontes, arquivo));
    }
    fs.writeFileSync(path.join(diretorioFontes, `${nomeBase}.c`), codigoC, 'utf-8');
}

function comandoDisponivel(comando: string, argumentos: string[]): boolean {
    try {
        execFileSync(comando, argumentos, { stdio: 'pipe' });
        return true;
    } catch {
        return false;
    }
}

/**
 * Escolhe como chamar o SGDK: instalação local (variável `GDK` ou `SGDK_PATH`) ou Docker.
 * Retorna `undefined` se nenhuma das duas estiver disponível.
 */
export function resolverModoSgdk(modo: ModoSgdk = 'automatico'): 'local' | 'docker' | undefined {
    const caminhoLocal = process.env.GDK ?? process.env.SGDK_PATH;
    if (modo === 'local' || (modo === 'automatico' && caminhoLocal)) {
        return caminhoLocal ? 'local' : undefined;
    }
    return comandoDisponivel('docker', ['info']) ? 'docker' : undefined;
}

export const MENSAGEM_AJUDA_SGDK =
    'SGDK não encontrado. Instale o Docker (a imagem oficial do SGDK é baixada automaticamente) ' +
    'ou instale o SGDK e defina a variável de ambiente GDK com o caminho dele. ' +
    'Também é possível gerar só o projeto com --sem-rom e compilá-lo depois.';

/** Compila o projeto SGDK em `diretorio` e retorna o caminho de `out/rom.bin`. */
export function construirRomMegaDrive(diretorio: string, modo: 'local' | 'docker'): string {
    if (modo === 'local') {
        const sgdk = (process.env.GDK ?? process.env.SGDK_PATH)!;
        const make = process.platform === 'win32' ? path.join(sgdk, 'bin', 'make.exe') : 'make';
        execFileSync(make, ['-f', path.join(sgdk, 'makefile.gen')], { cwd: diretorio, stdio: 'pipe' });
    } else {
        execFileSync('docker', ['run', '--rm', '-v', `${path.resolve(diretorio)}:/src`, IMAGEM_SGDK], {
            stdio: 'pipe',
            // No Git Bash do Windows, impede a conversão de ":/src" em caminho do Windows.
            env: { ...process.env, MSYS_NO_PATHCONV: '1' },
        });
    }
    const rom = path.join(diretorio, 'out', 'rom.bin');
    if (!fs.existsSync(rom)) {
        throw new Error(`O SGDK terminou sem gerar ${rom}.`);
    }
    return rom;
}
