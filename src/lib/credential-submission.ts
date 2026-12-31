const formats = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
} as const;

export const credentialTypes = [
  { value: 'RN_LICENSE', label: 'RN license' },
  { value: 'LPN_LICENSE', label: 'LPN license' },
  { value: 'CNA_CERTIFICATION', label: 'CNA certification' },
  { value: 'GNA_CERTIFICATION', label: 'GNA certification' },
  { value: 'BLS_CERTIFICATION', label: 'BLS certification' },
  { value: 'CPR_CERTIFICATION', label: 'CPR certification' },
  { value: 'TB_SCREENING', label: 'TB screening documentation' },
  { value: 'CLINICAL_SKILLS_CHECKLIST', label: 'Clinical skills checklist' },
] as const;

export function credentialTypeLabel(value: string) {
  return credentialTypes.find(type => type.value === value)?.label || value;
}

export function credentialTypeForSubmission(value: string, ownTypes: readonly string[]) {
  if (value.trim() && (credentialTypes.some(type => type.value === value) || ownTypes.includes(value))) return value;
  throw new Error('Select a credential type from the list before uploading.');
}

export async function credentialFile(file: File) {
  if (!file.size || file.size > 10485760) throw new Error('Choose a non-empty PDF, JPG, or PNG up to 10 MB.');
  let type = file.type;
  if (!type || type === 'application/octet-stream') {
    // Some mobile file pickers supply no useful MIME type. Check the header,
    // not just the filename, before assigning a supported content type.
    const header = new Uint8Array(await file.slice(0, 8).arrayBuffer());
    const startsWith = (bytes: number[]) => bytes.every((byte, i) => header[i] === byte);
    if (startsWith([37, 80, 68, 70, 45])) type = 'application/pdf';
    else if (startsWith([255, 216, 255])) type = 'image/jpeg';
    else if (startsWith([137, 80, 78, 71, 13, 10, 26, 10])) type = 'image/png';
  }
  if (!Object.prototype.hasOwnProperty.call(formats, type)) throw new Error('Choose a PDF, JPG, or PNG. If your phone saved a HEIC photo, export it as a JPG first.');
  const contentType = type as keyof typeof formats;
  return { contentType, extension: formats[contentType] };
}

function detail(error: unknown) {
  return error && typeof error === 'object' && 'message' in error ? String(error.message) : 'The secure service could not be reached.';
}

export async function submitCredential(steps: {
  upload: () => Promise<void>;
  save: () => Promise<string>;
  cleanup: () => Promise<unknown>;
  request: (id: string) => Promise<void>;
}) {
  try { await steps.upload(); }
  catch (error) { throw new Error(`Document upload failed: ${detail(error)}`); }
  let id: string;
  try { id = await steps.save(); }
  catch (error) {
    await steps.cleanup().catch(() => {});
    if (error && typeof error === 'object' && 'code' in error && error.code === '23514') {
      if (detail(error).includes('credentials_credential_type_check')) {
        throw new Error('The agency database does not accept this credential type yet. Ask an administrator to apply the credential-type setup update. Your credential was not submitted.');
      }
      if (detail(error).includes('credentials_status_check')) {
        throw new Error('The agency database does not accept the pending review status yet. Ask an administrator to apply the credential review status migration. Your credential was not submitted.');
      }
    }
    throw new Error(`The credential record could not be saved: ${detail(error)}`);
  }
  try { await steps.request(id); }
  catch (error) {
    return { id, reviewError: `Your document was saved, but the review request could not be confirmed. Use “Request credential review” on the saved record instead of uploading again. ${detail(error)}` };
  }
  return { id, reviewError: '' };
}
