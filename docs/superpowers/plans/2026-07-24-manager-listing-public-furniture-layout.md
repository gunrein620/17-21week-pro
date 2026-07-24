# Manager Listing Public Furniture Layout Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a landlord edit an available listing's public 3D furniture baseline while keeping every visitor rearrangement in memory only until the current 3D session closes.

**Architecture:** Reuse `ListingTourRoom3D` in a new authenticated manager route and save only the listing's updated `floorPlan.furnitures` through the existing owner-checked trade PATCH endpoint. Public detail and splat viewers initialize from server furniture, never persist visitor layouts, and reset their in-memory editing state when the 3D session ends.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, NestJS, Prisma/PostgreSQL JSON, React Three Fiber, Node test runner.

## Global Constraints

- Standard development and integration environment is local Docker Compose; do not run host `pnpm dev`.
- Use only CSS variables from `packages/ui/src/tokens.css`; no raw hex colors.
- Preserve all unrelated dirty-worktree changes.
- Reuse the existing `TradeListing.floorPlan` contract; do not add a database migration or duplicate shared domain type.
- Only `status === "노출중"` listings may enter the manager furniture editor.
- The landlord baseline persists in `TradeListing.floorPlan.furnitures`; visitor rearrangements never persist outside the current 3D session.
- Preserve the existing landlord registration and floor-plan draft storage flows.
- Run `bash scripts/verify.sh` before completion.

---

## File Structure

### New files

- `apps/web/src/app/_components/ListingTourRoom3D.visitor-session.spec.ts` — source-level regression contract for visitor memory-only state.
- `apps/web/src/app/manager/listing/[listingId]/furniture/page.tsx` — authenticated server boundary that resolves one owned, available listing.
- `apps/web/src/app/manager/listing/[listingId]/furniture/ManagerListingFurnitureEditor.tsx` — client editor and PATCH/save navigation.
- `apps/web/src/app/manager/listing/[listingId]/furniture/ManagerListingFurnitureEditor.module.css` — token-only full-screen editor layout.
- `apps/web/src/app/manager/listing/[listingId]/furniture/manager-listing-furniture-editor.spec.ts` — route/editor wiring regression tests.

### Modified files

- `apps/web/src/app/_components/ListingTourRoom3D.tsx` — remove visitor persistence and reset session state on close.
- `apps/web/src/app/manager/listing/ManagerListingBoard.tsx` — add the available-listing furniture editor entry point and save notice.
- `apps/web/src/app/manager/listing/page.tsx` — parse the save-result query and pass the notice to the board.
- `apps/web/src/app/manager/listing/manager-listing-api.ts` — add a focused furniture-only floor-plan PATCH helper.
- `apps/web/src/app/manager/listing/manager-listing-api.spec.ts` — verify preservation of the non-furniture floor-plan fields.
- `apps/web/src/app/manager/listing/manager-listing-board.spec.ts` — verify enabled/disabled entry behavior and success notice.
- `apps/web/src/app/manager/listing/manager-listing-page.spec.ts` — verify result-query forwarding.
- `apps/web/src/app/splat-tour/splat-furniture.ts` — stop resolving visitor furniture from a listing-specific browser key.
- `apps/web/src/app/splat-tour/splat-furniture-viewer.spec.ts` — update public viewer source-priority tests.
- `apps/web/src/app/splat-tour/tour-viewer.tsx` — apply furniture edits in memory only.
- `apps/web/src/app/splat-tour/splat-furniture-editor-ui.spec.ts` — assert that public tour edits do not write browser storage.
- `apps/api/src/splat-asset/splat-asset.service.ts` — prefer the current listing snapshot for public furniture when an asset has both listing and floor-plan links.
- `apps/api/src/splat-asset/splat-asset.service.spec.ts` — verify current listing furniture wins over a stale linked floor plan.
- `apps/web/src/app/floor-plan-3d/README.md` — document the public visitor session boundary.

---

### Task 1: Make Listing Detail Furniture Rearrangement Memory-Only

**Files:**
- Create: `apps/web/src/app/_components/ListingTourRoom3D.visitor-session.spec.ts`
- Modify: `apps/web/src/app/_components/ListingTourRoom3D.tsx`

**Interfaces:**
- Consumes: `ListingTourRoom3DProps.experience`, `ListingTourRoom3DProps.simulationOpen`, and `ListingFloorPlan3D.furnitures`.
- Produces: visitor behavior where the server floor-plan furniture is the only baseline and `experience="owner"` remains the only persistence adapter.

- [ ] **Step 1: Write the failing visitor-session regression test**

```ts
// apps/web/src/app/_components/ListingTourRoom3D.visitor-session.spec.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const source = readFileSync(
  join(process.cwd(), "src/app/_components/ListingTourRoom3D.tsx"),
  "utf8",
);

test("visitor furniture starts from the listing baseline without reading or writing a saved layout", () => {
  assert.doesNotMatch(source, /function readSavedFurnitures/);
  assert.doesNotMatch(source, /localStorage\.getItem\(listingTourFurnitureStorageKey/);
  assert.doesNotMatch(source, /localStorage\.setItem\(listingTourFurnitureStorageKey/);
  assert.match(source, /floorPlan\?\.furnitures \?\? \[\]/);
  assert.match(source, /experience === "owner"[\s\S]*onOwnerFurnitureSave/);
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
  assert.match(source, /catch \{\s*\/\/ Legacy cleanup is best-effort/);
});
```

- [ ] **Step 2: Run the new test and verify the old persistence behavior fails it**

Run:

```bash
pnpm --filter web exec node --test -r ts-node/register \
  src/app/_components/ListingTourRoom3D.visitor-session.spec.ts
```

Expected: FAIL because `readSavedFurnitures`, listing-specific `localStorage.getItem`, and visitor `localStorage.setItem` still exist.

- [ ] **Step 3: Replace saved-layout hydration with the server baseline**

Delete `readSavedFurnitures`. Keep `listingTourFurnitureStorageKey` imported only for legacy cleanup. Replace the hydration body with:

```ts
const furnitureSeed = floorPlan?.furnitures;

function normalizedFurnitureSeed(): PlacedFurniture[] {
  return ((floorPlan?.furnitures ?? []) as unknown as PlacedFurniture[]).map((furniture) =>
    normalizeMitunetListingFurniture(furniture, floorPlan?.mitunet)
  );
}

// Inside the existing guarded hydration effect:
setPlacedFurnitures(normalizedFurnitureSeed());
setSaveMessage("가구 배치 편집을 열어 옵션 위치를 확인할 수 있습니다.");
```

Remove `hasSavedFurnitureLayout` and all assignments to it. Preserve the existing `furnitureHydrationRef` guard so changing the owner's 3D/Floor surface does not rehydrate the furniture.

- [ ] **Step 4: Add one complete in-memory reset boundary**

Add a reset callback that clears every interactive draft:

```ts
const resetFurnitureSession = useCallback((message = "임대인이 설정한 기본 배치로 되돌렸습니다.") => {
  pendingFurnitureOriginRef.current = null;
  pendingTenantFurnitureSourceRef.current = null;
  pendingFurniturePlacedOnceRef.current = false;
  lastFurniturePlacementHitRef.current = null;
  lastFurniturePlacementPointRef.current = null;
  setIsFurnitureDragging(false);
  setIsPendingFurnitureEditing(false);
  setPlacedFurnitures(normalizedFurnitureSeed());
  setPendingFurniture(null);
  setSelectedFurnitureId(null);
  setFurniturePlacementFeedback(null);
  setFurnitureInteractionMode("explore");
  setSaveMessage(message);
}, [floorPlan?.furnitures, floorPlan?.mitunet]);
```

Track the explicit hero open-to-closed transition:

```ts
const previousSimulationOpenRef = useRef(simulationOpen);

useEffect(() => {
  const wasOpen = previousSimulationOpenRef.current;
  previousSimulationOpenRef.current = simulationOpen;

  if (experience === "listing" && wasOpen === true && simulationOpen === false) {
    resetFurnitureSession("임대인이 설정한 기본 배치로 돌아왔습니다.");
  }
}, [experience, resetFurnitureSession, simulationOpen]);
```

Sheet variants reset through unmount; owner mode is excluded from the close effect.

- [ ] **Step 5: Remove visitor save UI and retain reset UI**

Replace the action block with:

```tsx
<div className="listing-tour-furniture-actions">
  {experience === "owner" ? (
    <button onClick={() => saveFurnitureLayout()} type="button">
      3D 도면 저장하기
    </button>
  ) : null}
  <button onClick={() => resetFurnitureSession()} type="button">
    원래 배치로 되돌리기
  </button>
</div>
```

Reduce `saveFurnitureLayout` to the owner adapter only:

```ts
function saveFurnitureLayout(destination: OwnerFurnitureSaveDestination = "listing") {
  if (experience !== "owner") return;
  onOwnerFurnitureSave?.(
    serializeFurnitureLayout(confirmedFurnituresForOwnerSave()),
    destination,
  );
  setSaveMessage("등록용 가구 배치를 저장했습니다.");
}
```

- [ ] **Step 6: Remove legacy visitor layout once per listing**

Add:

```ts
useEffect(() => {
  if (experience !== "listing") return;
  try {
    window.localStorage.removeItem(listingTourFurnitureStorageKey(listingId));
  } catch {
    // Legacy cleanup is best-effort; visitor rendering must not depend on storage access.
  }
}, [experience, listingId]);
```

This cleanup must not touch `floorPlanDraft`, `residentFloorPlanDesign`, or owner draft keys.

- [ ] **Step 7: Run focused component tests**

Run:

```bash
pnpm --filter web exec node --test -r ts-node/register \
  src/app/_components/ListingTourRoom3D.visitor-session.spec.ts \
  src/app/_components/listing-tour-room3d-owner.spec.ts \
  src/app/_components/ListingTourRoom3D.surface-mode-persistence.spec.ts
```

Expected: PASS for visitor session reset, owner save adapter, and owner surface-mode preservation.

- [ ] **Step 8: Commit the visitor session boundary**

```bash
git add apps/web/src/app/_components/ListingTourRoom3D.tsx \
  apps/web/src/app/_components/ListingTourRoom3D.visitor-session.spec.ts
git commit -m "fix(web): keep visitor furniture layouts in memory"
```

---

### Task 2: Add a Focused Manager Furniture PATCH Adapter

**Files:**
- Modify: `apps/web/src/app/manager/listing/manager-listing-api.ts`
- Modify: `apps/web/src/app/manager/listing/manager-listing-api.spec.ts`

**Interfaces:**
- Consumes: `ManagerListingFloorPlan`, a listing ID, and serialized furniture objects from `ListingTourRoom3D`.
- Produces: `buildManagerListingFurniturePayload()` and `updateManagerListingFurniture()`.

- [ ] **Step 1: Add failing payload and request tests**

Append:

```ts
import {
  buildManagerListingFurniturePayload,
  updateManagerListingFurniture,
} from "./manager-listing-api";

test("builds a furniture-only floor plan payload without dropping walls or mitunet", () => {
  const floorPlan: ManagerListingFloorPlan = {
    ...input.floorPlan,
    name: "104호",
    mitunet: {
      schema: "roomlog-mitunet-floor-plan",
      version: 1,
      name: "104호",
      canvasSize: [1200, 900],
      contentRect: [0, 0, 1200, 900],
      millimetersPerPixel: null,
      polygons: { wall: [], door: [], window: [] },
    },
  };
  const furnitures = [{ id: "chair-1", name: "의자", position: [1, 0, 2] }];

  assert.deepEqual(buildManagerListingFurniturePayload(floorPlan, furnitures), {
    floorPlan: {
      ...floorPlan,
      furnitures,
    },
  });
});

test("patches only the merged floor plan for a manager furniture save", async () => {
  const requests: Array<{ url: string; init?: RequestInit }> = [];
  const fetchImpl = async (url: string | URL | Request, init?: RequestInit) => {
    requests.push({ url: String(url), init });
    return new Response(JSON.stringify({ id: "listing-1", ...input }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };
  const furnitures = [{ id: "desk-1", name: "책상" }];

  await updateManagerListingFurniture(
    "listing-1",
    input.floorPlan,
    furnitures,
    fetchImpl as typeof fetch,
  );

  assert.equal(requests[0]?.url, "/api/trade/listings/listing-1");
  assert.equal(requests[0]?.init?.method, "PATCH");
  assert.deepEqual(JSON.parse(String(requests[0]?.init?.body)), {
    floorPlan: { ...input.floorPlan, furnitures },
  });
});
```

Extend the test file's existing imports with:

```ts
import type { ManagerListingFloorPlan } from "./manager-listing-media";
```

- [ ] **Step 2: Run the API helper test and verify missing exports**

Run:

```bash
pnpm --filter web exec node --test -r ts-node/register \
  src/app/manager/listing/manager-listing-api.spec.ts
```

Expected: FAIL because both new helper exports are missing.

- [ ] **Step 3: Implement the minimal focused adapter**

Add:

```ts
export function buildManagerListingFurniturePayload(
  floorPlan: ManagerListingFloorPlan,
  furnitures: readonly object[],
): { floorPlan: ManagerListingFloorPlan } {
  return {
    floorPlan: {
      ...floorPlan,
      furnitures: furnitures.map((item) => ({ ...item })),
    },
  };
}

export function updateManagerListingFurniture(
  listingId: string,
  floorPlan: ManagerListingFloorPlan,
  furnitures: readonly object[],
  fetchImpl: typeof fetch = fetch,
): Promise<TradeListing> {
  return request(
    `/api/trade/listings/${encodeURIComponent(listingId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(buildManagerListingFurniturePayload(floorPlan, furnitures)),
    },
    fetchImpl,
  );
}
```

Do not call `buildManagerListingUpdatePayload`; a furniture save must not resend stale title, price, photos, or address fields.

- [ ] **Step 4: Run the focused manager API tests**

Run:

```bash
pnpm --filter web exec node --test -r ts-node/register \
  src/app/manager/listing/manager-listing-api.spec.ts
```

Expected: PASS, including the existing 403 error propagation test.

- [ ] **Step 5: Commit the focused adapter**

```bash
git add apps/web/src/app/manager/listing/manager-listing-api.ts \
  apps/web/src/app/manager/listing/manager-listing-api.spec.ts
git commit -m "feat(web): add manager furniture update adapter"
```

---

### Task 3: Add the Existing-Listing Manager Furniture Editor

**Files:**
- Create: `apps/web/src/app/manager/listing/[listingId]/furniture/page.tsx`
- Create: `apps/web/src/app/manager/listing/[listingId]/furniture/ManagerListingFurnitureEditor.tsx`
- Create: `apps/web/src/app/manager/listing/[listingId]/furniture/ManagerListingFurnitureEditor.module.css`
- Create: `apps/web/src/app/manager/listing/[listingId]/furniture/manager-listing-furniture-editor.spec.ts`
- Modify: `apps/web/src/app/manager/listing/ManagerListingBoard.tsx`
- Modify: `apps/web/src/app/manager/listing/page.tsx`
- Modify: `apps/web/src/app/manager/listing/manager-listing-board.spec.ts`
- Modify: `apps/web/src/app/manager/listing/manager-listing-page.spec.ts`

**Interfaces:**
- Consumes: `updateManagerListingFurniture()` from Task 2 and `ListingTourRoom3D` owner mode.
- Produces: `/manager/listing/[listingId]/furniture` and a `furnitureSaved` result query handled by the manager list.

- [ ] **Step 1: Write failing manager entry and route-wiring tests**

Append to `manager-listing-board.spec.ts`:

```ts
test("available listing detail exposes a 3D furniture editor only when a floor plan exists", () => {
  assert.match(component, /3D 가구 재배치/);
  assert.match(component, /`\/manager\/listing\/\$\{encodeURIComponent\(selected\.id\)\}\/furniture`/);
  assert.match(component, /selected\.statusLabel === "노출중"/);
  assert.match(component, /selected\.floorPlan/);
  assert.match(component, /먼저 3D 도면을 연결해 주세요/);
});

test("manager list reports a completed public furniture save", () => {
  assert.match(component, /furnitureSaved/);
  assert.match(component, /공개 기본 배치를 저장했습니다/);
  assert.match(component, /role="status"/);
});
```

Append to `manager-listing-page.spec.ts`:

```ts
test("manager listing page forwards the furniture save result", () => {
  assert.match(pageSource, /furnitureSaved\?: string/);
  assert.match(pageSource, /furnitureSaved=\{furnitureSaved === "1"\}/);
});
```

Create:

```ts
// apps/web/src/app/manager/listing/[listingId]/furniture/manager-listing-furniture-editor.spec.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const page = readFileSync(join(__dirname, "page.tsx"), "utf8");
const editor = readFileSync(join(__dirname, "ManagerListingFurnitureEditor.tsx"), "utf8");
const css = readFileSync(join(__dirname, "ManagerListingFurnitureEditor.module.css"), "utf8");

test("server route requires a landlord and resolves one owned available listing", () => {
  assert.match(page, /requireUser\("LANDLORD"\)/);
  assert.match(page, /serverFetch<TradeListing\[]>\("\/trade\/listings\?mine=1"\)/);
  assert.match(page, /listing\.ownerId === user\.userId/);
  assert.match(page, /listing\.status === "노출중"/);
  assert.match(page, /notFound\(\)/);
  assert.match(page, /<ManagerAppShell/);
});

test("client editor reuses owner 3D mode and saves the public baseline", () => {
  assert.match(editor, /experience="owner"/);
  assert.match(editor, /initialSimulationMode="furniture"/);
  assert.match(editor, /updateManagerListingFurniture/);
  assert.match(editor, /ownerSaveRequestRef/);
  assert.match(editor, /공개 기본 배치 저장/);
  assert.match(editor, /router\.replace\("\/manager\/listing\?status=available&furnitureSaved=1"\)/);
});

test("editor styles contain tokens and no raw colors", () => {
  assert.match(css, /var\(--primary\)/);
  assert.match(css, /var\(--surface\)/);
  assert.doesNotMatch(css, /#[\da-f]{3,8}/i);
});
```

- [ ] **Step 2: Run the manager listing tests and verify the route is missing**

Run:

```bash
pnpm --filter web exec node --test -r ts-node/register \
  src/app/manager/listing/manager-listing-board.spec.ts \
  src/app/manager/listing/manager-listing-page.spec.ts \
  'src/app/manager/listing/[listingId]/furniture/manager-listing-furniture-editor.spec.ts'
```

Expected: FAIL because the button, result prop, route, and editor files do not exist.

- [ ] **Step 3: Add the manager list entry point and result notice**

Extend the board props:

```ts
export function ManagerListingBoard({
  initialListings,
  activeStatus,
  furnitureSaved = false,
}: {
  initialListings: ManagerListingRow[];
  activeStatus: ListingStatusTab;
  furnitureSaved?: boolean;
}) {
```

Render the status near the top of the board:

```tsx
{furnitureSaved ? (
  <p className={styles.mediaNotice} role="status">
    3D 가구 공개 기본 배치를 저장했습니다.
  </p>
) : null}
```

In the view-mode action group, only for an available selected listing:

```tsx
{selected.statusLabel === "노출중" ? (
  selected.floorPlan ? (
    <Link
      className={styles.actionButton}
      data-primary="true"
      href={`/manager/listing/${encodeURIComponent(selected.id)}/furniture`}
    >
      3D 가구 재배치
    </Link>
  ) : (
    <button
      className={styles.actionButton}
      disabled
      title="먼저 3D 도면을 연결해 주세요"
      type="button"
    >
      3D 가구 재배치
    </button>
  )
) : null}
```

Update `page.tsx`:

```ts
type SearchParams = Promise<{ status?: string; furnitureSaved?: string }>;

const { status, furnitureSaved } = await searchParams;
```

and:

```tsx
<ManagerListingBoard
  activeStatus={activeStatus}
  furnitureSaved={furnitureSaved === "1"}
  initialListings={rows}
/>
```

- [ ] **Step 4: Add the authenticated server route**

```tsx
// apps/web/src/app/manager/listing/[listingId]/furniture/page.tsx
import { notFound } from "next/navigation";
import { ManagerAppShell } from "@/app/manager/_components/ManagerAppShell";
import { requireUser } from "@/lib/session";
import { serverFetch } from "@/lib/server-api";
import {
  toManagerListingRow,
  type TradeListing,
} from "../../manager-listing-model";
import { ManagerListingFurnitureEditor } from "./ManagerListingFurnitureEditor";

export const dynamic = "force-dynamic";

export default async function ManagerListingFurniturePage({
  params,
}: {
  params: Promise<{ listingId: string }>;
}) {
  const user = await requireUser("LANDLORD");
  const { listingId } = await params;
  const listings = await serverFetch<TradeListing[]>("/trade/listings?mine=1");
  const listing = listings.find(
    (item) =>
      item.id === decodeURIComponent(listingId) &&
      item.ownerId === user.userId &&
      item.status === "노출중",
  );

  if (!listing) notFound();

  const row = toManagerListingRow(listing);
  if (!row.floorPlan) notFound();

  return (
    <ManagerAppShell
      context={`${row.title} · 공개 기본 배치`}
      hideAssistantLauncher
      title="3D 가구 재배치"
    >
      <ManagerListingFurnitureEditor listing={row} />
    </ManagerAppShell>
  );
}
```

The server route rechecks both ownership and availability even though the list button is already gated.

- [ ] **Step 5: Add the client editor with retry-safe memory state**

```tsx
// apps/web/src/app/manager/listing/[listingId]/furniture/ManagerListingFurnitureEditor.tsx
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import ListingTourRoom3D, {
  type ListingFloorPlanFurniture,
  type OwnerFurnitureSaveDestination,
} from "@/app/_components/ListingTourRoom3D";
import { updateManagerListingFurniture } from "../../manager-listing-api";
import type { ManagerListingRow } from "../../manager-listing-model";
import styles from "./ManagerListingFurnitureEditor.module.css";

export function ManagerListingFurnitureEditor({
  listing,
}: {
  listing: ManagerListingRow;
}) {
  const router = useRouter();
  const ownerSaveRequestRef = useRef<
    ((destination?: OwnerFurnitureSaveDestination) => void) | null
  >(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  if (!listing.floorPlan) return null;

  async function savePublicBaseline(furnitures: ListingFloorPlanFurniture[]) {
    if (!listing.floorPlan || pending) return;
    setPending(true);
    setError("");
    try {
      await updateManagerListingFurniture(
        listing.id,
        listing.floorPlan,
        furnitures,
      );
      router.replace("/manager/listing?status=available&furnitureSaved=1");
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "공개 기본 배치를 저장하지 못했습니다.",
      );
      setPending(false);
    }
  }

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <small>매물 관리 · 3D 가구</small>
          <h1>{listing.title}</h1>
        </div>
        <div className={styles.actions}>
          <Link href="/manager/listing?status=available">취소</Link>
          <button
            disabled={pending}
            onClick={() => ownerSaveRequestRef.current?.("listing")}
            type="button"
          >
            {pending ? "저장 중…" : "공개 기본 배치 저장"}
          </button>
        </div>
      </header>
      {error ? <p className={styles.error} role="alert">{error}</p> : null}
      <div className={styles.viewer}>
        <ListingTourRoom3D
          experience="owner"
          floorPlan={listing.floorPlan}
          initialSimulationMode="furniture"
          listingId={`TRADE-${listing.id}`}
          onOwnerFurnitureSave={(furnitures) => void savePublicBaseline(furnitures)}
          ownerSaveRequestRef={ownerSaveRequestRef}
          simulationOpen
          variant="hero"
        />
      </div>
    </main>
  );
}
```

The failed request leaves the child component mounted, so its current in-memory arrangement remains available for retry.

- [ ] **Step 6: Add token-only editor styles**

```css
/* ManagerListingFurnitureEditor.module.css */
.page {
  min-height: calc(100dvh - 140px);
  background: var(--surface);
  color: var(--on-surface);
}

.header {
  min-height: 72px;
  padding: var(--space-md) var(--space-xl);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-lg);
  background: var(--surface-container-lowest);
  border-bottom: 1px solid var(--outline-variant);
}

.header h1,
.header small {
  margin: 0;
}

.actions {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
}

.actions a,
.actions button {
  min-height: var(--touch-target);
  padding: 0 var(--space-lg);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--primary);
  border-radius: var(--radius-btn);
  font: inherit;
  font-weight: 800;
  text-decoration: none;
}

.actions a {
  background: var(--surface);
  color: var(--primary);
}

.actions button {
  background: var(--primary);
  color: var(--on-primary);
  cursor: pointer;
}

.actions button:disabled {
  opacity: 0.6;
  cursor: wait;
}

.viewer {
  height: calc(100dvh - 212px);
  min-height: 640px;
}

.error {
  position: fixed;
  z-index: 30;
  top: 84px;
  left: 50%;
  transform: translateX(-50%);
  margin: 0;
  padding: var(--space-sm) var(--space-md);
  border: 1px solid var(--error);
  border-radius: var(--radius-card);
  background: var(--surface-container-lowest);
  color: var(--error);
}
```

- [ ] **Step 7: Run manager editor tests**

Run:

```bash
pnpm --filter web exec node --test -r ts-node/register \
  src/app/manager/listing/manager-listing-api.spec.ts \
  src/app/manager/listing/manager-listing-board.spec.ts \
  src/app/manager/listing/manager-listing-page.spec.ts \
  'src/app/manager/listing/[listingId]/furniture/manager-listing-furniture-editor.spec.ts'
```

Expected: PASS.

- [ ] **Step 8: Commit the manager editor vertical slice**

```bash
git add apps/web/src/app/manager/listing/ManagerListingBoard.tsx \
  apps/web/src/app/manager/listing/ManagerListingBoard.module.css \
  apps/web/src/app/manager/listing/page.tsx \
  apps/web/src/app/manager/listing/manager-listing-board.spec.ts \
  apps/web/src/app/manager/listing/manager-listing-page.spec.ts \
  'apps/web/src/app/manager/listing/[listingId]/furniture/page.tsx' \
  'apps/web/src/app/manager/listing/[listingId]/furniture/ManagerListingFurnitureEditor.tsx' \
  'apps/web/src/app/manager/listing/[listingId]/furniture/ManagerListingFurnitureEditor.module.css' \
  'apps/web/src/app/manager/listing/[listingId]/furniture/manager-listing-furniture-editor.spec.ts'
git commit -m "feat(web): edit public listing furniture from manager"
```

---

### Task 4: Make the Public Splat Tour Use the Latest Server Baseline

**Files:**
- Modify: `apps/api/src/splat-asset/splat-asset.service.ts`
- Modify: `apps/api/src/splat-asset/splat-asset.service.spec.ts`
- Modify: `apps/web/src/app/splat-tour/splat-furniture.ts`
- Modify: `apps/web/src/app/splat-tour/splat-furniture-viewer.spec.ts`
- Modify: `apps/web/src/app/splat-tour/tour-viewer.tsx`
- Modify: `apps/web/src/app/splat-tour/splat-furniture-editor-ui.spec.ts`
- Modify: `apps/web/src/app/floor-plan-3d/README.md`

**Interfaces:**
- Consumes: current `TradeListing.floorPlan.furnitures` and public `SplatAsset`.
- Produces: public splat furniture priority `URL off > current listing baseline > linked floor-plan fallback > empty`, with user edits stored only in the mounted tour state.

- [ ] **Step 1: Add a failing API priority test**

In `splat-asset.service.spec.ts`, add:

```ts
it("prefers the current listing furniture over a stale linked floor plan", async () => {
  const asset = {
    id: "asset-1",
    floorPlanId: "plan-old",
    listingId: "listing-current",
  };
  const service = serviceWithFakes(
    {
      splatAsset: { findUnique: async () => asset },
      tradeListing: {
        findUnique: async () => ({
          floorPlan: { furnitures: [{ id: "listing-chair" }] },
        }),
      },
      floorPlan: {
        findUnique: async () => ({
          furnitures: [{ id: "stale-plan-chair" }],
          room3d: null,
        }),
      },
    },
    { save: async () => ({ fileName: "unused", fileUrl: "/unused" }) },
  );

  const result = await service.getForViewer("asset-1");

  assert.deepEqual(result.furnitures, [{ id: "listing-chair" }]);
});
```

- [ ] **Step 2: Replace browser-priority tests with public-session tests**

In `splat-furniture-viewer.spec.ts`, remove tests expecting `listing-tour` storage to win. Add:

```ts
it("ignores a legacy listing-specific layout for a public asset", () => {
  const listingId = "listing-a";
  const state = resolveViewerFurniture(
    "",
    fakeStorage({
      [listingTourFurnitureStorageKey(listingId)]: JSON.stringify({
        furnitures: [testFurniture("legacy-local")],
        savedAt: 20,
      }),
    }),
    registeredAsset([], listingId),
  );

  assert.equal(state.source, "none");
  assert.deepEqual(state.furnitures, []);
});

it("does not leak floor plan drafts into a public asset with no server furniture", () => {
  const state = resolveViewerFurniture(
    "",
    fakeStorage({
      floorPlanDraft: JSON.stringify({
        furnitures: [testFurniture("private-draft")],
        savedAt: 10,
      }),
    }),
    { listingId: "listing-a", status: "UPLOADED", furnitures: null },
  );

  assert.equal(state.source, "none");
  assert.deepEqual(state.furnitures, []);
});

it("keeps local floor plan draft support for the asset-less developer viewer", () => {
  const state = resolveViewerFurniture(
    "",
    fakeStorage({
      floorPlanDraft: JSON.stringify({
        furnitures: [testFurniture("draft")],
        savedAt: 10,
      }),
    }),
    null,
  );

  assert.equal(state.source, "floor-plan-draft");
});
```

In `splat-furniture-editor-ui.spec.ts`, add source assertions:

```ts
test("public tour confirms furniture in memory without browser persistence", () => {
  assert.doesNotMatch(source, /localStorage\.setItem/);
  assert.doesNotMatch(source, /createTourFurnitureSavePayload/);
  assert.match(source, /function applyFurnitureLayout/);
  assert.match(source, /이번 3D 투어에서만 반영됩니다/);
});
```

- [ ] **Step 3: Run focused API and web tests and verify old priority fails**

Run:

```bash
pnpm --filter api exec node --test -r ts-node/register \
  src/splat-asset/splat-asset.service.spec.ts
pnpm --filter web exec node --test -r ts-node/register \
  src/app/splat-tour/splat-furniture-viewer.spec.ts \
  src/app/splat-tour/splat-furniture-editor-ui.spec.ts
```

Expected: FAIL because `floorPlanId` currently wins in the API and public tour edits still write the listing key.

- [ ] **Step 4: Make the current listing snapshot the public furniture source of truth**

Reorder only furniture projection in `splat-asset.service.ts`:

```ts
private async projectFurnitures(asset: {
  floorPlanId: string | null;
  listingId: string | null;
}): Promise<unknown[] | null> {
  if (asset.listingId) {
    const listing = await this.getPrisma().tradeListing.findUnique({
      where: { id: asset.listingId },
      select: { floorPlan: true },
    });
    const furnitures = furnituresFromListingSnapshot(listing?.floorPlan);
    if (furnitures) return filterPublicFurniture(furnitures);
  }

  if (asset.floorPlanId) {
    const plan = await this.getPrisma().floorPlan.findUnique({
      where: { id: asset.floorPlanId },
      select: { furnitures: true },
    });
    const furnitures = asFurnitureArray(plan?.furnitures);
    if (furnitures) return filterPublicFurniture(furnitures);
  }

  return null;
}
```

Do not change wall priority: aligned `floorPlanId` walls remain appropriate for splat geometry. Update the method comment to state that furniture and wall source priorities intentionally differ.

- [ ] **Step 5: Remove listing-specific browser furniture from public resolution**

In `splat-furniture.ts`:

- Keep `listingTourFurnitureStorageKey()` temporarily for best-effort legacy deletion in `ListingTourRoom3D`.
- Remove `"listing-tour"` from `SplatFurnitureSource`.
- Delete `resolveListingTourFurniture()`.
- Change the final resolution boundary to:

```ts
const serverFurnitures = resolveServerFurniture(asset);
if (serverFurnitures) {
  return { furnitures: serverFurnitures, source: "asset-server" };
}

if (asset) return createEmptyState();
return resolveSplatFurniture(search, storage);
```

This preserves the asset-less local developer viewer while preventing any private browser draft from appearing in a public `?asset=` tour.

- [ ] **Step 6: Make tour edits memory-only**

In `tour-viewer.tsx`:

- Remove imports of `listingTourFurnitureStorageKey` and `createTourFurnitureSavePayload`.
- Remove `assetListingId` state and its assignments.
- Replace `persistFurnitureLayout` with:

```ts
function applyFurnitureLayout(furnitures: PlacedFurniture[]) {
  setFurnitureState({ furnitures, source: "session" });
  setFurnitureCatalogStatus(
    "가구 배치가 이번 3D 투어에서만 반영됩니다. 투어를 나가면 기본 배치로 돌아갑니다.",
  );
}
```

- Add `"session"` to `SplatFurnitureSource`.
- Change confirm and delete call sites from `persistFurnitureLayout(nextDraft.placed)` to `applyFurnitureLayout(nextDraft.placed)`.
- When loading a public asset, use `resolveViewerFurniture(window.location.search, null, asset)` or update `loadViewerFurnitureFromBrowser(asset)` so a non-null asset never receives browser storage.

- [ ] **Step 7: Document the public visitor state boundary**

Append to `apps/web/src/app/floor-plan-3d/README.md`:

```md
## 공개 매물 방문자 가구 상태

공개 매물 상세과 `?asset=` splat 투어의 방문자 가구 재배치는 React 메모리에서만 유지한다.
임대인의 공개 기본 배치는 `TradeListing.floorPlan.furnitures`이며, 3D 화면을 닫거나 투어를
이탈하면 방문자 변경을 폐기한다. `roomlogListingTourFurniture:<listingId>`는 레거시 정리
대상일 뿐 공개 렌더링 입력으로 사용하지 않는다. 등록자용 `roomlogOwnerFurnitureDraft`와
도면 편집 초안 키는 이 규칙의 대상이 아니다.
```

- [ ] **Step 8: Run focused splat tests**

Run:

```bash
pnpm --filter api exec node --test -r ts-node/register \
  src/splat-asset/splat-asset.service.spec.ts
pnpm --filter web exec node --test -r ts-node/register \
  src/app/splat-tour/splat-furniture-viewer.spec.ts \
  src/app/splat-tour/splat-furniture-editor-ui.spec.ts \
  src/app/splat-tour/splat-furniture.spec.ts
```

Expected: PASS with current listing furniture preferred and no visitor browser persistence.

- [ ] **Step 9: Commit public splat consistency**

```bash
git add apps/api/src/splat-asset/splat-asset.service.ts \
  apps/api/src/splat-asset/splat-asset.service.spec.ts \
  apps/web/src/app/splat-tour/splat-furniture.ts \
  apps/web/src/app/splat-tour/splat-furniture-viewer.spec.ts \
  apps/web/src/app/splat-tour/tour-viewer.tsx \
  apps/web/src/app/splat-tour/splat-furniture-editor-ui.spec.ts \
  apps/web/src/app/floor-plan-3d/README.md
git commit -m "fix(3d): use server furniture for public tours"
```

---

### Task 5: Cross-Surface Verification and Cleanup

**Files:**
- Modify only if a failing test exposes a requirement gap in files already listed above.

**Interfaces:**
- Consumes: Tasks 1–4.
- Produces: one verified vertical slice from manager save to anonymous public rendering.

- [ ] **Step 1: Search for forbidden visitor persistence**

Run:

```bash
rg -n \
  'localStorage\\.(getItem|setItem)\\(listingTourFurnitureStorageKey|createTourFurnitureSavePayload|source: "listing-tour"' \
  apps/web/src/app/_components/ListingTourRoom3D.tsx \
  apps/web/src/app/splat-tour
```

Expected: no matches. `listingTourFurnitureStorageKey` may remain only in its key declaration, tests, and the best-effort `removeItem` migration.

- [ ] **Step 2: Run all web tests**

Run:

```bash
pnpm test:web
```

Expected: PASS.

- [ ] **Step 3: Run all API tests**

Run:

```bash
pnpm test:api
```

Expected: PASS. DB-linked tests may report their documented skip only when the `roomlog-postgres` container is not running; for final integration verification, start the Docker stack so they execute.

- [ ] **Step 4: Rebuild the Docker web and API services**

Run:

```bash
docker compose up -d --build web api postgres
```

Expected: `roomlog-web`, `roomlog-api`, and `roomlog-postgres` are running and healthy enough for the repository verification script.

- [ ] **Step 5: Run the repository verification gate**

Run:

```bash
bash scripts/verify.sh
```

Expected: types, UI, web, and API builds pass; API smoke checks pass.

- [ ] **Step 6: Perform the manual anonymous-browser acceptance check**

Using the Docker web app at `http://localhost:3000`:

1. Sign in as a landlord and open `/manager/listing?status=available`.
2. Open a 3D-connected listing and enter `3D 가구 재배치`.
3. Move one visible furniture item and save the public baseline.
4. Open the public listing URL in a signed-out private window and confirm the saved baseline appears.
5. Rearrange furniture in the private window, close the 3D simulation, reopen it, and confirm the landlord baseline returns.
6. Open the listing's separate 1-person splat tour, rearrange furniture, reload, and confirm the landlord baseline returns.
7. Return to the landlord editor and confirm its save controls still persist another baseline update.

Expected: server baseline is shared; visitor changes disappear at session end; owner changes persist.

- [ ] **Step 7: Check the final diff for unrelated or raw-color changes**

Run:

```bash
git status --short
git diff --check
git diff -- apps/web/src/app/manager/listing \
  apps/web/src/app/_components/ListingTourRoom3D.tsx \
  apps/web/src/app/splat-tour \
  apps/api/src/splat-asset \
  apps/web/src/app/floor-plan-3d/README.md
```

Expected: only planned files are present in the feature diff, no whitespace errors, and no user-owned unrelated changes are staged.

- [ ] **Step 8: Commit any verification-only corrections**

Only if Steps 1–7 required a correction:

```bash
git add apps/web/src/app/_components/ListingTourRoom3D.tsx \
  apps/web/src/app/_components/ListingTourRoom3D.visitor-session.spec.ts \
  apps/web/src/app/manager/listing \
  apps/web/src/app/splat-tour \
  apps/api/src/splat-asset/splat-asset.service.ts \
  apps/api/src/splat-asset/splat-asset.service.spec.ts \
  apps/web/src/app/floor-plan-3d/README.md
git commit -m "test(3d): verify public furniture session behavior"
```

If no correction was needed, do not create an empty commit.
