import './globals.css';
import type { Metadata } from 'next';
import { Providers } from '@/components/Providers';
import { AppShell } from '@/components/AppShell';

export const metadata: Metadata = {
  title: 'PinPilot AI — Automated Pinterest Organic Content Operations Platform',
  description: 'Self-hosted AI content engine turning website articles into high-converting Pinterest Pins with automated quality gates and real AdSense ROI attribution.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="flex h-screen w-screen overflow-hidden bg-slate-50 dark:bg-slate-950 font-sans antialiased text-slate-900 dark:text-slate-100">
        <Providers>
          <AppShell>{children}</AppShell>
        </Providers>
      </body>
    </html>
  );
}
