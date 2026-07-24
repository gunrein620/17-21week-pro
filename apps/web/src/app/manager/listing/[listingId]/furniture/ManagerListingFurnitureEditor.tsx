"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import ListingTourRoom3D, {
  type ListingFloorPlan3D,
  type ListingFloorPlanFurniture,
  type OwnerFurnitureSaveDestination,
} from "@/app/_components/ListingTourRoom3D";
import { updateManagerListingFurniture } from "../../manager-listing-api";
import type { ManagerListingRow } from "../../manager-listing-model";
import styles from "./ManagerListingFurnitureEditor.module.css";

export function ManagerListingFurnitureEditor({ listing }: { listing: ManagerListingRow }) {
  const router = useRouter();
  const ownerSaveRequestRef = useRef<((destination?: OwnerFurnitureSaveDestination) => void) | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function savePublicLayout(furnitures: ListingFloorPlanFurniture[]) {
    if (!listing.floorPlan || pending) return;
    setPending(true);
    setError(null);
    try {
      await updateManagerListingFurniture(listing.id, listing.floorPlan, furnitures);
      router.replace("/manager/listing?status=available&furnitureSaved=1");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "가구 배치를 저장하지 못했습니다.");
      setPending(false);
    }
  }

  return (
    <section className={styles.editor}>
      <header className={styles.header}>
        <div>
          <h2>{listing.title}</h2>
          <p>저장한 배치는 다른 계정과 로그인하지 않은 방문자에게도 공개 기본 배치로 표시됩니다.</p>
        </div>
        <div className={styles.actions}>
          <Link href="/manager/listing?status=available" className={styles.secondary}>
            취소
          </Link>
          <button
            type="button"
            className={styles.primary}
            disabled={pending}
            onClick={() => ownerSaveRequestRef.current?.("listing")}
          >
            {pending ? "저장 중…" : "공개 기본 배치 저장"}
          </button>
        </div>
      </header>
      {error ? <p className={styles.error} role="alert">{error}</p> : null}
      <div className={styles.stage}>
        <ListingTourRoom3D
          experience="owner"
          floorPlan={listing.floorPlan as ListingFloorPlan3D}
          initialSimulationMode="furniture"
          listingId={`TRADE-${listing.id}`}
          onOwnerFurnitureSave={(furnitures) => void savePublicLayout(furnitures)}
          ownerSaveRequestRef={ownerSaveRequestRef}
          simulationOpen
          variant="hero"
        />
      </div>
    </section>
  );
}
