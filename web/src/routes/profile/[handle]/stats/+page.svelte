<script lang="ts">
    import { page } from "$app/state";
    import Calendar from "#lib/components/base/calendar.svelte";
    import DateRangeModal from "#lib/components/base/date_range_modal.svelte";
    import type { SelectItem } from "#lib/components/base/select.svelte";
    import * as Card from "#lib/components/ui/card/index.ts";
    import * as Empty from "#lib/components/ui/empty/index.ts";
    import * as DropdownMenu from "#lib/components/ui/dropdown-menu/index.ts";
    import * as NativeSelect from "#lib/components/ui/native-select/index.ts";
    import { Button } from "#lib/components/ui/button/index.ts";
    import { Label } from "#lib/components/ui/label/index.ts";
    import CalendarIcon from "@lucide/svelte/icons/calendar-days";
    import Adjust from "@lucide/svelte/icons/sliders-horizontal";
    import Activity from "@lucide/svelte/icons/activity";
    import Distance from "@lucide/svelte/icons/move-horizontal";
    import Clock from "@lucide/svelte/icons/clock";
    import Speed from "@lucide/svelte/icons/gauge";
    import Up from "@lucide/svelte/icons/trending-up";
    import Down from "@lucide/svelte/icons/trending-down";
    import SummitLogTable from "#lib/components/summit_log/summit_log_table.svelte";
    import TrailCategoryFilter from "#lib/components/trail/trail_category_filter.svelte";
    import type { StatisticActivity } from "#lib/models/statistic_activity.ts";
    import type { SummitLogFilter } from "#lib/models/summit_log.ts";
    import { categories } from "#lib/stores/category_store.ts";
    import { profile_stats_index } from "#lib/stores/profile_store.ts";
    import { show_toast } from "#lib/stores/toast_store.svelte.ts";
    import { currentUser } from "#lib/stores/user_store.ts";
    import {
        displayCategoryIcon,
        displayCategoryName,
        displaySubcategoryLabel,
        displayTrailCategoryBadgeIcon,
        displayTrailCategoryIcon,
        displayTrailCategoryLabel,
        trailCategoryKey,
    } from "#lib/util/category_util.ts";
    import {
        formatDistance,
        formatElevation,
        formatSpeed,
        formatTimeHHMM,
    } from "#lib/util/format_util.ts";
    import {
        calendarMonthForDateRange,
        dateInputValue,
        datePeriodRange,
        datePeriodPresetForRange,
        monthDateRange,
        parseDateValue,
        type DatePeriodPreset,
    } from "#lib/util/date_util.ts";
    import {
        activityChartBucketKey,
        activityChartBuckets,
        activityChartDataUnit,
        activityChartTickUnit,
        dateAxisValue,
        millisecondsPerDay,
        type ActivityChartBucket,
        type ActivityChartTimeUnit,
    } from "#lib/util/activity_chart_util.ts";
    import Bar from "#lib/vendor/svelte-chartjs/bar.svelte";
    import Pie from "#lib/vendor/svelte-chartjs/pie.svelte";
    import {
        ArcElement,
        BarElement,
        CategoryScale,
        Chart as ChartJS,
        Legend,
        LinearScale,
        Title,
        Tooltip,
        type ChartDataset,
    } from "chart.js";
    import { untrack } from "svelte";
    import { _, locale } from "svelte-i18n";

    let { data } = $props();

    ChartJS.register(
        Title,
        Tooltip,
        Legend,
        ArcElement,
        CategoryScale,
        LinearScale,
        BarElement,
    );

    function copyFilter(source: SummitLogFilter): SummitLogFilter {
        return {
            ...source,
            category: [...source.category],
            subcategory: [...(source.subcategory ?? [])],
        };
    }

    function filtersEqual(a: SummitLogFilter, b: SummitLogFilter): boolean {
        return (
            a.startDate === b.startDate &&
            a.endDate === b.endDate &&
            a.trail === b.trail &&
            a.category.length === b.category.length &&
            a.category.every((value, index) => value === b.category[index]) &&
            (a.subcategory ?? []).length === (b.subcategory ?? []).length &&
            (a.subcategory ?? []).every(
                (value, index) => value === (b.subcategory ?? [])[index],
            )
        );
    }

    const initialFilter: SummitLogFilter = untrack(() =>
        copyFilter(data.filter),
    );
    type PeriodMode = DatePeriodPreset | "custom";
    const initialPeriodMode: PeriodMode =
        datePeriodPresetForRange(
            initialFilter.startDate,
            initialFilter.endDate,
        ) ?? "custom";
    const initialCalendarRange =
        initialFilter.startDate && initialFilter.endDate
            ? calendarMonthForDateRange(
                  initialFilter.startDate,
                  initialFilter.endDate,
              )
            : monthDateRange(new Date());

    let activities: StatisticActivity[] = $state(untrack(() => data.activities));
    const filter: SummitLogFilter = $state(initialFilter);
    let periodMode = $state<PeriodMode>(initialPeriodMode);
    let appliedPeriodMode = $state<PeriodMode>(initialPeriodMode);
    let calendarRange = $state(initialCalendarRange);
    let periodRangeModal: DateRangeModal;

    // Request-coordination guards, deliberately plain/non-reactive. Effects
    // read and update them as generation snapshots; turning them into $state
    // would make those bookkeeping writes dependencies and introduce cycles.
    let displayedViewerId = untrack(() => data.viewerId);
    let displayedHandle = untrack(() => data.handle);
    let activityRequestVersion = 0;

    // Clear immediately when auth changes (including in another tab) and
    // invalidate any request that may still return data from the old session.
    $effect(() => {
        if ($currentUser === undefined) {
            return;
        }

        const viewerId = $currentUser?.id ?? null;
        if (viewerId !== displayedViewerId) {
            activityRequestVersion += 1;
            activities = [];
        }
    });

    // Apply new load data only when the viewer or profile changed. Other
    // refreshAll calls must not discard the user's local filters.
    $effect(() => {
        const nextViewerId = data.viewerId;
        const nextHandle = data.handle;
        const nextFilter = copyFilter(data.filter);
        const currentViewerId =
            $currentUser === undefined ? undefined : ($currentUser?.id ?? null);

        // A load that started under another auth identity must never restore
        // its activities after login or logout, even when requests overlap.
        if (
            currentViewerId !== undefined &&
            nextViewerId !== currentViewerId
        ) {
            activityRequestVersion += 1;
            activities = [];
            return;
        }

        if (
            nextViewerId === displayedViewerId &&
            nextHandle === displayedHandle
        ) {
            const currentFilter = untrack(() => copyFilter(filter));
            if (filtersEqual(currentFilter, nextFilter)) {
                activityRequestVersion += 1;
                activities = data.activities;
            } else {
                untrack(() => void loadActivities());
            }
            return;
        }

        const nextPeriodMode: PeriodMode =
            datePeriodPresetForRange(
                nextFilter.startDate,
                nextFilter.endDate,
            ) ?? "custom";

        displayedViewerId = nextViewerId;
        displayedHandle = nextHandle;
        activityRequestVersion += 1;
        activities = data.activities;
        filter.startDate = nextFilter.startDate;
        filter.endDate = nextFilter.endDate;
        filter.category = nextFilter.category;
        filter.subcategory = nextFilter.subcategory;
        filter.trail = nextFilter.trail;
        periodMode = nextPeriodMode;
        appliedPeriodMode = nextPeriodMode;
        calendarRange =
            nextFilter.startDate && nextFilter.endDate
                ? calendarMonthForDateRange(
                      nextFilter.startDate,
                      nextFilter.endDate,
                  )
                : monthDateRange(new Date());
    });

    const periodSelectItems: SelectItem[] = $derived([
        { text: $_("current-month"), value: "current_month" },
        { text: $_("current-quarter"), value: "current_quarter" },
        { text: $_("current-year"), value: "current_year" },
        { text: $_("last-12-months"), value: "last_12_months" },
        { text: $_("custom"), value: "custom" },
    ]);

    const barChartSelectItems: SelectItem[] = $derived([
        {
            text: $_("distance"),
            value: "distance",
        },
        {
            text: $_("duration"),
            value: "duration",
        },
        {
            text: $_("elevation-gain"),
            value: "elevation_gain",
        },
        {
            text: $_("elevation-loss"),
            value: "elevation_loss",
        },
    ]);

    type ActivityChartMode = "bar" | "stacked_bar" | "cumulated_line";
    const activityChartModeItems: SelectItem[] = [
        { text: "chart-bar", value: "bar" },
        { text: "chart-stacked-bar", value: "stacked_bar" },
        { text: "chart-cumulated-line", value: "cumulated_line" },
    ];

    let barChartSelectedValue = $state("distance");
    let activityChartModes = $state<SelectItem[]>([
        activityChartModeItems[1],
    ]);
    let activityBarMode = $derived<ActivityChartMode | "none">(
        activityChartModes.some((item) => item.value === "stacked_bar")
            ? "stacked_bar"
            : activityChartModes.some((item) => item.value === "bar")
              ? "bar"
              : "none",
    );
    let showCumulativeLine = $derived(
        activityChartModes.some((item) => item.value === "cumulated_line"),
    );

    const categoryColors = [
        "#fb8500",
        "#ffb703",
        "#06d6a0",
        "#219ebc",
        "#8ecae6",
        "#ffafcc",
    ];
    const maxCategoryChartItems = categoryColors.length;

    const conversionFactors = {
        distance: 0.621371,
        elevation_gain: 3.28084,
        elevation_loss: 3.28084,
    };

    function groupedCategoryChartItems(includeSubcategories: boolean) {
        const grouped = new Map<
            string,
            {
                label: string;
                categoryLabel: string;
                subcategoryLabel: string;
                value: number;
                icon: string;
                badgeIcon: string;
                activityKeys: Set<string>;
            }
        >();

        for (const activity of activities) {
            const trail = activity.expand?.trail;
            const category =
                trail?.expand?.category ??
                $categories.find((item) => item.id === trail?.category);
            const activityLabel =
                displayTrailCategoryLabel(activity.expand?.trail, $locale) || "-";
            const activityKey = trailCategoryKey(trail);
            const categoryLabel = displayCategoryName(category, $locale) || "-";
            const subcategoryLabel = includeSubcategories
                ? displaySubcategoryLabel(
                      trail?.expand?.subcategory,
                      $locale,
                  )
                : "";
            const label = includeSubcategories
                ? activityLabel
                : categoryLabel;
            const key = includeSubcategories
                ? `${category?.id ?? trail?.category ?? "-"}:${trail?.expand?.subcategory?.id ?? trail?.subcategory ?? "-"}`
                : category?.id ?? trail?.category ?? "-";
            const item = grouped.get(key);
            if (item) {
                item.value += 1;
                item.activityKeys.add(activityKey);
            } else {
                grouped.set(key, {
                    label,
                    categoryLabel,
                    subcategoryLabel,
                    value: 1,
                    icon: includeSubcategories
                        ? displayTrailCategoryIcon(trail)
                        : displayCategoryIcon(category),
                    badgeIcon: includeSubcategories
                        ? displayTrailCategoryBadgeIcon(trail)
                        : "",
                    activityKeys: new Set([activityKey]),
                });
            }
        }

        return [...grouped.values()].sort((a, b) =>
            a.label.localeCompare(b.label, $locale ?? undefined),
        );
    }

    let categoryChartItems = $derived.by(() => {
        const detailedItems = groupedCategoryChartItems(true);
        let visibleItems = detailedItems;

        if (detailedItems.length > maxCategoryChartItems) {
            const categoryItems = groupedCategoryChartItems(false);
            visibleItems = categoryItems;

            if (categoryItems.length > maxCategoryChartItems) {
                const rankedItems = [...categoryItems].sort(
                    (a, b) =>
                        b.value - a.value ||
                        a.label.localeCompare(b.label, $locale ?? undefined),
                );
                const remainingItems = rankedItems.slice(
                    maxCategoryChartItems - 1,
                );

                visibleItems = [
                    ...rankedItems
                        .slice(0, maxCategoryChartItems - 1)
                        .sort((a, b) =>
                            a.label.localeCompare(
                                b.label,
                                $locale ?? undefined,
                            ),
                        ),
                    {
                        label: `${$_("Other")} (+${remainingItems.length})`,
                        categoryLabel: `${$_("Other")} (+${remainingItems.length})`,
                        subcategoryLabel: "",
                        value: remainingItems.reduce(
                            (sum, item) => sum + item.value,
                            0,
                        ),
                        icon: "fa-ellipsis",
                        badgeIcon: "",
                        activityKeys: new Set(
                            remainingItems.flatMap((item) => [
                                ...item.activityKeys,
                            ]),
                        ),
                    },
                ];
            }
        }

        return visibleItems.map((item, index) => ({
            ...item,
            activityKeys: [...item.activityKeys],
            color: categoryColors[index],
        }));
    });

    let categoryLabels = $derived(categoryChartItems.map((item) => item.label));
    let categoryValues = $derived(categoryChartItems.map((item) => item.value));
    let legendShowsSubcategories = $derived(
        categoryChartItems.some((item) => item.subcategoryLabel),
    );
    let activityCategoryColorMap = $derived(
        Object.fromEntries(
            categoryChartItems.flatMap((item) =>
                item.activityKeys.map((key) => [key, item.color]),
            ),
        ),
    );
    let categoryChartData = $derived({
        labels: categoryLabels,
        datasets: [
            {
                data: categoryValues,
                backgroundColor: categoryChartItems.map((item) => item.color),
                borderWidth: 0,
                hoverBorderWidth: 0,
            },
        ],
    });

    function barChartUnit() {
        const unit = page.data.settings?.unit ?? "metric";

        switch (barChartSelectedValue) {
            case "duration":
                return "h";
            case "elevation_gain":
            case "elevation_loss":
                return unit == "metric" ? "m" : "ft";
            case "distance":
                return unit == "metric" ? "km" : "mi";
        }
    }

    function barChartValue(activity: StatisticActivity) {
        let value = activity[
            barChartSelectedValue as
                | "distance"
                | "duration"
                | "elevation_gain"
                | "elevation_loss"
        ] ?? 0;

        if (barChartSelectedValue === "distance") {
            value /= 1000;
        } else if (barChartSelectedValue === "duration") {
            value /= 60 * 60;
        }

        if (page.data.settings?.unit !== "metric") {
            if (barChartSelectedValue === "distance") {
                value *= conversionFactors.distance;
            } else if (barChartSelectedValue === "elevation_gain") {
                value *= conversionFactors.elevation_gain;
            } else if (barChartSelectedValue === "elevation_loss") {
                value *= conversionFactors.elevation_loss;
            }
        }

        return value;
    }

    function formatDateLabel(value: string) {
        return new Date(value).toLocaleDateString($locale ?? undefined, {
            month: "2-digit",
            day: "2-digit",
            year: "numeric",
            timeZone: "UTC",
        });
    }

    function formatActivityChartDate(
        value: number,
        unit: ActivityChartTimeUnit,
        detailed = false,
    ) {
        const date = new Date(Math.round(value) * millisecondsPerDay);
        if (unit === "day") {
            return date.toLocaleDateString($locale ?? undefined, {
                month: "2-digit",
                day: "2-digit",
                year: detailed ? "numeric" : undefined,
                timeZone: "UTC",
            });
        }
        if (unit === "month") {
            return date.toLocaleDateString($locale ?? undefined, {
                month: detailed ? "long" : "short",
                year: detailed ? "numeric" : undefined,
                timeZone: "UTC",
            });
        }

        const year = date.getUTCFullYear();
        if (unit === "quarter") {
            return $_("activity-chart-quarter", {
                values: { quarter: Math.floor(date.getUTCMonth() / 3) + 1, year },
            });
        }
        return String(year);
    }

    type ActivityChartPeriod = {
        start: string;
        end: string;
        dataUnit: ActivityChartTimeUnit;
        tickUnit: ActivityChartTimeUnit;
        dataBuckets: ActivityChartBucket[];
        axisTicks: ActivityChartBucket[];
    };

    let activityChartPeriod = $derived.by((): ActivityChartPeriod => {
        const start = filter.startDate;
        const end = filter.endDate;
        if (!start || !end) {
            return {
                start: "",
                end: "",
                dataUnit: "day",
                tickUnit: "day",
                dataBuckets: [],
                axisTicks: [],
            };
        }

        const dataUnit = activityChartDataUnit(start, end);
        const tickUnit = activityChartTickUnit(start, end);
        return {
            start,
            end,
            dataUnit,
            tickUnit,
            dataBuckets: activityChartBuckets(start, end, dataUnit),
            axisTicks: activityChartBuckets(start, end, tickUnit),
        };
    });

    let activityChartDateAxisRange = $derived.by(() => {
        if (!activityChartPeriod.start || !activityChartPeriod.end) {
            return { min: undefined, max: undefined };
        }

        const min = dateAxisValue(activityChartPeriod.start);
        const max = dateAxisValue(activityChartPeriod.end);
        return min === max
            ? { min: min - 0.49, max: max + 0.49 }
            : { min, max };
    });

    let activityChartSeries = $derived.by(() => {
        const buckets = activityChartPeriod.dataBuckets;
        const bucketIndexByKey = new Map(
            buckets.map((bucket, index) => [bucket.key, index]),
        );
        const itemIndexByActivityKey = new Map<string, number>();
        const valuesByItem = categoryChartItems.map(
            () => buckets.map(() => 0),
        );

        categoryChartItems.forEach((item, index) => {
            item.activityKeys.forEach((key) =>
                itemIndexByActivityKey.set(key, index),
            );
        });

        for (const activity of activities) {
            const itemIndex = itemIndexByActivityKey.get(
                trailCategoryKey(activity.expand?.trail),
            );
            if (itemIndex === undefined) {
                continue;
            }

            const activityDate = dateInputValue(parseDateValue(activity.date));
            const bucketKey = activityChartBucketKey(
                activityDate,
                activityChartPeriod.dataUnit,
            );
            const bucketIndex = bucketIndexByKey.get(bucketKey);
            if (bucketIndex === undefined) {
                continue;
            }
            valuesByItem[itemIndex][bucketIndex] += barChartValue(activity);
        }

        return {
            labels: buckets.map((bucket) => String(bucket.position)),
            valuesByItem,
            totalValues: buckets.map((_, bucketIndex) =>
                valuesByItem.reduce(
                    (sum, values) => sum + values[bucketIndex],
                    0,
                ),
            ),
        };
    });

    let activityChartData = $derived.by(() => {
        const datasets: ChartDataset<"bar" | "line", number[]>[] = [];

        if (activityBarMode === "bar") {
            datasets.push({
                type: "bar",
                label: barChartSelectItems.find(
                    (item) => item.value === barChartSelectedValue,
                )?.text,
                data: activityChartSeries.totalValues,
                backgroundColor: "#3388ff",
                borderRadius: 4,
                borderSkipped: false,
                maxBarThickness: 32,
                order: 1,
                yAxisID: "y",
            });
        } else if (activityBarMode === "stacked_bar") {
            categoryChartItems.forEach((item, index) => {
                datasets.push({
                    type: "bar",
                    label: item.label,
                    data: activityChartSeries.valuesByItem[index],
                    backgroundColor: item.color,
                    borderRadius: 4,
                    borderSkipped: false,
                    maxBarThickness: 32,
                    stack: "activities",
                    order: 1,
                    yAxisID: "y",
                });
            });
        }

        let cumulativeValue = 0;
        if (showCumulativeLine) {
            datasets.push({
                type: "line",
                label: $_("cumulative"),
                data: activityChartSeries.totalValues.map((value) => {
                    cumulativeValue += value;
                    return cumulativeValue;
                }),
                borderColor: "#ef476f",
                backgroundColor: "#ef476f",
                borderWidth: 3,
                fill: false,
                tension: 0.25,
                pointRadius: 0,
                pointHoverRadius: 0,
                order: 0,
                yAxisID: "cumulative",
            });
        }

        return {
            labels: activityChartSeries.labels,
            datasets,
        };
    });

    let totalDistance = $derived(
        activities.reduce((sum, activity) => sum + (activity.distance ?? 0), 0),
    );

    let totalDuration = $derived(
        activities.reduce((sum, activity) => sum + (activity.duration ?? 0), 0),
    );

    let totalElevationGain = $derived(
        activities.reduce(
            (sum, activity) => sum + (activity.elevation_gain ?? 0),
            0,
        ),
    );

    let totalElevationLoss = $derived(
        activities.reduce(
            (sum, activity) => sum + (activity.elevation_loss ?? 0),
            0,
        ),
    );

    let averageSpeed = $derived(
        totalDuration > 0
            ? activities.reduce(
                  (sum, activity) =>
                      sum +
                      (activity.distance && activity.duration
                          ? activity.distance
                          : 0),
                  0,
              ) / totalDuration
            : undefined,
    );

    function handlePeriodChange(value: PeriodMode) {
        if (value === "custom") {
            periodMode = appliedPeriodMode;
            periodRangeModal.openModal();
            return;
        }

        periodMode = value;
        appliedPeriodMode = value;
        const today = new Date();
        const range = datePeriodRange(value, today);
        filter.startDate = range.start;
        filter.endDate = range.end;
        calendarRange = calendarMonthForDateRange(
            range.start,
            range.end,
            today,
        );
        loadActivities();
    }

    function handleActivityChartModesChange(
        value: SelectItem[],
        changedItem?: SelectItem,
    ) {
        let nextValue = [...value];
        const changedMode = changedItem?.value as ActivityChartMode | undefined;

        if (
            (changedMode === "bar" || changedMode === "stacked_bar") &&
            nextValue.some((item) => item.value === changedMode)
        ) {
            const otherBarMode =
                changedMode === "bar" ? "stacked_bar" : "bar";
            nextValue = nextValue.filter(
                (item) => item.value !== otherBarMode,
            );
        }

        if (!nextValue.length && changedItem) {
            nextValue = [changedItem];
        }

        activityChartModes = nextValue;
    }

    function handleCustomPeriodApply(range: {
        start: string;
        end: string;
    }) {
        filter.startDate = range.start;
        filter.endDate = range.end;
        calendarRange = calendarMonthForDateRange(range.start, range.end);
        periodMode = "custom";
        appliedPeriodMode = "custom";
        loadActivities();
    }

    function resolvedPeriodLabel() {
        if (!filter.startDate || !filter.endDate) {
            return "–";
        }

        return `${formatDateLabel(filter.startDate)} – ${formatDateLabel(filter.endDate)}`;
    }

    function handleCalendarMonthChange(range: { start: string; end: string }) {
        calendarRange = range;
    }

    function showLoadError() {
        show_toast({
            icon: "close",
            text: $_("error-loading-stats"),
            type: "error",
        });
    }

    async function loadActivities() {
        const requestVersion = ++activityRequestVersion;
        const handle = page.params.handle!;
        const viewerId = $currentUser?.id ?? null;
        const requestFilter = copyFilter(filter);

        if (handle !== displayedHandle || viewerId !== displayedViewerId) {
            return;
        }

        try {
            const nextActivities = await profile_stats_index(
                handle,
                requestFilter,
            );
            const currentViewerId = $currentUser?.id ?? null;
            if (
                requestVersion === activityRequestVersion &&
                handle === page.params.handle &&
                handle === displayedHandle &&
                viewerId === currentViewerId &&
                viewerId === displayedViewerId
            ) {
                activities = nextActivities;
            }
        } catch (e) {
            if (
                requestVersion === activityRequestVersion &&
                handle === page.params.handle &&
                viewerId === ($currentUser?.id ?? null)
            ) {
                showLoadError();
            }
        }
    }

    const metrics = $derived([
        {
            label: $_("activity", { values: { n: 2 } }),
            value: activities.length,
            icon: Activity,
            testId: "statistics-activity-count",
        },
        { label: $_("distance"), value: formatDistance(totalDistance), icon: Distance },
        { label: $_("duration"), value: formatTimeHHMM(totalDuration), icon: Clock },
        { label: $_("average-speed"), value: formatSpeed(averageSpeed, 1), icon: Speed },
        { label: $_("elevation-gain"), value: formatElevation(totalElevationGain), icon: Up },
        { label: $_("elevation-loss"), value: formatElevation(totalElevationLoss), icon: Down },
    ]);
</script>

<Card.Root class="overflow-visible">
    <Card.Content class="grid min-w-0 gap-4 lg:grid-cols-2">
        <div class="min-w-0"><TrailCategoryFilter categories={$categories} {filter} onupdate={loadActivities} /></div>
        <div class="flex flex-wrap items-end gap-2">
            <div class="grid min-w-32 flex-1 gap-2">
                <Label for="statistics-period">{$_("period")}</Label>
                <NativeSelect.Root
                    id="statistics-period"
                    name="statistics-period"
                    class="w-full"
                    value={periodMode}
                    onchange={(event) => {
                        handlePeriodChange(event.currentTarget.value as PeriodMode);
                        event.currentTarget.value = periodMode;
                    }}
                >
                    {#each periodSelectItems as item}<NativeSelect.Option value={item.value}>
                            {item.text}
                        </NativeSelect.Option>{/each}
                </NativeSelect.Root>
            </div>
            <Button
                variant="outline"
                class="h-auto whitespace-normal"
                aria-label={$_("date-selection")}
                title={$_("date-selection")}
                onclick={() => periodRangeModal.openModal()}
            >
                <CalendarIcon />{resolvedPeriodLabel()}
            </Button>
        </div>
    </Card.Content>
</Card.Root>

<div class="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
    {#each metrics as metric}
        <Card.Root class="min-w-0">
            <Card.Content class="space-y-2">
                <p class="flex items-center gap-2 text-sm text-muted-foreground">
                    <metric.icon class="size-4 shrink-0 text-accent-foreground" />{metric.label}
                </p>
                <p class="text-2xl font-semibold tabular-nums wrap-anywhere" data-testid={metric.testId}>{metric.value}</p>
            </Card.Content>
        </Card.Root>
    {/each}
</div>

<div class="grid min-w-0 gap-5 xl:grid-cols-[18rem_minmax(0,1fr)_16rem]">
    <Card.Root class="min-w-0">
        <Card.Content class="mx-auto w-full max-w-sm">
            <Calendar
                month={calendarRange.start}
                minMonth={filter.startDate}
                maxMonth={filter.endDate}
                {activities}
                colorMap={activityCategoryColorMap}
                onmonthchange={handleCalendarMonthChange}
            ></Calendar>
        </Card.Content>
    </Card.Root>
    <Card.Root class="min-w-0 xl:order-3">
        <Card.Header><h2 class="text-base font-semibold">{$_("categories")}</h2></Card.Header>
        {#if categoryChartItems.length}
            <Card.Content>
                <div class="mx-auto max-w-56">
                    <Pie
                        data={categoryChartData}
                        options={{
                            responsive: true,
                            plugins: {
                                legend: {
                                    display: false,
                                },
                            },
                        }}
                    />
                </div>
                <ul class="mt-4 flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm text-muted-foreground">
                    {#each categoryChartItems as item}
                        <li class="flex items-center gap-2">
                            <span class="relative inline-flex w-5 shrink-0 justify-center" style="color: {item.color}">
                                <i class="fa {item.icon}" aria-hidden="true"></i>
                                {#if item.badgeIcon}
                                    <i class="fa {item.badgeIcon} absolute -right-0.5 -top-1 text-[8px]" aria-hidden="true"
                                    ></i>
                                {/if}
                            </span>
                            {#if legendShowsSubcategories}
                                <span>
                                    <span class="text-content">
                                        {item.categoryLabel}
                                    </span>
                                    {#if item.subcategoryLabel}
                                        / {item.subcategoryLabel}
                                    {/if}
                                </span>
                            {:else}
                                <span>{item.label}</span>
                            {/if}
                        </li>
                    {/each}
                </ul>
            </Card.Content>
        {:else}
            <Empty.Root><Empty.Description>{$_("personal-empty-period")}</Empty.Description></Empty.Root>
        {/if}
    </Card.Root>
    <Card.Root class="min-w-0">
        <Card.Header class="flex items-center justify-between gap-2">
            <h2 class="text-base font-semibold">{$_("activity", { values: { n: 1 } })}</h2>
            <DropdownMenu.Root>
                <DropdownMenu.Trigger>
                    {#snippet child({ props })}
                        <Button
                            {...props}
                            variant="outline"
                            size="icon"
                            aria-label={`${$_("activity", { values: { n: 1 } })} ${$_("settings")}`}
                        >
                            <Adjust />
                        </Button>
                    {/snippet}
                </DropdownMenu.Trigger>
                <DropdownMenu.Content align="end" class="w-56">
                    <DropdownMenu.Label>{$_("display")}</DropdownMenu.Label>
                    {#each activityChartModeItems as item}
                        {@const enabled = activityChartModes.some((mode) => mode.value === item.value)}
                        <DropdownMenu.CheckboxItem
                            class="min-h-10"
                            checked={enabled}
                            disabled={enabled && activityChartModes.length === 1}
                            onCheckedChange={(checked) =>
                                handleActivityChartModesChange(
                                    checked
                                        ? [...activityChartModes, item]
                                        : activityChartModes.filter((mode) => mode.value !== item.value),
                                    item
                                )}
                        >
                            {$_(item.text)}
                        </DropdownMenu.CheckboxItem>
                    {/each}
                    <DropdownMenu.Separator />
                    <DropdownMenu.RadioGroup bind:value={barChartSelectedValue}>
                        {#each barChartSelectItems as option}
                            <DropdownMenu.RadioItem class="min-h-10" value={option.value}>
                                {option.text}
                            </DropdownMenu.RadioItem>
                        {/each}
                    </DropdownMenu.RadioGroup>
                </DropdownMenu.Content>
            </DropdownMenu.Root>
        </Card.Header>
        <Card.Content class="flex min-w-0 flex-1">
            {#if !activities.length}
                <Empty.Root class="min-h-48">
                    <Empty.Description>{$_("personal-empty-period")}</Empty.Description>
                </Empty.Root>
            {:else}
                <div class="relative min-h-56 min-w-0 flex-1">
                    <Bar
                        class="absolute inset-0 h-full w-full"
                        data={activityChartData}
                        options={{
                            maintainAspectRatio: false,
                            interaction: {
                                mode: "index",
                                intersect: false,
                            },
                            plugins: {
                                legend: {
                                    display: false,
                                },
                                tooltip: {
                                    callbacks: {
                                        title: (items) => {
                                            const value = items[0]?.parsed.x;
                                            return typeof value === "number"
                                                ? formatActivityChartDate(value, activityChartPeriod.dataUnit, true)
                                                : "";
                                        },
                                        label: (item) => `${item.dataset.label}: ${item.formattedValue} ${barChartUnit()}`,
                                    },
                                },
                            },
                            scales: {
                                x: {
                                    type: "linear",
                                    stacked: activityBarMode === "stacked_bar",
                                    min: activityChartDateAxisRange.min,
                                    max: activityChartDateAxisRange.max,
                                    afterBuildTicks: (axis) => {
                                        axis.ticks = activityChartPeriod.axisTicks.map((bucket) => ({
                                            value: bucket.position,
                                        }));
                                    },
                                    ticks: {
                                        minRotation: 0,
                                        maxRotation: 0,
                                        callback: (value) =>
                                            formatActivityChartDate(Number(value), activityChartPeriod.tickUnit),
                                    },
                                },
                                y: {
                                    display: activityBarMode !== "none",
                                    stacked: activityBarMode === "stacked_bar",
                                    beginAtZero: true,
                                    ticks: {
                                        callback: (value) => value + " " + barChartUnit(),
                                    },
                                },
                                cumulative: {
                                    display: showCumulativeLine && activityBarMode === "none",
                                    position: "left",
                                    beginAtZero: true,
                                    grid: {
                                        drawOnChartArea: false,
                                    },
                                    ticks: {
                                        callback: (value) => value + " " + barChartUnit(),
                                    },
                                },
                            },
                        }}
                    ></Bar>
                </div>
            {/if}
        </Card.Content>
    </Card.Root>
</div>

{#if activities.length}
    <Card.Root>
        <Card.Header><h2 class="text-base font-semibold">{$_("all-activities")}</h2></Card.Header>
        <Card.Content class="overflow-x-auto [&_th]:whitespace-nowrap">
            <SummitLogTable
                summitLogs={activities}
                handle={page.params.handle!}
                showCategory
                showTrail
                showRoute
                compactElevationHeaders
                categoryColorMap={activityCategoryColorMap}
            ></SummitLogTable>
        </Card.Content>
    </Card.Root>
{/if}

<DateRangeModal bind:this={periodRangeModal} start={filter.startDate} end={filter.endDate} onapply={handleCustomPeriodApply}
></DateRangeModal>
