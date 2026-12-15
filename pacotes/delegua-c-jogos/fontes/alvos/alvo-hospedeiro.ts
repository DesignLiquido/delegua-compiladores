import * as fs from 'fs';
import * as path from 'path';
import { execFileSync } from 'child_process';

import { DIRETORIO_TEMPO_EXECUCAO } from './comum';

/** Grava o projeto C portável (código traduzido + tempo de execução do hospedeiro) em `diretorio`. */
export function gravarProjetoC(diretorio: string, nomeBase: string, codigoC: string): string {
    fs.mkdirSync(diretorio, { recursive: true });
    for (const arquivo of ['dj.h', 'dj_comum.c', 'dj_hospedeiro.c']) {
        fs.copyFileSync(path.join(DIRETORIO_TEMPO_EXECUCAO, arquivo), path.join(diretorio, arquivo));
    }
    const caminhoC = path.join(diretorio, `${nomeBase}.c`);
    fs.writeFileSync(caminhoC, codigoC, 'utf-8');
    return caminhoC;
}

/** Compila o projeto C para o sistema atual. */
export function compilarHospedeiro(compilador: string, diretorio: string, nomeBase: string, caminhoBinario: string): void {
    execFileSync(
        compilador,
        [
            '-std=c99',
            '-O2',
            '-DDJ_VERIFICAR_INDICES',
            `-I${diretorio}`,
            path.join(diretorio, `${nomeBase}.c`),
            path.join(diretorio, 'dj_comum.c'),
            path.join(diretorio, 'dj_hospedeiro.c'),
            '-o',
            caminhoBinario,
        ],
        { stdio: 'pipe' }
    );
}
