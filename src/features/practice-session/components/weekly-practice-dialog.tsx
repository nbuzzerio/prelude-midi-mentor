import { ModalDialog } from "@/components/modal-dialog";
import { useId, useRef, type ReactNode } from "react";

export default function WeeklyPracticeDialog({ children, description, descriptionId: providedDescriptionId, footer, onClose, title }: Readonly<{ children: ReactNode; description: string; descriptionId?: string; footer: ReactNode; onClose: () => void; title: string }>) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const descriptionId = providedDescriptionId ?? `${titleId}-description`;
  return <ModalDialog labelledBy={titleId} describedBy={descriptionId} initialFocus={titleRef} onDismiss={onClose}
    className="fixed inset-0 m-auto flex max-h-[92dvh] w-[calc(100%_-_1.5rem)] max-w-4xl flex-col overflow-auto rounded-xl border border-white/15 bg-zinc-950 p-4 text-zinc-100 shadow-2xl backdrop:bg-black/70 sm:p-6">
      <header><h2 className="text-xl font-bold" id={titleId} ref={titleRef} tabIndex={-1}>{title}</h2><p className="mt-1 text-sm text-zinc-400" id={descriptionId}>{description}</p></header>
      <div className="mt-4 min-h-0 overflow-y-auto pr-1">{children}</div>
      <footer className="mt-4 flex flex-wrap justify-end gap-3 border-t border-white/10 pt-4">{footer}</footer>
  </ModalDialog>;
}
