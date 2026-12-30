import type { jsPDF } from 'jspdf';

export const ORELLIS_DOCUMENT_LOGO = '/images/orellis-document-logo.png';

let logoData: Promise<string> | undefined;

function loadLogoData() {
  logoData ??= fetch(ORELLIS_DOCUMENT_LOGO)
    .then(response => {
      if (!response.ok) throw new Error('Unable to load the Orellis document logo.');
      return response.blob();
    })
    .then(blob => new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Unable to read the Orellis document logo.'));
      reader.onload = () => resolve(String(reader.result));
      reader.readAsDataURL(blob);
    }));
  return logoData;
}

export async function addOrellisDocumentHeader(pdf: jsPDF) {
  const image = await loadLogoData();
  pdf.addImage(image, 'PNG', 18, 8, 68, 33, 'orellis-document-logo', 'FAST');
  pdf.setDrawColor('#C59B27');
  pdf.line(18, 44, 192, 44);
}
