# Projeto pspsdk gerado por delegua-c-jogos. Gera EBOOT.PBP.
TARGET = jogo
OBJS = $(patsubst src/%.c,src/%.o,$(wildcard src/*.c))

INCDIR = src
CFLAGS = -O2 -G0 -Wall -fno-strict-aliasing
CXXFLAGS = $(CFLAGS) -fno-exceptions -fno-rtti
ASFLAGS = $(CFLAGS)

# `make ROTEIRO=1` usa os botoes de src/roteiro.h em vez do controle (testes).
ifneq ($(ROTEIRO),)
  CFLAGS += -DDJ_ROTEIRO
endif

LIBDIR =
LDFLAGS =
LIBS = -lpspdebug -lpspdisplay -lpspge -lpspctrl

EXTRA_TARGETS = EBOOT.PBP
PSP_EBOOT_TITLE = Delegua C Jogos

PSPSDK = $(shell psp-config --pspsdk-path)
include $(PSPSDK)/lib/build.mak
