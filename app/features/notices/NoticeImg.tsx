import { useEffect, useState } from 'react';
import { archiveImageUrls, isArchivable } from '~/utils/archiveImage';

interface NoticeImgProps {
  src: string;
  className?: string;
}

/** Shows the original image and tries the archived copies in turn if it fails to load. */
export function NoticeImg({ src, className }: NoticeImgProps) {
  const [current, setCurrent] = useState(src);
  const [tried, setTried] = useState(0);

  useEffect(() => {
    setCurrent(src);
    setTried(0);
  }, [src]);

  const handleError = () => {
    if (!isArchivable(src)) return;
    // Hashing can fail outside secure contexts; the image then stays broken.
    archiveImageUrls(src)
      .then((urls) => {
        if (tried >= urls.length) return;
        setCurrent(urls[tried]);
        setTried(tried + 1);
      })
      .catch(() => undefined);
  };

  return <img src={current} alt="" className={className} onError={handleError} />;
}
