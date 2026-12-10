import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, Compass, Lock } from 'lucide-react';
import { ItemImageUploader } from '../components/ItemImageUploader';
import { ReportSuccessView } from '../components/ReportSuccessView';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  ITEM_CATEGORIES,
  MAX_IMAGE_SIZE_BYTES,
  SENSITIVE_CATEGORIES,
  type AgentWorkflowStep,
  type AiImageAnalysis,
  type ContactPreference,
  type EnrichedMatchView,
  type ItemCategory,
  type ItemType,
  type PublicItemReport,
} from '@lost-found/shared';
import { useAuth } from '../context/AuthContext';
import { api, ApiError } from '../lib/api';

function toLocalDateTimeValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

export function ReportItemPage({ type }: { type: ItemType }) {
  const { refreshUnreadCount } = useAuth();

  const [itemName, setItemName] = useState('');
  const [category, setCategory] = useState<ItemCategory>('Electronics');
  const [description, setDescription] = useState('');
  const [identifyingCharacteristics, setIdentifyingCharacteristics] = useState('');
  const [eventDateTime, setEventDateTime] = useState(() => toLocalDateTimeValue(new Date()));
  const [areaLabel, setAreaLabel] = useState('');
  const [exactSpot, setExactSpot] = useState('');
  const [latitude, setLatitude] = useState<string>('');
  const [longitude, setLongitude] = useState<string>('');
  const [contactPreference, setContactPreference] =
    useState<ContactPreference>('in_app_only');
  const [contactValue, setContactValue] = useState('');
  const [isSensitiveOrValuable, setIsSensitiveOrValuable] = useState(
    SENSITIVE_CATEGORIES.has('Electronics')
  );

  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [aiPreview, setAiPreview] = useState<AiImageAnalysis | null>(null);
  const [aiMessage, setAiMessage] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedResult, setSubmittedResult] = useState<{
    item: PublicItemReport;
    matchesCreated: EnrichedMatchView[];
    workflowTrace?: AgentWorkflowStep[];
  } | null>(null);

  useEffect(() => {
    setIsSensitiveOrValuable(SENSITIVE_CATEGORIES.has(category));
  }, [category]);

  useEffect(() => {
    return () => {
      if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
    };
  }, [imagePreviewUrl]);

  const handleImageChange = (e: ChangeEvent<HTMLInputElement>) => {
    setError(null);
    setAiPreview(null);
    setAiMessage(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (
      !ALLOWED_IMAGE_MIME_TYPES.includes(
        file.type as (typeof ALLOWED_IMAGE_MIME_TYPES)[number]
      )
    ) {
      setError('Please select a JPEG, PNG, or WebP image.');
      return;
    }

    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      setError('Image must be 5 MB or smaller.');
      return;
    }

    if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
    setImageFile(file);
    setImagePreviewUrl(URL.createObjectURL(file));
  };

  const handleAnalyzeWithAi = async () => {
    if (!imageFile) return;
    setAnalyzing(true);
    setAiMessage(null);
    setError(null);
    try {
      const res = await api.analyzeImage(imageFile, {
        itemName: itemName.trim() || undefined,
        description: description.trim() || undefined,
      });
      if (res.analysis) {
        setAiPreview(res.analysis);
      } else {
        setAiMessage(res.message || 'AI image analysis could not be completed.');
      }
    } catch (err) {
      setAiMessage(
        err instanceof ApiError
          ? err.message
          : 'AI service unavailable. You can still submit your report.'
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const handleUseLocation = () => {
    if (!navigator.geolocation) {
      setError('Geolocation is not supported by your browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatitude(pos.coords.latitude.toFixed(5));
        setLongitude(pos.coords.longitude.toFixed(5));
      },
      () => {
        setError('Unable to retrieve browser coordinates. You may enter area text manually.');
      },
      { timeout: 8000 }
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const parsedLat = latitude.trim() ? Number.parseFloat(latitude) : null;
      const parsedLng = longitude.trim() ? Number.parseFloat(longitude) : null;

      const payload = {
        type,
        itemName: itemName.trim(),
        category,
        description: description.trim(),
        identifyingCharacteristics: identifyingCharacteristics.trim(),
        eventDateTime: new Date(eventDateTime).toISOString(),
        location: {
          areaLabel: areaLabel.trim(),
          exactSpot: exactSpot.trim() || undefined,
          latitude: Number.isFinite(parsedLat) ? parsedLat : null,
          longitude: Number.isFinite(parsedLng) ? parsedLng : null,
        },
        contactPreference,
        contactValue:
          contactPreference === 'in_app_only' ? undefined : contactValue.trim(),
        isSensitiveOrValuable,
      };

      const res = await api.createItem(payload, imageFile);
      setSubmittedResult(res);
      await refreshUnreadCount();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Failed to submit report. Please review your entries.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (submittedResult) {
    return (
      <ReportSuccessView
        type={type}
        item={submittedResult.item}
        matchesCreated={submittedResult.matchesCreated}
        workflowTrace={submittedResult.workflowTrace}
      />
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <div className="mb-8">
        <p className="text-xs font-bold uppercase tracking-widest text-brand-blue">
          {type === 'lost' ? 'Lost Property Intake' : 'Found Property Intake'}
        </p>
        <h1 className="mt-1 text-3xl font-extrabold text-navy-900">
          {type === 'lost' ? 'Report a Lost Item' : 'Report a Found Item'}
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          {type === 'lost'
            ? 'Provide accurate details and an optional photo. Our Gemini AI and matching engine will compare your report against found items.'
            : 'Help return a found belonging safely. Private claimant details and exact sensitive locations are never exposed publicly.'}
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-6 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-card sm:p-8"
      >
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label
              htmlFor="item-name"
              className="block text-sm font-semibold text-navy-900"
            >
              Item Name <span className="text-rose-600">*</span>
            </label>
            <input
              id="item-name"
              type="text"
              required
              minLength={2}
              maxLength={120}
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              placeholder={
                type === 'lost'
                  ? 'e.g., Navy Sony Wireless Headphones'
                  : 'e.g., Black Leather Bifold Wallet'
              }
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-navy-900 focus:border-brand-blue"
            />
          </div>

          <div>
            <label
              htmlFor="item-category"
              className="block text-sm font-semibold text-navy-900"
            >
              Category <span className="text-rose-600">*</span>
            </label>
            <select
              id="item-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as ItemCategory)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-navy-900 focus:border-brand-blue"
            >
              {ITEM_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label
            htmlFor="item-description"
            className="block text-sm font-semibold text-navy-900"
          >
            Description <span className="text-rose-600">*</span>
          </label>
          <textarea
            id="item-description"
            required
            minLength={10}
            maxLength={2000}
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe appearance, brand, color, case/bag, and context..."
            className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-navy-900 focus:border-brand-blue"
          />
        </div>

        <ItemImageUploader
          type={type}
          category={category}
          imageFile={imageFile}
          imagePreviewUrl={imagePreviewUrl}
          analyzing={analyzing}
          aiPreview={aiPreview}
          aiMessage={aiMessage}
          onImageChange={handleImageChange}
          onAnalyzeWithAi={() => void handleAnalyzeWithAi()}
          onApplyCategory={setCategory}
        />

        {/* Date/Time & Location */}
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label
              htmlFor="event-datetime"
              className="block text-sm font-semibold text-navy-900"
            >
              {type === 'lost' ? 'Lost Date & Approx. Time' : 'Found Date & Approx. Time'}{' '}
              <span className="text-rose-600">*</span>
            </label>
            <input
              id="event-datetime"
              type="datetime-local"
              required
              value={eventDateTime}
              onChange={(e) => setEventDateTime(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-navy-900 focus:border-brand-blue"
            />
          </div>

          <div>
            <label
              htmlFor="area-label"
              className="block text-sm font-semibold text-navy-900"
            >
              Approximate Area / Building <span className="text-rose-600">*</span>
            </label>
            <input
              id="area-label"
              type="text"
              required
              minLength={2}
              maxLength={160}
              value={areaLabel}
              onChange={(e) => setAreaLabel(e.target.value)}
              placeholder="e.g., Central Station Concourse / Main Library"
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-navy-900 focus:border-brand-blue"
            />
          </div>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label
              htmlFor="exact-spot"
              className="block text-sm font-semibold text-navy-900"
            >
              Exact Spot / Desk / Locker (Optional)
            </label>
            <input
              id="exact-spot"
              type="text"
              maxLength={200}
              value={exactSpot}
              onChange={(e) => setExactSpot(e.target.value)}
              placeholder="Hidden publicly for sensitive/valuable items"
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-navy-900 focus:border-brand-blue"
            />
          </div>

          <div>
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-navy-900">
                Coordinates (Optional)
              </span>
              <button
                type="button"
                onClick={handleUseLocation}
                className="inline-flex items-center gap-1 text-xs font-semibold text-brand-blue hover:underline"
              >
                <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                Use My Coordinates
              </button>
            </div>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              <input
                type="number"
                step="any"
                min={-90}
                max={90}
                value={latitude}
                onChange={(e) => setLatitude(e.target.value)}
                placeholder="Latitude"
                aria-label="Latitude"
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm text-navy-900"
              />
              <input
                type="number"
                step="any"
                min={-180}
                max={180}
                value={longitude}
                onChange={(e) => setLongitude(e.target.value)}
                placeholder="Longitude"
                aria-label="Longitude"
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm text-navy-900"
              />
            </div>
          </div>
        </div>

        <div>
          <label
            htmlFor="identifying-chars"
            className="block text-sm font-semibold text-navy-900"
          >
            Additional Identifying Characteristics <span className="text-rose-600">*</span>
          </label>
          <p className="mt-0.5 text-xs text-slate-600">
            {type === 'found'
              ? 'Hidden from public viewers and claimants—used by administrators to verify the real owner.'
              : 'Distinctive scratches, stickers, engravings, contents, or serial suffix.'}
          </p>
          <textarea
            id="identifying-chars"
            required
            minLength={3}
            maxLength={1000}
            rows={2}
            value={identifyingCharacteristics}
            onChange={(e) => setIdentifyingCharacteristics(e.target.value)}
            placeholder="e.g., Blue sticker underneath, initials engraved, red lanyard..."
            className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-navy-900 focus:border-brand-blue"
          />
        </div>

        {/* Contact Preference */}
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label
              htmlFor="contact-pref"
              className="block text-sm font-semibold text-navy-900"
            >
              Contact Preference <span className="text-rose-600">*</span>
            </label>
            <select
              id="contact-pref"
              value={contactPreference}
              onChange={(e) =>
                setContactPreference(e.target.value as ContactPreference)
              }
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-navy-900 focus:border-brand-blue"
            >
              <option value="in_app_only">In-App Notifications Only (Most Private)</option>
              <option value="email">Verified Email (Private to Admins)</option>
              <option value="phone">Phone Number (Private to Admins)</option>
            </select>
          </div>

          {contactPreference !== 'in_app_only' && (
            <div>
              <label
                htmlFor="contact-val"
                className="block text-sm font-semibold text-navy-900"
              >
                {contactPreference === 'email' ? 'Contact Email' : 'Contact Phone'}{' '}
                <span className="text-rose-600">*</span>
              </label>
              <input
                id="contact-val"
                type={contactPreference === 'email' ? 'email' : 'tel'}
                required
                value={contactValue}
                onChange={(e) => setContactValue(e.target.value)}
                placeholder={
                  contactPreference === 'email' ? 'name@example.com' : '+1-555-0100'
                }
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-navy-900 focus:border-brand-blue"
              />
            </div>
          )}
        </div>

        <label className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
          <input
            type="checkbox"
            checked={isSensitiveOrValuable}
            onChange={(e) => setIsSensitiveOrValuable(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-slate-300 text-brand-blue"
          />
          <span className="text-xs leading-relaxed text-slate-700">
            <strong className="inline-flex items-center gap-1 text-navy-900">
              <Lock className="h-3.5 w-3.5 text-brand-blue" aria-hidden="true" />
              Mark as sensitive or valuable item
            </strong>{' '}
            — Automatically redacts exact spot and coordinates from public listings.
          </span>
        </label>

        <div className="flex justify-end gap-3 pt-2">
          <Link
            to="/dashboard"
            className="rounded-xl border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-xl bg-brand-blue px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-600 disabled:opacity-60"
          >
            {submitting
              ? 'Submitting & Evaluating Matches...'
              : type === 'lost'
                ? 'Submit Lost Item Report'
                : 'Submit Found Item Report'}
          </button>
        </div>
      </form>
    </div>
  );
}
