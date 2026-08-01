"use client";

import { useEffect, useState } from "react";

type Health = {
  status: string;
  service: string;
  timestamp: string;
};

type State =
  | { kind: "loading" }
  | { kind: "ok"; data: Health }
  | { kind: "error"; message: string };

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8080";

export default function HealthCheck() {
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    const controller = new AbortController();

    fetch(`${API_BASE}/api/health`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`Backend returned ${res.status}`);
        return (await res.json()) as Health;
      })
      .then((data) => setState({ kind: "ok", data }))
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setState({
          kind: "error",
          message: err instanceof Error ? err.message : "Unknown error",
        });
      });

    return () => controller.abort();
  }, []);

  return (
    <div className="w-full rounded-xl border border-black/10 p-5 dark:border-white/15">
      <div className="flex items-center gap-3">
        <span
          className={
            "size-2.5 shrink-0 rounded-full " +
            (state.kind === "ok"
              ? "bg-emerald-500"
              : state.kind === "error"
                ? "bg-red-500"
                : "bg-zinc-400 animate-pulse")
          }
          aria-hidden
        />
        <p className="font-medium">
          {state.kind === "loading" && "Contacting backend…"}
          {state.kind === "ok" && "Backend reachable"}
          {state.kind === "error" && "Backend unreachable"}
        </p>
      </div>

      {state.kind === "ok" && (
        <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 font-mono text-sm text-zinc-600 dark:text-zinc-400">
          <dt>status</dt>
          <dd>{state.data.status}</dd>
          <dt>service</dt>
          <dd>{state.data.service}</dd>
          <dt>time</dt>
          <dd>{state.data.timestamp}</dd>
        </dl>
      )}

      {state.kind === "error" && (
        <p className="mt-3 text-sm text-zinc-600 dark:text-zinc-400">
          {state.message} &mdash; is the API running at{" "}
          <code className="font-mono">{API_BASE}</code>?
        </p>
      )}
    </div>
  );
}
