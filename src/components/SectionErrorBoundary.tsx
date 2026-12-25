import React from 'react';
import { AlertTriangle, RotateCw } from 'lucide-react';

interface SectionErrorBoundaryProps {
  /** Human-readable section name shown in fallback card */
  sectionName: string;
  children: React.ReactNode;
}

interface SectionErrorBoundaryState {
  hasError: boolean;
  message: string;
}

/**
 * Isolated section-level error boundary so a crash inside one view
 * (e.g. chart, table, or map) never breaks the entire Apna360 shell.
 */
export class SectionErrorBoundary extends React.Component<
  SectionErrorBoundaryProps,
  SectionErrorBoundaryState
> {
  constructor(props: SectionErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown): SectionErrorBoundaryState {
    const raw = error instanceof Error ? error.message : String(error ?? '');
    return {
      hasError: true,
      message: raw.slice(0, 240) || 'Unable to display this section right now.',
    };
  }

  componentDidCatch(error: unknown) {
    console.error(`[SectionErrorBoundary:${this.props.sectionName}]`, error);
  }

  private handleRetry = () => {
    this.setState({ hasError: false, message: '' });
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        role="alert"
        className="glass-panel rounded-2xl border border-rose-500/35 bg-[#120b0b]/90 p-6 sm:p-8 text-center space-y-4"
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-400">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <div className="space-y-1 max-w-md mx-auto">
          <h2 className="text-base font-bold text-white">
            {this.props.sectionName} couldn&apos;t load
          </h2>
          <p className="text-xs text-slate-300 leading-relaxed">
            {this.state.message}
          </p>
        </div>
        <button
          type="button"
          onClick={this.handleRetry}
          className="glass-btn-accent inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-[#0c1206] cursor-pointer"
        >
          <RotateCw className="h-3.5 w-3.5" />
          <span>Retry {this.props.sectionName}</span>
        </button>
      </div>
    );
  }
}
