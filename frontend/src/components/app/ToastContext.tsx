import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { AlertTriangle, Check, Info, X } from 'lucide-react';

export type ToastType = 'success' | 'error' | 'info';

interface ToastItem {
  id: number;
  type: ToastType;
  message: string;
}

interface ToastContextValue {
  showToast: (message: string, type?: ToastType) => void;
}

const ToastContext = createContext<ToastContextValue>({
  showToast: () => {},
});

let nextToastId = 1;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (message: string, type: ToastType = 'info') => {
      const id = nextToastId++;
      setToasts((prev) => [...prev, { id, type, message }]);
      window.setTimeout(() => {
        dismiss(id);
      }, 4000);
    },
    [dismiss]
  );

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}

      <div
        aria-live="polite"
        aria-atomic="true"
        className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none"
      >
        {toasts.map((toast) => {
          const styleMap = {
            success: 'bg-[#A8D5A2] text-[#1F1A17]',
            error: 'bg-[#FDE6E2] text-[#1F1A17] border-l-[6px] border-l-[#D93A2B]',
            info: 'bg-[#B8A1FF] text-[#1F1A17]',
          } as const;
          const Icon =
            toast.type === 'success' ? Check : toast.type === 'error' ? AlertTriangle : Info;

          return (
            <div
              key={toast.id}
              role="status"
              className={`pointer-events-auto border-2 border-[#1F1A17] shadow-[4px_4px_0_0_#1F1A17] px-3.5 py-2.5 flex items-start justify-between gap-3 ${styleMap[toast.type]}`}
            >
              <div className="flex items-start gap-2 min-w-0">
                <Icon size={15} className="shrink-0 mt-0.5 text-[#1F1A17]" aria-hidden="true" />
                <span className="font-retro-body text-xs font-bold leading-snug">{toast.message}</span>
              </div>
              <button
                type="button"
                onClick={() => dismiss(toast.id)}
                aria-label="Dismiss notification"
                className="p-0.5 hover:bg-[#1F1A17]/10 shrink-0 cursor-pointer"
              >
                <X size={13} />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);
