import { Component, type ErrorInfo, type ReactNode } from "react";

interface State { failed: boolean }

/** Fängt unerwartete Darstellungsfehler ab und zeigt statt einer leeren Seite eine verständliche Meldung. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State { return { failed: true }; }

  componentDidCatch(error: Error, info: ErrorInfo) { console.error("Darstellungsfehler:", error, info.componentStack); }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="page" role="alert">
        <h1>Das hat leider nicht geklappt</h1>
        <p>Beim Anzeigen ist ein unerwarteter Fehler aufgetreten. Deine Einstellungen sind unverändert gespeichert.</p>
        <button type="button" className="icon" onClick={() => location.reload()}>Seite neu laden</button>
      </main>
    );
  }
}
