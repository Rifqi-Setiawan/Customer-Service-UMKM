import { Fragment, type ReactNode } from 'react';

const BULLET = /^\s*[-*]\s+/;

/** **tebal** menjadi <strong>; sisanya teks biasa yang di-escape React. */
function inline(text: string, key: string): ReactNode[] {
  return text
    .split(/\*\*([^*]+?)\*\*/g)
    .map((part, i) =>
      i % 2 === 1 ? (
        <strong key={`${key}-${String(i)}`}>{part}</strong>
      ) : (
        <Fragment key={`${key}-${String(i)}`}>{part}</Fragment>
      ),
    );
}

/**
 * Markdown sangat terbatas untuk balasan chat: tebal, daftar, dan baris baru. Sengaja tidak
 * memakai HTML dari teks (tanpa dangerouslySetInnerHTML), karena isinya berasal dari model dan pengguna.
 */
export function RichText({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  text.split(/\n{2,}/).forEach((paragraph, p) => {
    let lines: string[] = [];
    let items: string[] = [];
    const flushLines = () => {
      if (lines.length === 0) return;
      const key = `p${String(p)}-${String(blocks.length)}`;
      blocks.push(
        <p key={key}>
          {lines.map((line, i) => (
            <Fragment key={`${key}-${String(i)}`}>
              {i > 0 && <br />}
              {inline(line, `${key}-${String(i)}`)}
            </Fragment>
          ))}
        </p>,
      );
      lines = [];
    };
    const flushItems = () => {
      if (items.length === 0) return;
      const key = `u${String(p)}-${String(blocks.length)}`;
      blocks.push(
        <ul key={key}>
          {items.map((item, i) => (
            <li key={`${key}-${String(i)}`}>{inline(item, `${key}-${String(i)}`)}</li>
          ))}
        </ul>,
      );
      items = [];
    };
    for (const line of paragraph.split('\n')) {
      if (BULLET.test(line)) {
        flushLines();
        items.push(line.replace(BULLET, ''));
      } else if (line.trim()) {
        flushItems();
        lines.push(line);
      }
    }
    flushLines();
    flushItems();
  });
  return <>{blocks}</>;
}
