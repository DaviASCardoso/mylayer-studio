import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { Toaster } from 'sonner';
import { App } from './App.tsx';
import { consultas } from './lib/api.ts';
import './estilo.css';

createRoot(document.getElementById('raiz')!).render(
  <StrictMode>
    <QueryClientProvider client={consultas}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
      <Toaster
        position="bottom-right"
        toastOptions={{
          style: {
            fontFamily: 'inherit',
            fontWeight: 600,
            borderRadius: 16,
            border: 'none',
            background: 'var(--tinta)',
            color: 'var(--fundo)',
          },
        }}
      />
    </QueryClientProvider>
  </StrictMode>,
);
