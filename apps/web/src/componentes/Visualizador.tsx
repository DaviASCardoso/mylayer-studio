import { useEffect, useRef, useState } from 'react';
import type { Material } from 'three';
import { cx } from './ui.tsx';

/** Visualizador 3D: arraste para girar, role para aproximar. */
export function Visualizador({ caminho, className }: { caminho: string; className?: string }) {
  const alvo = useRef<HTMLDivElement>(null);
  const [estado, setEstado] = useState<'carregando' | 'pronto' | string>('carregando');

  useEffect(() => {
    let vivo = true;
    let limpar = () => {};
    setEstado('carregando');
    (async () => {
      const THREE = await import('three');
      const { OrbitControls } = await import('three/examples/jsm/controls/OrbitControls.js');
      const { carregarModelo, enquadrar, iluminar } = await import('../lib/render3d.ts');
      const el = alvo.current;
      if (!el || !vivo) return;
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      el.appendChild(renderer.domElement);
      const cena = new THREE.Scene();
      iluminar(cena);
      const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 5000);
      const controles = new OrbitControls(camera, renderer.domElement);
      controles.enableDamping = true;

      // A mesa da A1 (256 × 256 mm), só como referência de tamanho.
      const mesa = new THREE.GridHelper(256, 16, 0x4062bb, 0xb9b5d6);
      (mesa.material as Material).transparent = true;
      (mesa.material as Material).opacity = 0.55;
      cena.add(mesa);

      const ajustar = () => {
        const { clientWidth: w, clientHeight: h } = el;
        if (!w || !h) return;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      };
      const obs = new ResizeObserver(ajustar);
      obs.observe(el);
      ajustar();

      let quadro = 0;
      const girar = () => {
        controles.update();
        renderer.render(cena, camera);
        quadro = requestAnimationFrame(girar);
      };
      girar();

      limpar = () => {
        cancelAnimationFrame(quadro);
        obs.disconnect();
        controles.dispose();
        renderer.dispose();
        renderer.domElement.remove();
      };

      try {
        const modelo = await carregarModelo(caminho);
        if (!vivo) return;
        cena.add(modelo);
        controles.target.copy(enquadrar(camera, modelo, 1.5));
        setEstado('pronto');
      } catch (e) {
        if (vivo) setEstado(e instanceof Error ? e.message : 'Não consegui abrir este arquivo.');
      }
    })();
    return () => {
      vivo = false;
      limpar();
    };
  }, [caminho]);

  return (
    <div className={cx('relative overflow-hidden rounded-m bg-[#d5eeee] escuro:bg-[#2b5560]', className)}>
      <div ref={alvo} className="absolute inset-0 [&>canvas]:block [&>canvas]:h-full [&>canvas]:w-full" />
      {estado !== 'pronto' && (
        <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm font-semibold text-roxo">
          {estado === 'carregando' ? 'Abrindo a peça…' : estado}
        </div>
      )}
      {estado === 'pronto' && (
        <div className="legenda absolute bottom-3 left-4 text-roxo/70">Arraste para girar · role para aproximar</div>
      )}
    </div>
  );
}
