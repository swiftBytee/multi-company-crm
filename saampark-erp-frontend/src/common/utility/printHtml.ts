/**
 * Prints a self-contained HTML document using a hidden offscreen iframe.
 * Completely avoids Radix Dialog CSS transform / overflow-y clipping bugs,
 * dark-mode bleed, and browser popup blockers.
 */
export function printHtmlDocument(html: string, title = "Document"): void {
  if (typeof window === "undefined") return;

  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  iframe.style.visibility = "hidden";
  iframe.setAttribute("aria-hidden", "true");
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    document.body.removeChild(iframe);
    return;
  }

  doc.open();
  doc.write(html);
  doc.close();
  doc.title = title;

  const cleanup = () => {
    setTimeout(() => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    }, 1500);
  };

  const triggerPrint = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      cleanup();
    }
  };

  // Wait for all <img> tags (logo, QR code, stamp, signature) inside the iframe to finish loading
  const imgs = Array.from(doc.images);
  if (imgs.length === 0) {
    setTimeout(triggerPrint, 150);
    return;
  }

  let loaded = 0;
  let printed = false;
  const doneOne = () => {
    loaded += 1;
    if (!printed && loaded >= imgs.length) {
      printed = true;
      setTimeout(triggerPrint, 120);
    }
  };

  for (const img of imgs) {
    if (img.complete) {
      doneOne();
    } else {
      img.addEventListener("load", doneOne, { once: true });
      img.addEventListener("error", doneOne, { once: true });
    }
  }

  // Fallback timeout in case an external image stalls
  setTimeout(() => {
    if (!printed) {
      printed = true;
      triggerPrint();
    }
  }, 2000);
}

export function escapeHtml(str?: string | null): string {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
