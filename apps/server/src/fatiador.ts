import { spawn } from 'node:child_process';
import { erro as logErro, info as logInfo, tempo } from './registro.ts';
import fs from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import {
  gravarNo3mf,
  lerDo3mf,
  lerTrocas,
  mesasDoProjeto,
  planoMesas,
  semGcode,
  topoAcimaDe,
  xmlPausas,
  type Fatiamento,
  type MesaGerada,
  type PerfilFatia,
  type PlanoMesas,
} from '@mylayer/core';
import { DADOS, TEMP } from './config.ts';
import { lerAjustes } from './db.ts';

/*
 * Fatiar sem abrir o Bambu Studio: o Studio chama o bambu-studio.exe pela linha de comando
 * com os mesmos perfis que aparecem no Bambu Studio (os do sistema e os seus), já com a
 * herança resolvida. O resultado (gramas e tempo) é o mesmo que o Bambu Studio mostra.
 *
 * São duas passadas: a 1ª transforma o 3MF da macro (FreeCAD) num projeto do Bambu; nele
 * entram as pausas das trocas de cor (o _trocas.txt da macro); a 2ª fatia e grava o
 * .gcode.3mf ao lado do 3MF, pronto para mandar para a impressora.
 */

type Tipo = 'machine' | 'process' | 'filament';
type Json = Record<string, unknown>;

const PASTA_BAMBU = path.join(process.env.APPDATA ?? '', 'BambuStudio');
const LIMITE_MS = 5 * 60 * 1000;
const MAQUINA_PADRAO = 'Bambu Lab A1 0.4 nozzle';
const PROCESSO_PADRAO = '0.20mm Standard @BBL A1';
const FILAMENTO_PADRAO = 'Generic PLA @BBL A1';

export class ErroFatiar extends Error {}

// ---------------------------------------------------------------- perfis do Bambu Studio

/** O BambuStudio.conf: pasta dos seus perfis e o que está escolhido agora. */
function lerConf(): { pasta_usuario: string; maquina: string; processo: string; filamento: string } {
  let d: Json = {};
  try {
    const t = fs.readFileSync(path.join(PASTA_BAMBU, 'BambuStudio.conf'), 'utf8');
    d = JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)) as Json;
  } catch {
    /* sem conf: só os perfis do sistema */
  }
  const app = (d.app ?? {}) as Json;
  const presets = (d.presets ?? {}) as Json;
  return {
    pasta_usuario: String(app.preset_folder ?? ''),
    maquina: String(presets.machine ?? ''),
    processo: String(presets.process ?? ''),
    filamento: String((presets.filaments as string[] | undefined)?.[0] ?? ''),
  };
}

interface Indice {
  quando: number;
  conf: ReturnType<typeof lerConf>;
  perfis: Record<Tipo, Map<string, { dados: Json; usuario: boolean }>>;
}

let indice: Indice | null = null;

function lerPasta(dir: string, usuario: boolean, destino: Map<string, { dados: Json; usuario: boolean }>) {
  let nomes: string[] = [];
  try {
    nomes = fs.readdirSync(dir, { recursive: true }) as string[];
  } catch {
    return;
  }
  for (const n of nomes) {
    if (!n.toLowerCase().endsWith('.json')) continue;
    try {
      const dados = JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')) as Json;
      if (typeof dados.name === 'string') destino.set(dados.name, { dados, usuario });
    } catch {
      /* arquivo que não é perfil */
    }
  }
}

/** Todos os perfis (sistema + seus), relidos no máximo a cada 30 s. */
function perfisBambu(): Indice {
  if (indice && Date.now() - indice.quando < 30_000) return indice;
  const conf = lerConf();
  const perfis = { machine: new Map(), process: new Map(), filament: new Map() } as Indice['perfis'];
  const sistema = path.join(PASTA_BAMBU, 'system');
  let fornecedores: string[] = [];
  try {
    fornecedores = fs.readdirSync(sistema, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
  } catch {
    /* Bambu Studio nunca aberto */
  }
  for (const tipo of ['machine', 'process', 'filament'] as Tipo[]) {
    for (const f of fornecedores) lerPasta(path.join(sistema, f, tipo), false, perfis[tipo]);
    if (conf.pasta_usuario) lerPasta(path.join(PASTA_BAMBU, 'user', conf.pasta_usuario, tipo), true, perfis[tipo]);
  }
  indice = { quando: Date.now(), conf, perfis };
  return indice;
}

/** Um perfil completo: junta a cadeia de "inherits" e os "include" (modelos de G-code). */
function resolver(tipo: Tipo, nome: string): Json {
  const mapa = perfisBambu().perfis[tipo];
  const cadeia: Json[] = [];
  for (let n: string | undefined = nome; n; ) {
    const p = mapa.get(n);
    if (!p) {
      if (!cadeia.length) throw new ErroFatiar(`Não achei o perfil "${nome}" no Bambu Studio.`);
      throw new ErroFatiar(`O perfil "${nome}" depende de "${n}", que não está no Bambu Studio.`);
    }
    if (cadeia.length > 20) throw new ErroFatiar(`O perfil "${nome}" tem uma herança em círculo.`);
    cadeia.push(p.dados);
    n = (p.dados.inherits as string) || undefined;
  }
  const r: Json = {};
  for (const d of cadeia.reverse()) Object.assign(r, d);
  for (const inc of (r.include as string[] | undefined) ?? []) {
    const modelo = mapa.get(inc)?.dados ?? {};
    for (const [k, v] of Object.entries(modelo)) if (k !== 'name' && k !== 'instantiation') r[k] = v;
  }
  delete r.include;
  r.name = nome;
  r.type = tipo;
  r.inherits = '';
  // A impressora vai como "do sistema": é assim que o Bambu confere se os perfis combinam com ela.
  r.from = tipo === 'machine' ? 'system' : 'User';
  if (tipo === 'machine') r.printer_settings_id = nome;
  if (tipo === 'process') r.print_settings_id = nome;
  if (tipo === 'filament') r.filament_settings_id = [nome];
  return r;
}

function combina(perfil: Json, maquina: string): boolean {
  if (perfil.instantiation === 'false') return false;
  const c = perfil.compatible_printers as string[] | undefined;
  return !c?.length || c.includes(maquina);
}

export interface Perfis {
  ok: boolean;
  erro?: string;
  maquina: string;
  processos: { nome: string; seu: boolean; camada: number }[];
  filamentos: { nome: string; seu: boolean }[];
  /** O que vale quando o produto e os Ajustes não escolhem nada. */
  automatico: PerfilFatia;
}

function maquinaAtual(): string {
  const { conf, perfis } = perfisBambu();
  return conf.maquina && perfis.machine.has(conf.maquina) ? conf.maquina : MAQUINA_PADRAO;
}

let memo: { quando: number; perfis: Perfis } | null = null;

export function listarPerfis(): Perfis {
  const idx = perfisBambu();
  if (memo?.quando === idx.quando) return memo.perfis;
  const r = listarAgora();
  if (r.ok) memo = { quando: idx.quando, perfis: r };
  return r;
}

function listarAgora(): Perfis {
  const bambu = lerAjustes().bambu;
  const vazio = { maquina: '', processos: [], filamentos: [], automatico: { processo: '', filamento: '' } };
  if (!bambu || !fs.existsSync(bambu)) return { ok: false, erro: 'Bambu Studio não encontrado. Confira o caminho acima.', ...vazio };
  const { perfis } = perfisBambu();
  if (!perfis.process.size) return { ok: false, erro: 'Não achei os perfis do Bambu Studio. Abra o Bambu Studio uma vez.', ...vazio };
  const maquina = maquinaAtual();
  const processos: Perfis['processos'] = [];
  const filamentos: Perfis['filamentos'] = [];
  for (const [nome, p] of perfis.process) {
    if (p.dados.instantiation === 'false') continue;
    try {
      const r = resolver('process', nome);
      if (combina(r, maquina)) processos.push({ nome, seu: p.usuario, camada: Number(r.layer_height) || 0 });
    } catch {
      /* perfil quebrado: fica de fora */
    }
  }
  for (const [nome, p] of perfis.filament) {
    if (p.dados.instantiation === 'false') continue;
    try {
      if (combina(resolver('filament', nome), maquina)) filamentos.push({ nome, seu: p.usuario });
    } catch {
      /* idem */
    }
  }
  const ordem = <T extends { nome: string; seu: boolean }>(a: T, b: T) => Number(b.seu) - Number(a.seu) || a.nome.localeCompare(b.nome, 'pt-BR');
  processos.sort(ordem);
  filamentos.sort(ordem);
  return { ok: true, maquina, processos, filamentos, automatico: automatico(processos, filamentos) };
}

/** Escolha automática: o que está selecionado no Bambu Studio, senão o padrão 0.20 / PLA. */
function automatico(processos: { nome: string; seu: boolean; camada: number }[], filamentos: { nome: string }[]): PerfilFatia {
  const { conf } = perfisBambu();
  const temP = (n: string) => processos.some((p) => p.nome === n);
  const temF = (n: string) => filamentos.some((f) => f.nome === n);
  const processo =
    (temP(conf.processo) && conf.processo) ||
    processos.find((p) => p.seu && p.camada === 0.2 && /padr[aã]o/i.test(p.nome))?.nome ||
    (temP(PROCESSO_PADRAO) && PROCESSO_PADRAO) ||
    processos[0]?.nome ||
    '';
  const filamento = (temF(conf.filamento) && conf.filamento) || (temF(FILAMENTO_PADRAO) && FILAMENTO_PADRAO) || filamentos[0]?.nome || '';
  return { processo, filamento };
}

/** Perfis que valem para um produto: o do produto, senão o dos Ajustes, senão o automático. */
export function perfilDe(produto?: Partial<PerfilFatia> | null): PerfilFatia {
  const a = lerAjustes().fatiar;
  let processo = produto?.processo || a.processo;
  let filamento = produto?.filamento || a.filamento;
  if (!processo || !filamento) {
    const l = listarPerfis();
    processo ||= l.automatico.processo;
    filamento ||= l.automatico.filamento;
  }
  return { processo, filamento };
}

// ---------------------------------------------------------------- fatiar

interface ResultadoBambu {
  return_code?: number;
  error_string?: string;
  /** Com --repetitions: quantas cópias couberam na mesa. */
  sliced_count?: string | number;
  sliced_plates?: { total_predication?: number; warning_message?: string; filaments?: { total_used_g?: number }[] }[];
}

function rodarBambu(args: string[], pasta: string): Promise<ResultadoBambu> {
  return new Promise((ok, falha) => {
    const exe = lerAjustes().bambu;
    if (!exe || !fs.existsSync(exe)) return falha(new ErroFatiar('Bambu Studio não encontrado. Confira o caminho em Ajustes.'));
    const arq = path.join(pasta, 'result.json');
    fs.rmSync(arq, { force: true });
    const inicio = Date.now();
    const resumo = args.filter((a) => !a.startsWith('--') || ['--slice', '--repetitions', '--export-3mf'].includes(a)).map((a) => path.basename(a)).join(' ');
    const negar = (msg: string, dados?: Record<string, unknown>) => {
      logErro('bambu', `${msg} (${tempo(Date.now() - inicio)})`, { args, ...dados });
      falha(new ErroFatiar(msg));
    };
    const filho = spawn(exe, [...args, '--outputdir', pasta], { windowsHide: true, stdio: 'ignore' });
    let estourou = false;
    const relogio = setTimeout(() => {
      estourou = true;
      filho.kill();
    }, LIMITE_MS);
    filho.on('error', (e) => {
      clearTimeout(relogio);
      negar(`Não consegui abrir o Bambu Studio: ${e.message}`);
    });
    filho.on('close', (codigo) => {
      clearTimeout(relogio);
      let r: ResultadoBambu;
      try {
        r = JSON.parse(fs.readFileSync(arq, 'utf8')) as ResultadoBambu;
      } catch {
        return negar(estourou ? `O Bambu Studio passou de ${LIMITE_MS / 60000} minutos e foi interrompido.` : `O Bambu Studio fechou sem responder (código ${codigo}).`, { codigo_saida: codigo });
      }
      if (r.return_code !== 0) return negar(`O Bambu Studio recusou: ${r.error_string ?? 'erro desconhecido'}`, { resultado: r });
      logInfo('bambu', `ok em ${tempo(Date.now() - inicio)}: ${resumo}`, r.sliced_count ? { cabem: r.sliced_count } : undefined);
      ok(r);
    });
  });
}

/** Os .gcode.3mf que o próprio Studio gravou: esses podem ser refeitos; os seus, não. */
const REGISTRO = path.join(DADOS, 'fatiados.json');

function registro(): Record<string, number> {
  try {
    return JSON.parse(fs.readFileSync(REGISTRO, 'utf8')) as Record<string, number>;
  } catch {
    return {};
  }
}

/** Onde gravar: ao lado do 3MF. Se já existe um .gcode.3mf que você exportou à mão, ele fica intacto. */
function destinoDe(entrada: string): string {
  const base = entrada.replace(/\.3mf$/i, '');
  const reg = registro();
  for (let i = 1; ; i++) {
    const alvo = i === 1 ? `${base}.gcode.3mf` : `${base} (Studio${i > 2 ? ` ${i - 1}` : ''}).gcode.3mf`;
    if (!fs.existsSync(alvo)) return alvo;
    if (reg[path.resolve(alvo).toLowerCase()] === Math.round(fs.statSync(alvo).mtimeMs)) return alvo;
  }
}

function registrar(arquivo: string) {
  const reg = registro();
  for (const k of Object.keys(reg)) if (!fs.existsSync(k)) delete reg[k];
  reg[path.resolve(arquivo).toLowerCase()] = Math.round(fs.statSync(arquivo).mtimeMs);
  fs.writeFileSync(REGISTRO, JSON.stringify(reg, null, 1));
}

/** A pasta mudou de nome: os arquivos que o Studio gerou lá continuam sendo dele. */
export function moverRegistro(de: string, para: string) {
  const reg = registro();
  const antes = path.resolve(de).toLowerCase() + path.sep;
  const depois = path.resolve(para).toLowerCase() + path.sep;
  let mudou = false;
  for (const [k, v] of Object.entries(reg)) {
    if (!k.startsWith(antes)) continue;
    delete reg[k];
    reg[depois + k.slice(antes.length)] = v;
    mudou = true;
  }
  if (mudou) fs.writeFileSync(REGISTRO, JSON.stringify(reg, null, 1));
}

let fila: Promise<unknown> = Promise.resolve();
let contador = 0;

/** Fatia um 3MF no Bambu Studio e grava o .gcode.3mf ao lado. Um por vez. */
export function fatiar(entrada: string, perfil?: Partial<PerfilFatia> | null): Promise<Fatiamento> {
  const tarefa = fila.then(() => fatiarAgora(entrada, perfilDe(perfil)));
  fila = tarefa.catch(() => {});
  return tarefa;
}

async function fatiarAgora(entrada: string, perfil: PerfilFatia): Promise<Fatiamento> {
  if (!fs.existsSync(entrada)) throw new ErroFatiar('O 3MF para fatiar não está mais na pasta.');
  if (/\.gcode\.3mf$/i.test(entrada)) throw new ErroFatiar('Esse arquivo já está fatiado.');

  const pasta = pastaTemp('fatia');
  try {
    const { perfis, processo } = argsPerfis(pasta, perfil);
    const avisos: string[] = [];
    const { projeto, pausas } = await paraProjeto(entrada, pasta, perfis, processo, avisos);

    // 2ª passada: fatia.
    const r = await rodarBambu([...perfis, '--slice', '0', '--export-3mf', 'fatiado.gcode.3mf', projeto], pasta);
    const mesa = r.sliced_plates?.[0];
    if (!mesa) throw new ErroFatiar('O Bambu Studio não devolveu a mesa fatiada.');
    if (mesa.warning_message) avisos.push(`Bambu Studio: ${mesa.warning_message}`);
    const destino = destinoDe(entrada);
    fs.copyFileSync(path.join(pasta, 'fatiado.gcode.3mf'), destino);
    registrar(destino);
    return {
      arquivo: destino,
      gramas: gramasDe(mesa),
      minutos: Math.round((mesa.total_predication ?? 0) / 60),
      pausas,
      processo: perfil.processo,
      filamento: perfil.filamento,
      avisos,
    };
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

function pastaTemp(prefixo: string): string {
  const pasta = path.join(TEMP, `${prefixo}-${Date.now()}-${++contador}`);
  fs.mkdirSync(pasta, { recursive: true });
  return pasta;
}

const gramasDe = (mesa: { filaments?: { total_used_g?: number }[] }) =>
  Math.round((mesa.filaments ?? []).reduce((s, f) => s + (f.total_used_g ?? 0), 0) * 100) / 100;

/** Os perfis (impressora, processo, filamento) gravados na pasta, prontos para a linha de comando. */
function argsPerfis(pasta: string, perfil: PerfilFatia): { perfis: string[]; processo: Json } {
  if (!perfil.processo || !perfil.filamento) throw new ErroFatiar('Escolha os perfis de fatiamento em Ajustes.');
  const maquina = resolver('machine', maquinaAtual());
  const processo = resolver('process', perfil.processo);
  const filamento = resolver('filament', perfil.filamento);
  const arq = (nome: string, d: Json) => {
    const p = path.join(pasta, nome);
    fs.writeFileSync(p, JSON.stringify(d));
    return p;
  };
  return {
    perfis: [
      '--load-settings',
      `${arq('maquina.json', maquina)};${arq('processo.json', processo)}`,
      '--load-filaments',
      arq('filamento.json', filamento),
    ],
    processo,
  };
}

/**
 * 1ª passada: o 3MF vira projeto do Bambu (só assim ele aceita as pausas por camada), com
 * as pausas das trocas de cor que a macro pediu (o _trocas.txt) na camada certa do perfil.
 */
async function paraProjeto(
  entrada: string,
  pasta: string,
  perfis: string[],
  processo: Json,
  avisos: string[],
): Promise<{ projeto: string; pausas: number }> {
  await rodarBambu([...perfis, '--export-3mf', 'projeto.3mf', entrada], pasta);
  const projeto = path.join(pasta, 'projeto.3mf');
  let pausas = 0;
  const trocas = entrada.replace(/\.3mf$/i, '_trocas.txt');
  let bytes: Uint8Array = new Uint8Array(fs.readFileSync(projeto));
  const jaTem = lerDo3mf(bytes, 'Metadata/custom_gcode_per_layer.xml');
  if (jaTem) {
    pausas = (jaTem.match(/<layer /g) ?? []).length;
  } else if (fs.existsSync(trocas)) {
    const plano = lerTrocas(fs.readFileSync(trocas, 'utf8'));
    const camada = Number(processo.layer_height) || 0.2;
    const primeira = Number(processo.initial_layer_print_height) || camada;
    const topos = plano.eventos.map((e) => {
      const t = topoAcimaDe(e.acima_de, camada, primeira);
      if (!t.exato) {
        avisos.push(
          `A troca acima de ${e.acima_de.toFixed(2)} mm não cai numa divisa de camada com ${camada} mm: uma camada sai misturada. ` +
            `A macro foi feita para camada ${plano.camada ?? '?'} mm; use um perfil com essa camada.`,
        );
      }
      return t.topo;
    });
    if (topos.length) {
      bytes = gravarNo3mf(bytes, 'Metadata/custom_gcode_per_layer.xml', xmlPausas(topos));
      fs.writeFileSync(projeto, bytes);
      pausas = new Set(topos).size;
    }
  }
  return { projeto, pausas };
}

// ---------------------------------------------------------------- peças prontas

const contarPausas = (bytes: Uint8Array) => (lerDo3mf(bytes, 'Metadata/custom_gcode_per_layer.xml')?.match(/<layer /g) ?? []).length;

/** Um caminho livre: o próprio, se não existe ou se foi o Studio que gravou; senão "nome (2)". */
function livre(alvo: string): string {
  const ext = alvo.match(/(\.gcode)?\.3mf$/i)?.[0] ?? path.extname(alvo);
  const base = alvo.slice(0, alvo.length - ext.length);
  const reg = registro();
  for (let i = 1; ; i++) {
    const a = i === 1 ? alvo : `${base} (${i})${ext}`;
    if (!fs.existsSync(a)) return a;
    if (reg[path.resolve(a).toLowerCase()] === Math.round(fs.statSync(a).mtimeMs)) return a;
  }
}

export interface Preparo {
  /** O projeto do Bambu Studio que vale para o produto. */
  arquivo: string;
  /** true quando o 3MF não era projeto do Bambu e o Studio montou um com os perfis. */
  convertido: boolean;
  pausas: number;
  mesas: number;
  avisos: string[];
}

/**
 * Traz o 3MF de uma peça pronta para a pasta do produto. Projeto do Bambu Studio entra como
 * está (com as pausas e as configurações dele). Um .gcode.3mf perde só o G-code. Um 3MF
 * sem configurações (FreeCAD, Thingiverse) vira projeto com os perfis dos Ajustes.
 * O arquivo de origem nunca é mexido.
 */
export function prepararPronta(origem: string, pasta: string, perfil?: Partial<PerfilFatia> | null): Promise<Preparo> {
  const tarefa = fila.then(() => prepararAgora(origem, pasta, perfil));
  fila = tarefa.catch(() => {});
  return tarefa;
}

async function prepararAgora(origem: string, pasta: string, perfil?: Partial<PerfilFatia> | null): Promise<Preparo> {
  if (!fs.existsSync(origem)) throw new ErroFatiar('Não achei esse 3MF. Ele foi movido?');
  if (!/\.3mf$/i.test(origem)) throw new ErroFatiar('Escolha um arquivo .3mf.');
  fs.mkdirSync(pasta, { recursive: true });
  const avisos: string[] = [];
  const gcode = /\.gcode\.3mf$/i.test(origem);
  const nome = path.basename(origem).replace(/(\.gcode)?\.3mf$/i, '');
  const dentro = path.resolve(path.dirname(origem)).toLowerCase() === path.resolve(pasta).toLowerCase();
  let bytes: Uint8Array = new Uint8Array(fs.readFileSync(origem));
  if (gcode) bytes = semGcode(bytes);

  let mesas = mesasDoProjeto(bytes);
  let arquivo: string;
  let convertido = false;
  if (mesas) {
    if (dentro && !gcode) arquivo = origem;
    else {
      arquivo = livre(path.join(pasta, `${nome}.3mf`));
      fs.writeFileSync(arquivo, bytes);
      registrar(arquivo);
    }
  } else {
    // Sem configurações do Bambu: guarda o original e monta o projeto ao lado.
    if (!dentro) fs.copyFileSync(origem, livre(path.join(pasta, path.basename(origem))));
    const p = perfilDe(perfil);
    const temp = pastaTemp('pronta');
    try {
      const { perfis, processo } = argsPerfis(temp, p);
      const { projeto } = await paraProjeto(origem, temp, perfis, processo, avisos);
      arquivo = livre(path.join(pasta, `${nome} (Bambu).3mf`));
      fs.copyFileSync(projeto, arquivo);
      registrar(arquivo);
      convertido = true;
      bytes = new Uint8Array(fs.readFileSync(arquivo));
      mesas = Math.max(1, mesasDoProjeto(bytes));
      avisos.push(`O 3MF não tinha as configurações do Bambu Studio: montei o projeto com ${p.processo} e ${p.filamento}.`);
    } finally {
      fs.rmSync(temp, { recursive: true, force: true });
    }
  }
  if (mesas > 1) avisos.push(`O 3MF tem ${mesas} mesas. Nos pedidos entra só a mesa 1: deixe a peça inteira nela.`);
  return { arquivo, convertido, pausas: contarPausas(bytes), mesas, avisos };
}

export interface PedidoMesas {
  /** Projeto do Bambu Studio da peça pronta. */
  arquivo: string;
  /** Unidades que o 3MF já traz. */
  porArquivo: number;
  qtd: number;
  /** Cópias que cabem numa mesa, se já se sabe. */
  cabem: number | null;
  destino: string;
  /** Começo do nome dos arquivos. */
  nome: string;
}

export interface Montagem {
  mesas: MesaGerada[];
  plano: PlanoMesas;
  /** Cópias por mesa que o Bambu Studio aceitou (null = não chegou a encher uma mesa). */
  cabem: number | null;
  gramas: number;
  minutos: number;
  pausas: number;
  avisos: string[];
}

/** Na primeira vez, até quantas cópias tentar numa mesa (mais que isso fica lento). */
const PROVA_MAX = 100;

/**
 * Monta as mesas de um pedido de peça pronta: o Bambu Studio copia a peça quantas vezes
 * for preciso, organiza na mesa e fatia, com as configurações e as pausas do próprio 3MF.
 * Quando não cabe tudo, ele diz quantas couberam; aí o pedido se divide em mesas equilibradas.
 */
export function montarMesas(m: PedidoMesas): Promise<Montagem> {
  const tarefa = fila.then(() => montarAgora(m));
  fila = tarefa.catch(() => {});
  return tarefa;
}

async function montarAgora(m: PedidoMesas): Promise<Montagem> {
  if (!m.arquivo || !fs.existsSync(m.arquivo)) throw new ErroFatiar('O 3MF da peça não está mais na pasta do produto.');
  const bytes = new Uint8Array(fs.readFileSync(m.arquivo));
  const avisos: string[] = [];
  const mesasProjeto = mesasDoProjeto(bytes);
  if (!mesasProjeto) throw new ErroFatiar('Esse 3MF não é um projeto do Bambu Studio. Escolha o arquivo de novo na página da peça.');
  if (mesasProjeto > 1) avisos.push(`O 3MF tem ${mesasProjeto} mesas; só a mesa 1 entrou no pedido.`);

  const pasta = pastaTemp('mesas');
  try {
    const feitos = new Map<number, { dir: string; gramas: number; minutos: number }>();
    let cabem = m.cabem && m.cabem > 0 ? m.cabem : null;
    let aprendeu = false;

    const rodar = async (copias: number): Promise<number> => {
      const dir = path.join(pasta, `c${copias}`);
      fs.mkdirSync(dir, { recursive: true });
      const r = await rodarBambu(['--repetitions', String(copias), '--slice', '1', '--export-3mf', 'mesa.gcode.3mf', m.arquivo], dir);
      const couberam = Math.min(copias, Number(r.sliced_count ?? copias) || 0);
      const mesa = r.sliced_plates?.[0];
      if (!couberam || !mesa) throw new ErroFatiar('A peça não cabe na mesa da impressora.');
      const aviso = mesa.warning_message ? `Bambu Studio: ${mesa.warning_message}` : '';
      if (aviso && !avisos.includes(aviso)) avisos.push(aviso);
      feitos.set(couberam, { dir, gramas: gramasDe(mesa), minutos: Math.round((mesa.total_predication ?? 0) / 60) });
      return couberam;
    };

    let plano = planoMesas(m.qtd, m.porArquivo, cabem ?? PROVA_MAX);
    for (let volta = 0; volta < 6; volta++) {
      let mudou = false;
      for (const mesa of plano.mesas) {
        if (feitos.has(mesa.copias)) continue;
        const k = await rodar(mesa.copias);
        if (k < mesa.copias) {
          cabem = k;
          aprendeu = true;
          mudou = true;
          break;
        }
      }
      if (!mudou) break;
      plano = planoMesas(m.qtd, m.porArquivo, cabem);
    }
    if (plano.mesas.some((x) => !feitos.has(x.copias))) throw new ErroFatiar('O Bambu Studio não conseguiu organizar as mesas.');

    fs.mkdirSync(m.destino, { recursive: true });
    const porArquivo = Math.max(1, Math.floor(m.porArquivo) || 1);
    const mesas: MesaGerada[] = [];
    for (const x of plano.mesas) {
      const f = feitos.get(x.copias)!;
      const unidades = x.copias * porArquivo;
      const nome = `${m.nome} - ${unidades} un${x.vezes > 1 ? ` - imprimir ${x.vezes}x` : ''}`;
      const fatiado = livre(path.join(m.destino, `${nome}.gcode.3mf`));
      fs.copyFileSync(path.join(f.dir, 'mesa.gcode.3mf'), fatiado);
      registrar(fatiado);
      const projeto = livre(path.join(m.destino, `${nome}.3mf`));
      fs.writeFileSync(projeto, semGcode(new Uint8Array(fs.readFileSync(fatiado))));
      registrar(projeto);
      mesas.push({ fatiado, projeto, unidades, vezes: x.vezes, gramas: f.gramas, minutos: f.minutos });
    }
    return {
      mesas,
      plano,
      cabem: aprendeu ? cabem : (m.cabem ?? null),
      gramas: Math.round(mesas.reduce((s, x) => s + x.gramas * x.vezes, 0) * 100) / 100,
      minutos: mesas.reduce((s, x) => s + x.minutos * x.vezes, 0),
      pausas: contarPausas(bytes),
      avisos,
    };
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

/** "2 h 05 min" ou "17 min". */
export function duracao(minutos: number): string {
  const m = Math.round(minutos);
  return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min` : `${m} min`;
}

/** O resumo de uma montagem, para a tela e para o pedido. */
export function textoMesas(t: Montagem, qtd: number): string {
  const g = (x: number) => x.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  const total = t.mesas.reduce((s, x) => s + x.vezes, 0);
  const sobra = t.plano.sobra > 0 ? ` (sai${t.plano.sobra > 1 ? 'em' : ''} ${t.plano.sobra} a mais: o 3MF traz ${t.plano.unidades / t.plano.copias} por cópia)` : '';
  return [
    `${qtd} un. em ${total === 1 ? '1 mesa' : `${total} mesas`}${sobra}. Total: ${g(t.gramas)} g · ${duracao(t.minutos)} de impressora.`,
    ...t.mesas.map((x) => `• ${x.vezes > 1 ? `${x.vezes} mesas iguais` : '1 mesa'} com ${x.unidades} un.: ${g(x.gramas)} g · ${duracao(x.minutos)} cada`),
    t.pausas ? `Com ${t.pausas === 1 ? 'a pausa' : `as ${t.pausas} pausas`} do 3MF original.` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

/** Uma linha para o resumo da geração. */
export function textoFatia(f: Fatiamento): string {
  const n = (x: number) => x.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  const h = f.minutos >= 60 ? `${Math.floor(f.minutos / 60)} h ${f.minutos % 60} min` : `${f.minutos} min`;
  const p = f.pausas ? `, ${f.pausas === 1 ? '1 pausa' : `${f.pausas} pausas`} na troca de cor` : '';
  return `Fatiado no Bambu Studio (${f.processo}): ${n(f.gramas)} g · ${h}${p}. Pronto: ${path.basename(f.arquivo)}`;
}

export function rotasFatiador(app: FastifyInstance) {
  app.get('/api/fatiador/perfis', () => listarPerfis());
}
