import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PARAMETROS_PADRAO, type Ajustes } from '@mylayer/core';

export const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
export const DADOS = process.env.MYLAYER_DADOS ? path.resolve(process.env.MYLAYER_DADOS) : path.join(RAIZ, 'data');
export const MINIATURAS = path.join(DADOS, 'miniaturas');
export const BACKUPS = path.join(DADOS, 'backups');
export const TEMP = path.join(DADOS, 'temp');
export const PORTA = Number(process.env.MYLAYER_PORTA ?? 4517);
export const VERSAO = '0.1.0';

for (const d of [DADOS, MINIATURAS, BACKUPS, TEMP]) fs.mkdirSync(d, { recursive: true });

const existe = (p: string) => {
  try {
    return fs.existsSync(p);
  } catch {
    return false;
  }
};

function subpastas(base: string, prefixo: string): string[] {
  try {
    return fs
      .readdirSync(base, { withFileTypes: true })
      .filter((d) => d.isDirectory() && d.name.toLowerCase().startsWith(prefixo.toLowerCase()))
      .map((d) => path.join(base, d.name))
      .sort()
      .reverse();
  } catch {
    return [];
  }
}

function acharFreecad(exe: string): string {
  const bases = [
    path.join(process.env.LOCALAPPDATA ?? '', 'Programs'),
    process.env.ProgramFiles ?? 'C:\\Program Files',
  ];
  for (const base of bases) {
    for (const dir of subpastas(base, 'FreeCAD')) {
      const alvo = path.join(dir, 'bin', exe);
      if (existe(alvo)) return alvo;
    }
  }
  return '';
}

function acharMacros(): string {
  const base = path.join(process.env.APPDATA ?? '', 'FreeCAD');
  const candidatas = [...subpastas(base, 'v').map((d) => path.join(d, 'Macro')), path.join(base, 'Macro')];
  for (const dir of candidatas) {
    try {
      if (fs.readdirSync(dir).some((f) => f.toLowerCase().endsWith('.fcmacro'))) return dir;
    } catch {
      /* segue */
    }
  }
  return candidatas.find(existe) ?? '';
}

function acharBambu(): string {
  const alvo = path.join(process.env.ProgramFiles ?? 'C:\\Program Files', 'Bambu Studio', 'bambu-studio.exe');
  return existe(alvo) ? alvo : '';
}

export function ajustesPadrao(): Ajustes {
  const fatiamentos = 'D:\\fatiamentos';
  return {
    pasta_trabalho: existe(fatiamentos) ? fatiamentos : path.join(os.homedir(), 'Documents', 'MyLayer'),
    pasta_macros: acharMacros(),
    freecadcmd: acharFreecad('freecadcmd.exe'),
    freecad: acharFreecad('freecad.exe'),
    bambu: acharBambu(),
    tarefas_modelo: [
      'Confirmar medidas e referências com o cliente',
      'Modelar a primeira versão',
      'Imprimir teste',
      'Ajustar e reimprimir',
      'Enviar foto para aprovação',
      'Imprimir a versão final',
      'Embalar e enviar',
    ],
    custos: { ...PARAMETROS_PADRAO },
    tema: 'claro',
    fatiar: { automatico: true, processo: '', filamento: '' },
  };
}
