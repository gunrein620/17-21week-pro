import "./globals.css";
import { TenantBadgeSync } from "./TenantBadgeSync";

export default function TenantLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <>
      <TenantBadgeSync />
      {children}
    </>
  );
}
