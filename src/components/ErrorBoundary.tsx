import React from 'react';
import { AlertTriangle, RefreshCw, Store, LogIn, Trash2 } from 'lucide-react';
import { formatError, safeDisplayText } from '../utils/formatError';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  scope?: 'app' | 'admin';
  onReset?: () => void;
  onGoHome?: () => void;
  onGoToLogin?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
    };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const message = formatError(error, 'Erro inesperado ao renderizar a interface.');
    return {
      hasError: true,
      errorMessage: message.slice(0, 300),
    };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    try {
      console.error('[Social Networks] Erro de renderização capturado:', error, info?.componentStack);
    } catch {
      // ignore console errors
    }
  }

  private handleRetry = (): void => {
    this.setState({ hasError: false, errorMessage: '' });
    try {
      this.props.onReset?.();
    } catch {
      // ignore
    }
  };

  private handleHardReload = (): void => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  private handleGoToLogin = (): void => {
    this.setState({ hasError: false, errorMessage: '' });
    if (this.props.onGoToLogin) {
      this.props.onGoToLogin();
      return;
    }
    if (typeof window !== 'undefined') {
      try {
        sessionStorage.removeItem('social_adm_session');
      } catch {
        // ignore
      }
      window.location.assign('/adm');
    }
  };

  private handleGoHome = (): void => {
    this.setState({ hasError: false, errorMessage: '' });
    if (this.props.onGoHome) {
      this.props.onGoHome();
      return;
    }
    if (typeof window !== 'undefined') {
      window.location.assign('/');
    }
  };

  private handleClearCacheAndReload = (): void => {
    if (typeof window === 'undefined') return;
    try {
      const keysToReset = [
        'social_networks_packages_v3',
        'social_networks_infinitepay_v1',
        'social_networks_smm_config_v1',
        'social_networks_whatsapp_config_v1',
        'social_networks_supabase_config_v1',
        'social_networks_pedidos_local_v1',
      ];
      for (const key of keysToReset) {
        localStorage.removeItem(key);
      }
      sessionStorage.removeItem('social_adm_session');
    } catch {
      // ignore storage errors
    }
    window.location.reload();
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const isAdmin = this.props.scope === 'admin';

    return (
      <div className="min-h-screen bg-[#090D16] text-slate-100 flex items-center justify-center p-4 sm:p-6 font-sans">
        <div className="w-full max-w-md rounded-3xl bg-[#0B101D] border border-rose-500/30 p-6 sm:p-8 shadow-2xl shadow-black/50 space-y-5 text-center">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400">
            <AlertTriangle className="w-7 h-7" />
          </div>

          <div className="space-y-2">
            <h1 className="text-lg sm:text-xl font-extrabold text-white tracking-tight">
              {isAdmin
                ? 'Não foi possível carregar o Social ADM'
                : 'Ocorreu um erro ao carregar a página'}
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
              {isAdmin
                ? 'Encontramos uma falha inesperada ao carregar os dados ou a sessão do painel. Você pode tentar novamente ou voltar para a tela de login.'
                : 'Encontramos uma falha inesperada ao exibir a interface. Tente recarregar a página abaixo.'}
            </p>
          </div>

          {this.state.errorMessage && (
            <div className="p-3 rounded-xl bg-slate-950/90 border border-slate-800 text-left">
              <p className="text-[11px] font-mono text-rose-300/90 break-words leading-relaxed">
                {safeDisplayText(this.state.errorMessage)}
              </p>
            </div>
          )}

          <div className="flex flex-col gap-2.5 pt-1">
            <button
              type="button"
              onClick={this.handleRetry}
              className="w-full py-2.5 px-4 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Tentar novamente</span>
            </button>

            {isAdmin && (
              <button
                type="button"
                onClick={this.handleGoToLogin}
                className="w-full py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <LogIn className="w-4 h-4 text-purple-400" />
                <span>Voltar para o Login ADM</span>
              </button>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={this.handleHardReload}
                className="py-2 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Recarregar</span>
              </button>

              <button
                type="button"
                onClick={this.handleGoHome}
                className="py-2 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Store className="w-3.5 h-3.5 text-emerald-400" />
                <span>Ir para a Loja</span>
              </button>
            </div>

            <button
              type="button"
              onClick={this.handleClearCacheAndReload}
              className="mt-1 inline-flex items-center justify-center gap-1.5 text-[11px] text-slate-500 hover:text-slate-300 underline underline-offset-2 cursor-pointer transition-colors"
            >
              <Trash2 className="w-3 h-3" />
              <span>Limpar cache local do navegador e recarregar</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
