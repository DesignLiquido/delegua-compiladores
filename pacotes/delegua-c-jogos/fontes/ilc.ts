#!/usr/bin/env node
import * as path from 'path';
import * as fs from 'fs';

import { CompiladorCJogos } from './compilador-c-jogos';
import { AlvoJogos, OpcoesCompilacao } from './interfaces';

const CORES = {
    reset: '\x1b[0m',
    verde: '\x1b[32m',
    amarelo: '\x1b[33m',
    ciano: '\x1b[36m',
    vermelho: '\x1b[31m',
    negrito: '\x1b[1m',
};

const ALVOS: AlvoJogos[] = ['hospedeiro', 'c'];

function exibirAjuda() {
    console.log(`${CORES.negrito}delegua-c-jogos${CORES.reset}: Delégua → C → jogos\n`);
    console.log(`${CORES.amarelo}Uso:${CORES.reset}`);
    console.log('  npx delegua-c-jogos <arquivo.delegua> [opções]\n');
    console.log(`${CORES.amarelo}Opções:${CORES.reset}`);
    console.log('  --alvo <hospedeiro|c>   hospedeiro: executável para este sistema (padrão)');
    console.log('                          c: só gera o projeto C, para compilar com o SDK de um console');
    console.log('  -o <nome>               Nome do executável de saída');
    console.log('  --diretorio-c <dir>     Onde gravar o projeto C (padrão: <nome>-c ao lado da entrada)');
    console.log('  --cc <compilador>       Compilador C do alvo hospedeiro (padrão: $CC, gcc, clang, cc)');
    console.log('  --manter-temporarios    Mantém o projeto C gerado ao compilar para o hospedeiro');
}

function lerArgumentos(argumentos: string[]): OpcoesCompilacao | string {
    let arquivoEntrada: string | undefined;
    const opcoes: Partial<OpcoesCompilacao> = {};

    for (let i = 0; i < argumentos.length; i++) {
        const argumento = argumentos[i];
        const proximo = () => {
            if (i + 1 >= argumentos.length) throw new Error(`Faltou o valor de ${argumento}.`);
            return argumentos[++i];
        };
        switch (argumento) {
            case '--alvo': {
                const alvo = proximo() as AlvoJogos;
                if (!ALVOS.includes(alvo)) return `Alvo '${alvo}' desconhecido. Alvos: ${ALVOS.join(', ')}.`;
                opcoes.alvo = alvo;
                break;
            }
            case '-o':
                opcoes.nomeSaida = proximo();
                break;
            case '--diretorio-c':
                opcoes.diretorioC = path.resolve(proximo());
                break;
            case '--cc':
                opcoes.compiladorC = proximo();
                break;
            case '--manter-temporarios':
                opcoes.manterTemporarios = true;
                break;
            default:
                if (argumento.startsWith('-')) return `Opção desconhecida: ${argumento}`;
                if (arquivoEntrada) return 'Informe apenas um arquivo de entrada.';
                arquivoEntrada = path.resolve(argumento);
        }
    }

    if (!arquivoEntrada) return 'Informe o arquivo .delegua de entrada.';
    if (!fs.existsSync(arquivoEntrada)) return `Arquivo não encontrado: ${arquivoEntrada}`;
    return { ...opcoes, arquivoEntrada };
}

async function principal() {
    const argumentos = process.argv.slice(2);
    if (argumentos.length === 0 || argumentos.includes('--ajuda') || argumentos.includes('-h')) {
        exibirAjuda();
        process.exit(argumentos.length === 0 ? 1 : 0);
    }

    let opcoes: OpcoesCompilacao | string;
    try {
        opcoes = lerArgumentos(argumentos);
    } catch (erro: any) {
        opcoes = erro.message;
    }
    if (typeof opcoes === 'string') {
        console.error(`${CORES.vermelho}✗ ${opcoes}${CORES.reset}\n`);
        exibirAjuda();
        process.exit(1);
    }

    const resultado = await new CompiladorCJogos().compilar(opcoes);
    if (!resultado.sucesso) {
        console.error(`${CORES.vermelho}✗ Falha na compilação:${CORES.reset}\n${resultado.erro}`);
        process.exit(1);
    }
    if (resultado.caminhoBinario) {
        console.log(`${CORES.verde}✓ Executável: ${resultado.caminhoBinario}${CORES.reset}`);
    }
    if (resultado.diretorioC) {
        console.log(`${CORES.verde}✓ Projeto C: ${resultado.diretorioC}${CORES.reset}`);
    }
}

principal();
