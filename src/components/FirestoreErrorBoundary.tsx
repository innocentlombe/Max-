import React from 'react';
import { AlertTriangle } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class FirestoreErrorBoundary extends React.Component<
  { children: React.ReactNode; title?: string },
  State
> {
  constructor(props: { children: React.ReactNode; title?: string }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    let display = error.message || 'Unable to connect to Firestore database.';
    try {
      const parsed = JSON.parse(error.message);
      if (parsed?.error) {
        display = parsed.error;
      }
    } catch {
      // Keep raw message
    }
    return { hasError: true, message: display };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="border border-red-500/40 bg-red-950/30 p-6 space-y-3"
        >
          <div className="flex items-center gap-2 text-red-300">
            <AlertTriangle className="h-5 w-5 shrink-0" />
            <h3 className="font-display text-sm font-semibold">
              {this.props.title || 'Firestore Data Error'}
            </h3>
          </div>
          <p className="text-xs text-red-200 leading-relaxed">{this.state.message}</p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, message: '' })}
            className="border border-red-400/40 bg-red-900/30 px-3 py-1.5 text-xs font-medium text-red-100 hover:bg-red-900/50 cursor-pointer"
          >
            Retry
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
