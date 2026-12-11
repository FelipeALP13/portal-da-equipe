// Redução de fotos no navegador, antes de enviar (só roda no navegador).
// Foto grande ocupa espaço e gasta uma gravação do armazenamento do mesmo jeito que uma pequena; reduzida, o texto do print
// continua legível. A regra de quando reduzir é pura e testada em `attachments.ts` (`shrinkTarget`).
import { extensionOf, shrinkTarget } from "./attachments";

/** Devolve a foto reduzida (JPEG) ou a mesma, se não precisa, se não for possível ou se a redução não ficou menor. */
export async function shrinkImage(file: File): Promise<File> {
  try {
    if (typeof createImageBitmap !== "function") return file;
    const bitmap = await createImageBitmap(file);
    const target = shrinkTarget(file.name, file.size, bitmap.width, bitmap.height);
    if (!target) { bitmap.close(); return file; }
    const canvas = document.createElement("canvas");
    canvas.width = target.width;
    canvas.height = target.height;
    const context = canvas.getContext("2d");
    if (!context) { bitmap.close(); return file; }
    // JPEG não tem transparência: fundo branco para não virar preto.
    context.fillStyle = "#fff";
    context.fillRect(0, 0, target.width, target.height);
    context.drawImage(bitmap, 0, 0, target.width, target.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    if (!blob || blob.size >= file.size) return file;
    const extension = extensionOf(file.name);
    const base = extension ? file.name.slice(0, -(extension.length + 1)) : file.name;
    return new File([blob], `${base}.jpg`, { type: "image/jpeg", lastModified: Date.now() });
  } catch {
    return file;
  }
}
