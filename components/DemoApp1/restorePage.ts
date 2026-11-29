/**
 * The page as it was before a login layer: the login's page scaler
 * (scaling/AppScaler.tsx) leaves `--xd-unit` on <html> and clears <body>'s
 * colour when it closes. A layer does not remount the page, so it is put back
 * here, as Demo1Shell does after its own login layer.
 *
 * It must run AFTER the scaler's own clean-up, which runs when the widget
 * unmounts, so call it from an effect once the layer is gone, never from the
 * close handler (a close-handler restore was undone at once, seen on a
 * production build: <body> lost the page's colour after a sign-in).
 */
export function restorePage() {
  const root = document.documentElement;
  root.style.removeProperty("--xd-unit");
  const color = root.style.getPropertyValue("background-color");
  if (color) document.body.style.setProperty("background-color", color, "important");
}
