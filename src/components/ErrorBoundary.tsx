import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Unexpected application error' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-surface text-on-surface flex items-center justify-center p-6">
          <div className="max-w-lg w-full rounded-lg border border-error/40 bg-surface-container-low p-6 flex flex-col gap-4">
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center justify-center w-10 h-10 rounded bg-error-container text-on-error-container">
                <span className="material-symbols-outlined">warning</span>
              </span>
              <div>
                <h2 className="font-headline text-2xl tracking-wider text-on-surface">SYSTEM FAULT DETECTED</h2>
                <p className="text-xs text-on-surface-variant">Doom Clock encountered a runtime exception.</p>
              </div>
            </div>
            <pre className="text-xs font-mono bg-surface-container-lowest border border-outline-variant p-3 rounded overflow-x-auto text-error whitespace-pre-wrap">
              {this.state.message}
            </pre>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[44px] px-4 py-2.5 rounded bg-primary text-on-primary font-label text-sm font-semibold uppercase tracking-wider hover:brightness-110"
            >
              Reload Doom Clock
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
