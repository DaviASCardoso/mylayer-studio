import type { Info3mf } from './tresmf.ts';
import type { AnalisePreco, FaixaPreco, ParametrosCusto, ResultadoCusto } from './custos.ts';
import type { Fatiamento } from './fatiar.ts';

/**
 * De quem é a vez. O andamento em si vem da lista de tarefas:
 * a próxima tarefa por fazer é o status do projeto.
 */
export type StatusProjeto = 'andamento' | 'aguardando' | 'concluido';

export const STATUS_PROJETO: { id: StatusProjeto; nome: string; dica: string }[] = [
  { id: 'andamento', nome: 'Com você', dica: 'A próxima tarefa é sua' },
  { id: 'aguardando', nome: 'Aguardando o cliente', dica: 'Parado até o cliente responder' },
  { id: 'concluido', nome: 'Concluído', dica: 'Entregue e encerrado' },
];

export type ResultadoTeste = 'pendente' | 'ok' | 'falhou';

export interface Cliente {
  id: number;
  nome: string;
  contato: string;
  obs: string;
  criado_em: string;
}

export interface Filamento {
  id: number;
  marca: string;
  material: string;
  cor_nome: string;
  cor_hex: string;
  peso_rolo_g: number;
  preco_rolo: number;
  /** Anúncio onde você compra esse filamento. */
  link: string;
  ativo: boolean;
  obs: string;
}

export interface Material {
  id: number;
  nome: string;
  categoria: string;
  qtd_pacote: number;
  preco_pacote: number;
  /** Anúncio onde você compra esse material. */
  link: string;
  /** Endereço da imagem do anúncio, usada como miniatura. */
  imagem: string;
  ativo: boolean;
}

export interface Canal {
  id: number;
  nome: string;
  comissao_pct: number;
  taxa_fixa: number;
  imposto_pct: number;
  ativo: boolean;
}

export interface Tarefa {
  id: number;
  projeto_id: number;
  texto: string;
  feita: boolean;
  ordem: number;
}

/** Um teste impresso de um projeto sob medida, cadastrado à mão. */
export interface Teste {
  id: number;
  projeto_id: number;
  /** Teste 1, 2, 3... dentro do projeto. */
  numero: number;
  /** Dia em que foi impresso (AAAA-MM-DD). */
  impresso_em: string | null;
  resultado: ResultadoTeste;
  motivo: string;
  /** O que foi testado ou mudou neste teste. */
  nota: string;
  gramas: number | null;
  minutos: number | null;
  filamento_id: number | null;
  foto: string;
  criado_em: string;
  /** Custo deste teste (filamento, energia, máquina). Vem no detalhe do projeto. */
  custo?: number;
}

export interface CustoAvulso {
  descricao: string;
  valor: number;
  /** true: o valor se repete em cada peça; false: entra uma vez no projeto. */
  por_peca: boolean;
}

/** O que você define na aba Custos de um projeto sob medida. */
export interface OrcamentoProjeto {
  qtd: number;
  /** O que a produção final gastou, somando todas as unidades. */
  final_gramas: number | null;
  final_minutos: number | null;
  /** Filamento da produção final. null = preço médio dos filamentos. */
  final_filamento_id: number | null;
  /** Materiais por peça (argola, ímã, embalagem...). */
  materiais: { material_id: number; qtd: number }[];
  avulsos: CustoAvulso[];
  /** Por onde foi vendido, para descontar as taxas. null = direto, sem taxas. */
  canal_id: number | null;
}

export const ORCAMENTO_VAZIO: OrcamentoProjeto = {
  qtd: 1,
  final_gramas: null,
  final_minutos: null,
  final_filamento_id: null,
  materiais: [],
  avulsos: [],
  canal_id: null,
};

/** A conta do projeto, calculada pelo servidor. */
export interface CustosProjeto {
  testes: number;
  n_testes: number;
  /** A produção final ainda não tem gramas nem tempo: a impressão não entra na conta. */
  final_sem_dados: boolean;
  /** Imprimir todas as unidades finais. */
  impressao_total: number;
  impressao_peca: number;
  materiais_peca: number;
  avulsos_peca: number;
  por_peca: number;
  qtd: number;
  producao: number;
  avulsos_fixos: number;
  total: number;
  margem_pct: number;
  /** Preço total para a margem desejada, já com as taxas do canal. */
  sugerido: number | null;
  venda: AnalisePreco | null;
}

export interface Projeto {
  id: number;
  codigo: string;
  titulo: string;
  cliente_id: number | null;
  status: StatusProjeto;
  /** O que falta o cliente responder, quando o projeto está aguardando. */
  espera: string;
  briefing: string;
  prazo: string | null;
  /** Por quanto o projeto foi vendido (o total, todas as peças). */
  valor: number;
  /** Dia em que o cliente pagou (AAAA-MM-DD). null = ainda não pagou. Entra no lucro do mês desse dia. */
  pago_em: string | null;
  orcamento: OrcamentoProjeto;
  pasta: string;
  arquivado: boolean;
  ordem: number;
  criado_em: string;
  atualizado_em: string;
}

export interface ProjetoResumo extends Projeto {
  cliente_nome: string | null;
  tarefas_total: number;
  tarefas_feitas: number;
  /** A primeira tarefa ainda por fazer: é o status específico do projeto. */
  proxima_tarefa: string | null;
  /** Quantos testes impressos foram cadastrados. */
  testes: number;
  /** O 3MF mais recente da pasta, para a miniatura. */
  capa: string | null;
  capa_marca: string | null;
  custos: CustosProjeto;
}

export interface ArquivoPasta {
  nome: string;
  /** Caminho relativo à pasta do projeto. */
  rel: string;
  caminho: string;
  tamanho: number;
  alterado: string;
  ext: string;
}

export interface ProjetoDetalhe extends ProjetoResumo {
  tarefas: Tarefa[];
  lista_testes: Teste[];
  arquivos: ArquivoPasta[];
  pasta_existe: boolean;
}

export type TipoCampo = 'texto' | 'numero' | 'bool' | 'escolha' | 'fonte' | 'arquivo' | 'cor';

export interface CampoMacro {
  nome: string;
  rotulo: string;
  tipo: TipoCampo;
  grupo: string;
  opcoes?: string[];
  dica?: string;
  /** Nome de um campo booleano que liga ou desliga este. */
  depende?: string;
  /** true quando o campo aceita ficar vazio. */
  opcional?: boolean;
  /** Texto com várias linhas (ex.: uma lista de nomes, um por linha). */
  multilinha?: boolean;
  inteiro?: boolean;
  min?: number;
  max?: number;
  passo?: number;
  /** Para escolhas cujo valor guardado é diferente do texto mostrado. */
  rotulos?: Record<string, string>;
  filtro?: string;
  padrao: unknown;
}

export interface ProdutoResumo extends Produto {
  custo: ResultadoCusto;
}

export interface ProdutoDetalhe extends ProdutoResumo {
  descricao: DescricaoMacro | null;
  predefinicoes: Predefinicao[];
  pasta_existe: boolean;
  arquivos: ArquivoPasta[];
}

export interface Geracao extends ResultadoGerar {
  nome: string;
  ok: boolean;
  erro?: string;
}

export interface ItemFila extends Item {
  pedido_codigo: string;
  cliente_nome: string | null;
  prazo: string | null;
  pasta: string;
  produto_nome: string | null;
  produto_tipo: 'macro' | 'fixo' | null;
  capa: string | null;
}

export interface Inicio {
  hoje: string;
  pedidos: (PedidoResumo & { faltam: number })[];
  projetos: ProjetoResumo[];
  a_imprimir: number;
  mes: { faturamento: number; custo: number; lucro: number; pecas: number; /** Projetos sob medida pagos no mês. */ projetos_pagos: number };
  vazio: boolean;
}

export interface DescricaoMacro {
  arquivo: string;
  nome: string;
  titulo: string;
  resumo: string;
  /** Como a ponte conversa com a macro. */
  formato: 'kit' | 'config' | 'desconhecido';
  campos: CampoMacro[];
  /** Campo que mais provavelmente recebe o nome do cliente. */
  campo_nome: string | null;
  erro?: string;
  hash: string;
}

export interface Ficha {
  filamentos: { filamento_id: number | null; gramas: number }[];
  minutos: number;
  materiais: { material_id: number; qtd: number }[];
  minutos_trabalho: number;
}

export const FICHA_VAZIA: Ficha = { filamentos: [], minutos: 0, materiais: [], minutos_trabalho: 0 };

export interface Produto {
  id: number;
  nome: string;
  tipo: 'macro' | 'fixo';
  /** Arquivo .FCMacro (só o nome). */
  macro: string;
  /** Campos mostrados no formulário do dia a dia. */
  campos_rapidos: string[];
  /** Valores que substituem os padrões da macro para este produto. */
  valores: Record<string, unknown>;
  /** 3MF pronto, para produtos sem macro (peça pronta). */
  arquivo_fixo: string;
  /** Peça pronta: quantas unidades o 3MF já traz (um kit com 4 peças = 4). */
  unidades_arquivo: number;
  /** Peça pronta: o que vai junto (argola, caixinha, manual…). */
  acompanha: string[];
  /** Peça pronta: quantas cópias do 3MF cabem numa mesa, descoberto pelo Bambu Studio. */
  mesa: CapacidadeMesa | null;
  pasta: string;
  /** Preço de uma unidade. */
  preco: number;
  /** Preço por quantidade: a partir de tantas unidades no pedido, cada uma sai por tanto. */
  faixas: FaixaPreco[];
  canal_id: number | null;
  ficha: Ficha;
  /** Perfis do Bambu Studio só deste produto. Vazio = os padrões dos Ajustes. */
  perfil_fatia: Partial<PerfilFatia>;
  capa: string;
  obs: string;
  ativo: boolean;
  criado_em: string;
}

/** Quantas cópias de um 3MF cabem na mesa. Vale enquanto o arquivo não muda. */
export interface CapacidadeMesa {
  arquivo: string;
  mtime: number;
  cabem: number;
}

/** Uma mesa montada para um pedido de peça pronta. */
export interface MesaGerada {
  /** .gcode.3mf pronto para mandar para a impressora. */
  fatiado: string;
  /** O mesmo, como projeto do Bambu Studio (sem o G-code), para conferir ou mexer. */
  projeto: string;
  /** Unidades nesta mesa. */
  unidades: number;
  /** Quantas vezes imprimir esta mesa. */
  vezes: number;
  gramas: number;
  minutos: number;
}

export interface Predefinicao {
  id: number;
  produto_id: number;
  nome: string;
  valores: Record<string, unknown>;
}

export type StatusPedido = 'aberto' | 'producao' | 'pronto' | 'enviado' | 'cancelado';

export const STATUS_PEDIDO: { id: StatusPedido; nome: string }[] = [
  { id: 'aberto', nome: 'Aberto' },
  { id: 'producao', nome: 'Em produção' },
  { id: 'pronto', nome: 'Pronto' },
  { id: 'enviado', nome: 'Enviado' },
  { id: 'cancelado', nome: 'Cancelado' },
];

export type StatusItem = 'a_gerar' | 'a_imprimir' | 'impresso';

export interface Item {
  id: number;
  pedido_id: number;
  tipo: 'produto' | 'projeto' | 'avulso';
  produto_id: number | null;
  projeto_id: number | null;
  descricao: string;
  qtd: number;
  preco_unit: number;
  /** Preço digitado à mão. Sem isso, o preço segue a tabela por quantidade do produto. */
  preco_manual: boolean;
  valores: Record<string, unknown>;
  /** Arquivos gerados para este item (caminhos absolutos). */
  arquivos: string[];
  avisos: string[];
  status: StatusItem;
  ficha: Ficha | null;
  /** Custo de uma unidade, congelado quando o item foi impresso. */
  custo: ResultadoCusto | null;
  impresso_em: string | null;
}

export interface Pedido {
  id: number;
  codigo: string;
  cliente_id: number | null;
  canal_id: number | null;
  prazo: string | null;
  status: StatusPedido;
  frete: number;
  obs: string;
  pasta: string;
  criado_em: string;
  concluido_em: string | null;
}

export interface PedidoResumo extends Pedido {
  cliente_nome: string | null;
  canal_nome: string | null;
  itens: Item[];
  total: number;
}

export interface Trabalho {
  id: string;
  tipo: 'descrever' | 'gerar';
  titulo: string;
  estado: 'fila' | 'rodando' | 'ok' | 'erro';
  log: string;
  erro?: string;
  resultado?: ResultadoGerar;
  criado_em: number;
}

export interface ResultadoGerar {
  arquivos: string[];
  avisos: string[];
  resumo: string;
  dimensoes?: [number, number, number];
  /** Preenchido quando o Studio também fatiou a peça no Bambu Studio. */
  fatiado?: Fatiamento | null;
  /** Peça pronta: as mesas montadas com a quantidade do pedido. */
  mesas?: MesaGerada[];
}

/** Perfis do Bambu Studio usados para fatiar (pelo nome, como aparecem no Bambu Studio). */
export interface PerfilFatia {
  processo: string;
  filamento: string;
}

export interface Ajustes {
  pasta_trabalho: string;
  pasta_macros: string;
  freecadcmd: string;
  freecad: string;
  bambu: string;
  tarefas_modelo: string[];
  custos: ParametrosCusto;
  tema: 'claro' | 'escuro' | 'sistema';
  /** Fatiar sozinho no Bambu Studio depois de gerar. Perfis vazios = escolha automática. */
  fatiar: PerfilFatia & { automatico: boolean };
}

export interface Estado {
  ajustes: Ajustes;
  ok: { pasta_trabalho: boolean; pasta_macros: boolean; freecadcmd: boolean; bambu: boolean };
  versao: string;
}

export interface PastaImportacao {
  nome: string;
  caminho: string;
  arquivos: number;
  tresmf: string[];
  tamanho: number;
  alterado: string;
  sugestao: Destino;
  motivo: string;
}

export type Destino = 'sob-medida' | 'catalogo' | 'acervo' | 'manter';
