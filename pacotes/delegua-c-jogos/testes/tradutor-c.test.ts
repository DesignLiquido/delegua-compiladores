import { traduzirParaC } from '../fontes/compilador-c-jogos';

async function traduzir(...linhas: string[]): Promise<string> {
    return traduzirParaC(linhas.join('\n'));
}

async function erroDe(...linhas: string[]): Promise<string> {
    try {
        await traduzir(...linhas);
    } catch (erro: any) {
        return erro.message;
    }
    throw new Error('Era esperado um erro de tradução.');
}

describe('TradutorC', () => {
    describe('Estrutura', () => {
        it('gera dj_programa com o código de nível superior', async () => {
            const c = await traduzir('escreva(1)');
            expect(c).toContain('#include "dj.h"');
            expect(c).toContain('void dj_programa(void)');
            expect(c).toContain('dj_escreva_numero(1);');
            expect(c).toContain('dj_escreva_fim_linha();');
        });

        it('separa argumentos de escreva por espaço, como o interpretador', async () => {
            const c = await traduzir('escreva("a", 2)');
            expect(c).toMatch(/dj_escreva_texto\("a"\);\s+dj_escreva_texto\(" "\);\s+dj_escreva_numero\(2\);/);
        });

        it('prefixa identificadores e translitera acentos', async () => {
            const c = await traduzir('var posição = 1', 'posição = posição + 1');
            expect(c).toContain('static dj_i16 u_posicao = 1;');
            expect(c).toContain('u_posicao = u_posicao + 1;');
        });

        it('emite protótipos para permitir chamadas antes da declaração', async () => {
            const c = await traduzir('escreva(dobro(2))', 'funcao dobro(n) { retorna n * 2 }');
            expect(c).toContain('static dj_i16 u_dobro(dj_i16 u_n);');
            expect(c.indexOf('static dj_i16 u_dobro(dj_i16 u_n);')).toBeLessThan(c.indexOf('void dj_programa'));
        });

        it('funções sem retorno de valor são void', async () => {
            const c = await traduzir('funcao f() { escreva(1) }', 'f()');
            expect(c).toContain('static void u_f(void)');
        });
    });

    describe('Inteiros', () => {
        it('usa 16 bits por padrão', async () => {
            const c = await traduzir('var x = 3');
            expect(c).toContain('static dj_i16 u_x = 3;');
        });

        it.each([
            ['@i8bits', 'dj_i8'],
            ['@i16bits', 'dj_i16'],
            ['@i32bits', 'dj_i32'],
            ['@i64bits', 'dj_i64'],
        ])('%s define a largura', async (decorador, tipo) => {
            const c = await traduzir(decorador, 'var x = 3');
            expect(c).toContain(`static ${tipo} u_x = 3;`);
        });

        it('decorador em função vale para retorno e parâmetros', async () => {
            const c = await traduzir('@i32bits', 'funcao f(a) { retorna a }', 'escreva(f(1))');
            expect(c).toContain('static dj_i32 u_f(dj_i32 u_a)');
        });

        it('decorador em variável local', async () => {
            const c = await traduzir('funcao f() {', '  @i32bits', '  var t = 100000', '  escreva(t)', '}', 'f()');
            expect(c).toContain('dj_i32 u_t = 100000;');
        });

        it('rejeita valores que não cabem na largura', async () => {
            expect(await erroDe('var x = 40000')).toMatch(/não cabe em 16 bits.*@i32bits/);
        });

        it('rejeita decoradores desconhecidos', async () => {
            expect(await erroDe('@rapido', 'var x = 1')).toMatch(/Decorador @rapido não suportado/);
        });

        it('rejeita números reais', async () => {
            expect(await erroDe('var x = 1.5')).toMatch(/Tipo 'real'/);
        });

        it('traduz divisão inteira e operadores de bits', async () => {
            const c = await traduzir('var a = 7', 'var b = a \\ 2 | a & 1 ^ a << 1 >> 2');
            // Parênteses explícitos preservam a precedência de Delégua no C.
            expect(c).toContain('u_b = (((u_a / 2) | (u_a & 1)) ^ ((u_a << 1) >> 2));');
        });

        it('lógicos viram inteiros', async () => {
            const c = await traduzir('var v = verdadeiro', 'se (v e nao falso) { v = falso }');
            expect(c).toContain('static dj_i16 u_v = 1;');
            expect(c).toContain('if (u_v && (!0))');
        });
    });

    describe('Constantes', () => {
        it('constantes globais viram #define e são dobradas em tempo de compilação', async () => {
            const c = await traduzir(
                'var jogos = importar("jogos")',
                'constante L = 9',
                'constante A = L * 2',
                'var g = jogos.criarVetor(L * A, 0)'
            );
            expect(c).toContain('#define u_L ((dj_i16)9)');
            expect(c).toContain('#define u_A ((dj_i16)18)');
            expect(c).toContain('static dj_i16 u_g[162] = { 0 };');
        });

        it('constantes negativas ficam entre parênteses', async () => {
            const c = await traduzir('constante N = -3');
            expect(c).toContain('#define u_N ((dj_i16)(-3))');
        });

        it('exponenciação só entre constantes', async () => {
            const c = await traduzir('var x = 2 ** 10');
            expect(c).toContain('static dj_i16 u_x = 1024;');
            expect(await erroDe('var a = 2', 'var x = a ** 2')).toMatch(/Exponenciação/);
        });
    });

    describe('Vetores', () => {
        it('literal com valores constantes vira inicializador estático', async () => {
            const c = await traduzir('var v: inteiro[] = [1, -2, 3]');
            expect(c).toContain('static dj_i16 u_v[3] = { 1, -2, 3 };');
        });

        it('acesso usa DJ_INDICE com tamanho e linha Delégua', async () => {
            const c = await traduzir('var v = [1, 2]', 'v[1] = v[0]');
            expect(c).toContain('u_v[DJ_INDICE(1, 2, 2)] = u_v[DJ_INDICE(0, 2, 2)];');
        });

        it('atribuição composta em índice', async () => {
            const c = await traduzir('var v = [1, 2]', 'v[1] += 5');
            expect(c).toContain('u_v[DJ_INDICE(1, 2, 2)] += 5;');
        });

        it('criarVetor com valor não nulo preenche no início do programa', async () => {
            const c = await traduzir('importar tudo como j de "jogos"', 'var v = j.criarVetor(4, 7)');
            expect(c).toContain('static dj_i16 u_v[4];');
            expect(c).toMatch(/dj_i32 (dj_i_\d+);\s+for \(\1 = 0; \1 < 4; \1\+\+\) u_v\[\1\] = 7;/);
        });

        it('tamanho() é resolvido em tempo de compilação', async () => {
            const c = await traduzir('var v = [1, 2, 3]', 'escreva(tamanho(v))');
            expect(c).toContain('dj_escreva_numero(3);');
        });

        it('parâmetros vetor viram ponteiros', async () => {
            const c = await traduzir('funcao soma(v: inteiro[]) { retorna v[0] }', 'var a = [5]', 'escreva(soma(a))');
            expect(c).toContain('static dj_i16 u_soma(dj_i16 *u_v)');
            expect(c).toContain('return u_v[0];');
            expect(c).toContain('u_soma(u_a)');
        });

        it('rejeita vetor vazio', async () => {
            expect(await erroDe('var v = []')).toMatch(/vazio/);
        });
    });

    describe('Controle de fluxo', () => {
        it('para com var declara a variável antes do for (C89, aceito pelo 816-tcc)', async () => {
            const c = await traduzir('para (var i = 0; i < 3; i++) { escreva(i) }');
            expect(c).toMatch(/\{\s+dj_i16 u_i = 0;\s+for \(; u_i < 3; u_i\+\+\)/);
            expect(c).not.toMatch(/for \(dj_i/);
        });

        it('senao se encadeado vira else if', async () => {
            const c = await traduzir('var x = 1', 'se (x == 1) { x = 2 } senao se (x == 2) { x = 3 } senao { x = 4 }');
            expect(c).toContain('if (u_x == 1)');
            expect(c).toContain('else if (u_x == 2)');
            expect(c).toMatch(/else\s+\{\s+\(?u_x = 4/);
        });

        it('fazer...enquanto vira do...while', async () => {
            const c = await traduzir('var x = 3', 'fazer { x-- } enquanto (x > 0)');
            expect(c).toMatch(/do\s+\{\s+u_x--;\s+\}\s+while \(u_x > 0\);/);
        });

        it('escolha vira cadeia de if, para sustar agir sobre o laço', async () => {
            const c = await traduzir(
                'var x = 1',
                'enquanto (verdadeiro) {',
                '  escolha (x) { caso 1: caso 2: sustar padrao: x = 2 }',
                '}'
            );
            expect(c).not.toContain('switch');
            expect(c).toMatch(/if \(dj_escolha_\d+ == 1 \|\| dj_escolha_\d+ == 2\)/);
            expect(c).toContain('break;');
        });

        it('sustar e continua', async () => {
            const c = await traduzir('enquanto (verdadeiro) { continua }', 'enquanto (verdadeiro) { sustar }');
            expect(c).toContain('continue;');
            expect(c).toContain('break;');
        });
    });

    describe('Módulo jogos', () => {
        it('var apelido = importar(...)', async () => {
            const c = await traduzir(
                'var jogos = importar("jogos")',
                'jogos.desenharCelula(1, 2, 3)',
                'se (jogos.botao(jogos.BOTAO_A)) { jogos.esperarQuadro() }'
            );
            expect(c).toContain('dj_desenhar_celula(1, 2, 3);');
            expect(c).toContain('if (dj_botao(DJ_BOTAO_A))');
            expect(c).toContain('dj_esperar_quadro();');
        });

        it('importar tudo como', async () => {
            const c = await traduzir('importar tudo como j de "jogos"', 'j.limparTela()');
            expect(c).toContain('dj_limpar_tela();');
        });

        it('importar { membros }', async () => {
            const c = await traduzir(
                'importar { desenharTexto, BOTAO_INICIAR, botaoPressionado } de "jogos"',
                'se (botaoPressionado(BOTAO_INICIAR)) { desenharTexto(0, 0, "Olá") }'
            );
            expect(c).toContain('if (dj_botao_pressionado(DJ_BOTAO_INICIAR))');
            expect(c).toContain('dj_desenhar_texto(0, 0, "Ola");');
        });

        it('aleatorioEntre usa o gerador determinístico', async () => {
            const c = await traduzir('var x = aleatorioEntre(0, 7)');
            expect(c).toContain('u_x = dj_aleatorio_entre(0, 7);');
        });

        it('textos só como literais', async () => {
            expect(
                await erroDe('var jogos = importar("jogos")', 'var t = 1', 'jogos.desenharTexto(0, 0, t)')
            ).toMatch(/deve ser um texto literal/);
        });

        it('confere a quantidade de argumentos', async () => {
            expect(await erroDe('var jogos = importar("jogos")', 'jogos.desenharCelula(1, 2)')).toMatch(
                /espera 3 argumento/
            );
        });

        it('rejeita outros módulos', async () => {
            expect(await erroDe('var m = importar("matematica")')).toMatch(/somente o módulo 'jogos'/);
        });
    });

    describe('Construções não suportadas', () => {
        it('variáveis de texto', async () => {
            expect(await erroDe('var s = "oi"')).toMatch(/Tipo 'texto'/);
        });

        it('funções aninhadas', async () => {
            expect(await erroDe('funcao f() {', '  funcao g() { retorna 1 }', '  retorna g()', '}')).toMatch(
                /Funções aninhadas/
            );
        });

        it('classes', async () => {
            expect(await erroDe('classe A { }')).toMatch(/Classes não são suportadas/);
        });

        it('relata vários erros com número de linha', async () => {
            const mensagem = await erroDe('var a = 1.5', 'var b = "x"');
            expect(mensagem).toContain('[Linha 1]');
            expect(mensagem).toContain('[Linha 2]');
        });
    });
});
