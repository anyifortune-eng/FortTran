import { useState } from 'react';
import { Check, FolderOpen, Pencil, Trash2, X } from 'lucide-react';
import {
  createFolder,
  deleteFolder,
  updateFolder,
  type ChatFolder,
} from '../../lib/deviceStore';
import type { InboxItem } from '../../types/chat';

interface ChatFoldersModalProps {
  folders: ChatFolder[];
  items: InboxItem[];
  onClose: () => void;
  onOpenFolder: (folderId: string) => void;
}

const SUGGESTIONS = ['Work', 'Family', 'Church', 'School', 'Business'];

export function ChatFoldersModal({ folders, items, onClose, onOpenFolder }: ChatFoldersModalProps) {
  const [editing, setEditing] = useState<ChatFolder | 'new' | null>(folders.length === 0 ? 'new' : null);
  const [name, setName] = useState('');
  const [selected, setSelected] = useState<string[]>([]);

  const startEdit = (f: ChatFolder | 'new') => {
    setEditing(f);
    setName(f === 'new' ? '' : f.name);
    setSelected(f === 'new' ? [] : f.chatIds);
  };

  const save = () => {
    if (!name.trim()) return;
    if (editing === 'new') {
      const f = createFolder(name, selected);
      onOpenFolder(f.id);
      onClose();
      return;
    }
    if (editing) updateFolder(editing.id, { name, chatIds: selected });
    setEditing(null);
  };

  const chats = items.filter((i) => i.type !== 'self');

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-3"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label="Chat folders"
        className="w-full max-w-md max-h-[85vh] flex flex-col rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 pt-5 pb-3 flex items-center justify-between gap-2 shrink-0">
          <h3 className="font-display font-semibold text-base text-[var(--text-primary)] flex items-center gap-2">
            <FolderOpen className="w-4 h-4 text-[var(--accent-text)]" />
            {editing === 'new' ? 'New folder' : editing ? 'Edit folder' : 'Chat folders'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {editing ? (
          <>
            <div className="px-5 space-y-2.5 shrink-0">
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={24}
                placeholder="Folder name"
                autoFocus
                className="w-full px-3 py-2 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)]"
              />
              {editing === 'new' && !name && (
                <div className="flex flex-wrap gap-1.5">
                  {SUGGESTIONS.map((sug) => (
                    <button
                      key={sug}
                      type="button"
                      onClick={() => setName(sug)}
                      className="px-2.5 py-1 rounded-full text-xs bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-[var(--text-secondary)] cursor-pointer"
                    >
                      {sug}
                    </button>
                  ))}
                </div>
              )}
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] pt-1">
                Chats in this folder ({selected.length})
              </p>
            </div>
            <ul className="flex-1 overflow-y-auto chat-scroll px-3 py-1.5 space-y-0.5">
              {chats.map((c) => {
                const on = selected.includes(c.chatId);
                return (
                  <li key={c.chatId}>
                    <button
                      type="button"
                      onClick={() =>
                        setSelected((prev) =>
                          on ? prev.filter((id) => id !== c.chatId) : [...prev, c.chatId],
                        )
                      }
                      className="w-full px-2.5 py-2 rounded-xl flex items-center gap-3 text-left hover:bg-[var(--surface-subtle)] cursor-pointer"
                    >
                      <span
                        className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                          on
                            ? 'bg-[var(--accent)] border-transparent text-white'
                            : 'border-[var(--border-hairline)]'
                        }`}
                      >
                        {on && <Check className="w-3.5 h-3.5" />}
                      </span>
                      <span className="text-sm text-[var(--text-primary)] truncate">{c.title}</span>
                      {c.type === 'group' && (
                        <span className="ml-auto text-[10px] text-[var(--text-muted)]">Group</span>
                      )}
                    </button>
                  </li>
                );
              })}
              {chats.length === 0 && (
                <li className="px-3 py-6 text-center text-xs text-[var(--text-muted)]">
                  No chats yet.
                </li>
              )}
            </ul>
            <div className="p-4 flex justify-end gap-2 border-t border-[var(--border-hairline)] shrink-0">
              <button
                type="button"
                onClick={() => (folders.length === 0 ? onClose() : setEditing(null))}
                className="px-4 py-2 rounded-xl text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!name.trim()}
                onClick={save}
                className="px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                Save folder
              </button>
            </div>
          </>
        ) : (
          <div className="px-3 pb-4 space-y-1 overflow-y-auto">
            {folders.map((f) => (
              <div
                key={f.id}
                className="px-2.5 py-2 rounded-xl flex items-center gap-2 hover:bg-[var(--surface-subtle)]"
              >
                <button
                  type="button"
                  onClick={() => {
                    onOpenFolder(f.id);
                    onClose();
                  }}
                  className="flex-1 min-w-0 text-left cursor-pointer"
                >
                  <p className="text-sm font-medium text-[var(--text-primary)] truncate">{f.name}</p>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {f.chatIds.length} chat{f.chatIds.length === 1 ? '' : 's'}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => startEdit(f)}
                  aria-label={`Edit ${f.name}`}
                  className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => deleteFolder(f.id)}
                  aria-label={`Delete ${f.name}`}
                  className="w-8 h-8 rounded-full flex items-center justify-center text-red-600 hover:bg-red-500/10 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() => startEdit('new')}
              disabled={folders.length >= 12}
              className="w-full mt-2 py-2.5 rounded-xl border border-dashed border-[var(--border-hairline)] text-xs font-semibold text-[var(--accent-text)] hover:bg-[var(--surface-subtle)] cursor-pointer disabled:opacity-50"
            >
              + New folder
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
