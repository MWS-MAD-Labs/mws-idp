import { FileText, LoaderCircle, Trash2, UploadCloud, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import toast from "react-hot-toast";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import DocumentImagePreview from "../components/ui/DocumentImagePreview";
import { apiRequest, apiUrl } from "../lib/api";
import {
  categoryOptions,
  fileSize,
  type IdpCategory,
  type IdpDocument,
  type IdpEntry,
} from "../lib/idp";

const MAX_FILES = 5;
const MAX_FILE_SIZE = 5 * 1024 * 1024;
const allowedTypes = new Set(["image/jpeg", "image/png", "application/pdf"]);
type FormErrors = Partial<Record<"category" | "activity" | "duration" | "files", string>>;

export default function IdpForm() {
  const { id: routeId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isReadOnly = Boolean(routeId) && !location.pathname.endsWith("/edit");
  const [recordId, setRecordId] = useState(routeId);
  const [category, setCategory] = useState<IdpCategory | "">("");
  const [activity, setActivity] = useState("");
  const [durationMinutes, setDurationMinutes] = useState("");
  const [documents, setDocuments] = useState<IdpDocument[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const [errors, setErrors] = useState<FormErrors>({});
  const [loading, setLoading] = useState(Boolean(routeId));
  const [submitting, setSubmitting] = useState(false);
  const [deletingDocumentId, setDeletingDocumentId] = useState<string | null>(null);

  useEffect(() => {
    if (!routeId) return;
    const controller = new AbortController();
    void apiRequest<{ data: IdpEntry }>(`/api/idp/${routeId}`, {
      signal: controller.signal,
    })
      .then(({ data }) => {
        setCategory(data.category);
        setActivity(data.activity);
        setDurationMinutes(String(data.durationMinutes));
        setDocuments(data.documents);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        toast.error(error instanceof Error ? error.message : "Data IDP gagal dimuat.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [routeId]);

  function validate() {
    const next: FormErrors = {};
    const minutes = Number(durationMinutes);
    if (!category) next.category = "Pilih area pengembangan.";
    if (activity.trim().length < 3) next.activity = "Aktivitas minimal 3 karakter.";
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 525_600) {
      next.duration = "Masukkan durasi dalam menit dengan angka lebih dari 0.";
    }
    if (documents.length + files.length > MAX_FILES) {
      next.files = "Maksimal 5 dokumen untuk satu data IDP.";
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
        ? `${invalid.name}: hanya file JPG, PNG, atau PDF.`
        : `${invalid.name}: ukuran maksimal 5 MB.`;
      setErrors((current) => ({ ...current, files: message }));
      toast.error(message);
      return;
    }
    if (documents.length + files.length + next.length > MAX_FILES) {
      const message = "Maksimal 5 dokumen untuk satu data IDP.";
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
      { method: "POST", body },
    );
    setDocuments((current) => [...current, ...result.data]);
    setFiles([]);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isReadOnly || submitting || !validate() || !category) return;
    setSubmitting(true);
    const isUpdate = Boolean(recordId);
    const toastId = toast.loading(isUpdate ? "Menyimpan perubahan…" : "Menyimpan data IDP…");
    try {
      const payload = {
        category,
        activity: activity.trim(),
        durationMinutes: Number(durationMinutes),
      };
      let id = recordId;
      if (id) {
        await apiRequest<{ data: IdpEntry }>(`/api/idp/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      } else {
        const created = await apiRequest<{ data: IdpEntry }>("/api/idp", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        id = created.data.id;
        setRecordId(id);
      }
      await uploadFiles(id);
      toast.success(
        isUpdate ? "Perubahan IDP berhasil disimpan." : "Data IDP berhasil ditambahkan.",
        { id: toastId },
      );
      navigate("/");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Data IDP gagal disimpan.", {
        id: toastId,
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function removeDocument(document: IdpDocument) {
    if (!recordId || deletingDocumentId) return;
    setDeletingDocumentId(document.id);
    try {
      await apiRequest<void>(`/api/idp/${recordId}/documents/${document.id}`, {
        method: "DELETE",
      });
      setDocuments((current) => current.filter((item) => item.id !== document.id));
      toast.success("Dokumen berhasil dihapus.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Dokumen gagal dihapus.");
    } finally {
      setDeletingDocumentId(null);
    }
  }

  if (loading) {
    return (
      <div className="grid h-full place-items-center text-sm text-stone-600" aria-live="polite">
        <span className="flex items-center gap-3">
          <LoaderCircle className="size-4 animate-spin text-brand-700" />
          Memuat data IDP…
        </span>
      </div>
    );
  }

  return (
    <div className="w-full p-4 sm:p-6 lg:p-8">
      <form onSubmit={submit} className="w-full divide-y divide-stone-200 overflow-hidden rounded-2xl border border-stone-200 bg-white">
        <section className="w-full p-5 sm:p-6 lg:p-8">
          <fieldset disabled={isReadOnly || submitting}>
            <legend className="mb-5 text-base font-semibold leading-6 text-stone-900">1. Which self-development area are you focusing on?</legend>
            <div className="grid gap-2">
              {categoryOptions.map((area) => (
                <label key={area.id} htmlFor={area.id} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-stone-200 bg-white px-4 py-3 text-sm text-stone-700 transition-colors hover:border-brand-300 hover:bg-brand-50 has-checked:border-brand-600 has-checked:bg-brand-50 has-checked:font-medium has-checked:text-brand-900 has-disabled:cursor-default has-disabled:hover:border-stone-200 has-disabled:hover:bg-white">
                  <input type="radio" id={area.id} name="developmentArea" value={area.id} checked={category === area.id} onChange={() => setCategory(area.id)} className="size-4 shrink-0 accent-brand-700" />
                  {area.label}
                </label>
              ))}
            </div>
            {errors.category ? <p className="mt-2 text-sm text-red-700">{errors.category}</p> : null}
          </fieldset>
        </section>

        <section className="w-full p-5 sm:p-6 lg:p-8">
          <label htmlFor="activities" className="mb-5 block text-base font-semibold leading-6 text-stone-900">2. Please state the activities you engaged in for this area.</label>
          <textarea id="activities" name="activities" rows={4} required maxLength={2000} disabled={isReadOnly || submitting} value={activity} onChange={(event) => setActivity(event.target.value)} placeholder="Enter your activities here" className="w-full max-w-3xl resize-y rounded-xl border border-stone-300 bg-white px-4 py-3 text-base text-stone-900 outline-none transition placeholder:text-stone-400 focus:border-brand-600 focus:ring-3 focus:ring-brand-100 disabled:cursor-default disabled:bg-stone-50" />
          <div className="mt-2 flex max-w-3xl justify-between gap-4 text-sm">
            <p className="text-red-700">{errors.activity}</p>
            <span className="ml-auto tabular-nums text-stone-500">{activity.length}/2000</span>
          </div>
        </section>

        <section className="w-full p-5 sm:p-6 lg:p-8">
          <label htmlFor="timeSpent" className="mb-5 block text-base font-semibold leading-6 text-stone-900">3. Approximately how much time did you dedicate in minutes?</label>
          <div className="flex w-full max-w-sm overflow-hidden rounded-xl border border-stone-300 bg-white transition focus-within:border-brand-600 focus-within:ring-3 focus-within:ring-brand-100">
            <input type="number" id="timeSpent" name="timeSpent" min="1" max="525600" required disabled={isReadOnly || submitting} value={durationMinutes} onChange={(event) => setDurationMinutes(event.target.value)} placeholder="0" className="min-w-0 flex-1 bg-transparent px-4 py-3 text-base text-stone-900 outline-none placeholder:text-stone-400 disabled:bg-stone-50" />
            <span className="flex items-center whitespace-nowrap border-l border-brand-100 bg-brand-50 px-4 text-sm font-medium text-brand-900">minutes</span>
          </div>
          {errors.duration ? <p className="mt-2 text-sm text-red-700">{errors.duration}</p> : null}
        </section>

        <section className="w-full p-5 sm:p-6 lg:p-8">
          <p className="text-base font-semibold leading-6 text-stone-900">4. Supporting documents</p>
          <p className="mt-1 text-sm leading-6 text-stone-500">JPG, PNG, atau PDF. Maksimal 5 file, masing-masing 5 MB.</p>
          {documents.length || files.length ? (
            <ul className="mt-5 max-w-3xl divide-y divide-stone-100 rounded-xl border border-stone-200" aria-label="Dokumen pendukung">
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
                  {!isReadOnly ? (
                    <button type="button" disabled={Boolean(deletingDocumentId)} onClick={() => void removeDocument(document)} className="grid size-9 shrink-0 place-items-center rounded-lg text-red-700 transition-colors hover:bg-red-50 hover:text-red-800 disabled:opacity-50" aria-label={`Hapus ${document.originalName}`}>
                      {deletingDocumentId === document.id ? <LoaderCircle className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
                    </button>
                  ) : null}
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
                    <p className="mt-0.5 text-xs text-stone-500">{fileSize(file.size)} · siap diunggah</p>
                  </div>
                  <button type="button" disabled={submitting} onClick={() => setFiles((current) => current.filter((_, fileIndex) => fileIndex !== index))} className="grid size-9 shrink-0 place-items-center rounded-lg text-stone-500 transition-colors hover:bg-stone-100 hover:text-stone-900 disabled:opacity-50" aria-label={`Batalkan ${file.name}`}><X className="size-4" /></button>
                </li>
              ))}
            </ul>
          ) : null}
          {!isReadOnly && documents.length + files.length < MAX_FILES ? (
            <label className="mt-5 inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-brand-200 bg-white px-5 py-2 text-sm font-semibold text-brand-800 transition-colors hover:bg-brand-50 focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand-700">
              <UploadCloud aria-hidden="true" className="size-4" />
              Add files
              <input ref={fileInputRef} type="file" name="supportingDocuments" multiple accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf" disabled={submitting} onChange={(event) => addFiles(event.target.files)} className="sr-only" />
            </label>
          ) : null}
          {errors.files ? <p className="mt-2 text-sm text-red-700">{errors.files}</p> : null}
        </section>

        <div className="flex flex-wrap justify-end gap-3 bg-stone-50 px-5 py-4 sm:px-6 lg:px-8">
          <Link to="/idp" className="inline-flex min-h-11 items-center justify-center rounded-xl border border-stone-300 bg-white px-5 py-2 text-sm font-semibold text-stone-700 transition-colors hover:bg-stone-100">{isReadOnly ? "Kembali" : "Batal"}</Link>
          {isReadOnly && recordId ? <Link to={`/idp/input/${recordId}/edit`} className="inline-flex min-h-11 items-center justify-center rounded-xl bg-brand-700 px-6 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800">Edit IDP</Link> : null}
          {!isReadOnly ? (
            <button type="submit" disabled={submitting} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand-700 px-8 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700">
              {submitting ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : null}
              {submitting ? "Menyimpan…" : recordId ? "Simpan perubahan" : "Submit"}
            </button>
          ) : null}
        </div>
      </form>
    </div>
  );
}
