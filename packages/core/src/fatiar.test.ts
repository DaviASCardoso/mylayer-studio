import { describe, expect, it } from 'vitest';
import { fichaComFatia, lerTrocas, planoMesas, topoAcimaDe, xmlPausas } from './fatiar.ts';

const TROCAS = `Camada 0.20 mm (1ª 0.20 mm). Comece com cor 1 (Azul).
• PAUSA: coloque a tag NFC na cavidade
    na camada nº 12 (Z = 2.40 mm), logo acima de 2.20 mm
• TROCA para cor 2 (Branco): texto e borda
    na camada nº 16 (Z = 3.20 mm), logo acima de 3.00 mm
Bambu/Orca: na prévia, suba o controle de camadas até esse Z.`;

describe('fatiar', () => {
  it('lê as trocas e pausas da macro', () => {
    const t = lerTrocas(TROCAS);
    expect(t.camada).toBe(0.2);
    expect(t.primeira).toBe(0.2);
    expect(t.eventos).toEqual([
      { tipo: 'pausa', descricao: 'coloque a tag NFC na cavidade', acima_de: 2.2 },
      { tipo: 'troca', descricao: 'para cor 2 (Branco): texto e borda', acima_de: 3 },
    ]);
  });

  it('acha a camada da pausa com outra altura de camada', () => {
    expect(topoAcimaDe(3, 0.2, 0.2)).toEqual({ topo: 3.2, exato: true });
    expect(topoAcimaDe(3, 0.16, 0.2)).toEqual({ topo: 3.24, exato: false });
    expect(topoAcimaDe(3.0, 0.12, 0.24)).toEqual({ topo: 3.12, exato: true });
  });

  it('monta o xml de pausas sem repetir', () => {
    const x = xmlPausas([3.2, 2.4, 3.2000001]);
    expect(x.match(/<layer /g)).toHaveLength(2);
    expect(x.indexOf('2.4')).toBeLessThan(x.indexOf('3.2'));
  });

  it('põe os gramas do fatiador na ficha mantendo a proporção', () => {
    const f = fichaComFatia({ filamentos: [{ filamento_id: 1, gramas: 3 }, { filamento_id: 2, gramas: 1 }], minutos: 30, materiais: [], minutos_trabalho: 2 }, 8, 17.4);
    expect(f.filamentos).toEqual([{ filamento_id: 1, gramas: 6 }, { filamento_id: 2, gramas: 2 }]);
    expect(f.minutos).toBe(17);
    expect(f.minutos_trabalho).toBe(2);
    expect(fichaComFatia(null, 4.06, 17).filamentos).toEqual([{ filamento_id: null, gramas: 4.1 }]);
  });
});

describe('planoMesas', () => {
  it('cabe tudo numa mesa', () => {
    expect(planoMesas(5, 1, 12)).toEqual({ copias: 5, unidades: 5, sobra: 0, mesas: [{ copias: 5, vezes: 1 }] });
  });
  it('sem saber quanto cabe, tenta uma mesa só', () => {
    expect(planoMesas(30, 1, null).mesas).toEqual([{ copias: 30, vezes: 1 }]);
  });
  it('equilibra as mesas', () => {
    expect(planoMesas(20, 1, 8).mesas).toEqual([
      { copias: 7, vezes: 2 },
      { copias: 6, vezes: 1 },
    ]);
    expect(planoMesas(24, 1, 8).mesas).toEqual([{ copias: 8, vezes: 3 }]);
  });
  it('3MF com várias unidades arredonda para cima e conta a sobra', () => {
    const p = planoMesas(10, 4, 2);
    expect(p.copias).toBe(3);
    expect(p.unidades).toBe(12);
    expect(p.sobra).toBe(2);
    expect(p.mesas).toEqual([
      { copias: 2, vezes: 1 },
      { copias: 1, vezes: 1 },
    ]);
  });
});
