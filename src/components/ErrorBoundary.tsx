import React, { Component, ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    let safeMessage = error.message || 'Une erreur inattendue est survenue.';
    if (safeMessage.startsWith('{') && safeMessage.includes('authInfo')) {
      try {
        const parsed = JSON.parse(safeMessage) as { error?: string; operationType?: string };
        safeMessage = parsed.error
          ? `Opération ${parsed.operationType || 'base de données'} refusée : ${parsed.error}`
          : 'Accès refusé par les règles de sécurité.';
      } catch {
        safeMessage = 'Erreur de sécurité ou de validation des données.';
      }
    }
    return {
      hasError: true,
      message: safeMessage,
    };
  }

  componentDidCatch(error: Error): void {
    console.error('Application ErrorBoundary caught:', error);
  }

  handleReload = (): void => {
    this.setState({ hasError: false, message: '' });
    window.location.reload();
  };

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-[#FFFFFF] border border-[#E2E8F0] rounded-2xl shadow-sm p-8 space-y-5">
            <div className="flex items-center gap-3 text-amber-700">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h2 className="text-xl font-bold tracking-tight text-[#0F172A]">Interruption temporaire</h2>
            </div>
            <p className="text-sm text-[#475569] leading-relaxed">
              Une opération n’a pas pu aboutir correctement. Vos données enregistrées restent protégées dans votre coffre.
            </p>
            <div className="bg-[#F1F5F9] border border-[#E2E8F0] rounded-lg p-3 text-xs font-mono text-[#334155] break-words max-h-32 overflow-auto">
              {this.state.message}
            </div>
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#1E40AF] text-white font-semibold text-sm hover:bg-[#1D4ED8] transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Recharger l’application</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
