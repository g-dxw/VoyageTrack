import { plugin_instances_index } from "#lib/stores/plugin_instance_store.ts";
import { plugins_index } from "#lib/stores/plugin_store.ts";
import { categories_index } from "#lib/stores/category_store.ts";
import { subcategories_index } from "#lib/stores/subcategory_store.ts";
import type { PageLoad } from "./$types";

export const load: PageLoad = async ({ data, fetch }) => {
    const [pluginInstances, pluginProviders, categories, subcategories] = await Promise.all([
        plugin_instances_index(fetch),
        plugins_index(fetch),
        data.allowDirectImports ? categories_index(fetch) : [],
        data.allowDirectImports ? subcategories_index(fetch) : [],
    ]);
    return { ...data, pluginInstances, pluginProviders, categories, subcategories };
};
