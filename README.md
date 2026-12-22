# MyLayer Studio

> O sistema da minha loja de impressão 3D: pedidos, projetos sob medida, catálogo paramétrico e o custo de cada peça, do rolo de filamento à conta de luz.
>
> *The system behind my 3D printing shop: orders, custom projects, a parametric catalog and the full cost of every part.*

![Tela de produto do MyLayer Studio, com a ficha técnica e o custo de uma unidade dividido em filamento, energia, desgaste e reserva para falhas. Dados fictícios.](docs/produto-custo.png)

<p align="center"><img src="docs/inicio.png" width="49%" alt="Tela inicial com pedidos em aberto e projetos em andamento. Dados fictícios."> <img src="docs/producao.png" width="49%" alt="Fila de impressão com cada peça, o cliente e o tempo de máquina. Dados fictícios."></p>

<p align="center"><em>Telas com dados fictícios · Screens with made-up data</em></p>

[Português](#português) · [English](#english) · [Portfólio](https://www.davicardoso.dev/) · [devlog](https://devlog.davicardoso.dev/)

---

## Português

Sistema local para uma pequena loja de impressão 3D. Ele junta num lugar só o que antes ficava espalhado entre pastas, planilhas e o fatiador.

### O que faz

- **Pedidos**: itens, canal de venda, prazo e status, do pedido até a entrega.
- **Sob medida**: projetos de cliente com briefing, tarefas, testes impressos (o que falhou e por quê) e orçamento.
- **Catálogo**: produtos gerados por macros do FreeCAD. O Studio lê os campos da macro, monta o formulário, gera a peça e guarda a ficha de custo e o preço.
- **Peças prontas**: produtos que não mudam, a partir de um 3MF.
- **Fatiamento**: o Bambu Studio fatia cada peça gerada; gramas e tempo voltam para a ficha.
- **Custos**: filamento, energia, desgaste da máquina, reserva para falhas, materiais, mão de obra e a taxa de cada canal de venda, com o preço sugerido para a margem desejada.

Tudo roda no seu computador: o banco é um arquivo SQLite e nada é enviado para a internet.

### Stack

| Camada | Tecnologias |
|---|---|
| Estrutura | monorepo com pnpm workspaces e TypeScript em tudo |
| Interface | React 19, Vite, Tailwind 4, TanStack Query, React Router 7, Radix UI, cmdk, Three.js |
| API | Fastify 5, SQLite (better-sqlite3), chokidar (vigia de pastas) |
| Núcleo | leitor de 3MF com fflate e cálculo de custos |
| Integrações | FreeCAD (`freecadcmd`, via Python) e Bambu Studio pela linha de comando |
| Desktop | Electron |
| Testes | Vitest e checagem de tipos |

### Do que depende

| Para | Precisa de |
|---|---|
| rodar o Studio | Node.js (testado com a versão 24) e pnpm (`npm install -g pnpm`) |
| gerar peças do catálogo | FreeCAD 1.x (usa o `freecadcmd`, sem interface) |
| fatiar e medir gramas e tempo | Bambu Studio, com uma impressora configurada |
| o aplicativo de Windows (opcional) | Electron, instalado pelo pnpm |

Sem o FreeCAD e o Bambu Studio o resto funciona; só a geração e o fatiamento ficam indisponíveis.

### Rodar com dados fictícios

A pasta `data/` guarda o banco de verdade e nunca entra no git. Para experimentar sem ela, use outra pasta de dados e outra porta:

```bash
pnpm install
pnpm build
MYLAYER_DADOS=./dados-demo MYLAYER_PORTA=4599 pnpm start
```

No PowerShell: `$env:MYLAYER_DADOS="./dados-demo"; $env:MYLAYER_PORTA="4599"; pnpm start`.

Em outro terminal, preencha com pedidos, projetos, filamentos e materiais inventados:

```bash
MYLAYER_PORTA=4599 node exemplos/dados-ficticios.mjs
```

Abra `http://localhost:4599`. Para ver o catálogo funcionando, em **Ajustes** aponte a pasta de macros para `exemplos/macros` e informe onde estão o `freecadcmd` e o Bambu Studio. Depois, em **Catálogo → Novo produto**, escolha **Gabarito de folgas**: uma placa com furos de diâmetro crescente para testar a precisão da impressora, criada só como exemplo.

### Onde fica cada coisa

| O quê | Onde |
|---|---|
| Arquivos de impressão | pasta de trabalho (padrão `D:\fatiamentos`), em `pedidos`, `sob-medida`, `catalogo` e `acervo` |
| Banco de dados | `data\mylayer.db` (ou a pasta de `MYLAYER_DADOS`) |
| Backups do banco (um por dia, 14 dias) | `data\backups` |
| Registro das pastas movidas na importação | `data\movimentos.json` |
| Macros do FreeCAD | a pasta de macros escolhida em Ajustes; o Studio só lê |

O Studio nunca exclui arquivos da pasta de trabalho. "Tirar do Studio" e "Excluir" apagam só o cadastro.

### Estrutura do código

```
apps/web            interface (React 19, Vite, Tailwind)
apps/server         API, vigia de pastas, fila do FreeCAD e do fatiador (Fastify, SQLite)
apps/desktop        janela do aplicativo de Windows (Electron)
packages/core       leitor de 3MF, cálculo de custos e tipos
freecad/runner.py   ponte com as macros (roda dentro do freecadcmd)
exemplos/           macro de exemplo e script de dados fictícios
```

- `pnpm dev`: servidor e interface com recarga automática (interface em `http://localhost:5173`).
- `pnpm test`: testes do leitor de 3MF, do fatiamento e do cálculo de custos.
- `pnpm typecheck`: confere os tipos.

No uso do dia a dia, `MyLayer Studio.bat` instala o que falta, monta a interface e abre `http://localhost:4517`.

### Macros

O Studio entende duas famílias de macro sem alterar o arquivo delas:

- **kit**: `PADROES` + `CAMPOS` + `gerar(cfg)` + `exportar(res, cfg, base)` + `nome_base(cfg)`. Veja `exemplos/macros/Gabarito-de-folgas.FCMacro`.
- **config**: um carregador de configuração (`Config.carregar` ou `carregar_config`) e um `main()` que gera sem interface.

Macros que chamam `main()` solto no fim do arquivo, ou que só funcionam pela própria janela, aparecem na lista com o motivo e continuam sendo usadas pelo FreeCAD.

### Aplicativo do Windows

`pnpm instalar-app` monta o **MyLayer Studio.exe** e instala em `%LOCALAPPDATA%\Programs\MyLayer Studio`, com atalhos no menu Iniciar e na Área de Trabalho. O app liga o servidor sozinho e o desliga ao fechar; código e dados continuam nesta pasta. Log: `data\studio.log`. Para remover: `pnpm instalar-app --remover`.

### Como foi feito

O código foi escrito com o Claude, assistente de IA da Anthropic, a partir das minhas decisões: o que o sistema precisava fazer para a loja, como cada tela deveria funcionar, o que entrava e o que saía (o funil de vendas e o controle de estoque saíram depois de usados), e a conferência de cada etapa no uso real.

### Links

- [Portfólio](https://www.davicardoso.dev/), com a história do projeto e o histórico de versões
- [devlog](https://devlog.davicardoso.dev/), com notas sobre como os projetos são feitos

---

## English

A local app for a small 3D printing shop. It brings together what used to be scattered across folders, spreadsheets and the slicer.

### What it does

- **Orders**: items, sales channel, due date and status, from order to delivery.
- **Custom work**: client projects with brief, tasks, test prints (what failed and why) and quote.
- **Catalog**: products generated by FreeCAD macros. The Studio reads the macro's fields, builds the form, generates the part and keeps its cost sheet and price.
- **Ready-made parts**: products that never change, from a 3MF file.
- **Slicing**: Bambu Studio slices each generated part; grams and print time go back into the cost sheet.
- **Costs**: filament, power, machine wear, failure reserve, materials, labor and each sales channel's fee, with the suggested price for the target margin.

Everything runs on your computer: the database is a SQLite file and nothing is sent to the internet. The interface is in Brazilian Portuguese.

### Stack

| Layer | Technologies |
|---|---|
| Structure | pnpm workspaces monorepo, TypeScript everywhere |
| Interface | React 19, Vite, Tailwind 4, TanStack Query, React Router 7, Radix UI, cmdk, Three.js |
| API | Fastify 5, SQLite (better-sqlite3), chokidar (folder watcher) |
| Core | 3MF reader with fflate and cost calculation |
| Integrations | FreeCAD (`freecadcmd`, via Python) and Bambu Studio command line |
| Desktop | Electron |
| Tests | Vitest and type checking |

### Requirements

| For | You need |
|---|---|
| running the Studio | Node.js (tested with version 24) and pnpm (`npm install -g pnpm`) |
| generating catalog parts | FreeCAD 1.x (uses the headless `freecadcmd`) |
| slicing and measuring grams and time | Bambu Studio, with a printer set up |
| the Windows app (optional) | Electron, installed by pnpm |

Without FreeCAD and Bambu Studio everything else works; only generation and slicing are unavailable.

### Run with sample data

The `data/` folder holds the real database and is never committed. To try the app without it, use another data folder and port:

```bash
pnpm install
pnpm build
MYLAYER_DADOS=./dados-demo MYLAYER_PORTA=4599 pnpm start
```

In another terminal, fill it with made-up orders, projects, filaments and materials:

```bash
MYLAYER_PORTA=4599 node exemplos/dados-ficticios.mjs
```

Open `http://localhost:4599`. To see the catalog working, go to **Ajustes** (Settings), set the macro folder to `exemplos/macros` and tell it where `freecadcmd` and Bambu Studio are. Then, in **Catálogo → Novo produto**, pick **Gabarito de folgas**: a plate with holes of increasing diameter to test printer accuracy, made only as an example.

### Code structure

```
apps/web            interface (React 19, Vite, Tailwind)
apps/server         API, folder watcher, FreeCAD and slicer queue (Fastify, SQLite)
apps/desktop        Windows app window (Electron)
packages/core       3MF reader, cost calculation and types
freecad/runner.py   bridge to the macros (runs inside freecadcmd)
exemplos/           example macro and sample-data script
```

`pnpm dev` runs server and interface with hot reload, `pnpm test` runs the tests, `pnpm typecheck` checks types.

### Macros

The Studio understands two macro families without changing their files: **kit** (`PADROES` + `CAMPOS` + `gerar(cfg)` + `exportar(res, cfg, base)` + `nome_base(cfg)`; see `exemplos/macros/Gabarito-de-folgas.FCMacro`) and **config** (a config loader plus a `main()` that runs headless).

### How it was made

The code was written with Claude, Anthropic's AI assistant, based on my decisions: what the system had to do for the shop, how each screen should work, what went in and what came out (the sales funnel and the inventory control were removed after being used), and checking each step in real use.

### Links

- [Portfolio](https://www.davicardoso.dev/) (in Portuguese)
- [devlog](https://devlog.davicardoso.dev/) (in Portuguese)
