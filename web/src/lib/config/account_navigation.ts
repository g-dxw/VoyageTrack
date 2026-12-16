import type { AuthRecord } from "pocketbase";

interface AccountData {
    user: AuthRecord;
    homepageEditorUserID: string | null;
    siteAdminUserID: string | null;
    operationsPermissions: { userId: string | null; canOperate: boolean; canReview: boolean };
}

export function accountNavigation(data: AccountData, currentUser: AuthRecord | undefined) {
    // Only fall back to the server before hydration. A null client user has signed out.
    const user = currentUser === undefined ? data.user : currentUser;
    const permissions = data.operationsPermissions;
    const valid = !!user && permissions.userId === user.id;
    const operate = valid && permissions.canOperate;
    const review = valid && permissions.canReview;
    const siteAdmin = !!user && data.siteAdminUserID === user.id;
    const feature = !!user && data.homepageEditorUserID === user.id;
    const profileHome = user?.username ? `/profile/@${user.username.toLowerCase()}` : null;
    return { user, profileHome, operate, review, siteAdmin, feature, hasWorkspace: operate || review || siteAdmin || feature };
}

export type AccountNavigation = ReturnType<typeof accountNavigation>;
