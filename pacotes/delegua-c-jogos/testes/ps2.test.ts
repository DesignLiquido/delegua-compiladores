import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { CompiladorCJogos, IMAGEM_PS2DEV } from '../fontes';

/**
 * Geração do projeto ps2sdk + gsKit. A compilação do ELF (Docker) e o teste no
 * AutoTest do emulador Play! rodam no GitHub Actions.
 */
describe('Alvo ps2', () => {
    let diretorio: string;

    beforeEach(() => {
        diretorio = fs.mkdtempSync(path.join(os.tmpdir(), 'delegua-c-jogos-ps2-'));
    });

    afterEach(() => {
        fs.rmSync(diretorio, { recursive: true, force: true });
    });

    const programa = 'var jogos = importar("jogos")\njogos.desenharCelula(1, 1, 4)\njogos.esperarQuadro()\n';

    it('gera projeto ps2sdk com src/ e Makefile, sem o tempo de execução do hospedeiro', async () => {
        const entrada = path.join(diretorio, 'jogo.delegua');
        fs.writeFileSync(entrada, programa);

        const resultado = await new CompiladorCJogos().compilar({ arquivoEntrada: entrada, alvo: 'ps2', semRom: true });

        expect(resultado.sucesso).toBe(true);
        const projeto = path.join(diretorio, 'jogo-ps2');
        expect(resultado.diretorioC).toBe(projeto);
        expect(fs.readdirSync(path.join(projeto, 'src')).sort()).toEqual(['dj.h', 'dj_comum.c', 'dj_ps2.c', 'jogo.c']);
        const makefile = fs.readFileSync(path.join(projeto, 'Makefile'), 'utf-8');
        expect(makefile).toContain('EE_BIN = jogo.elf');
        expect(makefile).toContain('include $(PS2SDK)/samples/Makefile.eeglobal');
    });

    it('com roteiro, grava src/roteiro.h', async () => {
        const entrada = path.join(diretorio, 'jogo.delegua');
        const roteiro = path.join(diretorio, 'roteiro.txt');
        fs.writeFileSync(entrada, programa);
        fs.writeFileSync(roteiro, 's\n2*<\n');

        const resultado = await new CompiladorCJogos().compilar({ arquivoEntrada: entrada, alvo: 'ps2', semRom: true, roteiro });

        expect(resultado.sucesso).toBe(true);
        const cabecalho = fs.readFileSync(path.join(diretorio, 'jogo-ps2', 'src', 'roteiro.h'), 'utf-8');
        expect(cabecalho).toContain('#define DJ_TAMANHO_ROTEIRO 3u');
        expect(cabecalho).toContain('64, 4, 4,');
    });

    it('roteiro inexistente gera erro claro', async () => {
        const entrada = path.join(diretorio, 'jogo.delegua');
        fs.writeFileSync(entrada, programa);

        const resultado = await new CompiladorCJogos().compilar({
            arquivoEntrada: entrada,
            alvo: 'ps2',
            semRom: true,
            roteiro: path.join(diretorio, 'nao-existe.txt'),
        });

        expect(resultado.sucesso).toBe(false);
        expect(resultado.erro).toContain('nao-existe.txt');
    });

    it('a imagem Docker parte da imagem oficial do ps2dev fixada por digest', () => {
        const dockerfile = fs.readFileSync(path.join(__dirname, '..', 'tempo-execucao', 'ps2', 'Dockerfile'), 'utf-8');
        const digest = /FROM ghcr\.io\/ps2dev\/ps2dev@sha256:([0-9a-f]{64})/.exec(dockerfile)![1];
        expect(IMAGEM_PS2DEV.endsWith(`:${digest.slice(0, 7)}`)).toBe(true);
    });

    it('o emulador de teste (Play!) é compilado de um commit fixo', () => {
        const dockerfile = fs.readFileSync(path.join(__dirname, 'ps2', 'Dockerfile'), 'utf-8');
        expect(dockerfile).toMatch(/COMMIT_PLAY=[0-9a-f]{40}/);
    });
});
