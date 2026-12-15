# Projeto PVSnesLib gerado por delegua-c-jogos. Gera jogo.sfc.
ifeq ($(strip $(PVSNESLIB_HOME)),)
  $(error PVSNESLIB_HOME nao definido: aponte-o para a instalacao do PVSnesLib)
endif

export ROMNAME := jogo
export ROMTITLE := DELEGUA

SRC := src
CFLAGS += -I$(CURDIR)/src -DDJ_ALVO_SNES

# `make ROTEIRO=1` usa os botoes de src/roteiro.h em vez do controle (testes).
ifneq ($(ROTEIRO),)
  CFLAGS += -DDJ_ROTEIRO
endif

include $(PVSNESLIB_HOME)/devkitsnes/snes_rules

.PHONY: all

# Sem o buildWithSummary do snes_rules, que esconde erros de compilacao.
all: buildActual
buildActual: $(OBJS) $(ROMNAME).sfc

clean: cleanBuildRes cleanRom cleanGfx cleanLogs
