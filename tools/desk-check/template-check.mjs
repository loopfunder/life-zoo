// The local command uses the same pattern proof and base item data as CI.
import { join, basename } from 'node:path';
import { checkPattern, loadSpec, loadExistingKeys, statsSummary } from './pattern.mjs';

export function runTemplateCheck({ text, itemId, path, root, published = false }) {
  try {
    const spec = loadSpec(join(root, 'desk', 'items'), itemId, published ? { publishedText: text } : {});
    const existing = loadExistingKeys(join(root, 'patterns'), { skipName: basename(path) });
    const result = checkPattern(text, { expectedId: itemId, spec, existing });
    return {
      stage: 'pattern', accepted: result.ok, item_id: itemId,
      reason: result.errors[0], summary: statsSummary(itemId, result.stats), stats: result.stats,
    };
  } catch (error) {
    return { stage: 'pattern', accepted: false, item_id: itemId, reason: error.message };
  }
}
