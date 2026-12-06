import { Component, type ReactNode } from 'react';

interface Props { children: ReactNode }
interface State { error: Error | null }

/**
 * Evita la "página en blanco": si algo falla al dibujar la pantalla, en vez de
 * desmontar toda la app se muestra un aviso con el detalle del error (útil para
 * que quien lo vea pueda enviar una captura) y un botón para recargar.
 */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: { componentStack?: string | null }) {
    console.error('[InfoElec] Error de pantalla:', error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
        <div role="alert" className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
          <h1 className="text-lg font-bold text-slate-900">Algo salió mal</h1>
          <p className="mt-2 text-sm text-slate-500">
            Ocurrió un error inesperado. Recarga la página para continuar; si se repite, envía una captura de este mensaje.
          </p>
          <pre className="mt-3 max-h-32 overflow-auto whitespace-pre-wrap break-words rounded bg-slate-100 p-2 text-left text-[11px] text-slate-600">{error.message}</pre>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-light"
          >
            Recargar
          </button>
        </div>
      </div>
    );
  }
}
