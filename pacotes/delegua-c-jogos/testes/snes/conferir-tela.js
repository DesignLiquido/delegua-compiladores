#!/usr/bin/env node
/*
 * Confere uma captura de tela (PPM binário, P6) com a tela esperada em texto, no
 * formato do --despejar do hospedeiro: '.' = célula vazia, 0-F = cor da célula,
 * outro caractere = texto.
 *
 * Uso: node conferir-tela.js <captura.ppm> <esperado.txt>
 *
 * A grade é localizada pela borda do campo (cor 3): o primeiro e o último pixel
 * dessa cor dão a escala e a origem. Depois, cada célula é conferida:
 *   - vazia: o centro da célula deve ser preto;
 *   - texto: a célula deve ter pixels claros (a fonte é branca);
 *   - 0-9 e A-F: cor no centro ou texto (no despejo, "79" ou "BLOCOS" também são texto).
 * O emulador converte as cores para 15 bits, então a comparação tem tolerância.
 */
'use strict';

const fs = require('fs');

const PALETA = [
    [0, 0, 0], [255, 255, 255], [136, 136, 136], [68, 68, 68], [224, 64, 64], [240, 144, 48],
    [240, 224, 64], [96, 200, 72], [40, 120, 56], [72, 200, 220], [56, 96, 224], [32, 40, 104],
    [168, 88, 216], [232, 120, 184], [144, 96, 56], [232, 208, 168],
];
const TOLERANCIA = 16;
const COR_BORDA = 3;

function lerPpm(conteudo) {
    // Cabeçalho: P6 <largura> <altura> <maximo>, separados por espaços, e um espaço antes dos pixels.
    const campos = [];
    let posicao = 0;
    while (campos.length < 4) {
        while (/\s/.test(String.fromCharCode(conteudo[posicao]))) posicao++;
        if (conteudo[posicao] === 0x23) {
            while (conteudo[posicao] !== 0x0a) posicao++;
            continue;
        }
        let inicio = posicao;
        while (!/\s/.test(String.fromCharCode(conteudo[posicao]))) posicao++;
        campos.push(conteudo.toString('ascii', inicio, posicao));
    }
    if (campos[0] !== 'P6' || campos[3] !== '255') throw new Error('Esperado PPM P6 com máximo 255.');
    return { largura: Number(campos[1]), altura: Number(campos[2]), pixels: conteudo.subarray(posicao + 1) };
}

function parecida(pixel, cor) {
    return pixel.every((valor, i) => Math.abs(valor - cor[i]) <= TOLERANCIA);
}

function conferirTela(ppm, esperado) {
    const imagem = lerPpm(ppm);
    const pixel = (x, y) => {
        const i = (y * imagem.largura + x) * 3;
        return [imagem.pixels[i], imagem.pixels[i + 1], imagem.pixels[i + 2]];
    };
    const linhas = esperado.replace(/\r/g, '').split('\n').filter((linha) => linha.length > 0 && !linha.startsWith('quadros='));

    // Primeira e última célula da borda na tela esperada.
    const digitoBorda = COR_BORDA.toString(16).toUpperCase();
    let celulaMin = null;
    let celulaMax = null;
    linhas.forEach((linha, y) => {
        [...linha].forEach((c, x) => {
            if (c !== digitoBorda) return;
            if (!celulaMin) celulaMin = { x, y };
            celulaMax = { x, y };
        });
    });
    if (!celulaMin) throw new Error('A tela esperada não tem a borda (cor 3) para localizar a grade.');

    // Mesmos extremos na captura. Só contam pixels num bloco 4 x 4 da cor da borda: a borda
    // tem pelo menos uma célula (8 pixels) de espessura, e assim pixels soltos da interface
    // do emulador (texto suavizado) não atrapalham.
    const borda = (x, y) => parecida(pixel(x, y), PALETA[COR_BORDA]);
    const blocoBorda = (x, y) => {
        for (let dy = 0; dy < 4; dy++) for (let dx = 0; dx < 4; dx++) if (!borda(x + dx, y + dy)) return false;
        return true;
    };
    let minX = Infinity, minY = Infinity, maxX = -1, maxY = -1;
    for (let y = 0; y + 3 < imagem.altura; y++) {
        for (let x = 0; x + 3 < imagem.largura; x++) {
            if (!blocoBorda(x, y)) continue;
            minX = Math.min(minX, x);
            minY = Math.min(minY, y);
            maxX = Math.max(maxX, x + 3);
            maxY = Math.max(maxY, y + 3);
        }
    }
    if (maxX < 0) throw new Error('A borda do campo (cor 3) não aparece na captura.');
    // Escalas separadas: o emulador pode corrigir a proporção dos pixels (8:7 no Super Nintendo).
    const largura = (maxX - minX + 1) / (celulaMax.x - celulaMin.x + 1);
    const altura = (maxY - minY + 1) / (celulaMax.y - celulaMin.y + 1);
    if (largura < 1 || altura < 1) throw new Error('Grade pequena demais na captura.');
    const origemX = minX - celulaMin.x * largura;
    const origemY = minY - celulaMin.y * altura;

    const diferencas = [];
    linhas.forEach((linha, y) => {
        [...linha].forEach((c, x) => {
            const x0 = origemX + x * largura;
            const y0 = origemY + y * altura;
            if (x0 < 0 || y0 < 0 || x0 + largura > imagem.largura || y0 + altura > imagem.altura) {
                diferencas.push(`célula (${x}, ${y}) fora da captura`);
                return;
            }
            const temTexto = () => {
                for (let dy = 0; dy < Math.floor(altura); dy++) {
                    for (let dx = 0; dx < Math.floor(largura); dx++) {
                        if (pixel(Math.floor(x0 + dx), Math.floor(y0 + dy)).every((valor) => valor > 200)) return true;
                    }
                }
                return false;
            };
            if (c === '.') {
                const centro = pixel(Math.floor(x0 + largura / 2), Math.floor(y0 + altura / 2));
                if (!parecida(centro, PALETA[0])) {
                    diferencas.push(`célula (${x}, ${y}): esperada vazia, encontrado rgb(${centro.join(', ')})`);
                }
                return;
            }
            // No despejo, 0-9 e A-F tanto podem ser uma cor quanto texto ("79", "BLOCOS"):
            // aceita a cor no centro ou pixels claros de texto.
            if (/^[0-9A-F]$/.test(c)) {
                const cor = parseInt(c, 16);
                const centro = pixel(Math.floor(x0 + largura / 2), Math.floor(y0 + altura / 2));
                if (!parecida(centro, PALETA[cor]) && !temTexto()) {
                    diferencas.push(`célula (${x}, ${y}): esperada cor ${cor} ou texto '${c}', encontrado rgb(${centro.join(', ')})`);
                }
                return;
            }
            if (!temTexto()) diferencas.push(`célula (${x}, ${y}): esperado o texto '${c}', sem pixels claros`);
        });
    });
    return { escala: [largura, altura], origem: [origemX, origemY], diferencas };
}

module.exports = { conferirTela, lerPpm };

if (require.main === module) {
    const [arquivoPpm, arquivoEsperado] = process.argv.slice(2);
    if (!arquivoPpm || !arquivoEsperado) {
        console.error('Uso: node conferir-tela.js <captura.ppm> <esperado.txt>');
        process.exit(2);
    }
    const resultado = conferirTela(fs.readFileSync(arquivoPpm), fs.readFileSync(arquivoEsperado, 'utf-8'));
    console.log(`Grade: células de ${resultado.escala.join(' x ')} pixels, origem (${resultado.origem.join(', ')}).`);
    if (resultado.diferencas.length) {
        console.log(`${resultado.diferencas.length} diferença(s):`);
        for (const diferenca of resultado.diferencas.slice(0, 40)) console.log(`  ${diferenca}`);
        process.exit(1);
    }
    console.log('TELA CONFERE');
}
