import { api } from "@/lib/api";
import { withApiFontUrls } from "@/lib/appearance";

const requestedFamilies = new Set<string>();

/**
 * Make a Google font available to show its own name in. Only for fonts the
 * server already holds: asking for one it doesn't would make it download and
 * keep every font someone scrolls past.
 */
export async function ensureFontPreview(family: string) {
  if (requestedFamilies.has(family))
    return;

  requestedFamilies.add(family);

  try {
    const style = document.createElement("style");
    style.textContent = withApiFontUrls(await api.getFontCss(family));
    document.head.append(style);
  }
  catch {
    requestedFamilies.delete(family);
  }
}
