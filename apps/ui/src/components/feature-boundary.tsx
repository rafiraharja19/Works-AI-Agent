import { Component, type ErrorInfo, type ReactNode } from "react";

/**
 * Pembatas galat untuk fitur sekunder (K4, 14b.5b): diagram, chart, web-app, artifact, dan penanda Explain. Bila anak melempar
 * galat saat render, hanya bagian itu yang diganti catatan kecil; thread dan halaman tetap hidup.
 */
type Props = { children: ReactNode; label?: string; resetKey?: unknown };
type State = { failed: boolean; resetKey: unknown };

export class FeatureBoundary extends Component<Props, State> {
  state: State = { failed: false, resetKey: this.props.resetKey };

  static getDerivedStateFromError(): Partial<State> {
    return { failed: true };
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    // Konten berganti (mis. artifact lain dibuka): coba render lagi.
    return props.resetKey !== state.resetKey ? { failed: false, resetKey: props.resetKey } : null;
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("FeatureBoundary", this.props.label ?? "", error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <p role="alert" data-feature-error="" className="rounded-md border border-border bg-surface-2 px-3 py-2 text-footnote text-muted-foreground">
        This part could not be shown.
      </p>
    );
  }
}
