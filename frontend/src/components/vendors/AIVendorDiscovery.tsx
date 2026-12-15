import { useState } from 'react';
import { ExternalLink, Globe, MapPin, Phone, Plus, Sparkles } from 'lucide-react';
import api from '../../api/client';
import type {
  GooglePlaceResult,
  RankedVendorRecommendation,
  VendorDiscoverResponse,
  VendorRequirements,
} from '../../api/types';
import { Badge } from '@/components/ui/8bit/badge';
import { Button } from '@/components/ui/8bit/button';
import { Card } from '@/components/ui/8bit/card';
import { Input } from '@/components/ui/8bit/input';
import { ErrorState, LoadingState } from '@/components/app/StateNotice';
import { formatINR } from '../../utils/format';

interface AIVendorDiscoveryProps {
  eventId?: string | null;
  savedPlaceIds: Set<string>;
  placeDetailsById: Record<string, GooglePlaceResult>;
  loadingPlaceIds: Record<string, boolean>;
  onLoadContactDetails: (placeId: string) => void;
  onShortlistPlace: (place: GooglePlaceResult) => void;
}

const EXAMPLE_PROMPT =
  'Find 5 modern wedding decorators near JW Marriott Pune for 600 guests within ₹5 lakh.';

const REFINEMENT_CHIPS = [
  'Show me more affordable options.',
  'Only show vendors with websites.',
  'Find decorators with floral experience.',
];

function toTelHref(phone?: string | null): string | null {
  if (!phone) return null;
  const cleaned = phone.replace(/[^\d+]/g, '');
  return cleaned ? `tel:${cleaned}` : null;
}

function toSafeHttpUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : null;
}

export default function AIVendorDiscovery({
  eventId,
  savedPlaceIds,
  placeDetailsById,
  loadingPlaceIds,
  onLoadContactDetails,
  onShortlistPlace,
}: AIVendorDiscoveryProps) {
  const [prompt, setPrompt] = useState('');
  const [history, setHistory] = useState<{ role: 'user' | 'assistant'; content: string }[]>([]);
  const [requirements, setRequirements] = useState<VendorRequirements | null>(null);
  const [response, setResponse] = useState<VendorDiscoverResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [compareIds, setCompareIds] = useState<string[]>([]);

  const runDiscovery = async (rawPrompt: string, resetContext = false) => {
    const trimmed = rawPrompt.trim();
    if (!trimmed || loading) return;

    setLoading(true);
    setError(null);
    const activeHistory = resetContext ? [] : history;
    const activeReqs = resetContext ? null : requirements;

    try {
      const res = await api.discoverVendorsAI({
        prompt: trimmed,
        history: activeHistory.slice(-6),
        current_requirements: activeReqs,
        event_id: eventId || undefined,
      });
      setResponse(res);
      setRequirements(res.extracted_requirements);
      setCompareIds([]);
      setPrompt('');

      const nextHist = [
        ...activeHistory,
        { role: 'user' as const, content: trimmed },
        ...(res.follow_up_question
          ? [{ role: 'assistant' as const, content: res.follow_up_question }]
          : []),
      ];
      setHistory(nextHist.slice(-8));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'AI vendor discovery failed.');
    } finally {
      setLoading(false);
    }
  };

  const toggleCompare = (placeId: string) => {
    setCompareIds((prev) => {
      if (prev.includes(placeId)) {
        return prev.filter((id) => id !== placeId);
      }
      if (prev.length >= 3) return prev;
      if (!placeDetailsById[placeId]) {
        onLoadContactDetails(placeId);
      }
      return [...prev, placeId];
    });
  };

  const recommendations: RankedVendorRecommendation[] = response?.recommendations || [];
  const comparedItems = recommendations.filter((r) => compareIds.includes(r.place.place_id));

  return (
    <Card className="p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b-2 border-[#1F1A17]">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles size={17} aria-hidden="true" />
            <h2 className="font-pixel text-[22px] font-bold text-[#1F1A17] leading-none">
              AI Vendor Discovery &amp; Ranking
            </h2>
          </div>
          <p className="font-retro-body text-xs text-[#4D433C] mt-1">
            Describe what you need naturally. Real businesses come from Google Places; relevance scores and explanations are AI-assisted.
          </p>
        </div>

        {response && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              setResponse(null);
              setRequirements(null);
              setHistory([]);
              setCompareIds([]);
            }}
          >
            New Search
          </Button>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          runDiscovery(prompt, !requirements);
        }}
        className="flex flex-col sm:flex-row gap-2"
      >
        <Input
          aria-label="Describe vendor requirements in natural language"
          placeholder={
            response?.needs_clarification
              ? response.follow_up_question || 'Answer the question above...'
              : 'e.g., Find 5 modern wedding decorators near JW Marriott Pune for 600 guests within ₹5 lakh'
          }
          value={prompt}
          disabled={loading}
          onChange={(e) => setPrompt(e.target.value)}
        />
        <Button type="submit" disabled={loading || !prompt.trim()}>
          <Sparkles size={14} aria-hidden="true" />
          {loading ? 'Discovering...' : response ? 'Refine / Search' : 'Discover Vendors'}
        </Button>
      </form>

      {!response && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-retro-mono text-[10px] uppercase text-[#4D433C]">Try:</span>
          <button
            type="button"
            disabled={loading}
            onClick={() => runDiscovery(EXAMPLE_PROMPT, true)}
            className="px-2.5 py-1 border-2 border-[#1F1A17] bg-[#F3E9D7] hover:bg-[#EADEC9] font-retro-body text-xs text-[#1F1A17] cursor-pointer text-left"
          >
            {EXAMPLE_PROMPT}
          </button>
        </div>
      )}

      {loading && <LoadingState message="Extracting requirements and ranking real Google Places..." />}
      {error && <ErrorState message={error} />}

      {response?.fallback_reason && (
        <div className="px-3 py-1.5 border-2 border-[#1F1A17] bg-[#EADEC9] font-retro-mono text-[11px] text-[#4D433C]">
          {response.fallback_reason}
        </div>
      )}

      {/* Extracted Requirements */}
      {requirements && (
        <div className="p-3 border-2 border-[#1F1A17] bg-[#F3E9D7] flex flex-wrap items-center gap-2 font-retro-mono text-[11px]">
          <span className="font-bold uppercase text-[#1F1A17]">Understood:</span>
          {requirements.category && <Badge variant="outline" font="mono">Category: {requirements.category}</Badge>}
          {requirements.location && <Badge variant="outline" font="mono">Near: {requirements.location}</Badge>}
          {requirements.budget_inr ? (
            <Badge variant="outline" font="mono">Budget: {formatINR(requirements.budget_inr)}</Badge>
          ) : null}
          {requirements.guest_count ? (
            <Badge variant="outline" font="mono">Guests: {requirements.guest_count}</Badge>
          ) : null}
          {requirements.affordable_only && <Badge variant="secondary" font="mono">Affordable focus</Badge>}
          {requirements.require_website && <Badge variant="secondary" font="mono">Website required</Badge>}
        </div>
      )}

      {/* Clarification Question */}
      {response?.needs_clarification && response.follow_up_question && (
        <div className="p-3.5 border-2 border-[#1F1A17] bg-[#B8A1FF]/30 font-retro-body text-sm text-[#1F1A17]">
          <strong>Follow-up question:</strong> {response.follow_up_question}
        </div>
      )}

      {/* Conversational Refinements */}
      {response && !response.needs_clarification && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-retro-mono text-[10px] uppercase text-[#4D433C]">Refine:</span>
          {REFINEMENT_CHIPS.map((chip) => (
            <button
              key={chip}
              type="button"
              disabled={loading}
              onClick={() => runDiscovery(chip, false)}
              className="px-2.5 py-1 border-2 border-[#1F1A17] bg-[#FBF5E9] hover:bg-[#F3E9D7] font-retro-body text-xs text-[#1F1A17] cursor-pointer"
            >
              {chip}
            </button>
          ))}
        </div>
      )}

      {/* Ranked Recommendations */}
      {recommendations.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 font-retro-mono text-xs text-[#4D433C]">
            <span>{recommendations.length} ranked recommendations</span>
            <span>Select up to 3 vendors to compare side by side</span>
          </div>

          <ul className="space-y-3">
            {recommendations.map((rec, idx) => {
              const cached = placeDetailsById[rec.place.place_id];
              const merged = cached ? { ...rec.place, ...cached } : rec.place;
              const isAdded = savedPlaceIds.has(merged.place_id);
              const isCompared = compareIds.includes(merged.place_id);
              const phone = merged.national_phone || merged.international_phone;
              const tel = toTelHref(merged.international_phone || merged.national_phone);
              const web = toSafeHttpUrl(merged.website_uri);
              const maps = toSafeHttpUrl(merged.google_maps_uri);

              return (
                <li
                  key={merged.place_id}
                  className="p-4 border-2 border-[#1F1A17] bg-[#F3E9D7] space-y-2.5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="default" font="mono">
                          #{idx + 1} · AI Score {rec.ai_relevance_score}/100
                        </Badge>
                        <span className="font-retro-body text-base font-bold text-[#1F1A17]">
                          {merged.business_name}
                        </span>
                        {merged.category && <Badge variant="outline" font="mono">{merged.category}</Badge>}
                      </div>
                      <p className="font-retro-body text-xs text-[#4D433C] flex items-start gap-1.5">
                        <MapPin size={12} className="shrink-0 mt-0.5 text-[#1F1A17]" aria-hidden="true" />
                        <span>{merged.address || 'Address unavailable'}</span>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <label className="inline-flex items-center gap-1.5 font-retro-mono text-[11px] cursor-pointer px-2 py-1 border-2 border-[#1F1A17] bg-[#FBF5E9]">
                        <input
                          type="checkbox"
                          checked={isCompared}
                          disabled={!isCompared && compareIds.length >= 3}
                          onChange={() => toggleCompare(merged.place_id)}
                        />
                        Compare
                      </label>
                      {isAdded ? (
                        <Button type="button" size="sm" variant="outline" disabled>
                          Shortlisted
                        </Button>
                      ) : (
                        <Button type="button" size="sm" onClick={() => onShortlistPlace(merged)}>
                          <Plus size={13} aria-hidden="true" />
                          Shortlist &amp; Enquire
                        </Button>
                      )}
                    </div>
                  </div>

                  {/* AI Match Reasons */}
                  <div className="text-xs font-retro-body text-[#1F1A17]">
                    <span className="font-retro-mono text-[10px] font-bold uppercase text-[#4D433C] mr-1.5">
                      Why it matches:
                    </span>
                    {rec.match_reasons.join(' ')}
                  </div>

                  {/* Verified Google Facts + Lazy Contact Details */}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-retro-mono text-[11px] pt-1 border-t border-[#1F1A17]/20">
                    {merged.rating !== null && merged.rating !== undefined && (
                      <span className="text-[#1F1A17]">
                        Google Rating: {merged.rating.toFixed(1)}
                        {merged.review_count ? ` (${merged.review_count})` : ''}
                      </span>
                    )}
                    {cached ? (
                      tel && phone ? (
                        <a href={tel} className="inline-flex items-center gap-1 font-bold text-[#1F1A17] underline hover:text-[#FF6B35]">
                          <Phone size={11} aria-hidden="true" />
                          {phone}
                        </a>
                      ) : (
                        <span className="text-[#4D433C]">Phone number unavailable</span>
                      )
                    ) : (
                      <button
                        type="button"
                        disabled={Boolean(loadingPlaceIds[merged.place_id])}
                        onClick={() => onLoadContactDetails(merged.place_id)}
                        className="font-bold text-[#1F1A17] underline hover:text-[#FF6B35] cursor-pointer"
                      >
                        {loadingPlaceIds[merged.place_id] ? 'Loading contact...' : 'View contact details'}
                      </button>
                    )}
                    {web && (
                      <a href={web} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-bold text-[#1F1A17] underline hover:text-[#FF6B35]">
                        <Globe size={11} aria-hidden="true" />
                        Website
                      </a>
                    )}
                    {maps && (
                      <a href={maps} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-bold text-[#1F1A17] underline hover:text-[#FF6B35]">
                        Open in Google Maps
                        <ExternalLink size={11} aria-hidden="true" />
                      </a>
                    )}
                  </div>

                  <p className="font-retro-mono text-[10px] text-[#4D433C]">{rec.caution_note}</p>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* Side-by-Side Comparison */}
      {comparedItems.length >= 2 && (
        <div className="p-4 border-2 border-[#1F1A17] bg-[#FBF5E9] space-y-3 overflow-x-auto">
          <h3 className="font-pixel text-[18px] font-bold text-[#1F1A17] leading-none">
            Side-by-Side Vendor Comparison ({comparedItems.length})
          </h3>
          <table className="w-full text-left border-collapse font-retro-mono text-xs">
            <thead>
              <tr className="border-b-2 border-[#1F1A17]">
                <th className="py-2 pr-3">Attribute</th>
                {comparedItems.map((c) => (
                  <th key={c.place.place_id} className="py-2 pr-3 font-bold">
                    {c.place.business_name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1F1A17]/20">
              <tr>
                <td className="py-2 pr-3 text-[#4D433C]">AI Match Score</td>
                {comparedItems.map((c) => (
                  <td key={c.place.place_id} className="py-2 pr-3 font-bold">
                    {c.ai_relevance_score}/100
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-2 pr-3 text-[#4D433C]">Google Rating</td>
                {comparedItems.map((c) => {
                  const p = placeDetailsById[c.place.place_id] || c.place;
                  return (
                    <td key={c.place.place_id} className="py-2 pr-3">
                      {p.rating ? `${p.rating.toFixed(1)} (${p.review_count || 0})` : 'Not available'}
                    </td>
                  );
                })}
              </tr>
              <tr>
                <td className="py-2 pr-3 text-[#4D433C]">Phone</td>
                {comparedItems.map((c) => {
                  const p = placeDetailsById[c.place.place_id] || c.place;
                  return (
                    <td key={c.place.place_id} className="py-2 pr-3">
                      {p.national_phone || p.international_phone || 'Unavailable'}
                    </td>
                  );
                })}
              </tr>
              <tr>
                <td className="py-2 pr-3 text-[#4D433C]">Website</td>
                {comparedItems.map((c) => {
                  const p = placeDetailsById[c.place.place_id] || c.place;
                  return (
                    <td key={c.place.place_id} className="py-2 pr-3">
                      {p.website_uri ? 'Listed' : 'Not listed'}
                    </td>
                  );
                })}
              </tr>
              <tr>
                <td className="py-2 pr-3 text-[#4D433C]">Pricing / Availability</td>
                {comparedItems.map((c) => (
                  <td key={c.place.place_id} className="py-2 pr-3 text-[#4D433C]">
                    Enquire directly
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {response?.attribution_notice && (
        <p className="font-retro-mono text-[10px] text-[#4D433C]">
          {response.attribution_notice}
        </p>
      )}
    </Card>
  );
}
