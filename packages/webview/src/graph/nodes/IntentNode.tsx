// Original to IntentGraph (composes the lifted SystemNode visual vocabulary).
// Renders a kind='intent' node with the chrome from shared/nodeChrome and a
// summary body when the node is selected.

import type { NodeProps } from '@xyflow/react';

import { registerLayoutSizer } from '../layout/sizing.js';
import type { InferredInfo } from '../../app/inferred-model.js';
import { codeOf, nestOf } from '../nest-model.js';
import { CodeRows } from './CodeRows.js';
import { NodeChrome, type NodeChromeData } from './shared/nodeChrome.js';
import { countRender } from '../render-count.js';

export interface IntentNodeData extends Omit<NodeChromeData, 'kind' | 'body'> {
  summary?: string;
  inferred?: InferredInfo;
}

export function IntentNode(props: NodeProps): JSX.Element {
  countRender('intent', props.id);
  const data = props.data as unknown as IntentNodeData;
  const chromeData: NodeChromeData = {
    kind: 'intent',
    label: data.label,
    ...(data.summary && data.isSelected ? { body: <span>{data.summary}</span> } : {}),
    ...(data.health !== undefined ? { health: data.health } : {}),
    ...(data.healthOverlay !== undefined ? { healthOverlay: data.healthOverlay } : {}),
    ...(data.highlight !== undefined ? { highlight: data.highlight } : {}),
    ...(data.isSelected !== undefined ? { isSelected: data.isSelected } : {}),
    ...(data.isDimmed !== undefined ? { isDimmed: data.isDimmed } : {}),
    ...(data.isGhosted !== undefined ? { isGhosted: data.isGhosted } : {}),
    ...(data.checkStatus !== undefined ? { checkStatus: data.checkStatus } : {}),
    ...(data.warnings !== undefined ? { warnings: data.warnings } : {}),
    ...(data.drift !== undefined ? { drift: data.drift } : {}),
    ...(data.inferred !== undefined ? { inferred: data.inferred } : {}),
  };
  const nest = nestOf(props);
  // one count per node: the "2 code" line below owns it, the pin chip leaves the code out
  if (nest) chromeData.ownsCodeCount = true;
  return <NodeChrome data={chromeData} under={nest ? <CodeRows id={props.id} nest={nest} code={codeOf(props)} /> : undefined} />;
}

registerLayoutSizer('intent', () => ({ width: 240, height: 76 }));
