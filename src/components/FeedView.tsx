import { useCallback, useEffect, useState } from 'react';
import { Flag, MessageSquare, Send, ThumbsUp } from 'lucide-react';
import { apiRequest, formatPostType, formatShortDate, formatVerificationLabel } from '../lib/api.ts';
import type { CommentItem, FeedPost } from '../types.ts';

interface FeedViewProps {
  isSignedIn: boolean;
  onRequireAuth: () => void;
  onOpenBusiness: (businessId: number) => void;
}

const FILTERS = [
  { key: 'all', label: 'All updates' },
  { key: 'following', label: 'Following' },
  { key: 'announcements', label: 'Announcements' },
  { key: 'questions', label: 'Questions' },
];

export function FeedView({ isSignedIn, onRequireAuth, onOpenBusiness }: FeedViewProps) {
  const [filter, setFilter] = useState('all');
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [openThreadId, setOpenThreadId] = useState<number | null>(null);
  const [threadComments, setThreadComments] = useState<CommentItem[]>([]);
  const [threadLoading, setThreadLoading] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [postingComment, setPostingComment] = useState(false);
  const [reportMsg, setReportMsg] = useState('');

  const loadFeed = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest<{ posts: FeedPost[] }>(`/api/feed?filter=${filter}`);
      setPosts(data.posts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load community feed.');
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    void loadFeed();
  }, [loadFeed]);

  const toggleThread = async (postId: number) => {
    if (openThreadId === postId) {
      setOpenThreadId(null);
      return;
    }
    setOpenThreadId(postId);
    setThreadLoading(true);
    setCommentText('');
    try {
      const data = await apiRequest<{ comments: CommentItem[] }>(`/api/posts/${postId}`);
      setThreadComments(data.comments);
    } catch {
      setThreadComments([]);
    } finally {
      setThreadLoading(false);
    }
  };

  const handleReact = async (postId: number) => {
    if (!isSignedIn) {
      onRequireAuth();
      return;
    }
    try {
      const res = await apiRequest<{ active: string | null }>(`/api/posts/${postId}/reactions`, {
        method: 'POST',
        body: JSON.stringify({ reactionType: 'helpful' }),
      });
      setPosts((prev) =>
        prev.map((p) => {
          if (p.id !== postId) return p;
          const had = Boolean(p.myReaction);
          const now = Boolean(res.active);
          return {
            ...p,
            myReaction: res.active,
            reactionCount: Math.max(0, p.reactionCount + (now && !had ? 1 : !now && had ? -1 : 0)),
          };
        }),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update reaction.');
    }
  };

  const handleComment = async (postId: number) => {
    if (!isSignedIn) {
      onRequireAuth();
      return;
    }
    if (commentText.trim().length < 2) return;
    setPostingComment(true);
    try {
      const res = await apiRequest<{ comment: CommentItem }>(`/api/posts/${postId}/comments`, {
        method: 'POST',
        body: JSON.stringify({ body: commentText.trim() }),
      });
      setThreadComments((prev) => [...prev, res.comment]);
      setCommentText('');
      setPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, commentCount: p.commentCount + 1 } : p)),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to post comment.');
    } finally {
      setPostingComment(false);
    }
  };

  const handleReport = async (postId: number) => {
    if (!isSignedIn) {
      onRequireAuth();
      return;
    }
    try {
      await apiRequest('/api/reports', {
        method: 'POST',
        body: JSON.stringify({
          targetType: 'post',
          targetId: postId,
          reason: 'Flagged by community member for moderation review.',
        }),
      });
      setReportMsg('Post flagged for administrator review.');
      setTimeout(() => setReportMsg(''), 3500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit report.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#101C2C]">
            Community feed
          </h1>
          <p className="mt-1 text-sm text-[#475569]">
            Follow announcements, product improvements, and open questions from businesses.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1 overflow-x-auto">
          {FILTERS.map((item) => (
            <button
              key={item.key}
              onClick={() => setFilter(item.key)}
              className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                filter === item.key
                  ? 'bg-white text-[#101C2C] shadow-sm'
                  : 'text-[#475569] hover:text-[#101C2C]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {reportMsg && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800">
          {reportMsg}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-40 animate-pulse rounded-xl border border-slate-200 bg-white" />
          ))}
        </div>
      ) : posts.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
          <h3 className="font-display text-base font-semibold text-[#101C2C]">
            {filter === 'following'
              ? 'You are not following any businesses yet'
              : 'No posts match this filter'}
          </h3>
          <p className="mt-1 text-sm text-[#475569]">
            {filter === 'following'
              ? 'Visit Discover to follow businesses whose updates you want to track.'
              : 'Check back soon or switch to All updates.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {posts.map((post) => {
            const isOpen = openThreadId === post.id;
            return (
              <article
                key={post.id}
                className="rounded-xl border border-slate-200 bg-white p-6 transition-colors"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => onOpenBusiness(post.businessId)}
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-xs font-bold text-white cursor-pointer"
                      style={{ backgroundColor: post.businessAccent || '#101C2C' }}
                    >
                      {post.businessInitials}
                    </button>
                    <div>
                      <button
                        onClick={() => onOpenBusiness(post.businessId)}
                        className="font-display text-sm font-semibold text-[#101C2C] hover:underline cursor-pointer"
                      >
                        {post.businessName}
                      </button>
                      <div className="text-xs text-[#475569] flex flex-wrap items-center gap-1.5">
                        <span>{formatVerificationLabel(post.businessVerification)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatPostType(post.postType)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatShortDate(post.createdAt)}</span>
                        {post.businessIsSeeded && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Sample pilot</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                <h2 className="mt-4 font-display text-lg font-semibold text-[#101C2C]">
                  {post.title}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-[#475569] max-w-3xl">{post.body}</p>

                <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4">
                  <div className="flex items-center gap-5">
                    <button
                      onClick={() => handleReact(post.id)}
                      className={`inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer transition-colors ${
                        post.myReaction
                          ? 'text-[#16A37A]'
                          : 'text-[#475569] hover:text-[#101C2C]'
                      }`}
                    >
                      <ThumbsUp className="h-4 w-4" />
                      <span className="tabular-nums">Helpful ({post.reactionCount})</span>
                    </button>
                    <button
                      onClick={() => toggleThread(post.id)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#475569] hover:text-[#101C2C] cursor-pointer"
                    >
                      <MessageSquare className="h-4 w-4" />
                      <span className="tabular-nums">Discuss ({post.commentCount})</span>
                    </button>
                  </div>

                  <button
                    onClick={() => handleReport(post.id)}
                    className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-700 cursor-pointer"
                    title="Flag for moderation"
                  >
                    <Flag className="h-3.5 w-3.5" />
                    <span>Report</span>
                  </button>
                </div>

                {isOpen && (
                  <div className="mt-4 border-t border-slate-100 pt-4 space-y-4">
                    {threadLoading ? (
                      <div className="text-xs text-[#475569]">Loading discussion...</div>
                    ) : threadComments.length === 0 ? (
                      <div className="text-xs text-[#475569]">
                        No comments yet. Start the conversation below.
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {threadComments.map((c) => (
                          <div key={c.id} className="rounded-lg bg-[#F8FAFC] p-3.5">
                            <div className="flex flex-wrap items-center gap-1.5 text-xs">
                              <span className="font-semibold text-[#101C2C]">{c.authorName}</span>
                              {c.isOfficialResponse && (
                                <>
                                  <span aria-hidden="true" className="text-slate-300">·</span>
                                  <span className="font-medium text-[#16A37A]">
                                    Official business response
                                  </span>
                                </>
                              )}
                              <span aria-hidden="true" className="text-slate-300">·</span>
                              <span className="text-[#475569]">{formatShortDate(c.createdAt)}</span>
                            </div>
                            <p className="mt-1 text-sm text-[#101C2C]">{c.body}</p>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={commentText}
                        onChange={(e) => setCommentText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void handleComment(post.id);
                        }}
                        placeholder={
                          isSignedIn
                            ? 'Share a constructive comment...'
                            : 'Sign in to join this discussion'
                        }
                        className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm text-[#101C2C] focus:border-[#16A37A] focus:outline-none"
                      />
                      <button
                        onClick={() => handleComment(post.id)}
                        disabled={postingComment || !commentText.trim()}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#101C2C] px-4 py-2 text-xs font-medium text-white hover:bg-[#1B2C42] disabled:opacity-50 cursor-pointer"
                      >
                        <Send className="h-3.5 w-3.5" />
                        <span>Post</span>
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
