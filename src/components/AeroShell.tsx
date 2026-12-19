'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Bell, Flag, MapPin, Menu, Users } from 'lucide-react';
import { Suspense, type ReactNode } from 'react';
import { AuthGate } from '@/components/aeropack/AuthGate';
import { FloatingRecordButtonDock } from '@/components/aeropack/FloatingRecordButton';
import { AeroPackProvider, useAeroPack } from '@/context/AeroPackContext';
import { RideRecordingProvider } from '@/context/RideRecordingContext';

const tabs = [
  { href: '/', label: 'Map', Icon: MapPin },
  { href: '/group', label: 'Group', Icon: Users },
  { href: '/checkpoints', label: 'Checkpoints', Icon: Flag },
  { href: '/alerts', label: 'Alerts', Icon: Bell },
  { href: '/more', label: 'More', Icon: Menu },
];

function Loading() {
  return <div className="aero-loading" role="status">Loading AeroPack…</div>;
}

function SignedInShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();

  return (
    <>
      <main className="aero-content">
        <Suspense fallback={<Loading />}>{children}</Suspense>
      </main>
      <footer className="aero-footer">
        {pathname === '/' && <FloatingRecordButtonDock />}
        <nav className="aero-tabs" aria-label="Main navigation">
          {tabs.map(({ href, label, Icon }) => (
            <Link key={href} href={href} aria-current={pathname === href ? 'page' : undefined}>
              <Icon size={20} aria-hidden="true" />
              {label}
            </Link>
          ))}
        </nav>
      </footer>
    </>
  );
}

function AuthenticatedContent({ children }: { children: ReactNode }) {
  const { token, authLoading } = useAeroPack();
  if (authLoading) return <Loading />;
  if (!token) return <main className="aero-content aero-auth"><AuthGate /></main>;
  return <SignedInShell>{children}</SignedInShell>;
}

export function AeroShell({ children }: { children: ReactNode }) {
  return (
    <AeroPackProvider>
      <RideRecordingProvider>
        <div className="aero-viewport">
          <AuthenticatedContent>{children}</AuthenticatedContent>
        </div>
      </RideRecordingProvider>
    </AeroPackProvider>
  );
}
