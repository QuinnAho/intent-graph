// fits the view to the nodes a picked lane touches (lane 14), once per pick. the fit counts as a move,
// so a resize does not fit the page again over it. the rule is pageFit() in fit-model.ts.

import { useReactFlow } from '@xyflow/react';
import { useEffect, useRef } from 'react';

import { AGENTS_TUNING } from '../app/agents-tuning.js';
import { useAgentsStore } from '../store/agents.js';
import { pageFit } from './fit-model.js';
import { FIT_TUNING } from './view-tuning.js';

export function ApplyPickFit(props: { moved: { current: boolean }; reserveRight: (canvasWidth: number) => number }): null {
  const rf = useReactFlow();
  const ask = useAgentsStore((s) => s.fitAsk);
  const seen = useRef(ask?.seq ?? 0);
  const { moved, reserveRight } = props;
  useEffect(() => {
    if (!ask || ask.seq === seen.current) return;
    seen.current = ask.seq;
    // hidden nodes stay hidden: only what is drawn is fitted
    const ids = ask.ids.filter((id) => {
      const n = rf.getNode(id);
      return n !== undefined && n.hidden !== true;
    });
    if (ids.length === 0) return;
    const el = document.querySelector('.react-flow')?.getBoundingClientRect();
    if (!el || el.width <= 0 || el.height <= 0) return;
    const fit = pageFit({
      bounds: rf.getNodesBounds(ids),
      canvas: { width: el.width, height: el.height },
      padding: FIT_TUNING.padding,
      maxZoom: FIT_TUNING.maxZoom,
      floor: FIT_TUNING.minZoom,
      mode: 'all',
      reserveRight: reserveRight(el.width),
      insetPx: FIT_TUNING.startInsetPx,
    });
    void rf.setViewport(fit.viewport, { duration: AGENTS_TUNING.fitMs });
    moved.current = true;
  }, [ask, rf, moved, reserveRight]);
  return null;
}
