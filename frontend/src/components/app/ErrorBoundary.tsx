import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/8bit/button';
import { Card } from '@/components/ui/8bit/card';

interface ErrorBoundaryProps {
  children: ReactNode;
  onReset?: () => void;
  contextLabel?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(
      `[ErrorBoundary${this.props.contextLabel ? `: ${this.props.contextLabel}` : ''}]`,
      error,
      info
    );
  }

  private handleReset = () => {
    this.setState({ hasError: false, error: null });
    this.props.onReset?.();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const message = this.state.error?.message || 'An unexpected rendering error occurred.';
    const stack = this.state.error?.stack || '';

    return (
      <div className="p-6 max-w-2xl mx-auto">
        <Card className="p-6 bg-[#FBF5E9] border-2 border-[#1F1A17] space-y-4">
          <div className="flex items-start gap-3">
            <AlertTriangle size={22} className="text-[#B42318] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1 min-w-0 flex-1">
              <h2 className="font-retro-body text-xl font-bold text-[#1F1A17]">
                Something went wrong on this page
              </h2>
              <p className="font-retro-body text-sm text-[#4D433C] break-words">
                {message}
              </p>
            </div>
          </div>

          {stack && (
            <details className="border-2 border-[#1F1A17] bg-[#F3E9D7] p-3">
              <summary className="font-retro-body text-xs font-bold uppercase text-[#1F1A17] cursor-pointer">
                Error stack trace
              </summary>
              <pre className="mt-2 font-retro-mono text-xs text-[#4D433C] whitespace-pre-wrap break-all overflow-x-auto max-h-56">
                {stack}
              </pre>
            </details>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Button type="button" size="sm" onClick={this.handleReset}>
              Try again
            </Button>
            <Link
              to="/dashboard"
              onClick={() => this.setState({ hasError: false, error: null })}
              className="font-retro-body text-sm font-bold text-[#1F1A17] underline underline-offset-4 hover:text-[#B42318]"
            >
              Go to Dashboard
            </Link>
          </div>
        </Card>
      </div>
    );
  }
}
