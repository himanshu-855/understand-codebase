import Logo from "./Logo";
import { REPO_URL } from "../content";

const COLUMNS = [
  { title: "Product", links: [["Demo", "#demo"], ["Commands", "#commands"], ["How it works", "#how"], ["Install", "#install"]] },
  { title: "Resources", links: [["Supported languages", "#reads"], ["Questions", "#faq"], ["Source code", REPO_URL], ["Report a problem", `${REPO_URL}/issues`]] },
  { title: "Legal", links: [["License", `${REPO_URL}/blob/main/LICENSE`], ["Third-party notices", `${REPO_URL}/blob/main/THIRD_PARTY_NOTICES.md`], ["Privacy policy", "/privacy/"], ["Terms of service", "/terms/"]] },
];

export default function Footer() {
  return (
    <footer className="border-t border-line bg-sheet">
      <div className="wrap">
        <div className="grid grid-cols-2 gap-10 py-14 sm:grid-cols-3 md:grid-cols-[2fr_1fr_1fr_1fr]">
          <div className="col-span-2 sm:col-span-3 md:col-span-1">
            <div className="flex items-center gap-2.5"><Logo size={28} /><span className="font-display text-base font-semibold">Understand Codebase</span></div>
            <p className="mt-3 max-w-[34ch] text-sm leading-relaxed text-soft">An interactive map of your code, with explanations in plain language.</p>
          </div>
          {COLUMNS.map((c) => (
            <nav key={c.title} aria-label={c.title}>
              <h2 className="text-sm font-semibold tracking-normal">{c.title}</h2>
              <ul className="mt-3 space-y-2.5 text-sm text-soft">
                {c.links.map(([label, href]) => (<li key={label}><a href={href} className="hover:text-paper hover:underline">{label}</a></li>))}
              </ul>
            </nav>
          ))}
        </div>
        <div className="flex flex-col gap-2 border-t border-line py-6 text-[13px] text-soft md:flex-row md:justify-between">
          <p>© {new Date().getFullYear()} Understand Codebase</p>
          <p id="privacy">This website sets no cookies and runs no analytics. The host serving it may keep standard server logs.</p>
        </div>
      </div>
    </footer>
  );
}
