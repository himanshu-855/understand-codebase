import { Fragment, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import HeroMap from "./components/HeroMap";
import Demo from "./components/Demo";
import Footer from "./components/Footer";
import Logo from "./components/Logo";
import { Pipeline, ProgressBar, Reveal, Settle } from "./components/Scroll";
import { CLAUDE_CODE_INSTALL, COMMANDS, COVERAGE, FAQ, INSTALL_NEEDS, INSTALL_OS, INSTALL_STEPS, REPO_URL, STEPS } from "./content";

function Commands() {
  const [i, setI] = useState(0);
  const c = COMMANDS[i];
  return (
    <div className="mt-10 grid gap-5 lg:grid-cols-[320px_1fr]">
      <ul className="flex gap-2 overflow-x-auto lg:block lg:space-y-1">
        {COMMANDS.map((x, k) => (
          <li key={x.cmd} className="shrink-0">
            <button aria-pressed={k === i} onClick={() => setI(k)} className={`w-full cursor-pointer whitespace-nowrap rounded-xl px-4 py-3 text-left text-sm ${k === i ? "bg-raised text-paper" : "text-soft hover:text-paper"}`}>{x.title}</button>
          </li>
        ))}
      </ul>
      <div className="min-w-0 rounded-3xl border border-line bg-sheet p-5 sm:p-8">
        <AnimatePresence mode="wait">
          <motion.div key={c.cmd} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
            <p className="max-w-[60ch] leading-relaxed">{c.text}</p>
            <div className="mt-5 overflow-x-auto rounded-xl bg-ink p-4 font-mono text-[13px] leading-7">
              <div className="text-gold">{c.cmd}</div>
              {c.out.map((l, n) => (<motion.div key={l} className="text-soft" initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.2 + n * 0.22 }}>{l}</motion.div>))}
            </div>
            <p className="mt-3 text-xs text-soft">Illustrative output for the sample project.</p>
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

function CodeBox({ label, text }: { label: string; text: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setState("copied"); setTimeout(() => setState("idle"), 2000); }
    catch { setState("failed"); }
  };
  return (
    <div className="rounded-xl border border-line bg-ink">
      <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-2 text-sm text-soft">
        <span>{label}</span>
        <button className="btn !px-3 !py-1.5" onClick={copy} aria-live="polite">{state === "copied" ? "Copied" : "Copy"}</button>
      </div>
      <pre tabIndex={0} aria-label={label} className="overflow-x-auto p-4 font-mono text-[13px] leading-7">{text}</pre>
      {state === "failed" && <p className="px-4 pb-3 text-sm text-gold">Copying is blocked here. Select the text and copy it.</p>}
    </div>
  );
}

function Install() {
  const [os, setOs] = useState(0);
  const o = INSTALL_OS[os];
  return (
    <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)]">
      <div className="min-w-0">
        <div role="tablist" aria-label="Operating system" className="mb-4 inline-flex rounded-full border border-line p-1">
          {INSTALL_OS.map((x, i) => (
            <button key={x.id} role="tab" id={`os-${x.id}`} aria-selected={i === os} aria-controls="os-panel" onClick={() => setOs(i)}
              className={`rounded-full px-4 py-1.5 text-sm ${i === os ? "bg-gold text-ink" : "text-soft"}`}>{x.label}</button>
          ))}
        </div>
        <div id="os-panel" role="tabpanel" aria-labelledby={`os-${o.id}`} className="space-y-4">
          <CodeBox label={`Install. ${o.note}`} text={o.install} />
          <details className="rounded-xl border border-line px-4 py-3">
            <summary className="cursor-pointer text-sm font-semibold">Update, remove or check the install</summary>
            <div className="mt-3 space-y-3">
              <CodeBox label="Update" text={o.update} />
              <CodeBox label="Remove" text={o.remove} />
            </div>
          </details>
        </div>
        <p className="mt-4 text-sm text-soft">Needs {INSTALL_NEEDS.join(" and ")}. No account, no API key and no build step.</p>
        <h3 className="mt-8 text-lg font-semibold">Using Claude Code?</h3>
        <p className="mt-1 text-soft">Install it from the plugin marketplace instead, so the commands do not appear twice.</p>
        <div className="mt-3"><CodeBox label="In Claude Code" text={CLAUDE_CODE_INSTALL.join("\n")} /></div>
      </div>
      <div className="min-w-0">
        <ol className="space-y-5">
          {INSTALL_STEPS.map((s, i) => (
            <li key={s.title} className="flex gap-4">
              <span aria-hidden className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full border border-line text-sm text-soft">{i + 1}</span>
              <div><h3 className="font-semibold">{s.title}</h3><p className="mt-1 leading-relaxed text-soft">{s.text}</p></div>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <>
      <a href="#top" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-gold focus:px-4 focus:py-2 focus:text-ink">Skip to content</a>
      <header className="sticky top-0 z-30 border-b border-line bg-ink/90 backdrop-blur">
        <nav className="wrap flex h-16 items-center justify-between gap-4" aria-label="Main">
          <a href="#top" className="flex items-center gap-2.5 font-display text-lg font-bold"><Logo size={32} animate />Understand Codebase</a>
          <div className="flex items-center gap-6 text-sm text-soft">
            <a className="hidden hover:text-paper sm:block" href="#demo">Demo</a>
            <a className="hidden hover:text-paper sm:block" href="#commands">Commands</a>
            <a className="hidden hover:text-paper md:block" href="#how">How it works</a>
            <a className="btn !py-2" href="#install">Install</a>
          </div>
        </nav>
        <ProgressBar />
      </header>

      <main id="top" tabIndex={-1}>
        <section className="wrap pb-6 pt-14 sm:pt-20">
          <h1 className="max-w-[16ch] text-[clamp(2.6rem,7.4vw,5.6rem)] font-bold leading-[0.98]">
            {"See how your codebase fits together".split(" ").map((word, i, all) => (
              <Fragment key={i}>
              <motion.span className="inline-block" initial={{ opacity: 0, y: "0.5em" }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.08, duration: 0.55, ease: [0.22, 1, 0.36, 1] }}>{word}</motion.span>
              {i < all.length - 1 ? " " : null}
              </Fragment>
            ))}
          </h1>
          <p className="lead text-lg">Understand Codebase turns any project into an interactive map with plain-language explanations, so a new teammate knows where to start.</p>
          <div className="mb-10 mt-7 flex flex-wrap gap-3">
            <a className="btn btn-gold" href="#demo">Try the demo</a>
            <a className="btn" href={REPO_URL}>View on GitHub</a>
          </div>
          <HeroMap />
        </section>

        <section id="demo" className="wrap section">
          <Reveal>
            <h2 className="h2">Explore a sample project</h2>
            <p className="lead">Open a layer, click a file, search, or take the tour. This is a small made-up app running entirely in your browser.</p>
          </Reveal>
          <div className="mt-10"><Settle><Demo /></Settle></div>
        </section>

        <section id="commands" className="wrap section">
          <Reveal>
            <h2 className="h2">Commands</h2>
            <p className="lead">Eight commands run inside your AI coding tool, next to the dashboard.</p>
          </Reveal>
          <Reveal><Commands /></Reveal>
        </section>

        <section className="wrap section">
          <Reveal>
            <h2 className="h2">In the dashboard</h2>
          </Reveal>
          <div className="mt-10 grid gap-x-14 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
            {([
              ["Layers first", "Start with the big picture and open only what you need."],
              ["Guided tours", "Walk the project in the order that makes sense, with lesson notes beside the code."],
              ["Smart search", "Find things by name or related words, then filter by type, layer or complexity."],
              ["Path finder", "See the shortest route connecting any two parts."],
              ["Views for different readers", "Junior developer, product manager and power user modes."],
              ["Export and share", "Save a PNG, SVG or filtered JSON, or commit the graph for your team."],
            ] as const).map(([t, d], i) => (
              <Reveal key={t} delay={(i % 3) * 0.1}><div className="group relative border-t border-line pt-4"><span aria-hidden="true" className="absolute -top-px left-0 h-0.5 w-0 bg-gold transition-all duration-500 group-hover:w-full" /><h3 className="text-xl font-semibold">{t}</h3><p className="mt-2 text-sm leading-relaxed text-soft">{d}</p></div></Reveal>
            ))}
          </div>
        </section>

        <section id="how" className="wrap section">
          <Reveal>
            <h2 className="h2">How it works</h2>
            <p className="lead">Parsers collect the facts. The model adds the meaning. It cannot change what the parsers found.</p>
          </Reveal>
          <Pipeline steps={STEPS} />
        </section>

        <section id="reads" className="wrap section">
          <Reveal>
            <h2 className="h2">Supported languages and files</h2>
          </Reveal>
          <div className="mt-10 space-y-6">
            {COVERAGE.map((g) => (
              <div key={g.label} className="grid gap-3 border-t border-line pt-5 md:grid-cols-[300px_1fr]">
                <h3 className="text-lg font-semibold">{g.label}</h3>
                <motion.ul className="flex flex-wrap gap-2" initial="off" whileInView="on" viewport={{ once: true }} transition={{ staggerChildren: 0.04 }}>
                  {g.items.map((x) => (<motion.li key={x} variants={{ off: { opacity: 0, scale: 0.7 }, on: { opacity: 1, scale: 1 } }} className="rounded-full bg-raised px-3 py-1 text-sm">{x}</motion.li>))}
                </motion.ul>
              </div>
            ))}
          </div>
        </section>

        <section id="install" className="border-y border-line bg-sheet">
          <div className="wrap section">
            <Reveal>
              <h2 className="h2">Install</h2>
              <p className="lead">Install once and every supported tool on your computer gets it.</p>
            </Reveal>
            <Install />
          </div>
        </section>

        <section id="faq" className="wrap section">
          <Reveal>
            <h2 className="h2">Frequently asked questions</h2>
          </Reveal>
          <div className="mt-8 max-w-3xl">
            {FAQ.map(([q, a]) => (
              <details key={q} className="border-b border-line py-4"><summary className="cursor-pointer font-semibold">{q}</summary><p className="mt-2 leading-relaxed text-soft">{a}</p></details>
            ))}
          </div>
        </section>
      </main>

      <Footer />
    </>
  );
}
