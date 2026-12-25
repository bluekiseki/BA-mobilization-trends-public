import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { createPortal } from 'react-dom';
import { HiOutlineComputerDesktop, HiXMark } from 'react-icons/hi2';
import { Link } from 'react-router';
import { ConfirmDialog } from '~/components/ui/ConfirmDialog';
import { Checkbox } from '~/components/ui/Checkbox';
import { PlainNumberInput } from '~/components/ui/PlainNumberInput';
import { ScanProgressPanel } from '~/components/common/ScanProgressPanel';
import { Tabs } from '~/components/ui/Tabs';
import { DataCollectionBanner } from '../core/DataCollectionBanner';
import { ScannerItemIcon } from './ScannerItemIcon';
import { cdn } from '~/utils/cdn';
import { DropZone } from '../core/DropZone';
import { resolveIconName } from '../core/iconLoader';
import { canShareScreen, useStreamVideo } from '../core/screenShare';
import { useItemReview } from '~/lib/item-scanner-review/useItemReview';
import { liveCellKey, useItemScanController } from '~/lib/item-scanner-v2/useItemScanController';
import { localeLink } from '~/utils/localeLink';
import { Button } from '~/components/ui/Button';

const secondary =
  'inline-flex h-9 items-center justify-center gap-1.5 rounded border border-neutral-300 bg-white px-3 text-sm font-semibold text-neutral-900 dark:text-neutral-100 hover:border-ba-btn-blue-dark dark:border-neutral-600 dark:bg-neutral-900 dark:hover:border-ba-btn-blue disabled:cursor-not-allowed disabled:opacity-50';
const muted = 'text-sm text-neutral-600 dark:text-neutral-400';
const field = 'rounded border border-neutral-300 bg-transparent px-2 py-1 dark:border-neutral-600';
const check = 'size-4 shrink-0 cursor-pointer accent-neutral-900 dark:accent-ba-btn-blue';

type Scan = ReturnType<typeof useItemScanController>;

function clock(ms: number | null) {
  if (ms == null || !Number.isFinite(ms)) return '—';
  const seconds = Math.max(0, Math.round(ms / 1000));
  return [Math.floor(seconds / 60), seconds % 60].map((v) => String(v).padStart(2, '0')).join(':');
}

function Inputs({ scan, reset }: { scan: Scan; reset: () => void }) {
  const [contribute, setContribute] = useState(false);
  const { t } = useTranslation('planner', { keyPrefix: 'itemScannerV2' });
  const canShare = canShareScreen();
  const { addFiles, isSharing } = scan;
  useEffect(() => {
    function paste(event: ClipboardEvent) {
      const files = event.clipboardData?.files;
      if (!files?.length || isSharing) return;
      event.preventDefault();
      addFiles(files, contribute);
    }
    window.addEventListener('paste', paste);
    return () => window.removeEventListener('paste', paste);
  }, [addFiles, isSharing, contribute]);

  const empty = scan.queue.length === 0;
  const share = (
    <button
      type="button"
      className={empty || isSharing ? secondary : `${secondary} size-10! shrink-0 px-0!`}
      aria-label={t(isSharing ? 'stopShare' : 'share')}
      disabled={!isSharing && (!canShare || scan.status === 'scanning')}
      title={canShare ? t('shareHint') : t('unsupported')}
      onClick={() => (isSharing ? scan.stopScreenShare() : void scan.startScreenShare(t('shareName')))}
    >
      <HiOutlineComputerDesktop className="size-4" aria-hidden />
      {(empty || isSharing) && t(isSharing ? 'stopShare' : 'share')}
    </button>
  );
  const busy = scan.status === 'scanning' || scan.status === 'queued';
  const banner = (
    <DataCollectionBanner
      inline={{ label: t('optIn'), privacy: t('privacy') }}
      allowDataCollection={contribute}
      onToggle={(enabled) => {
        if (!enabled) scan.revokeContribution();
        setContribute(enabled);
      }}
    />
  );
  return (
    <section className={empty ? 'space-y-3' : 'space-y-2'}>
      {isSharing ? (
        <div className="flex flex-wrap items-center gap-3">
          {share}
          <p className={muted}>{t('shareHint')}</p>
          <span className="ml-auto text-xs text-neutral-500 tabular-nums dark:text-neutral-400">
            {t('elapsed')} {clock(scan.progress.elapsedMs)}
          </span>
        </div>
      ) : (
        <DropZone
          disabled={false}
          exampleSrc={empty ? cdn('/item-scanner/example-scan.mp4') : undefined}
          multiple
          accept="image/*,video/*"
          onFiles={(files) => addFiles(files, contribute)}
          compact={{
            title: empty ? t('uploadTitle') : undefined,
            label: t('files'),
            hint: t('dropHint'),
            thumbnails: !empty && (
              <ul aria-label={t('queue')} className="flex w-max gap-1">
                {scan.queue.map((file, index) => (
                  <li key={file.id} className="flex">
                    <SourceThumbnail file={file} index={index} />
                  </li>
                ))}
              </ul>
            ),
            caption: empty ? t('guide') : undefined,
            rejected: t('failed'),
            secondaryAction: canShare ? share : undefined,
          }}
        />
      )}
      {empty && !canShare && <p className="text-xs text-neutral-500 dark:text-neutral-400">{t('unsupported')}</p>}
      {busy && !isSharing && <ScanProgress scan={scan} />}
      {banner}
      {!isSharing && !empty && !busy && (
        <button type="button" className="ml-auto block text-xs text-neutral-500 underline underline-offset-2 dark:text-neutral-400" onClick={reset}>
          {t('clear')}
        </button>
      )}
    </section>
  );
}

function RecognitionOverlay({ frame }: { frame: Scan['liveOverlay'] }) {
  if (!frame?.cells.length || frame.width <= 0 || frame.height <= 0) return null;
  return (
    <svg aria-hidden="true" viewBox={`0 0 ${frame.width} ${frame.height}`} preserveAspectRatio="xMidYMid meet" className="pointer-events-none absolute inset-0 size-full">
      {frame.cells.map(({ id, x, y, width, height, quantity, uncertain }) => {
        const label = quantity == null ? '?' : String(quantity);
        const fontSize = Math.min(height * 0.29, width * 0.24, width / (label.length * 0.72 + 0.6));
        const badgeWidth = fontSize * (label.length * 0.72 + 0.6);
        const radius = Math.min(width, height) * 0.07;
        return (
          <g key={id} transform={`translate(${x} ${y})`} className={uncertain || quantity == null ? 'text-amber-300' : 'text-ba-btn-blue'}>
            <rect width={width} height={height} rx={radius} fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
            <rect width={badgeWidth} height={fontSize * 1.25} rx={radius} className="fill-neutral-950/90" />
            <text x={badgeWidth / 2} y={fontSize * 0.98} textAnchor="middle" fontSize={fontSize} fill="currentColor" className="font-bold tabular-nums">
              {label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function SharePreview({ scan, iconMap }: { scan: Scan; iconMap: ReturnType<typeof useItemReview>['iconMap'] }) {
  const { t, i18n } = useTranslation('planner', { keyPrefix: 'itemScannerV2' });
  const video = useStreamVideo(scan.shareStream);
  // Lay out every cell seen during the share at its tracked row/column, like the in-game inventory grid.
  // Each tracking segment is its own block under a divider: after a loss its rows cannot be placed against the earlier ones.
  const cells = scan.liveItems.flatMap((cell) => {
    const icon = cell.iconKey && iconMap.get(cell.iconKey);
    return icon ? [{ ...cell, icon, key: liveCellKey(cell) }] : [];
  });
  const blocks = [...Map.groupBy(cells, (cell) => cell.block).entries()].sort(([left], [right]) => left - right);
  const minCol = Math.min(...cells.map((cell) => cell.col));
  const columns = cells.length ? Math.max(...cells.map((cell) => cell.col)) - minCol + 1 : 0;
  const visibleKeys = new Set(scan.liveVisibleKeys);
  const visibleSignature = scan.liveVisibleKeys.join(',');

  // Follow the in-game scroll: keep the cells visible in the latest frame inside the panel's scroll area.
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const container = scroller.current;
    if (!container || !visibleSignature) return;
    const visible = [...container.querySelectorAll<HTMLElement>('[data-visible="true"]')];
    if (!visible.length) return;
    const box = container.getBoundingClientRect();
    const top = Math.min(...visible.map((element) => element.getBoundingClientRect().top)) - box.top + container.scrollTop;
    const bottom = Math.max(...visible.map((element) => element.getBoundingClientRect().bottom)) - box.top + container.scrollTop;
    const target = bottom - top > container.clientHeight ? top : Math.min(top, Math.max(container.scrollTop, bottom - container.clientHeight));
    if (Math.abs(target - container.scrollTop) > 1) container.scrollTo({ top: target - 4, behavior: 'smooth' });
  }, [visibleSignature]);

  return (
    <section className="grid items-start gap-4 md:grid-cols-[minmax(0,1fr)_16rem] lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="relative aspect-video max-h-[55dvh] w-full overflow-hidden rounded bg-black">
        <video ref={video} autoPlay muted playsInline aria-label={t('shareName')} className="absolute inset-0 size-full object-contain" />
        <RecognitionOverlay frame={scan.liveOverlay} />
      </div>
      <div>
        <h2 className="border-b border-neutral-200 pb-2 text-sm font-bold dark:border-neutral-700">{t('liveItems')}</h2>
        {!cells.length && (
          <p role="status" className={`py-3 ${muted}`}>
            {t('waiting')}
          </p>
        )}
        <div ref={scroller} className="max-h-[55dvh] overflow-y-auto">
          {blocks.map(([block, blockCells], index) => {
            const minRow = Math.min(...blockCells.map((cell) => cell.row));
            return (
              <div
                key={block}
                className={`grid w-max gap-1 py-2 ${index > 0 ? 'border-t border-dashed border-neutral-300 dark:border-neutral-700' : ''}`}
                style={{ gridTemplateColumns: `repeat(${columns}, auto)` }}
              >
                {blockCells.map(({ key, row, col, icon, quantity, uncertain }) => {
                  const name = resolveIconName(icon, i18n.language);
                  return (
                    <div
                      key={key}
                      data-visible={visibleKeys.has(key)}
                      title={`${name} · ${quantity?.toLocaleString() ?? '?'}`}
                      className={`rounded ${uncertain ? 'ring-2 ring-amber-500' : ''}`}
                      style={{ gridRow: row - minRow + 1, gridColumn: col - minCol + 1 }}
                    >
                      <ScannerItemIcon inventoryKey={icon.inventoryKey} amount={quantity ?? '?'} size={11} />
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function SourceThumbnail({ file, index }: { file: Scan['queue'][number]; index: number }) {
  const { t } = useTranslation('planner', { keyPrefix: 'itemScannerV2' });
  const title = [file.name, file.decoderInfo?.kind, file.error || t(file.status === 'queued' ? 'pending' : file.status)].filter(Boolean).join(' · ');
  const [src, setSrc] = useState('');
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    if (!file.thumbnailBlob) return;
    const url = URL.createObjectURL(file.thumbnailBlob);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [file.thumbnailBlob]);
  return src ? (
    <>
      <button type="button" title={title} className="shrink-0 cursor-zoom-in" onClick={() => setExpanded(true)}>
        <img className="h-10 w-16 rounded bg-neutral-100 object-cover dark:bg-neutral-800" src={src} alt={file.name} />
      </button>
      {expanded && <ImageViewer sources={[src]} name={file.name} onClose={() => setExpanded(false)} />}
    </>
  ) : (
    <span
      title={title}
      aria-label={title}
      className={`grid h-10 w-16 place-items-center rounded text-xs tabular-nums ${file.error ? 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300' : 'bg-neutral-100 dark:bg-neutral-800'}`}
    >
      {file.error ? t('error') : index + 1}
    </span>
  );
}

function ScanProgress({ scan }: { scan: Scan }) {
  const { t } = useTranslation('planner', { keyPrefix: 'itemScannerV2' });
  const { progress, queue, videoSpeed } = scan;

  const current = queue.find((file) => file.status === 'scanning') ?? queue.at(-1);
  const percent = progress.fraction == null ? null : Math.round(progress.fraction * 100);
  const decoder = (info: Scan['queue'][number]['decoderInfo']) => {
    if (!info) return '';
    if (info.kind === 'webcodecs') return 'WebCodecs';
    if (info.kind === 'wasm') return [t('compat'), info.threads && t('threads', { count: info.threads })].filter(Boolean).join(' · ');
    return '<video>';
  };
  const details = [
    decoder(current?.decoderInfo),
    `${t('elapsed')} ${clock(progress.elapsedMs)}`,
    progress.etaMs != null && `${t('eta')} ${clock(progress.etaMs)}`,
    videoSpeed != null && videoSpeed > 0 && `${t('speed')} ${videoSpeed.toFixed(2)}×`,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <section className="space-y-1 text-xs text-neutral-600 dark:text-neutral-400">
      <ScanProgressPanel compact step={`${t('scanning')} ${progress.current}/${queue.length}`} percent={percent} onCancel={scan.stop} cancelLabel={t('stop')} />
      <p className="tabular-nums">{details}</p>
    </section>
  );
}

function ImageViewer({ sources, name, onClose }: { sources: string[]; name: string; onClose: () => void }) {
  const { t } = useTranslation('planner', { keyPrefix: 'itemScannerV2' });
  const closeButton = useRef<HTMLButtonElement>(null);
  const [index, setIndex] = useState(0);
  const src = sources[index] ?? sources[0];
  useEffect(() => {
    const previous = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeButton.current?.focus();
    return () => {
      document.body.style.overflow = overflow;
      if (previous instanceof HTMLElement) previous.focus({ preventScroll: true });
    };
  }, []);
  return createPortal(
    <div
      className="fixed inset-0 z-9999 flex flex-col items-center justify-center gap-3 bg-black/80 p-3"
      role="dialog"
      aria-modal="true"
      aria-label={name}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose();
        if (event.key === 'ArrowRight') setIndex((index + 1) % sources.length);
        if (event.key === 'ArrowLeft') setIndex((index + sources.length - 1) % sources.length);
        if (event.key === 'Tab') {
          const buttons = Array.from(event.currentTarget.querySelectorAll('button'));
          const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
          event.preventDefault();
          buttons[(current + (event.shiftKey ? -1 : 1) + buttons.length) % buttons.length]?.focus();
        }
      }}
    >
      <button
        ref={closeButton}
        type="button"
        aria-label={t('close')}
        onClick={onClose}
        className="absolute top-3 right-3 grid size-11 place-items-center rounded-full bg-black/40 text-white hover:bg-black/70"
      >
        <HiXMark className="size-7" aria-hidden />
      </button>
      <img src={src} alt={name} className="h-auto max-h-[65dvh] w-[min(88vw,26rem)] object-contain" />
      {sources.length > 1 && (
        <div
          className="flex w-[90vw] gap-2 overflow-x-auto justify-center-safe"
          onClick={(event) => {
            if (event.target === event.currentTarget) onClose();
          }}
        >
          {sources.map((url, position) => (
            <button key={url} type="button" aria-pressed={url === src} onClick={() => setIndex(position)} className="shrink-0 border-2 border-transparent aria-pressed:border-ba-btn-blue">
              <img src={url} alt={`${name} ${position + 1}`} className="h-12 w-14 object-contain" />
            </button>
          ))}
        </div>
      )}
    </div>,
    document.body,
  );
}

export default function ScannerWorkspace({ returnTo }: { returnTo: string | null }) {
  const { t, i18n } = useTranslation('planner', { keyPrefix: 'itemScannerV2' });
  const scan = useItemScanController();
  const [confirmReset, setConfirmReset] = useState(false);
  const review = useItemReview(scan.results);
  const busy = scan.status === 'scanning' || scan.status === 'queued';
  const [filter, setFilter] = useState<'all' | 'uncertain' | 'changed' | 'missing'>('all');
  const [application, setApplication] = useState({ count: 0, results: scan.results });
  const applied = application.results === scan.results ? application.count : 0;
  const setApplied = (count: number) => setApplication({ count, results: scan.results });
  const [category, setCategory] = useState('');
  const [previewKey, setPreviewKey] = useState<string | null>(null);
  const preview = review.rows.find((row) => row.key === previewKey);
  const { rows } = review;
  const found = rows.filter((row) => !row.missing);
  const groups = {
    all: found,
    uncertain: found.filter((row) => row.uncertain),
    changed: found.filter((row) => row.quantity !== row.current),
    missing: rows.filter((row) => row.missing),
  };
  // The missing tab disappears once empty, so fall back to all instead of showing a blank table.
  const activeFilter = filter === 'missing' && !groups.missing.length ? 'all' : filter;
  const matched = groups[activeFilter];
  const counts = new Map<string, number>();
  for (const row of matched) counts.set(row.group, (counts.get(row.group) ?? 0) + 1);
  const categoryIcons = new Map<string, string>([['', '']]);
  for (const row of rows) {
    if (!categoryIcons.has(row.group)) categoryIcons.set(row.group, row.key);
  }
  const visible = category ? matched.filter((row) => row.group === category) : matched;
  const byType = Map.groupBy(visible, (row) => row.group);
  const selected = rows.filter((row) => row.selected && (row.missing || row.quantity > 0));
  const everySelected = visible.length > 0 && visible.every((row) => row.selected);

  const tableStart = useRef<HTMLElement>(null);
  const reviewing = !scan.isSharing && found.length > 0 && !review.iconError && !review.loadingIcons;
  const clear = () => {
    setCategory('');
    setFilter('all');
    setPreviewKey(null);
    setApplied(0);
    scan.clearAll();
  };
  return (
    <div className={reviewing ? 'grid grid-cols-1 items-start gap-4 lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-7' : 'space-y-3'}>
      <aside className={reviewing ? 'min-w-0 space-y-3 lg:sticky lg:top-18 lg:max-h-[calc(100dvh-5rem)] lg:overflow-y-auto' : 'min-w-0 space-y-2'}>
        <Inputs scan={scan} reset={() => (rows.length ? setConfirmReset(true) : clear())} />
        {scan.error && (
          <p role="alert" className="text-sm text-red-700 dark:text-red-400">
            {t('failed')} {scan.error}
          </p>
        )}
        {reviewing && (
          <div
            role="group"
            aria-label={t('type')}
            className="flex flex-wrap items-center gap-1 lg:flex-col lg:items-stretch lg:gap-0.5 lg:border-t lg:border-neutral-200 lg:pt-3 dark:lg:border-neutral-700"
          >
            {Array.from(categoryIcons, ([name, iconKey]) => (
              <button
                key={name}
                type="button"
                aria-pressed={category === name}
                onClick={() => {
                  setCategory(category === name ? '' : name);
                  if (tableStart.current && tableStart.current.getBoundingClientRect().top < 56) tableStart.current.scrollIntoView({ block: 'start' });
                }}
                className={`inline-flex min-h-7 items-center gap-1 rounded border px-2 py-0.5 text-xs lg:min-h-9 lg:gap-2 lg:text-sm ${category === name ? 'border-ba-btn-blue bg-ba-btn-blue text-neutral-900' : 'border-neutral-300 lg:border-transparent dark:lg:border-transparent lg:hover:bg-neutral-100 dark:lg:hover:bg-neutral-800 hover:border-ba-btn-blue-dark dark:border-neutral-600 dark:hover:border-ba-btn-blue'}`}
              >
                {iconKey && (
                  <span className="-ml-1 shrink-0 lg:[--item-icon-size:1.5rem]">
                    <ScannerItemIcon inventoryKey={iconKey} amount={0} size={5} />
                  </span>
                )}
                {name || t('all')} <span className="tabular-nums opacity-65 lg:ml-auto">{name ? (counts.get(name) ?? 0) : matched.length}</span>
              </button>
            ))}
          </div>
        )}
      </aside>
      <ConfirmDialog
        open={confirmReset}
        message={t('resetPrompt')}
        confirmLabel={t('clear')}
        onCancel={() => setConfirmReset(false)}
        onConfirm={() => {
          setConfirmReset(false);
          clear();
        }}
      />
      {scan.isSharing ? (
        <SharePreview scan={scan} iconMap={review.iconMap} />
      ) : review.iconError ? (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {t('iconError')}
        </p>
      ) : review.loadingIcons && scan.results.length > 0 ? (
        <p role="status" className={muted}>
          {t('loading')}
        </p>
      ) : found.length > 0 ? (
        <section ref={tableStart} className="min-w-0 scroll-mt-16 space-y-1.5">
          {preview?.crops.length ? <ImageViewer name={preview.name} sources={preview.crops} onClose={() => setPreviewKey(null)} /> : null}
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="shrink-0 text-lg font-bold">{t('review')}</h2>
          </div>
          <Tabs
            options={(['all', 'uncertain', 'changed', 'missing'] as const)
              .filter((value) => value !== 'missing' || groups.missing.length > 0)
              .map((value) => ({
                value,
                label: (
                  <>
                    {t(value)} <span className="tabular-nums">{groups[value].length}</span>
                  </>
                ),
              }))}
            value={activeFilter}
            onChange={setFilter}
          />
          <table className="w-full table-fixed border-separate border-spacing-0 text-sm tabular-nums">
            <colgroup>
              <col className="w-6 sm:w-10" />
              <col />
              <col className="w-[19%] sm:w-32" />
              <col className="w-14 sm:w-28" />
              <col className="w-24 sm:w-36" />
            </colgroup>
            <thead className="sticky top-14 z-10 bg-neutral-50 text-xs text-neutral-600 dark:bg-neutral-900 dark:text-neutral-300">
              <tr className="[&>th]:border-b [&>th]:border-neutral-300 [&>th]:py-2 [&>th]:font-medium dark:[&>th]:border-neutral-600">
                <th scope="col" className="text-left sm:pl-2">
                  <Checkbox
                    className={check}
                    aria-label={t(visible.length === matched.length ? 'selectAll' : 'visible')}
                    disabled={!visible.length}
                    state={everySelected ? 'checked' : visible.some((row) => row.selected) ? 'indeterminate' : 'unchecked'}
                    onChange={(event) => {
                      review.selectAll(
                        event.target.checked,
                        visible.map((row) => row.key),
                      );
                      setApplied(0);
                    }}
                  />
                </th>
                <th scope="col" className="text-left">
                  {t('item')}
                </th>
                <th scope="col" className="text-right pr-1 sm:pr-5">
                  {t('current')}
                </th>
                <th scope="col">{t('capture')}</th>
                <th scope="col">{t('quantity')}</th>
              </tr>
            </thead>
            {Array.from(byType, ([group, items]) => (
              <tbody key={group}>
                {!category && (
                  <tr>
                    <th colSpan={5} scope="rowgroup" className="bg-neutral-100 px-2 py-1.5 text-left text-xs font-semibold dark:bg-neutral-800">
                      {group} <span className="ml-1 font-normal text-neutral-500 dark:text-neutral-400">{items.length}</span>
                    </th>
                  </tr>
                )}
                {items.map((row) => (
                  <tr key={row.key} className="hover:bg-neutral-100/70 dark:hover:bg-neutral-800/60 [&>td]:border-b [&>td]:border-neutral-200 [&>td]:py-1 dark:[&>td]:border-neutral-800">
                    <td className="sm:pl-2">
                      <Checkbox
                        aria-label={row.name}
                        state={row.selected ? 'checked' : 'unchecked'}
                        className={check}
                        onChange={(event) => {
                          review.setSelected(row.key, event.target.checked);
                          setApplied(0);
                        }}
                      />
                    </td>
                    <td>
                      <div className="flex items-center gap-1 sm:gap-2">
                        <span className="hidden shrink-0 [--item-icon-size:1.75rem] min-[380px]:block sm:[--item-icon-size:2.5rem]">
                          <ScannerItemIcon inventoryKey={row.key} amount={0} size={10} />
                        </span>
                        <div className="min-w-0 text-xs leading-tight font-medium wrap-anywhere sm:text-sm">
                          {row.name}
                          {row.uncertain && <span className="block text-xs text-amber-700 dark:text-amber-400">{t('uncertain')}</span>}
                        </div>
                      </div>
                    </td>
                    <td className="pr-1 text-right text-xs wrap-anywhere text-neutral-600 sm:pr-5 sm:text-sm dark:text-neutral-400">{row.current.toLocaleString()}</td>
                    <td>
                      {row.crops.length ? (
                        <button type="button" className="relative mx-auto block w-12 cursor-zoom-in sm:w-16" aria-label={`${row.name} · ${t('capture')}`} onClick={() => setPreviewKey(row.key)}>
                          <img src={row.crops[0]} loading="lazy" alt="" className="h-10 w-full rounded-sm object-contain sm:h-12" />
                          {row.crops.length > 1 && <span className="absolute top-0 right-0 rounded-sm bg-neutral-950/75 px-1 text-[10px] text-white">+{row.crops.length - 1}</span>}
                        </button>
                      ) : (
                        <span className="block text-center text-xs text-neutral-400">—</span>
                      )}
                    </td>
                    <td className="sm:px-3">
                      <PlainNumberInput
                        aria-label={`${row.name} ${t('quantity')}`}
                        className={`${field} h-8 w-full px-1! text-xs tabular-nums sm:text-sm`}
                        grouped
                        value={row.quantity}
                        max={Number.MAX_SAFE_INTEGER}
                        onChange={(value) => {
                          review.setQuantity(row.key, value != null && Number.isSafeInteger(value) ? value : 0);
                          setApplied(0);
                        }}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
          {!visible.length && <p className={muted}>{t('none')}</p>}
          <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-end gap-3 border-t border-neutral-200 bg-white py-1.5 dark:border-neutral-700 dark:bg-neutral-900">
            {applied > 0 && (
              <>
                <p role="status" className="text-sm text-green-700 dark:text-green-400">
                  {t('applied', { count: applied })}
                </p>
                <Link reloadDocument className="text-sm underline underline-offset-4" to={returnTo || localeLink(i18n.language, '/planner/inventory')}>
                  {returnTo ? i18n.t('planner:itemScanner.backButton') : t('inventory')}
                </Link>
              </>
            )}
            <Button variant="primary" size="md" disabled={busy || !selected.length || !!applied} onClick={() => setApplied(review.apply())}>
              {t('apply', { count: selected.length })}
            </Button>
          </div>
        </section>
      ) : (
        scan.status === 'done' && (
          <p role="status" className={muted}>
            {t('empty')}
          </p>
        )
      )}
    </div>
  );
}
