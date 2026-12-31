const formats = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
} as const;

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
    throw new Error(`The credential record could not be saved: ${detail(error)}`);
  }
  try { await steps.request(id); }
  catch (error) {
    return { id, reviewError: `Your document was saved, but the review request could not be confirmed. Use “Request credential review” on the saved record instead of uploading again. ${detail(error)}` };
  }
  return { id, reviewError: '' };
}
