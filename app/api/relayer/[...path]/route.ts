import type { NextRequest } from "next/server";
async function proxy(request: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  if (path.some(segment => !/^[a-zA-Z0-9._-]+$/.test(segment) || segment === "." || segment === "..")) return new Response("Invalid path", { status: 400 });
  const url = new URL(path.join("/"), "https://relayer.testnet.zama.org/");
  url.search = request.nextUrl.search;
  const headers = new Headers();
  request.headers.forEach((value, key) => { if (["content-type", "accept"].includes(key) || key.startsWith("x-zama-sdk-")) headers.set(key, value); });
  try {
    const response = await fetch(url, { method: request.method, headers, body: request.method === "GET" ? undefined : await request.arrayBuffer(), signal: AbortSignal.timeout(30000) });
    const output = new Headers(response.headers); output.delete("content-encoding"); output.delete("content-length");
    return new Response(response.body, { status: response.status, headers: output });
  } catch { return Response.json({ error: "Relayer unavailable" }, { status: 503 }); }
}
export const GET = proxy;
export const POST = proxy;
