/**
 * Slim fixed progress bar rendered at the top of the viewport while a
 * route (or a keyed Suspense section) is loading. Rendered inside
 * loading.tsx files so it appears instantly on navigation and first
 * load, then disappears when the real content streams in.
 */
export function RouteLoadingBar() {
  return (
    <div
      className="fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden"
      aria-hidden
    >
      <div className="loading-bar absolute top-0 h-full w-1/3 bg-brand" />
    </div>
  );
}
