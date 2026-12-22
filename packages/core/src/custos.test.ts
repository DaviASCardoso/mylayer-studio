import { describe, expect, it } from 'vitest';
import { analisarPreco, calcularCusto, limparFaixas, PARAMETROS_PADRAO, precoPorGrama, precoPorQuantidade, precoSugerido, precoUnitario } from './custos.ts';

describe('custo de uma peça', () => {
  it('soma filamento, energia, máquina, falhas e materiais (conta feita à mão)', () => {
    // Rolo de R$ 120 / 1000 g = R$ 0,12/g. Peça de 12 g em 35 min, com uma argola de R$ 0,15.
    const c = calcularCusto(
      { filamentos: [{ gramas: 12, preco_grama: precoPorGrama(120, 1000) }], minutos: 35, materiais: [{ qtd: 1, preco_unit: precoUnitario(15, 100) }] },
      PARAMETROS_PADRAO,
    );
    expect(c.filamento).toBe(1.44); // 12 × 0,12
    expect(c.energia).toBe(0.06); // 0,110 kW × 0,5833 h × R$ 0,95
    expect(c.maquina).toBe(0.38); // 0,5833 h × (0,50 + 0,15)
    expect(c.falhas).toBe(0.09); // 5% de (1,44 + 0,061 + 0,379)
    expect(c.materiais).toBe(0.15);
    expect(c.total).toBe(2.12);
  });

  it('conta o trabalho manual só quando a hora tem valor', () => {
    const e = { filamentos: [], minutos: 0, materiais: [], minutos_trabalho: 30 };
    expect(calcularCusto(e, PARAMETROS_PADRAO).mao_de_obra).toBe(0);
    expect(calcularCusto(e, { ...PARAMETROS_PADRAO, mao_de_obra_hora: 20 }).mao_de_obra).toBe(10);
  });

  it('não quebra com rolo sem peso ou pacote sem quantidade', () => {
    expect(precoPorGrama(100, 0)).toBe(0);
    expect(precoUnitario(10, 0)).toBe(0);
  });
});

describe('preço de venda', () => {
  const shopee = { comissao_pct: 20, taxa_fixa: 4, imposto_pct: 0 };

  it('sugere o preço que deixa a margem pedida depois das taxas', () => {
    // (2,12 + 4) ÷ (1 − 0,20 − 0,40) = 15,30
    const preco = precoSugerido(2.12, shopee, 40)!;
    expect(preco).toBe(15.3);
    expect(analisarPreco(preco, 2.12, shopee).margem_pct).toBe(40);
  });

  it('avisa (null) quando comissão e margem não cabem em 100%', () => {
    expect(precoSugerido(5, { comissao_pct: 60, taxa_fixa: 0, imposto_pct: 10 }, 40)).toBeNull();
  });

  it('mostra o que sobra de um preço praticado', () => {
    const a = analisarPreco(19.9, 2.12, shopee);
    expect(a.comissao).toBe(3.98);
    expect(a.taxa_fixa).toBe(4);
    expect(a.lucro).toBe(9.8); // 19,90 − 3,98 − 4 − 2,12
  });
});

describe('preço por quantidade', () => {
  const faixas = [
    { a_partir: 50, preco: 8 },
    { a_partir: 10, preco: 9 },
  ];

  it('usa o preço base até a primeira faixa', () => {
    expect(precoPorQuantidade(10, faixas, 1)).toEqual({ preco: 10, faixa: null });
    expect(precoPorQuantidade(10, faixas, 9).preco).toBe(10);
  });

  it('usa a maior faixa alcançada, mesmo fora de ordem', () => {
    expect(precoPorQuantidade(10, faixas, 10)).toEqual({ preco: 9, faixa: { a_partir: 10, preco: 9 } });
    expect(precoPorQuantidade(10, faixas, 49).preco).toBe(9);
    expect(precoPorQuantidade(10, faixas, 300).preco).toBe(8);
  });

  it('descarta faixas sem preço, de 1 unidade ou repetidas', () => {
    expect(limparFaixas([{ a_partir: 1, preco: 5 }, { a_partir: 20, preco: 0 }, { a_partir: 10, preco: 9.5 }, { a_partir: 10, preco: 9.004 }, 'x'])).toEqual([
      { a_partir: 10, preco: 9 },
    ]);
    expect(limparFaixas(null)).toEqual([]);
  });
});
