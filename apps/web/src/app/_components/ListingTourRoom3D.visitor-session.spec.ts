import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const source = readFileSync(
  join(process.cwd(), "src/app/_components/ListingTourRoom3D.tsx"),
  "utf8",
);

test("visitor furniture starts from the listing baseline without saved layout reads or writes", () => {
  assert.doesNotMatch(source, /function readSavedFurnitures/);
  assert.doesNotMatch(source, /localStorage\.getItem\(listingTourFurnitureStorageKey/);
  assert.doesNotMatch(source, /localStorage\.setItem\(listingTourFurnitureStorageKey/);
  assert.match(source, /floorPlan\?\.furnitures \?\? \[\]/);
});

test("closing an open visitor simulation restores the landlord baseline", () => {
  assert.match(source, /previousSimulationOpenRef/);
  assert.match(source, /wasOpen === true && simulationOpen === false/);
  assert.match(source, /resetFurnitureSession\("임대인이 설정한 기본 배치로 돌아왔습니다\."\)/);
});

test("visitor UI has no permanent save action and keeps an in-session reset", () => {
  assert.match(source, /experience === "owner" \? \([\s\S]*3D 도면 저장하기[\s\S]*\) : null/);
  assert.match(source, /원래 배치로 되돌리기/);
});

test("legacy listing layout is removed best-effort without affecting rendering", () => {
  assert.match(source, /localStorage\.removeItem\(listingTourFurnitureStorageKey\(listingId\)\)/);
  assert.match(source, /Legacy cleanup is best-effort/);
});
