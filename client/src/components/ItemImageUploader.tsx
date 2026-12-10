import type { ChangeEvent } from 'react';
import { ImagePlus, Sparkles, UploadCloud } from 'lucide-react';
import type { AiImageAnalysis, ItemCategory, ItemType } from '@lost-found/shared';

export function ItemImageUploader({
  type,
  category,
  imageFile,
  imagePreviewUrl,
  analyzing,
  aiPreview,
  aiMessage,
  onImageChange,
  onAnalyzeWithAi,
  onApplyCategory,
}: {
  type: ItemType;
  category: ItemCategory;
  imageFile: File | null;
  imagePreviewUrl: string | null;
  analyzing: boolean;
  aiPreview: AiImageAnalysis | null;
  aiMessage: string | null;
  onImageChange: (e: ChangeEvent<HTMLInputElement>) => void;
  onAnalyzeWithAi: () => void;
  onApplyCategory: (cat: ItemCategory) => void;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <label
            htmlFor="item-image"
            className="block text-sm font-semibold text-navy-900"
          >
            Item Photograph (JPEG, PNG, or WebP, max 5 MB)
          </label>
          <p className="text-xs text-slate-600">
            {type === 'lost'
              ? 'Upload a reference photo if you have one.'
              : 'Upload a clear photo so AI can extract visual attributes.'}
          </p>
        </div>

        {imageFile && (
          <button
            type="button"
            onClick={onAnalyzeWithAi}
            disabled={analyzing}
            className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 px-3.5 py-2 text-xs font-semibold text-cyan-300 transition hover:bg-navy-800 disabled:opacity-60"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            {analyzing ? 'Analyzing with Gemini...' : 'Preview AI Analysis'}
          </button>
        )}
      </div>

      <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-center">
        <label
          htmlFor="item-image"
          className="flex flex-1 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-white px-4 py-6 text-center transition hover:border-brand-blue"
        >
          {imagePreviewUrl ? (
            <img
              src={imagePreviewUrl}
              alt="Selected item preview"
              className="max-h-44 rounded-lg object-contain"
            />
          ) : (
            <>
              <UploadCloud className="h-8 w-8 text-brand-blue" aria-hidden="true" />
              <span className="mt-2 text-xs font-semibold text-navy-900">
                Click to select an image
              </span>
              <span className="mt-0.5 text-[11px] text-slate-600">
                Validates file signature and strips EXIF metadata automatically
              </span>
            </>
          )}
          <input
            id="item-image"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={onImageChange}
            className="sr-only"
          />
        </label>
      </div>

      {aiMessage && (
        <p className="mt-3 text-xs text-amber-900" role="status">
          {aiMessage}
        </p>
      )}

      {aiPreview && (
        <div className="mt-4 rounded-xl border border-cyan-200 bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-navy-900">
              <ImagePlus className="h-4 w-4 text-brand-blue" aria-hidden="true" />
              Gemini Structured Extraction ({aiPreview.confidence} confidence)
            </span>
            {aiPreview.probableCategory !== category && (
              <button
                type="button"
                onClick={() => onApplyCategory(aiPreview.probableCategory)}
                className="rounded-lg bg-cyan-50 px-2.5 py-1 text-xs font-semibold text-cyan-900 hover:bg-cyan-100"
              >
                Use Category: {aiPreview.probableCategory}
              </button>
            )}
          </div>
          <p className="mt-2 text-xs text-slate-700">{aiPreview.structuredSummary}</p>
          <div className="mt-2 flex flex-wrap gap-2 text-[11px] text-slate-600">
            <span>
              <strong>Object:</strong> {aiPreview.objectLabel}
            </span>
            <span>
              <strong>Colors:</strong> {aiPreview.colors.join(', ') || 'Unspecified'}
            </span>
            <span>
              <strong>Brand:</strong> {aiPreview.brand || 'Not identifiable'}
            </span>
          </div>
          <p className="mt-2 text-[11px] text-amber-900">
            <strong>Honesty Check:</strong> {aiPreview.uncertaintyNotes}
          </p>
          <p className="mt-1 text-[11px] text-slate-600">{aiPreview.disclaimer}</p>
        </div>
      )}
    </div>
  );
}
