import { Component } from 'react';
import { AlertTriangle, RotateCw } from 'lucide-react';

export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    console.error('ErrorBoundary caught render error:', error, info);
  }

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const message =
      this.state.error?.message ||
      'An unexpected error interrupted this screen. Your scouting data stays stored locally on this device.';
    const stack = this.state.error?.stack;

    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas px-4 py-8 text-slate-100">
        <div
          role="alert"
          className="w-full max-w-md rounded-xl border border-border-subtle bg-surface p-6 shadow-lg shadow-black/40"
        >
          <div className="flex items-start gap-3">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-loss/35 bg-loss/15 text-loss">
              <AlertTriangle aria-hidden="true" className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <h1 className="text-base font-semibold text-slate-50">Something went wrong</h1>
              <p className="mt-1 text-sm leading-relaxed text-muted">{message}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={this.handleReload}
            className="mt-5 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-cyan-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
          >
            <RotateCw aria-hidden="true" className="h-4 w-4" />
            <span>Reload app</span>
          </button>

          {stack ? (
            <details className="mt-4 rounded-lg border border-border-subtle bg-canvas/70 px-3 py-2 text-xs text-muted">
              <summary className="cursor-pointer select-none font-medium text-slate-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 rounded">
                Technical details
              </summary>
              <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-words font-mono text-[11px] leading-snug text-muted">
                {stack}
              </pre>
            </details>
          ) : null}
        </div>
      </div>
    );
  }
}

export default ErrorBoundary;
