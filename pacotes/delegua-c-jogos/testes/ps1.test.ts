import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { CompiladorCJogos } from '../fontes';

/** Geração do projeto PSn00bSDK. A compilação do PS-EXE (Docker) roda no GitHub Actions. */
describe('Alvo ps1', () => {
    let diretorio: string;

    beforeEach(() => {
        diretorio = fs.mkdtempSync(path.join(os.tmpdir(), 'delegua-c-jogos-ps1-'));
    });

    afterEach(() => {
        fs.rmSync(diretorio, { recursive: true, force: true });
    });

    it('gera projeto CMake do PSn00bSDK com src/, sem o tempo de execução do hospedeiro', async () => {
        const entrada = path.join(diretorio, 'jogo.delegua');
        fs.writeFileSync(entrada, 'var jogos = importar("jogos")\njogos.desenharCelula(1, 1, 4)\njogos.esperarQuadro()\n');

        const resultado = await new CompiladorCJogos().compilar({ arquivoEntrada: entrada, alvo: 'ps1', semRom: true });

        expect(resultado.sucesso).toBe(true);
        const projeto = path.join(diretorio, 'jogo-ps1');
        expect(resultado.diretorioC).toBe(projeto);
        expect(fs.readdirSync(path.join(projeto, 'src')).sort()).toEqual(['dj.h', 'dj_comum.c', 'dj_ps1.c', 'jogo.c']);
        expect(fs.readFileSync(path.join(projeto, 'CMakeLists.txt'), 'utf-8')).toContain('psn00bsdk_add_executable(jogo GPREL');
        expect(JSON.parse(fs.readFileSync(path.join(projeto, 'CMakePresets.json'), 'utf-8')).configurePresets[0].name).toBe(
            'default'
        );
    });

    it('a imagem Docker confere os downloads do PSn00bSDK por SHA-256', () => {
        const dockerfile = fs.readFileSync(path.join(__dirname, '..', 'tempo-execucao', 'ps1', 'Dockerfile'), 'utf-8');
        expect(dockerfile.match(/sha256sum -c/g)).toHaveLength(2);
    });
});
