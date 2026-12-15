import { ORCHESTRIX_BRAND, SHARED_CONTAINER_CLASS } from '../../data/landingContent';
import { PixelBrandMark } from './PixelIcons';

const CURRENT_YEAR = new Date().getFullYear();

export default function LandingFooter() {
  return (
    <footer className="border-t-2 border-[#1F1A17] bg-[#F3E9D7] py-6">
      <div
        className={`${SHARED_CONTAINER_CLASS} flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3`}
      >
        <div className="flex items-center gap-2.5">
          <PixelBrandMark />
          <span className="font-pixel text-[16px] font-bold text-[#1F1A17]">
            {ORCHESTRIX_BRAND.fullName}
          </span>
        </div>

        <p className="font-retro-mono text-[12px] text-[#4D433C]">
          Deterministic constraint planning. © {CURRENT_YEAR} {ORCHESTRIX_BRAND.fullName}.
        </p>
      </div>
    </footer>
  );
}
