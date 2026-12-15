import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { CompiladorCJogos, IMAGEM_PVSNESLIB } from '../fontes';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { conferirTela } = require('./snes/conferir-tela');

/**
 * Geração do projeto PVSnesLib e conferência de capturas de tela. A compilação da
 * ROM (Docker) e o teste no emulador ares rodam no GitHub Actions.
 */
describe('Alvo snes', () => {
    let diretorio: string;

    beforeEach(() => {
        diretorio = fs.mkdtempSync(path.join(os.tmpdir(), 'delegua-c-jogos-snes-'));
    });

    afterEach(() => {
        fs.rmSync(diretorio, { recursive: true, force: true });
    });

    const programa = 'var jogos = importar("jogos")\njogos.desenharCelula(1, 1, 4)\njogos.esperarQuadro()\n';

    it('gera projeto PVSnesLib com src/ e Makefile, sem o tempo de execução do hospedeiro', async () => {
        const entrada = path.join(diretorio, 'jogo.delegua');
        fs.writeFileSync(entrada, programa);

        const resultado = await new CompiladorCJogos().compilar({ arquivoEntrada: entrada, alvo: 'snes', semRom: true });

        expect(resultado.sucesso).toBe(true);
        const projeto = path.join(diretorio, 'jogo-snes');
        expect(resultado.diretorioC).toBe(projeto);
        expect(fs.readdirSync(path.join(projeto, 'src')).sort()).toEqual(['dj.h', 'dj_comum.c', 'dj_snes.c', 'jogo.c']);
        const makefile = fs.readFileSync(path.join(projeto, 'Makefile'), 'utf-8');
        expect(makefile).toContain('include $(PVSNESLIB_HOME)/devkitsnes/snes_rules');
        expect(makefile).toContain('-DDJ_ALVO_SNES');
        // O buildWithSummary do snes_rules esconde erros de compilação.
        expect(makefile).toContain('all: buildActual');
    });

    it('com roteiro, grava src/roteiro.h com tipos que o 816-tcc conhece', async () => {
        const entrada = path.join(diretorio, 'jogo.delegua');
        const roteiro = path.join(diretorio, 'roteiro.txt');
        fs.writeFileSync(entrada, programa);
        fs.writeFileSync(roteiro, 'a\nb\n');

        const resultado = await new CompiladorCJogos().compilar({ arquivoEntrada: entrada, alvo: 'snes', semRom: true, roteiro });

        expect(resultado.sucesso).toBe(true);
        const cabecalho = fs.readFileSync(path.join(diretorio, 'jogo-snes', 'src', 'roteiro.h'), 'utf-8');
        expect(cabecalho).toContain('static const unsigned char dj_roteiro[2]');
        expect(cabecalho).not.toContain('uint8_t');
    });

    it('a imagem Docker confere o PVSnesLib por SHA-256', () => {
        const dockerfile = fs.readFileSync(path.join(__dirname, '..', 'tempo-execucao', 'snes', 'Dockerfile'), 'utf-8');
        expect(dockerfile).toContain('sha256sum -c');
        expect(dockerfile).toContain('/4.8.0/');
        expect(IMAGEM_PVSNESLIB).toBe('delegua-c-jogos/pvsneslib:4.8.0');
    });

    describe('conferir-tela.js', () => {
        const PALETA: number[][] = [
            [0, 0, 0], [255, 255, 255], [136, 136, 136], [68, 68, 68], [224, 64, 64], [240, 144, 48],
            [240, 224, 64], [96, 200, 72], [40, 120, 56], [72, 200, 220], [56, 96, 224], [32, 40, 104],
            [168, 88, 216], [232, 120, 184], [144, 96, 56], [232, 208, 168],
        ];

        /** Desenha a tela em texto como PPM: células de 9 x 8 pixels, texto como um quadrado branco no meio. */
        function desenhar(linhas: string[], deslocamento = [5, 7]): Buffer {
            const [lc, ac] = [9, 8];
            const largura = linhas[0].length * lc + 20;
            const altura = linhas.length * ac + 20;
            const pixels = Buffer.alloc(largura * altura * 3);
            linhas.forEach((linha, y) => {
                [...linha].forEach((c, x) => {
                    const texto = c !== '.' && !/^[0-9A-F]$/.test(c);
                    const cor = c === '.' || texto ? PALETA[0] : PALETA[parseInt(c, 16)];
                    for (let dy = 0; dy < ac; dy++) {
                        for (let dx = 0; dx < lc; dx++) {
                            const meio = texto && dx >= 2 && dx < 5 && dy >= 2 && dy < 5;
                            const rgb = meio ? [255, 255, 255] : cor;
                            const i = ((deslocamento[1] + y * ac + dy) * largura + deslocamento[0] + x * lc + dx) * 3;
                            pixels[i] = rgb[0];
                            pixels[i + 1] = rgb[1];
                            pixels[i + 2] = rgb[2];
                        }
                    }
                });
            });
            return Buffer.concat([Buffer.from(`P6\n${largura} ${altura}\n255\n`, 'ascii'), pixels]);
        }

        const tela = ['........', '.333333.', '.3B.4X3.', '.333333.', 'PONTOS..'];

        it('aceita a captura igual à tela esperada, com escala e origem próprias', () => {
            const resultado = conferirTela(desenhar(tela), tela.join('\n') + '\n');
            expect(resultado.diferencas).toEqual([]);
            expect(resultado.escala).toEqual([9, 8]);
            expect(resultado.origem).toEqual([5, 7]);
        });

        it('aponta células diferentes', () => {
            const errada = ['........', '.333333.', '.3B.5X3.', '.333333.', '........'];
            const resultado = conferirTela(desenhar(errada), tela.join('\n') + '\n');
            expect(resultado.diferencas).toHaveLength(7);
            expect(resultado.diferencas[0]).toContain('célula (4, 2)');
        });

        it('falha sem a borda do campo', () => {
            expect(() => conferirTela(desenhar(['....', '.4..']), tela.join('\n'))).toThrow(/borda/);
        });
    });
});
