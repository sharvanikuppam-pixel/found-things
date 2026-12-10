import type { AgentWorkflowStep, AiImageAnalysis } from '@lost-found/shared';
import type { AiAnalyzer } from '../services/geminiService';
import { logger } from '../utils/logger';
import type { ValidatedImage } from '../utils/sanitizer';

export interface ImageAnalysisAgentOutput {
  status: 'completed' | 'skipped' | 'unavailable' | 'failed';
  analysis: AiImageAnalysis | null;
  cached: boolean;
  trace: AgentWorkflowStep;
}

/**
 * ImageAnalysisAgent: Orchestrates multimodal visual feature extraction via Gemini
 * with SHA-256 deduplication and strict schema validation.
 */
export class ImageAnalysisAgent {
  constructor(private readonly ai: AiAnalyzer) {}

  async run(params: {
    image?: ValidatedImage | null;
    itemName?: string;
    description?: string;
  }): Promise<ImageAnalysisAgentOutput> {
    if (!params.image) {
      return {
        status: 'skipped',
        analysis: null,
        cached: false,
        trace: {
          agent: 'ImageAnalysisAgent',
          status: 'skipped',
          summary: 'No image attached; visual extraction skipped.',
        },
      };
    }

    const result = await this.ai.analyzeImage({
      buffer: params.image.buffer,
      mimeType: params.image.mimeType,
      itemName: params.itemName,
      userDescription: params.description,
    });

    if (result.status === 'completed' && result.analysis) {
      logger.info('ImageAnalysisAgent completed', {
        confidence: result.analysis.confidence,
        category: result.analysis.probableCategory,
        cached: Boolean(result.cached),
      });
      return {
        status: 'completed',
        analysis: result.analysis,
        cached: Boolean(result.cached),
        trace: {
          agent: 'ImageAnalysisAgent',
          status: 'completed',
          summary: `${result.cached ? 'Cache hit: ' : ''}Identified "${result.analysis.objectLabel}" (${result.analysis.confidence} confidence).`,
        },
      };
    }

    logger.warn('ImageAnalysisAgent did not complete', {
      status: result.status,
      reason: result.errorMessage,
    });
    return {
      status: result.status,
      analysis: null,
      cached: false,
      trace: {
        agent: 'ImageAnalysisAgent',
        status: result.status,
        summary: result.errorMessage || 'Image analysis did not complete.',
      },
    };
  }
}
