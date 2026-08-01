import HealthCheck from "@/components/HealthCheck";

export default function Home() {
  return (
    <div className="flex flex-1 flex-col items-center bg-zinc-50 font-sans dark:bg-black">
      <main className="flex w-full max-w-2xl flex-1 flex-col gap-8 px-6 py-16 sm:py-24">
        <header className="flex flex-col gap-2">
          <h1 className="text-3xl font-semibold tracking-tight text-black dark:text-zinc-50">
            UGIS
          </h1>
          <p className="text-zinc-600 dark:text-zinc-400">
            Citizen-led civic issue reporting for Bangalore. Phase 0 — verifying
            the frontend and API can talk to each other.
          </p>
        </header>

        <HealthCheck />
      </main>
    </div>
  );
}
