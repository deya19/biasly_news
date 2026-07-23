export function generateSlug(title: string): string {
  const normalized = title
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, " ");

  const words = normalized.split(" ");
  const baseWords = words.slice(0, 8);
  let base = baseWords.join("-");

  if (base.length > 50) {
    base = base.slice(0, 50).replace(/-+$/, "");
  }

  const hash = generateHash(`${title}-${Date.now()}`);

  return `${base}-${hash}`;
}

function generateHash(input: string): string {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    const char = input.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash |= 0;
  }
  return Math.abs(hash).toString(36).slice(0, 6);
}
