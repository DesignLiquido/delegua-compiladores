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

const ALVOS: AlvoJogos[] = ['hospedeiro', 'megadrive', 'snes', 'ps1', 'n64', 'ps2', 'psp', 'c'];

function exibirAjuda() {
    console.log(`${CORES.negrito}delegua-c-jogos${CORES.reset}: Delégua → C → jogos\n`);
    console.log(`${CORES.amarelo}Uso:${CORES.reset}`);
    console.log('  npx delegua-c-jogos <arquivo.delegua> [opções]\n');
    console.log(`${CORES.amarelo}Opções:${CORES.reset}`);
    console.log('  --alvo <alvo>           hospedeiro: executável para este sistema (padrão)');
    console.log('                          megadrive: ROM de Mega Drive via SGDK (local ou Docker)');
    console.log('                          snes: ROM de Super Nintendo via PVSnesLib (local ou Docker)');
    console.log('                          ps1: PS-EXE de PlayStation via PSn00bSDK (local ou Docker)');
    console.log('                          n64: ROM de Nintendo 64 via libdragon (local ou Docker)');
    console.log('                          ps2: ELF de PlayStation 2 via ps2sdk e gsKit (local ou Docker)');
    console.log('                          psp: EBOOT.PBP de PlayStation Portable via pspsdk (local ou Docker)');
    console.log('                          c: só gera o projeto C portável');
    console.log('  -o <nome>               Nome do executável ou da ROM de saída');
    console.log('  --diretorio-c <dir>     Onde gravar o projeto C (padrão: <nome>-c ao lado da entrada)');
    console.log('  --cc <compilador>       Compilador C do alvo hospedeiro (padrão: $CC, gcc, clang, cc)');
    console.log('  --manter-temporarios    Mantém o projeto C gerado ao compilar para o hospedeiro');
    console.log('  --sdk <local|docker>    Consoles: SDK instalado ou Docker (padrão: local se detectado)');
    console.log('  --sem-rom               Consoles: só gera o projeto, sem compilar a ROM');
    console.log('  --roteiro <arquivo>     n64/ps2/psp/snes: embute um roteiro de botões no lugar do controle (testes)');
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
            case '--sdk': {
                const modo = proximo();
                if (modo !== 'local' && modo !== 'docker') return `Modo de SDK '${modo}' desconhecido: use local ou docker.`;
                opcoes.sdk = modo;
                break;
            }
            case '--sem-rom':
                opcoes.semRom = true;
                break;
            case '--roteiro':
                opcoes.roteiro = path.resolve(proximo());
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
        if (resultado.diretorioC) console.error(`  Projeto gerado em: ${resultado.diretorioC}`);
        process.exit(1);
    }
    if (resultado.caminhoBinario) {
        const rotulo = /\.(bin|sfc|ps-exe|z64|elf|pbp)$/.test(resultado.caminhoBinario) ? 'ROM' : 'Executável';
        console.log(`${CORES.verde}✓ ${rotulo}: ${resultado.caminhoBinario}${CORES.reset}`);
    }
    if (resultado.diretorioC) {
        console.log(`${CORES.verde}✓ Projeto C: ${resultado.diretorioC}${CORES.reset}`);
    }
}

principal();
