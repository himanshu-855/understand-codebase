import { useEffect } from "react";
import { useGraphStore } from "../store/graph-store.js";

const SHORTCUTS = [
  { key: "Esc", description: "Go back one level / close viewer or modal" },
  { key: "?", description: "Toggle keyboard shortcuts help" },
  { key: "↑ / ↓", description: "Navigate search results" },
  { key: "Enter", description: "Open highlighted search result" },
  { key: "← / →", description: "Previous / Next guided tour step" },
];

export function ShortcutsModal() {
  const { helpOpen, setHelpOpen } = useGraphStore();

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const isInput =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT";
      if (!isInput && e.key === "?") {
        e.preventDefault();
        setHelpOpen(!helpOpen);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [helpOpen, setHelpOpen]);

  if (!helpOpen) return null;

  return (
    <div
      role="dialog"
      aria-label="Keyboard shortcuts"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onClick={() => setHelpOpen(false)}
    >
      <div
        className="w-full max-w-md rounded-xl border border-[rgba(212,165,116,0.25)] bg-[#141414] p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[rgba(212,165,116,0.12)] pb-3">
          <h2 className="font-serif-heading text-lg text-[#f5f0eb]">
            Keyboard Shortcuts
          </h2>
          <button
            type="button"
            onClick={() => setHelpOpen(false)}
            className="rounded-md border border-[rgba(212,165,116,0.25)] px-2.5 py-1 text-xs text-[#a39787] hover:text-[#f5f0eb]"
          >
            Esc
          </button>
        </div>
        <ul className="mt-3 space-y-2.5">
          {SHORTCUTS.map((s) => (
            <li key={s.key} className="flex items-center justify-between gap-4 text-[13px]">
              <span className="text-[#a39787]">{s.description}</span>
              <kbd className="shrink-0 rounded border border-[rgba(212,165,116,0.25)] bg-[#1a1a1a] px-2 py-0.5 font-mono text-xs text-[#d4a574]">
                {s.key}
              </kbd>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
