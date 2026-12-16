import { error, type RequestEvent } from "@sveltejs/kit";
import { PUBLIC_TIANDITU_KEY } from "$app/env/private";

const TIANDITU_TILE_HOST = "https://t0.tianditu.gov.cn";
const TIANDITU_LAYERS: Record<string, string> = {
    vec_w: "vec",
    img_w: "img",
    cia_w: "cia",
};

function isTileCoordinate(value: string | undefined): value is string {
    return value !== undefined && /^\d{1,9}$/.test(value);
}

export async function GET(event: RequestEvent) {
    const { layer, z, x, y } = event.params;
    const tiandituLayer = layer && Object.hasOwn(TIANDITU_LAYERS, layer) ? TIANDITU_LAYERS[layer] : undefined;

    if (
        !tiandituLayer ||
        !isTileCoordinate(z) ||
        !isTileCoordinate(x) ||
        !isTileCoordinate(y)
    ) {
        throw error(400, "Invalid Tianditu tile coordinates");
    }

    // A configured site key stays in PocketBase. A 204 is the only signal to
    // use the legacy server-side deployment key (not the viewer's key).
    const target = `${event.locals.pb.baseURL}/site/tianditu/${layer}/${z}/${x}/${y}`;
    const tile = await fetch(target, { signal: event.request.signal, redirect: "error" }).catch(() => null);
    if (!tile?.ok) error(502, "Tianditu tile request failed");
    if (tile.status !== 204) {
        return new Response(tile.body, { headers: {
            "content-type": tile.headers.get("content-type") ?? "image/png",
            "cache-control": "public, max-age=86400",
        } });
    }
    const apiKey = PUBLIC_TIANDITU_KEY?.trim();
    if (!apiKey) {
        throw error(503, "Tianditu API key is not configured");
    }

    const url = new URL(`/${layer}/wmts`, TIANDITU_TILE_HOST);
    url.search = new URLSearchParams({
        SERVICE: "WMTS",
        REQUEST: "GetTile",
        VERSION: "1.0.0",
        LAYER: tiandituLayer,
        STYLE: "default",
        TILEMATRIXSET: "w",
        FORMAT: "tiles",
        TILEMATRIX: z,
        TILEROW: y,
        TILECOL: x,
        tk: apiKey,
    }).toString();

    try {
        const response = await event.fetch(url.toString(), {
            redirect: "error",
            headers: {
                Accept: "image/*",
                "User-Agent":
                    event.request.headers.get("user-agent") ||
                    "Mozilla/5.0",
                Origin: event.url.origin,
                Referer: `${event.url.origin}/`,
                "Sec-Fetch-Dest": "image",
                "Sec-Fetch-Mode": "cors",
                "Sec-Fetch-Site": "cross-site",
            },
        });
        const headers = new Headers();
        const contentType = response.headers.get("content-type");
        if (!response.ok || !contentType?.startsWith("image/")) throw new Error("Invalid tile");
        headers.set("content-type", contentType);
        headers.set("cache-control", "public, max-age=86400");

        return new Response(response.body, {
            status: response.status,
            headers,
        });
    } catch {
        console.error("Tianditu tile request failed");
        throw error(502, "Tianditu tile request failed");
    }
}
