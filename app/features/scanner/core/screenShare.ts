import { useEffect, useRef } from 'react';

/** Whether the browser can capture a screen (desktop browsers only). Read after mount so server and first client render match. */
export const canShareScreen = (): boolean => typeof navigator.mediaDevices?.getDisplayMedia === 'function';

/** Ref for a `<video>` that plays `stream`; the stream is detached again on change and unmount. */
export function useStreamVideo(stream: MediaStream | null) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const element = video.current;
    if (!element) return;
    element.srcObject = stream;
    return () => {
      element.srcObject = null;
    };
  }, [stream]);
  return video;
}
