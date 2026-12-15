import { X } from 'lucide-react';
import EventPlannerFlow from './EventPlannerFlow';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onCreated?: (newEvent: unknown) => void;
}

export default function CreateEventModal({ isOpen, onClose, onCreated }: Props) {
  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-event-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F1A17]/60 p-4 overflow-y-auto"
    >
      <div className="bg-[#FBF5E9] max-w-3xl w-full p-5 sm:p-7 shadow-[6px_6px_0_0_#1F1A17] border-2 border-[#1F1A17] my-8 max-h-[90vh] flex flex-col gap-4">
        <div className="flex items-start justify-between gap-4 pb-4 border-b-2 border-[#1F1A17] shrink-0">
          <div>
            <h2
              id="create-event-modal-title"
              className="font-pixel text-[24px] font-bold text-[#1F1A17] leading-none"
            >
              Create event
            </h2>
            <p className="font-retro-body text-xs text-[#4D433C] mt-1.5">
              Start manually with an empty baseline or generate a three-agent draft for review.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close create event dialog"
            className="w-9 h-9 border-2 border-[#1F1A17] bg-[#F3E9D7] text-[#1F1A17] hover:bg-[#FF6B35] flex items-center justify-center cursor-pointer shrink-0"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <EventPlannerFlow
          variant="modal"
          onCancel={onClose}
          onCreated={(newEvent) => {
            onCreated?.(newEvent);
            onClose();
          }}
        />
      </div>
    </div>
  );
}
