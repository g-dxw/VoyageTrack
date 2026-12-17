<script lang="ts">
    import { _ } from "svelte-i18n";
    import Star from "@lucide/svelte/icons/star";
    import Timer from "@lucide/svelte/icons/timer";
    import Gauge from "@lucide/svelte/icons/gauge";
    import TrendingUp from "@lucide/svelte/icons/trending-up";
    import TrendingDown from "@lucide/svelte/icons/trending-down";
    import ArrowUpToLine from "@lucide/svelte/icons/arrow-up-to-line";
    import ArrowDownToLine from "@lucide/svelte/icons/arrow-down-to-line";
    import type { Trail } from "#lib/models/trail.ts";
    import type { elevationProfile } from "../cover/geometry";
    import { coverMetrics, type CoverTrack } from "../cover/track";

    let { trail, track, profile }: {
        trail: Trail; track: CoverTrack | null; profile: ReturnType<typeof elevationProfile>;
    } = $props();
    const stats = $derived(coverMetrics(trail, track));
    const metres = (value?: number | null) => value != null ? String(Math.round(value)) : "—";
    const values = $derived([
        { icon: Timer, label: $_("cover-moving-time"), value: stats.duration },
        { icon: Gauge, label: $_("cover-pace"), value: stats.pace, unit: "/km" },
        { icon: TrendingUp, label: $_("cover-ascent"), value: stats.ascent, unit: "m" },
        { icon: TrendingDown, label: $_("detail-descent"), value: metres(trail.elevation_loss || track?.descent), unit: "m" },
        { icon: ArrowUpToLine, label: $_("detail-high"), value: metres(profile?.high), unit: "m" },
        { icon: ArrowDownToLine, label: $_("detail-low"), value: metres(profile?.low), unit: "m" },
    ]);
</script>

<div class="stats tabular-nums" data-testid="detail-stats">
    <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
            <span class="label">{$_('distance')}</span>
            <p class="distance">{stats.distance}{#if stats.distance !== '—'}<small>km</small>{/if}</p>
        </div>
        {#if stats.level}
            <div class="text-right">
                <span class="label">{stats.authored ? `${$_('difficulty')} · ${$_(trail.difficulty!)}` : $_('cover-estimate')}</span>
                <div class="mt-2 flex gap-0.5 text-primary" role="img" aria-label="{stats.level} / 5">
                    {#each [1, 2, 3, 4, 5] as level}
                        <Star size={18} strokeWidth={1.8} fill={level <= stats.level ? 'currentColor' : 'none'} class={level > stats.level ? 'text-foreground/30' : ''} />
                    {/each}
                </div>
            </div>
        {/if}
    </div>
    <dl>
        {#each values as item}
            <div>
                <dt class="label flex items-center gap-1.5"><item.icon size={15} />{item.label}</dt>
                <dd>{item.value}{#if item.value !== '—' && item.unit}<small>{item.unit}</small>{/if}</dd>
            </div>
        {/each}
    </dl>
</div>

<style>
    .stats { padding: 1.55rem var(--panel-gutter); }
    .label { font-weight: 500; font-size: .8125rem; color: var(--muted-text); }
    .distance, dd { font-weight: 650; letter-spacing: -.04em; line-height: 1.1; margin-top: .35rem; }
    .distance { font-size: clamp(2.6rem, 3.7vw, 3.7rem); letter-spacing: -.055em; }
    .distance small { font-size: 1.2rem; margin-left: .45rem; }
    dl { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 1.4rem .75rem; margin-top: 1.7rem; }
    dd { font-size: clamp(1.35rem, 1.7vw, 1.65rem); }
    small { font-weight: 500; letter-spacing: 0; color: var(--muted-text); font-size: .82rem; margin-left: .22rem; }
    @media (width < 54rem) {
        .stats { padding-block: .15rem 1.35rem; }
        dl { grid-template-columns: repeat(3,minmax(0,1fr)); gap: 1rem .5rem; margin-top: 1.15rem; }
        dl > div:nth-child(2) { order: 1; }
        dl > div:nth-child(n+4) { order: 2; }
        dd { font-size: clamp(1.08rem, 4.8vw, 1.4rem); }
        .label { font-size: .75rem; }
    }
    @media (width < 23rem) {
        dt :global(svg) { display: none; }
        dd small { font-size: .68rem; }
    }
</style>
