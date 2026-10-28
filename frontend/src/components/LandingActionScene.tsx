"use client";

import Link from "next/link";
import { motion } from "motion/react";
import type { ReactNode } from "react";

import { useMotionVariants } from "@/lib/motion";

import {
  ArrowRightIcon,
  BuildingIcon,
  CameraIcon,
  CheckIcon,
  MapIcon,
  PinIcon,
} from "./icons";
import { ButtonLink, cx } from "./ui-styles";

const STAGES = [
  {
    label: "Report",
    detail: "Photo, location, and issue type are captured together.",
    href: "/report",
    icon: <CameraIcon />,
    tone: "primary",
  },
  {
    label: "Route",
    detail: "The complaint joins ward context and map clusters.",
    href: "/map",
    icon: <PinIcon />,
    tone: "secondary",
  },
  {
    label: "Verify",
    detail: "Cleanup proof and status updates close the loop.",
    href: "/outcomes",
    icon: <CheckIcon />,
    tone: "resolved",
  },
] as const;

const CLUSTER = [
  { left: "44%", top: "40%", label: "7" },
  { left: "58%", top: "52%", label: "4" },
  { left: "48%", top: "64%", label: "2" },
];

export function LandingActionScene() {
  const { fadeInUp: rise, staggerContainer: container } = useMotionVariants();

  return (
    <motion.section
      variants={container}
      initial="hidden"
      whileInView="show"
      viewport={{ once: true, amount: 0.32 }}
      className="pb-14 lg:pb-20"
    >
      <div className="grid items-center gap-6 overflow-hidden rounded-2xl border border-border bg-surface p-4 shadow-[var(--shadow-card)] sm:p-6 lg:grid-cols-12 lg:gap-8 lg:p-7">
        <motion.div variants={rise} className="lg:col-span-5">
          <p className="flex items-center gap-2 text-sm font-medium text-primary">
            <span className="h-px w-5 bg-primary" aria-hidden />
            From spot to fix
          </p>
          <h2 className="mt-3 text-balance text-2xl font-semibold leading-tight tracking-tight sm:text-3xl lg:text-4xl">
            One photo of a pothole, followed all the way to the repair.
          </h2>
          <p className="mt-3 max-w-xl text-pretty text-sm leading-relaxed text-muted sm:text-base">
            The photo is checked, the report lands in its ward on the map, and
            every status change shows up against the same tracking code.
          </p>

          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <ButtonLink href="/report">
              <CameraIcon className="size-4" />
              Start report
            </ButtonLink>
            <ButtonLink href="/map" variant="secondary">
              <MapIcon className="size-4" />
              Open map
            </ButtonLink>
          </div>
        </motion.div>

        <motion.div
          variants={rise}
          className="relative overflow-hidden rounded-2xl border border-border bg-surface-muted p-4 sm:p-5 lg:col-span-7"
        >
          <div
            aria-hidden
            className="absolute inset-0 bg-[linear-gradient(90deg,color-mix(in_oklab,var(--border)_58%,transparent)_1px,transparent_1px),linear-gradient(0deg,color-mix(in_oklab,var(--border)_58%,transparent)_1px,transparent_1px)] bg-[size:42px_42px]"
          />
          <div className="relative flex flex-col gap-3">
            <motion.div
              variants={rise}
              className="rounded-2xl border border-border bg-surface p-3 shadow-[var(--shadow-card)]"
            >
              <div className="flex gap-3">
                <div className="relative aspect-square w-24 shrink-0 overflow-hidden rounded-xl border border-border bg-primary-soft">
                  <div
                    aria-hidden
                    className="absolute inset-0 bg-[linear-gradient(90deg,color-mix(in_oklab,var(--border)_60%,transparent)_1px,transparent_1px),linear-gradient(0deg,color-mix(in_oklab,var(--border)_60%,transparent)_1px,transparent_1px)] bg-[size:16px_16px]"
                  />
                  {CLUSTER.map((pin) => (
                    <span
                      key={pin.label}
                      className="absolute flex size-5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-primary text-[0.6rem] font-bold text-primary-contrast shadow-[var(--shadow-card)] ring-2 ring-primary/20"
                      style={{ left: pin.left, top: pin.top }}
                    >
                      {pin.label}
                    </span>
                  ))}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">Pothole, left lane</p>
                  <p className="mt-0.5 text-xs text-muted">
                    Koramangala, Ward 151
                  </p>
                  <span className="mt-2 inline-flex items-center gap-1 rounded-md bg-primary-soft px-2 py-1 text-xs font-semibold text-primary">
                    <CheckIcon className="size-3.5" />
                    Photo checked
                  </span>
                </div>
              </div>
            </motion.div>

            <motion.div
              variants={rise}
              className="rounded-2xl border border-border bg-surface p-3 shadow-[var(--shadow-card)]"
            >
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold">Ward routing</p>
                <BuildingIcon className="size-5 text-muted" />
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-3">
                <RouteRow label="Category" value="Pothole" />
                <RouteRow label="Ward context" value="Koramangala" />
                <RouteRow label="Next step" value="Track status" />
              </div>
            </motion.div>

            <motion.div
              variants={rise}
              className="rounded-2xl border border-border bg-surface p-3 shadow-[var(--shadow-card)]"
            >
              <div className="grid grid-cols-3 gap-2">
                {STAGES.map((stage) => (
                  <StageLink key={stage.href} {...stage} />
                ))}
              </div>
            </motion.div>
          </div>
        </motion.div>
      </div>
    </motion.section>
  );
}

function RouteRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg bg-surface-muted/80 px-3 py-2 text-xs">
      <span className="text-muted">{label}</span>
      <span className="font-semibold">{value}</span>
    </div>
  );
}

function StageLink({
  label,
  detail,
  href,
  icon,
  tone,
}: {
  label: string;
  detail: string;
  href: string;
  icon: ReactNode;
  tone: "primary" | "secondary" | "resolved";
}) {
  return (
    <Link
      href={href}
      className={cx(
        "group min-h-24 rounded-xl border bg-surface-muted/80 p-3 transition-colors hover:bg-surface sm:min-h-32",
        tone === "secondary" && "border-secondary/25 hover:border-secondary/45",
        tone === "resolved" && "border-resolved/25 hover:border-resolved/45",
        tone === "primary" && "border-primary/25 hover:border-primary/45",
      )}
    >
      <span
        className={cx(
          "flex size-8 items-center justify-center rounded-lg ring-1 ring-inset",
          tone === "secondary" && "bg-secondary-soft text-secondary ring-secondary/20",
          tone === "resolved" && "bg-resolved/12 text-resolved ring-resolved/25",
          tone === "primary" && "bg-primary-soft text-primary ring-primary/20",
        )}
      >
        {icon}
      </span>
      <span className="mt-3 flex items-center justify-between gap-2 text-sm font-semibold">
        {label}
        <ArrowRightIcon className="size-4 opacity-70 transition-transform group-hover:translate-x-0.5" />
      </span>
      <span className="mt-1.5 hidden text-xs leading-relaxed text-muted sm:block">
        {detail}
      </span>
    </Link>
  );
}
