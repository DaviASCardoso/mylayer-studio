import fs from 'node:fs';
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { ler3mf } from './tresmf.ts';

const ler = (caminho: string) => ler3mf(new Uint8Array(fs.readFileSync(caminho)));

// Arquivos reais da loja. Em outra máquina estes testes são pulados.
const BAMBU = 'D:/fatiamentos/caixinha_lrj/caixinha_LRJ_60mm/corpo_tampa_16.3mf';
const FREECAD = 'D:/fatiamentos/caixa_60x60/caixa_60x60.3mf';
const achar = (...caminhos: string[]) => caminhos.find((c) => fs.existsSync(c));
const bambu = achar(BAMBU, BAMBU.replace('fatiamentos/', 'fatiamentos/sob-medida/'));
const freecad = achar(FREECAD, FREECAD.replace('fatiamentos/', 'fatiamentos/catalogo/'));

describe('3MF de projeto do Bambu Studio', () => {
  it.skipIf(!bambu)('lê mesas, miniatura, filamento e ajustes de impressão', () => {
    const { info, miniatura } = ler(bambu!);
    expect(info.origem).toBe('bambu');
    expect(info.fatiado).toBe(false);
    expect(info.mesas).toHaveLength(2);
    expect(info.impressora).toBe('Bambu Lab A1');
    expect(info.camada).toBe(0.2);
    expect(info.filamentos.filter((f) => f.usado)).toEqual([expect.objectContaining({ indice: 1, tipo: 'PLA', cor: '#000000' })]);
    // 16 corpos e 16 tampas viram duas linhas, não 32.
    expect(info.objetos).toHaveLength(2);
    expect(info.objetos.join(' ')).toMatch(/×16/);
    expect(miniatura && miniatura.length).toBeGreaterThan(1000);
  });
});

describe('3MF exportado do FreeCAD', () => {
  it.skipIf(!freecad)('reconhece a origem e não inventa miniatura', () => {
    const { info, miniatura } = ler(freecad!);
    expect(info.origem).toBe('freecad');
    expect(info.fatiado).toBe(false);
    expect(miniatura).toBeUndefined();
  });
});

describe('arquivo fatiado (.gcode.3mf)', () => {
  it('lê gramas e tempo por mesa e por filamento', () => {
    const zip = zipSync({
      'Metadata/project_settings.config': strToU8(JSON.stringify({ filament_colour: ['#FFFFFF', '#52489C'], filament_type: ['PLA', 'PLA'], layer_height: '0.2' })),
      'Metadata/slice_info.config': strToU8(`<?xml version="1.0"?><config>
        <plate><metadata key="index" value="1"/><metadata key="prediction" value="2100"/><metadata key="weight" value="12.50"/>
          <filament id="1" type="PLA" color="#FFFFFF" used_m="1.10" used_g="3.30"/>
          <filament id="2" type="PLA" color="#52489C" used_m="3.07" used_g="9.20"/></plate>
        <plate><metadata key="index" value="2"/><metadata key="prediction" value="900"/><metadata key="weight" value="4.00"/>
          <filament id="2" type="PLA" color="#52489C" used_m="1.33" used_g="4.00"/></plate></config>`),
      '3D/3dmodel.model': strToU8('<model><metadata name="Application">BambuStudio-02.08</metadata></model>'),
    });
    const { info } = ler3mf(zip);
    expect(info.fatiado).toBe(true);
    expect(info.segundos).toBe(3000);
    expect(info.gramas).toBe(16.5);
    expect(info.filamentos.map((f) => [f.indice, f.gramas])).toEqual([
      [1, 3.3],
      [2, 13.2],
    ]);
  });
});
