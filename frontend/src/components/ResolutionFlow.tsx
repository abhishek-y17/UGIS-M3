"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import {
  BroomIcon,
  BuildingIcon,
  CameraIcon,
  CheckIcon,
  PinIcon,
  SearchIcon,
  ShieldIcon,
} from "./icons";
import { StatusPill, cx } from "./ui-styles";

type Accent = "primary" | "secondary" | "resolved";

type Node = {
  id: string;
  label: string;
  detail: string;
  icon: ReactNode;
  status?: "REPORTED" | "IN_PROGRESS" | "RESOLVED";
  accent?: Accent;
};

const PRE: Node[] = [
  {
    id: "reported",
    label: "Report submitted",
    detail: "Photo and location hit the map.",
    icon: <CameraIcon />,
    status: "REPORTED",
  },
  {
    id: "classified",
    label: "AI classifies",
    detail: "Issue type and draft are shaped.",
    icon: <SearchIcon />,
  },
  {
    id: "routed",
    label: "Ward routed",
    detail: "Ward context and tracking attach.",
    icon: <PinIcon />,
  },
];

const BRANCH: Node[] = [
  {
    id: "citizen",
    label: "Citizen cleanup",
    detail: "A volunteer accepts and proves work.",
    icon: <BroomIcon />,
    accent: "secondary",
  },
  {
    id: "govt",
    label: "Civic crew action",
    detail: "A civic crew can act on the same report.",
    icon: <BuildingIcon />,
    accent: "primary",
  },
];

const POST: Node[] = [
  {
    id: "verified",
    label: "Admin-reviewed proof",
    detail: "Proof is reviewed before points land.",
    icon: <ShieldIcon />,
    status: "IN_PROGRESS",
  },
  {
    id: "resolved",
    label: "Resolved",
    detail: "The loop closes and points land.",
    icon: <CheckIcon />,
    status: "RESOLVED",
    accent: "resolved",
  },
];

const MOBILE_ORDER: Node[] = [...PRE, ...BRANCH, ...POST];

export function ResolutionFlow() {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-border bg-surface p-4 shadow-[var(--shadow-card)] sm:p-5 lg:p-6">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_12%_8%,var(--primary-soft),transparent_30%),radial-gradient(circle_at_88%_82%,var(--secondary-soft),transparent_34%)] opacity-80"
      />

      {/* Desktop / tablet: one horizontal rail. */}
      <div className="relative hidden items-stretch lg:flex">
        <Station node={PRE[0]} />
        <Connector />
        <Station node={PRE[1]} />
        <Connector />
        <Station node={PRE[2]} />
        <Bracket dir="split" />
        <div className="flex flex-1 basis-0 flex-col gap-3">
          <Station node={BRANCH[0]} grouped />
          <Station node={BRANCH[1]} grouped />
        </div>
        <Bracket dir="merge" />
        <Station node={POST[0]} />
        <Connector />
        <Station node={POST[1]} />
      </div>

      {/* Mobile: clean vertical stack with short connectors. */}
      <div className="relative lg:hidden">
        {MOBILE_ORDER.map((node, index) => (
          <div key={node.id}>
            <Station node={node} stacked />
            {index < MOBILE_ORDER.length - 1 && <VConnector />}
          </div>
        ))}
      </div>

      <div className="relative z-10 mt-4 flex flex-col gap-2 border-t border-border pt-4 text-sm text-muted sm:flex-row sm:items-center sm:justify-between">
        <p>One report can become a volunteer cleanup, civic action, or both.</p>
        <Link
          href="/map"
          className="inline-flex w-fit items-center gap-2 rounded-xl border border-secondary/30 bg-secondary-soft px-3.5 py-2 font-medium text-secondary transition-colors hover:border-secondary/50"
        >
          See open reports
          <span aria-hidden>{"->"}</span>
        </Link>
      </div>
    </div>
  );
}

function accentCard(accent?: Accent) {
  if (accent === "secondary") return "border-secondary/30 bg-secondary-soft/70";
  if (accent === "primary") return "border-primary/25 bg-primary-soft/45";
  if (accent === "resolved") return "border-resolved/35";
  return "border-border bg-surface/92";
}

function accentIcon(accent?: Accent) {
  if (accent === "secondary") return "bg-surface text-secondary ring-secondary/25";
  if (accent === "primary") return "bg-surface text-primary ring-primary/25";
  if (accent === "resolved") return "bg-resolved/12 text-resolved ring-resolved/25";
  return "bg-primary-soft text-primary ring-primary/20";
}

function Station({
  node,
  grouped,
  stacked,
}: {
  node: Node;
  grouped?: boolean;
  stacked?: boolean;
}) {
  const card = (
    <article
      className={cx(
        "w-full rounded-xl border p-3 shadow-[var(--shadow-card)] backdrop-blur",
        accentCard(node.accent),
        grouped ? "flex-1 min-h-0" : stacked ? "" : "min-h-[8.75rem]",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <span
          className={cx(
            "flex size-9 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset",
            accentIcon(node.accent),
          )}
        >
          {node.icon}
        </span>
        {node.status && <StatusPill status={node.status} />}
      </div>
      <h3 className="mt-3 text-sm font-semibold tracking-tight sm:text-base">
        {node.label}
      </h3>
      <p className="mt-1 text-xs leading-relaxed text-muted sm:text-sm">
        {node.detail}
      </p>
    </article>
  );

  if (grouped) return card;
  if (stacked) return <div className="relative z-10">{card}</div>;

  return (
    <div className="relative z-10 flex flex-1 basis-0 items-center">{card}</div>
  );
}

/** Straight rail segment + arrowhead between two single stations. */
function Connector() {
  return (
    <div
      aria-hidden
      className="flex w-7 shrink-0 items-center justify-center text-primary/35"
    >
      <span className="h-px flex-1 bg-current" />
      <svg viewBox="0 0 8 8" className="size-2 shrink-0 fill-current">
        <path d="M1 0l6 4-6 4z" />
      </svg>
    </div>
  );
}

/** Bracket that splits the rail into / merges it from the two branch cards. */
function Bracket({ dir }: { dir: "split" | "merge" }) {
  const flip = dir === "merge";
  return (
    <div
      aria-hidden
      className={cx(
        "relative w-8 shrink-0 self-stretch text-primary/35",
        flip && "[transform:scaleX(-1)]",
      )}
    >
      {/* incoming stub at mid-height */}
      <span className="absolute left-0 top-1/2 h-px w-4 -translate-y-1/2 bg-current" />
      {/* vertical spine between the two branch-card centres */}
      <span className="absolute left-4 top-[27%] bottom-[27%] w-px bg-current" />
      {/* stubs into each branch card */}
      <span className="absolute left-4 top-[27%] h-px w-4 bg-current" />
      <span className="absolute left-4 bottom-[27%] h-px w-4 bg-current" />
    </div>
  );
}

/** Short vertical connector for the mobile stack. */
function VConnector() {
  return (
    <div aria-hidden className="flex flex-col items-center py-1.5 text-primary/35">
      <span className="h-4 w-px bg-current" />
      <svg viewBox="0 0 8 8" className="-mt-0.5 size-2 fill-current">
        <path d="M0 1l4 6 4-6z" />
      </svg>
    </div>
  );
}
