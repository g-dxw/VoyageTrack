import House from "@lucide/svelte/icons/house";
import MapIcon from "@lucide/svelte/icons/map";
import Compass from "@lucide/svelte/icons/compass";

export function publicNavigation(path: string) {
    return [
        {
            label: "explore",
            items: [
                { label: "home", href: "/", icon: House, visible: true, active: path === "/" },
                {
                    label: "publishing-plaza-title", href: "/trails", icon: Compass, visible: true,
                    active: path === "/trails" || path.startsWith("/trail/view/"),
                },
                { label: "map", href: "/map", icon: MapIcon, visible: true, active: path === "/map" || path.startsWith("/map/") },
            ],
        },
        { label: "tools", items: [] },
    ];
}
