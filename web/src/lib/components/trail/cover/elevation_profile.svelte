<script lang="ts">
    import { _ } from "svelte-i18n";
    import type { Sample } from "./track";
    import type { elevationProfile } from "./geometry";

    let { profile, interactive = false, sample = $bindable() }: {
        profile: NonNullable<ReturnType<typeof elevationProfile>>;
        interactive?: boolean;
        sample?: Sample;
    } = $props();
    const uid = $props.id();
    let cursor = $state<number | null>(null);
    const current = $derived(cursor === null ? undefined : profile.nearest(cursor));
    const sampleLabel = $derived(current && `${(profile.metersAt(current) / 1000).toFixed(2)} KM · ${Math.round(current[2]!)} M`);
    $effect(() => { if (interactive) sample = current; });

    function inspect(event: PointerEvent & { currentTarget: HTMLInputElement }) {
        const box = event.currentTarget.getBoundingClientRect();
        cursor = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    }
</script>

<div class="profile" class:interactive>
    <div class="profile-title">
        <span>{$_(interactive ? 'detail-elevation' : 'altitude')}</span>
        {#if sampleLabel}<strong>{sampleLabel}</strong>{/if}
        <span>{Math.round(profile.low)}–{Math.round(profile.high)} M</span>
    </div>
    <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id="rise-{uid}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="var(--cover-elevation)" stop-opacity="var(--cover-fill)"/><stop offset="1" stop-color="var(--cover-elevation)" stop-opacity=".02"/></linearGradient></defs>
        <path d={profile.fill} fill="url(#rise-{uid})" />
        <path d={profile.stroke} fill="none" stroke="var(--cover-elevation)" stroke-width="1.2" vector-effect="non-scaling-stroke" stroke-linejoin="round" />
        {#if current}
            <path d="M{profile.x(current)} 0V100" stroke="var(--cover-cursor)" stroke-width="1" vector-effect="non-scaling-stroke" />
            <circle cx={profile.x(current)} cy={profile.y(current)} r={interactive ? 5 : 7} fill="var(--cover-cursor)" />
        {/if}
    </svg>
    {#if interactive}
        <input type="range" aria-label={$_('altitude')} min="0" max="1000" value={Math.round(1000 * (cursor ?? 0))}
            aria-valuetext={sampleLabel}
            oninput={e => cursor = e.currentTarget.valueAsNumber / 1000}
            onpointermove={inspect} onpointerdown={inspect} onpointerleave={e => { if (e.pointerType === 'mouse') cursor = null; }}
            onblur={() => cursor = null} />
    {/if}
</div>

<style>
    .profile { position: relative; margin-bottom: 3cqi; }
    .profile-title { font-size: 2.45cqi; color: var(--cover-muted); font-weight: 500; display: flex; justify-content: space-between; letter-spacing: .04em; }
    .profile-title strong { color: var(--cover-highlight); }
    .profile svg { display: block; width: 100%; height: 8.7cqi; margin-top: 1.2cqi; }
    .profile input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: crosshair; pointer-events: auto; touch-action: pan-y; }
    .profile:has(input:focus-visible) { outline: 1px solid var(--cover-highlight); outline-offset: 4px; }
    .interactive {
        --gutter: clamp(1rem, 2.1cqi, 2.25rem);
        margin: 0;
        display: flex;
        flex-direction: column;
        gap: .4rem;
        height: clamp(6rem, 17%, 11rem);
        flex: none;
        padding: .85rem var(--gutter) .65rem;
        border-top: 1px solid var(--cover-grid);
    }
    .interactive .profile-title { font-size: .8125rem; letter-spacing: 0; gap: .25rem; align-items: baseline; }
    .interactive .profile-title > span:first-child { font-weight: 600; color: var(--cover-ink); }
    .interactive svg { flex: 1; min-height: 0; margin-top: 0; }
    .interactive input { left: var(--gutter); width: calc(100% - 2 * var(--gutter)); }
    @container (width < 36rem) {
        .interactive { --gutter: .9rem; height: 5.75rem; padding-block: .75rem .5rem; }
        .interactive .profile-title { font-size: .72rem; }
    }
</style>
