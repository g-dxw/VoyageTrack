import User from "@lucide/svelte/icons/user-round";
import Route from "@lucide/svelte/icons/route";
import Chart from "@lucide/svelte/icons/chart-no-axes-combined";
import Followers from "@lucide/svelte/icons/users-round";
import Following from "@lucide/svelte/icons/user-round-check";
import Edit from "@lucide/svelte/icons/user-round-pen";
import Account from "@lucide/svelte/icons/key-round";
import Privacy from "@lucide/svelte/icons/shield-check";
import Languages from "@lucide/svelte/icons/languages";
import Bell from "@lucide/svelte/icons/bell";

export const personalSettings = [
    { label: "edit-profile", href: "/settings/profile", icon: Edit },
    { label: "my-account", href: "/settings/account", icon: Account },
    { label: "privacy", href: "/settings/privacy", icon: Privacy },
    { label: "language-units", href: "/settings/language", icon: Languages },
    { label: "notifications", href: "/settings/notifications", icon: Bell },
];

function personalGroup(home: string, path: string) {
    const entries = [
        { label: "my-profile", href: home, icon: User },
        { label: "my-trails", href: `${home}/trails`, icon: Route },
        { label: "statistics", href: `${home}/stats`, icon: Chart },
        { label: "following", href: `${home}/users/following`, icon: Following },
        { label: "followers", href: `${home}/users/followers`, icon: Followers },
    ];
    return {
        label: "user-center",
        items: entries.map((item) => ({
            ...item,
            active: path === item.href || (item.label === "my-trails" && path.startsWith(`${item.href}/publish/`)),
            visible: true,
        })),
    };
}

export function personalNavigation(home: string, path: string) {
    return [
        personalGroup(home, path),
        {
            label: "personal-settings",
            items: personalSettings.map((item) => ({ ...item, active: path === item.href, visible: true })),
        },
    ];
}
