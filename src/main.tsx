import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

// Recover once automatically if a browser tries to load an old asset hash right after a Vercel deploy
if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    try {
      const key = 'social_networks_preload_reloaded';
      if (!sessionStorage.getItem(key)) {
        sessionStorage.setItem(key, '1');
        event.preventDefault();
        window.location.reload();
      }
    } catch {
      // ignore
    }
  });
}

function renderSafeBootstrapFallback(container: HTMLElement | null, error: unknown): void {
  const target = container || document.body;
  if (!target) return;

  target.textContent = '';

  const wrapper = document.createElement('div');
  wrapper.className =
    'min-h-screen bg-[#090D16] text-slate-100 flex items-center justify-center p-6 font-sans';

  const card = document.createElement('div');
  card.className =
    'w-full max-w-md rounded-2xl bg-[#0B101D] border border-rose-500/40 p-6 text-center space-y-4';

  const title = document.createElement('h1');
  title.className = 'text-lg font-bold text-white';
  title.textContent = 'Erro ao iniciar a aplicação';

  const desc = document.createElement('p');
  desc.className = 'text-xs text-slate-300';
  desc.textContent =
    error instanceof Error && error.message
      ? error.message.slice(0, 240)
      : 'Não foi possível carregar os módulos da página. Clique abaixo para tentar novamente.';

  const retryBtn = document.createElement('button');
  retryBtn.type = 'button';
  retryBtn.className =
    'px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold cursor-pointer';
  retryBtn.textContent = 'Tentar novamente';
  retryBtn.addEventListener('click', () => window.location.reload());

  card.append(title, desc, retryBtn);
  wrapper.appendChild(card);
  target.appendChild(wrapper);
}

const rootElement = document.getElementById('root');

try {
  if (!rootElement) {
    throw new Error('Elemento raiz (#root) não encontrado no HTML.');
  }
  createRoot(rootElement).render(
    <ErrorBoundary scope="app">
      <App />
    </ErrorBoundary>
  );
} catch (err) {
  console.error('[Social Networks] Falha ao montar React root:', err);
  renderSafeBootstrapFallback(rootElement, err);
}
