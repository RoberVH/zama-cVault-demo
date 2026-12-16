import { readdir } from "node:fs/promises";
import path from "node:path";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  try {
    const directory = path.join(process.cwd(), "public", "recordings");
    const entries = await readdir(directory, { withFileTypes: true });
    const files = entries.filter(entry => entry.isFile() && /^[a-zA-Z0-9_-]+\.json$/.test(entry.name) && entry.name !== "index.json").map(entry => entry.name).sort();
    return Response.json(files, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Unable to list example recordings." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
