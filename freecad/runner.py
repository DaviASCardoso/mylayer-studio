# -*- coding: utf-8 -*-
"""Ponte entre o MyLayer Studio e as macros do FreeCAD.

Roda dentro do FreeCAD sem interface:
    freecadcmd.exe runner.py      (com MYLAYER_JOB apontando para um JSON)

O JSON do trabalho:
    {"comando": "descrever" | "gerar", "macro": "C:/.../X.FCMacro",
     "valores": {...}, "destino": "C:/pasta", "saida": "C:/.../resultado.json"}

As macros nunca são alteradas: o arquivo é lido e executado em memória, com
__name__ diferente de "__main__", e o runner conversa com as funções dela.

Formatos entendidos:
  kit     PADROES + CAMPOS + gerar(cfg) + exportar(res, cfg, base) + nome_base(cfg)
  config  um carregador de configuração (Config.carregar ou carregar_config)
          e um main() que, sem interface, gera e exporta sozinho
"""
import dataclasses
import json
import os
import re
import sys
import traceback
from pathlib import Path

OCULTOS = {"exportar", "pasta_saida", "pasta", "pasta_export", "formato", "formato_export", "ao_terminar"}
NOMES_DE_NOME = ("nome", "nomes", "texto", "nome_pet", "texto_topo", "frase")


def ler_trabalho():
    return json.loads(Path(os.environ["MYLAYER_JOB"]).read_text(encoding="utf-8"))


def responder(trabalho, dados):
    Path(trabalho["saida"]).write_text(json.dumps(dados, ensure_ascii=False, default=str), encoding="utf-8")


def roda_sozinha(texto):
    """True quando a macro chama main() solto no fim: executar o arquivo já abriria a janela dela."""
    return bool(re.search(r"^main\(\)\s*$", texto, re.M))


def carregar(caminho):
    texto = Path(caminho).read_text(encoding="utf-8-sig")
    if roda_sozinha(texto):
        raise RuntimeError("Esta macro abre a própria janela ao ser carregada; só funciona dentro do FreeCAD.")
    # Um módulo de verdade (e registrado): @dataclass procura a classe em sys.modules.
    import types
    modulo = types.ModuleType("mylayer_studio")
    modulo.__file__ = str(caminho)
    sys.modules["mylayer_studio"] = modulo
    G = modulo.__dict__
    exec(compile(texto, str(caminho), "exec"), G)
    return G, texto


def formato_de(G):
    if all(callable(G.get(k)) for k in ("gerar", "exportar", "nome_base")) and isinstance(G.get("PADROES"), dict) \
            and isinstance(G.get("CAMPOS"), (tuple, list)) and G.get("rodar"):
        return "kit"
    if callable(G.get("main")) and carregador(G) is not None:
        return "config"
    return "desconhecido"


def carregador(G):
    """Devolve (ler, instalar): como obter a configuração e como forçar a macro a usar a nossa."""
    cfg_cls = G.get("Config")
    if isinstance(cfg_cls, type) and hasattr(cfg_cls, "carregar"):
        original = cfg_cls.carregar

        def instalar(cfg):
            cfg_cls.carregar = classmethod(lambda cls, *a, **k: cfg)

        return (lambda: original()), instalar
    for nome in ("carregar_config", "carregar_param"):
        f = G.get(nome)
        if callable(f):
            def instalar(cfg, nome=nome):
                G[nome] = lambda *a, **k: cfg

            return f, instalar
    return None


def como_dict(cfg):
    if isinstance(cfg, dict):
        return dict(cfg)
    if dataclasses.is_dataclass(cfg):
        return {f.name: getattr(cfg, f.name) for f in dataclasses.fields(cfg)}
    return {k: v for k, v in vars(cfg).items() if not k.startswith("_")}


def aplicar(cfg, valores):
    """Aplica os valores do Studio por cima da configuração, respeitando o tipo de cada campo."""
    atuais = como_dict(cfg)
    for k, v in (valores or {}).items():
        if k not in atuais:
            continue
        p = atuais[k]
        try:
            if isinstance(p, bool):
                v = bool(v)
            elif isinstance(p, int) and v not in (None, ""):
                v = int(round(float(v)))
            elif isinstance(p, float) and v not in (None, ""):
                v = float(v)
            elif p is None and isinstance(v, str) and v.strip() == "":
                v = None
            elif isinstance(v, str) and v.strip() == "" and isinstance(p, (int, float)):
                continue
        except (TypeError, ValueError):
            continue
        if isinstance(cfg, dict):
            cfg[k] = v
        else:
            setattr(cfg, k, v)
    return cfg


# ----------------------------------------------------------------- descrever

TIPOS = {
    "texto": "texto", "texto_opc": "texto", "multilinha": "texto", "str": "texto",
    "bool": "bool", "escolha": "escolha",
    "int": "numero", "real": "numero", "float": "numero", "float_opc": "numero",
    "arquivo": "arquivo", "fonte": "arquivo", "imagem": "arquivo", "cor": "cor", "pasta": "pasta",
}


def rotulo_de(nome):
    return nome.replace("_", " ").strip().capitalize()


def tipo_do_valor(v):
    if isinstance(v, bool):
        return "bool"
    if isinstance(v, (int, float)):
        return "numero"
    return "texto"


def campo_de_tupla(t):
    """(grupo, chave, rótulo, tipo, extra[, dica]) → dicionário de campo."""
    grupo, nome, rotulo, tipo = t[0], t[1], t[2], t[3]
    extra = t[4] if len(t) > 4 else None
    dica = t[5] if len(t) > 5 else ""
    c = {"nome": nome, "rotulo": rotulo, "tipo": TIPOS.get(tipo, "texto"), "grupo": grupo, "dica": dica or ""}
    if tipo == "multilinha":
        c["multilinha"] = True
    if tipo == "int":
        c["inteiro"] = True
    if tipo in ("texto_opc", "float_opc"):
        c["opcional"] = True
    if tipo == "escolha" and extra:
        if isinstance(extra, dict):
            c["opcoes"] = [str(k) for k in extra]
            c["rotulos"] = {str(k): str(v) for k, v in extra.items()}
        else:
            c["opcoes"] = [str(x[0] if isinstance(x, (tuple, list)) else x) for x in extra]
    if tipo in ("int", "real") and isinstance(extra, (tuple, list)) and len(extra) >= 2:
        c["min"], c["max"] = extra[0], extra[1]
        if len(extra) > 2:
            c["passo"] = extra[2]
    if tipo == "arquivo" and isinstance(extra, str):
        c["filtro"] = extra
    return c


def campo_de_objeto(o):
    """Objeto Campo (nome, rotulo, tipo, grupo, opcoes, depende, dica) → dicionário de campo."""
    tipo = getattr(o, "tipo", "texto")
    c = {"nome": o.nome, "rotulo": getattr(o, "rotulo", rotulo_de(o.nome)), "tipo": TIPOS.get(tipo, "texto"),
         "grupo": getattr(o, "grupo", "Geral"), "dica": getattr(o, "dica", "") or ""}
    if getattr(o, "opcoes", None):
        c["opcoes"] = [str(x) for x in o.opcoes]
    if getattr(o, "depende", ""):
        c["depende"] = o.depende
    if tipo in ("texto_opc", "float_opc"):
        c["opcional"] = True
    return c


def descrever(G, formato, texto):
    padroes, campos = {}, []
    if formato == "kit":
        padroes = dict(G["PADROES"])
    elif formato == "config":
        ler, _ = carregador(G)
        cls = G.get("Config")
        base = cls() if isinstance(cls, type) and dataclasses.is_dataclass(cls) else (G.get("PADROES") or ler())
        padroes = como_dict(base)

    declarados = G.get("CAMPOS")
    vistos = set()
    if isinstance(declarados, (tuple, list)):
        for item in declarados:
            try:
                if isinstance(item, (tuple, list)) and len(item) >= 4 and isinstance(item[1], str):
                    c = campo_de_tupla(item)
                elif hasattr(item, "nome") and hasattr(item, "tipo"):
                    c = campo_de_objeto(item)
                else:
                    continue
            except Exception:  # noqa: BLE001 - um campo estranho não derruba os outros
                continue
            if c["nome"] in padroes and c["nome"] not in vistos:
                vistos.add(c["nome"])
                campos.append(c)
    for nome, valor in padroes.items():
        if nome in vistos:
            continue
        tipo = tipo_do_valor(valor)
        # Macros sem CAMPOS costumam ter o rótulo numa tupla ("campo", "Rótulo", ...) do formulário.
        achado = re.search(r'\(\s*"%s",\s*"([^"\n]{2,60})"' % re.escape(nome), texto)
        c = {"nome": nome, "rotulo": achado.group(1) if achado else rotulo_de(nome), "tipo": tipo,
             "grupo": "Outros" if vistos else "Geral", "dica": ""}
        if valor is None:
            c["opcional"] = True
        if isinstance(valor, int) and not isinstance(valor, bool):
            c["inteiro"] = True
        if isinstance(valor, str) and re.search(r"\.(ttf|otf)$", valor, re.I):
            c["tipo"], c["filtro"] = "arquivo", "Fontes (*.ttf *.otf)"
        campos.append(c)

    saida = []
    for c in campos:
        if c["nome"] in OCULTOS or c["tipo"] == "pasta":
            continue
        v = padroes.get(c["nome"])
        c["padrao"] = v if isinstance(v, (str, int, float, bool)) or v is None else str(v)
        saida.append(c)

    nomes = [c["nome"] for c in saida if c["tipo"] == "texto"]
    campo_nome = next((n for n in NOMES_DE_NOME if n in nomes), None)
    doc = (G.get("__doc__") or "").strip()
    primeira = doc.splitlines()[0].strip() if doc else ""
    titulo, _, resumo = primeira.partition("—")
    if not resumo:
        titulo, _, resumo = primeira.partition(" - ")
    return {"campos": saida, "campo_nome": campo_nome, "titulo": titulo.strip(), "resumo": resumo.strip().rstrip(".")}


# ----------------------------------------------------------------- gerar

def listar(pasta):
    p = Path(pasta)
    return {str(f): f.stat().st_mtime_ns for f in p.rglob("*") if f.is_file()} if p.exists() else {}


def gerar_kit(G, valores, destino):
    cfg = aplicar(dict(G["carregar_config"](G["PADROES"])) if callable(G.get("carregar_config")) else dict(G["PADROES"]), valores)
    cfg["pasta_saida"] = str(destino)
    cfg["exportar"] = True
    res = G["gerar"](cfg)
    arquivos = [str(a) for a in G["exportar"](res, cfg, G["nome_base"](cfg))]
    try:
        resumo = G["resumo"](res, []) if callable(G.get("resumo")) else ""
    except Exception:  # noqa: BLE001
        resumo = "\n".join(getattr(res, "linhas", []))
    return {"arquivos": arquivos, "avisos": [str(a) for a in getattr(res, "avisos", [])], "resumo": resumo}


def gerar_config(G, valores, destino):
    ler, instalar = carregador(G)
    cfg = aplicar(ler(), valores)
    forcar = {"exportar": True, "pasta_saida": str(destino), "pasta": str(destino), "pasta_export": str(destino),
              "exp_3mf": True, "exp_stl": True}
    atuais = como_dict(cfg)
    aplicar(cfg, {k: v for k, v in forcar.items() if k in atuais and isinstance(atuais[k], type(v))})
    instalar(cfg)

    # Onde quer que a macro decida salvar, os arquivos vão para a pasta do pedido.
    for nome in ("pasta_de_saida", "pasta_saida"):
        if callable(G.get(nome)):
            G[nome] = lambda *a, **k: Path(destino)
    if callable(G.get("pedir_pasta")):
        G["pedir_pasta"] = lambda *a, **k: str(destino)
    pacote = G.get("exportar_pacote")
    if callable(pacote):
        G["exportar_pacote"] = lambda pasta, base, objetos, *a, **k: pacote(str(destino), base, objetos, *a, **k)
    for nome in ("MODO_ENTRADA",):
        if nome in G:
            G[nome] = "codigo"

    mensagens = []
    try:
        import FreeCAD as App
        original = App.Console.PrintMessage

        def capturar(txt):
            mensagens.append(str(txt))
            original(txt)

        App.Console.PrintMessage = capturar
    except Exception:  # noqa: BLE001
        pass

    antes = listar(destino)
    try:
        codigo = G["main"]()
    except SystemExit as e:
        codigo = e.code
    depois = listar(destino)
    novos = sorted(f for f, m in depois.items() if antes.get(f) != m)
    texto = "".join(mensagens).strip()
    if not novos:
        raise RuntimeError(texto or "A macro terminou sem gravar nenhum arquivo (código %s)." % codigo)
    avisos = []
    if "Avisos:" in texto or "Atenção:" in texto:
        cauda = re.split(r"Avisos:|Atenção:", texto, maxsplit=1)[1]
        avisos = [l.strip(" -") for l in cauda.splitlines() if l.strip().startswith("-") and "Exportado" not in l]
    return {"arquivos": novos, "avisos": avisos, "resumo": limpar(texto, destino)}


def limpar(texto, destino):
    """Tira do resumo da macro a lista de arquivos e os caminhos: o Studio já mostra isso."""
    pasta = str(destino).lower()
    linhas = []
    for l in texto.splitlines():
        baixo = l.strip().lower()
        if pasta in baixo.replace("/", "\\") or baixo in ("- exportado:", "exportado:") or baixo.startswith("arquivos em"):
            continue
        linhas.append(re.sub(r"^\[[^\]]+\]\s*", "", l.rstrip()))
    while linhas and linhas[-1].strip() in ("", "Avisos:", "Atenção:"):
        linhas.pop()
    return "\n".join(linhas).strip()


def principal():
    trabalho = ler_trabalho()
    resposta = {"ok": False}
    try:
        G, texto = carregar(trabalho["macro"])
        formato = formato_de(G)
        resposta["formato"] = formato
        if trabalho["comando"] == "descrever":
            if formato == "desconhecido":
                raise RuntimeError("Não reconheci o formato desta macro. Ela ainda pode ser usada abrindo no FreeCAD.")
            resposta.update(descrever(G, formato, texto))
        else:
            if formato == "desconhecido":
                raise RuntimeError("Esta macro só funciona dentro do FreeCAD.")
            Path(trabalho["destino"]).mkdir(parents=True, exist_ok=True)
            fazer = gerar_kit if formato == "kit" else gerar_config
            resposta.update(fazer(G, trabalho.get("valores") or {}, trabalho["destino"]))
        resposta["ok"] = True
    except BaseException as e:  # noqa: BLE001 - tudo vira mensagem para a tela
        if type(e).__name__ in ("ErroMacro", "ValueError", "ErroGeometria", "RuntimeError"):
            resposta["erro"] = str(e)
        else:
            resposta["erro"] = "%s: %s" % (type(e).__name__, e)
        resposta["detalhe"] = traceback.format_exc()
    responder(trabalho, resposta)


principal()
os._exit(0)
