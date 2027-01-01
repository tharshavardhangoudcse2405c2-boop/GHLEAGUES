import { Component, type ErrorInfo, type ReactNode } from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    let message = error.message || 'An unexpected error occurred.';
    try {
      const parsed = JSON.parse(message);
      if (parsed?.error) message = parsed.error;
    } catch {
      // Plain error message
    }
    return { hasError: true, message };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('GH LEAGUES UI ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#08080A] text-[#F5F5F7] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#111114] border border-[#27272F] rounded-xl p-8 text-center">
            <h1 className="font-display text-3xl font-bold text-[#F5B82E] mb-3">
              Something went wrong
            </h1>
            <p className="text-sm text-[#A1A1AA] mb-6 leading-relaxed">{this.state.message}</p>
            <button
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 bg-[#F5B82E] text-[#08080A] font-semibold text-sm rounded-lg hover:bg-[#E0A21B] transition-colors"
            >
              Reload page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
