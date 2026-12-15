import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { AvaliadorSintatico, Lexador } from '@designliquido/delegua';

import { compilarHospedeiro, gravarProjetoC } from './alvos/alvo-hospedeiro';
import { gerarRoteiroEmbutido } from './alvos/comum';
import {
    construirRomMegaDrive,
    gravarProjetoMegaDrive,
    MENSAGEM_AJUDA_SGDK,
    resolverModoSgdk,
} from './alvos/alvo-megadrive';
import {
    construirExecutavelPs1,
    gravarProjetoPs1,
    MENSAGEM_AJUDA_PSN00BSDK,
    resolverModoPsn00bsdk,
} from './alvos/alvo-ps1';
import {
    construirRomN64,
    gravarProjetoN64,
    MENSAGEM_AJUDA_LIBDRAGON,
    resolverModoLibdragon,
} from './alvos/alvo-n64';
import { construirElfPs2, gravarProjetoPs2, MENSAGEM_AJUDA_PS2SDK, resolverModoPs2sdk } from './alvos/alvo-ps2';
import { construirPbpPsp, gravarProjetoPsp, MENSAGEM_AJUDA_PSPSDK, resolverModoPspsdk } from './alvos/alvo-psp';
import { construirRomSnes, gravarProjetoSnes, MENSAGEM_AJUDA_PVSNESLIB, resolverModoPvsneslib } from './alvos/alvo-snes';
import { OpcoesCompilacao, ResultadoCompilacao } from './interfaces';
import { TradutorC } from './tradutor-c';
import { encontrarCompiladorC, MENSAGEM_AJUDA_COMPILADOR_C } from './verificador-toolchain';

export { DIRETORIO_TEMPO_EXECUCAO, gerarRoteiroEmbutido } from './alvos/comum';
export { compilarHospedeiro, gravarProjetoC } from './alvos/alvo-hospedeiro';

/** Analisa e traduz código Delégua para C. Lança erro com todas as mensagens se houver problemas. */
export async function traduzirParaC(codigo: string, nomeArquivo = 'programa.delegua'): Promise<string> {
    const resultadoLexador = new Lexador().mapear(codigo.split('\n'), -1);
    if (resultadoLexador.erros?.length) {
        throw new Error(`Erros léxicos:\n${resultadoLexador.erros.map((e: any) => String(e?.message ?? e)).join('\n')}`);
    }
    const resultadoSintatico = await new AvaliadorSintatico().analisar(resultadoLexador, -1);
    if (resultadoSintatico.erros?.length) {
        throw new Error(
            `Erros sintáticos:\n${resultadoSintatico.erros.map((e: any) => String(e?.message ?? e)).join('\n')}`
        );
    }
    return new TradutorC().traduzir(resultadoSintatico.declaracoes, nomeArquivo);
}

function nomeBaseC(arquivoEntrada: string): string {
    const nome = path.basename(arquivoEntrada, path.extname(arquivoEntrada));
    return nome.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9_-]/g, '_') || 'jogo';
}

function mensagemDeErro(erro: any): string {
    return erro?.stderr?.toString().trim() || erro?.stdout?.toString().trim() || erro?.message || String(erro);
}

export class CompiladorCJogos {
    async compilar(opcoes: OpcoesCompilacao): Promise<ResultadoCompilacao> {
        const alvo = opcoes.alvo ?? 'hospedeiro';
        const nomeBase = nomeBaseC(opcoes.arquivoEntrada);
        const diretorioEntrada = path.dirname(opcoes.arquivoEntrada);

        let codigoC: string;
        try {
            const codigo = fs.readFileSync(opcoes.arquivoEntrada, 'utf-8');
            codigoC = await traduzirParaC(codigo, path.basename(opcoes.arquivoEntrada));
        } catch (erro: any) {
            return { sucesso: false, erro: erro?.message ?? String(erro) };
        }

        switch (alvo) {
            case 'c': {
                const diretorioC = opcoes.diretorioC ?? path.join(diretorioEntrada, `${nomeBase}-c`);
                gravarProjetoC(diretorioC, nomeBase, codigoC);
                return { sucesso: true, diretorioC };
            }
            case 'megadrive':
                return this.compilarMegaDrive(opcoes, nomeBase, diretorioEntrada, codigoC);
            case 'ps1':
                return this.compilarPs1(opcoes, nomeBase, diretorioEntrada, codigoC);
            case 'n64':
                return this.compilarN64(opcoes, nomeBase, diretorioEntrada, codigoC);
            case 'ps2':
                return this.compilarPs2(opcoes, nomeBase, diretorioEntrada, codigoC);
            case 'psp':
                return this.compilarPsp(opcoes, nomeBase, diretorioEntrada, codigoC);
            case 'snes':
                return this.compilarSnes(opcoes, nomeBase, diretorioEntrada, codigoC);
            default:
                return this.compilarHospedeiro(opcoes, nomeBase, diretorioEntrada, codigoC);
        }
    }

    private compilarHospedeiro(
        opcoes: OpcoesCompilacao,
        nomeBase: string,
        diretorioEntrada: string,
        codigoC: string
    ): ResultadoCompilacao {
        const compilador = encontrarCompiladorC(opcoes.compiladorC);
        if (!compilador) {
            return { sucesso: false, erro: MENSAGEM_AJUDA_COMPILADOR_C };
        }

        const manter = !!opcoes.manterTemporarios || !!opcoes.diretorioC;
        const diretorioC = manter
            ? (opcoes.diretorioC ?? path.join(diretorioEntrada, `${nomeBase}-c`))
            : fs.mkdtempSync(path.join(os.tmpdir(), 'delegua-c-jogos-'));
        const sufixo = process.platform === 'win32' ? '.exe' : '';
        const caminhoBinario = path.join(diretorioEntrada, (opcoes.nomeSaida ?? nomeBase) + sufixo);

        try {
            gravarProjetoC(diretorioC, nomeBase, codigoC);
            compilarHospedeiro(compilador, diretorioC, nomeBase, caminhoBinario);
            return { sucesso: true, caminhoBinario, diretorioC: manter ? diretorioC : undefined };
        } catch (erro: any) {
            return { sucesso: false, erro: mensagemDeErro(erro) };
        } finally {
            if (!manter) fs.rmSync(diretorioC, { recursive: true, force: true });
        }
    }

    private compilarMegaDrive(
        opcoes: OpcoesCompilacao,
        nomeBase: string,
        diretorioEntrada: string,
        codigoC: string
    ): ResultadoCompilacao {
        const diretorioProjeto = opcoes.diretorioC ?? path.join(diretorioEntrada, `${nomeBase}-megadrive`);
        gravarProjetoMegaDrive(diretorioProjeto, nomeBase, codigoC);
        if (opcoes.semRom) {
            return { sucesso: true, diretorioC: diretorioProjeto };
        }

        const modo = resolverModoSgdk(opcoes.sdk);
        if (!modo) {
            return { sucesso: false, diretorioC: diretorioProjeto, erro: MENSAGEM_AJUDA_SGDK };
        }

        try {
            const rom = construirRomMegaDrive(diretorioProjeto, modo);
            const caminhoRom = path.join(diretorioEntrada, `${opcoes.nomeSaida ?? nomeBase}.bin`);
            fs.copyFileSync(rom, caminhoRom);
            return { sucesso: true, caminhoBinario: caminhoRom, diretorioC: diretorioProjeto };
        } catch (erro: any) {
            return { sucesso: false, diretorioC: diretorioProjeto, erro: mensagemDeErro(erro) };
        }
    }

    private compilarPs1(
        opcoes: OpcoesCompilacao,
        nomeBase: string,
        diretorioEntrada: string,
        codigoC: string
    ): ResultadoCompilacao {
        const diretorioProjeto = opcoes.diretorioC ?? path.join(diretorioEntrada, `${nomeBase}-ps1`);
        gravarProjetoPs1(diretorioProjeto, nomeBase, codigoC);
        if (opcoes.semRom) {
            return { sucesso: true, diretorioC: diretorioProjeto };
        }

        const modo = resolverModoPsn00bsdk(opcoes.sdk);
        if (!modo) {
            return { sucesso: false, diretorioC: diretorioProjeto, erro: MENSAGEM_AJUDA_PSN00BSDK };
        }

        try {
            const executavel = construirExecutavelPs1(diretorioProjeto, modo);
            const destino = path.join(diretorioEntrada, `${opcoes.nomeSaida ?? nomeBase}.ps-exe`);
            fs.copyFileSync(executavel, destino);
            return { sucesso: true, caminhoBinario: destino, diretorioC: diretorioProjeto };
        } catch (erro: any) {
            return { sucesso: false, diretorioC: diretorioProjeto, erro: mensagemDeErro(erro) };
        }
    }

    private compilarN64(
        opcoes: OpcoesCompilacao,
        nomeBase: string,
        diretorioEntrada: string,
        codigoC: string
    ): ResultadoCompilacao {
        const diretorioProjeto = opcoes.diretorioC ?? path.join(diretorioEntrada, `${nomeBase}-n64`);
        gravarProjetoN64(diretorioProjeto, nomeBase, codigoC);
        const argumentosMake = this.gravarRoteiro(opcoes, diretorioProjeto);
        if (typeof argumentosMake === 'string') {
            return { sucesso: false, diretorioC: diretorioProjeto, erro: argumentosMake };
        }
        if (opcoes.semRom) {
            return { sucesso: true, diretorioC: diretorioProjeto };
        }

        const modo = resolverModoLibdragon(opcoes.sdk);
        if (!modo) {
            return { sucesso: false, diretorioC: diretorioProjeto, erro: MENSAGEM_AJUDA_LIBDRAGON };
        }

        try {
            const rom = construirRomN64(diretorioProjeto, modo, argumentosMake);
            const destino = path.join(diretorioEntrada, `${opcoes.nomeSaida ?? nomeBase}.z64`);
            fs.copyFileSync(rom, destino);
            return { sucesso: true, caminhoBinario: destino, diretorioC: diretorioProjeto };
        } catch (erro: any) {
            return { sucesso: false, diretorioC: diretorioProjeto, erro: mensagemDeErro(erro) };
        }
    }

    private compilarPs2(
        opcoes: OpcoesCompilacao,
        nomeBase: string,
        diretorioEntrada: string,
        codigoC: string
    ): ResultadoCompilacao {
        const diretorioProjeto = opcoes.diretorioC ?? path.join(diretorioEntrada, `${nomeBase}-ps2`);
        gravarProjetoPs2(diretorioProjeto, nomeBase, codigoC);
        const argumentosMake = this.gravarRoteiro(opcoes, diretorioProjeto);
        if (typeof argumentosMake === 'string') {
            return { sucesso: false, diretorioC: diretorioProjeto, erro: argumentosMake };
        }
        if (opcoes.semRom) {
            return { sucesso: true, diretorioC: diretorioProjeto };
        }

        const modo = resolverModoPs2sdk(opcoes.sdk);
        if (!modo) {
            return { sucesso: false, diretorioC: diretorioProjeto, erro: MENSAGEM_AJUDA_PS2SDK };
        }

        try {
            const elf = construirElfPs2(diretorioProjeto, modo, argumentosMake);
            const destino = path.join(diretorioEntrada, `${opcoes.nomeSaida ?? nomeBase}.elf`);
            fs.copyFileSync(elf, destino);
            return { sucesso: true, caminhoBinario: destino, diretorioC: diretorioProjeto };
        } catch (erro: any) {
            return { sucesso: false, diretorioC: diretorioProjeto, erro: mensagemDeErro(erro) };
        }
    }

    private compilarPsp(
        opcoes: OpcoesCompilacao,
        nomeBase: string,
        diretorioEntrada: string,
        codigoC: string
    ): ResultadoCompilacao {
        const diretorioProjeto = opcoes.diretorioC ?? path.join(diretorioEntrada, `${nomeBase}-psp`);
        gravarProjetoPsp(diretorioProjeto, nomeBase, codigoC);
        const argumentosMake = this.gravarRoteiro(opcoes, diretorioProjeto);
        if (typeof argumentosMake === 'string') {
            return { sucesso: false, diretorioC: diretorioProjeto, erro: argumentosMake };
        }
        if (opcoes.semRom) {
            return { sucesso: true, diretorioC: diretorioProjeto };
        }

        const modo = resolverModoPspsdk(opcoes.sdk);
        if (!modo) {
            return { sucesso: false, diretorioC: diretorioProjeto, erro: MENSAGEM_AJUDA_PSPSDK };
        }

        try {
            const pbp = construirPbpPsp(diretorioProjeto, modo, argumentosMake);
            const destino = path.join(diretorioEntrada, `${opcoes.nomeSaida ?? nomeBase}.pbp`);
            fs.copyFileSync(pbp, destino);
            return { sucesso: true, caminhoBinario: destino, diretorioC: diretorioProjeto };
        } catch (erro: any) {
            return { sucesso: false, diretorioC: diretorioProjeto, erro: mensagemDeErro(erro) };
        }
    }

    private compilarSnes(
        opcoes: OpcoesCompilacao,
        nomeBase: string,
        diretorioEntrada: string,
        codigoC: string
    ): ResultadoCompilacao {
        const diretorioProjeto = opcoes.diretorioC ?? path.join(diretorioEntrada, `${nomeBase}-snes`);
        gravarProjetoSnes(diretorioProjeto, nomeBase, codigoC);
        const argumentosMake = this.gravarRoteiro(opcoes, diretorioProjeto);
        if (typeof argumentosMake === 'string') {
            return { sucesso: false, diretorioC: diretorioProjeto, erro: argumentosMake };
        }
        if (opcoes.semRom) {
            return { sucesso: true, diretorioC: diretorioProjeto };
        }

        const modo = resolverModoPvsneslib(opcoes.sdk);
        if (!modo) {
            return { sucesso: false, diretorioC: diretorioProjeto, erro: MENSAGEM_AJUDA_PVSNESLIB };
        }

        try {
            const rom = construirRomSnes(diretorioProjeto, modo, argumentosMake);
            const destino = path.join(diretorioEntrada, `${opcoes.nomeSaida ?? nomeBase}.sfc`);
            fs.copyFileSync(rom, destino);
            return { sucesso: true, caminhoBinario: destino, diretorioC: diretorioProjeto };
        } catch (erro: any) {
            return { sucesso: false, diretorioC: diretorioProjeto, erro: mensagemDeErro(erro) };
        }
    }

    /**
     * Alvos com roteiro embutido (n64, ps2, snes): grava `src/roteiro.h` e retorna os argumentos
     * do make, ou a mensagem de erro.
     */
    private gravarRoteiro(opcoes: OpcoesCompilacao, diretorioProjeto: string): string[] | string {
        if (!opcoes.roteiro) return [];
        try {
            const roteiro = fs.readFileSync(opcoes.roteiro, 'utf-8');
            fs.writeFileSync(path.join(diretorioProjeto, 'src', 'roteiro.h'), gerarRoteiroEmbutido(roteiro), 'utf-8');
            return ['ROTEIRO=1'];
        } catch (erro: any) {
            return mensagemDeErro(erro);
        }
    }
}
