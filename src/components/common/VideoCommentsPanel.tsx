import React, { useEffect, useState } from 'react';
import { Loader2, MessageSquare, Send, Trash2, Lock } from 'lucide-react';
import { VideoComment } from '../../types';
import {
  createVideoComment,
  deleteVideoComment,
  fetchVideoComments,
} from '../../services/videoService';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

interface VideoCommentsPanelProps {
  videoId: string;
  isOpen: boolean;
  onRequireSignIn: () => void;
  onCommentsCountChange?: (videoId: string, nextCount: number) => void;
  compact?: boolean;
}

function formatRelativeTime(isoDate: string): string {
  const ts = new Date(isoDate).getTime();
  if (!Number.isFinite(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function getInitials(name: string): string {
  const parts = String(name || 'S')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'S';
  if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export const VideoCommentsPanel: React.FC<VideoCommentsPanelProps> = ({
  videoId,
  isOpen,
  onRequireSignIn,
  onCommentsCountChange,
  compact = false,
}) => {
  const { isAuthenticated, user } = useAuth();
  const { showToast } = useToast();

  const [comments, setComments] = useState<VideoComment[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [migrationPending, setMigrationPending] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;

    const load = async () => {
      setIsLoading(true);
      setLoadError(null);
      const res = await fetchVideoComments(videoId);
      if (!active) return;

      if (res.error) {
        setLoadError(res.error);
      } else {
        setComments(res.comments);
        setMigrationPending(Boolean(res.migrationPending));
        if (!res.migrationPending) {
          onCommentsCountChange?.(videoId, res.comments.length);
        }
      }
      setIsLoading(false);
    };

    load();
    return () => {
      active = false;
    };
  }, [videoId, isOpen, user?.id]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated) {
      showToast('Please sign in to post a comment.', 'info');
      onRequireSignIn();
      return;
    }

    const trimmed = draft.trim();
    if (!trimmed) return;

    setIsSubmitting(true);
    const res = await createVideoComment(videoId, trimmed);
    setIsSubmitting(false);

    if (res.requiresAuth) {
      showToast('Please sign in to post a comment.', 'info');
      onRequireSignIn();
      return;
    }

    if (!res.success || !res.comment) {
      if (res.migrationPending) {
        setMigrationPending(true);
      }
      showToast(res.error || 'Could not post comment.', 'error');
      return;
    }

    setComments((prev) => [res.comment!, ...prev]);
    setDraft('');
    const nextCount = typeof res.commentsCount === 'number' ? res.commentsCount : comments.length + 1;
    onCommentsCountChange?.(videoId, nextCount);
    showToast('Comment posted', 'success');
  };

  const handleDelete = async (commentId: string) => {
    setDeletingId(commentId);
    const res = await deleteVideoComment(videoId, commentId);
    setDeletingId(null);

    if (res.requiresAuth) {
      showToast('Please sign in to manage your comments.', 'info');
      onRequireSignIn();
      return;
    }

    if (!res.success) {
      showToast(res.error || 'Could not delete comment.', 'error');
      return;
    }

    setComments((prev) => prev.filter((c) => c.id !== commentId));
    const nextCount =
      typeof res.commentsCount === 'number' ? res.commentsCount : Math.max(0, comments.length - 1);
    onCommentsCountChange?.(videoId, nextCount);
    showToast('Comment removed', 'success');
  };

  const isAdmin = user?.role === 'admin';

  return (
    <div
      className={`border-t border-slate-200 bg-slate-50/70 ${
        compact ? 'px-3.5 py-3 space-y-3' : 'px-4 py-4 space-y-3.5'
      }`}
    >
      <div className="flex items-center justify-between">
        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
          <MessageSquare className="w-3.5 h-3.5 text-[#0b5c37]" />
          <span>Customer Comments</span>
        </h4>
        <span className="text-xs font-semibold text-slate-500 tabular-nums">
          {comments.length} {comments.length === 1 ? 'comment' : 'comments'}
        </span>
      </div>

      {/* Comment Composer */}
      {isAuthenticated ? (
        <form onSubmit={handleSubmit} className="space-y-1.5">
          <div className="flex items-start gap-2">
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value.slice(0, 500))}
              rows={compact ? 2 : 2}
              maxLength={500}
              disabled={isSubmitting || migrationPending}
              placeholder="Ask a question or share your thoughts on this product..."
              className="flex-1 min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#0b5c37] focus:ring-1 focus:ring-[#0b5c37] resize-none disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={isSubmitting || migrationPending || !draft.trim()}
              aria-label="Post comment"
              className="shrink-0 min-h-[38px] px-3.5 py-2 rounded-lg bg-[#0b5c37] hover:bg-[#08482b] disabled:opacity-45 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              {isSubmitting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              <span>Post</span>
            </button>
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span>Posting as {user?.name || user?.email?.split('@')[0] || 'Customer'}</span>
            <span className="tabular-nums">{draft.length}/500</span>
          </div>
        </form>
      ) : (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <p className="text-xs text-slate-600 truncate">
              Sign in to comment on this product video.
            </p>
          </div>
          <button
            type="button"
            onClick={onRequireSignIn}
            className="shrink-0 px-3 py-1.5 rounded-md bg-[#0b5c37] hover:bg-[#08482b] text-white text-xs font-bold transition-colors cursor-pointer"
          >
            Sign In
          </button>
        </div>
      )}

      {/* Comments Feed */}
      {isLoading ? (
        <div className="py-4 flex items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin text-[#0b5c37]" />
          <span>Loading comments...</span>
        </div>
      ) : migrationPending ? (
        <p className="text-xs text-slate-600 bg-white border border-slate-200 rounded-lg p-3 leading-relaxed">
          Comments will appear here once the database comments table is enabled.
        </p>
      ) : loadError ? (
        <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2.5">
          {loadError}
        </p>
      ) : comments.length === 0 ? (
        <p className="text-xs text-slate-500 py-2">
          No comments yet. Be the first to ask about this product.
        </p>
      ) : (
        <ul className="space-y-2.5 max-h-64 overflow-y-auto pr-0.5">
          {comments.map((comment) => {
            const canDelete = Boolean(
              comment.isOwner || (user?.id && comment.userId === user.id) || isAdmin
            );

            return (
              <li
                key={comment.id}
                className="bg-white border border-slate-200 rounded-lg p-3 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-6 h-6 rounded-full bg-slate-100 border border-slate-200 text-[11px] font-bold text-slate-700 flex items-center justify-center shrink-0">
                      {getInitials(comment.authorName)}
                    </span>
                    <span className="text-xs font-semibold text-slate-900 truncate">
                      {comment.authorName}
                    </span>
                    <span className="text-[11px] text-slate-500 shrink-0 tabular-nums">
                      {formatRelativeTime(comment.createdAt)}
                    </span>
                  </div>

                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => handleDelete(comment.id)}
                      disabled={deletingId === comment.id}
                      aria-label="Delete comment"
                      className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {deletingId === comment.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="w-3.5 h-3.5" />
                      )}
                    </button>
                  )}
                </div>

                <p className="text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-wrap break-words pl-8">
                  {comment.commentText}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
