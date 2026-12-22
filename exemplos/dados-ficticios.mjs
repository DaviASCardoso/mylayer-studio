// Preenche uma instância de demonstração do MyLayer Studio com dados 100% fictícios.
//
//   1. Suba o servidor com uma pasta de dados vazia e outra porta (veja o README):
//        MYLAYER_DADOS=./dados-demo MYLAYER_PORTA=4599 pnpm start
//   2. Em outro terminal:  MYLAYER_PORTA=4599 node exemplos/dados-ficticios.mjs
//
// Nomes, clientes, marcas e preços foram inventados. Rode uma vez só, numa pasta de dados nova.
const PORTA = Number(process.env.MYLAYER_PORTA ?? 4599);
if (PORTA === 4517) {
  console.error('A porta 4517 é a padrão, a da pasta data/ de verdade. Use uma instância de demonstração em outra porta.');
  process.exit(1);
}
const B = `http://127.0.0.1:${PORTA}/api`;
async function api(metodo, rota, corpo) {
  const r = await fetch(B + rota, {
    method: metodo,
    headers: corpo ? { 'content-type': 'application/json' } : {},
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const t = await r.text();
  if (!r.ok) throw new Error(`${metodo} ${rota} -> ${r.status}: ${t.slice(0, 300)}`);
  return t ? JSON.parse(t) : null;
}
const post = (r, c) => api('POST', r, c);
const put = (r, c) => api('PUT', r, c);

const dia = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};

// Filamentos e materiais (marcas e preços inventados)
const fil = {};
for (const f of [
  ['roxo', { marca: 'Marca Exemplo', material: 'PLA', cor_nome: 'Roxo', cor_hex: '#52489C', peso_rolo_g: 1000, preco_rolo: 89.9 }],
  ['branco', { marca: 'Marca Exemplo', material: 'PLA', cor_nome: 'Branco', cor_hex: '#F4F4F2', peso_rolo_g: 1000, preco_rolo: 84.9 }],
  ['preto', { marca: 'Filamentos Demo', material: 'PETG', cor_nome: 'Preto', cor_hex: '#1E1E24', peso_rolo_g: 1000, preco_rolo: 99.9 }],
  ['dourado', { marca: 'Filamentos Demo', material: 'PLA Silk', cor_nome: 'Dourado', cor_hex: '#C9A227', peso_rolo_g: 1000, preco_rolo: 119.9 }],
  ['verde', { marca: 'Marca Exemplo', material: 'PLA', cor_nome: 'Verde-água', cor_hex: '#3FB8AF', peso_rolo_g: 1000, preco_rolo: 89.9 }],
]) fil[f[0]] = (await post('/t/filamentos', f[1])).id;

const mat = {};
for (const m of [
  ['argola', { nome: 'Argola de chaveiro 25 mm', categoria: 'Ferragens', qtd_pacote: 100, preco_pacote: 24.9 }],
  ['ima', { nome: 'Ímã de neodímio 10 × 3 mm', categoria: 'Ferragens', qtd_pacote: 50, preco_pacote: 32.0 }],
  ['saquinho', { nome: 'Saquinho de embalagem 10 × 15', categoria: 'Embalagem', qtd_pacote: 100, preco_pacote: 17.5 }],
  ['caixa', { nome: 'Caixa kraft pequena', categoria: 'Embalagem', qtd_pacote: 25, preco_pacote: 42.0 }],
]) mat[m[0]] = (await post('/t/materiais', m[1])).id;

// Peças prontas (sem arquivo 3MF: só ficha e preço, para a tela de custos)
const prod = {};
for (const p of [
  ['portacopos', { nome: 'Porta-copos hexagonal (jogo com 4)', tipo: 'fixo', preco: 39.9,
    ficha: { filamentos: [{ filamento_id: fil.preto, gramas: 48 }], minutos: 95, materiais: [{ material_id: mat.saquinho, qtd: 1 }], minutos_trabalho: 5 } }],
  ['suporte', { nome: 'Suporte de celular articulado', tipo: 'fixo', preco: 34.9,
    ficha: { filamentos: [{ filamento_id: fil.roxo, gramas: 62 }], minutos: 140, materiais: [{ material_id: mat.caixa, qtd: 1 }], minutos_trabalho: 8 } }],
  ['vaso', { nome: 'Vaso facetado pequeno', tipo: 'fixo', preco: 29.9,
    ficha: { filamentos: [{ filamento_id: fil.verde, gramas: 55 }], minutos: 120, materiais: [], minutos_trabalho: 3 } }],
]) prod[p[0]] = (await post('/produtos', p[1])).id;

// Projetos sob medida
const p1 = await post('/projetos', { titulo: 'Troféu do torneio de xadrez da escola (exemplo)', cliente_nome: 'Escola Fictícia Aurora', prazo: dia(9), valor: 320,
  briefing: '8 troféus em formato de rei, base com plaquinha gravada. Dourado na peça e preto na base.' });
const p2 = await post('/projetos', { titulo: 'Peça de reposição para trilho de gaveta', cliente_nome: 'Carlos Demo', prazo: dia(4), valor: 45,
  briefing: 'Cliente mandou foto da peça quebrada com régua do lado. Precisa aguentar peso: PETG.' });
const p3 = await post('/projetos', { titulo: 'Letreiro com logo para balcão', cliente_nome: 'Café Exemplo', prazo: dia(15), valor: 180,
  briefing: 'Logo em relevo, 30 cm de largura, duas cores.' });
const p4 = await post('/projetos', { titulo: 'Topo de bolo personalizado', cliente_nome: 'Marina Exemplo', prazo: dia(-3), valor: 60,
  briefing: 'Nome e idade, branco com detalhe roxo.' });

async function marcarTarefas(p, n) {
  for (const t of p.tarefas.slice(0, n)) await put(`/t/tarefas/${t.id}`, { feita: 1 });
}
await marcarTarefas(p1, 3);
await post(`/projetos/${p1.id}/testes`, { impresso_em: dia(-6), resultado: 'falhou', motivo: 'Coroa do rei saiu fina demais e quebrou ao tirar o suporte', gramas: 41, minutos: 88, filamento_id: fil.dourado });
await post(`/projetos/${p1.id}/testes`, { impresso_em: dia(-4), resultado: 'ok', nota: 'Coroa engrossada para 2 mm', gramas: 44, minutos: 92, filamento_id: fil.dourado });
await put(`/projetos/${p1.id}`, { orcamento: { qtd: 8, final_gramas: null, final_minutos: null, final_filamento_id: fil.dourado, materiais: [{ material_id: mat.caixa, qtd: 1 }], avulsos: [{ descricao: 'Plaquinhas gravadas (terceirizado)', valor: 48 }], canal_id: null } });

await marcarTarefas(p2, 5);
await post(`/projetos/${p2.id}/testes`, { impresso_em: dia(-2), resultado: 'ok', nota: 'Encaixe perfeito na primeira', gramas: 12, minutos: 35, filamento_id: fil.preto });
await put(`/projetos/${p2.id}`, { status: 'aguardando', espera: 'Aprovar a foto da peça encaixada' });

await marcarTarefas(p3, 1);

await marcarTarefas(p4, 7);
await put(`/projetos/${p4.id}`, { status: 'concluido', pago_em: dia(-3),
  orcamento: { qtd: 1, final_gramas: 22, final_minutos: 50, final_filamento_id: fil.branco, materiais: [{ material_id: mat.saquinho, qtd: 1 }], avulsos: [], canal_id: null } });

// Pedidos
const canais = await api('GET', '/t/canais');
const shopee = canais.find((c) => c.nome === 'Shopee')?.id;
const direta = canais.find((c) => c.nome === 'Venda direta')?.id;

const ped1 = await post('/pedidos', { cliente_nome: 'Júlia Teste', canal_id: shopee, prazo: dia(2), obs: 'Pedido de exemplo' });
await post(`/pedidos/${ped1.id}/itens`, { produto_id: prod.portacopos, qtd: 2 });
await post(`/pedidos/${ped1.id}/itens`, { descricao: 'Chaveiro com nome · Ana, Bia, Caio', qtd: 3, preco_unit: 12.9 });

const ped2 = await post('/pedidos', { cliente_nome: 'Loja Fictícia Presentes', canal_id: direta, prazo: dia(6), obs: 'Revenda: 10 suportes' });
await post(`/pedidos/${ped2.id}/itens`, { produto_id: prod.suporte, qtd: 10 });
await put(`/pedidos/${ped2.id}`, { status: 'producao' });

const ped3 = await post('/pedidos', { cliente_nome: 'Pedro Exemplo', canal_id: shopee, prazo: dia(1) });
await post(`/pedidos/${ped3.id}/itens`, { produto_id: prod.vaso, qtd: 1 });
await put(`/pedidos/${ped3.id}`, { status: 'pronto' });

const ped4 = await post('/pedidos', { cliente_nome: 'Escola Fictícia Aurora', canal_id: direta, prazo: dia(9) });
await post(`/pedidos/${ped4.id}/itens`, { projeto_id: p1.id, qtd: 8 });

console.log(JSON.stringify({ fil, mat, prod, projetos: [p1.id, p2.id, p3.id, p4.id], pedidos: [ped1.id, ped2.id, ped3.id, ped4.id] }));
