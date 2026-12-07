// Safe wrappers over @devvit/web/client with graceful local-harness fallbacks.
import {
  addWebViewModeListener,
  connectRealtime,
  context,
  getWebViewMode,
  requestExpandedMode,
  showLoginPrompt,
  showToast,
} from '@devvit/web/client';

export const inReddit: boolean = (() => {
  try {
    return Boolean(context && typeof context.postId === 'string' && context.postId.length > 0);
  } catch {
    return false;
  }
})();

export function isInlineFeedView(): boolean {
  if (!inReddit) {
    return window.innerHeight <= 560;
  }
  try {
    return getWebViewMode() === 'inline';
  } catch {
    return window.innerHeight <= 560;
  }
}

export function onWebViewModeChange(cb: () => void): void {
  if (!inReddit) return;
  try {
    addWebViewModeListener(() => cb());
  } catch {
    // ignore
  }
}

export function openExpandedGame(ev: MouseEvent, editionTitle: string): void {
  if (!inReddit) {
    window.location.href = `play.html${window.location.search}`;
    return;
  }
  try {
    requestExpandedMode(ev, 'game', { title: editionTitle });
  } catch (err) {
    console.error('requestExpandedMode failed', err);
  }
}

export function toast(message: string): void {
  if (!inReddit) {
    const el = document.getElementById('local-toast');
    if (el) {
      el.textContent = message;
      el.classList.add('visible');
      window.setTimeout(() => el.classList.remove('visible'), 2400);
    }
    return;
  }
  try {
    showToast(message);
  } catch {
    console.log(message);
  }
}

export function promptRedditLogin(): void {
  if (!inReddit) {
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.delete('guest');
    if (!nextUrl.searchParams.get('user')) {
      nextUrl.searchParams.set('user', 'outlaw_alex');
    }
    window.location.href = nextUrl.toString();
    return;
  }
  try {
    showLoginPrompt();
  } catch (err) {
    console.error('showLoginPrompt failed', err);
  }
}

export function subscribeLiveChannel(
  channelName: string,
  onMessage: (payload: unknown) => void,
): void {
  if (!inReddit) return;
  const cleanChannel = channelName.replace(/[^a-zA-Z0-9_-]/g, '_');
  try {
    void Promise.resolve(
      connectRealtime({
        channel: cleanChannel,
        onMessage: (data: unknown) => onMessage(data),
      }),
    ).catch(() => undefined);
  } catch {
    // ignore realtime connection errors outside live post context
  }
}

export function apiUrl(path: string): string {
  if (inReddit) return path;
  const search = window.location.search;
  if (!search) return path;
  return `${path}${ path.includes('?') ? '&' : '?' }${search.slice(1)}`;
}
