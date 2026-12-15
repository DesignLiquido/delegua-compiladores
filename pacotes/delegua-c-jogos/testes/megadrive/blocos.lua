-- Teste de fumaça da ROM de Mega Drive do Blocos, no MAME:
--
--   mame genesis -cart blocos.bin -video none -sound none -nothrottle -skip_gameinfo \
--        -seconds_to_run 60 -autoboot_script blocos.lua -snapshot_directory capturas
--
-- Aperta START, move a peça para a esquerda, derruba com B e confere pixels da tela
-- (tela de 256 x 224; célula (x, y) ocupa os pixels 8x..8x+7, 8y..8y+7).
-- Imprime "RESULTADO SUCESSO" ou "RESULTADO FALHA: ..." e grava capturas em PNG.

local quadro = 0
local falhas = {}
local campos = {}
local tela

local function cor(x, y)
    local p = tela:pixel(x, y)
    return (p >> 16) & 0xff, (p >> 8) & 0xff, p & 0xff
end

local function centro(cx, cy)
    return cor(cx * 8 + 4, cy * 8 + 4)
end

local function exigir(condicao, mensagem)
    if not condicao then table.insert(falhas, string.format("quadro %d: %s", quadro, mensagem)) end
end

-- Há algum pixel branco (texto) entre as células (cx1, cy) e (cx2, cy)?
local function tem_texto(cx1, cx2, cy)
    for x = cx1 * 8, cx2 * 8 + 7 do
        for y = cy * 8, cy * 8 + 7 do
            local r, g, b = cor(x, y)
            if r > 200 and g > 200 and b > 200 then return true end
        end
    end
    return false
end

local function eh_fundo_do_campo(r, g, b)
    return b > r + 40 and b > g + 40 and r < 80
end

local function segurar(nome, valor)
    local campo = campos[nome]
    if campo then campo:set_value(valor) else table.insert(falhas, "controle sem o campo " .. nome) end
end

local function iniciar()
    for _, s in pairs(manager.machine.screens) do tela = s end
    for _, porta in pairs(manager.machine.ioport.ports) do
        for nome, campo in pairs(porta.fields) do campos[nome] = campo end
    end
end

local function finalizar()
    if #falhas == 0 then
        print("RESULTADO SUCESSO")
    else
        print("RESULTADO FALHA: " .. table.concat(falhas, "; "))
    end
    manager.machine:exit()
end

-- MAME novo: add_machine_frame_notifier devolve uma assinatura, que precisa continuar
-- referenciada (senão o coletor de lixo a cancela). MAME antigo: register_frame_done.
local registrar = emu.add_machine_frame_notifier or emu.register_frame_done
assinatura_quadros = registrar(function()
    quadro = quadro + 1
    if quadro == 1 then
        iniciar()
    elseif quadro == 90 then
        manager.machine.video:snapshot()
        exigir(tem_texto(13, 18, 10), "título BLOCOS ausente")
        exigir(tem_texto(9, 22, 14), "APERTE INICIAR ausente")
    elseif quadro == 120 then
        segurar("P1 Start", 1)
    elseif quadro == 126 then
        segurar("P1 Start", 0)
    elseif quadro == 200 then
        manager.machine.video:snapshot()
        local r, g, b = centro(2, 5)
        exigir(r == g and g == b and r > 30 and r < 120, string.format("borda com cor inesperada %d,%d,%d", r, g, b))
        exigir(eh_fundo_do_campo(centro(5, 20)), "fundo do campo com cor inesperada")
        exigir(tem_texto(15, 20, 5), "PONTOS ausente")
        exigir(tem_texto(15, 21, 14), "PROXIMA ausente")
    elseif quadro == 210 then
        segurar("P1 Left", 1)
    elseif quadro == 240 then
        segurar("P1 Left", 0)
    elseif quadro == 250 then
        segurar("P1 B", 1)
    elseif quadro == 256 then
        segurar("P1 B", 0)
    elseif quadro == 330 then
        manager.machine.video:snapshot()
        -- A peça derrubada ocupa ao menos uma célula da última linha do campo (y = 22).
        local ocupadas, livres = 0, 0
        for cx = 3, 11 do
            if eh_fundo_do_campo(centro(cx, 22)) then livres = livres + 1 else ocupadas = ocupadas + 1 end
        end
        exigir(livres > 0, "última linha do campo sem fundo: o campo não está na tela")
        exigir(ocupadas > 0, "nenhuma peça na última linha após derrubar")
        -- Derrubar dá pontos: o placar deixa de ser "0" (passa a ter mais de um dígito ou outro dígito).
        exigir(tem_texto(16, 16, 6), "placar não mudou após derrubar")
        finalizar()
    end
end, "teste-blocos")
