import fs from 'node:fs';
import path from 'node:path';
import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import { PORTA, RAIZ } from './config.ts';
import { backupDiario } from './db.ts';
import { rotasCatalogo } from './catalogo.ts';
import { rotasImportacao } from './importacao.ts';
import { rotasPedidos } from './pedidos.ts';
import { religarPastas, rotasProjetos } from './projetos.ts';
import { rotasFatiador } from './fatiador.ts';
import { rotasSistema } from './sistema.ts';
import { aviso, erro, info, lerRegistro, PASTA_LOGS, tempo, type Nivel } from './registro.ts';

const app = Fastify({ logger: false, bodyLimit: 40 * 1024 * 1024 });

// Imagens (fotos de teste, miniaturas renderizadas) chegam como corpo binário.
app.addContentTypeParser(
  ['image/png', 'image/jpeg', 'image/webp', 'application/octet-stream'],
  { parseAs: 'buffer' },
  (_req, corpo, feito) => feito(null, corpo),
);

app.setErrorHandler((erro: Error & { statusCode?: number }, _req, reply) => {
  const status = erro.statusCode && erro.statusCode >= 400 ? erro.statusCode : 500;
  if (status >= 500) erroInterno.set(_req.id, erro.stack ?? String(erro));
  reply.code(status).send({ erro: erro.message || 'Erro inesperado.' });
});

// Todo erro que aparece na tela fica no registro (data/logs), com o detalhe que o toast esconde.
const erroInterno = new Map<string, string>();
app.addHook('onSend', async (req, reply, corpo) => {
  if (!req.url.startsWith('/api/') || req.url.startsWith('/api/registro')) return corpo;
  const status = reply.statusCode;
  const dur = reply.elapsedTime;
  if (status >= 400) {
    let msg = '';
    let detalhe: unknown;
    try {
      const j = JSON.parse(String(corpo)) as { erro?: string; detalhe?: unknown };
      msg = j.erro ?? '';
      detalhe = j.detalhe;
    } catch {
      msg = String(corpo).slice(0, 300);
    }
    const pilha = erroInterno.get(req.id);
    erroInterno.delete(req.id);
    (status >= 500 ? erro : aviso)('tela', `${req.method} ${req.url} → ${status} em ${tempo(dur)}: ${msg}`, {
      ...(req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body) ? { corpo: req.body } : {}),
      ...(detalhe ? { detalhe } : {}),
      ...(pilha ? { pilha } : {}),
    });
  } else if (dur > 15000) {
    info('tela', `${req.method} ${req.url} levou ${tempo(dur)}`);
  }
  return corpo;
});

app.get('/api/registro', (req) => {
  const q = req.query as { limite?: string; nivel?: Nivel };
  return { pasta: PASTA_LOGS, linhas: lerRegistro(Math.min(2000, Number(q.limite) || 300), q.nivel) };
});

rotasSistema(app);
rotasProjetos(app);
rotasImportacao(app);
rotasCatalogo(app);
rotasPedidos(app);
rotasFatiador(app);

const dist = path.join(RAIZ, 'apps', 'web', 'dist');
if (fs.existsSync(dist)) {
  // wildcard (padrão): acha na hora os arquivos de um `pnpm build` novo, sem reiniciar o servidor.
  app.register(fastifyStatic, { root: dist });
  app.setNotFoundHandler((req, reply) => {
    if (req.url.startsWith('/api/')) return reply.code(404).send({ erro: 'Rota não encontrada.' });
    if (req.url.startsWith('/assets/')) return reply.code(404).send('Arquivo da interface não encontrado.');
    return reply.sendFile('index.html');
  });
}

// Registra antes de cair (o comportamento continua o mesmo: o Studio fecha).
const cair = (titulo: string) => (e: unknown) => {
  erro('studio', `${titulo}: ${(e as Error)?.message ?? String(e)}`, { pilha: (e as Error)?.stack });
  console.error(e);
  process.exit(1);
};
process.on('uncaughtException', cair('Erro não tratado'));
process.on('unhandledRejection', cair('Promessa rejeitada'));

await app.listen({ port: PORTA, host: '127.0.0.1' });
console.log(`MyLayer Studio em http://localhost:${PORTA}`);
info('studio', `Ligado em http://localhost:${PORTA}`);

religarPastas();
backupDiario().catch((e) => erro('backup', String(e)));
setInterval(() => backupDiario().catch(() => {}), 6 * 60 * 60 * 1000).unref();
