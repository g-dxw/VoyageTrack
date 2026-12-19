<script lang="ts">
    import { onMount } from "svelte";
    import { _ } from "svelte-i18n";
    import Star from "@lucide/svelte/icons/star";
    import MapSurface from "./map_surface.svelte";
    import ElevationProfile from "./elevation_profile.svelte";
    import { elevationProfile } from "./geometry";
    import { coverByline, lookupCoverRegion, trailLocation } from "./metadata";
    import { coverMetrics, outline, type CoverTrack, type CoverTrail } from "./track";
    import "./cover.css";

    let { trail, titleAs = "div", privateProfile, thumbnail = false }: {
        trail: CoverTrail;
        titleAs?: "div" | "h2" | "h3";
        privateProfile?: string;
        thumbnail?: boolean;
    } = $props();
    let host: HTMLDivElement;
    let visible = $state(false);
    let card = $state.raw<{ key: string; track: CoverTrack | null }>();
    const basemap = $derived(trail.public === true && !thumbnail);
    const profileURL = $derived.by(() => {
        if (!trail.public) return privateProfile;
        if (!trail.id || !trail.gpx || (thumbnail && trail.polyline)) return;
        return `/api/v1/trail/${encodeURIComponent(trail.id)}/cover`;
    });
    const key = $derived(`${profileURL}/${trail.id}/${trail.gpx}`);
    const track = $derived((card?.key === key ? card.track : null) ?? outline(trail));
    const needsProfile = $derived(!!profileURL && card?.key !== key);
    const profile = $derived(track && elevationProfile(track.lines, trail.distance));
    const stats = $derived(coverMetrics(trail, track));
    const values = $derived([
        [$_("distance"), stats.distance, "KM"], [$_("cover-moving-time"), stats.duration, ""],
        [$_("cover-pace"), stats.pace, "/KM"], [$_("cover-ascent"), stats.ascent, "M"],
    ]);
    const titleSize = $derived(Math.min(6, 62 / Math.max(1, Array.from(trail.name).reduce((n,c) => n + (c.charCodeAt(0) > 255 ? 1 : .57), 0))));
    let region = $state.raw<{ key: string; label: string }>();
    const byline = $derived(coverByline(trail, region?.key === key ? region.label : ""));

    onMount(() => {
        if (!("IntersectionObserver" in window)) { visible = true; return; }
        // The card remains a normal link. Release the WebGL context when it leaves the viewport.
        const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; });
        observer.observe(host);
        return () => observer.disconnect();
    });

    $effect(() => {
        const { lat, lon } = trail;
        if (!visible || !basemap || trailLocation(trail) || region?.key === key || lat == null || lon == null ||
            !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180 || (!lat && !lon)) return;
        // Don't queue lookups for cards being scrolled past, or let an old result replace a new route.
        const current = key;
        let active = true;
        const timer = setTimeout(async () => {
            const label = await lookupCoverRegion(lat, lon);
            if (active) region = { key: current, label };
        }, 250);
        return () => { active = false; clearTimeout(timer); };
    });

    $effect(() => {
        if (!visible || !needsProfile || !profileURL) return;
        const current = key;
        const controller = new AbortController();
        fetch(profileURL, { signal: controller.signal })
            .then(r => r.ok ? r.json() : null)
            .catch(() => null)
            .then(data => {
                if (!controller.signal.aborted) card = { key: current, track: data?.lines?.length ? data : null };
            });
        return () => controller.abort();
    });

</script>

<div class="route-cover" bind:this={host} data-testid="route-cover">
    <MapSurface {track} {visible} pending={needsProfile} {basemap} />
    <div class="shade"></div>
    <div class="cover-heading">
        <div class="heading-text">
            <svelte:element this={titleAs} class="route-name" style:font-size="{Math.max(5.1, titleSize)}cqi">{trail.name}</svelte:element>
            {#if byline}<div class="byline">{byline}</div>{/if}
        </div>
        {#if stats.level}
            <div class="rating">
                <span>{stats.authored ? `${$_('difficulty')} · ${$_(trail.difficulty!)}` : $_('cover-estimate')}</span>
                <div class="stars" aria-label="{stats.level} / 5">
                    {#each [1,2,3,4,5] as level}
                        <Star size="3.15cqi" strokeWidth={1.8} fill={level <= stats.level ? 'var(--cover-route)' : 'none'} color={level <= stats.level ? 'var(--cover-route)' : 'currentColor'} />
                    {/each}
                </div>
            </div>
        {/if}
    </div>
    <div class="cover-foot">
        {#if profile}<ElevationProfile {profile} />{/if}
        <dl class="measurements">
            {#each values as [label, value, unit]}
                <div><dt>{label}</dt><dd style:font-size="{value.length > 7 ? 5.2 : 6.1}cqi">{value}{#if value !== '—'}<small>{unit}</small>{/if}</dd></div>
            {/each}
        </dl>
    </div>
</div>

<style>
    .shade { position: absolute; inset: 0; }
    .shade, .cover-heading, .cover-foot { pointer-events: none; }
    .shade { background: linear-gradient(var(--cover-paper), color-mix(in srgb, var(--cover-paper) 79%, transparent) 8%,
        transparent 24% 64%, color-mix(in srgb, var(--cover-paper) 71%, transparent) 73%, var(--cover-paper) 83%); }
    .cover-heading, .cover-foot { position: absolute; inset-inline: 6.5%; }
    .cover-heading { top: 6%; display: flex; align-items: flex-start; justify-content: space-between; gap: 2cqi; }
    .heading-text { min-width: 0; }
    .route-name { font-weight: 750; letter-spacing: -.035em; overflow-wrap: anywhere; line-height: 1.07; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
    .byline { font-size: 2.95cqi; line-height: 1.25; word-spacing: .18em; color: var(--cover-byline); font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .byline::before { content: ''; display: block; background: var(--cover-route); width: 10.5cqi; height: .53cqi; margin: 1.15cqi 0; }
    .rating { flex: none; color: var(--cover-muted); font-size: 2.3cqi; font-weight: 600; margin-top: 1.9cqi; }
    .stars { display: flex; gap: .43cqi; margin-top: .8cqi; }
    .cover-foot { bottom: 6.5cqi; }
    .measurements dt { font-size: 2.45cqi; color: var(--cover-muted); font-weight: 500; }
    .measurements { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); padding-top: 2.5cqi; border-top: 1px solid var(--cover-grid); }
    .measurements > div + div { border-left: 1px solid var(--cover-grid); padding-left: 1.65cqi; }
    .measurements dd { display: flex; align-items: baseline; white-space: nowrap; width: 130%; font-weight: 700; letter-spacing: -.045em; transform: scaleX(.77); transform-origin: left; margin-top: .55cqi; }
    .measurements small { font-size: 2.8cqi; color: var(--cover-muted); padding-left: .45cqi; letter-spacing: 0; }
</style>
