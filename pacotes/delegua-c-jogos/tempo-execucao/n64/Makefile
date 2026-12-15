# Projeto libdragon gerado por delegua-c-jogos. Gera jogo.z64.
BUILD_DIR = build

ifeq ($(N64_INST),)
  $(error N64_INST nao definido: aponte-o para a instalacao do libdragon)
endif
include $(N64_INST)/include/n64.mk

# O n64.mk compila com -Werror; avisos no codigo gerado nao devem impedir a ROM.
N64_C_AND_CXX_FLAGS += -Wno-error -Isrc

# `make ROTEIRO=1` usa os botoes de src/roteiro.h em vez do controle (testes).
ifneq ($(ROTEIRO),)
  N64_C_AND_CXX_FLAGS += -DDJ_ROTEIRO
endif

all: jogo.z64
.PHONY: all

C_FILES := $(wildcard src/*.c)
OBJS := $(addprefix $(BUILD_DIR)/,$(C_FILES:.c=.o))

$(BUILD_DIR)/jogo.elf: $(OBJS)

jogo.z64: N64_ROM_TITLE = "Delegua"

clean:
	$(RM) -r $(BUILD_DIR) jogo.z64
.PHONY: clean

ifneq ($(wildcard $(BUILD_DIR)),)
  -include $(shell find $(BUILD_DIR) -name '*.d')
endif
