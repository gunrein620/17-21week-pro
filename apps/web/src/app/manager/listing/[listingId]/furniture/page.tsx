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

type Params = Promise<{ listingId: string }>;

export default async function ManagerListingFurniturePage({ params }: { params: Params }) {
  const { listingId } = await params;
  const user = await requireUser("LANDLORD");
  const listings = await serverFetch<TradeListing[]>("/trade/listings?mine=1");
  const listing = listings.find((candidate) =>
    candidate.id === listingId
    && candidate.ownerId === user.userId
    && candidate.status === "노출중"
  );
  if (!listing) notFound();

  const row = toManagerListingRow(listing);
  if (!row.floorPlan) notFound();

  return (
    <ManagerAppShell
      title="3D 가구 재배치"
      context={`${row.title} · 공개 기본 배치`}
      hideAssistantLauncher
    >
      <ManagerListingFurnitureEditor listing={row} />
    </ManagerAppShell>
  );
}
