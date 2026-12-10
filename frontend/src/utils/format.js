export const MAX_UPLOAD_MB = 20; // same limit as the backend (MAX_UPLOAD_MB)
export const ALLOWED_EXTENSIONS = ['pdf', 'docx', 'pptx', 'txt'];
export const ACCEPT = ALLOWED_EXTENSIONS.map((e) => `.${e}`).join(',');

export const TYPE_LABEL = { pdf: 'PDF', docx: 'DOCX', pptx: 'PPTX', txt: 'TXT' };
export const STATUS_LABEL = {
  uploaded: 'Uploaded',
  extracted: 'Text ready, reviewer not made yet',
  generated: 'Reviewer ready',
};

export const extensionOf = (name) => (name.includes('.') ? name.split('.').pop().toLowerCase() : '');

export function formatSize(bytes) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export const formatDate = (iso) =>
  new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });

/** "page 3" for PDFs, "slide 3" for PowerPoint, nothing for DOCX and TXT (they have no pages). */
export function locationText(pageNumber, fileType) {
  if (pageNumber == null) return '';
  return fileType === 'pptx' ? `slide ${pageNumber}` : `page ${pageNumber}`;
}
