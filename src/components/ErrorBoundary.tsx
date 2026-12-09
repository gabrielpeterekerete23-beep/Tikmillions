import React, { Component, ErrorInfo, ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
  isPermissionError: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    message: '',
    isPermissionError: false
  };

  static getDerivedStateFromError(error: Error): State {
    let message = error.message || 'An unexpected error occurred.';
    let isPermissionError = false;

    try {
      const parsed = JSON.parse(error.message);
      if (parsed && typeof parsed.error === 'string') {
        message = `${parsed.error}${parsed.path ? ` (${parsed.operationType} on ${parsed.path})` : ''}`;
        isPermissionError = parsed.error.toLowerCase().includes('permission') || parsed.error.toLowerCase().includes('insufficient');
      }
    } catch {
      isPermissionError = message.toLowerCase().includes('permission');
    }

    return { hasError: true, message, isPermissionError };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Marketplace ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#faf8f7] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-stone-200 rounded-2xl p-8 shadow-sm space-y-4">
            <p className="text-xs font-semibold uppercase tracking-widest text-red-700">
              {this.state.isPermissionError ? 'Access Verification Needed' : 'Application Recovery'}
            </p>
            <h1 className="text-xl font-semibold text-stone-900">
              Something interrupted this marketplace view
            </h1>
            <p className="text-sm text-stone-600 leading-relaxed break-words">
              {this.state.message}
            </p>
            <div className="pt-2 flex items-center gap-3">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2.5 bg-stone-900 text-white text-sm font-medium rounded-lg hover:bg-stone-800 transition-colors cursor-pointer"
              >
                Reload Marketplace
              </button>
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, message: '', isPermissionError: false })}
                className="px-4 py-2.5 border border-stone-200 text-stone-700 text-sm font-medium rounded-lg hover:bg-stone-50 transition-colors cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
