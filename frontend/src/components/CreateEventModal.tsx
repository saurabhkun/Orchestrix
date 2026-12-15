import { X } from 'lucide-react';
import EventPlannerFlow from './EventPlannerFlow';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onCreated?: (newEvent: any) => void;
}

export default function CreateEventModal({ isOpen, onClose, onCreated }: Props) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-3xl w-full p-6 sm:p-8 shadow-2xl border border-gray-100 my-8 max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between pb-4 border-b border-gray-100 shrink-0">
          <div>
            <h2 className="text-xl font-black text-[#17252B] tracking-tight">Create New Event</h2>
            <p className="text-xs text-gray-500 mt-0.5">
              Choose your preferred workflow: build manually from scratch or orchestrate with our three AI agents.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl flex items-center justify-center text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors cursor-pointer"
          >
            <X size={18} />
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
