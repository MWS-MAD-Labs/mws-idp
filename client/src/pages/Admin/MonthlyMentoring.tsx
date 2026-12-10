import { useEffect, useState, type FormEvent, type MouseEvent } from "react";
import {
  CalendarCheck,
  ChevronDown,
  ChevronUp,
  CircleHelp,
  LoaderCircle,
} from "lucide-react";
import { apiRequest } from "../../lib/api";

const months = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;
const statuses = [
  "COMPLETED",
  "RESCHEDULE",
  "NOT_ATTENDANCE",
  "CANCELLED",
  "NOT_YET",
  "NA",
] as const;
type Status = (typeof statuses)[number];
type Mentee = { person_id: string; full_name: string; unit: string | null };
type Checkin = {
  staffPersonId: string;
  month: string;
  status: Status;
  comment: string | null;
};
const statusLabels: Record<Status, string> = {
  COMPLETED: "Completed",
  RESCHEDULE: "Reschedule",
  NOT_ATTENDANCE: "Not Attendance",
  CANCELLED: "Cancelled",
  NOT_YET: "Not Yet",
  NA: "N/A",
};
const statusClasses: Record<Status, string> = {
  COMPLETED: "text-emerald-700 bg-emerald-50",
  RESCHEDULE: "text-blue-700 bg-blue-50",
  NOT_ATTENDANCE: "text-rose-700 bg-rose-50",
  CANCELLED: "text-stone-600 bg-stone-100",
  NOT_YET: "text-amber-700 bg-amber-50",
  NA: "text-stone-500 bg-stone-50",
};

export default function MonthlyMentoring() {
  const year = new Date().getFullYear();
  const [mentees, setMentees] = useState<Mentee[]>([]);
  const [checkins, setCheckins] = useState<Checkin[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedYear, setSelectedYear] = useState(year);
  const [modal, setModal] = useState<{
    staffPersonId: string;
    month: number;
    status: Status;
  } | null>(null);
  const [comment, setComment] = useState("");
  const [saving, setSaving] = useState(false);
  const [openDropdown, setOpenDropdown] = useState<string | null>(null);
  const [statusMenu, setStatusMenu] = useState<{
    key: string;
    top: number;
    left: number;
    above: boolean;
  } | null>(null);
  const [notePopup, setNotePopup] = useState<{
    text: string;
    top: number;
    left: number;
    below: boolean;
  } | null>(null);
  const yearOptions = [year - 1, year, year + 1];

  useEffect(() => {
    apiRequest<{ data: Mentee[] }>("/api/admin/mentees").then((result) =>
      setMentees(result.data),
    );
  }, []);
  useEffect(() => {
    apiRequest<{ data: Checkin[] }>("/api/admin/mentoring-checkins")
      .then((result) =>
        setCheckins(
          result.data.filter((row) => row.month.startsWith(`${selectedYear}-`)),
        ),
      )
      .finally(() => setLoading(false));
  }, [selectedYear]);

  function record(staffPersonId: string, month: number) {
    return checkins.find(
      (row) =>
        row.staffPersonId === staffPersonId &&
        Number(row.month.slice(5, 7)) === month,
    );
  }
  function changeStatus(staffPersonId: string, month: number, value: string) {
    if (!statuses.includes(value as Status)) return;
    setModal({ staffPersonId, month, status: value as Status });
    setComment(record(staffPersonId, month)?.comment ?? "");
  }

  function toggleNotePopup(
    event: MouseEvent<HTMLButtonElement>,
    text: string,
  ) {
    if (notePopup?.text === text) {
      setNotePopup(null);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const width = 224;
    const gap = 8;
    const topSpace = rect.top;
    const showBelow = topSpace < 150;
    const top = showBelow ? rect.bottom + gap : rect.top - gap;
    const left = Math.min(
      Math.max(gap, rect.left + rect.width / 2 - width / 2),
      window.innerWidth - width - gap,
    );
    setNotePopup({ text, top, left, below: showBelow });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!modal) return;
    setSaving(true);
    try {
      const idempotencyKey = crypto.randomUUID();
      const result = await apiRequest<{ data: Checkin }>(
        "/api/admin/mentoring-checkins",
        {
          method: "PUT",
          headers: { "Idempotency-Key": idempotencyKey },
          body: JSON.stringify({
            staffPersonId: modal.staffPersonId,
            month: `${selectedYear}-${String(modal.month).padStart(2, "0")}`,
            status: modal.status,
            comment: comment.trim() || null,
            sessionDate: null,
          }),
        },
      );
      setCheckins((rows) => [
        ...rows.filter(
          (row) =>
            !(
              row.staffPersonId === result.data.staffPersonId &&
              row.month === result.data.month
            ),
        ),
        result.data,
      ]);
      setModal(null);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="w-full min-w-0 p-3 sm:p-6 lg:p-8">
      <section className="overflow-hidden rounded-2xl border border-stone-200 bg-white">
        <header className="flex flex-col gap-4 border-b border-stone-200 px-4 py-4 sm:flex-row sm:items-start sm:justify-between sm:px-6 sm:py-5 lg:px-8">
          <div className="flex min-w-0 items-start gap-3 sm:gap-4">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700">
              <CalendarCheck size={22} />
            </span>
            <div className="min-w-0">
              <h1 className="text-xl font-bold text-brand-900 sm:text-2xl">
                Monthly Mentoring
              </h1>
              <p className="mt-1 text-sm text-stone-600">
                Track the monthly mentoring status for each staff member.
              </p>
            </div>
          </div>
          <div className="relative flex w-full items-center justify-between gap-3 sm:w-auto sm:justify-start">
            <span className="text-sm font-medium text-stone-700">Year</span>
            <button type="button" aria-expanded={openDropdown === "year"} onClick={() => setOpenDropdown(openDropdown === "year" ? null : "year")} className="inline-flex min-h-10 min-w-28 items-center justify-between gap-3 rounded-xl border border-stone-300 bg-white px-3 text-left text-sm font-medium text-stone-800 outline-none transition focus:border-brand-600 focus:ring-3 focus:ring-brand-100">
              {selectedYear}
              {openDropdown === "year" ? (
                <ChevronUp aria-hidden="true" size={15} className="text-stone-500" />
              ) : (
                <ChevronDown aria-hidden="true" size={15} className="text-stone-500" />
              )}
            </button>
            {openDropdown === "year" ? <div className="absolute right-0 z-30 mt-2 w-28 rounded-xl border border-stone-200 bg-white p-1 shadow-xl">
              {yearOptions.map((option) => <button key={option} type="button" onClick={() => { setSelectedYear(option); setOpenDropdown(null); }} className={`block w-full rounded-lg px-3 py-2 text-left text-sm font-medium hover:bg-stone-50 ${option === selectedYear ? "bg-stone-50 text-brand-800" : "text-stone-700"}`}>{option}</button>)}
            </div> : null}
          </div>
        </header>
        <div className="overflow-x-auto">
          <table className="w-max min-w-full border-collapse">
            <thead>
              <tr className="bg-brand-50">
                <th className="sticky left-0 z-10 w-56 min-w-56 border-b border-brand-100 bg-brand-50 px-5 py-3 text-left text-xs font-semibold uppercase tracking-wide text-brand-900">
                  Name
                </th>
                {months.map((month) => (
                  <th
                    key={month}
                    className="w-32 min-w-32 border-b border-brand-100 px-3 py-3 text-center text-xs font-semibold uppercase tracking-wide text-brand-900"
                  >
                    {month}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={13} className="p-16 text-center">
                    <LoaderCircle className="mx-auto animate-spin text-brand-700" />
                  </td>
                </tr>
              ) : (
                mentees.map((staff) => (
                  <tr
                    key={staff.person_id}
                    className="border-b border-stone-100 last:border-0"
                  >
                    <td className="sticky left-0 z-[1] w-56 min-w-56 bg-white px-5 py-3">
                      <p className="truncate font-semibold text-stone-900">
                        {staff.full_name}
                      </p>
                      <p className="truncate text-xs text-stone-500">
                        {staff.unit ?? "Unit not specified"}
                      </p>
                    </td>
                    {months.map((_, index) => {
                      const item = record(staff.person_id, index + 1);
                      const cellKey = `${staff.person_id}::${index}`;
                      return (
                        <td key={index} className="w-32 min-w-32 px-2 py-3 text-center align-top">
                          <div className="flex items-center justify-center gap-1">
                            <div className="relative inline-block text-left">
                              <button type="button" aria-expanded={statusMenu?.key === cellKey} onClick={(event) => {
                                if (statusMenu?.key === cellKey) {
                                  setStatusMenu(null);
                                  return;
                                }
                                const rect = event.currentTarget.getBoundingClientRect();
                                const menuHeight = 250;
                                const above = window.innerHeight - rect.bottom < menuHeight && rect.top > menuHeight;
                                setStatusMenu({ key: cellKey, above, top: above ? rect.top - 8 : rect.bottom + 8, left: Math.min(Math.max(8, rect.left), window.innerWidth - 152) });
                              }} className={`inline-flex min-h-9 max-w-36 items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold ring-1 ring-inset ring-stone-200 ${item ? statusClasses[item.status] : "bg-white text-stone-500"}`}>
                                <span className="truncate">{item ? statusLabels[item.status] : "Not Yet"}</span>
                                {statusMenu?.key === cellKey ? (
                                  <ChevronUp aria-hidden="true" size={13} className="shrink-0" />
                                ) : (
                                  <ChevronDown aria-hidden="true" size={13} className="shrink-0" />
                                )}
                              </button>
                            </div>
                            {item?.comment ? (
                              <span className="relative inline-flex">
                                <button
                                  type="button"
                                  aria-label={`View note for ${months[index]}`}
                                  aria-expanded={notePopup?.text === item.comment}
                                  onClick={(event) => toggleNotePopup(event, item.comment ?? "")}
                                  className="grid size-5 place-items-center rounded-full text-stone-400 transition hover:bg-stone-100 hover:text-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
                                >
                                  <CircleHelp aria-hidden="true" size={14} />
                                </button>
                              </span>
                            ) : null}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
      {statusMenu ? (
        <button type="button" aria-label="Close status menu" className="fixed inset-0 z-40 cursor-default" onClick={() => setStatusMenu(null)} />
      ) : null}
      {statusMenu ? (
        <div className={`fixed z-50 w-36 rounded-xl border border-stone-200 bg-white p-1 shadow-xl ${statusMenu.above ? "-translate-y-full" : ""}`} style={{ top: statusMenu.top, left: statusMenu.left }}>
          {statuses.map((status) => {
            const separator = statusMenu.key.lastIndexOf("::");
            const staffPersonId = statusMenu.key.slice(0, separator);
            const monthIndex = statusMenu.key.slice(separator + 2);
            return <button key={status} type="button" onClick={() => { changeStatus(staffPersonId, Number(monthIndex) + 1, status); setStatusMenu(null); }} className={`block w-full rounded-lg px-3 py-2 text-left text-xs font-semibold hover:bg-stone-50 ${statusClasses[status].split(" ")[0]}`}>{statusLabels[status]}</button>;
          })}
        </div>
      ) : null}
      {notePopup ? (
        <button
          type="button"
          aria-label="Close reason popup"
          className="fixed inset-0 z-40 cursor-default"
          onClick={() => setNotePopup(null)}
        />
      ) : null}
      {notePopup ? (
        <div
          role="tooltip"
          className={`fixed z-50 max-h-32 w-56 overflow-y-auto break-words rounded-xl bg-stone-900 px-3 py-2 text-left text-xs font-normal leading-5 text-white shadow-xl ${notePopup.below ? "" : "-translate-y-full"}`}
          style={{ top: notePopup.top, left: notePopup.left }}
        >
          {notePopup.text}
        </div>
      ) : null}
      {modal ? (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-stone-950/40 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setModal(null);
          }}
        >
          <form
            role="dialog"
            aria-modal="true"
            onSubmit={(event) => void submit(event)}
            className="w-full max-w-lg rounded-2xl border border-stone-200 bg-white p-5 shadow-2xl sm:p-6"
          >
            <h2 className="text-lg font-bold text-brand-900">
              {statusLabels[modal.status]}
            </h2>
            <p className="mt-1 text-sm text-stone-600">
              Add an optional reason or note for this monthly status.
            </p>
            <label className="mt-5 block text-sm font-medium text-stone-700">
              Reason / note
              <textarea
                value={comment}
                onChange={(event) => setComment(event.target.value)}
                maxLength={255}
                rows={4}
                className="mt-1 w-full resize-y rounded-xl border border-stone-300 px-3 py-2 text-sm font-normal focus:border-brand-600 focus:outline-none focus:ring-3 focus:ring-brand-100"
                placeholder="Optional"
              />
            </label>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setModal(null)}
                className="min-h-11 rounded-xl border border-stone-300 px-4 text-sm font-semibold text-stone-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-11 rounded-xl bg-brand-700 px-4 text-sm font-semibold text-white disabled:opacity-50"
              >
                {saving ? "Saving…" : "Save status"}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
