import { FileText, LoaderCircle, UploadCloud, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import toast from "react-hot-toast";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import DocumentImagePreview from "../components/ui/DocumentImagePreview";
import { apiRequest, apiUrl } from "../lib/api";
import {
  categoryOptions,
  fileSize,
  type AcademicYear,
  type IdpCategory,
  type IdpDocument,
  type IdpEntry,
  type IdpChangeRequestSummary,
} from "../lib/idp";

const MAX_FILES = 5;
const MAX_FILE_SIZE = 5 * 1024 * 1024;
const allowedTypes = new Set(["image/jpeg", "image/png", "application/pdf"]);
type FormErrors = Partial<Record<"category" | "academicYear" | "activity" | "duration" | "files", string>>;

export default function IdpForm() {
  const { id: routeId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const createKeyRef = useRef(crypto.randomUUID());
  const editKeyRef = useRef(crypto.randomUUID());
  const uploadKeyRef = useRef(crypto.randomUUID());
  const isReadOnly = Boolean(routeId) && !location.pathname.endsWith("/edit");
  const isEditRequest = Boolean(routeId) && location.pathname.endsWith("/edit");
  const [recordId, setRecordId] = useState(routeId);
  const [category, setCategory] = useState<IdpCategory | "">("");
  const [academicYearId, setAcademicYearId] = useState("");
  const [academicYearName, setAcademicYearName] = useState<string | null>(null);
  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
  const [activity, setActivity] = useState("");
  const [durationMinutes, setDurationMinutes] = useState("");
  const [documents, setDocuments] = useState<IdpDocument[]>([]);
  const [latestRequest, setLatestRequest] = useState<IdpChangeRequestSummary | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [errors, setErrors] = useState<FormErrors>({});
  const [loading, setLoading] = useState(Boolean(routeId));
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void apiRequest<{ data: AcademicYear[] }>("/api/idp/academic-years", {
      signal: controller.signal,
    })
      .then(({ data }) => setAcademicYears(data))
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        toast.error(error instanceof Error ? error.message : "Could not load academic years.");
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!routeId) return;
    const controller = new AbortController();
    void apiRequest<{ data: IdpEntry }>(`/api/idp/${routeId}`, {
      signal: controller.signal,
    })
      .then(({ data }) => {
        setCategory(data.category);
        setAcademicYearId(data.academicYearId ?? "");
        setAcademicYearName(data.academicYearName);
        setActivity(data.activity);
        setDurationMinutes(String(data.durationMinutes));
        setDocuments(data.documents);
        setLatestRequest(data.latestRequest);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        toast.error(error instanceof Error ? error.message : "Could not load the IDP entry.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [routeId]);

  function validate() {
    const next: FormErrors = {};
    const minutes = Number(durationMinutes);
    if (!category) next.category = "Select a development area.";
    if (!academicYearId) next.academicYear = "Select an academic year.";
    if (activity.trim().length < 3) next.activity = "Enter at least 3 characters.";
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 525_600) {
      next.duration = "Enter a duration greater than 0 minutes.";
    }
    if (documents.length + files.length > MAX_FILES) {
      next.files = "Each IDP entry can have up to 5 documents.";
    }
    if (documents.length + files.length === 0) {
      next.files = "Add at least one supporting document.";
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  function addFiles(selected: FileList | null) {
    if (!selected) return;
    const next = [...selected];
    const invalid = next.find(
      (file) => !allowedTypes.has(file.type) || file.size <= 0 || file.size > MAX_FILE_SIZE,
    );
    if (invalid) {
      const message = !allowedTypes.has(invalid.type)
        ? `${invalid.name}: choose a JPG, PNG, or PDF file.`
        : `${invalid.name}: the maximum file size is 5 MB.`;
      setErrors((current) => ({ ...current, files: message }));
      toast.error(message);
      return;
    }
    if (documents.length + files.length + next.length > MAX_FILES) {
      const message = "Each IDP entry can have up to 5 documents.";
      setErrors((current) => ({ ...current, files: message }));
      toast.error(message);
      return;
    }
    setFiles((current) => [...current, ...next]);
    setErrors((current) => ({ ...current, files: undefined }));
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function uploadFiles(id: string) {
    if (files.length === 0) return;
    const body = new FormData();
    files.forEach((file) => body.append("files", file));
    const result = await apiRequest<{ data: IdpDocument[] }>(
      `/api/idp/${id}/documents`,
      {
        method: "POST",
        body,
        headers: { "Idempotency-Key": uploadKeyRef.current },
        timeoutMs: 120_000,
      },
    );
    setDocuments((current) => [...current, ...result.data]);
    setFiles([]);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      isReadOnly ||
      submitting ||
      latestRequest?.status === "pending" ||
      !validate() ||
      !category
    ) return;
    setSubmitting(true);
    const isUpdate = Boolean(routeId);
    const toastId = toast.loading(isUpdate ? "Submitting edit request…" : "Saving IDP entry…");
    try {
      const payload = {
        category,
        academicYearId,
        activity: activity.trim(),
        durationMinutes: Number(durationMinutes),
      };
      let id = recordId;
      if (isUpdate && id) {
        await apiRequest(`/api/idp/${id}/edit-request`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": editKeyRef.current,
          },
          body: JSON.stringify(payload),
        });
      } else if (!id) {
        const created = await apiRequest<{ data: IdpEntry }>("/api/idp", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": createKeyRef.current,
          },
          body: JSON.stringify(payload),
        });
        id = created.data.id;
        setRecordId(id);
      }
      if (!isUpdate) await uploadFiles(id);
      toast.success(
        isUpdate ? "Edit request submitted for review." : "IDP entry added.",
        { id: toastId },
      );
      navigate("/");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save the IDP entry.", {
        id: toastId,
      });
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="grid h-full place-items-center text-sm text-stone-600" aria-live="polite">
        <span className="flex items-center gap-3">
          <LoaderCircle className="size-4 animate-spin text-brand-700" />
          Loading IDP entry…
        </span>
      </div>
    );
  }

  return (
    <div className="w-full p-4 sm:p-6 lg:p-8">
      <form onSubmit={submit} className="w-full divide-y divide-stone-200 overflow-hidden rounded-2xl border border-stone-200 bg-white">
        {latestRequest?.status === "pending" ? (
          <div className="bg-amber-50 px-5 py-4 text-sm leading-6 text-amber-950 sm:px-6 lg:px-8" role="status">
            A {latestRequest.type} request is awaiting review. Another request can be submitted after it is approved, rejected, or automatically rejected on {new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(latestRequest.expiresAt))}.
          </div>
        ) : null}
        <section className="w-full p-5 sm:p-6 lg:p-8">
          <fieldset disabled={isReadOnly || submitting || latestRequest?.status === "pending"}>
            <legend className="mb-5 text-base font-semibold leading-6 text-stone-900">1. Which self-development area are you focusing on? <span className="text-red-700" aria-hidden="true">*</span><span className="sr-only"> required</span></legend>
            <div className="grid gap-2">
              {categoryOptions.map((area) => (
                <label key={area.id} htmlFor={area.id} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-stone-200 bg-white px-4 py-3 text-sm text-stone-700 transition-colors hover:border-brand-300 hover:bg-brand-50 has-checked:border-brand-600 has-checked:bg-brand-50 has-checked:font-medium has-checked:text-brand-900 has-disabled:cursor-default has-disabled:hover:border-stone-200 has-disabled:hover:bg-white">
                  <input type="radio" id={area.id} name="developmentArea" value={area.id} required checked={category === area.id} onChange={() => setCategory(area.id)} className="size-4 shrink-0 accent-brand-700" />
                  {area.label}
                </label>
              ))}
            </div>
            {errors.category ? <p className="mt-2 text-sm text-red-700">{errors.category}</p> : null}
          </fieldset>
        </section>

        <section className="w-full p-5 sm:p-6 lg:p-8">
          <label htmlFor="academicYear" className="mb-5 block text-base font-semibold leading-6 text-stone-900">2. Academic year <span className="text-red-700" aria-hidden="true">*</span><span className="sr-only"> required</span></label>
          {isReadOnly && !academicYearId ? (
            <p className="text-sm text-stone-600">Not recorded for this legacy entry.</p>
          ) : (
            <select id="academicYear" name="academicYear" required disabled={isReadOnly || submitting || latestRequest?.status === "pending"} value={academicYearId} onChange={(event) => setAcademicYearId(event.target.value)} className="w-full max-w-sm rounded-xl border border-stone-300 bg-white px-4 py-3 text-base text-stone-900 outline-none transition focus:border-brand-600 focus:ring-3 focus:ring-brand-100 disabled:cursor-default disabled:bg-stone-50">
              <option value="">Select academic year</option>
              {academicYears.map((year) => <option key={year.academicYearId} value={year.academicYearId}>{year.academicYear}</option>)}
              {academicYearId && !academicYears.some((year) => year.academicYearId === academicYearId) ? <option value={academicYearId}>{academicYearName ?? "Previously selected academic year"}</option> : null}
            </select>
          )}
          {errors.academicYear ? <p className="mt-2 text-sm text-red-700">{errors.academicYear}</p> : null}
        </section>

        <section className="w-full p-5 sm:p-6 lg:p-8">
          <label htmlFor="activities" className="mb-5 block text-base font-semibold leading-6 text-stone-900">3. Please state the activities you engaged in for this area. <span className="text-red-700" aria-hidden="true">*</span><span className="sr-only"> required</span></label>
          <textarea id="activities" name="activities" rows={4} required maxLength={2000} disabled={isReadOnly || submitting || latestRequest?.status === "pending"} value={activity} onChange={(event) => setActivity(event.target.value)} placeholder="Enter your activities here" className="w-full max-w-3xl resize-y rounded-xl border border-stone-300 bg-white px-4 py-3 text-base text-stone-900 outline-none transition placeholder:text-stone-400 focus:border-brand-600 focus:ring-3 focus:ring-brand-100 disabled:cursor-default disabled:bg-stone-50" />
          <div className="mt-2 flex max-w-3xl justify-between gap-4 text-sm">
            <p className="text-red-700">{errors.activity}</p>
            <span className="ml-auto tabular-nums text-stone-500">{activity.length}/2000</span>
          </div>
        </section>

        <section className="w-full p-5 sm:p-6 lg:p-8">
          <label htmlFor="timeSpent" className="mb-5 block text-base font-semibold leading-6 text-stone-900">4. Approximately how much time did you dedicate in minutes? <span className="text-red-700" aria-hidden="true">*</span><span className="sr-only"> required</span></label>
          <div className="flex w-full max-w-sm overflow-hidden rounded-xl border border-stone-300 bg-white transition focus-within:border-brand-600 focus-within:ring-3 focus-within:ring-brand-100">
            <input type="number" id="timeSpent" name="timeSpent" min="1" max="525600" required disabled={isReadOnly || submitting || latestRequest?.status === "pending"} value={durationMinutes} onChange={(event) => setDurationMinutes(event.target.value)} placeholder="0" className="min-w-0 flex-1 bg-transparent px-4 py-3 text-base text-stone-900 outline-none placeholder:text-stone-400 disabled:bg-stone-50" />
            <span className="flex items-center whitespace-nowrap border-l border-brand-100 bg-brand-50 px-4 text-sm font-medium text-brand-900">minutes</span>
          </div>
          {errors.duration ? <p className="mt-2 text-sm text-red-700">{errors.duration}</p> : null}
        </section>

        <section className="w-full p-5 sm:p-6 lg:p-8">
          <p className="text-base font-semibold leading-6 text-stone-900">5. Supporting documents <span className="text-red-700" aria-hidden="true">*</span><span className="sr-only"> required</span></p>
          <p className="mt-1 text-sm leading-6 text-stone-500">JPG, PNG, or PDF. Up to 5 files, 5 MB each.</p>
          {isEditRequest ? <p className="mt-2 text-sm leading-6 text-stone-600">Supporting documents stay attached to the submitted record and cannot be changed through an edit request.</p> : null}
          {documents.length || files.length ? (
            <ul className="mt-5 max-w-3xl divide-y divide-stone-100 rounded-xl border border-stone-200" aria-label="Supporting documents">
              {documents.map((document) => (
                <li key={document.id} className="flex min-w-0 items-center gap-3 px-4 py-3">
                  {document.mimeType.startsWith("image/") ? (
                    <DocumentImagePreview document={document} />
                  ) : (
                    <span className="grid size-12 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700">
                      <FileText aria-hidden="true" className="size-5" />
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <a href={apiUrl(document.downloadUrl)} target="_blank" rel="noreferrer" className="block truncate text-sm font-medium text-stone-900 underline-offset-4 hover:text-brand-800 hover:underline">{document.originalName}</a>
                    <p className="mt-0.5 text-xs text-stone-500">{fileSize(document.sizeBytes)}</p>
                  </div>
                </li>
              ))}
              {files.map((file, index) => (
                <li key={`${file.name}-${file.size}-${index}`} className="flex min-w-0 items-center gap-3 px-4 py-3">
                  {file.type.startsWith("image/") ? (
                    <DocumentImagePreview file={file} />
                  ) : (
                    <span className="grid size-12 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700">
                      <UploadCloud aria-hidden="true" className="size-5" />
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-stone-900">{file.name}</p>
                    <p className="mt-0.5 text-xs text-stone-500">{fileSize(file.size)} · ready to upload</p>
                  </div>
                  <button type="button" disabled={submitting} onClick={() => setFiles((current) => current.filter((_, fileIndex) => fileIndex !== index))} className="grid size-9 shrink-0 place-items-center rounded-lg text-stone-500 transition-colors hover:bg-stone-100 hover:text-stone-900 disabled:opacity-50" aria-label={`Remove ${file.name} from upload`}><X className="size-4" /></button>
                </li>
              ))}
            </ul>
          ) : null}
          {!routeId && documents.length + files.length < MAX_FILES ? (
            <label className="mt-5 inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-brand-200 bg-white px-5 py-2 text-sm font-semibold text-brand-800 transition-colors hover:bg-brand-50 focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand-700">
              <UploadCloud aria-hidden="true" className="size-4" />
              Add files
              <input ref={fileInputRef} type="file" name="supportingDocuments" required={documents.length + files.length === 0} multiple accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf" disabled={submitting} onChange={(event) => addFiles(event.target.files)} className="sr-only" />
            </label>
          ) : null}
          {errors.files ? <p className="mt-2 text-sm text-red-700">{errors.files}</p> : null}
        </section>

        <div className="flex flex-wrap justify-end gap-3 bg-stone-50 px-5 py-4 sm:px-6 lg:px-8">
          <Link to="/history" className="inline-flex min-h-11 items-center justify-center rounded-xl border border-stone-300 bg-white px-5 py-2 text-sm font-semibold text-stone-700 transition-colors hover:bg-stone-100">{isReadOnly ? "Back" : "Cancel"}</Link>
          {isReadOnly && recordId && latestRequest?.status !== "pending" ? <Link to={`/history/input/${recordId}/edit`} className="inline-flex min-h-11 items-center justify-center rounded-xl bg-brand-700 px-6 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800">Request Edit</Link> : null}
          {!isReadOnly ? (
            <button type="submit" disabled={submitting || latestRequest?.status === "pending"} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand-700 px-8 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700">
              {submitting ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : null}
              {submitting ? (recordId ? "Submitting…" : "Saving…") : recordId ? "Request Edit" : "Submit"}
            </button>
          ) : null}
        </div>
      </form>
    </div>
  );
}
