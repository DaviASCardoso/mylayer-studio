import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

export interface Filamento3mf {
  indice: number;
  tipo?: string;
  cor?: string;
  perfil?: string;
  usado: boolean;
  gramas?: number;
  metros?: number;
}

export interface Mesa3mf {
  indice: number;
  segundos?: number;
  gramas?: number;
}

export interface Info3mf {
  /** Quem gravou o arquivo. */
  origem: 'bambu' | 'freecad' | 'outro';
  /** true quando o arquivo traz o resultado do fatiamento (tempo e gramas). */
  fatiado: boolean;
  aplicativo?: string;
  mesas: Mesa3mf[];
  objetos: string[];
  filamentos: Filamento3mf[];
  impressora?: string;
  bico?: number;
  camada?: number;
  preenchimento?: string;
  suportes?: boolean;
  perfil?: string;
  segundos?: number;
  gramas?: number;
}

export interface Leitura3mf {
  info: Info3mf;
  /** PNG da primeira mesa, quando o arquivo traz uma. */
  miniatura?: Uint8Array;
}

const LIMITE_MODELO = 60 * 1024 * 1024;

function lista(v: unknown): string[] {
  if (Array.isArray(v)) return v.map(String);
  if (v === undefined || v === null || v === '') return [];
  return [String(v)];
}

function numero(v: unknown): number | undefined {
  const n = typeof v === 'number' ? v : parseFloat(String(Array.isArray(v) ? v[0] : v));
  return Number.isFinite(n) ? n : undefined;
}

function desescapar(s: string): string {
  return s
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function semExtensao(nome: string): string {
  return nome.replace(/\.(stl|step|stp|3mf|obj)$/i, '');
}

/** Lê um 3MF (projeto do Bambu Studio, arquivo fatiado ou exportação do FreeCAD). */
export function ler3mf(bytes: Uint8Array): Leitura3mf {
  const nomes: string[] = [];
  const arquivos = unzipSync(bytes, {
    filter: (f) => {
      nomes.push(f.name);
      if (/^Metadata\/(project_settings|model_settings|slice_info)\.config$/.test(f.name)) return true;
      if (/^Metadata\/(plate_1|thumbnail)\.png$/i.test(f.name)) return true;
      if (/^3D\/3dmodel\.model$/i.test(f.name)) return f.originalSize < LIMITE_MODELO;
      return false;
    },
  });
  const texto = (nome: string) => (arquivos[nome] ? strFromU8(arquivos[nome]) : undefined);

  const info: Info3mf = { origem: 'outro', fatiado: false, mesas: [], objetos: [], filamentos: [] };

  const modelo = texto('3D/3dmodel.model');
  const app = modelo?.match(/<metadata name="Application">([^<]*)</)?.[1];
  if (app) info.aplicativo = desescapar(app);

  const projeto = texto('Metadata/project_settings.config');
  const ehBambu = Boolean(projeto) || /BambuStudio|OrcaSlicer/i.test(app ?? '');

  if (ehBambu) {
    info.origem = 'bambu';
    let cfg: Record<string, unknown> = {};
    try {
      cfg = projeto ? JSON.parse(projeto) : {};
    } catch {
      cfg = {};
    }
    const cores = lista(cfg.filament_colour);
    const tipos = lista(cfg.filament_type);
    const perfis = lista(cfg.filament_settings_id);
    const total = Math.max(cores.length, tipos.length, perfis.length);
    for (let i = 0; i < total; i++) {
      info.filamentos.push({ indice: i + 1, cor: cores[i], tipo: tipos[i], perfil: perfis[i], usado: false });
    }
    info.impressora = lista(cfg.printer_model)[0];
    info.bico = numero(cfg.nozzle_diameter);
    info.camada = numero(cfg.layer_height);
    info.preenchimento = lista(cfg.sparse_infill_density)[0];
    info.suportes = lista(cfg.enable_support)[0] === '1';
    info.perfil = lista(cfg.print_settings_id)[0] ?? lista(cfg.default_print_profile)[0];

    const ms = texto('Metadata/model_settings.config');
    if (ms) {
      // O Bambu numera as cópias ("peca.stl 8"): agrupa por nome e conta.
      const conta = new Map<string, number>();
      for (const m of ms.matchAll(/<object id="\d+">\s*<metadata key="name" value="([^"]*)"/g)) {
        const nome = semExtensao(desescapar(m[1]).replace(/\.(stl|step|stp|3mf|obj) \d+$/i, '')).trim();
        if (nome) conta.set(nome, (conta.get(nome) ?? 0) + 1);
      }
      info.objetos = [...conta].map(([nome, qtd]) => (qtd > 1 ? `${nome} ×${qtd}` : nome));
      const usados = new Set<number>();
      for (const m of ms.matchAll(/key="extruder" value="(\d+)"/g)) usados.add(Number(m[1]));
      for (const f of info.filamentos) f.usado = usados.has(f.indice);
    }

    const mesas = nomes
      .map((n) => n.match(/^Metadata\/plate_(\d+)\.png$/)?.[1])
      .filter((n): n is string => Boolean(n))
      .map(Number)
      .sort((a, b) => a - b);
    info.mesas = mesas.map((indice) => ({ indice }));

    const fatia = texto('Metadata/slice_info.config');
    if (fatia) {
      for (const bloco of fatia.matchAll(/<plate>([\s\S]*?)<\/plate>/g)) {
        const corpo = bloco[1];
        const chave = (k: string) => corpo.match(new RegExp(`key="${k}" value="([^"]*)"`))?.[1];
        const indice = Number(chave('index') ?? info.mesas.length + 1);
        const segundos = numero(chave('prediction'));
        const gramas = numero(chave('weight'));
        if (segundos === undefined && gramas === undefined) continue;
        info.fatiado = true;
        let mesa = info.mesas.find((m) => m.indice === indice);
        if (!mesa) {
          mesa = { indice };
          info.mesas.push(mesa);
        }
        mesa.segundos = segundos;
        mesa.gramas = gramas;
        for (const f of corpo.matchAll(/<filament\s+([^>]*)\/>/g)) {
          const attr = (k: string) => f[1].match(new RegExp(`\\b${k}="([^"]*)"`))?.[1];
          const id = Number(attr('id'));
          if (!id) continue;
          let fil = info.filamentos.find((x) => x.indice === id);
          if (!fil) {
            fil = { indice: id, usado: true };
            info.filamentos.push(fil);
          }
          fil.usado = true;
          fil.tipo = attr('type') ?? fil.tipo;
          fil.cor = attr('color') ?? fil.cor;
          fil.gramas = (fil.gramas ?? 0) + (numero(attr('used_g')) ?? 0);
          fil.metros = (fil.metros ?? 0) + (numero(attr('used_m')) ?? 0);
        }
      }
      if (info.fatiado) {
        info.segundos = info.mesas.reduce((s, m) => s + (m.segundos ?? 0), 0);
        info.gramas = Math.round(info.mesas.reduce((s, m) => s + (m.gramas ?? 0), 0) * 100) / 100;
        // No arquivo fatiado só importam os filamentos que de fato foram usados.
        for (const f of info.filamentos) f.usado = (f.gramas ?? 0) > 0;
      }
    }
  } else if (modelo) {
    info.origem = /FreeCAD/i.test(app ?? '') ? 'freecad' : 'outro';
    const montagens: string[] = [];
    const todos: string[] = [];
    for (const m of modelo.matchAll(/<object\b([^>]*)>\s*<(components|mesh)\b/g)) {
      const nome = m[1].match(/\bname="([^"]*)"/)?.[1];
      if (!nome) continue;
      (m[2] === 'components' ? montagens : todos).push(desescapar(nome));
    }
    info.objetos = [...new Set(montagens.length ? montagens : todos)];
    let i = 0;
    for (const m of modelo.matchAll(/<base\b[^>]*displaycolor="(#[0-9a-fA-F]{6})/g)) {
      info.filamentos.push({ indice: ++i, cor: m[1].toUpperCase(), usado: true });
    }
    info.mesas = [{ indice: 1 }];
  }

  const miniatura = arquivos['Metadata/plate_1.png'] ?? arquivos['Metadata/thumbnail.png'];
  return { info, miniatura };
}

/** Um arquivo de texto de dentro do 3MF, ou null quando não existe. */
export function lerDo3mf(bytes: Uint8Array, nome: string): string | null {
  const a = unzipSync(bytes, { filter: (f) => f.name === nome });
  return a[nome] ? strFromU8(a[nome]) : null;
}

/** O mesmo 3MF com um arquivo de texto acrescentado (ou trocado). */
export function gravarNo3mf(bytes: Uint8Array, nome: string, texto: string): Uint8Array {
  const a = unzipSync(bytes);
  a[nome] = strToU8(texto);
  return zipSync(a, { level: 6 });
}

/**
 * Um .gcode.3mf do Bambu Studio sem o G-code: vira projeto de novo (as peças, as
 * configurações e as pausas continuam lá), para abrir, conferir ou fatiar outra vez.
 */
export function semGcode(bytes: Uint8Array): Uint8Array {
  const a = unzipSync(bytes);
  for (const nome of Object.keys(a)) if (/^Metadata\/plate_\d+\.gcode(\.md5)?$/i.test(nome)) delete a[nome];
  const cfg = 'Metadata/model_settings.config';
  if (a[cfg]) a[cfg] = strToU8(strFromU8(a[cfg]).replace(/(key="gcode_file" value=")[^"]*"/g, '$1"'));
  return zipSync(a, { level: 6 });
}

/** Quantas mesas um projeto do Bambu Studio tem (0 = não é projeto do Bambu). */
export function mesasDoProjeto(bytes: Uint8Array): number {
  const cfg = lerDo3mf(bytes, 'Metadata/model_settings.config');
  if (!cfg || !lerDo3mf(bytes, 'Metadata/project_settings.config')) return 0;
  return Math.max(1, (cfg.match(/<plate>/g) ?? []).length);
}
