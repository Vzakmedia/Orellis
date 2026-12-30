import { useEffect, useState } from "react";
import { supabase, useBackend } from "./lib/backend";
import setupSql from "../supabase/migrations/20270118000000_tax_documents_license_evidence.sql?raw";

type TaxDocument = {
  id: string;
  staff_id?: string;
  tax_year: number;
  form_type: "W-2";
  status: "AVAILABLE" | "CORRECTED" | "VOID";
  provider_name: string;
  issued_at: string;
  available_at: string;
  storage_path: string | null;
};
type StaffOption = { id: string; full_name: string; role?: string };
const action =
  "inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 disabled:opacity-60";
const field =
  "min-h-12 w-full rounded-xl border border-slate-300 bg-white p-3 text-base text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold";
const errorMessage = (error: unknown) =>
  error && typeof error === "object" && "message" in error
    ? String(error.message)
    : "Unable to complete this request.";
function SetupDownload() {
  return (
    <button
      type="button"
      className={action}
      onClick={() => {
        const url = URL.createObjectURL(new Blob([setupSql], { type: "text/plain" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = "orellis-tax-documents-license-evidence.sql";
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }}
    >
      Download W-2 & licensing setup SQL
    </button>
  );
}
async function downloadDocument(document: TaxDocument) {
  if (!document.storage_path) throw new Error("No private PDF is attached to this record.");
  const result = await supabase.storage.from("tax-documents").download(document.storage_path);
  if (result.error) throw result.error;
  const url = URL.createObjectURL(result.data),
    link = window.document.createElement("a");
  link.href = url;
  link.download = `Orellis-W2-${document.tax_year}.pdf`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function StaffTaxDocuments() {
  const cloud = useBackend(),
    live = cloud.mode === "live";
  const [documents, setDocuments] = useState<TaxDocument[]>([]),
    [loading, setLoading] = useState(live),
    [busy, setBusy] = useState(""),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    if (!live) {
      setLoading(false);
      return;
    }
    void supabase.rpc("orellis_my_tax_documents").then((result) => {
      if (!active) return;
      if (result.error) setError(errorMessage(result.error));
      else setDocuments(result.data || []);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [live, cloud.profile?.id]);
  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[.16em] text-[#795b0c]">
          Tax documents
        </p>
        <h2 className="mt-2 font-serif text-xl font-semibold">Official W-2 forms</h2>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Only payroll-provider or agency-issued forms appear here. Earnings statements elsewhere in
          Orellis are not W-2s or tax filings.
        </p>
      </div>
      {!live && (
        <div className="rounded-xl border border-[#e4d4a5] bg-[#fcf9ef] p-4 text-sm leading-6">
          <strong>Demo only.</strong> A real account displays provider-issued PDFs by tax year. No
          sample W-2 is generated.
        </div>
      )}
      {loading && (
        <p role="status" className="text-sm text-slate-600">
          Loading private tax documents…
        </p>
      )}
      {live && !loading && !documents.length && !error && (
        <p className="rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-600">
          No official W-2 is available yet. Contact the agency or payroll provider if a filing
          deadline has passed.
        </p>
      )}
      {documents.map((document) => (
        <article
          key={document.id}
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4"
        >
          <div>
            <h3 className="font-serif text-lg font-semibold">
              {document.tax_year} {document.form_type}
            </h3>
            <p className="mt-1 text-sm leading-6 text-slate-600">
              {document.status === "CORRECTED" ? "Corrected form" : "Available"} · Issued by{" "}
              {document.provider_name}
              <br />
              Issue date: {document.issued_at}
            </p>
          </div>
          <button
            type="button"
            className={action}
            disabled={busy === document.id || !document.storage_path}
            onClick={() => {
              setBusy(document.id);
              setError("");
              void downloadDocument(document)
                .catch((e) => setError(errorMessage(e)))
                .finally(() => setBusy(""));
            }}
          >
            {busy === document.id ? "Preparing…" : "Download private PDF"}
          </button>
        </article>
      ))}
      {error && (
        <div
          role="alert"
          className="space-y-3 rounded-xl bg-red-50 p-4 text-sm leading-6 text-red-800"
        >
          <p>{error}</p>
          {/schema cache|function.*does not exist|PGRST202|42883/i.test(error) && <SetupDownload />}
        </div>
      )}
      <p className="text-sm leading-6 text-slate-600">
        Orellis does not request or display your Social Security number here. Report identity or
        tax-detail corrections through the payroll provider’s secure process, not chat or profile
        fields.
      </p>
    </section>
  );
}
export function TaxDocumentAdmin({ people }: { people: StaffOption[] }) {
  const staff = people.filter(
    (person) => !person.role || ["caregiver_cna", "clinician_rn", "admin"].includes(person.role),
  );
  const [documents, setDocuments] = useState<TaxDocument[]>([]),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  async function load() {
    setLoading(true);
    const result = await supabase.rpc("orellis_tax_document_workspace");
    if (result.error) setError(errorMessage(result.error));
    else setDocuments(result.data || []);
    setLoading(false);
  }
  useEffect(() => {
    void load();
  }, []);
  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
      <div>
        <h2 className="font-serif text-xl font-semibold">W-2 document delivery</h2>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Record only an official PDF received from the payroll/tax provider. Never enter an SSN,
          tax ID, withholding detail, or provider secret in this app.
        </p>
      </div>
      <form
        className="grid gap-4 lg:grid-cols-2"
        onSubmit={async (event) => {
          event.preventDefault();
          const form = event.currentTarget,
            values = new FormData(form),
            file = values.get("file"),
            staffId = String(values.get("staff"));
          if (!(file instanceof File) || !file.size) return;
          setBusy(true);
          setError("");
          setNotice("");
          let path = "";
          try {
            if (file.type !== "application/pdf" || file.size > 15728640)
              throw new Error("Choose an official PDF up to 15 MB.");
            path = `${staffId}/${values.get("year")}/${crypto.randomUUID()}.pdf`;
            const upload = await supabase.storage
              .from("tax-documents")
              .upload(path, file, { contentType: "application/pdf", upsert: false });
            if (upload.error) throw upload.error;
            const result = await supabase.rpc("orellis_record_tax_document", {
              staff: staffId,
              tax_year: Number(values.get("year")),
              provider_name: String(values.get("provider")),
              provider_document_ref: String(values.get("reference")),
              storage_path: path,
              issued_at: String(values.get("issued")),
            });
            if (result.error) throw result.error;
            form.reset();
            setNotice(
              "Official W-2 metadata and private PDF recorded. The staff member can now retrieve it.",
            );
            await load();
          } catch (e) {
            if (path) await supabase.storage.from("tax-documents").remove([path]);
            setError(errorMessage(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="grid gap-2 text-sm font-semibold">
          Staff member
          <select required name="staff" className={field}>
            <option value="">Select staff</option>
            {staff.map((person) => (
              <option key={person.id} value={person.id}>
                {person.full_name}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-2 text-sm font-semibold">
          Tax year
          <input
            required
            name="year"
            className={field}
            type="number"
            min="2020"
            max={new Date().getFullYear()}
          />
        </label>
        <label className="grid gap-2 text-sm font-semibold">
          Payroll / tax issuer
          <input
            required
            name="provider"
            className={field}
            minLength={2}
            maxLength={150}
            placeholder="Provider or authorized agency issuer"
          />
        </label>
        <label className="grid gap-2 text-sm font-semibold">
          Provider document reference
          <input
            required
            name="reference"
            className={field}
            minLength={2}
            maxLength={200}
            autoComplete="off"
          />
        </label>
        <label className="grid gap-2 text-sm font-semibold">
          Issue date
          <input
            required
            name="issued"
            className={field}
            type="date"
            max={new Date().toISOString().slice(0, 10)}
          />
        </label>
        <label className="grid gap-2 text-sm font-semibold">
          Official W-2 PDF · up to 15 MB
          <input required name="file" className={field} type="file" accept="application/pdf" />
        </label>
        <label className="flex items-start gap-3 text-sm leading-6 lg:col-span-2">
          <input required type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-navy" />
          <span>
            I verified this is an official provider-issued form for the selected staff member and
            contains no unrelated employee records.
          </span>
        </label>
        <button
          disabled={busy}
          className={`${action} !border-navy !bg-navy !text-white lg:col-span-2`}
        >
          {busy ? "Uploading securely…" : "Record official W-2"}
        </button>
      </form>
      {loading && (
        <p role="status" className="text-sm">
          Loading tax-document register…
        </p>
      )}
      {!loading && (
        <p className="text-sm text-slate-600">
          {documents.length} official tax document record{documents.length === 1 ? "" : "s"} in the
          authorized register.
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-900">
          {notice}
        </p>
      )}
      {error && (
        <div
          role="alert"
          className="space-y-3 rounded-xl bg-red-50 p-4 text-sm leading-6 text-red-800"
        >
          <p>{error}</p>
          <SetupDownload />
        </div>
      )}
    </section>
  );
}
