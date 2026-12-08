import { Highlight, themes } from "prism-react-renderer";
import { useEffect, useRef } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useGraphStore } from "../store/graph-store.js";

function inferPrismLanguage(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith(".ts") || lower.endsWith(".tsx")) return "tsx";
  if (lower.endsWith(".js") || lower.endsWith(".jsx") || lower.endsWith(".mjs")) return "jsx";
  if (lower.endsWith(".py")) return "python";
  if (lower.endsWith(".json")) return "json";
  if (lower.endsWith(".md")) return "markdown";
  if (lower.endsWith(".yaml") || lower.endsWith(".yml")) return "yaml";
  if (lower.endsWith(".go")) return "go";
  if (lower.endsWith(".rs")) return "rust";
  return "typescript";
}

export function SourceViewer() {
  const {
    sourceViewer,
    codeLessons,
    closeSourceViewer,
    toggleSourceFullscreen,
  } = useGraphStore();

  const highlightRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!sourceViewer.open || !sourceViewer.highlightRange || sourceViewer.loading) return;
    highlightRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [sourceViewer.open, sourceViewer.highlightRange, sourceViewer.loading]);

  if (!sourceViewer.open) {
    return null;
  }

  const lesson = codeLessons[sourceViewer.filePath];
  const [startLine, endLine] = sourceViewer.highlightRange ?? [0, 0];

  return (
    <div
      role="dialog"
      aria-label={`Source viewer for ${sourceViewer.filePath}`}
      className={
        sourceViewer.fullscreen
          ? "fixed inset-0 z-50 flex flex-col bg-[#0a0a0a]"
          : "fixed inset-y-12 right-[416px] left-6 z-40 flex flex-col rounded-xl border border-[rgba(212,165,116,0.25)] bg-[#111111] shadow-2xl"
      }
    >
      <div className="flex items-center justify-between border-b border-[rgba(212,165,116,0.12)] bg-[#141414] px-4 py-2.5">
        <div className="flex items-center gap-3">
          <span className="font-mono text-xs text-[#d4a574]">{sourceViewer.filePath}</span>
          {startLine > 0 && (
            <span className="rounded bg-[#1a1a1a] px-2 py-0.5 font-mono text-[11px] text-[#a39787]">
              L{startLine}-{endLine}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleSourceFullscreen}
            className="rounded border border-[rgba(212,165,116,0.25)] px-2.5 py-1 text-xs text-[#f5f0eb] hover:border-[#d4a574]"
          >
            {sourceViewer.fullscreen ? "Exit Fullscreen" : "Fullscreen"}
          </button>
          <button
            type="button"
            onClick={closeSourceViewer}
            className="rounded border border-[rgba(212,165,116,0.25)] px-2.5 py-1 text-xs text-[#f5f0eb] hover:border-[#d4a574]"
          >
            Close (Esc)
          </button>
        </div>
      </div>

      <div className="flex flex-1 overflow-hidden">
        <div className="flex-1 overflow-auto p-4 text-xs">
          {sourceViewer.loading ? (
            <p className="text-[#a39787]">Loading source...</p>
          ) : sourceViewer.error ? (
            <p className="text-rose-300">{sourceViewer.error}</p>
          ) : (
            <Highlight
              theme={themes.nightOwl}
              code={sourceViewer.content}
              language={inferPrismLanguage(sourceViewer.filePath)}
            >
              {({ style, tokens, getLineProps, getTokenProps }) => (
                <pre style={{ ...style, background: "transparent", margin: 0 }}>
                  {tokens.map((line, i) => {
                    const lineNumber = i + 1;
                    const isHighlighted =
                      startLine > 0 && lineNumber >= startLine && lineNumber <= endLine;
                    const lineProps = getLineProps({ line });
                    return (
                      <div
                        key={i}
                        ref={lineNumber === startLine ? highlightRef : undefined}
                        {...lineProps}
                        className={`${lineProps.className ?? ""} ${
                          isHighlighted ? "bg-[rgba(212,165,116,0.14)]" : ""
                        }`}
                      >
                        <span className="mr-4 inline-block w-8 select-none text-right text-[#6b5f53]">
                          {lineNumber}
                        </span>
                        {line.map((token, key) => (
                          <span key={key} {...getTokenProps({ token })} />
                        ))}
                      </div>
                    );
                  })}
                </pre>
              )}
            </Highlight>
          )}
        </div>

        {lesson && (
          <aside className="w-80 shrink-0 overflow-y-auto border-l border-[rgba(212,165,116,0.12)] bg-[#141414] p-4 text-xs text-[#f5f0eb]">
            <h3 className="mb-2 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#d4a574]">
              Lesson Notes
            </h3>
            <Markdown remarkPlugins={[remarkGfm]}>{lesson}</Markdown>
          </aside>
        )}
      </div>
    </div>
  );
}
