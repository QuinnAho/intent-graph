// the bar's "Agents" group (lane 14): always there, so who is at work is visible at all times.
// "2 at work", "1 idle", or "nobody at work" dimmed. a click or Enter opens the list under the bar.
// no "Agents" word in front: the pen and "at work" say it, and the bar keeps one row at 1440 on a first visit.
// under 1360 px "at work" goes too, as the group names do, so a read-only first visit at 1280 keeps one row.
// under 600 px only the pen and the number stay, so the bar keeps two rows at 480. the title has the words.
// it also runs the one clock that keeps every "3 minutes ago" current without a reload.

import { useEffect } from 'react';

import { AtWorkGlyph } from '../graph/nodes/shared/AtWorkMark.js';
import { useAgentsStore } from '../store/agents.js';
import { agentsSummary } from './agents-model.js';
import { toggleAgents } from './agents-actions.js';
import { AGENTS_TUNING } from './agents-tuning.js';
import { COUNT_BUTTON, GROUP, GROUP_HEAD } from './bar-styles.js';
import { GLANCE_TUNING } from './glance-tuning.js';

function useAgentsClock(): void {
  useEffect(() => {
    const t = window.setInterval(() => useAgentsStore.getState().tick(Date.now()), AGENTS_TUNING.tickMs);
    return () => window.clearInterval(t);
  }, []);
}

export function AgentsGroup(props: { compact: boolean }): JSX.Element {
  const agents = useAgentsStore((s) => s.agents);
  const open = useAgentsStore((s) => s.open);
  useAgentsClock();
  const s = agentsSummary(agents, open);
  const none = s.tone === 'none';
  const empty = agents.length === 0;
  return (
    <div role="group" aria-label="Agents: who is working on what" data-bar-group="agents" style={GROUP}>
      <span style={GROUP_HEAD}>
        <button
          type="button"
          className="ig-bar-count"
          data-bar-count="agents"
          data-agents-tone={s.tone}
          data-agents-at-work={s.atWork}
          data-agents-idle={s.idle}
          data-agents-no-change={s.empty}
          aria-label={s.label}
          aria-expanded={open}
          aria-controls="ig-agents-list"
          aria-disabled={empty}
          title={s.title}
          style={{ ...COUNT_BUTTON, ...(none ? { opacity: GLANCE_TUNING.zeroOpacity } : {}), ...(empty ? { cursor: 'default' } : {}) }}
          onClick={toggleAgents}
        >
          <AtWorkGlyph active={s.tone === 'work'} hollow={s.tone !== 'work'} />
          {props.compact ? s.tiny : s.short}
          {props.compact || s.tail === '' ? null : <span className="ig-agents-tail">{s.tail}</span>}
        </button>
      </span>
    </div>
  );
}
