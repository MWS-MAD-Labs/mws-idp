import {
  Activity,
  Building2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  LoaderCircle,
  RefreshCcw,
  Search,
  UsersRound,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../contexts/auth";
import { apiRequest } from "../../lib/api";

type StaffMember = {
  id: string;
  person_id: string;
  employee_id: string;
  full_name: string;
  nick_name: string;
  email: string;
  unit: string;
  unit_id: string;
  job_position: string;
  job_level: string;
  status: string;
  employment_type: string;
  idp: {
    entryCount: number;
    durationMinutes: number;
    lastUpdatedAt: string | null;
  } | null;
};

type StaffResponse = {
  data: StaffMember[];
  paging: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
};

type LoadState = "loading" | "ready" | "error";

const PAGE_SIZE = 20;

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

function formatDuration(minutes: number) {
  if (minutes === 0) return "0 hr";
  if (minutes < 60) return `${minutes} min`;
  return `${(minutes / 60).toFixed(1).replace(".0", "")} hr`;
}

function formatDate(value: string | null) {
  if (!value) return "No activity yet";
  return `Last updated ${new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(new Date(value))}`;
}

function statusLabel(status: string) {
  const normalized = status.trim().toUpperCase();
  if (normalized === "ACTIVE") return "Active";
  if (normalized === "INACTIVE") return "Inactive";
  return status.replaceAll("_", " ");
}

export default function User() {
  const auth = useAuth();
  const ownUnit = auth.status === "authenticated" ? auth.session.unit : null;
  const canSeeAllUnits =
    auth.status === "authenticated" && auth.session.canViewAllStaffUnits;
  const canSeeAllActivities =
    auth.status === "authenticated" &&
    auth.session.canViewAllStaffActivities;
  const [seeAllUnits, setSeeAllUnits] = useState(false);
  const [selectedStatus, setSelectedStatus] = useState("ACTIVE");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [paging, setPaging] = useState<StaffResponse["paging"]>({
    page: 1,
    pageSize: PAGE_SIZE,
    total: 0,
    totalPages: 0,
  });
  const [state, setState] = useState<LoadState>("loading");
  const [errorMessage, setErrorMessage] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (search.trim() === debouncedSearch) return;
    const timer = window.setTimeout(() => {
      setState("loading");
      setErrorMessage("");
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [debouncedSearch, search]);

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({
      page: String(page),
      pageSize: String(PAGE_SIZE),
      status: selectedStatus,
      allUnits: String(seeAllUnits),
    });
    if (debouncedSearch) query.set("q", debouncedSearch);

    void apiRequest<StaffResponse>(`/api/admin/staff?${query.toString()}`, {
      signal: controller.signal,
    })
      .then((result) => {
        setStaff(result.data);
        setPaging(result.paging);
        setState("ready");
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setErrorMessage(
          error instanceof Error
            ? error.message
            : "Could not load the staff directory.",
        );
        setState("error");
      });
    return () => controller.abort();
  }, [attempt, debouncedSearch, page, seeAllUnits, selectedStatus]);

  function changeUnitScope(allUnits: boolean) {
    setState("loading");
    setErrorMessage("");
    setSeeAllUnits(allUnits);
    setPage(1);
  }

  function changeStatus(value: string) {
    setState("loading");
    setErrorMessage("");
    setSelectedStatus(value);
    setPage(1);
  }

  function changePage(nextPage: number) {
    setState("loading");
    setErrorMessage("");
    setPage(nextPage);
  }

  function retry() {
    setState("loading");
    setAttempt((value) => value + 1);
  }

  const resultLabel = seeAllUnits
    ? `${paging.total} staff members across all units`
    : `${paging.total} staff members in ${ownUnit ?? "your unit"}`;

  return (
    <div className="w-full p-4 sm:p-6 lg:p-8">
      <section className="overflow-hidden rounded-2xl border border-stone-200 bg-white">
        <header className="border-b border-stone-200 px-5 py-5 sm:px-6 lg:px-8">
          <div className="flex items-start gap-4">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700">
              <UsersRound aria-hidden="true" size={22} strokeWidth={1.8} />
            </span>
            <div className="min-w-0">
              <h1 className="text-xl font-bold tracking-[-0.02em] text-brand-900 sm:text-2xl">
                Staff Directory
              </h1>
              <p className="mt-1 max-w-2xl text-sm leading-6 text-stone-600">
                {canSeeAllUnits
                  ? canSeeAllActivities
                    ? "You can view staff and IDP activity across all units."
                    : "You can view staff across all units. IDP activity is limited to your unit."
                  : "Showing staff in your unit based on your access."}
              </p>
            </div>
          </div>
        </header>

        <div className="border-b border-stone-200 bg-stone-50/70 px-5 py-5 sm:px-6 lg:px-8">
          <div className={`grid gap-4 ${canSeeAllUnits ? "lg:grid-cols-[minmax(240px,1.4fr)_minmax(190px,1fr)_minmax(160px,0.7fr)]" : "lg:grid-cols-[minmax(240px,1.4fr)_minmax(160px,0.7fr)]"}`}>
            <label className="block">
              <span className="mb-2 block text-sm font-semibold text-stone-800">
                Search staff
              </span>
              <span className="relative block">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-stone-400"
                />
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Name, email, or employee ID"
                  className="min-h-11 w-full rounded-xl border border-stone-300 bg-white py-2 pl-10 pr-4 text-sm text-stone-900 outline-none transition placeholder:text-stone-400 focus:border-brand-600 focus:ring-3 focus:ring-brand-100"
                />
              </span>
            </label>

            {canSeeAllUnits ? (
            <fieldset>
              <legend className="mb-2 text-sm font-semibold text-stone-800">
                Unit scope
              </legend>
              <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-stone-300 bg-white px-3 py-2 transition-colors hover:bg-stone-50 focus-within:border-brand-600 focus-within:ring-3 focus-within:ring-brand-100">
                <input
                  type="checkbox"
                  checked={seeAllUnits}
                  onChange={(event) => changeUnitScope(event.target.checked)}
                  className="size-4 shrink-0 accent-brand-700"
                />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-stone-900">
                    Show all units
                  </span>
                  <span className="block truncate text-xs text-stone-500">
                    {seeAllUnits
                      ? "All units selected"
                      : (ownUnit ?? "Unit not available")}
                  </span>
                </span>
              </label>
            </fieldset>
            ) : null}

            <label className="block">
              <span className="mb-2 block text-sm font-semibold text-stone-800">
                Status
              </span>

              <div className="relative">
                <select
                  value={selectedStatus}
                  onChange={(event) => changeStatus(event.target.value)}
                  className="min-h-11 w-full appearance-none rounded-xl border border-stone-300 bg-white py-2 pl-3 pr-10 text-sm text-stone-900 outline-none transition focus:border-brand-600 focus:ring-3 focus:ring-brand-100"
                >
                  <option value="ACTIVE">Active</option>
                  <option value="INACTIVE">Inactive</option>
                </select>

                <ChevronDown
                  size={16}
                  strokeWidth={1.8}
                  className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-stone-500"
                />
              </div>
            </label>
          </div>
        </div>

        {state === "error" ? (
          <div className="grid place-items-center px-6 py-20 text-center sm:py-24">
            <div className="max-w-md">
              <h2 className="text-base font-semibold text-stone-950">
                Could not load the staff directory
              </h2>
              <p className="mt-2 text-sm leading-6 text-stone-600">
                {errorMessage} Check the connection to Central, then try again.
              </p>
              <button
                type="button"
                onClick={retry}
                className="mt-5 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand-700 px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
              >
                <RefreshCcw aria-hidden="true" className="size-4" />
                Try again
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="flex min-h-14 items-center px-5 py-3 sm:px-6 lg:px-8">
              <p
                className="text-sm font-medium text-stone-700"
                aria-live="polite"
              >
                {state === "loading" ? "Loading staff directory…" : resultLabel}
              </p>
            </div>

            <div className="overflow-x-auto border-y border-stone-200">
              <table className="w-full min-w-[980px] border-collapse bg-white">
                <thead>
                  <tr className="bg-brand-50">
                    {[
                      "Staff",
                      "Unit",
                      "Position",
                      "Employment",
                      "IDP Activity",
                      "Status",
                      "Actions",
                    ].map((column) => (
                      <th
                        key={column}
                        scope="col"
                        className="border-b border-brand-100 px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.06em] text-brand-900"
                      >
                        {column}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {state === "loading" ? (
                    <tr>
                      <td
                        colSpan={7}
                        className="px-5 py-24 text-center text-sm text-stone-600"
                      >
                        <LoaderCircle
                          aria-hidden="true"
                          className="mx-auto mb-3 size-5 animate-spin text-brand-700"
                        />
                        Loading staff data from Central…
                      </td>
                    </tr>
                  ) : staff.length === 0 ? (
                    <tr>
                      <td
                        colSpan={7}
                        className="px-5 py-24 text-center text-sm text-stone-600"
                      >
                        <Building2
                          aria-hidden="true"
                          className="mx-auto mb-3 size-6 text-brand-700"
                        />
                        No staff members match these filters.
                      </td>
                    </tr>
                  ) : (
                    staff.map((member) => (
                      <tr
                        key={member.person_id}
                        className="group hover:bg-stone-50/70"
                      >
                        <td className="border-b border-stone-100 px-5 py-4 group-last:border-b-0">
                          <div className="flex items-center gap-3">
                            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-xs font-bold text-brand-800">
                              {initials(member.full_name) || "—"}
                            </span>
                            <div className="min-w-0">
                              <p className="font-semibold text-stone-950">
                                {member.full_name}
                              </p>
                              <p className="mt-0.5 text-sm text-stone-600">
                                {member.email}
                              </p>
                              <p className="mt-0.5 text-xs text-stone-500">
                                ID {member.employee_id}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="border-b border-stone-100 px-5 py-4 text-sm font-medium text-stone-800 group-last:border-b-0">
                          {member.unit || "Not specified"}
                        </td>
                        <td className="border-b border-stone-100 px-5 py-4 group-last:border-b-0">
                          <p className="text-sm font-medium text-stone-800">
                            {member.job_position || "Not specified"}
                          </p>
                          <p className="mt-1 text-xs text-stone-500">
                            {member.job_level || "Level not specified"}
                          </p>
                        </td>
                        <td className="border-b border-stone-100 px-5 py-4 group-last:border-b-0">
                          <p className="text-sm text-stone-800">
                            {member.employment_type.replaceAll("_", " ") || "—"}
                          </p>
                        </td>
                        <td className="border-b border-stone-100 px-5 py-4 group-last:border-b-0">
                          {member.idp ? (
                            <>
                              <p className="text-sm font-semibold tabular-nums text-stone-900">
                                {member.idp.entryCount} {member.idp.entryCount === 1 ? "activity" : "activities"} ·{" "}
                                {formatDuration(member.idp.durationMinutes)}
                              </p>
                              <p className="mt-1 text-xs text-stone-500">
                                {formatDate(member.idp.lastUpdatedAt)}
                              </p>
                            </>
                          ) : (
                            <p className="text-sm font-medium text-stone-500">
                              Restricted outside your unit
                            </p>
                          )}
                        </td>
                        <td className="border-b border-stone-100 px-5 py-4 group-last:border-b-0">
                          <span
                            className={`inline-flex min-h-7 items-center rounded-full px-2.5 text-xs font-semibold ${
                              member.status.toUpperCase() === "ACTIVE"
                                ? "bg-emerald-50 text-emerald-800"
                                : "bg-stone-100 text-stone-700"
                            }`}
                          >
                            {statusLabel(member.status)}
                          </span>
                        </td>
                        <td className="border-b border-stone-100 px-5 py-4 group-last:border-b-0">
                          {member.idp ? (
                            <Link
                              to={`/staff/activities/${encodeURIComponent(member.person_id)}`}
                              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-brand-200 bg-white px-4 py-2 text-sm font-semibold text-brand-800 transition-colors hover:bg-brand-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
                              aria-label={`View ${member.full_name}'s IDP activity`}
                            >
                              <Activity aria-hidden="true" className="size-4" />
                              View
                            </Link>
                          ) : (
                            <span className="text-sm font-medium text-stone-400">
                              Unavailable
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <footer className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
              <p className="text-sm text-stone-600">
                Page{" "}
                <span className="font-semibold text-stone-900">
                  {paging.page}
                </span>{" "}
                of{" "}
                <span className="font-semibold text-stone-900">
                  {Math.max(paging.totalPages, 1)}
                </span>
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => changePage(Math.max(1, page - 1))}
                  disabled={state === "loading" || page <= 1}
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 transition-colors hover:bg-stone-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <ChevronLeft aria-hidden="true" className="size-4" />
                  Previous
                </button>
                <button
                  type="button"
                  onClick={() => changePage(page + 1)}
                  disabled={
                    state === "loading" ||
                    paging.totalPages === 0 ||
                    page >= paging.totalPages
                  }
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 transition-colors hover:bg-stone-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  Next
                  <ChevronRight aria-hidden="true" className="size-4" />
                </button>
              </div>
            </footer>
          </>
        )}
      </section>
    </div>
  );
}
