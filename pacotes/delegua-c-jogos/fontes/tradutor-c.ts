import { Declaracao } from '@designliquido/delegua';

import { ErroTraducaoC, ErrosTraducaoC } from './erro-traducao-c';
import {
    CONSTANTES_INTRINSECAS,
    FUNCOES_GLOBAIS,
    FUNCOES_INTRINSECAS,
    FuncaoIntrinseca,
    MODULOS_JOGOS,
} from './intrinsecos';

/** Largura em bits de um inteiro gerado. Padrão: 16, alterável com `@i8bits`, `@i32bits`, `@i64bits`. */
export type Largura = 8 | 16 | 32 | 64;

const LARGURA_PADRAO: Largura = 16;

const DECORADORES_LARGURA: Record<string, Largura> = {
    '@i8bits': 8,
    '@i16bits': 16,
    '@i32bits': 32,
    '@i64bits': 64,
};

const TIPOS_ESCALARES = new Set([
    undefined,
    'qualquer',
    'inteiro',
    'número',
    'numero',
    'lógico',
    'logico',
]);

const TIPOS_VETOR = new Set([
    'vetor',
    'qualquer[]',
    'inteiro[]',
    'número[]',
    'numero[]',
    'lógico[]',
    'logico[]',
]);

const OPERADORES_BINARIOS: Record<string, string> = {
    ADICAO: '+',
    SUBTRACAO: '-',
    MULTIPLICACAO: '*',
    DIVISAO: '/',
    DIVISAO_INTEIRA: '/',
    MODULO: '%',
    MAIOR: '>',
    MAIOR_IGUAL: '>=',
    MENOR: '<',
    MENOR_IGUAL: '<=',
    IGUAL_IGUAL: '==',
    DIFERENTE: '!=',
    BIT_AND: '&',
    BIT_OR: '|',
    BIT_XOR: '^',
    MENOR_MENOR: '<<',
    MAIOR_MAIOR: '>>',
};

const OPERADORES_COMPOSTOS: Record<string, string> = {
    MAIS_IGUAL: '+=',
    MENOS_IGUAL: '-=',
    MULTIPLICACAO_IGUAL: '*=',
    DIVISAO_IGUAL: '/=',
    DIVISAO_INTEIRA_IGUAL: '/=',
    MODULO_IGUAL: '%=',
};

const LIMITES: Record<Largura, [number, number]> = {
    8: [-128, 127],
    16: [-32768, 32767],
    32: [-2147483648, 2147483647],
    64: [Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER],
};

interface InfoSimbolo {
    nomeC: string;
    largura: Largura;
    /** Presente para vetores de tamanho conhecido. */
    tamanho?: number;
    /** Parâmetro vetor (`inteiro[]`): ponteiro, tamanho desconhecido. */
    ponteiro?: boolean;
    /** Valor de uma constante avaliada em tempo de compilação. */
    valorConstante?: number;
    /** Constante global emitida como `#define`. */
    ehDefine?: boolean;
}

interface InfoFuncao {
    nomeC: string;
    largura: Largura;
    retornaValor: boolean;
    parametros: Array<{ nome: string; simbolo: InfoSimbolo }>;
    declaracao: any;
}

interface Contexto {
    funcao: InfoFuncao | null;
    escopos: Map<string, InfoSimbolo>[];
}

/** Nome da classe de um nó da AST (os nós não carregam discriminante próprio). */
function classe(no: any): string {
    return no?.constructor?.name ?? typeof no;
}

function linhaDe(no: any): number | undefined {
    return typeof no?.linha === 'number' ? no.linha : undefined;
}

function transliterar(texto: string): string {
    return texto.normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/** Converte um texto Delégua num literal C ASCII seguro para qualquer toolchain. */
function literalTextoC(texto: string): string {
    const ascii = transliterar(texto).replace(/[^\x20-\x7e]/g, '?');
    return '"' + ascii.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\?\?/g, '?\\?') + '"';
}

function tipoC(largura: Largura): string {
    return `dj_i${largura}`;
}

/**
 * Traduz um programa Delégua para C portável, usando o tempo de execução `dj.h`.
 *
 * Subconjunto aceito: inteiros (16 bits por padrão), lógicos, vetores de tamanho fixo,
 * funções, `se`/`enquanto`/`para`/`fazer`/`escolha`, e o módulo `jogos`.
 * Construções fora disso (textos dinâmicos, reais, dicionários, classes, closures)
 * produzem erros de tradução com o número da linha.
 */
export class TradutorC {
    private erros: ErroTraducaoC[] = [];
    private nomesC = new Map<string, string>();
    private nomesCUsados = new Set<string>();
    private globais = new Map<string, InfoSimbolo>();
    private funcoes = new Map<string, InfoFuncao>();
    /** Nomes locais que se referem ao módulo de jogos (`var jogos = importar(...)`). */
    private apelidosModulo = new Set<string>();
    /** Membros do módulo importados diretamente (`importar { limparTela } de ...`). */
    private importadosDiretos = new Set<string>();
    private contadorTemporarios = 0;

    traduzir(declaracoes: Declaracao[], nomeArquivo = 'programa.delegua'): string {
        this.erros = [];
        this.nomesC.clear();
        this.nomesCUsados.clear();
        this.globais.clear();
        this.funcoes.clear();
        this.apelidosModulo.clear();
        this.importadosDiretos.clear();
        this.contadorTemporarios = 0;

        const defines: string[] = [];
        const declaracoesGlobais: string[] = [];
        const corpoPrograma: string[] = [];

        // Passo 1: importações e assinaturas de funções (chamáveis antes da declaração).
        for (const declaracao of declaracoes) {
            this.tentar(declaracao, () => this.registrarNivelSuperior(declaracao));
        }

        // Passo 2: globais, em ordem (constantes podem depender de constantes anteriores).
        const contextoPrograma: Contexto = { funcao: null, escopos: [this.globais] };
        for (const declaracao of declaracoes) {
            const nome = classe(declaracao);
            if (nome === 'Var' || nome === 'Const') {
                this.tentar(declaracao, () => {
                    const resultado = this.declararGlobal(declaracao, contextoPrograma);
                    if (resultado.define) defines.push(resultado.define);
                    if (resultado.declaracao) declaracoesGlobais.push(resultado.declaracao);
                    corpoPrograma.push(...resultado.inicializacao);
                });
            } else if (nome === 'FuncaoDeclaracao' || nome === 'Importar' || nome === 'Comentario') {
                continue;
            } else {
                this.tentar(declaracao, () => corpoPrograma.push(...this.declaracao(declaracao, contextoPrograma)));
            }
        }

        // Passo 3: corpos das funções.
        const prototipos: string[] = [];
        const corposFuncoes: string[] = [];
        for (const funcao of this.funcoes.values()) {
            prototipos.push(`static ${this.assinaturaFuncao(funcao)};`);
            this.tentar(funcao.declaracao, () => corposFuncoes.push(...this.corpoFuncao(funcao), ''));
        }

        if (this.erros.length > 0) {
            throw new ErrosTraducaoC(this.erros);
        }

        const saida: string[] = [
            `/* Gerado por delegua-c-jogos a partir de ${transliterar(nomeArquivo).replace(/\*\//g, '')}. Nao edite. */`,
            '#include "dj.h"',
            '',
        ];
        if (defines.length) saida.push(...defines, '');
        if (declaracoesGlobais.length) saida.push(...declaracoesGlobais, '');
        if (prototipos.length) saida.push(...prototipos, '');
        saida.push(...corposFuncoes);
        saida.push('void dj_programa(void)', '{');
        saida.push(...corpoPrograma.map((linha) => '    ' + linha));
        saida.push('}', '');
        return saida.join('\n');
    }

    // ------------------------------------------------------------------
    // Infraestrutura
    // ------------------------------------------------------------------

    private tentar(no: any, acao: () => void): void {
        try {
            acao();
        } catch (erro: any) {
            if (erro instanceof ErroTraducaoC) {
                this.erros.push(erro);
            } else if (erro instanceof ErrosTraducaoC) {
                this.erros.push(...erro.erros);
            } else {
                this.erros.push(new ErroTraducaoC(String(erro?.message ?? erro), linhaDe(no)));
            }
        }
    }

    private erro(mensagem: string, no: any): ErroTraducaoC {
        return new ErroTraducaoC(mensagem, linhaDe(no));
    }

    /** Nome C estável e único para um identificador Delégua (prefixo `u_` evita colisões com C e SDKs). */
    private nomeC(nome: string): string {
        const existente = this.nomesC.get(nome);
        if (existente) return existente;
        const base = 'u_' + transliterar(nome).replace(/[^A-Za-z0-9_]/g, '_');
        let candidato = base;
        let sufixo = 2;
        while (this.nomesCUsados.has(candidato)) {
            candidato = `${base}_${sufixo++}`;
        }
        this.nomesC.set(nome, candidato);
        this.nomesCUsados.add(candidato);
        return candidato;
    }

    private novoTemporario(prefixo: string): string {
        return `dj_${prefixo}_${this.contadorTemporarios++}`;
    }

    private larguraDeDecoradores(decoradores: any[] | undefined, no: any): Largura {
        let largura: Largura = LARGURA_PADRAO;
        for (const decorador of decoradores ?? []) {
            const encontrada = DECORADORES_LARGURA[decorador.nome];
            if (encontrada === undefined) {
                throw this.erro(
                    `Decorador ${decorador.nome} não suportado. Use @i8bits, @i16bits, @i32bits ou @i64bits.`,
                    no
                );
            }
            largura = encontrada;
        }
        return largura;
    }

    private resolverSimbolo(nome: string, contexto: Contexto): InfoSimbolo | undefined {
        for (let i = contexto.escopos.length - 1; i >= 0; i--) {
            const simbolo = contexto.escopos[i].get(nome);
            if (simbolo) return simbolo;
        }
        return undefined;
    }

    private escopoAtual(contexto: Contexto): Map<string, InfoSimbolo> {
        return contexto.escopos[contexto.escopos.length - 1];
    }

    private comEscopo<T>(contexto: Contexto, acao: () => T): T {
        contexto.escopos.push(new Map());
        try {
            return acao();
        } finally {
            contexto.escopos.pop();
        }
    }

    // ------------------------------------------------------------------
    // Nível superior: importações, funções, globais
    // ------------------------------------------------------------------

    private caminhoImportacao(no: any): string {
        const caminho = no.caminho?.valor;
        if (typeof caminho !== 'string' || !MODULOS_JOGOS.has(caminho)) {
            throw this.erro(
                `Importação de '${caminho}' não suportada: somente o módulo 'jogos' pode ser importado.`,
                no
            );
        }
        return caminho;
    }

    private registrarNivelSuperior(declaracao: any): void {
        const nome = classe(declaracao);
        if (nome === 'Importar') {
            this.caminhoImportacao(declaracao);
            if (declaracao.elementosImportacaoComo?.length) {
                throw this.erro("Importação com 'como' por membro não é suportada.", declaracao);
            }
            if (declaracao.simboloTudo) {
                this.apelidosModulo.add(declaracao.simboloTudo.lexema);
            }
            for (const elemento of declaracao.elementosImportacao ?? []) {
                const membro = elemento.lexema;
                if (!(membro in FUNCOES_INTRINSECAS) && !(membro in CONSTANTES_INTRINSECAS) && membro !== 'criarVetor') {
                    throw this.erro(`'${membro}' não existe no módulo jogos.`, declaracao);
                }
                this.importadosDiretos.add(membro);
            }
        } else if (nome === 'Var' && classe(declaracao.inicializador) === 'ImportarComoConstruto') {
            this.caminhoImportacao(declaracao.inicializador);
            this.apelidosModulo.add(declaracao.simbolo.lexema);
        } else if (nome === 'FuncaoDeclaracao') {
            this.registrarFuncao(declaracao);
        }
    }

    private registrarFuncao(declaracao: any): void {
        const nome: string = declaracao.simbolo.lexema;
        const funcao = declaracao.funcao;
        const largura = this.larguraDeDecoradores(declaracao.decoradores, declaracao);

        const parametros = (funcao.parametros ?? []).map((parametro: any) => {
            if (parametro.valorPadrao !== undefined && parametro.valorPadrao !== null) {
                throw this.erro(`Parâmetro '${parametro.nome.lexema}' com valor padrão não é suportado.`, declaracao);
            }
            if (parametro.abrangencia && parametro.abrangencia !== 'padrao') {
                throw this.erro(`Parâmetro '${parametro.nome.lexema}' variádico não é suportado.`, declaracao);
            }
            const tipo = parametro.tipoDado;
            let simbolo: InfoSimbolo;
            if (TIPOS_VETOR.has(tipo)) {
                simbolo = { nomeC: this.nomeC(parametro.nome.lexema), largura, ponteiro: true };
            } else if (TIPOS_ESCALARES.has(tipo)) {
                simbolo = { nomeC: this.nomeC(parametro.nome.lexema), largura };
            } else {
                throw this.erro(`Tipo '${tipo}' do parâmetro '${parametro.nome.lexema}' não é suportado.`, declaracao);
            }
            return { nome: parametro.nome.lexema, simbolo };
        });

        const tipoRetorno = funcao.tipo;
        if (tipoRetorno && !TIPOS_ESCALARES.has(tipoRetorno) && tipoRetorno !== 'vazio') {
            throw this.erro(`Tipo de retorno '${tipoRetorno}' da função '${nome}' não é suportado.`, declaracao);
        }

        this.funcoes.set(nome, {
            nomeC: this.nomeC(nome),
            largura,
            retornaValor: tipoRetorno !== 'vazio' && this.temRetornoComValor(funcao.corpo),
            parametros,
            declaracao,
        });
    }

    private temRetornoComValor(no: any): boolean {
        if (!no || typeof no !== 'object') return false;
        if (Array.isArray(no)) return no.some((item) => this.temRetornoComValor(item));
        const nome = classe(no);
        if (nome === 'Retorna') return no.valor !== undefined && no.valor !== null;
        if (nome === 'FuncaoDeclaracao' || nome === 'FuncaoConstruto') return false;
        for (const chave of ['declaracoes', 'caminhoEntao', 'caminhoSenao', 'caminhosSeSenao', 'corpo', 'caminhoFazer', 'caminhos', 'caminhoPadrao', 'caminho']) {
            if (this.temRetornoComValor(no[chave])) return true;
        }
        return false;
    }

    private assinaturaFuncao(funcao: InfoFuncao): string {
        const retorno = funcao.retornaValor ? tipoC(funcao.largura) : 'void';
        const parametros = funcao.parametros.length
            ? funcao.parametros
                  .map(({ simbolo }) => `${tipoC(simbolo.largura)} ${simbolo.ponteiro ? '*' : ''}${simbolo.nomeC}`)
                  .join(', ')
            : 'void';
        return `${retorno} ${funcao.nomeC}(${parametros})`;
    }

    private corpoFuncao(funcao: InfoFuncao): string[] {
        const parametros = new Map<string, InfoSimbolo>();
        for (const { nome, simbolo } of funcao.parametros) parametros.set(nome, simbolo);
        const contexto: Contexto = { funcao, escopos: [this.globais, parametros] };

        const linhas = [`static ${this.assinaturaFuncao(funcao)}`, '{'];
        for (const declaracao of funcao.declaracao.funcao.corpo) {
            this.tentar(declaracao, () =>
                linhas.push(...this.declaracao(declaracao, contexto).map((linha) => '    ' + linha))
            );
        }
        if (funcao.retornaValor) linhas.push('    return 0;');
        linhas.push('}');
        return linhas;
    }

    private declararGlobal(
        declaracao: any,
        contexto: Contexto
    ): { define?: string; declaracao?: string; inicializacao: string[] } {
        if (classe(declaracao.inicializador) === 'ImportarComoConstruto') {
            return { inicializacao: [] };
        }
        const nome: string = declaracao.simbolo.lexema;
        const ehConstante = classe(declaracao) === 'Const';
        const largura = this.larguraDeDecoradores(declaracao.decoradores, declaracao);
        const nomeC = this.nomeC(nome);
        const inicializador = declaracao.inicializador;

        const vetor = this.analisarInicializadorVetor(declaracao, contexto);
        if (vetor) {
            const simbolo: InfoSimbolo = { nomeC, largura, tamanho: vetor.tamanho };
            this.globais.set(nome, simbolo);
            if (vetor.valoresConstantes) {
                return {
                    declaracao: `static ${tipoC(largura)} ${nomeC}[${vetor.tamanho}] = { ${vetor.valoresConstantes.join(', ')} };`,
                    inicializacao: [],
                };
            }
            return {
                declaracao: `static ${tipoC(largura)} ${nomeC}[${vetor.tamanho}];`,
                inicializacao: this.preencherVetor(nomeC, vetor, contexto),
            };
        }

        this.verificarTipoEscalar(declaracao);
        const valor = inicializador ? this.avaliarConstante(inicializador, contexto) : 0;
        if (valor !== undefined) this.verificarLimite(valor, largura, nome, declaracao);

        if (ehConstante && valor !== undefined) {
            this.globais.set(nome, { nomeC, largura, valorConstante: valor, ehDefine: true });
            return { define: `#define ${nomeC} ((${tipoC(largura)})${valor < 0 ? `(${valor})` : valor})`, inicializacao: [] };
        }

        this.globais.set(nome, { nomeC, largura, valorConstante: ehConstante ? valor : undefined });
        if (valor !== undefined) {
            return { declaracao: `static ${tipoC(largura)} ${nomeC} = ${valor};`, inicializacao: [] };
        }
        return {
            declaracao: `static ${tipoC(largura)} ${nomeC};`,
            inicializacao: [`${nomeC} = ${this.expressao(inicializador, contexto)};`],
        };
    }

    private verificarTipoEscalar(declaracao: any): void {
        const tipo = declaracao.tipo;
        if (!TIPOS_ESCALARES.has(tipo)) {
            throw this.erro(
                `Tipo '${tipo}' de '${declaracao.simbolo.lexema}' não é suportado: use inteiros, lógicos ou vetores de tamanho fixo.`,
                declaracao
            );
        }
    }

    private verificarLimite(valor: number, largura: Largura, nome: string, no: any): void {
        const [minimo, maximo] = LIMITES[largura];
        if (valor < minimo || valor > maximo) {
            const sugestao = largura < 32 ? ' Use @i32bits ou @i64bits na declaração.' : '';
            throw this.erro(`Valor ${valor} de '${nome}' não cabe em ${largura} bits.${sugestao}`, no);
        }
    }

    // ------------------------------------------------------------------
    // Vetores
    // ------------------------------------------------------------------

    /**
     * Reconhece inicializadores de vetor: literal `[a, b, c]` ou `jogos.criarVetor(tamanho, valor)`.
     * Retorna `undefined` se o inicializador não for um vetor.
     */
    private analisarInicializadorVetor(
        declaracao: any,
        contexto: Contexto
    ): { tamanho: number; elementos?: any[]; valoresConstantes?: number[]; preenchimento?: number } | undefined {
        const inicializador = declaracao.inicializador;
        const nome = declaracao.simbolo.lexema;
        const largura = this.larguraDeDecoradores(declaracao.decoradores, declaracao);

        if (classe(inicializador) === 'Vetor') {
            const elementos = (inicializador.valores ?? []).filter((v: any) => classe(v) !== 'Separador');
            if (elementos.length === 0) {
                throw this.erro(
                    `Vetor '${nome}' vazio: vetores têm tamanho fixo. Use criarVetor(tamanho, valor).`,
                    declaracao
                );
            }
            const valores = elementos.map((e: any) => this.avaliarConstante(e, contexto));
            const todosConstantes = valores.every((v: number | undefined) => v !== undefined);
            if (todosConstantes) {
                for (const v of valores) this.verificarLimite(v, largura, nome, declaracao);
            }
            return {
                tamanho: elementos.length,
                elementos,
                valoresConstantes: todosConstantes ? valores : undefined,
            };
        }

        if (classe(inicializador) === 'Chamada' && this.nomeMembroModulo(inicializador.entidadeChamada) === 'criarVetor') {
            const argumentos = inicializador.argumentos ?? [];
            if (argumentos.length !== 2) {
                throw this.erro('criarVetor espera 2 argumentos: tamanho e valor inicial.', declaracao);
            }
            const tamanho = this.avaliarConstante(argumentos[0], contexto);
            const valor = this.avaliarConstante(argumentos[1], contexto);
            if (tamanho === undefined || tamanho <= 0) {
                throw this.erro('O tamanho em criarVetor deve ser uma constante positiva.', declaracao);
            }
            if (valor === undefined) {
                throw this.erro('O valor inicial em criarVetor deve ser uma constante.', declaracao);
            }
            this.verificarLimite(valor, largura, nome, declaracao);
            return {
                tamanho,
                preenchimento: valor,
                valoresConstantes: valor === 0 ? [0] : undefined,
            };
        }

        if (TIPOS_VETOR.has(declaracao.tipo) || (typeof declaracao.tipo === 'string' && declaracao.tipo.endsWith('[]'))) {
            throw this.erro(
                `Vetor '${nome}' precisa ser inicializado com um literal [..] ou criarVetor(tamanho, valor).`,
                declaracao
            );
        }
        return undefined;
    }

    private preencherVetor(
        nomeC: string,
        vetor: { tamanho: number; elementos?: any[]; preenchimento?: number },
        contexto: Contexto
    ): string[] {
        if (vetor.elementos) {
            return vetor.elementos.map((elemento, indice) => `${nomeC}[${indice}] = ${this.expressao(elemento, contexto)};`);
        }
        const indice = this.novoTemporario('i');
        return [`for (dj_i32 ${indice} = 0; ${indice} < ${vetor.tamanho}; ${indice}++) ${nomeC}[${indice}] = ${vetor.preenchimento};`];
    }

    // ------------------------------------------------------------------
    // Avaliação em tempo de compilação
    // ------------------------------------------------------------------

    private avaliarConstante(no: any, contexto: Contexto): number | undefined {
        switch (classe(no)) {
            case 'Literal':
                if (typeof no.valor === 'boolean') return no.valor ? 1 : 0;
                if (typeof no.valor === 'number') {
                    if (!Number.isInteger(no.valor)) {
                        throw this.erro(`Número real ${no.valor} não é suportado: use inteiros (ou ponto fixo).`, no);
                    }
                    return no.valor;
                }
                return undefined;
            case 'Agrupamento':
                return this.avaliarConstante(no.expressao, contexto);
            case 'Variavel': {
                const simbolo = this.resolverSimbolo(no.simbolo.lexema, contexto);
                return simbolo?.valorConstante;
            }
            case 'Unario': {
                const operando = this.avaliarConstante(no.operando, contexto);
                if (operando === undefined) return undefined;
                switch (no.operador.tipo) {
                    case 'SUBTRACAO':
                        return -operando;
                    case 'ADICAO':
                        return operando;
                    case 'BIT_NOT':
                        return ~operando;
                    case 'NAO':
                        return operando ? 0 : 1;
                    default:
                        return undefined;
                }
            }
            case 'Binario': {
                const a = this.avaliarConstante(no.esquerda, contexto);
                const b = this.avaliarConstante(no.direita, contexto);
                if (a === undefined || b === undefined) return undefined;
                switch (no.operador.tipo) {
                    case 'ADICAO':
                        return a + b;
                    case 'SUBTRACAO':
                        return a - b;
                    case 'MULTIPLICACAO':
                        return a * b;
                    case 'DIVISAO':
                    case 'DIVISAO_INTEIRA':
                        if (b === 0) throw this.erro('Divisão por zero em expressão constante.', no);
                        return Math.trunc(a / b);
                    case 'MODULO':
                        if (b === 0) throw this.erro('Divisão por zero em expressão constante.', no);
                        return a % b;
                    case 'EXPONENCIACAO':
                        return a ** b;
                    case 'MAIOR':
                        return a > b ? 1 : 0;
                    case 'MAIOR_IGUAL':
                        return a >= b ? 1 : 0;
                    case 'MENOR':
                        return a < b ? 1 : 0;
                    case 'MENOR_IGUAL':
                        return a <= b ? 1 : 0;
                    case 'IGUAL_IGUAL':
                        return a === b ? 1 : 0;
                    case 'DIFERENTE':
                        return a !== b ? 1 : 0;
                    case 'BIT_AND':
                        return a & b;
                    case 'BIT_OR':
                        return a | b;
                    case 'BIT_XOR':
                        return a ^ b;
                    case 'MENOR_MENOR':
                        return a << b;
                    case 'MAIOR_MAIOR':
                        return a >> b;
                    default:
                        return undefined;
                }
            }
            default:
                return undefined;
        }
    }

    // ------------------------------------------------------------------
    // Declarações
    // ------------------------------------------------------------------

    private declaracao(no: any, contexto: Contexto): string[] {
        switch (classe(no)) {
            case 'Expressao':
                return [`${this.expressaoSemParenteses(no.expressao, contexto)};`];
            case 'Var':
            case 'Const':
                return this.declararLocal(no, contexto);
            case 'Bloco':
                return this.bloco(no.declaracoes, contexto);
            case 'Se':
                return this.se(no, contexto);
            case 'Enquanto':
                return [`while (${this.condicao(no.condicao, contexto)})`, ...this.corpo(no.corpo, contexto)];
            case 'Fazer':
                return [
                    'do',
                    ...this.corpo(no.caminhoFazer, contexto),
                    `while (${this.condicao(no.condicaoEnquanto, contexto)});`,
                ];
            case 'Para':
                return this.para(no, contexto);
            case 'Escolha':
                return this.escolha(no, contexto);
            case 'Retorna':
                return this.retorna(no, contexto);
            case 'Sustar':
                return ['break;'];
            case 'Continua':
                return ['continue;'];
            case 'Escreva':
                return this.escreva(no, contexto);
            case 'Comentario':
                return [];
            case 'FuncaoDeclaracao':
                throw this.erro('Funções aninhadas não são suportadas: declare funções no nível superior.', no);
            case 'Importar':
                throw this.erro('Importações só são permitidas no nível superior.', no);
            case 'Classe':
                throw this.erro('Classes não são suportadas em delegua-c-jogos.', no);
            case 'ParaCada':
                throw this.erro("'para cada' não é suportado: use 'para' com índice.", no);
            case 'Tente':
                throw this.erro("'tente' não é suportado em delegua-c-jogos.", no);
            default:
                throw this.erro(`Declaração '${classe(no)}' não é suportada em delegua-c-jogos.`, no);
        }
    }

    private bloco(declaracoes: any[], contexto: Contexto): string[] {
        return this.comEscopo(contexto, () => {
            const linhas = ['{'];
            for (const declaracao of declaracoes ?? []) {
                this.tentar(declaracao, () =>
                    linhas.push(...this.declaracao(declaracao, contexto).map((linha) => '    ' + linha))
                );
            }
            linhas.push('}');
            return linhas;
        });
    }

    /** Corpo de laço/condicional: sempre emitido como bloco C. */
    private corpo(no: any, contexto: Contexto): string[] {
        if (classe(no) === 'Bloco') return this.bloco(no.declaracoes, contexto);
        return this.bloco([no], contexto);
    }

    private condicao(no: any, contexto: Contexto): string {
        return this.expressaoSemParenteses(no, contexto);
    }

    private se(no: any, contexto: Contexto): string[] {
        const linhas = [`if (${this.condicao(no.condicao, contexto)})`, ...this.corpo(no.caminhoEntao, contexto)];
        for (const caminho of no.caminhosSeSenao ?? []) {
            linhas.push(`else if (${this.condicao(caminho.condicao, contexto)})`, ...this.corpo(caminho.caminho, contexto));
        }
        if (no.caminhoSenao) {
            if (classe(no.caminhoSenao) === 'Se') {
                const [primeira, ...resto] = this.se(no.caminhoSenao, contexto);
                linhas.push(`else ${primeira}`, ...resto);
            } else {
                linhas.push('else', ...this.corpo(no.caminhoSenao, contexto));
            }
        }
        return linhas;
    }

    private para(no: any, contexto: Contexto): string[] {
        return this.comEscopo(contexto, () => {
            const inicializadores = no.inicializador
                ? Array.isArray(no.inicializador)
                    ? no.inicializador
                    : [no.inicializador]
                : [];
            // Inicializadores primeiro: a variável do laço precisa estar no escopo da condição.
            const traduzidas: string[] = [];
            for (const inicializador of inicializadores) {
                traduzidas.push(
                    ...(classe(inicializador) === 'Var' || classe(inicializador) === 'Const'
                        ? this.declararLocal(inicializador, contexto)
                        : this.declaracao(inicializador, contexto))
                );
            }
            const condicao = no.condicao ? this.condicao(no.condicao, contexto) : '';
            const incremento = no.incrementar ? this.expressaoSemParenteses(no.incrementar, contexto) : '';

            // Caso comum: `para (var i = 0; ...)` vira `for (dj_i16 u_i = 0; ...)`.
            if (traduzidas.length === 1 && classe(inicializadores[0]) === 'Var' && !traduzidas[0].includes('[')) {
                const cabecalho = `for (${traduzidas[0].replace(/;$/, '')}; ${condicao}; ${incremento})`;
                return [cabecalho, ...this.corpo(no.corpo, contexto)];
            }

            const linhas = ['{', ...traduzidas.map((linha) => '    ' + linha)];
            linhas.push(`    for (; ${condicao}; ${incremento})`);
            linhas.push(...this.corpo(no.corpo, contexto).map((linha) => '    ' + linha));
            linhas.push('}');
            return linhas;
        });
    }

    /**
     * `escolha` de Delégua não tem queda entre casos, e `sustar` dentro dele age sobre o
     * laço envolvente. Por isso vira uma cadeia `if/else if` sobre um temporário, e não
     * um `switch` (onde `break` sairia só do `switch`).
     */
    private escolha(no: any, contexto: Contexto): string[] {
        const temporario = this.novoTemporario('escolha');
        const linhas = ['{', `    dj_i32 ${temporario} = ${this.expressaoSemParenteses(no.identificadorOuLiteral, contexto)};`];
        let primeiro = true;
        for (const caminho of no.caminhos ?? []) {
            const condicoes = (caminho.condicoes ?? [])
                .map((condicao: any) => `${temporario} == ${this.expressao(condicao, contexto)}`)
                .join(' || ');
            linhas.push(`    ${primeiro ? 'if' : 'else if'} (${condicoes})`);
            linhas.push(...this.bloco(caminho.declaracoes, contexto).map((linha) => '    ' + linha));
            primeiro = false;
        }
        if (no.caminhoPadrao) {
            if (primeiro) {
                linhas.push(...this.bloco(no.caminhoPadrao.declaracoes, contexto).map((linha) => '    ' + linha));
            } else {
                linhas.push('    else');
                linhas.push(...this.bloco(no.caminhoPadrao.declaracoes, contexto).map((linha) => '    ' + linha));
            }
        }
        linhas.push('}');
        return linhas;
    }

    private retorna(no: any, contexto: Contexto): string[] {
        const temValor = no.valor !== undefined && no.valor !== null;
        if (!contexto.funcao) {
            if (temValor) throw this.erro("'retorna' com valor fora de função.", no);
            return ['return;'];
        }
        if (!temValor) return [contexto.funcao.retornaValor ? 'return 0;' : 'return;'];
        return [`return ${this.expressaoSemParenteses(no.valor, contexto)};`];
    }

    private escreva(no: any, contexto: Contexto): string[] {
        const linhas: string[] = [];
        (no.argumentos ?? []).forEach((argumento: any, indice: number) => {
            if (indice > 0) linhas.push('dj_escreva_texto(" ");');
            if (classe(argumento) === 'Literal' && typeof argumento.valor === 'string') {
                linhas.push(`dj_escreva_texto(${literalTextoC(argumento.valor)});`);
            } else {
                linhas.push(`dj_escreva_numero(${this.expressaoSemParenteses(argumento, contexto)});`);
            }
        });
        linhas.push('dj_escreva_fim_linha();');
        return linhas;
    }

    private declararLocal(declaracao: any, contexto: Contexto): string[] {
        if (classe(declaracao.inicializador) === 'ImportarComoConstruto') {
            throw this.erro('Importações só são permitidas no nível superior.', declaracao);
        }
        const nome: string = declaracao.simbolo.lexema;
        const ehConstante = classe(declaracao) === 'Const';
        const largura = this.larguraDeDecoradores(declaracao.decoradores, declaracao);
        const nomeC = this.nomeC(nome);

        const vetor = this.analisarInicializadorVetor(declaracao, contexto);
        if (vetor) {
            this.escopoAtual(contexto).set(nome, { nomeC, largura, tamanho: vetor.tamanho });
            if (vetor.valoresConstantes) {
                return [`${tipoC(largura)} ${nomeC}[${vetor.tamanho}] = { ${vetor.valoresConstantes.join(', ')} };`];
            }
            return [`${tipoC(largura)} ${nomeC}[${vetor.tamanho}];`, ...this.preencherVetor(nomeC, vetor, contexto)];
        }

        this.verificarTipoEscalar(declaracao);
        const inicializador = declaracao.inicializador;
        const valor = inicializador ? this.avaliarConstante(inicializador, contexto) : 0;
        if (valor !== undefined) this.verificarLimite(valor, largura, nome, declaracao);
        // O inicializador é traduzido antes de o nome entrar no escopo (`var x = x + 1` usa o x externo).
        const expressaoInicial = inicializador ? this.expressaoSemParenteses(inicializador, contexto) : '0';
        this.escopoAtual(contexto).set(nome, {
            nomeC,
            largura,
            valorConstante: ehConstante ? valor : undefined,
        });
        return [`${ehConstante ? 'const ' : ''}${tipoC(largura)} ${nomeC} = ${expressaoInicial};`];
    }

    // ------------------------------------------------------------------
    // Expressões
    // ------------------------------------------------------------------

    /** Expressão sem os parênteses externos redundantes (para condições e instruções). */
    private expressaoSemParenteses(no: any, contexto: Contexto): string {
        const texto = this.expressao(no, contexto);
        if (texto.startsWith('(') && texto.endsWith(')') && this.parentesesEnvolvemTudo(texto)) {
            return texto.slice(1, -1);
        }
        return texto;
    }

    private parentesesEnvolvemTudo(texto: string): boolean {
        let profundidade = 0;
        for (let i = 0; i < texto.length; i++) {
            const c = texto[i];
            if (c === '"') {
                i++;
                while (i < texto.length && texto[i] !== '"') {
                    if (texto[i] === '\\') i++;
                    i++;
                }
                continue;
            }
            if (c === '(') profundidade++;
            else if (c === ')') {
                profundidade--;
                if (profundidade === 0 && i < texto.length - 1) return false;
            }
        }
        return true;
    }

    private expressao(no: any, contexto: Contexto): string {
        switch (classe(no)) {
            case 'Literal':
                return this.literal(no);
            case 'Agrupamento':
                return `(${this.expressaoSemParenteses(no.expressao, contexto)})`;
            case 'Variavel':
                return this.variavel(no, contexto);
            case 'Binario':
                return this.binario(no, contexto);
            case 'Logico': {
                const operador = no.operador.tipo === 'E' ? '&&' : no.operador.tipo === 'OU' ? '||' : undefined;
                if (!operador) throw this.erro(`Operador lógico '${no.operador.lexema}' não é suportado.`, no);
                const texto = `(${this.expressao(no.esquerda, contexto)} ${operador} ${this.expressao(no.direita, contexto)})`;
                return no.negado ? `(!${texto})` : texto;
            }
            case 'Unario':
                return this.unario(no, contexto);
            case 'Atribuir':
                return this.atribuir(no, contexto);
            case 'AtribuicaoPorIndice':
                return `(${this.acessoIndice(no.objeto, no.indice, contexto, no)} = ${this.expressaoSemParenteses(no.valor, contexto)})`;
            case 'AcessoIndiceVariavel':
                return this.acessoIndice(no.entidadeChamada, no.indice, contexto, no);
            case 'Chamada':
                return this.chamada(no, contexto);
            case 'AcessoMetodoOuPropriedade':
            case 'AcessoPropriedade':
            case 'AcessoMetodo': {
                const membro = this.nomeMembroModulo(no);
                if (membro && membro in CONSTANTES_INTRINSECAS) return CONSTANTES_INTRINSECAS[membro];
                throw this.erro('Acesso a membros só é suportado para constantes do módulo jogos.', no);
            }
            case 'Vetor':
                throw this.erro('Literais de vetor só são aceitos na declaração de uma variável.', no);
            case 'Dicionario':
                throw this.erro('Dicionários não são suportados em delegua-c-jogos.', no);
            case 'FuncaoConstruto':
                throw this.erro('Funções anônimas não são suportadas em delegua-c-jogos.', no);
            default:
                throw this.erro(`Expressão '${classe(no)}' não é suportada em delegua-c-jogos.`, no);
        }
    }

    private literal(no: any): string {
        if (typeof no.valor === 'boolean') return no.valor ? '1' : '0';
        if (typeof no.valor === 'number') {
            if (!Number.isInteger(no.valor)) {
                throw this.erro(`Número real ${no.valor} não é suportado: use inteiros (ou ponto fixo).`, no);
            }
            return String(no.valor);
        }
        if (typeof no.valor === 'string') {
            throw this.erro('Textos só são aceitos como argumentos de escreva e desenharTexto.', no);
        }
        if (no.valor === null || no.valor === undefined) {
            throw this.erro("'nulo' não é suportado em delegua-c-jogos.", no);
        }
        throw this.erro(`Literal '${String(no.valor)}' não é suportado.`, no);
    }

    private variavel(no: any, contexto: Contexto): string {
        const nome: string = no.simbolo.lexema;
        const simbolo = this.resolverSimbolo(nome, contexto);
        if (simbolo) {
            if (simbolo.tamanho !== undefined || simbolo.ponteiro) {
                throw this.erro(`Vetor '${nome}' usado como valor: acesse um elemento com ${nome}[i].`, no);
            }
            return simbolo.nomeC;
        }
        if (this.importadosDiretos.has(nome) && nome in CONSTANTES_INTRINSECAS) {
            return CONSTANTES_INTRINSECAS[nome];
        }
        if (this.funcoes.has(nome)) {
            throw this.erro(`Função '${nome}' usada como valor: funções de primeira classe não são suportadas.`, no);
        }
        throw this.erro(`Variável '${nome}' não declarada.`, no);
    }

    private lvalor(no: any, contexto: Contexto): string {
        if (classe(no) === 'Variavel') {
            const simbolo = this.resolverSimbolo(no.simbolo.lexema, contexto);
            if (simbolo?.valorConstante !== undefined && simbolo.ehDefine) {
                throw this.erro(`'${no.simbolo.lexema}' é constante e não pode ser alterada.`, no);
            }
            return this.variavel(no, contexto);
        }
        if (classe(no) === 'AcessoIndiceVariavel') {
            return this.acessoIndice(no.entidadeChamada, no.indice, contexto, no);
        }
        throw this.erro('Alvo de atribuição inválido.', no);
    }

    private binario(no: any, contexto: Contexto): string {
        const tipo = no.operador.tipo;
        if (tipo === 'EXPONENCIACAO') {
            const valor = this.avaliarConstante(no, contexto);
            if (valor === undefined) {
                throw this.erro("Exponenciação ('**') só é suportada entre constantes.", no);
            }
            return String(valor);
        }
        const operador = OPERADORES_BINARIOS[tipo];
        if (!operador) throw this.erro(`Operador '${no.operador.lexema}' não é suportado.`, no);
        return `(${this.expressao(no.esquerda, contexto)} ${operador} ${this.expressao(no.direita, contexto)})`;
    }

    private unario(no: any, contexto: Contexto): string {
        const tipo = no.operador.tipo;
        if (tipo === 'INCREMENTAR' || tipo === 'DECREMENTAR') {
            const operador = tipo === 'INCREMENTAR' ? '++' : '--';
            const alvo = this.lvalor(no.operando, contexto);
            return no.incidenciaOperador === 'DEPOIS' ? `${alvo}${operador}` : `${operador}${alvo}`;
        }
        const operando = this.expressao(no.operando, contexto);
        switch (tipo) {
            case 'SUBTRACAO':
                return `(-${operando})`;
            case 'ADICAO':
                return operando;
            case 'NAO':
                return `(!${operando})`;
            case 'BIT_NOT':
                return `(~${operando})`;
            default:
                throw this.erro(`Operador unário '${no.operador.lexema}' não é suportado.`, no);
        }
    }

    private atribuir(no: any, contexto: Contexto): string {
        const alvo = no.indice
            ? this.acessoIndice(no.alvo, no.indice, contexto, no)
            : this.lvalor(no.alvo, contexto);
        const valor = no.valor;
        if (classe(valor) === 'Binario' && valor.operador.tipo in OPERADORES_COMPOSTOS) {
            return `(${alvo} ${OPERADORES_COMPOSTOS[valor.operador.tipo]} ${this.expressaoSemParenteses(valor.direita, contexto)})`;
        }
        if (classe(valor) === 'Binario' && /_IGUAL$/.test(valor.operador.tipo) && !OPERADORES_BINARIOS[valor.operador.tipo]) {
            throw this.erro(`Operador '${valor.operador.lexema}' não é suportado.`, no);
        }
        return `(${alvo} = ${this.expressaoSemParenteses(valor, contexto)})`;
    }

    private acessoIndice(entidade: any, indice: any, contexto: Contexto, no: any): string {
        if (classe(entidade) !== 'Variavel') {
            throw this.erro('Só é possível indexar variáveis do tipo vetor.', no);
        }
        const nome = entidade.simbolo.lexema;
        const simbolo = this.resolverSimbolo(nome, contexto);
        if (!simbolo) throw this.erro(`Variável '${nome}' não declarada.`, no);
        if (simbolo.tamanho === undefined && !simbolo.ponteiro) {
            throw this.erro(`'${nome}' não é um vetor.`, no);
        }
        const expressaoIndice = this.expressaoSemParenteses(indice, contexto);
        if (simbolo.tamanho !== undefined) {
            return `${simbolo.nomeC}[DJ_INDICE(${expressaoIndice}, ${simbolo.tamanho}, ${linhaDe(no) ?? 0})]`;
        }
        return `${simbolo.nomeC}[${expressaoIndice}]`;
    }

    /** Nome do membro quando `no` é `apelido.membro` com apelido do módulo de jogos; senão, o nome direto importado. */
    private nomeMembroModulo(no: any): string | undefined {
        const nomeClasse = classe(no);
        if (nomeClasse === 'Variavel') {
            const nome = no.simbolo.lexema;
            return this.importadosDiretos.has(nome) ? nome : undefined;
        }
        if (nomeClasse === 'AcessoMetodoOuPropriedade' || nomeClasse === 'AcessoMetodo' || nomeClasse === 'AcessoPropriedade') {
            if (classe(no.objeto) !== 'Variavel' || !this.apelidosModulo.has(no.objeto.simbolo.lexema)) {
                return undefined;
            }
            return no.simbolo?.lexema ?? no.nomeMetodo ?? no.nomePropriedade;
        }
        return undefined;
    }

    private chamada(no: any, contexto: Contexto): string {
        const entidade = no.entidadeChamada;
        const argumentos: any[] = no.argumentos ?? [];

        const membro = this.nomeMembroModulo(entidade);
        if (membro !== undefined) {
            if (membro === 'criarVetor') {
                throw this.erro('criarVetor só pode ser usado como inicializador de uma variável.', no);
            }
            const intrinseca = FUNCOES_INTRINSECAS[membro];
            if (!intrinseca) throw this.erro(`'${membro}' não é uma função do módulo jogos.`, no);
            return this.chamadaIntrinseca(membro, intrinseca, argumentos, contexto, no);
        }

        if (classe(entidade) !== 'Variavel') {
            throw this.erro('Chamadas só são suportadas para funções declaradas e funções do módulo jogos.', no);
        }
        const nome: string = entidade.simbolo.lexema;

        const funcao = this.funcoes.get(nome);
        if (funcao && !this.resolverSimbolo(nome, contexto)) {
            if (argumentos.length !== funcao.parametros.length) {
                throw this.erro(
                    `Função '${nome}' espera ${funcao.parametros.length} argumento(s), recebeu ${argumentos.length}.`,
                    no
                );
            }
            const traduzidos = argumentos.map((argumento, indice) => {
                const parametro = funcao.parametros[indice].simbolo;
                if (parametro.ponteiro) return this.argumentoVetor(argumento, contexto);
                return this.expressaoSemParenteses(argumento, contexto);
            });
            return `${funcao.nomeC}(${traduzidos.join(', ')})`;
        }

        if (nome === 'tamanho') {
            if (argumentos.length !== 1 || classe(argumentos[0]) !== 'Variavel') {
                throw this.erro('tamanho() espera uma variável do tipo vetor.', no);
            }
            const simbolo = this.resolverSimbolo(argumentos[0].simbolo.lexema, contexto);
            if (simbolo?.tamanho === undefined) {
                throw this.erro('tamanho() só é suportado para vetores de tamanho conhecido.', no);
            }
            return String(simbolo.tamanho);
        }

        const global = FUNCOES_GLOBAIS[nome];
        if (global) return this.chamadaIntrinseca(nome, global, argumentos, contexto, no);

        throw this.erro(`Função '${nome}' não é suportada em delegua-c-jogos.`, no);
    }

    private argumentoVetor(argumento: any, contexto: Contexto): string {
        if (classe(argumento) !== 'Variavel') {
            throw this.erro('Parâmetros vetor recebem apenas variáveis do tipo vetor.', argumento);
        }
        const simbolo = this.resolverSimbolo(argumento.simbolo.lexema, contexto);
        if (!simbolo || (simbolo.tamanho === undefined && !simbolo.ponteiro)) {
            throw this.erro(`'${argumento.simbolo.lexema}' não é um vetor.`, argumento);
        }
        return simbolo.nomeC;
    }

    private chamadaIntrinseca(
        nome: string,
        intrinseca: FuncaoIntrinseca,
        argumentos: any[],
        contexto: Contexto,
        no: any
    ): string {
        if (argumentos.length !== intrinseca.argumentos.length) {
            throw this.erro(
                `'${nome}' espera ${intrinseca.argumentos.length} argumento(s), recebeu ${argumentos.length}.`,
                no
            );
        }
        const traduzidos = argumentos.map((argumento, indice) => {
            if (intrinseca.argumentos[indice] === 'texto') {
                if (classe(argumento) !== 'Literal' || typeof argumento.valor !== 'string') {
                    throw this.erro(`O argumento ${indice + 1} de '${nome}' deve ser um texto literal.`, no);
                }
                return literalTextoC(argumento.valor);
            }
            return this.expressaoSemParenteses(argumento, contexto);
        });
        return `${intrinseca.nomeC}(${traduzidos.join(', ')})`;
    }
}
