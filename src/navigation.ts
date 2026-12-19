'use client';

import { useRouter, useSearchParams } from 'next/navigation';

type Destination = string | { pathname: string; params: Record<string, string> };

function toHref(destination: Destination) {
  if (typeof destination === 'string') return destination;
  return `${destination.pathname}?${new URLSearchParams(destination.params)}`;
}

export function useAeroRouter() {
  const router = useRouter();
  const canGoBack = () => window.history.length > 1;
  return {
    push: (to: Destination) => router.push(toHref(to)),
    replace: (to: Destination) => router.replace(toHref(to)),
    canGoBack,
    back: () => canGoBack() ? router.back() : router.replace('/'),
  };
}

export function useQueryParams<T extends Record<string, string | undefined>>() {
  const params = useSearchParams();
  return Object.fromEntries(params) as T;
}
