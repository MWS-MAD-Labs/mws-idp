import { LoaderCircle, RefreshCcw, Search, UserRoundCheck } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiRequest } from "../../lib/api";

type Mentee = {
  person_id: string;
  full_name: string;
  email: string;
  unit: string | null;
  mentoredSince: string;
  idp: {
    entryCount: number;
    durationMinutes: number;
    lastUpdatedAt: string | null;
  };
};

function formatDuration(minutes: number) {
  if (minutes === 0) return "0 hr";
  if (minutes < 60) return `${minutes} min`;
  return `${(minutes / 60).toFixed(1).replace(".0", "")} hr`;
}

function formatDate(value: string | null) {
  if (!value) return "-";
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(new Date(value));
}

export default function MyMentees() {
  const navigate = useNavigate();
  const [mentees, setMentees] = useState<Mentee[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [errorMessage, setErrorMessage] = useState("");
  const [search, setSearch] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void apiRequest<{ data: Mentee[] }>("/api/admin/mentees", { signal: controller.signal })
      .then((result) => {
        setMentees(result.data);
        setState("ready");
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setErrorMessage(error instanceof Error ? error.message : "Could not load your mentored staff.");
        setState("error");
      });
    return () => controller.abort();
  }, [attempt]);

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return mentees.filter(
      (mentee) =>
        !needle ||
        [mentee.full_name, mentee.email, mentee.unit].some((value) =>
          value?.toLowerCase().includes(needle),
        ),
    );
  }, [mentees, search]);

  function open(personId: string) {
    navigate(`/staff/activities/${encodeURIComponent(personId)}`);
  }

  return (
    <div className="w-full p-4 sm:p-6 lg:p-8">
      <section className="overflow-hidden rounded-2xl border border-stone-200 bg-white">
        <header className="border-b border-stone-200 px-5 py-5 sm:px-6 lg:px-8">
          <div className="flex items-start gap-4">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700">
              <UserRoundCheck aria-hidden="true" size={22} strokeWidth={1.8} />
            </span>
            <div className="min-w-0">
              <h1 className="text-xl font-bold tracking-[-0.02em] text-brand-900 sm:text-2xl">
                Mentored Staff
              </h1>
              <p className="mt-1 max-w-2xl text-sm leading-6 text-stone-600">
                Staff assigned to you by CARE. Open a name to see their IDP activities. Their edit and delete requests appear in Edit Requests.
              </p>
            </div>
          </div>
        </header>

        {state === "error" ? (
          <div className="px-5 py-16 text-center sm:px-6 lg:px-8">
            <p className="text-sm text-stone-700">{errorMessage}</p>
            <button
              type="button"
              onClick={() => {
                setState("loading");
                setAttempt((value) => value + 1);
              }}
              className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl border border-stone-300 px-4 text-sm font-semibold text-stone-700 hover:bg-stone-100"
            >
              <RefreshCcw aria-hidden="true" className="size-4" />
              Try again
            </button>
          </div>
        ) : (
          <>
            <div className="border-b border-stone-200 bg-stone-50/70 px-5 py-4 sm:px-6 lg:px-8">
              <label className="relative block max-w-md">
                <span className="sr-only">Search mentees</span>
                <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-stone-400" />
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search name, email, or unit"
                  className="min-h-11 w-full rounded-xl border border-stone-300 bg-white pl-9 pr-3 text-sm text-stone-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
                />
              </label>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] border-collapse bg-white">
                <thead>
                  <tr className="bg-brand-50">
                    {["Staff", "Unit", "IDP Activity", "Mentored Since"].map((column) => (
                      <th key={column} scope="col" className="border-b border-brand-100 px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.06em] text-brand-900">
                        {column}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {state === "loading" ? (
                    <tr>
                      <td colSpan={4} className="px-5 py-20 text-center text-sm text-stone-600">
                        <LoaderCircle aria-hidden="true" className="mx-auto mb-3 size-5 animate-spin text-brand-700" />
                        Loading mentored staff…
                      </td>
                    </tr>
                  ) : filtered.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-5 py-20 text-center text-sm text-stone-600">
                        {mentees.length ? "No staff match this search." : "No staff are assigned to you yet."}
                      </td>
                    </tr>
                  ) : (
                    filtered.map((mentee) => (
                      <tr
                        key={mentee.person_id}
                        role="link"
                        tabIndex={0}
                        onClick={() => open(mentee.person_id)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            open(mentee.person_id);
                          }
                        }}
                        className="cursor-pointer transition-colors hover:bg-stone-50 focus-visible:bg-stone-50"
                      >
                        <td className="border-b border-stone-100 px-5 py-4">
                          <p className="font-semibold text-stone-950">{mentee.full_name}</p>
                          <p className="mt-1 text-xs text-stone-500">{mentee.email}</p>
                        </td>
                        <td className="border-b border-stone-100 px-5 py-4 text-sm font-medium text-stone-800">
                          {mentee.unit || "Not specified"}
                        </td>
                        <td className="border-b border-stone-100 px-5 py-4">
                          <p className="text-sm font-semibold tabular-nums text-stone-900">
                            {mentee.idp.entryCount} {mentee.idp.entryCount === 1 ? "activity" : "activities"} · {formatDuration(mentee.idp.durationMinutes)}
                          </p>
                          <p className="mt-1 text-xs text-stone-500">
                            {mentee.idp.lastUpdatedAt ? `Last updated ${formatDate(mentee.idp.lastUpdatedAt)}` : "No activity yet"}
                          </p>
                        </td>
                        <td className="border-b border-stone-100 px-5 py-4 text-sm text-stone-700">
                          {formatDate(mentee.mentoredSince)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
