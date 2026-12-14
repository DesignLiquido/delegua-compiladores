export class ErroTraducaoC extends Error {
    constructor(
        mensagem: string,
        public linha?: number
    ) {
        super(linha !== undefined ? `[Linha ${linha}] ${mensagem}` : mensagem);
        this.name = 'ErroTraducaoC';
    }
}

/** Agrupa todos os erros encontrados numa tradução, para relatar de uma vez. */
export class ErrosTraducaoC extends Error {
    constructor(public erros: ErroTraducaoC[]) {
        super(erros.map((e) => e.message).join('\n'));
        this.name = 'ErrosTraducaoC';
    }
}
