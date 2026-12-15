import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { CompiladorCJogos, gerarRoteiroEmbutido, IMAGEM_LIBDRAGON } from '../fontes';

/**
 * Geração do projeto libdragon. A compilação da ROM (Docker) e o teste no
 * emulador ares rodam no GitHub Actions.
 */
describe('Alvo n64', () => {
    let diretorio: string;

    beforeEach(() => {
        diretorio = fs.mkdtempSync(path.join(os.tmpdir(), 'delegua-c-jogos-n64-'));
    });

    afterEach(() => {
        fs.rmSync(diretorio, { recursive: true, force: true });
    });

    const programa = 'var jogos = importar("jogos")\njogos.desenharCelula(1, 1, 4)\njogos.esperarQuadro()\n';

    it('gera projeto libdragon com src/ e Makefile, sem o tempo de execução do hospedeiro', async () => {
        const entrada = path.join(diretorio, 'jogo.delegua');
        fs.writeFileSync(entrada, programa);

        const resultado = await new CompiladorCJogos().compilar({ arquivoEntrada: entrada, alvo: 'n64', semRom: true });

        expect(resultado.sucesso).toBe(true);
        const projeto = path.join(diretorio, 'jogo-n64');
        expect(resultado.diretorioC).toBe(projeto);
        expect(fs.readdirSync(path.join(projeto, 'src')).sort()).toEqual(['dj.h', 'dj_comum.c', 'dj_n64.c', 'jogo.c']);
        const makefile = fs.readFileSync(path.join(projeto, 'Makefile'), 'utf-8');
        expect(makefile).toContain('include $(N64_INST)/include/n64.mk');
        expect(makefile).toContain('all: jogo.z64');
    });

    it('com roteiro, grava src/roteiro.h', async () => {
        const entrada = path.join(diretorio, 'jogo.delegua');
        const roteiro = path.join(diretorio, 'roteiro.txt');
        fs.writeFileSync(entrada, programa);
        fs.writeFileSync(roteiro, '3*.\ns\n');

        const resultado = await new CompiladorCJogos().compilar({
            arquivoEntrada: entrada,
            alvo: 'n64',
            semRom: true,
            roteiro,
        });

        expect(resultado.sucesso).toBe(true);
        const cabecalho = fs.readFileSync(path.join(diretorio, 'jogo-n64', 'src', 'roteiro.h'), 'utf-8');
        expect(cabecalho).toContain('#define DJ_TAMANHO_ROTEIRO 4u');
        expect(cabecalho).toContain('0, 0, 0, 64,');
    });

    it('converte roteiros com a mesma semântica do hospedeiro', () => {
        const cabecalho = gerarRoteiroEmbutido('# comentário\n\n  2*<a\n^v>b s  # fim\n0*s\n.\n');
        expect(cabecalho).toContain('#define DJ_TAMANHO_ROTEIRO 4u');
        expect(cabecalho).toContain('static const unsigned char dj_roteiro[4] = {\n    20, 20, 107, 0,\n};');
    });

    it('roteiro vazio gera vetor válido com tamanho 0', () => {
        const cabecalho = gerarRoteiroEmbutido('# nada\n');
        expect(cabecalho).toContain('#define DJ_TAMANHO_ROTEIRO 0u');
        expect(cabecalho).toContain('dj_roteiro[1]');
    });

    it('o roteiro de Blocos tem um quadro por linha esperada pelo hospedeiro', () => {
        const roteiro = fs.readFileSync(path.join(__dirname, 'blocos', 'roteiro.txt'), 'utf-8');
        const esperado = fs.readFileSync(path.join(__dirname, 'blocos', 'roteiro.esperado.txt'), 'utf-8');
        const quadros = /quadros=(\d+)/.exec(esperado)![1];
        expect(gerarRoteiroEmbutido(roteiro)).toContain(`#define DJ_TAMANHO_ROTEIRO ${quadros}u`);
    });

    it('a imagem Docker confere o toolchain por SHA-256 e fixa o commit do libdragon', () => {
        const dockerfile = fs.readFileSync(path.join(__dirname, '..', 'tempo-execucao', 'n64', 'Dockerfile'), 'utf-8');
        expect(dockerfile).toContain('sha256sum -c');
        const commit = /COMMIT_LIBDRAGON=([0-9a-f]{40})/.exec(dockerfile)![1];
        expect(IMAGEM_LIBDRAGON.endsWith(`:${commit.slice(0, 7)}`)).toBe(true);
    });
});
