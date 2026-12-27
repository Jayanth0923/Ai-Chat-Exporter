import type { ChatConversation } from '../types';

const SAMPLE_DIAGRAM_SVG = encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 680 180" width="680" height="180" font-family="Inter, system-ui, sans-serif">
    <rect width="680" height="180" rx="14" fill="#f8fafc" stroke="#e2e8f0"/>
    <text x="340" y="30" text-anchor="middle" font-size="13" font-weight="600" fill="#334155">Sliding Window Pipeline (O(n) Time, O(1) Space)</text>
    <g transform="translate(36, 56)">
      <rect x="0" y="0" width="140" height="72" rx="10" fill="#ffffff" stroke="#059669" stroke-width="1.8"/>
      <text x="70" y="30" text-anchor="middle" font-size="12" font-weight="600" fill="#065f46">1. Expand Right</text>
      <text x="70" y="50" text-anchor="middle" font-size="11" fill="#475569">right += 1, update</text>
    </g>
    <path d="M180 92 H214" stroke="#64748b" stroke-width="1.8" marker-end="url(#arr)"/>
    <g transform="translate(220, 56)">
      <rect x="0" y="0" width="140" height="72" rx="10" fill="#ffffff" stroke="#0284c7" stroke-width="1.8"/>
      <text x="70" y="30" text-anchor="middle" font-size="12" font-weight="600" fill="#0c4a6e">2. Check Valid</text>
      <text x="70" y="50" text-anchor="middle" font-size="11" fill="#475569">window constraint</text>
    </g>
    <path d="M364 92 H398" stroke="#64748b" stroke-width="1.8" marker-end="url(#arr)"/>
    <g transform="translate(404, 56)">
      <rect x="0" y="0" width="140" height="72" rx="10" fill="#ffffff" stroke="#d97706" stroke-width="1.8"/>
      <text x="70" y="30" text-anchor="middle" font-size="12" font-weight="600" fill="#92400e">3. Shrink Left</text>
      <text x="70" y="50" text-anchor="middle" font-size="11" fill="#475569">restore invariant</text>
    </g>
    <path d="M548 92 H580" stroke="#64748b" stroke-width="1.8" marker-end="url(#arr)"/>
    <g transform="translate(586, 56)">
      <rect x="0" y="0" width="58" height="72" rx="10" fill="#ecfdf5" stroke="#059669" stroke-width="1.8"/>
      <text x="29" y="40" text-anchor="middle" font-size="12" font-weight="700" fill="#065f46">Best</text>
    </g>
    <text x="340" y="156" text-anchor="middle" font-size="11" fill="#64748b">Each index enters and leaves the window at most once → linear total work</text>
    <defs>
      <marker id="arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
        <path d="M 0 0 L 10 5 L 0 10 z" fill="#64748b"/>
      </marker>
    </defs>
  </svg>`
);

export const SAMPLE_CONVERSATION: ChatConversation = {
  id: 'sample-conv-1',
  title: 'Understanding Sliding Window & Time Complexity',
  source: 'sample',
  model: 'gpt-4o',
  createdAt: Date.now() - 1000 * 60 * 42,
  messages: [
    {
      id: 'sample-m1',
      role: 'user',
      included: true,
      timestamp: Date.now() - 1000 * 60 * 42,
      content:
        'Can you explain the **sliding window** technique with a clean TypeScript example, complexity comparison table, and the math behind why it runs in linear time?',
    },
    {
      id: 'sample-m2',
      role: 'assistant',
      included: true,
      model: 'gpt-4o',
      timestamp: Date.now() - 1000 * 60 * 41,
      thoughts:
        'The user wants a concise, practical overview covering:\n1. Visual intuition for sliding windows\n2. Complexity comparison table (brute force vs. prefix sum vs. sliding window)\n3. A typed TypeScript implementation\n4. Amortized linear time proof using pointer monotonicity',
      content: `The **sliding window** technique converts nested loops over contiguous subarrays into a single coordinated pass using two pointers, \`left\` and \`right\`.

![Sliding window pipeline diagram](data:image/svg+xml;charset=utf-8,${SAMPLE_DIAGRAM_SVG})

### Complexity Comparison

| Approach | Time Complexity | Extra Space | Best For |
| :--- | :---: | :---: | :--- |
| Brute force (nested loops) | $O(n^2)$ | $O(1)$ | Tiny arrays or prototyping |
| Prefix sum + Hash Map | $O(n)$ | $O(n)$ | Arrays with **negative** numbers |
| Sliding window | $O(n)$ | $O(1)$ | Positive numbers, strings, streaming data |

### Example: Longest Subarray With Sum $\\le k$

\`\`\`typescript
/**
 * Returns the maximum length of a contiguous subarray
 * whose elements sum to at most \`limit\` (non-negative values).
 */
export function maxSubarrayLength(nums: number[], limit: number): number {
  let left = 0;
  let windowSum = 0;
  let best = 0;

  for (let right = 0; right < nums.length; right++) {
    windowSum += nums[right];

    while (windowSum > limit && left <= right) {
      windowSum -= nums[left];
      left++;
    }

    best = Math.max(best, right - left + 1);
  }

  return best;
}
\`\`\`

### Why It Is Strictly $O(n)$

Even though there is a \`while\` loop inside a \`for\` loop, **neither pointer ever moves backward**:

$$
\\sum_{r=0}^{n-1} \\text{steps}(r) = \\underbrace{n}_{\\text{right increments}} + \\underbrace{\\le n}_{\\text{left increments}} \\le 2n = \\mathcal{O}(n)
$$

> **Rule of thumb:** Use a sliding window whenever expanding the window moves the metric *monotonically* in one direction and shrinking restores validity.`,
    },
    {
      id: 'sample-m3',
      role: 'user',
      included: true,
      timestamp: Date.now() - 1000 * 60 * 39,
      content: 'Quick follow-up: what should I check before choosing it in an interview?',
    },
    {
      id: 'sample-m4',
      role: 'assistant',
      included: true,
      model: 'gpt-4o',
      timestamp: Date.now() - 1000 * 60 * 38,
      content: `Run through this 3-point checklist:

1. **Contiguous?** The problem must ask about a *subarray* or *substring* (not a subsequence).
2. **Monotonic?** Adding an element reliably increases/maintains your metric (e.g., positive numbers, character counts).
   - If negative numbers are allowed, switch to **prefix sums + hash map** instead.
3. **Window invariant clear?** Write down in one sentence when the window becomes *invalid* and how shrinking fixes it.

Here is the compact invariant for character-frequency problems:

- Expand \`right\` and increment \`freq[s[right]]\`.
- While \`invalidCount > 0\`, decrement \`freq[s[left]]\` and increment \`left\`.
- Update \`best = Math.max(best, right - left + 1)\`.`,
    },
  ],
};
