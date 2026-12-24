import { useState } from 'react';

/** Google account photo when available, otherwise the first letter of the name. */
export function Avatar({ url, name, className }: { url?: string; name: string; className: string }) {
  const [failedUrl, setFailedUrl] = useState<string>();

  if (url && url !== failedUrl) {
    return (
      <img
        src={url}
        alt=""
        referrerPolicy="no-referrer"
        onError={() => setFailedUrl(url)}
        className={`shrink-0 rounded-full object-cover ${className}`}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center rounded-full bg-[#1D4ED8] font-bold text-white ${className}`}
    >
      {name.trim().charAt(0).toUpperCase() || '?'}
    </span>
  );
}
