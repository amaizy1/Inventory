import { useEffect, useState } from 'react';

export function useBlobUrl(
  blob: Blob | null | undefined,
  remoteUrl?: string | null,
): string | null {
  const [url, setUrl] = useState<string | null>(null);
  const safeRemote =
    typeof remoteUrl === 'string' && /^https:\/\//i.test(remoteUrl.trim())
      ? remoteUrl.trim()
      : null;

  useEffect(() => {
    if (safeRemote && !blob) {
      setUrl(safeRemote);
      return;
    }
    if (!blob) {
      setUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(blob);
    setUrl(objectUrl);
    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [blob, safeRemote]);

  return blob ? url : safeRemote;
}
