// The Routes mark (main 720ada2, community/routes.js rtLogo): where you are (small gold ring) and where you want
// to be (the larger ring), joined by a dotted route. The larger ring and the route take the text colour.
export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg className="logo" width={size} height={size} viewBox="0 0 32 32" fill="none" strokeLinecap="round" aria-hidden="true">
      <circle cx="7.5" cy="24.5" r="4.4" stroke="var(--brand)" strokeWidth="3.2" />
      <path d="M11.6 22.2C16 20.6 12.4 15 18.2 13.4" stroke="currentColor" strokeWidth="2.3" strokeDasharray="0.01 3.1" />
      <circle cx="23.5" cy="9.5" r="6.6" stroke="currentColor" strokeWidth="3.2" />
    </svg>
  );
}
