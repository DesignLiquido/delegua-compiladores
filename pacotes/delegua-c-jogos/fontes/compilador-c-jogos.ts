import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { execFileSync } from 'child_process';
import { AvaliadorSintatico, Lexador } from '@designliquido/delegua';

import { OpcoesCompilacao, ResultadoCompilacao } from './interfaces';
import { TradutorC } from './tradutor-c';
import { encontrarCompiladorC, MENSAGEM_AJUDA_COMPILADOR_C } from './verificador-toolchain';

/** Diretório do tempo de execução C: `tempo-execucao/` na raiz do pacote (vale para `fontes/` e `dist/`). */
export const DIRETORIO_TEMPO_EXECUCAO = path.join(__dirname, '..', 'tempo-execucao');

/** Arquivos do tempo de execução copiados para todo projeto C gerado. */
const TEMPO_EXECUCAO_COMUM = ['dj.h', 'dj_comum.c'];
const TEMPO_EXECUCAO_HOSPEDEIRO = ['dj_hospedeiro.c'];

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

/** Grava o projeto C (código traduzido + tempo de execução) em `diretorio`. Retorna o caminho do .c gerado. */
export function gravarProjetoC(diretorio: string, nomeBase: string, codigoC: string, incluirHospedeiro = true): string {
    fs.mkdirSync(diretorio, { recursive: true });
    const arquivos = incluirHospedeiro ? [...TEMPO_EXECUCAO_COMUM, ...TEMPO_EXECUCAO_HOSPEDEIRO] : TEMPO_EXECUCAO_COMUM;
    for (const arquivo of arquivos) {
        fs.copyFileSync(path.join(DIRETORIO_TEMPO_EXECUCAO, arquivo), path.join(diretorio, arquivo));
    }
    const caminhoC = path.join(diretorio, `${nomeBase}.c`);
    fs.writeFileSync(caminhoC, codigoC, 'utf-8');
    return caminhoC;
}

/** Compila o projeto C para o sistema atual. */
export function compilarHospedeiro(compilador: string, diretorio: string, nomeBase: string, caminhoBinario: string): void {
    execFileSync(
        compilador,
        [
            '-std=c99',
            '-O2',
            '-DDJ_VERIFICAR_INDICES',
            `-I${diretorio}`,
            path.join(diretorio, `${nomeBase}.c`),
            path.join(diretorio, 'dj_comum.c'),
            path.join(diretorio, 'dj_hospedeiro.c'),
            '-o',
            caminhoBinario,
        ],
        { stdio: 'pipe' }
    );
}

function nomeBaseC(arquivoEntrada: string): string {
    const nome = path.basename(arquivoEntrada, path.extname(arquivoEntrada));
    return nome.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9_-]/g, '_') || 'jogo';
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

        if (alvo === 'c') {
            const diretorioC = opcoes.diretorioC ?? path.join(diretorioEntrada, `${nomeBase}-c`);
            gravarProjetoC(diretorioC, nomeBase, codigoC);
            return { sucesso: true, diretorioC };
        }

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
            const mensagem =
                erro?.stderr?.toString().trim() || erro?.stdout?.toString().trim() || erro?.message || String(erro);
            return { sucesso: false, erro: mensagem };
        } finally {
            if (!manter) fs.rmSync(diretorioC, { recursive: true, force: true });
        }
    }
}
