import { Component, Suspense, type ComponentType, type ReactNode } from "react";

export class FeatureImportError extends Error {
  constructor(cause: unknown) {
    super("Prelude could not load the feature module.", { cause });
  }
}

/** Cache a successful import. A fresh mount after a rejection can retry the same loader. */
export function retryableLazy<P extends object>(load: () => Promise<{ default: ComponentType<P> }>, fallback: ReactNode) {
  type View = ComponentType<P>;
  type State = { view: View | null; error: FeatureImportError | null };
  let loaded: View | null = null;
  let pending: Promise<View> | undefined;
  return class FeatureModule extends Component<P, State> {
    state: State = { view: loaded, error: null };
    private mounted = false;

    componentDidMount() {
      this.mounted = true;
      if (this.state.view) return;
      // Ordinary module resolution can paint immediately, including on the first
      // visit. Share an in-flight import across rapid navigation and Strict Mode.
      pending ??= Promise.resolve().then(load).then(module => loaded = module.default)
        .finally(() => { pending = undefined; });
      void pending.then(view => {
        if (this.mounted) this.setState({ view });
      }, cause => {
        if (this.mounted) this.setState({ error: new FeatureImportError(cause) });
      });
    }

    componentWillUnmount() { this.mounted = false; }

    render() {
      if (this.state.error) throw this.state.error;
      const View = this.state.view;
      return View ? <Suspense fallback={fallback}><View {...this.props} /></Suspense> : fallback;
    }
  };
}
