import { useRef, useState, type ReactNode } from "react";
import { motion, useMotionValueEvent, useReducedMotion, useScroll, useSpring, useTransform } from "motion/react";

/** Thin bar under the header showing how far down the page you are. */
export function ProgressBar() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 120, damping: 30 });
  return <motion.div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-0.5 origin-left bg-gold" style={{ scaleX }} />;
}

/** Brings content up into place the first time it is scrolled to. */
export function Reveal({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div className={className} initial={{ opacity: 0, y: 36 }} whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "0px 0px -80px 0px" }} transition={{ duration: 0.6, delay, ease: [0.22, 1, 0.36, 1] }}>
      {children}
    </motion.div>
  );
}

/** The demo starts tilted back and settles flat as it scrolls into view. */
export function Settle({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "start 0.25"] });
  const rotateX = useTransform(scrollYProgress, [0, 1], [14, 0]);
  const scale = useTransform(scrollYProgress, [0, 1], [0.92, 1]);
  // Drop the 3D transform once flat, so the graph stays sharp and clicks land correctly.
  const [flat, setFlat] = useState(false);
  useMotionValueEvent(scrollYProgress, "change", (v) => setFlat(v > 0.99));
  return (
    <div ref={ref} style={{ perspective: 1400 }}>
      <motion.div style={reduce || flat ? undefined : { rotateX, scale, transformOrigin: "50% 0%" }}>{children}</motion.div>
    </div>
  );
}

/** Five steps joined by a line that fills as you scroll; each step lights up when the line reaches it. */
export function Pipeline({ steps }: { steps: { title: string; text: string }[] }) {
  const ref = useRef<HTMLOListElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 0.85", "end 0.55"] });
  const [reached, setReached] = useState(0);
  useMotionValueEvent(scrollYProgress, "change", (v) => setReached(Math.ceil(v * steps.length)));
  return (
    <ol ref={ref} className="relative mt-12 grid gap-4 md:grid-cols-5">
      <li aria-hidden="true" className="absolute bottom-4 left-[19px] top-4 w-0.5 bg-line md:bottom-auto md:left-[10%] md:right-[10%] md:top-[19px] md:h-0.5 md:w-auto">
        <motion.div className="hidden h-full origin-left bg-gold md:block" style={{ scaleX: reduce ? 1 : scrollYProgress }} />
        <motion.div className="h-full origin-top bg-gold md:hidden" style={{ scaleY: reduce ? 1 : scrollYProgress }} />
      </li>
      {steps.map((s, i) => {
        const on = reduce || i < reached;
        return (
          <li key={s.title} className="relative flex gap-4 md:block md:text-center">
            <span className={`grid size-10 shrink-0 place-items-center rounded-full border-2 font-display font-semibold transition-all duration-300 md:mx-auto ${on ? "scale-110 border-gold bg-gold text-ink" : "border-line bg-ink text-soft"}`}>{i + 1}</span>
            <div className={`transition-opacity duration-300 ${on ? "" : "opacity-80"}`}>
              <h3 className="text-lg font-semibold md:mt-4">{s.title}</h3>
              <p className="mt-1 text-sm text-soft">{s.text}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
