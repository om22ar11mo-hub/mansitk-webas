/**
 * رسومات الثيم الجديد — SVG مرسومة، مش إيموجي.
 */
type P = { className?: string };

export function BooksStack({ className = "size-9" }: P) {
  return (
    <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
      <rect x="8" y="30" width="32" height="7" rx="2" fill="#1d5557" />
      <rect x="8" y="30" width="5" height="7" rx="2" fill="#c9a227" />
      <rect x="11" y="22" width="28" height="7" rx="2" fill="#a63d22" />
      <rect x="11" y="22" width="5" height="7" rx="2" fill="#f6ecdc" />
      <rect x="14" y="14" width="24" height="7" rx="2" fill="#2f7a72" />
      <rect x="14" y="14" width="5" height="7" rx="2" fill="#c9a227" />
    </svg>
  );
}

export function Robot({ className = "size-9" }: P) {
  return (
    <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
      <rect x="10" y="14" width="28" height="22" rx="8" fill="#a855c7" />
      <rect x="14" y="18" width="20" height="14" rx="6" fill="#f6ecdc" />
      <circle cx="20" cy="25" r="2.6" fill="#1d5557" />
      <circle cx="28" cy="25" r="2.6" fill="#1d5557" />
      <path d="M24 14V8" stroke="#a855c7" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="24" cy="7" r="2.6" fill="#c9a227" />
      <path d="M18 39h12" stroke="#a855c7" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

export function Target({ className = "size-9" }: P) {
  return (
    <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
      <circle cx="24" cy="24" r="15" fill="#f6ecdc" />
      <circle cx="24" cy="24" r="15" stroke="#a63d22" strokeWidth="3" />
      <circle cx="24" cy="24" r="9" stroke="#a63d22" strokeWidth="3" />
      <circle cx="24" cy="24" r="3.4" fill="#1d5557" />
      <path d="M24 24l14-12" stroke="#1d5557" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M35 9l6 1-1 6z" fill="#1d5557" />
    </svg>
  );
}

export function Teacher({ className = "size-9" }: P) {
  return (
    <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
      <rect x="7" y="9" width="34" height="24" rx="3" fill="#1d5557" />
      <rect x="9.5" y="11.5" width="29" height="19" rx="2" fill="#f6ecdc" />
      <circle cx="24" cy="19" r="4.2" fill="#c98a5b" />
      <path d="M17.5 28c1.2-3.4 3.6-5 6.5-5s5.3 1.6 6.5 5z" fill="#a63d22" />
      <path d="M15 35h18" stroke="#c9a227" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function NoteIcon({ className = "size-9" }: P) {
  return (
    <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
      <rect x="11" y="8" width="26" height="32" rx="4" fill="#f6ecdc" stroke="#1d5557" strokeWidth="2.4" />
      <path d="M17 17h14M17 23h14M17 29h9" stroke="#1d5557" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M30 30l7-7 4 4-7 7-5 1z" fill="#c9a227" />
    </svg>
  );
}

export function OpenBook({ className = "size-9" }: P) {
  return (
    <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
      <path d="M24 14c-4-3-9-4-14-3v22c5-1 10 0 14 3 4-3 9-4 14-3V11c-5-1-10 0-14 3z" fill="#f6ecdc" stroke="#1d5557" strokeWidth="2.2" />
      <path d="M24 14v22" stroke="#1d5557" strokeWidth="2.2" />
      <path d="M15 20h5M15 25h5M28 20h5M28 25h5" stroke="#a63d22" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function QuranIcon({ className = "size-9" }: P) {
  return (
    <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
      <path d="M10 34h28" stroke="#c9a227" strokeWidth="3" strokeLinecap="round" />
      <path d="M13 34c0-6 5-9 11-9s11 3 11 9z" fill="#1d5557" />
      <rect x="20" y="12" width="8" height="11" rx="1.5" fill="#f6ecdc" stroke="#1d5557" strokeWidth="2" />
      <path d="M24 12v-3" stroke="#a63d22" strokeWidth="2" strokeLinecap="round" />
      <circle cx="24" cy="7" r="1.8" fill="#a63d22" />
    </svg>
  );
}

export function SignHand({ className = "size-9" }: P) {
  return (
    <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
      <path
        d="M18 26V12a2.6 2.6 0 015.2 0v10M23.2 22V9.6a2.6 2.6 0 015.2 0V22M28.4 22v-9a2.6 2.6 0 015.2 0v13c0 7-4.6 12-11 12s-11-5-11-12v-6a2.6 2.6 0 015.2 0"
        stroke="#c9a227"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M31 33c-2 2-5 3-8 3" stroke="#a63d22" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export function Plant({ className = "size-14" }: P) {
  return (
    <svg viewBox="0 0 64 64" className={className} fill="none" aria-hidden="true">
      <path d="M22 34h20l-3 22a3 3 0 01-3 3h-8a3 3 0 01-3-3z" fill="#b4623a" />
      <path d="M20 32h24v5H20z" fill="#a63d22" />
      <path d="M32 32V16" stroke="#3d7a4f" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M32 22c-6 0-10-3-11-8 6-1 10 2 11 8z" fill="#4f9d63" />
      <path d="M32 26c6-1 9-4 10-9-5-1-9 2-10 9z" fill="#3d7a4f" />
      <circle cx="24" cy="14" r="4" fill="#d9534f" />
      <circle cx="40" cy="13" r="3.4" fill="#e07a5f" />
      <circle cx="33" cy="10" r="3" fill="#d9534f" />
      <circle cx="24" cy="14" r="1.4" fill="#f6ecdc" />
      <circle cx="40" cy="13" r="1.2" fill="#f6ecdc" />
    </svg>
  );
}

export function BookRow({ className = "size-5" }: P) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
      <path d="M4 5.5A2.5 2.5 0 016.5 3H19v15H6.5A2.5 2.5 0 004 20.5z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M4 18.5A2.5 2.5 0 016.5 16H19" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M9 7h6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}
