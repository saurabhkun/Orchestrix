import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Sparkles } from 'lucide-react';
import EventPlannerFlow from '../components/EventPlannerFlow';

export default function Planner() {
  const navigate = useNavigate();

  return (
    <div className="p-6 sm:p-8 max-w-5xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={() => navigate('/events')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#66717A] hover:text-[#164B3D] transition-colors mb-2 cursor-pointer"
          >
            <ArrowLeft size={14} />
            <span>Back to My Events</span>
          </button>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-black text-[#17252B] tracking-tight">Event Planner</h1>
            <span className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[#E5EFE8] text-[#164B3D] border border-[#CCE4DA] inline-flex items-center gap-1">
              <Sparkles size={11} /> Three-Agent Draft
            </span>
          </div>
          <p className="text-xs font-semibold text-[#66717A] mt-0.5">
            Build manually from scratch or generate a constraint-verified plan with Mastermind, Workhorse, and Devil&apos;s Advocate.
          </p>
        </div>
      </div>

      <div className="bg-white rounded-3xl border border-[#E2E6DC] p-6 sm:p-8 shadow-xs">
        <EventPlannerFlow
          variant="page"
          onCancel={() => navigate('/events')}
          onCreated={() => navigate('/dashboard')}
        />
      </div>
    </div>
  );
}
