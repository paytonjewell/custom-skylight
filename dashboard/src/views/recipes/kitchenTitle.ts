// Inside Kitchen, each tab shares the Kitchen's header: the title "Kitchen" over a segmented control
// for the tabs (Kitchen.tsx provides it). Outside, e.g. the grocery list on Lists, there's none and the
// screen keeps its own title.
import { createContext, useContext, type ReactNode } from 'react';

export const KitchenTabs = createContext<ReactNode>(null);

/** The header's title, and the tabs to put first among its controls (null outside the Kitchen) */
export function useKitchenHeader(own: string): { title: string; tabs: ReactNode } {
  const tabs = useContext(KitchenTabs);
  return { title: tabs ? 'Kitchen' : own, tabs };
}
