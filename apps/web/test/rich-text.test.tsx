import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { RichText } from '../src/shared/RichText.js';

const html = (text: string) => renderToStaticMarkup(<RichText text={text} />);

describe('RichText', () => {
  it('turns **bold** into strong text', () => {
    expect(html('Harga **Rp70.000** ya')).toBe('<p>Harga <strong>Rp70.000</strong> ya</p>');
  });

  it('turns dash and star lines into a list', () => {
    expect(html('Draft:\n- 1 loyang\n* Ambil **5 Des**\nSilakan')).toBe(
      '<p>Draft:</p><ul><li>1 loyang</li><li>Ambil <strong>5 Des</strong></li></ul><p>Silakan</p>',
    );
  });

  it('keeps blank-line paragraphs and single line breaks', () => {
    expect(html('Halo\nKak\n\nAda lagi?')).toBe('<p>Halo<br/>Kak</p><p>Ada lagi?</p>');
  });

  it('never lets the text inject HTML', () => {
    expect(html('<img src=x onerror=alert(1)> **<b>x</b>**')).toBe(
      '<p>&lt;img src=x onerror=alert(1)&gt; <strong>&lt;b&gt;x&lt;/b&gt;</strong></p>',
    );
  });

  it('leaves unmatched asterisks alone', () => {
    expect(html('5 * 3 = 15 dan **belum ditutup')).toBe('<p>5 * 3 = 15 dan **belum ditutup</p>');
  });
});
