# Projeto ps2sdk + gsKit gerado por delegua-c-jogos. Gera jogo.elf.
EE_BIN = jogo.elf
EE_OBJS = $(patsubst src/%.c,%.o,$(wildcard src/*.c))
EE_INCS += -Isrc -I$(GSKIT)/include
EE_LDFLAGS += -L$(GSKIT)/lib
EE_LIBS = -lgskit -ldmakit -lpad -ldebug
EE_CFLAGS += -Wall -fno-strict-aliasing

# `make ROTEIRO=1` usa os botoes de src/roteiro.h em vez do controle (testes).
ifneq ($(ROTEIRO),)
  EE_CFLAGS += -DDJ_ROTEIRO
endif

vpath %.c src

all: $(EE_BIN)

clean:
	rm -f $(EE_BIN) $(EE_OBJS)

include $(PS2SDK)/samples/Makefile.pref
include $(PS2SDK)/samples/Makefile.eeglobal
