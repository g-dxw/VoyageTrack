import {describe,expect,it} from "vitest";
import {isLoadedMapTile} from "./map_readiness";
describe("base map readiness",() => {
    it("requires a successfully loaded vector or raster tile, not engine load or metadata",() => {
        expect(isLoadedMapTile({sourceDataType:"metadata",source:{type:"vector"}})).toBe(false);
        expect(isLoadedMapTile({sourceDataType:"content",source:{type:"vector"}})).toBe(false);
        expect(isLoadedMapTile({sourceDataType:"content",source:{type:"vector"},tile:{state:"errored"}})).toBe(false);
        expect(isLoadedMapTile({sourceDataType:"content",source:{type:"geojson"},tile:{state:"loaded"}})).toBe(false);
        for(const type of ["vector","raster"]) {
            expect(isLoadedMapTile({sourceDataType:"content",source:{type},tile:{state:"loaded"}})).toBe(true);
            expect(isLoadedMapTile({source:{type},tile:{state:"loaded"}})).toBe(true);
        }
    });
});
