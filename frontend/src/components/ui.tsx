"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { animate, motion, useInView, useReducedMotion } from "motion/react";

import { ArrowRightIcon, EyeIcon, EyeOffIcon } from "@/components/icons";
import type { ComplaintStatus } from "@/lib/api";
import { EASE_OUT, useMotionVariants } from "@/lib/motion";
import { cx, inputClass, StatusPill } from "./ui-styles";

/**
 * Everything in this file animates, which is why it is a Client Component and
 * why it carries Motion. The motion-free primitives live in `./ui-styles` —
 * importing one of those from here (or from a server page) costs nothing.
 *
 * Re-exported below so `@/components/ui` remains the single import site for
 * callers that mix the two.
 */
export * from "./ui-styles";

export function Reveal({
  className,
  children,
  as = "div",
  eager = false,
}: {
  className?: string;
  children: ReactNode;
  as?: "div" | "section" | "header";
  eager?: boolean;
}) {
  const { fadeInUp } = useMotionVariants();
  const Component =
    as === "section" ? motion.section : as === "header" ? motion.header : motion.div;

  return (
    <Component
      variants={fadeInUp}
      initial={eager ? "show" : "hidden"}
      whileInView="show"
      viewport={{ once: true, margin: "-80px" }}
      className={className}
    >
      {children}
    </Component>
  );
}

export function RevealGroup({
  className,
  children,
  as = "div",
}: {
  className?: string;
  children: ReactNode;
  as?: "div" | "section";
}) {
  const { staggerContainer } = useMotionVariants();
  const Component = as === "section" ? motion.section : motion.div;

  return (
    <Component
      variants={staggerContainer}
      initial="hidden"
      whileInView="show"
      viewport={{ once: true, margin: "-80px" }}
      className={className}
    >
      {children}
    </Component>
  );
}

/**
 * A single item inside a `RevealGroup` — fades and rises in on its parent's
 * stagger schedule. Use it to wrap non-motion children (a plain `<Link>`, a
 * card) so they join the sequence without each needing their own motion node.
 */
export function RevealItem({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  const { fadeInUp } = useMotionVariants();
  return (
    <motion.div variants={fadeInUp} className={className}>
      {children}
    </motion.div>
  );
}

type Tone = "primary" | "secondary";

function toneClasses(tone: Tone) {
  return tone === "secondary"
    ? {
        icon: "bg-secondary-soft text-secondary ring-secondary/20",
        link: "text-secondary",
        border: "hover:border-secondary/35",
      }
    : {
        icon: "bg-primary-soft text-primary ring-primary/20",
        link: "text-primary",
        border: "hover:border-primary/35",
      };
}

export function FeatureCard({
  icon,
  title,
  description,
  href,
  tone = "primary",
  cta = "Open",
  className,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  href?: string;
  tone?: Tone;
  cta?: string;
  className?: string;
}) {
  const { fadeInUp } = useMotionVariants();
  const reduce = useReducedMotion();
  const toneClass = toneClasses(tone);
  const content = (
    <>
      <span
        className={cx(
          "flex size-10 shrink-0 items-center justify-center rounded-xl ring-1 ring-inset",
          toneClass.icon,
        )}
      >
        {icon}
      </span>
      <span className="mt-4 block text-base font-semibold tracking-tight sm:text-lg">
        {title}
      </span>
      <span className="mt-1.5 block text-sm leading-relaxed text-muted">
        {description}
      </span>
      {href && (
        <span
          className={cx(
            "mt-4 inline-flex items-center gap-1.5 text-sm font-semibold",
            toneClass.link,
          )}
        >
          {cta}
          <ArrowRightIcon className="size-4" />
        </span>
      )}
    </>
  );

  const classes = cx(
    "block h-full rounded-2xl border border-border bg-surface p-4 shadow-[var(--shadow-card)] transition-colors duration-200 sm:p-5",
    toneClass.border,
    className,
  );

  if (href) {
    return (
      <motion.div
        variants={fadeInUp}
        whileHover={reduce ? undefined : { y: -4 }}
        whileTap={reduce ? undefined : { scale: 0.99 }}
      >
        <Link href={href} className={classes}>
          {content}
        </Link>
      </motion.div>
    );
  }

  return (
    <motion.div
      variants={fadeInUp}
      whileHover={reduce ? undefined : { y: -3 }}
      className={classes}
    >
      {content}
    </motion.div>
  );
}

export function StatTile({
  label,
  value,
  icon,
  tone = "primary",
  className,
}: {
  label: string;
  value: number | string;
  icon: ReactNode;
  tone?: Tone;
  className?: string;
}) {
  const { fadeInUp } = useMotionVariants();
  const reduce = useReducedMotion();
  const toneClass = toneClasses(tone);
  const displayValue =
    typeof value === "number" ? value.toLocaleString("en-IN") : value;

  return (
    <motion.div
      variants={fadeInUp}
      whileHover={reduce ? undefined : { y: -3 }}
      whileTap={reduce ? undefined : { scale: 0.99 }}
      className={cx(
        "min-h-30 rounded-2xl border border-border bg-surface p-4 shadow-[var(--shadow-card)] sm:p-5",
        toneClass.border,
        className,
      )}
    >
      <div
        className={cx(
          "flex size-10 items-center justify-center rounded-xl ring-1 ring-inset",
          toneClass.icon,
        )}
      >
        {icon}
      </div>
      <p className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">
        {displayValue}
      </p>
      <p className="mt-1 text-sm font-medium text-muted">{label}</p>
    </motion.div>
  );
}

export function StoryStep({
  index,
  label,
  status,
  photoUrl,
  caption,
}: {
  index: number;
  label: string;
  status: ComplaintStatus;
  photoUrl?: string | null;
  caption: string;
}) {
  const { fadeInUp } = useMotionVariants();

  return (
    <motion.article
      variants={fadeInUp}
      className="overflow-hidden rounded-2xl border border-border bg-surface shadow-[var(--shadow-card)]"
    >
      <div className="relative aspect-[4/3] bg-surface-muted">
        {photoUrl ? (
          // Seed/demo uploads are served by the backend through the existing rewrite.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={photoUrl}
            alt=""
            className="h-full w-full object-cover"
            loading="lazy"
          />
        ) : (
          <div className="flex h-full items-center justify-center bg-[linear-gradient(135deg,var(--primary-soft),var(--secondary-soft))]">
            <span className="flex size-14 items-center justify-center rounded-2xl bg-surface/80 text-xl font-semibold text-primary shadow-[var(--shadow-card)]">
              {index}
            </span>
          </div>
        )}
        <div className="absolute left-3 top-3 rounded-full bg-surface/90 px-2.5 py-1 text-xs font-semibold shadow-[var(--shadow-card)] backdrop-blur">
          Step {index}
        </div>
      </div>
      <div className="p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-semibold tracking-tight">{label}</h3>
          <StatusPill status={status} />
        </div>
        <p className="mt-2 text-sm leading-relaxed text-muted">{caption}</p>
      </div>
    </motion.article>
  );
}

export function PasswordInput({
  className,
  disabled,
  ...props
}: Omit<ComponentProps<"input">, "type">) {
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOffIcon : EyeIcon;

  return (
    <div className="relative">
      <input
        {...props}
        type={visible ? "text" : "password"}
        disabled={disabled}
        className={cx(inputClass, "pr-12", className)}
      />
      <button
        type="button"
        disabled={disabled}
        aria-label={visible ? "Hide password" : "Show password"}
        aria-pressed={visible}
        onClick={() => setVisible((current) => !current)}
        className="absolute right-2 top-1/2 inline-flex size-8 -translate-y-1/2 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-muted hover:text-foreground focus:outline-none focus:ring-4 focus:ring-[var(--ring)] disabled:pointer-events-none disabled:opacity-50"
      >
        <Icon className="size-4" />
      </button>
    </div>
  );
}

/**
 * A number that counts up from zero the first time it scrolls into view.
 *
 * The server renders the final value, so it is right without JavaScript and
 * for reduced-motion users; the count only replays it on the client.
 */
export function CountUp({ value, className }: { value: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const reduce = useReducedMotion();
  const format = (n: number) => Math.round(n).toLocaleString("en-IN");

  useEffect(() => {
    const node = ref.current;
    if (!node || !inView || reduce || value <= 0) return;
    const controls = animate(0, value, {
      duration: Math.min(1.4, 0.6 + value / 400),
      ease: EASE_OUT,
      onUpdate: (latest) => {
        node.textContent = format(latest);
      },
    });
    return () => controls.stop();
  }, [inView, reduce, value]);

  return (
    <span ref={ref} className={className}>
      {format(value)}
    </span>
  );
}
