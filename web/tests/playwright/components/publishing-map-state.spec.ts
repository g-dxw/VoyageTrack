import {expect,test} from '../fixtures';
import {fileURLToPath} from 'node:url';
import {readFile} from 'node:fs/promises';
import {buildTrailModalFixture} from './trail-modal-fixture';

// Exercise the real wrapper, GPX adapter and browser tile request. The engine
// stub only emits MapLibre's documented callbacks after decoding that tile.
const engine = fileURLToPath(new URL('../../../src/lib/components/trail/map_with_elevation_maplibre.svelte',import.meta.url));
let bundle:string;
test.beforeAll(async () => {
    bundle=await buildTrailModalFixture(false,`
        <script>
            import ReadonlyMap from '#lib/components/publishing/readonly_map.svelte';
            import GPX from '#lib/models/gpx/gpx.ts';
            const gpx=GPX.parse('<gpx version="1.1"><wpt lat="30" lon="100"><name>Old camp</name></wpt><trk><trkseg><trkpt lat="30" lon="100"><ele>1000</ele></trkpt><trkpt lat="30.01" lon="100.01"><ele>1100</ele></trkpt></trkseg></trk></gpx>');
            let waypoints=$state(undefined);
        </script>
        <button onclick={()=>waypoints=[]}>Remove all points</button>
        <div style="height:400px"><ReadonlyMap {gpx} {waypoints} /></div>
    `,{[engine]:`
        <script>
            import {onMount} from 'svelte';
            let {trails=[],waypoints=[],onmapcreated,oninit,onmaperror}=$props();
            const listeners=new Map();
            const map={on:(type,handler)=>{if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(handler);return map;},off:(type,handler)=>{listeners.get(type)?.delete(handler);return map;},areTilesLoaded:()=>true};
            onMount(()=>{
                let disposed=false;
                onmapcreated?.(map); oninit?.(map);
                void(async()=>{
                    try{
                        const response=await fetch('/tiles/base/1/0/0.png');
                        if(!response.ok)throw new Error('tile failed');
                        const bitmap=await createImageBitmap(await response.blob());bitmap.close();
                        if(!disposed)for(const handler of listeners.get('sourcedata')||[])handler({source:{type:'raster'},tile:{state:'loaded'}});
                    }catch{if(!disposed){onmaperror?.();for(const handler of listeners.get('idle')||[])handler();}}
                })();
                return()=>{disposed=true;};
            });
        </script>
        <p data-testid="fixture-route-geometry">{trails[0]?.expand?.gpx?.toGeoJSON().features[0].geometry.coordinates.length} route points</p>
        <p data-testid="fixture-markers">{waypoints.map(point=>point.name).join(',')}</p>
    `});
});

test('keeps route geometry, reports a corrupt base tile despite idle, then retries successfully',async({page})=>{
    let requests=0;
    let release:()=>void=()=>{};
    const gate=new Promise<void>(resolve=>release=resolve);
    const validTile=await readFile(new URL('../fixtures/avatar.webp',import.meta.url));
    await page.route('http://trail-modals.test/',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><html><body></body></html>'}));
    await page.route('http://trail-modals.test/tiles/base/1/0/0.png',async route=>{
        requests++;
        if(requests===1){await gate;await route.fulfill({contentType:'image/png',body:'corrupt tile'});}
        else await route.fulfill({contentType:'image/webp',body:validTile});
    });
    await page.goto('http://trail-modals.test/');
    await page.addScriptTag({content:bundle});
    await expect(page.locator('body[data-modal-fixture-ready="true"]')).toBeAttached();
    const frame=page.getByTestId('readonly-map-frame');
    await expect(frame).toHaveAttribute('data-map-state','loading');
    await expect(frame).toHaveAttribute('aria-busy','true');
    await expect(page.getByTestId('fixture-route-geometry')).toHaveText('2 route points');
    await expect(page.getByTestId('fixture-markers')).toHaveText('Old camp');
    await page.getByRole('button',{name:'Remove all points'}).click();
    await expect(page.getByTestId('fixture-markers')).toBeEmpty();
    release();
    await expect(frame).toHaveAttribute('data-map-state','error');
    await expect(frame).toHaveAttribute('aria-busy','false');
    await expect(page.getByRole('status')).toContainText('publishing-map-load-notice');
    await expect(page.getByTestId('fixture-route-geometry')).toHaveText('2 route points');
    await page.getByRole('button',{name:'publishing-retry-map',exact:true}).click();
    await expect(frame).toHaveAttribute('data-map-state','ready');
    await expect(page.getByTestId('fixture-markers')).toBeEmpty();
    await expect(page.getByTestId('fixture-route-geometry')).toHaveText('2 route points');
    expect(requests).toBe(2);
});
