// lane 20: the parts of the dock the edit panel's headers use, apart from the dock so neither imports the other.

import { ChevronsRight } from 'lucide-react';
import { createContext, useContext, type CSSProperties } from 'react';

import { DOCK_TUNING } from '../graph/view-tuning.js';
import { useUiStore } from '../store/ui-slice.js';

/** true inside the dock, so a panel header draws the fold button where the X was */
export const DockedContext = createContext(false);

export function useDocked(): boolean {
  return useContext(DockedContext);
}

export const FOLD_KEY_LABEL = DOCK_TUNING.foldKey.toUpperCase();

export const RAIL_BUTTON: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  margin: '6px auto 0',
  padding: '3px',
  border: '1px solid transparent',
  borderRadius: '6px',
  background: 'transparent',
  color: 'inherit',
  cursor: 'pointer',
};
const FOLD_BUTTON: CSSProperties = { ...RAIL_BUTTON, margin: '0 0 0 auto' };

/** the button that folds the dock, where the panel's X stood */
export function FoldButton(): JSX.Element {
  return (
    <button type="button" style={FOLD_BUTTON} data-dock-fold="" aria-label={`Fold the details (${FOLD_KEY_LABEL})`} title={`Fold the details (${FOLD_KEY_LABEL})`} onClick={() => useUiStore.getState().setDockFolded(true)}>
      <ChevronsRight size={16} />
    </button>
  );
}
