<script lang="ts">
    import { Button } from "#lib/components/ui/button/index.ts";
    import * as Empty from "#lib/components/ui/empty/index.ts";
    import Mountain from "@lucide/svelte/icons/mountain-snow";
    import ArrowRight from "@lucide/svelte/icons/arrow-right";
    import { sanitizeHTML } from "#lib/util/sanitize_html.ts";
    import { localizeAboutMarkdown } from "#lib/i18n/about.ts";
    import { goto } from "$app/navigation";
    import Search, {
        type SearchItem,
    } from "#lib/components/base/search.svelte";
    import FloatingIsland from "#lib/components/3D/floating_island.svelte";
    import FeaturedTrailCard from "#lib/components/trail/featured_trail_card.svelte";
    import CoverCredits from "#lib/components/trail/cover/cover_credits.svelte";
    import {
        defaultTrailSearchAttributes,
        type TrailSearchResult,
    } from "#lib/models/trail.ts";
    import {
        searchActors,
        searchMulti,
        type ListSearchResult,
        type LocationSearchResult,
    } from "#lib/stores/search_store.ts";
    import { getIconForLocation } from "#lib/util/icon_util.ts";
    import { instanceText } from "#lib/util/instance_util.ts";
    import { marked } from "marked";
    import { onMount } from "svelte";
    import { _, locale } from "svelte-i18n";

    let { data } = $props();

    let searchDropdownItems: SearchItem[] = $state([]);

    const headline = $derived(instanceText(data.instance, "headline", $locale) || $_("home-hero-title"));
    const intro = $derived(instanceText(data.instance, "intro", $locale) || $_("home-hero-description"));
    let aboutMarkdown = $state<string | null>(null);
    const about = $derived(marked.parse(
        localizeAboutMarkdown(aboutMarkdown, $_("home-about-description")),
        { async: false },
    ));

    onMount(async () => {
        if (data.about) return;
        try {
            const markdownResponse = await fetch("/md/about.md");
            if (markdownResponse.ok) {
                aboutMarkdown = await markdownResponse.text();
            }
        } catch (e) {
            console.warn(e);
        }
    });

    async function search(q: string) {
        if (q.startsWith("@")) {
            const actors = await searchActors(q);
            searchDropdownItems = actors.map((a) => ({
                text: a.username,
                description: `@${a.preferred_username}${a.is_local ? "" : "@" + a.domain}`,
                value: a,
                icon:
                    a.icon ||
                    `https://api.dicebear.com/7.x/initials/svg?seed=${a.preferred_username}&backgroundType=gradientLinear`,
            }));
        } else {
            const r = await searchMulti({
                queries: [
                    {
                        indexUid: "trails",
                        attributesToRetrieve: defaultTrailSearchAttributes,
                        q: q,
                        limit: 3,
                    },
                    {
                        indexUid: "lists",
                        q: q,
                        limit: 3,
                    },
                    {
                        indexUid: "locations",
                        q: q,
                        limit: 5,
                    },
                ],
            });
            const trailItems = r[0].hits.map((t: TrailSearchResult) => ({
                text: t.name,
                description: `${$_("trail", { values: { n: 1 } })}${t.location.length ? ", " + t.location : ""}`,
                value: `@${t.author_name}${t.domain ? `@${t.domain}` : ""}/${t.id}`,
                icon: "route",
            }));
            const listItems = r[1].hits.map((t: ListSearchResult) => ({
                text: t.name,
                description: `${$_("list", { values: { n: 1 } })}, ${t.trails} ${$_("trail", { values: { n: t.trails } })}`,
                value: `@${t.author_name}${t.domain ? `@${t.domain}` : ""}/${t.id}`,
                icon: "layer-group",
            }));
            const cityItems = r[2].hits.map((c: LocationSearchResult) => ({
                text: c.name,
                description: c.description,
                value: c,
                icon: getIconForLocation(c),
            }));

            searchDropdownItems = [...trailItems, ...listItems, ...cityItems];
        }
    }

    function handleSearchClick(item: SearchItem) {
        if (item.icon == "route") {
            goto(`/map/trail/${item.value}`);
        } else if (item.icon == "layer-group") {
            goto(`/lists/${item.value}`);
        } else if (item.value.preferred_username) {
            goto(
                `/profile/@${item.value.preferred_username}${item.value.is_local ? "" : "@" + item.value.domain}`,
            );
        } else {
            goto(`/map/?lat=${item.value.lat}&lon=${item.value.lon}`);
        }
    }

</script>

<svelte:head>
    <title>{$_("home")} | {data.instance?.name?.trim() || "VoyageTrack"}</title>
    <meta name="description" content={intro} />
</svelte:head>

<main class="homepage-content mx-auto w-full max-w-7xl px-4 sm:px-8 @6xl/public:px-12">
    <section class="hero relative isolate grid min-w-0 grid-cols-1 items-center gap-8 py-8 lg:grid-cols-2 lg:gap-6 lg:py-10" aria-labelledby="home-heading">
        <svg class="hero-contours pointer-events-none absolute hidden lg:block" viewBox="0 0 1000 520" fill="none" aria-hidden="true" focusable="false">
            <g stroke="currentColor" stroke-width="1">
                {#each [0, 24, 48, 72, 96, 120] as offset}
                    <path transform="translate(0 {offset})" d="M-80 430C70 450 130 150 300 220S490 460 650 240 870 300 1080 10" />
                {/each}
            </g>
        </svg>
        <div class="relative z-10 flex min-w-0 flex-col items-start gap-6 py-4 lg:py-8">
            <p class="home-eyebrow text-sm font-semibold">{$_("home-hero-eyebrow")}</p>
            <h1 id="home-heading" class="home-heading text-4xl lg:text-6xl font-bold">
                {headline}
            </h1>
            <p class="home-copy home-muted max-w-md text-base leading-relaxed">
                {intro}
            </p>
            <Button size="lg" class="h-11 gap-3 px-4 text-base font-semibold motion-reduce:transition-none" href="/trails">{$_("home-browse-trails")}<ArrowRight /></Button>
            <div class="home-search w-full max-w-lg">
                <Search
                    onupdate={search}
                    onclick={handleSearchClick}
                    large={true}
                    clearAfterSelect={false}
                    placeholder="{$_('search-for-trails-places')}..."
                    items={searchDropdownItems}
                />
            </div>
        </div>
        <div class="home-visual relative hidden min-w-0 lg:block">
            <FloatingIsland />
        </div>
    </section>

    <section id="trails" class="relative py-8 lg:py-12" aria-labelledby="home-featured-heading">
        <div class="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div class="min-w-0 space-y-3">
                <h2 id="home-featured-heading" class="home-section-heading text-2xl sm:text-3xl font-bold">
                    {$_("home-featured-title")}
                </h2>
                {#if data.featuredTrails.length > 0}
                    <p class="home-copy home-muted text-base">{$_("home-featured-description")}</p>
                {/if}
            </div>
            <Button variant="link" class="min-h-11 gap-2 px-0 font-semibold" href="/trails">{$_("home-browse-all-trails")}<ArrowRight /></Button>
        </div>
        {#if data.featuredTrails.length > 0}
            <ul class="grid min-w-0 grid-cols-1 gap-6 @2xl/public:grid-cols-2 @5xl/public:grid-cols-3" aria-label={$_("home-featured-title")}>
                {#each data.featuredTrails as featured (featured.trail.id)}
                    <li class="min-w-0"><FeaturedTrailCard {featured} /></li>
                {/each}
            </ul>
            <CoverCredits trails={data.featuredTrails.map(featured => featured.trail)} />
        {:else}
            <Empty.Root class="min-h-60 border border-solid border-border bg-muted" data-testid="home-featured-empty">
                <Empty.Media variant="icon" class="size-12 bg-accent text-accent-foreground"><Mountain class="size-6" /></Empty.Media>
                <h3 class="text-xl font-semibold">
                    {$_(data.featuredTrailsUnavailable ? "home-featured-unavailable-title" : "home-featured-empty-title")}
                </h3>
                <p class="home-copy home-muted max-w-xl" role={data.featuredTrailsUnavailable ? "status" : undefined}>
                    {$_(data.featuredTrailsUnavailable ? "home-featured-unavailable" : "home-featured-empty")}
                </p>
            </Empty.Root>
        {/if}
    </section>

    <section id="get-started" class="home-invitation relative isolate my-8 overflow-hidden rounded-xl px-6 py-8 sm:px-10 sm:py-10 lg:my-12" aria-labelledby="home-invitation-heading">
        <svg class="invitation-landscape pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 1200 320" preserveAspectRatio="xMaxYMax slice" aria-hidden="true" focusable="false">
            <circle cx="925" cy="70" r="24" class="landscape-sun" />
            <path d="M350 320 625 128 718 181 877 52 984 150 1080 91 1230 214V340H350Z" class="landscape-back" />
            <path d="m565 320 181-148 100 61 126-132 97 111 131-70v198H565Z" class="landscape-middle" />
            <path d="M550 320c153-83 223-88 339-81 110 8 177-79 311-78v179H550Z" class="landscape-front" />
            <g class="landscape-trees">
                {#each [{ x: 748, y: 217, s: .8 }, { x: 800, y: 237, s: .6 }, { x: 1093, y: 159, s: 1.1 }, { x: 1150, y: 163, s: 1.5 }, { x: 1197, y: 205, s: 1.2 }] as tree}
                    <path transform="translate({tree.x} {tree.y}) scale({tree.s})" d="M0-52-11-31h7L-17-13h10L-22 9H-3v14h6V9h19L7-13h10L4-31h7L0-52Z" />
                {/each}
            </g>
            <path d="M878 331c-21-27 84-35 72-52-8-13-55-15-22-29 21-9 58-11 60-23 2-8-13-11-8-17" class="landscape-trail" fill="none" stroke-width="9" stroke-linecap="round" />
        </svg>
        <div class="relative z-10 max-w-2xl space-y-5">
            <h2 id="home-invitation-heading" class="home-section-heading text-2xl sm:text-3xl font-bold">{$_("home-invitation-title")}</h2>
            <section id="about" aria-label={$_("about")}>
                <div class="prose home-copy home-muted max-w-xl dark:prose-invert">
                    {@html sanitizeHTML(data.about || about)}
                </div>
            </section>
            <Button variant="outline" size="lg" class="h-11 px-4 text-base font-semibold" href="/trails">{$_("publishing-browse-routes")} <ArrowRight /></Button>
        </div>
    </section>
</main>

<style>
    .homepage-content {
        color: rgba(var(--content));
    }

    .hero-contours {
        inset: 0;
        width: 100%;
        height: 100%;
        opacity: .045;
    }

    .home-heading {
        max-width: 11em;
        text-wrap: balance;
    }

    .home-section-heading {
        text-wrap: balance;
    }

    .home-copy {
        text-wrap: pretty;
    }

    .home-muted {
        color: rgba(var(--content), .68);
    }

    .home-eyebrow {
        color: var(--brand-ink);
        letter-spacing: .12em;
    }

    .home-search :global(.relative.w-full) {
        width: 100%;
        min-width: 0;
        max-width: none;
    }

    .home-invitation {
        background: var(--brand-soft);
    }

    .invitation-landscape {
        left: 30%;
        width: 70%;
        opacity: .8;
    }

    .landscape-sun {
        fill: rgb(var(--primary));
    }

    .landscape-back {
        fill: rgba(var(--content), .08);
    }

    .landscape-middle {
        fill: rgba(var(--content), .12);
    }

    .landscape-front {
        fill: rgba(var(--content), .20);
    }

    .landscape-trees {
        fill: rgba(var(--content), .26);
    }

    .landscape-trail {
        stroke: rgba(var(--primary), .86);
    }

    @media (max-width: 63.999rem) {
        .invitation-landscape {
            left: 45%;
            width: 55%;
            opacity: .35;
        }
    }

</style>
