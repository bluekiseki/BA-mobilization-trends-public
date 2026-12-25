import { sheetIconStyle } from '~/utils/iconImage';

interface IconImageProps {
  /** A value of `IconData`: base64 WebP, a blob URL, or an icon on a sheet. */
  value: string;
  /** Set one side only (`w-full`, or `h-full w-auto max-w-none`); the other follows the icon's own proportions. */
  className: string;
  alt?: string;
}

/** Draws one icon of `IconData`, whichever way it is stored. */
export function IconImage({ value, className, alt = '' }: IconImageProps) {
  const style = sheetIconStyle(value);
  if (style) return <span role={alt ? 'img' : undefined} aria-label={alt || undefined} className={`block shrink-0 ${className}`} style={style} />;
  return <img src={value.startsWith('blob:') ? value : `data:image/webp;base64,${value}`} alt={alt} loading="lazy" decoding="async" className={`shrink-0 ${className}`} />;
}
