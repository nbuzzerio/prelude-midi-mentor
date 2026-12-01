import { Component, createRef, type ReactNode } from "react";
import { FeatureImportError } from "./retryable-lazy";

type Props = Readonly<{
  name: string;
  children: ReactNode;
  active?: boolean;
  recovery?: string;
  onExit?: () => void;
  exitLabel?: string;
  onFailure?: () => void;
  onRetry?: () => void;
  application?: boolean;
  allowRetry?: boolean;
}>;

export class FeatureBoundary extends Component<Props, { failure: { error: unknown } | null }> {
  state = { failure: null as { error: unknown } | null };
  private heading = createRef<HTMLHeadingElement>();

  static getDerivedStateFromError(error: unknown) {
    return { failure: { error } };
  }

  componentDidCatch() {
    this.props.onFailure?.();
    if (this.props.active !== false) this.heading.current?.focus();
  }

  componentDidUpdate(previous: Props) {
    if (this.state.failure && previous.active === false && this.props.active) this.heading.current?.focus();
  }

  render() {
    if (!this.state.failure) return this.props.children;
    const { name, recovery, application, exitLabel, onExit, onRetry } = this.props;
    const failedImport = this.state.failure.error instanceof FeatureImportError;
    return <section className="mx-auto grid max-w-xl gap-3 rounded-xl border border-zinc-700 bg-zinc-900 p-5 text-white" aria-label={name + " recovery"}>
      <h2 className="text-xl font-bold" ref={this.heading} tabIndex={-1}>{name} encountered an error</h2>
      {failedImport && <p>{navigator.onLine
        ? "Prelude could not load this feature. Try again. If this version’s files are no longer available, open Prelude in a new tab."
        : "Prelude could not load this feature offline. Reconnect and retry if its files are missing from the offline cache."}</p>}
      <p>{recovery ?? "Saved work can be reopened. Unsaved changes, active practice and temporary recordings in the failed view may be lost."}</p>
      <div className="flex flex-wrap gap-2">
        {this.props.allowRetry !== false && <button className="min-h-11 rounded bg-sky-700 px-4" type="button" onClick={() => {
          onRetry?.();
          this.setState({ failure: null });
        }}>Retry</button>}
        {onExit && <button className="min-h-11 rounded bg-zinc-700 px-4" type="button" onClick={onExit}>{exitLabel}</button>}
        {(application || failedImport) && <a className="inline-flex min-h-11 items-center rounded px-2 underline" href={window.location.href} target="_blank" rel="noopener noreferrer">Open Prelude in a new tab</a>}
      </div>
    </section>;
  }
}
