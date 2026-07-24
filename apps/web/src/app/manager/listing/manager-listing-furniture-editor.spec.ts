import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const route = readFileSync(join(__dirname, "[listingId]/furniture/page.tsx"), "utf8");
const editor = readFileSync(join(__dirname, "[listingId]/furniture/ManagerListingFurnitureEditor.tsx"), "utf8");
const css = readFileSync(join(__dirname, "[listingId]/furniture/ManagerListingFurnitureEditor.module.css"), "utf8");

test("manager furniture route enforces landlord ownership and available status", () => {
  assert.match(route, /requireUser\("LANDLORD"\)/);
  assert.match(route, /\/trade\/listings\?mine=1/);
  assert.match(route, /candidate\.ownerId === user\.userId/);
  assert.match(route, /candidate\.status === "노출중"/);
  assert.match(route, /notFound\(\)/);
});

test("editor starts in furniture mode and saves the public listing baseline", () => {
  assert.match(editor, /experience="owner"/);
  assert.match(editor, /initialSimulationMode="furniture"/);
  assert.match(editor, /updateManagerListingFurniture/);
  assert.match(editor, /ownerSaveRequestRef/);
  assert.match(editor, /공개 기본 배치 저장/);
  assert.match(editor, /furnitureSaved=1/);
});

test("editor styles only use shared color tokens", () => {
  assert.match(css, /var\(--primary\)/);
  assert.doesNotMatch(css, /#[\da-f]{3,8}/i);
});
