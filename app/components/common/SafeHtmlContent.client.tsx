'use client';

import { useEffect, useRef } from 'react';
import DOMPurify from 'dompurify';
import { archiveImageUrls, isArchivable } from '~/utils/archiveImage';

interface SafeHtmlContentProps {
  html: string;
  className?: string;
}

export function SafeHtmlContent({ html, className }: SafeHtmlContentProps) {
  const contentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = contentRef.current;
    if (!container || !html) return;
    container.innerHTML = DOMPurify.sanitize(html);

    // Image errors do not bubble, so listen in the capture phase. Sanitizing strips inline onerror.
    // Each image tries its archived copies in turn, then is left alone.
    const handleError = (event: Event) => {
      const img = event.target;
      if (!(img instanceof HTMLImageElement)) return;
      const original = img.dataset.archiveSrc ?? img.getAttribute('src') ?? '';
      if (!isArchivable(original)) return;
      const tried = Number(img.dataset.archiveTried ?? 0);
      img.dataset.archiveSrc = original;
      img.dataset.archiveTried = String(tried + 1);
      archiveImageUrls(original)
        .then((urls) => {
          if (tried < urls.length) img.src = urls[tried];
        })
        // Hashing can fail outside secure contexts; the image then stays broken.
        .catch(() => undefined);
    };
    container.addEventListener('error', handleError, true);
    return () => container.removeEventListener('error', handleError, true);
  }, [html]);

  return <div ref={contentRef} className={className} />;
}
