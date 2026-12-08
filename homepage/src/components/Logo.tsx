import { motion } from "motion/react";

// A "U" drawn as a graph: three parts of a codebase and the path that joins them.
export default function Logo({ size = 32, animate = false }: { size?: number; animate?: boolean }) {
  const dot = (cx: number, cy: number, fill: string, delay: number) => (
    <motion.circle cx={cx} cy={cy} r="5" fill={fill} initial={animate ? { scale: 0 } : false} whileInView={{ scale: 1 }} viewport={{ once: true }} transition={{ delay, type: "spring", stiffness: 300, damping: 18 }} />
  );
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <rect width="48" height="48" rx="12" fill="#252019" />
      <motion.path d="M14 13v13a10 10 0 0 0 20 0V13" fill="none" stroke="#dca968" strokeWidth="4" strokeLinecap="round"
        initial={animate ? { pathLength: 0 } : false} whileInView={{ pathLength: 1 }} viewport={{ once: true }} transition={{ duration: 0.9, ease: "easeInOut" }} />
      {dot(14, 13, "#6ea8cf", 0.1)}
      {dot(24, 36, "#b196d6", 0.5)}
      {dot(34, 13, "#7dbb8e", 0.9)}
    </svg>
  );
}
