import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = { title: "ZAMA Confidential Vaults Demo Flow", description: "Explore a confidential vault deposit on Sepolia" };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="en"><body>{children}</body></html>; }
