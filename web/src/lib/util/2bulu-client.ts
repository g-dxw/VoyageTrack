import { parse2buluTrackLink } from "#lib/util/2bulu-link.ts";

export async function fetch2buluFile(input: string, signal?: AbortSignal): Promise<File> {
    const url = parse2buluTrackLink(input);
    if (!url) throw new Error("invalid_url");
    const response = await fetch("/api/v1/trail/import/2bulu", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url }), signal, cache: "no-store",
    });
    const result = await response.json().catch(() => ({}));
    if (response.status === 401) throw new Error("unauthorized");
    if (!response.ok) throw new Error(typeof result?.code === "string" ? result.code : "upstream_error");
    if (typeof result?.gpx !== "string" || !result.gpx.trim() || typeof result.fileName !== "string") throw new Error("upstream_error");
    return new File([result.gpx], result.fileName, { type: "application/gpx+xml" });
}

export function buluErrorKey(error: unknown): string {
    const code = error instanceof Error ? error.message : "upstream_error";
    if (code === "unauthorized") return "operations-error-session";
    const known = ["invalid_url", "challenge_required", "authentication_required", "not_found", "missing_dependency", "timeout", "busy", "too_large"];
    return `bulu-error-${known.includes(code) ? code : "upstream_error"}`;
}
