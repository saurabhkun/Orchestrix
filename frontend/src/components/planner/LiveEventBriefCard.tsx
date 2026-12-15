import { Badge } from '@/components/ui/8bit/badge';
import { Button } from '@/components/ui/8bit/button';
import { Card } from '@/components/ui/8bit/card';
import { Input, Textarea } from '@/components/ui/8bit/input';
import { Select } from '@/components/ui/8bit/select';
import type { ConversationEventBrief, EventType } from '../../api/types';
import { formatINR } from '../../utils/format';

interface LiveEventBriefCardProps {
  brief: ConversationEventBrief;
  assumptions: string[];
  missingRequired: string[];
  readyToGenerate: boolean;
  generating: boolean;
  onChangeBrief: (updates: Partial<ConversationEventBrief>) => void;
  onGeneratePlan: () => void;
  onSwitchToForm: () => void;
}

const REQUIRED_FIELDS_COUNT = 6;

export default function LiveEventBriefCard({
  brief,
  assumptions,
  missingRequired,
  readyToGenerate,
  generating,
  onChangeBrief,
  onGeneratePlan,
  onSwitchToForm,
}: LiveEventBriefCardProps) {
  const capturedCount = REQUIRED_FIELDS_COUNT - missingRequired.length;
  const inferred = new Set(brief.inferred_fields || []);

  const isInferred = (field: string) => inferred.has(field);

  return (
    <Card className="p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b-2 border-[#1F1A17]">
        <div>
          <h3 className="font-pixel text-[20px] font-bold text-[#1F1A17] leading-none">
            Live event brief
          </h3>
          <p className="font-retro-mono text-[11px] text-[#4D433C] mt-1">
            {capturedCount} of {REQUIRED_FIELDS_COUNT} core details captured
          </p>
        </div>
        <Badge variant={readyToGenerate ? 'success' : 'secondary'} font="mono">
          {readyToGenerate ? 'Ready for 3 agents' : 'Gathering details'}
        </Badge>
      </div>

      {assumptions.length > 0 && (
        <div className="p-3 border-2 border-[#1F1A17] bg-[#EADEC9] space-y-1">
          <span className="font-retro-mono text-[10px] font-bold uppercase text-[#1F1A17] block">
            Inferred assumptions to verify
          </span>
          <ul className="space-y-0.5 font-retro-body text-xs text-[#1F1A17]">
            {assumptions.map((item, idx) => (
              <li key={idx}>• {item}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="space-y-3">
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="brief-name"
              className="block font-retro-mono text-[11px] font-bold uppercase text-[#1F1A17]"
            >
              Event title
            </label>
            {isInferred('name') && (
              <span className="font-retro-mono text-[10px] text-[#4D433C] uppercase">Inferred</span>
            )}
          </div>
          <Input
            id="brief-name"
            type="text"
            placeholder="Pending (e.g., Royal Garden Wedding)"
            value={brief.name || ''}
            disabled={generating}
            onChange={(e) => onChangeBrief({ name: e.target.value })}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-1">
              <label
                htmlFor="brief-type"
                className="block font-retro-mono text-[11px] font-bold uppercase text-[#1F1A17]"
              >
                Type
              </label>
              {isInferred('event_type') && (
                <span className="font-retro-mono text-[10px] text-[#4D433C] uppercase">Inferred</span>
              )}
            </div>
            <Select
              id="brief-type"
              value={brief.event_type || ''}
              disabled={generating}
              onChange={(e) =>
                onChangeBrief({
                  event_type: (e.target.value || null) as EventType | null,
                })
              }
            >
              <option value="">Not set yet</option>
              <option value="wedding">Wedding</option>
              <option value="birthday">Birthday</option>
              <option value="college_fest">College fest</option>
              <option value="community">Community</option>
              <option value="corporate">Corporate</option>
              <option value="other">Other</option>
            </Select>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="brief-date"
              className="block font-retro-mono text-[11px] font-bold uppercase text-[#1F1A17]"
            >
              Event date
            </label>
            <Input
              id="brief-date"
              type="date"
              value={brief.event_date || ''}
              disabled={generating}
              onChange={(e) => onChangeBrief({ event_date: e.target.value || null })}
            />
          </div>
        </div>

        <div className="space-y-1">
          <label
            htmlFor="brief-location"
            className="block font-retro-mono text-[11px] font-bold uppercase text-[#1F1A17]"
          >
            City or venue
          </label>
          <Input
            id="brief-location"
            type="text"
            placeholder="Pending (e.g., Solapur, Pune, Mumbai)"
            value={brief.location || ''}
            disabled={generating}
            onChange={(e) => onChangeBrief({ location: e.target.value })}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label
              htmlFor="brief-guests"
              className="block font-retro-mono text-[11px] font-bold uppercase text-[#1F1A17]"
            >
              Guests
            </label>
            <Input
              id="brief-guests"
              type="number"
              min="1"
              placeholder="Pending"
              value={brief.guest_count ?? ''}
              disabled={generating}
              onChange={(e) => {
                const n = Number(e.target.value);
                onChangeBrief({ guest_count: e.target.value && Number.isFinite(n) ? Math.trunc(n) : null });
              }}
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-baseline justify-between gap-1">
              <label
                htmlFor="brief-budget"
                className="block font-retro-mono text-[11px] font-bold uppercase text-[#1F1A17]"
              >
                Budget (INR)
              </label>
              {brief.total_budget && brief.total_budget >= 1000 && (
                <span className="font-retro-mono text-[10px] font-bold text-[#4D433C]">
                  {formatINR(brief.total_budget)}
                </span>
              )}
            </div>
            <Input
              id="brief-budget"
              type="number"
              min="1000"
              step="1000"
              placeholder="Pending"
              value={brief.total_budget ?? ''}
              disabled={generating}
              onChange={(e) => {
                const n = Number(e.target.value);
                onChangeBrief({ total_budget: e.target.value && Number.isFinite(n) ? n : null });
              }}
            />
          </div>
        </div>

        <div className="space-y-1">
          <label
            htmlFor="brief-preferences"
            className="block font-retro-mono text-[11px] font-bold uppercase text-[#1F1A17]"
          >
            Preferences & constraints
          </label>
          <Textarea
            id="brief-preferences"
            rows={2}
            placeholder="Food style, acoustic music, sound curfew, accessibility..."
            value={brief.preferences || ''}
            disabled={generating}
            onChange={(e) => onChangeBrief({ preferences: e.target.value })}
          />
        </div>
      </div>

      <div className="pt-3 border-t-2 border-[#1F1A17] space-y-2.5">
        <Button
          type="button"
          size="lg"
          disabled={!readyToGenerate || generating}
          onClick={onGeneratePlan}
          className="w-full"
        >
          {generating ? 'Running 3 agents...' : 'Generate 3-agent plan'}
        </Button>

        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-retro-mono text-[11px] text-[#4D433C]">
            Nothing saved until review
          </span>
          <button
            type="button"
            disabled={generating}
            onClick={onSwitchToForm}
            className="font-retro-body text-xs font-bold text-[#1F1A17] underline underline-offset-4 hover:text-[#D93A2B] cursor-pointer"
          >
            Edit in classic form
          </button>
        </div>
      </div>
    </Card>
  );
}
