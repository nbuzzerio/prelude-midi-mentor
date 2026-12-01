import { Component, lazy, Suspense, type ComponentType, type ReactNode } from "react";

export class FeatureImportError extends Error {
  constructor(cause: unknown) {
    super("Prelude could not load the feature module.", { cause });
  }
}

/** Reuse a loaded module immediately. A rejected lazy type belongs only to the failed mount. */
export function retryableLazy<P extends object>(load: () => Promise<{ default: ComponentType<P> }>, fallback: ReactNode) {
  let loaded: ComponentType<P> | undefined;
  return class FeatureModule extends Component<P> {
    private readonly View: ComponentType<P> = loaded ?? lazy(async () => {
      try {
        const module = await load();
        loaded = module.default;
        return module;
      }
      catch (cause) { throw new FeatureImportError(cause); }
    });

    render() {
      const View = this.View;
      return <Suspense fallback={fallback}><View {...this.props} /></Suspense>;
    }
  };
}
