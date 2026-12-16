import type GPX from "#lib/models/gpx/gpx.ts";
import {
    cropRoute,
    geometry,
    insertVertex,
    measure,
    reverseLines,
    trackLines,
    updateVertex,
    type Lines,
    type Location,
    type Vertex,
} from "./route_geometry";

// Route operations remain local until the user applies them to the draft. Unchanged
// vertices are shared between revisions; a long recording isn't cloned on each drag.
export class RouteStage {
    private source?: GPX | null;
    private initial: Lines = [];
    private history = $state.raw<Lines[]>([]);
    private cursor = $state(0);
    selected = $state<Vertex>();
    lines = $derived(this.history[this.cursor]);
    route = $derived(measure(this.lines));
    changed = $derived(this.lines !== this.initial);
    canUndo = $derived(this.cursor > 0);
    canRedo = $derived(this.cursor + 1 < this.history.length);
    valid = $derived(this.route.length > 0 && this.lines.every((line) => line.length > 1));
    gpx = $derived(geometry(this.lines, this.source));
    constructor(source?: GPX | null) {
        this.source = source;
        this.initial = source ? trackLines(source) : [];
        this.history = [this.initial];
    }
    private commit(next: Lines, selected?: Vertex) {
        this.history = [...this.history.slice(Math.max(0, this.cursor - 39), this.cursor + 1), next];
        this.cursor = this.history.length - 1;
        this.selected = selected;
    }
    step(delta: -1 | 1) {
        if (!this.history[this.cursor + delta]) return;
        this.selected = undefined;
        this.cursor += delta;
    }
    insert(position: Location, at?: Vertex) {
        const next = insertVertex(this.lines, position, at);
        this.commit(next, at ?? { line: next.length - 1, index: next.at(-1)!.length - 1 });
    }
    move(at: Vertex, position: Location) {
        this.commit(updateVertex(this.lines, at, position), at);
    }
    remove() {
        if (this.selected) this.commit(updateVertex(this.lines, this.selected));
    }
    reverse() {
        this.commit(reverseLines(this.lines));
    }
    crop(from: number, to: number) {
        const next = cropRoute(this.route, from, to);
        if (next.length) this.commit(next);
    }
}
