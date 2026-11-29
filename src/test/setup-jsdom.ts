// VexFlow draws SVG in Prelude, but asks a 2D canvas for text measurements.
// These fixed metrics support structural layout assertions in jsdom.
function createMeasurementContext() {
  return {
    font: "10px sans-serif",
    measureText(text: string): TextMetrics {
      const width = Array.from(text).length * 8;
      return {
        width,
        actualBoundingBoxLeft: 0,
        actualBoundingBoxRight: width,
        actualBoundingBoxAscent: width ? 8 : 0,
        actualBoundingBoxDescent: width ? 2 : 0,
        fontBoundingBoxAscent: 8,
        fontBoundingBoxDescent: 2,
        emHeightAscent: 8,
        emHeightDescent: 2,
        alphabeticBaseline: 0,
        hangingBaseline: 0,
        ideographicBaseline: 0,
      };
    },
  };
}

if (typeof window !== "undefined" && window.navigator.userAgent.includes("jsdom")) {
  const prototype = window.HTMLCanvasElement.prototype;
  const getContext = prototype.getContext;
  const contexts = new WeakMap<HTMLCanvasElement, ReturnType<typeof createMeasurementContext>>();
  Object.defineProperty(prototype, "getContext", {
    value(this: HTMLCanvasElement, type: string, ...options: unknown[]) {
      if (type !== "2d") return Reflect.apply(getContext, this, [type, ...options]);
      let context = contexts.get(this);
      if (!context) {
        context = createMeasurementContext();
        contexts.set(this, context);
      }
      return context;
    },
  });
}
