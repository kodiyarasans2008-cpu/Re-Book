import { useState } from 'react';
import { BookOpen } from 'lucide-react';

interface BookImageProps {
  src?: string | null;
  alt: string;
  title?: string;
  className?: string;
}

export function BookImage({ src, alt, title, className = '' }: BookImageProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-emerald-50 to-slate-100 text-emerald-900 p-4 text-center ${className}`}
      >
        <BookOpen className="w-8 h-8 text-emerald-700/70 mb-2" />
        <span className="text-xs font-medium line-clamp-2">{title || alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
