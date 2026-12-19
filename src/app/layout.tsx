import type { Metadata, Viewport } from 'next';
import { AeroShell } from '@/components/AeroShell';
import './globals.css';

export const metadata: Metadata = {
  title: 'AeroPack',
  description: 'Group cycling coordination and ride recording.',
};

export const viewport: Viewport = {
  colorScheme: 'dark',
  themeColor: '#080a0b',
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AeroShell>{children}</AeroShell>
      </body>
    </html>
  );
}
