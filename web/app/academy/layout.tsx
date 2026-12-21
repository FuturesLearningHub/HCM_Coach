import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { DashFrame } from "../engagement/frame";

export const metadata: Metadata = { title: "HCM Academy · HCM Coach executive dashboard", robots: { index: false, follow: false } };
export const viewport: Viewport = { themeColor: "#000000" };

export default function Layout({ children }: { children: ReactNode }) {
  return <DashFrame active="academy">{children}</DashFrame>;
}
