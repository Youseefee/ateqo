/**
 * Compresses and resizes a captured receipt image on-device before uploading
 * so mobile uploads stay under ~300 KB (well within Vercel's 4.5 MB limit)
 * while keeping receipt text crisp and legible for Gemini Vision OCR.
 */
export async function compressReceiptImage(
  file: File | Blob,
  options?: { maxDimension?: number; quality?: number }
): Promise<Blob> {
  const maxDimension = options?.maxDimension ?? 1600;
  const quality = options?.quality ?? 0.84;

  // If already small JPEG/WebP (< 350 KB), skip re-encoding to save CPU
  if (
    file.size <= 350 * 1024 &&
    (file.type === "image/jpeg" || file.type === "image/webp" || file.type === "image/png")
  ) {
    return file;
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("تعذر قراءة صورة الفاتورة."));
      el.src = objectUrl;
    });

    const srcWidth = img.naturalWidth || img.width;
    const srcHeight = img.naturalHeight || img.height;
    if (!srcWidth || !srcHeight) return file;

    const longest = Math.max(srcWidth, srcHeight);
    const scale = longest > maxDimension ? maxDimension / longest : 1;
    const targetW = Math.max(1, Math.round(srcWidth * scale));
    const targetH = Math.max(1, Math.round(srcHeight * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;

    // White background prevents transparent PNGs from turning black in JPEG
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const compressed = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((blob) => resolve(blob), "image/jpeg", quality)
    );

    if (!compressed || compressed.size === 0) return file;
    return compressed;
  } catch {
    return file;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
