import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { execFileSync } from 'child_process';

import { compilarHospedeiro, gravarProjetoC, traduzirParaC } from '../fontes/compilador-c-jogos';
import { encontrarCompiladorC } from '../fontes/verificador-toolchain';

/**
 * Testes de ponta a ponta: traduz, compila com o compilador C do sistema e executa
 * sem janela. Pulados quando não há compilador C disponível.
 */
const compilador = encontrarCompiladorC();
const descrever = compilador ? describe : describe.skip;

const DIRETORIO_EXEMPLO_BLOCOS = path.join(__dirname, '..', 'exemplos', 'blocos');
const DIRETORIO_ROTEIRO_BLOCOS = path.join(__dirname, 'blocos');

descrever('Alvo hospedeiro', () => {
    let diretorio: string;

    beforeAll(() => {
        diretorio = fs.mkdtempSync(path.join(os.tmpdir(), 'delegua-c-jogos-testes-'));
    });

    afterAll(() => {
        fs.rmSync(diretorio, { recursive: true, force: true });
    });

    async function compilar(nome: string, codigo: string): Promise<string> {
        const codigoC = await traduzirParaC(codigo, `${nome}.delegua`);
        const projeto = path.join(diretorio, nome);
        gravarProjetoC(projeto, nome, codigoC);
        const binario = path.join(projeto, nome + (process.platform === 'win32' ? '.exe' : ''));
        compilarHospedeiro(compilador!, projeto, nome, binario);
        return binario;
    }

    function executar(binario: string, argumentos: string[]): string {
        return execFileSync(binario, argumentos, { encoding: 'utf-8' }).replace(/\r\n/g, '\n');
    }

    it('executa aritmética de 16 e 32 bits', async () => {
        const binario = await compilar(
            'aritmetica',
            [
                'var x = 32767',
                'x = x + 1',
                'escreva(x)',
                '@i32bits',
                'var y = 32767',
                'y = y + 1',
                'escreva(y)',
                'escreva(7 \\ 2, -7 % 3)',
            ].join('\n')
        );
        expect(executar(binario, ['--quadros', '0'])).toBe('-32768\n32768\n3 -1\nquadros=0 hash=235109c5\n');
    });

    it('funções, recursão e vetores', async () => {
        const binario = await compilar(
            'funcoes',
            [
                'funcao fatorial(n) { se (n <= 1) { retorna 1 } retorna n * fatorial(n - 1) }',
                'var v = [3, 1, 2]',
                'funcao soma(a: inteiro[], n) { var s = 0 para (var i = 0; i < n; i++) { s += a[i] } retorna s }',
                'escreva(fatorial(7), soma(v, tamanho(v)))',
            ].join('\n')
        );
        expect(executar(binario, ['--quadros', '0'])).toContain('5040 6\n');
    });

    it('interrompe com a linha Delégua ao acessar fora do vetor', async () => {
        const binario = await compilar('indice', ['var v = [1, 2]', 'var i = 2', 'escreva(v[i])'].join('\n'));
        let mensagem = '';
        try {
            executar(binario, ['--quadros', '0']);
        } catch (erro: any) {
            mensagem = String(erro.stderr);
        }
        expect(mensagem).toContain('[Linha 3] Indice 2 fora do vetor de tamanho 2.');
    });

    it('lê botões do roteiro', async () => {
        const binario = await compilar(
            'botoes',
            [
                'var jogos = importar("jogos")',
                'para (var q = 0; q < 4; q++) {',
                '  escreva(jogos.quadroAtual(), jogos.botao(jogos.BOTAO_A), jogos.botaoPressionado(jogos.BOTAO_A))',
                '  jogos.esperarQuadro()',
                '}',
            ].join('\n')
        );
        const roteiro = path.join(diretorio, 'botoes.txt');
        fs.writeFileSync(roteiro, '.\n2*a\n.\n.\n');
        expect(executar(binario, ['--roteiro', roteiro])).toBe('0 0 0\n1 1 1\n2 1 0\n3 0 0\nquadros=4 hash=235109c5\n');
    });

    it('Blocos: partida roteirizada é determinística', async () => {
        const codigo = fs.readFileSync(path.join(DIRETORIO_EXEMPLO_BLOCOS, 'blocos.delegua'), 'utf-8');
        const binario = await compilar('blocos', codigo);
        const saida = executar(binario, ['--roteiro', path.join(DIRETORIO_ROTEIRO_BLOCOS, 'roteiro.txt'), '--despejar']);
        const esperado = fs.readFileSync(path.join(DIRETORIO_ROTEIRO_BLOCOS, 'roteiro.esperado.txt'), 'utf-8').replace(/\r\n/g, '\n');
        expect(saida).toBe(esperado);
    });
});
