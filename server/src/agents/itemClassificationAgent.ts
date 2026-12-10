import {
  SENSITIVE_CATEGORIES,
  type AgentWorkflowStep,
  type AiImageAnalysis,
  type ItemCategory,
} from '@lost-found/shared';
import { logger } from '../utils/logger';

export interface ClassificationInput {
  userCategory: ItemCategory;
  userSensitiveFlag?: boolean;
  aiAnalysis?: AiImageAnalysis | null;
}

export interface ClassificationResult {
  resolvedCategory: ItemCategory;
  isSensitiveOrValuable: boolean;
  trace: AgentWorkflowStep;
}

/**
 * ItemClassificationAgent: Reconciles user-selected category with AI visual classification
 * and enforces privacy protection rules for sensitive or valuable categories.
 */
export class ItemClassificationAgent {
  run(input: ClassificationInput): ClassificationResult {
    let resolvedCategory = input.userCategory;
    let note = `Classified under ${resolvedCategory}`;

    if (
      input.userCategory === 'Other' &&
      input.aiAnalysis &&
      input.aiAnalysis.confidence !== 'low' &&
      input.aiAnalysis.probableCategory !== 'Other'
    ) {
      resolvedCategory = input.aiAnalysis.probableCategory;
      note = `Refined category from Other to ${resolvedCategory} using AI visual classification`;
    } else if (
      input.aiAnalysis &&
      input.aiAnalysis.probableCategory !== input.userCategory
    ) {
      note = `Kept user category ${resolvedCategory} (AI suggested ${input.aiAnalysis.probableCategory})`;
    }

    const isSensitiveOrValuable = Boolean(
      input.userSensitiveFlag || SENSITIVE_CATEGORIES.has(resolvedCategory)
    );

    logger.info('ItemClassificationAgent completed', {
      resolvedCategory,
      isSensitiveOrValuable,
    });

    return {
      resolvedCategory,
      isSensitiveOrValuable,
      trace: {
        agent: 'ItemClassificationAgent',
        status: 'completed',
        summary: `${note}; privacy protection ${isSensitiveOrValuable ? 'enabled' : 'standard'}.`,
      },
    };
  }
}
