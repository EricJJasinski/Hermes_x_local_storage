import { useEffect, useCallback } from 'react';
import styles from './InfoModal.module.css';

export default function InfoModal({ open, onClose }) {
  const handleEscape = useCallback(
    (e) => {
      if (e.key === 'Escape') onClose();
    },
    [onClose]
  );

  useEffect(() => {
    if (!open) return;
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [open, handleEscape]);

  const handleBackdropClick = (e) => {
    if (e.target === e.currentTarget) onClose();
  };

  if (!open) return null;

  return (
    <div className={styles.overlay} onClick={handleBackdropClick} role="dialog" aria-modal="true" aria-label="How to use Hermes">
      <div className={styles.card} onClick={(e) => e.stopPropagation()}>
        <button className={styles.closeBtn} onClick={onClose} aria-label="Close">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <line x1="2" y1="2" x2="14" y2="14" />
            <line x1="14" y1="2" x2="2" y2="14" />
          </svg>
        </button>

        <div className={styles.content}>
          <p className={styles.intro}>
            Hermes is a writing tool that helps you think deeper — without doing the writing for you.
          </p>

          <div className={styles.section}>
            <h3 className={styles.sectionTitle}>The Editor</h3>
            <div className={styles.sectionBody}>
              <p>You&apos;re looking at a rich markdown editor. Everything you type is saved automatically. Try out a few things:</p>
              <ul>
                <li>Bold with Cmd+B, italic with Cmd+I</li>
                <li>Insert a link with Cmd+K</li>
                <li>Type <code># </code> at the start of a line for a heading</li>
                <li>Use <code>&gt; </code> for blockquotes, <code>- </code> for bullet lists</li>
              </ul>
            </div>
          </div>

          <div className={styles.section}>
            <h3 className={styles.sectionTitle}>Pages</h3>
            <div className={styles.sectionBody}>
              <p>See the colored tabs above? Each project has five pages — use them however you like. Separate chapters, different angles on the same idea, or notes alongside your draft.</p>
              <p style={{ marginTop: 8 }}>Click a tab to switch. Your content is preserved across all of them.</p>
            </div>
          </div>

          <div className={styles.section}>
            <h3 className={styles.sectionTitle}>The Assistant</h3>
            <div className={styles.sectionBody}>
              <p>See the collapsible icon at the bottom of the page? That&apos;s your AI writing assistant. Open it to start a conversation — it reads what you&apos;ve written and responds with questions, suggestions, and observations, but it never writes for you.</p>
            </div>
          </div>

          <div className={styles.section}>
            <h3 className={styles.sectionTitle}>Highlights</h3>
            <div className={styles.sectionBody}>
              <p>When you ask the assistant for feedback or its opinion on your writing, it can highlight specific passages directly in your editor. Highlights only appear when you prompt them — the assistant won&apos;t mark up your text unprompted. You can:</p>
              <ul>
                <li>Hover a highlight to see the comment</li>
                <li>Accept a suggested edit with one click</li>
                <li>Dismiss highlights you&apos;ve addressed</li>
                <li>Reply to continue the conversation about that passage</li>
              </ul>
              <p style={{ marginTop: 8 }}>For example, it might ask a probing question, offer a suggestion, propose a specific edit, note a voice inconsistency, identify a weakness, request supporting evidence, flag unnecessary wordiness, or raise a fact check.</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
