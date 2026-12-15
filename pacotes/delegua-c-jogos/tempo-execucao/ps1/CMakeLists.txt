# Projeto PSn00bSDK gerado por delegua-c-jogos.
#   cmake --preset default .
#   cmake --build ./build        -> build/jogo.exe (PS-EXE)
cmake_minimum_required(VERSION 3.21)

project(
	delegua-c-jogos
	LANGUAGES    C
	VERSION      1.0.0
	DESCRIPTION  "Jogo Delegua para PlayStation"
)

file(GLOB _fontes src/*.c)
psn00bsdk_add_executable(jogo GPREL ${_fontes})
target_include_directories(jogo PRIVATE src)
# As macros de primitivas do SDK (addPrim etc.) fazem type punning: sem strict aliasing.
target_compile_options(jogo PRIVATE -Wall -Wextra -fno-strict-aliasing)
