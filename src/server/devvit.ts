// Production Devvit 0.15.7 adapters over @devvit/web/server.
import { context, realtime, reddit, redis } from '@devvit/web/server';
import type { T1, T3 } from '@devvit/web/shared';
import type { Faction } from '../shared/protocol.ts';
import type { RedditGateway, RequestContext } from './service.ts';
import type { KeyValueStore } from './store.ts';

export const devvitRedisStore: KeyValueStore = redis;

export const devvitRedditGateway: RedditGateway = {
  async getSnoovatarUrl(username: string): Promise<string | null> {
    const url = await reddit.getSnoovatarUrl(username);
    return url ?? null;
  },

  async setUserFlair(
    subredditName: string,
    username: string,
    text: string,
    faction: Faction,
  ): Promise<boolean> {
    await reddit.setUserFlair({
      subredditName,
      username,
      text,
      backgroundColor: faction === 'cowboy' ? '#D97706' : '#7C3AED',
      textColor: 'light',
    });
    return true;
  },

  async submitUserComment(targetId: string, text: string): Promise<string | null> {
    const comment = await reddit.submitComment({
      id: targetId as T1 | T3,
      text,
      runAs: 'USER',
    });
    return comment.id;
  },

  async subscribeCurrentUser(): Promise<void> {
    await reddit.subscribeToCurrentSubreddit();
  },

  async publishRealtime(channel: string, payload: unknown): Promise<void> {
    const cleanChannel = channel.replace(/[^a-zA-Z0-9_-]/g, '_');
    await realtime.send(cleanChannel, payload as Record<string, never>);
  },

  async submitDailyCustomPost({
    subredditName,
    title,
    dateUtc,
    isPractice,
    fallbackText,
  }): Promise<{ postId: string; url: string }> {
    const post = await reddit.submitCustomPost({
      subredditName,
      title,
      entry: 'default',
      postData: { dateUtc, isPractice },
      flairText: isPractice ? 'Practice Table' : 'Daily Shootout',
      textFallback: { text: fallbackText },
      styles: {
        backgroundColor: '#23150EFF',
        backgroundColorDark: '#160D08FF',
      },
    });
    return { postId: post.id, url: post.url };
  },

  async highlightPost(postId: string): Promise<void> {
    const post = await reddit.getPostById(postId as T3);
    await post.highlight({ highlightLabelType: 'EVENT' });
  },

  async unhighlightPost(postId: string): Promise<void> {
    const post = await reddit.getPostById(postId as T3);
    await post.unhighlight();
  },

  async submitStickyRecapComment(postId: string, text: string): Promise<string | null> {
    const comment = await reddit.submitComment({
      id: postId as T3,
      text,
      runAs: 'APP',
    });
    await comment.distinguish(true);
    return comment.id;
  },
};

export async function resolveDevvitContext(store: KeyValueStore): Promise<RequestContext> {
  const userId = context.userId ?? null;
  const postId = context.postId ?? null;
  const subredditName = context.subredditName ?? 'boot_hill_daily_dev';

  let username: string | null = null;
  if (userId) {
    // Uses 0.15.3 zero-RPC optimized getCurrentUsername()
    username = (await reddit.getCurrentUsername()) ?? null;
  }

  let postDateUtc: string | null = null;
  let isPracticePost = false;
  const pd = context.postData as { dateUtc?: string; isPractice?: boolean } | undefined;
  if (pd?.dateUtc) {
    postDateUtc = pd.dateUtc;
    isPracticePost = Boolean(pd.isPractice);
  } else if (postId) {
    const meta = await store.hGetAll(`post:meta:${postId}`);
    if (meta.dateUtc) postDateUtc = meta.dateUtc;
    if (meta.isPractice === '1') isPracticePost = true;
  }

  return {
    userId,
    username,
    postId,
    subredditName,
    postDateUtc,
    isPracticePost,
  };
}
