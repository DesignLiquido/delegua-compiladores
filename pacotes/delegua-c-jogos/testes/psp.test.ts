import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { CompiladorCJogos, IMAGEM_PSPDEV } from '../fontes';

/**
 * Geração do projeto pspsdk. A compilação do EBOOT.PBP (Docker) pode ser executada
 * com `--alvo psp --sdk docker`.
 */
describe('Alvo psp', () => {
    let diretorio: string;

    beforeEach(() => {
        diretorio = fs.mkdtempSync(path.join(os.tmpdir(), 'delegua-c-jogos-psp-'));
    });

    afterEach(() => {
        fs.rmSync(diretorio, { recursive: true, force: true });
    });

    const programa = 'var jogos = importar("jogos")\njogos.desenharCelula(1, 1, 4)\njogos.esperarQuadro()\n';

    it('gera projeto pspsdk com src/ e Makefile, sem o tempo de execução do hospedeiro', async () => {
        const entrada = path.join(diretorio, 'jogo.delegua');
        fs.writeFileSync(entrada, programa);

        const resultado = await new CompiladorCJogos().compilar({ arquivoEntrada: entrada, alvo: 'psp', semRom: true });

        expect(resultado.sucesso).toBe(true);
        const projeto = path.join(diretorio, 'jogo-psp');
        expect(resultado.diretorioC).toBe(projeto);
        expect(fs.readdirSync(path.join(projeto, 'src')).sort()).toEqual(['dj.h', 'dj_comum.c', 'dj_psp.c', 'jogo.c']);
        const makefile = fs.readFileSync(path.join(projeto, 'Makefile'), 'utf-8');
        expect(makefile).toContain('EXTRA_TARGETS = EBOOT.PBP');
        expect(makefile).toContain('include $(PSPSDK)/lib/build.mak');
    });

    it('com roteiro, grava src/roteiro.h', async () => {
        const entrada = path.join(diretorio, 'jogo.delegua');
        const roteiro = path.join(diretorio, 'roteiro.txt');
        fs.writeFileSync(entrada, programa);
        fs.writeFileSync(roteiro, 's\n2*<\n');

        const resultado = await new CompiladorCJogos().compilar({ arquivoEntrada: entrada, alvo: 'psp', semRom: true, roteiro });

        expect(resultado.sucesso).toBe(true);
        const cabecalho = fs.readFileSync(path.join(diretorio, 'jogo-psp', 'src', 'roteiro.h'), 'utf-8');
        expect(cabecalho).toContain('#define DJ_TAMANHO_ROTEIRO 3u');
        expect(cabecalho).toContain('64, 4, 4,');
    });

    it('roteiro inexistente gera erro claro', async () => {
        const entrada = path.join(diretorio, 'jogo.delegua');
        fs.writeFileSync(entrada, programa);

        const resultado = await new CompiladorCJogos().compilar({
            arquivoEntrada: entrada,
            alvo: 'psp',
            semRom: true,
            roteiro: path.join(diretorio, 'nao-existe.txt'),
        });

        expect(resultado.sucesso).toBe(false);
        expect(resultado.erro).toContain('nao-existe.txt');
    });

    it('a imagem Docker parte da imagem oficial do pspdev fixada por digest', () => {
        const dockerfile = fs.readFileSync(path.join(__dirname, '..', 'tempo-execucao', 'psp', 'Dockerfile'), 'utf-8');
        const digest = /FROM pspdev\/pspdev@sha256:([0-9a-f]{64})/.exec(dockerfile)![1];
        expect(IMAGEM_PSPDEV.endsWith(`:${digest.slice(0, 7)}`)).toBe(true);
    });
});
