<script lang="ts">
    import TrailViewer from "#lib/components/trail/detail/trail_viewer.svelte";
    let { data } = $props();
</script>

<TrailViewer {data} />
