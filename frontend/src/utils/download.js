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
