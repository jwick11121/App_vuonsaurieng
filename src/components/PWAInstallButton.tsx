import React, {useState} from 'react';
import {Download, Share, X} from 'lucide-react';
import {usePWAInstall} from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  onFallbackGuide?: () => void;
  variant?: 'header' | 'card';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  onFallbackGuide,
  variant = 'header',
}) => {
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={
          variant === 'card'
            ? 'inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#235337] dark:bg-[#68B684] text-white dark:text-[#0F1812] text-sm font-semibold hover:opacity-90 active:scale-[0.98] transition whitespace-nowrap shrink-0'
            : 'inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-xl bg-[#235337] dark:bg-[#68B684] text-white dark:text-[#0F1812] text-xs font-semibold hover:opacity-90 active:scale-[0.98] transition whitespace-nowrap shrink-0'
        }
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>Cài App Android</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 rounded-xl border border-[#DCE2D6] dark:border-[#26352B] text-xs font-semibold text-[#18241C] dark:text-[#E9EFEA] hover:bg-black/5 dark:hover:bg-white/5 transition whitespace-nowrap shrink-0"
        >
          <Share className="w-3.5 h-3.5 shrink-0" />
          <span>Cài lên máy</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#18221B] border border-[#DCE2D6] dark:border-[#26352B] p-6 shadow-xl">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-[#18241C] dark:text-[#E9EFEA]">
                  Thêm vào màn hình chính
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Đóng"
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[#5A685E] hover:bg-black/5 dark:hover:bg-white/5"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="mt-3 text-sm text-[#5A685E] dark:text-[#8FA195] leading-relaxed">
                1. Nhấn biểu tượng <strong>Chia sẻ (Share)</strong> trên thanh Safari.<br />
                2. Cuộn xuống và chọn <strong>Thêm vào MH chính (Add to Home Screen)</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full min-h-[44px] rounded-xl bg-[#235337] dark:bg-[#68B684] text-white dark:text-[#0F1812] text-sm font-semibold"
              >
                Đã hiểu
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  if (onFallbackGuide) {
    return (
      <button
        type="button"
        onClick={onFallbackGuide}
        className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-xl border border-[#DCE2D6] dark:border-[#26352B] bg-white dark:bg-[#18221B] text-xs font-semibold text-[#18241C] dark:text-[#E9EFEA] hover:bg-black/5 dark:hover:bg-white/5 transition whitespace-nowrap shrink-0"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>Cài Android</span>
      </button>
    );
  }

  return null;
};
