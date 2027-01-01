import { Shield } from 'lucide-react';
import { useState } from 'react';
import { ASSETS } from '../lib/assets';

export function BrandMark({ size = 'md', showWordmark = true }: { size?: 'sm' | 'md' | 'lg'; showWordmark?: boolean }) {
  const [imgError, setImgError] = useState(false);
  const dim = size === 'sm' ? 'h-8 w-8' : size === 'lg' ? 'h-12 w-12' : 'h-9 w-9';

  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">
      {!imgError ? (
        <img
          src={ASSETS.emblem}
          alt="GH LEAGUES crest"
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className={`${dim} rounded-md object-cover bg-[#08080A] border border-[#27272F]`}
        />
      ) : (
        <span className={`${dim} rounded-md bg-[#17171C] border border-[#F5B82E]/40 flex items-center justify-center`}>
          <Shield className="w-5 h-5 text-[#F5B82E]" />
        </span>
      )}
      {showWordmark && (
        <span className={`font-display font-extrabold tracking-wide text-[#F5F5F7] ${size === 'lg' ? 'text-3xl' : size === 'sm' ? 'text-xl' : 'text-2xl'}`}>
          GH <span className="text-[#F5B82E]">LEAGUES</span>
        </span>
      )}
    </span>
  );
}
