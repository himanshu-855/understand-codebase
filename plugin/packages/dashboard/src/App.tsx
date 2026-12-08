import { useEffect } from "react";
import { GraphCanvas } from "./components/GraphCanvas.js";
import { PathFinderModal } from "./components/PathFinderModal.js";
import { SearchFilterBar } from "./components/SearchFilterBar.js";
import { ShortcutsModal } from "./components/ShortcutsModal.js";
import { Sidebar } from "./components/Sidebar.js";
import { SourceViewer } from "./components/SourceViewer.js";
import { StatusBanners } from "./components/StatusBanners.js";
import { useGraphStore } from "./store/graph-store.js";

export function App() {
  const loadFromServer = useGraphStore((s) => s.loadFromServer);
  const theme = useGraphStore((s) => s.theme);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get("token") ?? "";
    void loadFromServer(token);
  }, [loadFromServer]);

  return (
    <div
      data-theme={theme}
      className="flex h-screen w-screen flex-col overflow-hidden bg-[var(--bg-root)] text-[var(--text-primary)]"
    >
      <SearchFilterBar />
      <StatusBanners />
      <main className="relative flex flex-1 overflow-hidden">
        <GraphCanvas />
        <Sidebar />
      </main>
      <SourceViewer />
      <PathFinderModal />
      <ShortcutsModal />
    </div>
  );
}
