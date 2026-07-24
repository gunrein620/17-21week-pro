import "./globals.css";
import { TenantBadgeSync } from "@/components/TenantBadgeSync";

export default function TenantLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div className="tenant-legacy-surface">
      <TenantBadgeSync />
      {children}
    </div>
  );
}
