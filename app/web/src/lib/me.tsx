import { createContext, useContext } from 'react';
import type { Me } from './api';

/** The signed-in person, and a way to refresh counts that change elsewhere (Needs you). */
export interface Session {
  me: Me;
  waiting: number;
  refresh: () => void;
}

export const SessionContext = createContext<Session | null>(null);

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error('useSession outside the signed-in shell');
  return session;
}
