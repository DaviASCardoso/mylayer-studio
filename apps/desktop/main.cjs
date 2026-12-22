// MyLayer Studio para Windows: uma janela própria que liga o servidor local e o desliga ao fechar.
const { app, BrowserWindow, dialog, shell } = require('electron');
const { spawn, execFile } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const NOME = 'MyLayer Studio';
const AUMID = 'br.mylayer.studio';
const PORTA = Number(process.env.MYLAYER_PORTA || 4517);
const ENDERECO = `http://127.0.0.1:${PORTA}`;

app.setName(NOME);
app.setAppUserModelId(AUMID);

/** studio.json fica ao lado do .exe instalado; rodando do código, a raiz é a pasta do projeto. */
function lerConfig() {
  for (const arq of [path.join(path.dirname(process.execPath), 'studio.json'), path.join(__dirname, 'studio.json')]) {
    try {
      return JSON.parse(fs.readFileSync(arq, 'utf8'));
    } catch {}
  }
  return { raiz: path.resolve(__dirname, '..', '..'), node: 'node' };
}
const config = lerConfig();

if (!app.requestSingleInstanceLock()) {
  app.exit(0);
  return;
}

let janela = null;
let servidor = null;
let saindo = false;

// --- Servidor
function responde() {
  return new Promise((ok) => {
    const req = http.get(`${ENDERECO}/api/estado`, (res) => {
      res.resume();
      ok(res.statusCode === 200);
    });
    req.on('error', () => ok(false));
    req.setTimeout(1500, () => req.destroy());
  });
}

function caminhoLog() {
  const pasta = path.join(config.raiz, 'data');
  fs.mkdirSync(pasta, { recursive: true });
  const log = path.join(pasta, 'studio.log');
  try {
    if (fs.statSync(log).size > 2 * 1024 * 1024) fs.renameSync(log, `${log}.anterior`);
  } catch {}
  return log;
}

function finalDoLog(log) {
  try {
    return fs.readFileSync(log, 'utf8').split(/\r?\n/).slice(-15).join('\n');
  } catch {
    return '';
  }
}

async function ligarServidor() {
  if (await responde()) return; // já tem um Studio rodando (o .bat, por exemplo): só usa.

  const pastaServidor = path.join(config.raiz, 'apps', 'server');
  if (!fs.existsSync(path.join(config.raiz, 'apps', 'web', 'dist', 'index.html'))) {
    throw new Error(`A interface não está montada. Rode "pnpm build" em ${config.raiz}.`);
  }
  const log = caminhoLog();
  const saida = fs.openSync(log, 'a');
  fs.writeSync(saida, `\n--- ${new Date().toLocaleString('pt-BR')} ---\n`);

  servidor = spawn(config.node || 'node', ['--import', 'tsx', 'src/index.ts'], {
    cwd: pastaServidor,
    env: { ...process.env, MYLAYER_PORTA: String(PORTA) },
    stdio: ['ignore', saida, saida],
    windowsHide: true,
  });
  let caiu = null;
  servidor.on('error', (e) => (caiu = e.message));
  servidor.on('exit', (codigo) => {
    caiu ??= `O servidor parou (código ${codigo}).`;
    servidor = null;
    if (!saindo && janela) {
      dialog.showErrorBox(NOME, `O servidor parou de funcionar.\n\n${finalDoLog(log)}\n\nLog completo: ${log}`);
      app.quit();
    }
  });

  for (let i = 0; i < 120; i++) {
    if (caiu) break;
    if (await responde()) return;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`${caiu ?? 'O servidor demorou demais para responder.'}\n\n${finalDoLog(log)}\n\nLog completo: ${log}`);
}

function desligarServidor() {
  if (!servidor?.pid) return;
  execFile('taskkill', ['/pid', String(servidor.pid), '/T', '/F'], { windowsHide: true }, () => {});
  servidor = null;
}

// --- Janela
const arqEstado = () => path.join(app.getPath('userData'), 'janela.json');
function lerEstado() {
  try {
    return JSON.parse(fs.readFileSync(arqEstado(), 'utf8'));
  } catch {
    return { largura: 1440, altura: 900, maximizada: true };
  }
}
function guardarEstado() {
  if (!janela || janela.isDestroyed()) return;
  const b = janela.getNormalBounds();
  const estado = { x: b.x, y: b.y, largura: b.width, altura: b.height, maximizada: janela.isMaximized() };
  try {
    fs.writeFileSync(arqEstado(), JSON.stringify(estado));
  } catch {}
}

function local(url) {
  return url.startsWith(ENDERECO) || url.startsWith(`http://localhost:${PORTA}`);
}

function criarJanela() {
  const e = lerEstado();
  janela = new BrowserWindow({
    title: NOME,
    x: e.x,
    y: e.y,
    width: e.largura,
    height: e.altura,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#52489C',
    icon: path.join(__dirname, 'icone.ico'),
    autoHideMenuBar: true,
    show: false,
    webPreferences: { contextIsolation: true, sandbox: true, spellcheck: false },
  });
  janela.setMenu(null);
  if (e.maximizada) janela.maximize();
  janela.once('ready-to-show', () => janela.show());
  janela.on('close', guardarEstado);
  janela.on('closed', () => (janela = null));
  janela.on('page-title-updated', (ev) => ev.preventDefault());

  // Links de fora abrem no navegador; foto de teste e afins abrem numa janela do Studio.
  janela.webContents.setWindowOpenHandler(({ url }) => {
    if (local(url)) return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, backgroundColor: '#1d1a33' } };
    shell.openExternal(url);
    return { action: 'deny' };
  });
  janela.webContents.on('will-navigate', (ev, url) => {
    if (!local(url) && !url.startsWith('file:')) {
      ev.preventDefault();
      shell.openExternal(url);
    }
  });

  // Sem barra de menu, os atalhos de recarregar e zoom ficam aqui.
  janela.webContents.on('before-input-event', (ev, tecla) => {
    if (tecla.type !== 'keyDown') return;
    const wc = janela.webContents;
    const ctrl = tecla.control || tecla.meta;
    if (tecla.key === 'F5' || (ctrl && tecla.key.toLowerCase() === 'r')) wc.reload();
    else if (tecla.key === 'F12' || (ctrl && tecla.shift && tecla.key.toLowerCase() === 'i')) wc.toggleDevTools();
    else if (tecla.key === 'F11') janela.setFullScreen(!janela.isFullScreen());
    else if (ctrl && (tecla.key === '=' || tecla.key === '+')) wc.setZoomLevel(Math.min(wc.getZoomLevel() + 0.5, 4));
    else if (ctrl && tecla.key === '-') wc.setZoomLevel(Math.max(wc.getZoomLevel() - 0.5, -3));
    else if (ctrl && tecla.key === '0') wc.setZoomLevel(0);
    else return;
    ev.preventDefault();
  });

  janela.loadFile(path.join(__dirname, 'abrindo.html'));
}

app.on('second-instance', () => {
  if (!janela) return;
  if (janela.isMinimized()) janela.restore();
  janela.focus();
});

app.whenReady().then(async () => {
  criarJanela();
  try {
    await ligarServidor();
    janela?.loadURL(ENDERECO);
  } catch (e) {
    dialog.showErrorBox(NOME, `Não foi possível abrir o Studio.\n\n${e.message}`);
    saindo = true;
    desligarServidor();
    app.quit();
  }
});

app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => {
  saindo = true;
  desligarServidor();
});
