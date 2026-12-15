# `delegua-c-jogos`

Compilador Delégua → C para jogos. O C gerado é portável e usa um tempo de execução pequeno (`tempo-execucao/dj.h`). Com o SDK de cada console, ele vira ROM de Mega Drive, Super Nintendo, PlayStation 1, 2 e Portable (PSP) e Nintendo 64.

**Alvos prontos:**

- **hospedeiro**: executável para Windows, Linux e macOS, com modo interativo no terminal e modo sem janela para testes.
- **megadrive**: ROM de Mega Drive / Genesis via [SGDK](https://github.com/Stephane-D/SGDK).
- **snes**: ROM de Super Nintendo (`.sfc`) via [PVSnesLib](https://github.com/alekmaul/pvsneslib).
- **ps1**: executável de PlayStation (PS-EXE) via [PSn00bSDK](https://github.com/Lameguy64/PSn00bSDK).
- **n64**: ROM de Nintendo 64 (`.z64`) via [libdragon](https://github.com/DragonMinded/libdragon).
- **ps2**: executável de PlayStation 2 (ELF) via [ps2sdk](https://github.com/ps2dev/ps2sdk) e [gsKit](https://github.com/ps2dev/gsKit).
- **psp**: executável de PlayStation Portable (`EBOOT.PBP`) via [pspsdk](https://github.com/pspdev/pspsdk).

**Pipeline:** código Delégua → C (`<nome>.c` + tempo de execução) → compilador C (`gcc`/`clang`) ou SDK do console.

## Pré-requisitos

- [Node.js](https://nodejs.org/pt), pelo menos a versão LTS
- [Yarn](https://yarnpkg.com/)
- Para o alvo hospedeiro, um compilador C: `gcc`, `clang` ou `cc` (ou o indicado em `CC` / `--cc`)
- Para o alvo megadrive, um dos dois:
  - [Docker](https://www.docker.com/). A imagem oficial do SGDK é baixada sozinha.
  - O SGDK instalado, com a variável de ambiente `GDK` apontando para ele.
- Para o alvo snes, um dos dois:
  - Docker. A imagem é construída na primeira vez a partir de [`tempo-execucao/snes/Dockerfile`](tempo-execucao/snes/Dockerfile), que baixa o PVSnesLib 4.8.0 oficial e confere o SHA-256.
  - O PVSnesLib instalado, com `PVSNESLIB_HOME` definida.
- Para o alvo ps1, um dos dois:
  - Docker. A imagem é construída na primeira vez a partir de [`tempo-execucao/ps1/Dockerfile`](tempo-execucao/ps1/Dockerfile), que baixa o PSn00bSDK 0.24 e o GCC oficiais e confere os SHA-256.
  - O PSn00bSDK com o GCC `mipsel-none-elf` e o CMake 3.21+, com `PSN00BSDK_LIBS` definida.
- Para o alvo n64, um dos dois:
  - Docker. A imagem é construída na primeira vez a partir de [`tempo-execucao/n64/Dockerfile`](tempo-execucao/n64/Dockerfile): toolchain MIPS64 pré-compilado do libdragon (SHA-256 conferido) e libdragon compilado a partir de um commit fixo do ramo `trunk`.
  - O libdragon instalado, com `N64_INST` definida.
- Para o alvo ps2, um dos dois:
  - Docker. A imagem é construída na primeira vez a partir de [`tempo-execucao/ps2/Dockerfile`](tempo-execucao/ps2/Dockerfile): a imagem oficial `ghcr.io/ps2dev/ps2dev`, fixada por digest, mais o `make`.
  - O ps2dev instalado (ps2sdk e gsKit), com `PS2SDK` e `GSKIT` definidas.
- Para o alvo psp, um dos dois:
  - Docker. A imagem é construída na primeira vez a partir de [`tempo-execucao/psp/Dockerfile`](tempo-execucao/psp/Dockerfile): a imagem oficial `pspdev/pspdev`, fixada por digest.
  - O pspdev/pspsdk instalado, com `PSPDEV` definida (`psp-config` e `make` no `PATH`).

## Uso

```sh
npx delegua-c-jogos exemplos/blocos/blocos.delegua          # executável para este sistema
npx delegua-c-jogos blocos.delegua --alvo megadrive         # ROM de Mega Drive (blocos.bin)
npx delegua-c-jogos blocos.delegua --alvo snes              # ROM de Super Nintendo (blocos.sfc)
npx delegua-c-jogos blocos.delegua --alvo ps1               # executável de PlayStation (blocos.ps-exe)
npx delegua-c-jogos blocos.delegua --alvo n64               # ROM de Nintendo 64 (blocos.z64)
npx delegua-c-jogos blocos.delegua --alvo ps2               # executável de PlayStation 2 (blocos.elf)
npx delegua-c-jogos blocos.delegua --alvo psp               # executável de PlayStation Portable (blocos.pbp)
npx delegua-c-jogos blocos.delegua --alvo c                 # só o projeto C portável
```

| Opção | Descrição |
|-------|-----------|
| `--alvo <hospedeiro\|megadrive\|snes\|ps1\|n64\|ps2\|psp\|c>` | `hospedeiro` (padrão) compila um executável; `megadrive`, `snes`, `ps1`, `n64`, `ps2` e `psp` compilam para o console; `c` só grava o projeto C portável |
| `-o <nome>` | Nome do executável ou da ROM |
| `--diretorio-c <dir>` | Onde gravar o projeto C (padrão: `<nome>-c` ao lado da entrada) |
| `--cc <compilador>` | Compilador C do alvo hospedeiro |
| `--manter-temporarios` | Mantém o projeto C gerado ao compilar para o hospedeiro |
| `--sdk <local\|docker>` | Consoles: SDK instalado ou Docker. Padrão: `local` se detectado (`GDK` para o SGDK, `PVSNESLIB_HOME` para o PVSnesLib, `PSN00BSDK_LIBS` para o PSn00bSDK, `N64_INST` para o libdragon, `PS2SDK` e `GSKIT` para o ps2sdk, `PSPDEV` para o pspsdk), senão `docker` |
| `--sem-rom` | Consoles: só gera o projeto (`<nome>-megadrive/` com SGDK, `<nome>-snes/` com Makefile do PVSnesLib, `<nome>-ps1/` com CMake do PSn00bSDK, `<nome>-n64/` com Makefile do libdragon, `<nome>-ps2/` com Makefile do ps2sdk, `<nome>-psp/` com Makefile do pspsdk) |
| `--roteiro <arquivo>` | `snes`, `n64`, `ps2` e `psp`: embute no executável um roteiro no formato do hospedeiro, no lugar do controle (para testes; veja abaixo) |

### Executando no hospedeiro

```sh
./blocos                                              # interativo no terminal
./blocos --roteiro roteiro.txt --despejar             # sem janela, entrada roteirizada
./blocos --quadros 60                                 # sem janela, 60 quadros sem entrada
```

Controles no modo interativo: setas ou WASD; `Z`/`J`/espaço = A; `X`/`K` = B; Enter = INICIAR; `Q` sai.

No **roteiro**, cada linha é um quadro, com os botões segurados naquele quadro: `^ v < >` (direções), `a b` (botões), `s` (INICIAR), `.` (nada). Um prefixo `N*` repete a linha N vezes, e `#` começa um comentário. Ao fim do roteiro, o programa imprime `quadros=N hash=XXXXXXXX` (hash da tela). Com `--despejar`, imprime também a tela como texto. O gerador aleatório é determinístico, então o mesmo roteiro dá o mesmo resultado em qualquer sistema e compilador.

### Mega Drive

A ROM usa a tela de 256 × 224: cada célula é um tile de 8 × 8, e a grade de 32 × 28 ocupa a tela inteira.

- **Plano B:** as cores das células.
- **Plano A:** o texto, com a fonte do SGDK.
- **Envio:** o programa desenha em mapas na RAM, e `esperarQuadro()` os manda à VRAM com duas transferências DMA no retraço vertical.

Controle 1: direcional; A e C = `BOTAO_A`; B = `BOTAO_B`; START = `BOTAO_INICIAR`. `escreva` vai para o console de depuração (`kprintf`), visível em emuladores com KMod.

No GitHub Actions, a ROM do Blocos roda no MAME com [`testes/megadrive/blocos.lua`](testes/megadrive/blocos.lua). O roteiro aperta START, move e derruba uma peça, e confere pixels da tela. Para rodar localmente:

```sh
mame genesis -cart blocos.bin -video none -sound none -nothrottle -skip_gameinfo \
     -seconds_to_run 60 -autoboot_script testes/megadrive/blocos.lua
```

### Super Nintendo

A ROM usa o modo 1 com a tela de 256 × 224: a grade de 32 × 28 ocupa a tela inteira.

- **BG1:** o texto, com a fonte e o sistema de texto do PVSnesLib (`consoleDrawText`, paleta 1).
- **BG2:** as cores das células, com 16 tiles de cor sólida na paleta 0.
- **Envio:** o programa desenha em mapas na RAM; `esperarQuadro()` converte as cores no mapa do BG2, que a rotina de VBlank manda à VRAM por DMA, e reescreve só as linhas de texto alteradas.

Controle 1: direcional; A e X = `BOTAO_A`; B e Y = `BOTAO_B`; START = `BOTAO_INICIAR`. `escreva` vai para a porta de depuração do no$sns (`consoleNocashMessage`).

No compilador do PVSnesLib (816-tcc), `int` tem 16 bits e não há tipo de 64 bits: `@i64bits` não compila neste alvo. O C gerado declara as variáveis dos laços antes do `for` (C89), porque o 816-tcc não aceita `for (int i = 0; ...)`.

Com `--roteiro`, a ROM lê os botões de um roteiro embutido, como nos alvos n64 e ps2. O ares não mostra a porta de depuração do no$sns, então no GitHub Actions a tela final do Blocos com [`testes/blocos/roteiro.txt`](testes/blocos/roteiro.txt) é capturada no [ares](https://ares-emu.net/) e conferida célula a célula com [`roteiro.esperado.txt`](testes/blocos/roteiro.esperado.txt) por [`testes/snes/conferir-tela.js`](testes/snes/conferir-tela.js):

```sh
npx delegua-c-jogos blocos.delegua --alvo snes --roteiro testes/blocos/roteiro.txt -o blocos-roteiro
docker build -t delegua-c-jogos/ares-teste testes/ares
docker run --rm -v "$PWD/exemplos/blocos:/rom" -v "$PWD/saida:/saida" \
    delegua-c-jogos/ares-teste /rom/blocos-roteiro.sfc /saida 150 "Super Famicom"
node testes/snes/conferir-tela.js saida/tela.ppm testes/blocos/roteiro.esperado.txt
```

### PlayStation

O executável usa o modo de 256 × 240 (NTSC), com a grade de 32 × 28 centralizada na vertical.

- **Buffers:** dois na VRAM; enquanto um aparece, a GPU desenha o outro.
- **Primitivas:** a cada `esperarQuadro()`, os mapas na RAM viram primitivas: um `TILE` de 8 × 8 por célula colorida e, por cima, o texto com a fonte de depuração do SDK (`FntSort`).

Controle 1: direcional; X e □ = `BOTAO_A`; O e △ = `BOTAO_B`; START = `BOTAO_INICIAR`. `escreva` vai para o TTY (`printf`).

O resultado é um PS-EXE, que emuladores como o DuckStation e o PCSX-Redux carregam direto. Para rodar num console, ainda falta gerar imagem de CD (próxima etapa).

No GitHub Actions, o PS-EXE do Blocos roda no [PCSX-Redux](https://github.com/grumpycoders/pcsx-redux) com o OpenBIOS (BIOS livre que vem com o emulador, sem precisar da BIOS da Sony). O roteiro [`testes/ps1/blocos.lua`](testes/ps1/blocos.lua) faz as mesmas verificações do Mega Drive. Com a variável `DJ_CAPTURAS`, ele também grava as telas em PPM:

```sh
DJ_CAPTURAS=capturas xvfb-run -a pcsx-redux -no-ui -run -softgpu -noupdate \
    -bios <pcsx-redux>/usr/share/pcsx-redux/resources/openbios.bin \
    -loadexe blocos.ps-exe -dofile testes/ps1/blocos.lua
```

### Nintendo 64

A ROM usa o modo de 256 × 240 com 16 bits por pixel e dois buffers, com a grade de 32 × 28 centralizada na vertical.

- **Pintura:** a cada `esperarQuadro()`, a CPU pinta os mapas da RAM no buffer livre (`graphics_draw_box` e a fonte 8 × 8 do libdragon) e o entrega ao VI, que o mostra no próximo retraço.
- **Ritmo:** `display_get()` espera um buffer livre, o que limita o jogo a um quadro por retraço.

Controle 1: direcional ou botões C; A e Z = `BOTAO_A`; B = `BOTAO_B`; START = `BOTAO_INICIAR`. `escreva` vai para `debugf` (ISViewer), mostrado por emuladores como o ares.

Com `--roteiro`, a ROM lê os botões de um roteiro embutido, com a mesma semântica do `--roteiro` do hospedeiro. Ao fim, ela imprime via ISViewer `quadros=N hash=XXXXXXXX` e a tela como texto, que devem ser idênticos aos do hospedeiro. No GitHub Actions, a ROM do Blocos com [`testes/blocos/roteiro.txt`](testes/blocos/roteiro.txt) roda no [ares](https://ares-emu.net/) (sem BIOS) e a saída é comparada com [`roteiro.esperado.txt`](testes/blocos/roteiro.esperado.txt). A imagem do emulador está em [`testes/ares/Dockerfile`](testes/ares/Dockerfile). Para rodar localmente:

```sh
npx delegua-c-jogos blocos.delegua --alvo n64 --roteiro testes/blocos/roteiro.txt -o blocos-roteiro
docker build -t delegua-c-jogos/ares-teste testes/ares
docker run --rm -v "$PWD/exemplos/blocos:/rom" -v "$PWD/saida:/saida" \
    delegua-c-jogos/ares-teste /rom/blocos-roteiro.z64 /saida
```

### PlayStation 2

O executável usa o modo de vídeo padrão do console (NTSC 640 × 448 ou PAL 640 × 512, entrelaçado), com dois buffers.

- **Pintura:** a cada `esperarQuadro()`, a CPU pinta os mapas da RAM numa textura de 256 × 224 (32 bits), com a fonte 8 × 8 da `libdebug` do ps2sdk.
- **Desenho:** o GS desenha a textura como um sprite ampliado 2× e centralizado (gsKit), e troca os buffers no retraço vertical.

Controle 1: direcional; X e □ = `BOTAO_A`; O e △ = `BOTAO_B`; START = `BOTAO_INICIAR`. Os módulos `SIO2MAN` e `PADMAN` vêm da ROM do console. `escreva` vai para a saída padrão do EE (`printf`).

O resultado é um ELF, que emuladores como o PCSX2 e o Play! carregam direto. Para rodar num console, ainda falta gerar imagem de DVD (próxima etapa).

Com `--roteiro`, o executável lê os botões de um roteiro embutido; ao fim, imprime `quadros=N hash=XXXXXXXX` e a tela como texto na saída padrão e termina. No GitHub Actions, o Blocos com [`testes/blocos/roteiro.txt`](testes/blocos/roteiro.txt) roda no AutoTest do [Play!](https://github.com/jpd002/Play-) (BIOS em HLE, sem janela), compilado de um commit fixo por [`testes/ps2/Dockerfile`](testes/ps2/Dockerfile), e a saída é comparada com [`roteiro.esperado.txt`](testes/blocos/roteiro.esperado.txt). O AutoTest roda todos os `.elf` de um diretório e grava a saída de cada um em `<nome>.result`:

```sh
npx delegua-c-jogos blocos.delegua --alvo ps2 --roteiro testes/blocos/roteiro.txt -o blocos-roteiro
mkdir play && cp exemplos/blocos/blocos-roteiro.elf play/
docker build -t delegua-c-jogos/play-autotest testes/ps2
docker run --rm -v "$PWD/play:/testes" delegua-c-jogos/play-autotest /testes
cat play/blocos-roteiro.result
```

### PlayStation Portable (PSP)

O executável usa a resolução nativa do console (480 × 272, 32 bits por pixel) com dois buffers na VRAM.

- **Pintura:** a cada `esperarQuadro()`, a CPU pinta a grade de 32 × 28 células de 8 × 8 pixels (256 × 224) centralizada no buffer livre, com a fonte 8 × 8 da `libpspdebug` do pspsdk, e troca os buffers no retraço vertical (`sceDisplayWaitVblankStart`).

Controle: direcional; X e □ = `BOTAO_A`; O e △ = `BOTAO_B`; START = `BOTAO_INICIAR`. O botão HOME encerra o jogo via callback do kernel. `escreva` vai para a saída padrão (`printf`).

O resultado é um `EBOOT.PBP` (copiado como `<nome>.pbp`), que emuladores como o [PPSSPP](https://www.ppsspp.org/) carregam direto. Para rodar num PSP, copie o arquivo como `PSP/GAME/<nome>/EBOOT.PBP` no Memory Stick.

Com `--roteiro`, o executável lê os botões de um roteiro embutido; ao fim, imprime `quadros=N hash=XXXXXXXX` e a tela como texto na saída padrão e termina.

## A linguagem aceita

O compilador aceita um subconjunto de Delégua que cabe em consoles de 8 a 64 bits sem coletor de lixo:

- **Inteiros de 16 bits por padrão.** Para mudar a largura de uma variável, constante ou função (retorno e parâmetros), use os decoradores `@i8bits`, `@i16bits`, `@i32bits` e `@i64bits`:

  ```delegua
  @i32bits
  var pontos = 0
  ```

  Um valor constante que não cabe na largura é erro de compilação. Estouros em tempo de execução seguem o C: dão a volta.
- **Lógicos** viram inteiros (0 e 1).
- **Vetores de tamanho fixo**, criados com um literal (`[1, 2, 3]`) ou com `jogos.criarVetor(tamanho, valor)`. O tamanho precisa ser constante. `tamanho(v)` é resolvido na compilação. No hospedeiro, um índice fora do vetor interrompe o programa citando a linha Delégua.
- **Constantes** são avaliadas na compilação e viram `#define`.
- **Funções** de nível superior, com recursão. Parâmetros `inteiro[]` recebem vetores.
- **Controle de fluxo:** `se`/`senao se`/`senao`, `enquanto`, `para`, `fazer...enquanto`, `escolha`, `sustar`, `continua`, `retorna`.
- **Operadores:** aritméticos, comparação, `e`/`ou`/`nao`, bits (`& | ^ ~ << >>`), compostos (`+=` etc.), `++`/`--`. `/` e `\` fazem divisão inteira (truncada). `**` só entre constantes.
- **`escreva`** com números e textos literais (saída de depuração; no modo interativo aparece abaixo da tela).

**Não suportado** (com erro e número da linha): textos em variáveis, números reais, dicionários, classes, funções anônimas e aninhadas, `para cada`, `tente`, e importação de outros módulos.

## O módulo `jogos`

```delegua
var jogos = importar('jogos')          // ou: importar tudo como jogos de 'jogos'
                                       // ou: importar { desenharCelula, BOTAO_A } de 'jogos'
```

A tela é uma grade de 32 × 28 células de 8 × 8 pixels (256 × 224, a resolução nativa de Mega Drive e Super Nintendo).

| Membro | Descrição |
|--------|-----------|
| `limparTela()` | Apaga células e textos |
| `desenharCelula(x, y, cor)` | Pinta a célula com a cor 0–15 da paleta |
| `desenharTexto(x, y, "TEXTO")` | Escreve um texto literal a partir da célula. Acentos são removidos. |
| `desenharNumero(x, y, n)` | Escreve um número em decimal |
| `botao(B)` | Verdadeiro enquanto o botão estiver pressionado |
| `botaoPressionado(B)` | Verdadeiro só no quadro em que o botão foi apertado |
| `esperarQuadro()` | Apresenta a tela e espera o próximo quadro |
| `quadroAtual()` | Quadros desde o início (16 bits) |
| `criarVetor(tamanho, valor)` | Só como inicializador de variável |
| `LARGURA_TELA`, `ALTURA_TELA` | 32 e 28 |
| `BOTAO_CIMA`, `BOTAO_BAIXO`, `BOTAO_ESQUERDA`, `BOTAO_DIREITA`, `BOTAO_A`, `BOTAO_B`, `BOTAO_INICIAR` | Botões |

`aleatorioEntre(minimo, maximo)` (global de Delégua) usa um gerador xorshift de 16 bits que dá a mesma sequência em todos os alvos. Como no interpretador, o máximo é exclusivo.

Paleta padrão: 0 preto, 1 branco, 2 cinza, 3 cinza escuro, 4 vermelho, 5 laranja, 6 amarelo, 7 verde, 8 verde escuro, 9 ciano, 10 azul, 11 azul escuro, 12 roxo, 13 rosa, 14 marrom, 15 bege.

## Exemplo: Blocos

[`exemplos/blocos`](exemplos/blocos) traz um jogo original de blocos que caem: campo de 9 × 18; peças de dominó, trio reto, trio em canto, "U" e cruz; pontuação por linhas simultâneas. O teste [`testes/hospedeiro.test.ts`](testes/hospedeiro.test.ts) joga uma partida com [`testes/blocos/roteiro.txt`](testes/blocos/roteiro.txt) e compara a tela final com [`roteiro.esperado.txt`](testes/blocos/roteiro.esperado.txt).

## Estrutura

```
fontes/
  tradutor-c.ts            AST Delégua → C
  intrinsecos.ts           Módulo `jogos` → funções dj_* do tempo de execução
  compilador-c-jogos.ts    Análise, tradução e despacho para o alvo
  alvos/                   Projeto e compilação de cada alvo (hospedeiro, megadrive, snes, ps1, n64, ps2, psp)
  verificador-toolchain.ts Procura do compilador C
  ilc.ts                   Linha de comando
tempo-execucao/
  dj.h                     Interface comum a todos os alvos
  dj_comum.c               Gerador aleatório determinístico
  dj_hospedeiro.c          Alvo hospedeiro (terminal e modo sem janela)
  dj_megadrive.c           Alvo Mega Drive (SGDK 2.x)
  dj_snes.c                Alvo Super Nintendo (PVSnesLib 4.8)
  snes/                    Makefile e Dockerfile do PVSnesLib
  dj_ps1.c                 Alvo PlayStation (PSn00bSDK 0.24)
  ps1/                     CMakeLists.txt, CMakePresets.json e Dockerfile do PSn00bSDK
  dj_n64.c                 Alvo Nintendo 64 (libdragon)
  n64/                     Makefile e Dockerfile do libdragon
  dj_ps2.c                 Alvo PlayStation 2 (ps2sdk + gsKit)
  ps2/                     Makefile e Dockerfile do ps2sdk
  dj_psp.c                 Alvo PlayStation Portable (pspsdk)
  psp/                     Makefile e Dockerfile do pspsdk
```
