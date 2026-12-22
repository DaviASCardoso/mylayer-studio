/** Parâmetros da oficina, usados em todo cálculo de custo. */
export interface ParametrosCusto {
  /** Consumo médio da impressora enquanto imprime, em watts. */
  potencia_w: number;
  /** Preço do kWh na conta de luz, em reais. */
  tarifa_kwh: number;
  /** Quanto a impressora "gasta" de si mesma por hora (preço ÷ horas de vida útil). */
  depreciacao_hora: number;
  /** Bicos, mesa, lubrificação etc., por hora de impressão. */
  manutencao_hora: number;
  /** Percentual de impressões perdidas. Encarece filamento, energia e máquina. */
  falha_pct: number;
  /** Valor da sua hora de trabalho manual (acabamento, embalagem). 0 = não contar. */
  mao_de_obra_hora: number;
  /** Margem de lucro desejada sobre o preço de venda. */
  margem_pct: number;
}

export const PARAMETROS_PADRAO: ParametrosCusto = {
  potencia_w: 110,
  tarifa_kwh: 0.95,
  depreciacao_hora: 0.5,
  manutencao_hora: 0.15,
  falha_pct: 5,
  mao_de_obra_hora: 0,
  margem_pct: 40,
};

export interface EntradaCusto {
  filamentos: { gramas: number; preco_grama: number }[];
  minutos: number;
  materiais: { qtd: number; preco_unit: number }[];
  minutos_trabalho?: number;
}

export interface ResultadoCusto {
  filamento: number;
  energia: number;
  maquina: number;
  falhas: number;
  materiais: number;
  mao_de_obra: number;
  total: number;
}

export interface TaxasCanal {
  comissao_pct: number;
  taxa_fixa: number;
  imposto_pct: number;
}

export const SEM_TAXAS: TaxasCanal = { comissao_pct: 0, taxa_fixa: 0, imposto_pct: 0 };

const n = (v: unknown): number => {
  const x = typeof v === 'number' ? v : parseFloat(String(v));
  return Number.isFinite(x) ? x : 0;
};

export const centavos = (v: number): number => Math.round((v + Number.EPSILON) * 100) / 100;

export function precoPorGrama(preco_rolo: number, peso_rolo_g: number): number {
  return n(peso_rolo_g) > 0 ? n(preco_rolo) / n(peso_rolo_g) : 0;
}

export function precoUnitario(preco_pacote: number, qtd_pacote: number): number {
  return n(qtd_pacote) > 0 ? n(preco_pacote) / n(qtd_pacote) : 0;
}

/** Custo de produzir uma unidade. */
export function calcularCusto(e: EntradaCusto, p: ParametrosCusto): ResultadoCusto {
  const horas = n(e.minutos) / 60;
  const filamento = e.filamentos.reduce((s, f) => s + n(f.gramas) * n(f.preco_grama), 0);
  const energia = (n(p.potencia_w) / 1000) * horas * n(p.tarifa_kwh);
  const maquina = horas * (n(p.depreciacao_hora) + n(p.manutencao_hora));
  const falhas = (filamento + energia + maquina) * (n(p.falha_pct) / 100);
  const materiais = e.materiais.reduce((s, m) => s + n(m.qtd) * n(m.preco_unit), 0);
  const mao_de_obra = (n(e.minutos_trabalho) / 60) * n(p.mao_de_obra_hora);
  const total = filamento + energia + maquina + falhas + materiais + mao_de_obra;
  return {
    filamento: centavos(filamento),
    energia: centavos(energia),
    maquina: centavos(maquina),
    falhas: centavos(falhas),
    materiais: centavos(materiais),
    mao_de_obra: centavos(mao_de_obra),
    total: centavos(total),
  };
}

/**
 * Preço de venda para sobrar a margem desejada depois das taxas do canal.
 * Devolve null quando comissão + imposto + margem passam de 100% (não existe preço que feche).
 */
export function precoSugerido(custo: number, canal: TaxasCanal, margem_pct: number): number | null {
  const resto = 1 - (n(canal.comissao_pct) + n(canal.imposto_pct) + n(margem_pct)) / 100;
  if (resto <= 0.0001) return null;
  return centavos((n(custo) + n(canal.taxa_fixa)) / resto);
}

export interface AnalisePreco {
  comissao: number;
  taxa_fixa: number;
  imposto: number;
  /** O que entra depois das taxas. */
  liquido: number;
  lucro: number;
  /** Lucro como percentual do preço. */
  margem_pct: number;
}

/** O que sobra de um preço praticado. */
export function analisarPreco(preco: number, custo: number, canal: TaxasCanal): AnalisePreco {
  const p = n(preco);
  const comissao = p * (n(canal.comissao_pct) / 100);
  const imposto = p * (n(canal.imposto_pct) / 100);
  const taxa_fixa = p > 0 ? n(canal.taxa_fixa) : 0;
  const liquido = p - comissao - imposto - taxa_fixa;
  const lucro = liquido - n(custo);
  return {
    comissao: centavos(comissao),
    taxa_fixa: centavos(taxa_fixa),
    imposto: centavos(imposto),
    liquido: centavos(liquido),
    lucro: centavos(lucro),
    margem_pct: p > 0 ? Math.round((lucro / p) * 1000) / 10 : 0,
  };
}

// ------------------------------------------------------------------ preço por quantidade

/** Uma faixa da tabela de preços: a partir de tantas unidades, cada uma sai por tanto. */
export interface FaixaPreco {
  a_partir: number;
  preco: number;
}

/** Tabela arrumada: só faixas a partir de 2 unidades e com preço, em ordem, sem quantidade repetida. */
export function limparFaixas(faixas: unknown): FaixaPreco[] {
  if (!Array.isArray(faixas)) return [];
  const porQtd = new Map<number, number>();
  for (const f of faixas as Partial<FaixaPreco>[]) {
    const q = Math.floor(n(f?.a_partir));
    const p = centavos(n(f?.preco));
    if (q >= 2 && p > 0) porQtd.set(q, p);
  }
  return [...porQtd].sort((a, b) => a[0] - b[0]).map(([a_partir, preco]) => ({ a_partir, preco }));
}

/**
 * Preço de cada unidade para uma quantidade: o da maior faixa alcançada, ou o preço base.
 * `faixa` diz qual faixa valeu (null = preço base).
 */
export function precoPorQuantidade(preco_base: number, faixas: FaixaPreco[] | null | undefined, qtd: number): { preco: number; faixa: FaixaPreco | null } {
  let faixa: FaixaPreco | null = null;
  for (const f of limparFaixas(faixas)) if (n(qtd) >= f.a_partir) faixa = f;
  return { preco: faixa ? faixa.preco : centavos(n(preco_base)), faixa };
}
