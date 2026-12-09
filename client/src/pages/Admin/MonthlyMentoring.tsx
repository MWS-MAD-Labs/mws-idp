import { useEffect, useState, type FormEvent } from "react";
import { CalendarCheck, Check, LoaderCircle } from "lucide-react";
import { apiRequest } from "../../lib/api";

type Mentee = { person_id: string; full_name: string; unit: string | null };
type Checkin = {
  staffPersonId: string;
  status: "COMPLETED" | "UNABLE_TO_MEET";
  comment: string;
  sessionDate: string | null;
};

export default function MonthlyMentoring() {
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [mentees, setMentees] = useState<Mentee[]>([]);
  const [checkins, setCheckins] = useState<Checkin[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [modal, setModal] = useState<{
    staffPersonId: string;
    status: Checkin["status"];
  } | null>(null);
  const [comment, setComment] = useState("");
  const [sessionDate, setSessionDate] = useState("");

  useEffect(() => {
    Promise.all([
      apiRequest<{ data: Mentee[] }>("/api/admin/mentees"),
      apiRequest<{ data: Checkin[] }>(
        `/api/admin/mentoring-checkins?month=${month}`,
      ),
    ])
      .then(([staff, records]) => {
        setMentees(staff.data);
        setCheckins(records.data);
      })
      .finally(() => setLoading(false));
  }, [month]);

  function openModal(staffPersonId: string, status: Checkin["status"]) {
    setModal({ staffPersonId, status });
    setComment("");
    setSessionDate(status === "COMPLETED" ? `${month}-01` : "");
  }

  async function submitModal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!modal || !comment.trim()) return;
    if (modal.status === "COMPLETED" && !sessionDate) return;
    const { staffPersonId, status } = modal;
    setSaving(staffPersonId);
    try {
      const result = await apiRequest<{ data: Checkin }>(
        "/api/admin/mentoring-checkins",
        {
          method: "PUT",
          body: JSON.stringify({
            staffPersonId,
            month,
            status,
            comment: comment.trim(),
            sessionDate: status === "COMPLETED" ? sessionDate : null,
          }),
        },
      );
      setCheckins((rows) => [
        ...rows.filter((row) => row.staffPersonId !== staffPersonId),
        result.data,
      ]);
      setModal(null);
    } finally {
      setSaving(null);
    }
  }


  return (
    <div className="w-full p-4 sm:p-6 lg:p-8">
      <section className="overflow-hidden rounded-2xl border border-stone-200 bg-white">
        <header className="border-b border-stone-200 px-5 py-5 sm:px-6 lg:px-8">
          <div className="flex items-start gap-4">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700">
              <CalendarCheck aria-hidden="true" size={22} />
            </span>
            <div>
              <h1 className="text-xl font-bold text-brand-900 sm:text-2xl">
                Monthly Mentoring
              </h1>
              <p className="mt-1 text-sm text-stone-600">
                Check off staff after completing the monthly 1-on-1 session.
              </p>
            </div>
          </div>
        </header>

        <div className="flex items-center justify-between border-b border-stone-200 bg-stone-50/70 px-5 py-4 sm:px-6 lg:px-8">
          <label className="text-sm font-medium text-stone-700">
            Month
            <input
              type="month"
              value={month}
              onChange={(event) => setMonth(event.target.value)}
              className="ml-3 min-h-10 rounded-xl border border-stone-300 bg-white px-3 text-sm font-normal"
            />
          </label>
          <p className="hidden text-sm text-stone-500 sm:block">
            {mentees.length} assigned staff
          </p>
        </div>

        <div className="divide-y divide-stone-100">
          {loading ? (
            <div className="px-5 py-20 text-center text-sm text-stone-600">
              <LoaderCircle
                aria-hidden="true"
                className="mx-auto mb-3 size-5 animate-spin text-brand-700"
              />
              Loading staff…
            </div>
          ) : mentees.length === 0 ? (
            <div className="px-5 py-20 text-center text-sm text-stone-600">
              No staff are assigned to you.
            </div>
          ) : (
            mentees.map((staff) => {
              const record = checkins.find(
                (item) => item.staffPersonId === staff.person_id,
              );
              const completed = record?.status === "COMPLETED";
              const unable = record?.status === "UNABLE_TO_MEET";
              const isSaving = saving === staff.person_id;

              return (
                <div
                  key={staff.person_id}
                  className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <button
                      type="button"
                      aria-label={completed ? `${staff.full_name} completed` : `Mark ${staff.full_name} as completed`}
                      aria-pressed={completed}
                      disabled={completed || unable || isSaving}
                      onClick={() => openModal(staff.person_id, "COMPLETED")}
                      className={`grid size-7 shrink-0 place-items-center rounded-lg border-2 transition ${
                        completed
                          ? "border-emerald-600 bg-emerald-600 text-white"
                          : "border-stone-300 bg-white text-transparent hover:border-brand-600"
                      } disabled:cursor-default disabled:opacity-100`}
                    >
                      {completed ? <Check aria-hidden="true" size={17} /> : null}
                    </button>
                    <div className="min-w-0">
                      <p className={`truncate font-semibold ${completed ? "text-stone-500 line-through" : "text-stone-900"}`}>
                        {staff.full_name}
                      </p>
                      <p className="mt-0.5 text-xs text-stone-500">
                        {staff.unit ?? "Unit not specified"}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 sm:max-w-[55%] sm:justify-end">
                    {completed ? (
                      <span className="text-sm font-medium text-emerald-700">
                        Completed
                      </span>
                    ) : unable ? (
                      <div className="text-right">
                        <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700">
                          Unable to meet
                        </span>
                        <p className="mt-1 text-xs text-stone-500">{record.comment}</p>
                      </div>
                    ) : (
                      <>
                        <span className="text-sm text-stone-500">Pending</span>
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() => openModal(staff.person_id, "UNABLE_TO_MEET")}
                          className="rounded-lg border border-amber-200 px-3 py-2 text-xs font-semibold text-amber-700 hover:bg-amber-50 disabled:opacity-50"
                        >
                          Unable to meet
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>
      {modal ? (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-stone-950/40 p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setModal(null);
          }}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="mentoring-modal-title"
            onSubmit={(event) => void submitModal(event)}
            className="w-full max-w-lg rounded-2xl border border-stone-200 bg-white p-5 shadow-2xl sm:p-6"
          >
            <h2 id="mentoring-modal-title" className="text-lg font-bold text-brand-900">
              {modal.status === "COMPLETED" ? "Complete mentoring session" : "Unable to meet"}
            </h2>
            <p className="mt-1 text-sm text-stone-600">
              {modal.status === "COMPLETED"
                ? "Add the session date and a short note for this monthly check-in."
                : "Please explain why the monthly mentoring session could not happen."}
            </p>
            {modal.status === "COMPLETED" ? (
              <label className="mt-5 block text-sm font-medium text-stone-700">
                Session date
                <input
                  type="date"
                  value={sessionDate}
                  onChange={(event) => setSessionDate(event.target.value)}
                  required
                  className="mt-1 min-h-11 w-full rounded-xl border border-stone-300 px-3 text-sm font-normal focus:border-brand-600 focus:outline-none focus:ring-3 focus:ring-brand-100"
                />
              </label>
            ) : null}
            <label className="mt-4 block text-sm font-medium text-stone-700">
              {modal.status === "COMPLETED" ? "Mentoring notes" : "Reason"}
              <textarea
                value={comment}
                onChange={(event) => setComment(event.target.value)}
                required
                maxLength={2000}
                rows={4}
                placeholder={modal.status === "COMPLETED" ? "What was discussed or followed up?" : "Why could the session not happen?"}
                className="mt-1 w-full resize-y rounded-xl border border-stone-300 px-3 py-2 text-sm font-normal focus:border-brand-600 focus:outline-none focus:ring-3 focus:ring-brand-100"
              />
            </label>
            <div className="mt-6 flex justify-end gap-3">
              <button type="button" onClick={() => setModal(null)} className="min-h-11 rounded-xl border border-stone-300 px-4 text-sm font-semibold text-stone-700 hover:bg-stone-50">
                Cancel
              </button>
              <button type="submit" disabled={!comment.trim() || (modal.status === "COMPLETED" && !sessionDate) || saving !== null} className="min-h-11 rounded-xl bg-brand-700 px-4 text-sm font-semibold text-white hover:bg-brand-800 disabled:cursor-not-allowed disabled:opacity-50">
                {saving ? "Saving…" : modal.status === "COMPLETED" ? "Complete session" : "Save reason"}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
