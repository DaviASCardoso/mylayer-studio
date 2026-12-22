import * as THREE from 'three';
import { ThreeMFLoader } from 'three/examples/jsm/loaders/3MFLoader.js';
import * as fflate from 'three/examples/jsm/libs/fflate.module.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { urlArquivo } from './api.ts';

const ROXO = 0x52489c;

export const renderizavel = (caminho: string) => /\.(3mf|stl)$/i.test(caminho) && !/\.gcode\.3mf$/i.test(caminho);

/** Carrega um 3MF ou STL e devolve a peça de pé (Z para cima vira Y) e centrada na origem. */
export async function carregarModelo(caminho: string): Promise<THREE.Object3D> {
  const r = await fetch(urlArquivo(caminho));
  if (!r.ok) throw new Error('Não consegui ler o arquivo.');
  const dados = await r.arrayBuffer();
  let objeto: THREE.Object3D;
  if (/\.stl$/i.test(caminho)) {
    const geo = new STLLoader().parse(dados);
    geo.computeVertexNormals();
    objeto = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: ROXO, roughness: 0.75 }));
  } else {
    // Projeto do Bambu Studio: as malhas ficam em 3D/Objects/, coisa que o leitor do three.js não entende.
    const bambu = lerProjetoBambu(dados);
    if (bambu) {
      objeto = bambu;
    } else {
      objeto = new ThreeMFLoader().parse(dados);
    }
    const malhas: THREE.Mesh[] = [];
    objeto.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) malhas.push(o as THREE.Mesh);
    });
    if (!malhas.length) throw new Error('Este 3MF não tem malha que eu consiga desenhar.');
    const cores = malhas.map((m) => (m.material as THREE.MeshPhongMaterial).color?.getHex?.() ?? 0xffffff);
    const semCor = cores.every((c) => c === 0xffffff);
    // Sem cor no arquivo: cada parte ganha uma cor da marca, para o nome se destacar do corpo.
    const paleta = [ROXO, 0xf4f4f4, 0xf45b69, 0x59c3c3, 0x4062bb];
    for (const [i, m] of malhas.entries()) {
      const antiga = m.material as THREE.MeshPhongMaterial;
      m.material = new THREE.MeshStandardMaterial({
        color: semCor ? paleta[i % paleta.length] : antiga.color,
        roughness: 0.75,
        vertexColors: antiga.vertexColors,
      });
      m.geometry.computeVertexNormals();
    }
  }
  const grupo = new THREE.Group();
  grupo.add(objeto);
  grupo.rotation.x = -Math.PI / 2;
  grupo.updateMatrixWorld(true);
  const caixa = new THREE.Box3().setFromObject(grupo);
  const centro = caixa.getCenter(new THREE.Vector3());
  const raiz = new THREE.Group();
  grupo.position.set(-centro.x, -caixa.min.y, -centro.z);
  raiz.add(grupo);
  return raiz;
}

/** Matriz de um "transform" do 3MF (12 números, linha por linha, ponto * matriz). */
function matriz3mf(t: string | null): THREE.Matrix4 {
  const m = new THREE.Matrix4();
  const n = (t ?? '').trim().split(/\s+/).map(Number);
  if (n.length !== 12 || n.some((x) => !Number.isFinite(x))) return m;
  m.set(n[0], n[3], n[6], n[9], n[1], n[4], n[7], n[10], n[2], n[5], n[8], n[11], 0, 0, 0, 1);
  return m;
}

/**
 * Lê um projeto do Bambu Studio: cada objeto da mesa aponta (por "components") para a malha
 * em 3D/Objects/object_N.model. Devolve null quando o 3MF não é desse jeito.
 */
function lerProjetoBambu(dados: ArrayBuffer): THREE.Group | null {
  let zip: Record<string, Uint8Array>;
  try {
    zip = fflate.unzipSync(new Uint8Array(dados));
  } catch {
    return null;
  }
  if (!Object.keys(zip).some((k) => /^3D\/Objects\/.+\.model$/i.test(k))) return null;
  const texto = new TextDecoder();
  const docs = new Map<string, Document>();
  const doc = (caminho: string) => {
    const k = caminho.replace(/^\//, '');
    if (!docs.has(k)) {
      const bruto = zip[k];
      if (!bruto) return null;
      docs.set(k, new DOMParser().parseFromString(texto.decode(bruto), 'application/xml'));
    }
    return docs.get(k)!;
  };
  const raiz = '3D/3dmodel.model';
  const geometrias = new Map<string, THREE.BufferGeometry>();

  const geometria = (malha: Element): THREE.BufferGeometry => {
    const vs = malha.getElementsByTagName('vertex');
    const pos = new Float32Array(vs.length * 3);
    for (let i = 0; i < vs.length; i++) {
      pos[i * 3] = Number(vs[i].getAttribute('x'));
      pos[i * 3 + 1] = Number(vs[i].getAttribute('y'));
      pos[i * 3 + 2] = Number(vs[i].getAttribute('z'));
    }
    const ts = malha.getElementsByTagName('triangle');
    const idx = new Uint32Array(ts.length * 3);
    for (let i = 0; i < ts.length; i++) {
      idx[i * 3] = Number(ts[i].getAttribute('v1'));
      idx[i * 3 + 1] = Number(ts[i].getAttribute('v2'));
      idx[i * 3 + 2] = Number(ts[i].getAttribute('v3'));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    return g;
  };

  // Um objeto vira um grupo: a malha dele ou as partes (components), cada uma com a sua matriz.
  const montar = (caminho: string, id: string, fundo: number, parte: { n: number }): THREE.Object3D | null => {
    if (fundo > 8) return null;
    const d = doc(caminho);
    if (!d) return null;
    const obj = Array.from(d.getElementsByTagName('object')).find((o) => o.getAttribute('id') === id);
    if (!obj) return null;
    const malha = obj.getElementsByTagName('mesh')[0];
    if (malha) {
      const chave = `${caminho}#${id}`;
      if (!geometrias.has(chave)) geometrias.set(chave, geometria(malha));
      const m = new THREE.Mesh(geometrias.get(chave)!, new THREE.MeshPhongMaterial({ color: 0xffffff }));
      m.userData.parte = parte.n++;
      return m;
    }
    const grupo = new THREE.Group();
    for (const c of Array.from(obj.getElementsByTagName('component'))) {
      const outro = c.getAttribute('p:path') ?? c.getAttribute('path') ?? caminho;
      const filho = montar(outro, c.getAttribute('objectid') ?? '', fundo + 1, parte);
      if (!filho) continue;
      filho.applyMatrix4(matriz3mf(c.getAttribute('transform')));
      grupo.add(filho);
    }
    return grupo;
  };

  const d = doc(raiz);
  if (!d) return null;
  const grupo = new THREE.Group();
  for (const item of Array.from(d.getElementsByTagName('item'))) {
    const o = montar(raiz, item.getAttribute('objectid') ?? '', 0, { n: 0 });
    if (!o) continue;
    o.applyMatrix4(matriz3mf(item.getAttribute('transform')));
    grupo.add(o);
  }
  // Partes iguais em todas as cópias pegam a mesma cor (a 1ª parte de cada objeto = corpo).
  const paleta = [ROXO, 0xf4f4f4, 0xf45b69, 0x59c3c3, 0x4062bb];
  grupo.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) (m.material as THREE.MeshPhongMaterial).color.setHex(paleta[(m.userData.parte as number) % paleta.length]);
  });
  return grupo.children.length ? grupo : null;
}

export function iluminar(cena: THREE.Scene) {
  cena.add(new THREE.HemisphereLight(0xffffff, 0x8f89c2, 1.5));
  const sol = new THREE.DirectionalLight(0xffffff, 1.9);
  sol.position.set(1.2, 2.4, 1.6);
  cena.add(sol);
  const contra = new THREE.DirectionalLight(0xffffff, 0.6);
  contra.position.set(-1.5, 0.8, -1.2);
  cena.add(contra);
}

/** Posiciona a câmera para a peça caber inteira, vista de cima e de lado. */
export function enquadrar(camera: THREE.PerspectiveCamera, objeto: THREE.Object3D, folga = 1.25) {
  const caixa = new THREE.Box3().setFromObject(objeto);
  const esfera = caixa.getBoundingSphere(new THREE.Sphere());
  const raio = Math.max(esfera.radius, 1);
  const dist = (raio * folga) / Math.sin((camera.fov * Math.PI) / 360);
  const dir = new THREE.Vector3(0.55, 0.75, 1).normalize();
  camera.position.copy(esfera.center).addScaledVector(dir, dist);
  camera.near = dist / 100;
  camera.far = dist * 10;
  camera.lookAt(esfera.center);
  camera.updateProjectionMatrix();
  return esfera.center;
}

let renderizador: THREE.WebGLRenderer | null = null;
let fila: Promise<unknown> = Promise.resolve();

async function desenhar(caminho: string, lado: number): Promise<Blob | null> {
  renderizador ??= new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderizador.setPixelRatio(1);
  renderizador.setSize(lado, lado, false);
  renderizador.setClearColor(0x000000, 0);
  const cena = new THREE.Scene();
  iluminar(cena);
  const modelo = await carregarModelo(caminho);
  cena.add(modelo);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 5000);
  enquadrar(camera, modelo);
  renderizador.render(cena, camera);
  const blob = await new Promise<Blob | null>((ok) => renderizador!.domElement.toBlob(ok, 'image/png'));
  modelo.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  });
  return blob;
}

/** Renderiza uma miniatura (um arquivo por vez, para não travar a tela). */
export function renderizarMiniatura(caminho: string, lado = 480): Promise<Blob | null> {
  const tarefa = fila.then(() => desenhar(caminho, lado)).catch(() => null);
  fila = tarefa;
  return tarefa;
}
