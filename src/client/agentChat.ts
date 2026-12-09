import { clearNode, createEl } from './dom.js';
import type { AdvocateIssue, AgentName, MastermindStep } from './types.js';

const AGENT_META: Record<AgentName, { name: string; roleLabel: string }> = {
  mastermind: { name: 'Mastermind', roleLabel: 'Plan' },
  workhorse: { name: 'Workhorse', roleLabel: 'Draft' },
  advocate: { name: "Devil's Advocate", roleLabel: 'Audit' },
};

function createAgentAvatarSvg(agent: AgentName): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '16');
  svg.setAttribute('height', '16');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');

  const addPath = (d: string): void => {
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', d);
    svg.appendChild(p);
  };

  if (agent === 'mastermind') {
    addPath('M12 2a4 4 0 0 1 4 4c0 1.95-1.4 3.58-3.25 3.93L12 22l-.75-12.07A4 4 0 0 1 12 2Z');
    addPath('M5 10a7 7 0 0 1 14 0');
  } else if (agent === 'workhorse') {
    addPath(
      'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76Z'
    );
  } else {
    addPath('M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z');
    addPath('M12 8v4');
    addPath('M12 16h.01');
  }

  return svg;
}

export function clearAgentChat(): void {
  const container = document.getElementById('agent-chat-panel');
  const feed = document.getElementById('agent-chat-feed');
  if (feed) {
    clearNode(feed);
  }
  if (container) {
    container.hidden = true;
  }
}

export function appendAgentChatBubble(
  agent: AgentName,
  tagText: string,
  message: string,
  bullets?: string[]
): void {
  const container = document.getElementById('agent-chat-panel');
  const feed = document.getElementById('agent-chat-feed');
  if (!container || !feed) {
    return;
  }

  container.hidden = false;
  const meta = AGENT_META[agent];
  const bubble = createEl('article', {
    className: `chat-bubble chat-${agent}`,
  });

  const head = createEl('div', { className: 'chat-head' });
  const avatar = createEl('span', { className: 'chat-avatar' });
  avatar.appendChild(createAgentAvatarSvg(agent));

  const author = createEl('strong', { className: 'chat-author', text: meta.name });
  const tag = createEl('span', { className: 'section-tag', text: tagText || meta.roleLabel });
  head.append(avatar, author, tag);

  const body = createEl('p', { className: 'chat-text', text: message });
  bubble.append(head, body);

  if (bullets && bullets.length > 0) {
    const ul = createEl('ul', { className: 'chat-bullets' });
    for (const item of bullets.slice(0, 4)) {
      ul.appendChild(createEl('li', { text: item }));
    }
    bubble.appendChild(ul);
  }

  feed.appendChild(bubble);
}

export function renderSampleAgentChat(
  steps: MastermindStep[],
  beforeIssues: AdvocateIssue[],
  afterIssues: AdvocateIssue[]
): void {
  clearAgentChat();
  appendAgentChatBubble(
    'mastermind',
    'Plan',
    `Split the task into ${String(steps.length)} steps across schedule, budget, and checklist.`,
    steps.map((s) => `${s.section}: ${s.instructions}`)
  );
  appendAgentChatBubble(
    'workhorse',
    'Draft',
    'Drafted the initial timeline, INR budget split with >= 5% contingency, and linked prep checklist.'
  );
  if (beforeIssues.length > 0) {
    appendAgentChatBubble(
      'advocate',
      'Objection',
      `Flagged ${String(beforeIssues.length)} issue(s) to fix before sign-off.`,
      beforeIssues.map((i) => `[${i.severity}] ${i.section}: ${i.problem}`)
    );
    appendAgentChatBubble(
      'workhorse',
      'Revision',
      'Updated the flagged sections to resolve the risks.'
    );
  }
  appendAgentChatBubble(
    'advocate',
    afterIssues.length === 0 ? 'Agreed' : 'Final note',
    afterIssues.length === 0
      ? 'Re-audited the updated plan — ready to use!'
      : `Final audit complete with ${String(afterIssues.length)} low-priority note(s).`
  );
}
