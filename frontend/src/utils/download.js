export function saveBlob(data, filename, type) {
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => window.URL.revokeObjectURL(url), 1000);
}

// Prints a PDF (the official report, not the on-screen table) through the browser's print dialog,
// using a hidden frame so nothing opens or downloads. The frame is removed a minute later, long
// after the dialog has taken what it needs.
//
// Browsers with no built-in PDF viewer (some phones) can't print this way; the promise then rejects
// with a PrintUnavailableError, and the caller can offer the file instead of leaving a spinner.
export class PrintUnavailableError extends Error {
  constructor() {
    super('This browser cannot print PDFs directly.');
    this.name = 'PrintUnavailableError';
  }
}

export function printBlob(data) {
  return new Promise((resolve, reject) => {
    if (navigator.pdfViewerEnabled === false) {
      reject(new PrintUnavailableError());
      return;
    }
    const blob = new Blob([data], { type: 'application/pdf' });
    const url = window.URL.createObjectURL(blob);
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;';
    const cleanup = () => {
      frame.remove();
      window.URL.revokeObjectURL(url);
    };
    // A viewer that never reports the PDF as loaded would leave the button spinning for ever.
    const gaveUp = setTimeout(() => {
      cleanup();
      reject(new PrintUnavailableError());
    }, 10000);
    frame.onload = () => {
      clearTimeout(gaveUp);
      try {
        frame.contentWindow.focus();
        frame.contentWindow.print();
        resolve();
      } catch (error) {
        cleanup();
        reject(error);
        return;
      }
      setTimeout(cleanup, 60000);
    };
    frame.onerror = () => {
      clearTimeout(gaveUp);
      cleanup();
      reject(new Error('The PDF could not be opened for printing.'));
    };
    frame.src = url;
    document.body.appendChild(frame);
  });
}

export function dateStamp() {
  return new Date().toISOString().split('T')[0];
}

// Axios rejects blob requests with a Blob body; surface the server's plain-text message when there is one.
export async function errorMessage(error, fallback = 'Something went wrong') {
  const data = error?.response?.data;
  if (data instanceof Blob) {
    try {
      const text = (await data.text()).trim();
      if (text) return text;
    } catch {
      // ignore unreadable bodies
    }
  }
  if (typeof data === 'string' && data.trim()) return data.trim();
  if (data && typeof data === 'object' && typeof data.error === 'string') return data.error;
  return error?.message || fallback;
}
