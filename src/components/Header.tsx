import React from 'react';
import { ShieldCheck, Zap } from 'lucide-react';

interface HeaderProps {
  onGoHome: () => void;
  showNavLinks?: boolean;
}

export const Header: React.FC<HeaderProps> = ({ onGoHome, showNavLinks = true }) => {
  return (
    <header className="sticky top-0 z-40 w-full bg-[#090D16]/95 backdrop-blur-md border-b border-slate-800/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between gap-6 sm:gap-8 h-14 sm:h-16">
          {/* Zone 1: Single-line brand wordmark */}
          <button
            type="button"
            onClick={onGoHome}
            className="flex items-center gap-2.5 text-left rounded-lg p-1 -m-1 cursor-pointer whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-400 group"
          >
            <span className="flex items-center justify-center w-8 h-8 rounded-lg bg-gradient-to-tr from-purple-600 via-indigo-600 to-purple-400 p-[1.5px] transition-transform duration-150 group-hover:scale-105 shrink-0">
              <span className="w-full h-full bg-[#0A0E1A] rounded-[6px] flex items-center justify-center">
                <Zap className="w-4 h-4 text-purple-400 fill-purple-400/20" />
              </span>
            </span>
            <span className="text-base sm:text-lg font-extrabold tracking-tight text-white whitespace-nowrap">
              Social{' '}
              <span className="bg-gradient-to-r from-purple-400 to-indigo-300 bg-clip-text text-transparent">
                Networks
              </span>
            </span>
          </button>

          {/* Zone 2: Concise single-line navigation links */}
          {showNavLinks && (
            <nav
              aria-label="Navegação principal"
              className="hidden lg:flex items-center gap-6 text-sm font-medium text-slate-400"
            >
              <a
                href="#pacotes"
                className="hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                Pacotes
              </a>
              <a
                href="#garantia"
                className="hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                Garantia
              </a>
              <a
                href="#faq"
                className="hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                Dúvidas
              </a>
            </nav>
          )}

          {/* Zone 3: Single discrete trust line (desktop/tablet) + compact Dúvidas link on mobile */}
          <div className="flex items-center shrink-0">
            <div className="hidden sm:flex items-center gap-1.5 text-xs text-slate-300 whitespace-nowrap shrink-0">
              <ShieldCheck className="w-4 h-4 text-purple-400 shrink-0" />
              <span>Sem senha</span>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span>Pix 24h</span>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span>Entrega automática</span>
            </div>

            {showNavLinks && (
              <a
                href="#faq"
                className="sm:hidden text-xs font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0 py-2 px-1"
              >
                Dúvidas
              </a>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
