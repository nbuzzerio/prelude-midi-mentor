import { useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";

function tabStops(container: ParentNode) {
  const candidates = [...container.querySelectorAll<HTMLElement>(
    'button, input:not([type="hidden"]), select, textarea, a[href], summary, [tabindex]',
  )].filter(el => el.tabIndex >= 0 && !el.matches(":disabled") && !el.closest("[hidden], [inert]") &&
    (!el.checkVisibility || el.checkVisibility({ visibilityProperty: true })));
  // The checked member of a radio group is its sequential keyboard stop.
  return candidates.filter(el => !(el instanceof HTMLInputElement && el.type === "radio" && el.name && !el.checked &&
    candidates.some(other => other instanceof HTMLInputElement && other.type === "radio" && other.form === el.form &&
      other.name === el.name && other.checked)));
}

type ModalProps = Readonly<{
  labelledBy: string;
  describedBy: string;
  className: string;
  initialFocus: RefObject<HTMLElement | null>;
  onDismiss?: () => void;
  children: ReactNode;
}>;

export function ModalDialog({ labelledBy, describedBy, className, initialFocus, onDismiss, children }: ModalProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const element = dialog.current!;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const region = previous?.closest("dialog, section, main");
    const parentDialog = previous?.closest("dialog");
    element.showModal();
    initialFocus.current?.focus();
    return () => {
      element.close();
      if (previous?.isConnected && previous !== document.body) previous.focus({ preventScroll: true });
      // The save may also have removed or disabled the opener. Let the receiving view focus itself first.
      queueMicrotask(() => {
        if (document.activeElement !== document.body) return;
        const context = parentDialog?.open ? parentDialog : region;
        const localAction = context?.isConnected ? tabStops(context)[0] : undefined;
        const target = localAction ?? (parentDialog?.open ? parentDialog : tabStops(document.querySelector("main") ?? document.body)[0]);
        target?.focus({ preventScroll: true });
      });
    };
  }, [initialFocus]);
  return <dialog ref={dialog} role="dialog" aria-modal="true" aria-labelledby={labelledBy} aria-describedby={describedBy}
    className={className} tabIndex={-1} onCancel={event => {
      event.preventDefault();
      event.stopPropagation();
      onDismiss?.();
    }} onKeyUp={event => event.stopPropagation()} onKeyDown={event => {
      event.stopPropagation();
      if (event.key === "Escape") {
        event.preventDefault();
        if (!event.repeat) onDismiss?.();
      } else if (event.key === "Tab") {
        const controls = tabStops(event.currentTarget);
        const first = controls[0], last = controls.at(-1);
        const active = document.activeElement;
        const fromHeading = active === initialFocus.current && initialFocus.current !== null && initialFocus.current.tabIndex < 0;
        const wrapBack = event.shiftKey && (active === first || fromHeading || active === event.currentTarget);
        const wrapForward = !event.shiftKey && active === last;
        if (!first || wrapBack || wrapForward) {
          event.preventDefault();
          ((wrapBack ? last : first) ?? event.currentTarget).focus();
        }
      }
    }}>{children}</dialog>;
}
