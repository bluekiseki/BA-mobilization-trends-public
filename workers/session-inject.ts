import { createInternalSessionRequest } from '../app/utils/internalSessionRequest';

async function fetchSessionPayload(request: Request, env: Env): Promise<string | null> {
  const resp = await env.AUTH_WORKER.fetch(createInternalSessionRequest(request));
  if (resp.status !== 200) return null;
  return await resp.text();
}

// True when any of the user's profiles has an in-game nickname. The active profile is chosen on the client,
// so the server can only tell that a personalized greeting is possible, not which name it will be.
function hasProfileNickname(payload: string): boolean {
  try {
    const data = JSON.parse(payload) as { profiles?: Array<{ nickname?: unknown }> };
    return data.profiles?.some((profile) => typeof profile.nickname === 'string' && profile.nickname.trim() !== '') ?? false;
  } catch {
    return false;
  }
}

// Inject session data into <head> of cached HTML (using HTMLRewriter)
// Since the root loader does not read the session, the cache key remains identical regardless of the user
export async function injectSessionData(response: Response, request: Request, env: Env): Promise<Response> {
  // The edge cache holds shared HTML, but the transformed response contains user data.
  // Never let the browser cache or conditionally revalidate that personalized response.
  response.headers.set('Cache-Control', 'private, no-store');
  response.headers.delete('ETag');
  response.headers.delete('Last-Modified');
  try {
    const payload = await fetchSessionPayload(request, env);
    if (!payload) return response;

    const rewriter = new HTMLRewriter().on('head', {
      element(el) {
        el.append(`<script id="__ba_session__" type="application/json">${payload}</script>`, { html: true });
      },
    });
    // Hide the shared greeting until the client's typing animation takes over (see HomeIntro and app.css),
    // so the generic text is never painted and then replaced.
    if (hasProfileNickname(payload)) {
      rewriter.on('#home-greeting', {
        element(el) {
          el.setAttribute('data-greeting', 'pending');
        },
      });
    }
    return rewriter.transform(response);
  } catch {
    return response;
  }
}
