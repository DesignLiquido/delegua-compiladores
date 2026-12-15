import * as fs from 'fs';
import * as path from 'path';
import { execFileSync } from 'child_process';

import { ambienteDocker, argumentosDockerRun, DIRETORIO_TEMPO_EXECUCAO } from './comum';

/** Imagem local construída a partir de `tempo-execucao/ps1/Dockerfile` (PSn00bSDK 0.24). */
export const IMAGEM_PSN00BSDK = 'delegua-c-jogos/psn00bsdk:0.24';

const DIRETORIO_PS1 = path.join(DIRETORIO_TEMPO_EXECUCAO, 'ps1');

export type ModoPsn00bsdk = 'automatico' | 'local' | 'docker';

/**
 * Grava um projeto PSn00bSDK (CMake): `src/` com o código traduzido e o tempo de
 * execução, mais `CMakeLists.txt` e `CMakePresets.json`. O executável se chama `jogo.exe`.
 */
export function gravarProjetoPs1(diretorio: string, nomeBase: string, codigoC: string): void {
    const diretorioFontes = path.join(diretorio, 'src');
    fs.mkdirSync(diretorioFontes, { recursive: true });
    for (const arquivo of ['dj.h', 'dj_comum.c', 'dj_ps1.c']) {
        fs.copyFileSync(path.join(DIRETORIO_TEMPO_EXECUCAO, arquivo), path.join(diretorioFontes, arquivo));
    }
    for (const arquivo of ['CMakeLists.txt', 'CMakePresets.json']) {
        fs.copyFileSync(path.join(DIRETORIO_PS1, arquivo), path.join(diretorio, arquivo));
    }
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
 * Escolhe como compilar: PSn00bSDK local (variável `PSN00BSDK_LIBS` e `cmake` no PATH) ou Docker.
 * Retorna `undefined` se nenhum dos dois estiver disponível.
 */
export function resolverModoPsn00bsdk(modo: ModoPsn00bsdk = 'automatico'): 'local' | 'docker' | undefined {
    const local = !!process.env.PSN00BSDK_LIBS && executa('cmake', ['--version']);
    if (modo === 'local' || (modo === 'automatico' && local)) {
        return local ? 'local' : undefined;
    }
    return executa('docker', ['info']) ? 'docker' : undefined;
}

export const MENSAGEM_AJUDA_PSN00BSDK =
    'PSn00bSDK não encontrado. Instale o Docker (a imagem é construída automaticamente a partir das ' +
    'versões oficiais do PSn00bSDK) ou instale o PSn00bSDK, o GCC mipsel-none-elf e o CMake, e defina ' +
    'PSN00BSDK_LIBS. Também é possível gerar só o projeto com --sem-rom e compilá-lo depois.';

/** Constrói a imagem Docker do PSn00bSDK, se ainda não existir. */
export function garantirImagemPsn00bsdk(): void {
    if (executa('docker', ['image', 'inspect', IMAGEM_PSN00BSDK])) return;
    execFileSync('docker', ['build', '-t', IMAGEM_PSN00BSDK, DIRETORIO_PS1], { stdio: 'pipe', env: ambienteDocker() });
}

/** Compila o projeto PSn00bSDK em `diretorio` e retorna o caminho do PS-EXE. */
export function construirExecutavelPs1(diretorio: string, modo: 'local' | 'docker'): string {
    if (modo === 'local') {
        execFileSync('cmake', ['--preset', 'default', '.'], { cwd: diretorio, stdio: 'pipe' });
        execFileSync('cmake', ['--build', './build'], { cwd: diretorio, stdio: 'pipe' });
    } else {
        garantirImagemPsn00bsdk();
        execFileSync('docker', [...argumentosDockerRun(diretorio, '/projeto'), IMAGEM_PSN00BSDK], {
            stdio: 'pipe',
            env: ambienteDocker(),
        });
    }
    const executavel = path.join(diretorio, 'build', 'jogo.exe');
    if (!fs.existsSync(executavel)) {
        throw new Error(`O PSn00bSDK terminou sem gerar ${executavel}.`);
    }
    return executavel;
}
