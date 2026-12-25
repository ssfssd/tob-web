import { getAllItems } from "./catalog.js";
import { RUNTIME_POLICY } from "./runtimePolicy.js";

export const isOfflineEdition = () => globalThis.document?.documentElement?.dataset?.tobOffline === "true";
// The web build's content security policy blocks the recognition library.
export const canRecognizeScreenshots = () => !isOfflineEdition() && RUNTIME_POLICY.mode !== "cloud";

// Resolve only displayed images. Source URLs and saved build documents stay intact.
let icons;
let localIcons;
export function setPlannerHtml(root, markup) {
  if (!isOfflineEdition()) {
    // Also works under a project URL such as /TOB/ on GitHub Pages.
    // Prefer an icon already shipped with the app over the same remote image.
    localIcons ??= new Map(getAllItems().filter(i => i.sourceIconUrl && i.iconUrl?.startsWith("/assets/")).map(i => [i.sourceIconUrl, "." + i.iconUrl]));
    root.innerHTML = markup.replaceAll('src="/assets/', 'src="./assets/')
      .replace(/src="(https:\/\/cdn\.tlidb\.com\/[^"]+)"/gu, (tag, url) => localIcons.has(url) ? `src="${localIcons.get(url)}"` : tag);
    return;
  }
  const doc = root.ownerDocument;
  icons ??= new Map(JSON.parse(doc.getElementById("offline-icons").textContent));
  const template = doc.createElement("template");
  template.innerHTML = markup;
  for (const img of template.content.querySelectorAll("img[src]")) {
    const src = img.getAttribute("src");
    if (src.startsWith("/assets/")) img.setAttribute("src", "." + src);
    else if (/^https?:/i.test(src)) {
      img.setAttribute("src", icons.get(src) ?? "./assets/offline-icon.svg");
    }
  }
  root.replaceChildren(template.content);
}
