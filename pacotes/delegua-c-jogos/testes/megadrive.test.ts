import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { CompiladorCJogos, IMAGEM_SGDK } from '../fontes';

/**
 * Geração do projeto SGDK. A compilação da ROM (Docker) e o teste no emulador
 * (testes/megadrive/blocos.lua, no MAME) rodam no GitHub Actions.
 */
describe('Alvo megadrive', () => {
    let diretorio: string;

    beforeEach(() => {
        diretorio = fs.mkdtempSync(path.join(os.tmpdir(), 'delegua-c-jogos-md-'));
    });

    afterEach(() => {
        fs.rmSync(diretorio, { recursive: true, force: true });
    });

    it('gera projeto SGDK com src/ e res/, sem o tempo de execução do hospedeiro', async () => {
        const entrada = path.join(diretorio, 'jogo.delegua');
        fs.writeFileSync(entrada, 'var jogos = importar("jogos")\njogos.desenharCelula(1, 1, 4)\njogos.esperarQuadro()\n');

        const resultado = await new CompiladorCJogos().compilar({
            arquivoEntrada: entrada,
            alvo: 'megadrive',
            semRom: true,
        });

        expect(resultado.sucesso).toBe(true);
        const projeto = path.join(diretorio, 'jogo-megadrive');
        expect(resultado.diretorioC).toBe(projeto);
        expect(fs.readdirSync(path.join(projeto, 'src')).sort()).toEqual(['dj.h', 'dj_comum.c', 'dj_megadrive.c', 'jogo.c']);
        expect(fs.existsSync(path.join(projeto, 'res'))).toBe(true);
        expect(fs.readFileSync(path.join(projeto, 'src', 'jogo.c'), 'utf-8')).toContain('dj_desenhar_celula(1, 1, 4);');
    });

    it('nomeia o projeto conforme --diretorio-c', async () => {
        const entrada = path.join(diretorio, 'jogo.delegua');
        fs.writeFileSync(entrada, 'escreva(1)\n');
        const destino = path.join(diretorio, 'saida');

        const resultado = await new CompiladorCJogos().compilar({
            arquivoEntrada: entrada,
            alvo: 'megadrive',
            semRom: true,
            diretorioC: destino,
        });

        expect(resultado.diretorioC).toBe(destino);
        expect(fs.existsSync(path.join(destino, 'src', 'jogo.c'))).toBe(true);
    });

    it('relata erros de tradução antes de gerar o projeto', async () => {
        const entrada = path.join(diretorio, 'jogo.delegua');
        fs.writeFileSync(entrada, 'var s = "texto"\n');

        const resultado = await new CompiladorCJogos().compilar({ arquivoEntrada: entrada, alvo: 'megadrive', semRom: true });

        expect(resultado.sucesso).toBe(false);
        expect(resultado.erro).toContain("Tipo 'texto'");
        expect(fs.existsSync(path.join(diretorio, 'jogo-megadrive'))).toBe(false);
    });

    it('fixa a imagem do SGDK por digest', () => {
        expect(IMAGEM_SGDK).toMatch(/^ghcr\.io\/stephane-d\/sgdk@sha256:[0-9a-f]{64}$/);
    });
});
