import { useCallback } from 'react';
import { useLocation, useNavigate, type ShouldRevalidateFunctionArgs } from 'react-router';

// The 3D view of a chart has its own path (`<page>/3d`, an optional segment of the page's route) and not a search param,
// because analytics records a page view only when the path changes.
const VIEW_3D_SUFFIX = /\/3d\/?$/;

export const isView3dPath = (pathname: string) => VIEW_3D_SUFFIX.test(pathname);

/** Opening or closing the 3D view stays on the same page, so its loader has nothing to reload. */
export function shouldRevalidateExceptView3d({ currentUrl, nextUrl, formMethod, defaultShouldRevalidate }: ShouldRevalidateFunctionArgs): boolean {
  const toggled = isView3dPath(currentUrl.pathname) !== isView3dPath(nextUrl.pathname);
  const samePage = currentUrl.pathname.replace(VIEW_3D_SUFFIX, '') === nextUrl.pathname.replace(VIEW_3D_SUFFIX, '') && currentUrl.search === nextUrl.search;
  return !formMethod && toggled && samePage ? false : defaultShouldRevalidate;
}

/** Whether the URL shows the 3D view of this page's chart, and the moves that open and close it. */
export function useView3d() {
  const { pathname, search, state } = useLocation() as { pathname: string; search: string; state: { openedView3d?: boolean } | null };
  const navigate = useNavigate();
  const isOpen = isView3dPath(pathname);
  const open = useCallback(() => {
    if (isOpen) return;
    void navigate({ pathname: `${pathname.replace(/\/$/, '')}/3d`, search }, { state: { ...state, openedView3d: true }, preventScrollReset: true });
  }, [isOpen, navigate, pathname, search, state]);
  const close = useCallback(() => {
    // Opened from the page itself, that page is the previous entry; a direct visit has none to go back to
    if (state?.openedView3d) void navigate(-1);
    else void navigate({ pathname: pathname.replace(VIEW_3D_SUFFIX, ''), search }, { replace: true, state, preventScrollReset: true });
  }, [navigate, pathname, search, state]);
  return { isOpen, open, close };
}
