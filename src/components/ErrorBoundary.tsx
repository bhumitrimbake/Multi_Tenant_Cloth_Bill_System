import { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';

interface Props {
  children: ReactNode;
  /** Shown in the fallback so the user knows which screen failed */
  label?: string;
}

interface State {
  error: Error | null;
}

/**
 * Without this, a render error anywhere in a screen unmounts the whole app and
 * leaves a blank (or frozen-looking) page with no explanation. This keeps the
 * rest of the app alive and puts the actual error on screen.
 */
export default class ErrorBoundary extends Component<Props, State> {
  // This project has no @types/react installed, so the base class resolves to `any`
  // and its members must be declared here for TypeScript. `declare` emits no code.
  declare props: Props;
  declare setState: (state: Partial<State>) => void;

  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Screen crashed:', error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="bg-white border border-red-200 rounded-2xl p-6 max-w-2xl mx-auto my-8 shadow-sm">
          <div className="flex items-center gap-2 text-red-700">
            <AlertTriangle className="w-5 h-5" />
            <h2 className="font-bold text-lg">
              {this.props.label ? `${this.props.label} could not be displayed` : 'Something went wrong'}
            </h2>
          </div>
          <p className="text-sm text-slate-600 mt-2">
            Your data is safe — this is a display problem only. Please share the details below if it keeps happening.
          </p>
          <pre className="mt-3 p-3 bg-slate-50 border border-slate-200 rounded-lg text-[11px] text-slate-700 overflow-x-auto whitespace-pre-wrap">
            {this.state.error.message}
          </pre>
          <button
            onClick={() => this.setState({ error: null })}
            className="mt-4 px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700"
          >
            Try again
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
