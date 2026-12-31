const uuid = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const privateDocument = new RegExp(`^${uuid}/${uuid}\\.(pdf|jpe?g|png)$`, 'i');

export function credentialAttachment(path: string | null) {
  const extension = path?.match(privateDocument)?.[1]?.toLowerCase();
  if (!extension || !path) return null;
  return {
    path,
    filename: `credential-document.${extension}`,
    type: extension === 'pdf' ? 'application/pdf' : extension === 'png' ? 'image/png' : 'image/jpeg',
  };
}

export function credentialQueueStatus(
  credential: { id: string; staff_id: string; status: string; file_url: string | null },
  requests: { credential_id: string | null; staff_id: string; kind: string; status: string }[],
  latestDecision?: string,
) {
  if (credential.status !== 'PENDING_REVIEW' || !credentialAttachment(credential.file_url)) return 'records';
  const matching = requests.filter(request => request.kind === 'CREDENTIAL_REVIEW'
    && request.credential_id === credential.id && request.staff_id === credential.staff_id);
  if (matching.some(request => request.status === 'PENDING_REVIEW')) return 'pending';
  if (matching.some(request => request.status === 'NEEDS_INFO') || latestDecision === 'NEEDS_INFO') return 'needs-info';
  // Include private submissions saved before a separate review request could be created.
  return 'pending';
}
