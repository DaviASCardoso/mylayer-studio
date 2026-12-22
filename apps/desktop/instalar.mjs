// Monta o MyLayer Studio.exe e instala no Windows (só para este usuário, sem pedir administrador).
//   pnpm instalar-app            monta, instala e cria os atalhos no Iniciar e na Área de Trabalho
//   pnpm instalar-app --remover  tira os atalhos e a pasta instalada (o projeto e os dados ficam)
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { packager } from '@electron/packager';
import { Resvg } from '@resvg/resvg-js';
import pngToIco from 'png-to-ico';

const NOME = 'MyLayer Studio';
const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, '..', '..');
const DESTINO = path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local'), 'Programs', NOME);
const EXE = path.join(DESTINO, `${NOME}.exe`);
const AUMID = 'br.mylayer.studio'; // o mesmo de main.cjs
const ATALHOS = [
  path.join(process.env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs', `${NOME}.lnk`),
  path.join(execFileSync('powershell', ['-NoProfile', '-Command', "[Environment]::GetFolderPath('Desktop')"], { encoding: 'utf8' }).trim(), `${NOME}.lnk`),
];

function fecharAberto() {
  try {
    execFileSync('taskkill', ['/IM', `${NOME}.exe`, '/T', '/F'], { stdio: 'ignore' });
    console.log('Fechei o Studio que estava aberto.');
  } catch {}
}

if (process.argv.includes('--remover')) {
  for (const lnk of ATALHOS) fs.rmSync(lnk, { force: true });
  fecharAberto();
  fs.rmSync(DESTINO, { recursive: true, force: true });
  console.log(`Removido de ${DESTINO}. Projeto e dados continuam em ${RAIZ}.`);
  process.exit(0);
}

// 1. Ícone: o símbolo da MyLayer num quadrado roxo arredondado, em todos os tamanhos que o Windows usa.
const svg = fs.readFileSync(path.join(AQUI, 'icone.svg'));
const pngs = [16, 20, 24, 32, 40, 48, 64, 128, 256].map((t) => new Resvg(svg, { fitTo: { mode: 'width', value: t } }).render().asPng());
fs.writeFileSync(path.join(AQUI, 'icone.ico'), await pngToIco(pngs));
console.log('Ícone pronto.');

// 2. A interface precisa estar montada (o servidor serve apps/web/dist).
if (!fs.existsSync(path.join(RAIZ, 'apps', 'web', 'dist', 'index.html'))) {
  console.log('Montando a interface...');
  execFileSync('pnpm', ['build'], { cwd: RAIZ, stdio: 'inherit', shell: true });
}

// 3. O .exe: só a casca (janela + liga/desliga o servidor). O código e os dados ficam no projeto.
const saida = path.join(AQUI, 'out');
fs.rmSync(saida, { recursive: true, force: true });
const [pasta] = await packager({
  dir: AQUI,
  out: saida,
  name: NOME,
  executableName: NOME,
  platform: 'win32',
  arch: 'x64',
  icon: path.join(AQUI, 'icone.ico'),
  asar: true,
  prune: false,
  overwrite: true,
  appCopyright: 'MyLayer',
  win32metadata: { CompanyName: 'MyLayer', FileDescription: NOME, ProductName: NOME, InternalName: NOME },
  ignore: (f) => f !== '' && !/^\/(main\.cjs|abrindo\.html|icone\.ico|package\.json)$/.test(f),
  quiet: true,
});
console.log('Aplicativo montado.');

// 4. Instala em %LOCALAPPDATA%\Programs e cria os atalhos.
fecharAberto();
fs.rmSync(DESTINO, { recursive: true, force: true });
fs.cpSync(pasta, DESTINO, { recursive: true });
fs.writeFileSync(path.join(DESTINO, 'studio.json'), JSON.stringify({ raiz: RAIZ, node: process.execPath }, null, 2));
for (const lnk of ATALHOS) {
  execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(AQUI, 'atalho.ps1'),
    '-Atalho', lnk, '-Alvo', EXE, '-AppId', AUMID, '-Descricao', 'Pedidos, projetos sob medida, catálogo e custos da MyLayer'], { stdio: 'inherit' });
}
fs.rmSync(saida, { recursive: true, force: true });

console.log(`\n${NOME} instalado em ${DESTINO}`);
console.log('Atalhos criados no menu Iniciar e na Área de Trabalho.');
console.log('Para fixar: abra o Studio, clique com o botão direito no ícone da barra de tarefas e escolha "Fixar na barra de tarefas".');
