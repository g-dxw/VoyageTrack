import { serve2buluImport } from "#lib/server/2bulu-import.ts";
import type { RequestHandler } from "./$types";

export const POST: RequestHandler = event => {
    const { user, pb } = event.locals;
    if (!user?.id || !pb.authStore.isValid || pb.authStore.record?.id !== user.id) {
        return Response.json({ code: "unauthorized" }, { status: 401, headers: { "cache-control": "private, no-store" } });
    }
    return serve2buluImport(event);
};
