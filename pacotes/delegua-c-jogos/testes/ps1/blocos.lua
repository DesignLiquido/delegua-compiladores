-- Teste de fumaça do PS-EXE do Blocos, no PCSX-Redux com OpenBIOS (sem BIOS da Sony):
--
--   xvfb-run -a pcsx-redux -no-ui -run -softgpu -noupdate \
--       -bios <pcsx-redux>/usr/share/pcsx-redux/resources/openbios.bin \
--       -loadexe blocos.ps-exe -dofile blocos.lua
--
-- Aperta START, move a peça para a esquerda, derruba com O e confere pixels da tela.
-- Tela de 256 x 240 com 8 linhas de margem: a célula (x, y) ocupa os pixels
-- 8x..8x+7, 8 + 8y..8 + 8y+7. Imprime "RESULTADO SUCESSO" ou "RESULTADO FALHA: ..."
-- e sai com código 0 ou 1.

local bit = require("bit")
local BOTAO = PCSX.CONSTS.PAD.BUTTON
local controle = PCSX.SIO0.slots[1].pads[1]

local quadro = 0
local falhas = {}
local pixels, largura

local cor

-- Com a variável de ambiente DJ_CAPTURAS, grava cada captura como PPM nesse diretório.
local diretorio_capturas = os.getenv("DJ_CAPTURAS")
local function gravar_captura(altura)
    if not diretorio_capturas then return end
    local arquivo = io.open(string.format("%s/quadro-%04d.ppm", diretorio_capturas, quadro), "wb")
    if not arquivo then return end
    arquivo:write(string.format("P6\n%d %d\n255\n", largura, altura))
    local linha = {}
    for y = 0, altura - 1 do
        for x = 0, largura - 1 do
            local r, g, b = cor(x, y)
            linha[x + 1] = string.char(r, g, b)
        end
        arquivo:write(table.concat(linha))
    end
    arquivo:close()
end

local function capturar()
    local tela = PCSX.GPU.takeScreenShot()
    largura = tela.width
    pixels = tostring(tela.data)
    gravar_captura(tela.height)
end

-- Pixels de 16 bits (little endian): R nos bits 0-4, G em 5-9, B em 10-14.
cor = function(x, y)
    local i = (y * largura + x) * 2 + 1
    local v = pixels:byte(i) + pixels:byte(i + 1) * 256
    return bit.band(v, 31) * 8, bit.band(bit.rshift(v, 5), 31) * 8, bit.band(bit.rshift(v, 10), 31) * 8
end

local function centro(cx, cy)
    return cor(cx * 8 + 4, 8 + cy * 8 + 4)
end

local function exigir(condicao, mensagem)
    if not condicao then table.insert(falhas, string.format("quadro %d: %s", quadro, mensagem)) end
end

local function tem_texto(cx1, cx2, cy)
    for x = cx1 * 8, cx2 * 8 + 7 do
        for y = 8 + cy * 8, 8 + cy * 8 + 7 do
            local r, g, b = cor(x, y)
            if r > 200 and g > 200 and b > 200 then return true end
        end
    end
    return false
end

local function eh_fundo_do_campo(r, g, b)
    return b > r + 40 and b > g + 40 and r < 80
end

local function finalizar()
    if #falhas == 0 then
        print("RESULTADO SUCESSO")
        PCSX.quit(0)
    else
        print("RESULTADO FALHA: " .. table.concat(falhas, "; "))
        PCSX.quit(1)
    end
end

-- O ouvinte precisa continuar referenciado: o coletor de lixo o removeria.
ouvinte_quadros = PCSX.Events.createEventListener("GPU::Vsync", function()
    quadro = quadro + 1
    if quadro == 120 then
        capturar()
        exigir(tem_texto(13, 18, 10), "título BLOCOS ausente")
        exigir(tem_texto(9, 22, 14), "APERTE INICIAR ausente")
    elseif quadro == 150 then
        controle.setOverride(BOTAO.START)
    elseif quadro == 156 then
        controle.clearOverride(BOTAO.START)
    elseif quadro == 240 then
        capturar()
        local r, g, b = centro(2, 5)
        exigir(r == g and g == b and r > 30 and r < 120, string.format("borda com cor inesperada %d,%d,%d", r, g, b))
        exigir(eh_fundo_do_campo(centro(5, 20)), "fundo do campo com cor inesperada")
        exigir(tem_texto(15, 20, 5), "PONTOS ausente")
    elseif quadro == 250 then
        controle.setOverride(BOTAO.LEFT)
    elseif quadro == 280 then
        controle.clearOverride(BOTAO.LEFT)
    elseif quadro == 290 then
        controle.setOverride(BOTAO.CIRCLE)
    elseif quadro == 296 then
        controle.clearOverride(BOTAO.CIRCLE)
    elseif quadro == 380 then
        capturar()
        local ocupadas, livres = 0, 0
        for cx = 3, 11 do
            if eh_fundo_do_campo(centro(cx, 22)) then livres = livres + 1 else ocupadas = ocupadas + 1 end
        end
        exigir(livres > 0, "última linha do campo sem fundo: o campo não está na tela")
        exigir(ocupadas > 0, "nenhuma peça na última linha após derrubar")
        exigir(tem_texto(16, 16, 6), "placar não mudou após derrubar")
        finalizar()
    elseif quadro > 600 then
        table.insert(falhas, "tempo esgotado")
        finalizar()
    end
end)
